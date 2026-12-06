import * as THREE from "three";
import {OrbitControls} from "/sim/OrbitControls.js";

import {skinColor} from "/sim/skins.mjs";
import {dancerSkin} from "./dance-skins.js";

import {frameDuet} from "./naiwa-stage.js";
import {concertStage} from "./concert-stage.js?v=prairie1";

const axes=[
  {id:"forward",label:"前后速度",span:.55,unit:"m/s"},
  {id:"turn",label:"转向速度",span:1.8,unit:"°/s",degrees:true},
  {id:"pitch",label:"俯仰",span:.10,unit:"°",degrees:true},
  {id:"roll",label:"横滚",span:.10,unit:"°",degrees:true},
  {id:"height",label:"机身高度",span:.015,center:.11,unit:"cm"},
  {id:"gimbal",label:"云台偏航",span:.9,unit:"°",degrees:true},
];
const dt=.01;
const nearest=(arr,t)=>{
  if(!arr.length)return Infinity;
  let lo=0,hi=arr.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(arr[mid][0]<t)lo=mid+1;else hi=mid;}
  const a=arr[Math.max(0,lo-1)][0],b=arr[Math.min(arr.length-1,lo)][0];
  return Math.abs(a-t)<Math.abs(b-t)?a:b;
};
const median=a=>{const b=a.slice().sort((x,y)=>x-y),m=Math.floor(b.length/2);return (b[m]+b[Math.floor((b.length-1)/2)])/2;};

function comparePeaks(trace,hits,story) {
  const {inputs,frames,stride,start,frameDt}=trace, n=frames.length/stride;
  return axes.map(({center=0,span},axis)=>{
    const deltas=[];let candidates=0,previous=-1000;
    const command=i=>inputs[Math.min(inputs.length-6,i*12)+axis]-center;
    const measured=i=>frames[i*stride+axis]-center;
    for(let i=2;i<n-2;i++){
      const v=command(i),sign=Math.sign(v);
      if(Math.abs(v)<.3*span || sign*command(i-1)>=Math.abs(v) || sign*command(i+1)>Math.abs(v))continue;
      const t=start+i*frameDt,hit=nearest(hits,t);
      if(Math.abs(t-hit)>.08 || story.some(s=>s.from<=t+.3 && s.to>=t-.1))continue;
      candidates++;
      let best=-1,peak=-Infinity;
      const first=Math.ceil((hit-start-.1)/frameDt),last=Math.floor((hit-start+.3)/frameDt);
      for(let j=Math.max(2,first,previous+1);j<=Math.min(n-3,last);j++){
        const y=sign*measured(j);
        if(y>=sign*measured(j-1) && y>sign*measured(j+1) && y>peak && y>=Math.abs(v)*.25){
          best=j;peak=y;
        }
      }
      if(best>=0){previous=best;deltas.push((start+best*frameDt-hit)*1000);}
    }
    return {candidates,count:deltas.length,onBeat:deltas.filter(d=>Math.abs(d)<=80).length,median:deltas.length?Math.round(median(deltas)):null};
  });
}

// Count distinct, clearly visible physical peaks near each lyric onset or strong hit.
function measureMusicalCues({frames,stride,start,frameDt,airborne},cues){
  const used=new Set(),offsets=[];
  const last=frames.length/stride-1;
  for(const cue of cues){
    let best;
    const mid=(cue.t-start)/frameDt;
    if(cue.event){
      if(!cue.enabled)continue;
      const side=cue.event==="lookUp"?-1:1;
      for(let i=Math.max(3,Math.ceil(mid-.080001/frameDt));i<=Math.min(last-1,Math.floor(mid+.080001/frameDt));i++){
        const pitch=j=>side*frames[j*stride+2];
        const hit=cue.event==="landing"?airborne && !airborne[i] && airborne[i-1] && airborne[i-2] && airborne[i-3]:
          pitch(i)>.25 && pitch(i)>pitch(i-1) && pitch(i)>=pitch(i+1);
        if(hit && (!best || Math.abs(i-mid)<best.delta))best={delta:Math.abs(i-mid)};
      }
      if(best)offsets.push(best.delta*frameDt*1000);
      continue;
    }
    for(const id of cue.axes){
      const k=axes.findIndex(a=>a.id===id);
      if(k<0)continue;
      const {center=0,span}=axes[k];
      const value=i=>(frames[i*stride+k]-center)/span;
      for(let i=Math.max(1,Math.ceil(mid-.080001/frameDt));i<=Math.min(last-1,Math.floor(mid+.080001/frameDt));i++){
        const offset=Math.abs(start+i*frameDt-cue.t),key=i*axes.length+k;
        if(used.has(key) || (best && best.offset<=offset))continue;
        const sign=cue.sides?.[id] ?? cue.side ?? Math.sign(value(i)),peak=sign*value(i);
        if(peak<.3 || peak<=sign*value(i-1) || peak<sign*value(i+1))continue;
        // Require a rise and a fall of at least 17% of the axis range within 400 ms.
        const prominent=step=>{
          for(let j=i+step;j>=0 && j<=last && Math.abs(j-i)*frameDt<=.400001;j+=step){
            const level=sign*value(j);
            if(level>peak)return false;
            if(peak-level>=.17)return true;
          }
          return false;
        };
        if(!prominent(-1) || !prominent(1))continue;
        const upright=(j,limit)=>Math.max(Math.abs(frames[j*stride+2]),Math.abs(frames[j*stride+3]))<limit;
        if(!upright(i,.38))continue;
        let stable=true;
        for(let j=Math.max(0,i-8);j<=Math.min(last,i+8);j++)if(!upright(j,.45)){stable=false;break;}
        if(stable)best={offset,key};
      }
    }
    if(best){used.add(best.key);offsets.push(best.offset*1000);}
  }
  return {count:offsets.length,total:cues.length,median:offsets.length?Math.round(median(offsets)):null};
}

function simulate(inputs,headingLock,jumps,signal,onProgress) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(new URL("./dance-physics-worker.js?v=axis-library1",import.meta.url),{type:"module"});
    let parts;
    function cleanup(){worker.terminate();signal.removeEventListener("abort",abort);}
    function abort(){cleanup();reject(signal.reason);}
    signal.addEventListener("abort",abort,{once:true});
    worker.onerror=e=>{cleanup();reject(Error(e.message||"MuJoCo 工作线程加载失败"));};
    worker.onmessage=({data})=>{
      if(data.type==="model")parts=data.parts;
      if(data.type==="progress")onProgress(data.portion);
      if(data.type==="error"){cleanup();reject(Error(data.message));}
      if(data.type==="ready"){cleanup();resolve({...data,parts});}
    };
    worker.postMessage({inputs,headingLock,jumps,interval:dt});
  });
}

export async function preparePhysics({root,start,end,viewpoint,sample,hits,cues=[],jumpTimes=[],story=[],ensemble,stage=false,naiwa=false,poseSpans,signal,onProgress}) {
  const steps=Math.max(1,Math.ceil((end-start)/dt)),inputs=new Float32Array(steps*6);
  const headingLock=new Uint8Array(steps);
  for(let i=0;i<steps;i++){
    const s=sample(start+i*dt);
    axes.forEach(({id,center=0,span},k)=>{inputs[i*6+k]=center+(s[id]||0)*(poseSpans?.[id] ?? span);});
    headingLock[i]=s.holdHeading?1:0;
    if(Number.isFinite(s.rehearsalPitch))inputs[i*6+2]=s.rehearsalPitch;
  }
  const jumps=jumpTimes.map(({time,landingY,relativeLanding})=>({step:Math.round((time-start)/dt),landingY,relativeLanding}));
  const result=await simulate(inputs,headingLock,jumps,signal,onProgress);
  const fixedPreview=!stage && headingLock.includes(1);
  let lockStart=null;
  const references=new Float32Array(result.headings.length).fill(NaN);
  for(let frame=0;frame<references.length;frame++){
    if(!headingLock[Math.min(steps-1,frame*2)]){lockStart=null;continue;}
    lockStart??=frame;
    references[frame]=result.headings[lockStart];
    const difference=result.headings[frame]-references[frame];
    inputs[Math.min(steps-1,frame*2)*6+5]=Math.atan2(Math.sin(difference),Math.cos(difference));
  }
  // The firmware jump has no lateral command. Stage blocking uses the actual
  // airborne interval, keeping both the preparation and landed poses planted.
  const lanes=new Float32Array(result.headings.length);
  const sideJumps=jumps.filter(j=>j.landingY);
  if(sideJumps.length && !stage)viewpoint=(viewpoint.sideHops ??= {});
  let previousY=0,firstFlight;
  for(const {step,landingY,relativeLanding} of sideJumps){
    const targetY=relativeLanding?previousY+landingY:landingY;
    const first=Math.ceil(step/2);
    const next=jumps.find(j=>j.step>step);
    const end=Math.min(lanes.length,first+Math.ceil(.9/result.frameDt),next?Math.ceil(next.step/2):Infinity);
    let launch=0,land=0;
    for(let f=first;f<end;){
      if(!result.airborne[f]){f++;continue;}
      const begin=f;
      while(f<end && result.airborne[f])f++;
      if(f-begin>land-launch){launch=begin;land=f;}
    }
    if(land-launch<3)continue;
    launch=Math.max(first,launch-1);
    firstFlight??={launch,land};
    for(let f=launch;f<land;f++){
      const u=(f-launch)/(land-launch);
      lanes[f]=previousY+(targetY-previousY)*u;
    }
    lanes.fill(targetY,land);
    previousY=targetY;
  }
  signal.throwIfAborted();
  // Facing dancers keep their marks through stationary gestures. Only scored
  // wheel travel and turns change those marks; the measured mesh pose is retained.
  const pairXY=result.axleXY.slice(),pairYaw=new Float32Array(lanes.length);
  for(let f=1;f<lanes.length;f++){
    const j=Math.min(steps-1,2*f-1)*6,drive=Math.abs(inputs[j])>1e-5,turn=Math.abs(inputs[j+1])>1e-5;
    const i=2*f,heading=result.headings[f],last=result.headings[f-1];
    const delta=Math.atan2(Math.sin(heading-last),Math.cos(heading-last));
    pairYaw[f]=pairYaw[f-1]+(turn?delta:0);
    const yaw=pairYaw[f-1]-last,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const x=result.axleXY[i]-result.axleXY[i-2],y=result.axleXY[i+1]-result.axleXY[i-1];
    pairXY[i]=pairXY[i-2]+(drive?cos*x-sin*y:0);
    pairXY[i+1]=pairXY[i-1]+(drive?sin*x+cos*y:0);
  }
  const trace={...result,start,end,inputs};
  const analysis=comparePeaks(trace,hits,story);
  const audit=root.querySelector(".sim-cue-audit");
  if(audit){
    const {count,total,median}=measureMusicalCues(trace,cues);
    const label=cues.some(c=>c.event)?"动作重音":"起句与强鼓点";
    audit.textContent=total?`本次预演 · ${label} ${count}/${total} 处在 ±80 ms 内`+
      (count?` · 已匹配点的绝对偏差中位数 ${median} ms`:""):"本次预演区间没有起句或强鼓点";
  }
  const canvas=root.querySelector(".sim-view"),graph=root.querySelector(".sim-trace");
  const select=root.querySelector(".sim-axis");
  // Reuse an atlas across dancers. A rehearsal only loads the skins it displays.
  const textures=new Map();
  let disposed=false,dressRevision=0;
  const textureLoader=new THREE.TextureLoader();
  function atlas(skin){
    if(!textures.has(skin.id)){
      const request=textureLoader.loadAsync("/sim/textures/"+skin.texture).then(texture=>{
        texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;
        return texture;
      }).catch(error=>{textures.delete(skin.id);throw error;});
      textures.set(skin.id,request);
    }
    return textures.get(skin.id);
  }
  function disposeAtlases(){
    disposed=true;
    for(const request of textures.values())request.then(texture=>texture.dispose(),()=>{});
    textures.clear();
  }
  async function castAtlases(cast){
    return Promise.all(cast.members.map(member=>atlas(dancerSkin(member))));
  }
  let initialMaps;
  try{
    // Cast controls are available while MuJoCo prepares the first frame.
    let ids;
    do{
      ids=ensemble.members.map(member=>dancerSkin(member).id).join(",");
      initialMaps=await castAtlases(ensemble);
      signal.throwIfAborted();
    }while(ids!==ensemble.members.map(member=>dancerSkin(member).id).join(","));
  }catch(error){disposeAtlases();throw error;}
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio));
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x212824);
  const camera=new THREE.PerspectiveCamera(33,1,.01,30);
  camera.up.set(0,0,1);
  const set=stage?concertStage(scene,{axleXY:trace.axleXY,pairXY,lanes}):null;
  const grid=stage?null:new THREE.GridHelper(12,120,0x6e8472,0x405146);
  if(grid){grid.rotation.x=Math.PI/2;scene.add(grid);}
  const startMark=fixedPreview?new THREE.Mesh(new THREE.RingGeometry(.094,.102,40),
    new THREE.MeshBasicMaterial({color:0xf3be79,transparent:true,opacity:.68})):null;
  if(startMark){
    startMark.position.set(result.axleXY[0],result.axleXY[1],.002);
    scene.add(startMark);
  }
  scene.add(new THREE.HemisphereLight(stage?0xfffaf4:0xfff8e8,stage?0xc8d7eb:0xbcc9b7,2));
  const light=new THREE.DirectionalLight(stage?0xfff7ee:0xfff2d8,2.3);light.position.set(.8,-1.2,2);scene.add(light);
  if(stage){
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFShadowMap;
    light.castShadow=true;light.shadow.mapSize.set(1024,1024);
    Object.assign(light.shadow.camera,{left:-1.25,right:1.25,top:1.25,bottom:-1.25,near:.1,far:5});
    light.shadow.camera.updateProjectionMatrix();light.shadow.normalBias=.0007;
    scene.add(light.target);
  }
  const geometries=result.parts.map(g=>{
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(g.vertices,3));
    geo.setAttribute("normal",new THREE.BufferAttribute(g.normals,3));
    if(g.uv.length)geo.setAttribute("uv",new THREE.BufferAttribute(g.uv,2));
    return {geo,textured:g.textured,color:g.color};
  });
  const ensembleGroup=new THREE.Group();scene.add(ensembleGroup);
  let performers=[],wardrobe=[],formation;
  function clearEnsemble(){
    ensembleGroup.clear();
    for(const item of wardrobe)item.dispose();
    wardrobe=[];performers=[];
  }
  function dress(cast,maps){
    clearEnsemble();formation=cast.formation;
    for(const [i,dancer] of cast.members.entries()){
      const rig=new THREE.Group();ensembleGroup.add(rig);
      const coat=new THREE.MeshStandardMaterial({map:maps[i],roughness:.5,metalness:0});wardrobe.push(coat);
      const placement=new THREE.Group(),pivot=new THREE.Group(),body=new THREE.Group();
      rig.add(placement);placement.add(pivot);pivot.add(body);
      const parts=geometries.map(part=>{
        let paint=coat;
        if(!part.textured){
          paint=new THREE.MeshStandardMaterial({color:skinColor(dancerSkin(dancer),part),roughness:.45,metalness:.32});
          wardrobe.push(paint);
        }
        const mesh=new THREE.Mesh(part.geo,paint);mesh.castShadow=stage;
        mesh.matrixAutoUpdate=false;body.add(mesh);return mesh;
      });
      const offset=i-(cast.members.length-1)/2;
      if(cast.formation==="facePair"){
        rig.position.y=offset*(naiwa?.34:.54);rig.rotation.z=naiwa?0:i===0?Math.PI/2:-Math.PI/2;
      }else if(cast.formation==="line")rig.position.y=offset*.35;
      else if(cast.formation==="v"){rig.position.y=offset*.34;rig.position.x=-Math.abs(offset)*.26;}
      else {
        const rowSize=Math.min(2,cast.members.length-2*Math.floor(i/2));
        rig.position.y=(i%2-(rowSize-1)/2)*.38;rig.position.x=-Math.floor(i/2)*.36;
      }
      let prop=null;
      if(dancer.prop!=="none"){
        const geo=dancer.prop==="halo"?new THREE.TorusGeometry(.049,.005,8,32):new THREE.ConeGeometry(.045,.085,20);
        const mat=new THREE.MeshStandardMaterial({color:dancer.prop==="halo"?0xffce64:0xe75555});
        wardrobe.push(geo,mat);prop=new THREE.Mesh(geo,mat);body.add(prop);
        if(dancer.prop==="hat")prop.rotation.x=Math.PI/2;
      }
      // Stage left/right is shared even when the two dancers face opposite ways.
      const laneX=Math.sin(rig.rotation.z),laneY=Math.cos(rig.rotation.z);
      performers.push({parts,prop,pivot,body,placement,laneX,laneY,index:i,shadow:set?.shadow(placement),head:resultHead});
    }
    if(set){
      const rigs=ensembleGroup.children,center=new THREE.Vector3();
      for(const rig of rigs)center.add(rig.position);
      center.divideScalar(rigs.length);
      for(const rig of rigs)rig.position.sub(center);
      set.fit(rigs,formation==="facePair",naiwa && formation==="facePair");
    }
  }
  const resultHead=result.parts.findIndex(p=>p.isHead);
  dress(ensemble,initialMaps);
  // The meshes use expanded face corners; release the worker's duplicate index and metadata.
  delete trace.parts; delete result.parts;
  const {frames,stride,frameDt}=trace,n=frames.length/stride;
  const ctx=graph.getContext("2d");
  const summary=root.querySelector(".sim-summary");
  summary.replaceChildren();
  for(const [k,{label}] of axes.entries()){
    const m=analysis[k];
    const row=document.createElement("tr");
    for(const value of [label,m.candidates,m.count,m.onBeat,m.count?(m.median>=0?"+":"")+m.median+" ms":"—"]){
      const cell=document.createElement("td");cell.textContent=value;row.append(cell);
    }
    summary.append(row);
  }
  const followCenter=new THREE.Vector3(), offset=new THREE.Vector3(),delta=new THREE.Vector3();
  const flipAxis=new THREE.Vector3();
  const stageOrigin=new THREE.Vector3();
  const home=new THREE.Vector3();
  const planCamera=stage?new THREE.OrthographicCamera(-1,1,1,-1,camera.near,camera.far):null;
  // Inspect a solo dancer at body scale. Ensembles and the directed duet open
  // on the full stage; reset always restores the stage-wide composition.
  let wide=!!set && (viewpoint.wide ?? (performers.length>1 || naiwa || sideJumps.length>0));
  function frameHome(){
    if(set && wide){
      const aspect=Math.max(.5,(canvas.clientWidth||600)/(canvas.clientHeight||220));
      // Fit the projected circle horizontally and leave room for its front lip below.
      const distance=set.radius*Math.max(1.93,1/Math.tan(camera.fov*Math.PI/360)/aspect+1.05);
      home.set(.93,-.16,.36).normalize().multiplyScalar(Math.max(.78,distance));
    }else if(fixedPreview){
      const aspect=Math.max(.5,(canvas.clientWidth||600)/(canvas.clientHeight||220));
      home.set(1,-.07,.32).normalize().multiplyScalar(Math.max(.85,1.20/aspect));
    }else if(sideJumps.length){
      const aspect=Math.max(.5,(canvas.clientWidth||600)/(canvas.clientHeight||220));
      home.set(.80,-.46,.17).normalize().multiplyScalar(Math.max(.97,1.82/aspect));
    }else if(set)home.set(.46,-.29,.14).multiplyScalar(1+.42*(performers.length-1));
    else home.set(.38,-.51,.175).multiplyScalar(1+.42*(performers.length-1));
  }
  frameHome();

  function targetAt(x,y){
    if(wide)return offset.set(set.center.x,set.center.y,.025);
    if(formation==="facePair")return offset.set(0,0,sideJumps.length?.17:.115);
    if(fixedPreview)return offset.set(result.axleXY[0],result.axleXY[1],.115);
    return offset.set(x-stageOrigin.x,y-stageOrigin.y,viewpoint.targetHeight ?? (sideJumps.length?.17:.115));
  }
  const controls=new OrbitControls(camera,canvas);
  controls.minDistance=.22;controls.maxDistance=Math.max(2.5,home.length()*1.6);
  controls.maxPolarAngle=Math.PI*.495;
  controls.target.fromArray(viewpoint.pan ?? [0,0,0]);
  camera.position.copy(controls.target).add(viewpoint.offset?offset.fromArray(viewpoint.offset):home);
  controls.update();
  const shotCamera=camera.clone(),shotTarget=new THREE.Vector3();
  let directed=naiwa;
  function manualView(){
    if(!directed)return;
    directed=false;wide=false;camera.position.copy(shotCamera.position);
    controls.target.copy(shotTarget);camera.lookAt(controls.target);controls.update();
  }
  controls.addEventListener("start",manualView);
  function renderScene(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width || !height)return;
    if(canvas.width!==Math.floor(width*renderer.getPixelRatio()) || canvas.height!==Math.floor(height*renderer.getPixelRatio())) renderer.setSize(width,height,false);
    camera.aspect=width/height;camera.updateProjectionMatrix();
    if(directed){
      frameDuet(shotCamera,shotTarget,lastTime,width/height,set.radius);
      renderer.render(scene,shotCamera);return;
    }
    if(wide){
      // Parallel projection keeps the floor circle's centre at the middle of its
      // visible ellipse, including low, oblique views. Orbit/zoom use the same controls.
      const halfHeight=camera.position.distanceTo(controls.target)*Math.tan(camera.fov*Math.PI/360);
      planCamera.top=halfHeight;planCamera.bottom=-halfHeight;
      planCamera.right=halfHeight*camera.aspect;planCamera.left=-planCamera.right;
      planCamera.far=Math.max(camera.far,home.length()*3);
      planCamera.position.copy(camera.position);planCamera.quaternion.copy(camera.quaternion);
      planCamera.updateProjectionMatrix();renderer.render(scene,planCamera);
    }else renderer.render(scene,camera);
  }
  function changeView(){
    viewpoint.offset=camera.position.clone().sub(controls.target).toArray();
    viewpoint.pan=controls.target.clone().sub(followCenter).toArray();
    renderScene();
  }
  controls.addEventListener("change",changeView);
  const reset=root.querySelector(".sim-reset");
  reset.onclick=()=>{
    directed=naiwa;wide=!!set;viewpoint.wide=wide;frameHome();
    controls.maxDistance=Math.max(2.5,home.length()*1.6);
    if(wide)followCenter.copy(targetAt(0,0));
    controls.target.copy(followCenter);camera.position.copy(followCenter).add(home);controls.update();renderScene();
  };
  let lastTime=start,lastAxis="turn",lastOrigin=start;
  const side=root.querySelector(".sim-side");
  const front=root.querySelector(".sim-front");
  function viewFrom(relativeYaw){
    directed=false;
    const frame=Math.max(0,Math.min(n-1,Math.round((lastTime-start)/frameDt)));
    const yaw=trace.headings[frame]+relativeYaw;
    const distance=(viewpoint.axisDistance ?? .44)*(1+.42*(performers.length-1));
    wide=false;viewpoint.wide=false;
    followCenter.copy(targetAt(frames[frame*stride+6],frames[frame*stride+7]));
    controls.target.copy(followCenter);
    camera.position.copy(followCenter).add(offset.set(Math.cos(yaw)*distance,Math.sin(yaw)*distance,.028));
    controls.update();renderScene();
  }
  const frontView=()=>viewFrom(0);
  const sideView=()=>viewFrom(-Math.PI/2);
  front.onclick=frontView;side.onclick=sideView;
  function draw(t,primary,originTime=t) {
    lastTime=t;lastAxis=primary;lastOrigin=originTime;
    if(set){
      const origin=Math.max(0,Math.min(n-1,Math.round((originTime-start)/frameDt)))*2;
      const path=formation==="facePair"?pairXY:trace.axleXY;
      stageOrigin.set(path[origin],path[origin+1],0);
    }
    const f=Math.max(0,Math.min(n-1,Math.round((t-start)/frameDt))),base=f*stride;
    const cue=story.find(c=>c.from<=t && t<c.to);
    const note=root.querySelector(".sim-story");
    if(note){note.hidden=!cue;if(cue)note.textContent=cue.name+" · 分镜示意（无固件物理模型）";}
    const paired=formation==="facePair";
    const mirrored=naiwa && paired;
    let turn=0;
    if(mirrored && firstFlight){
      const u=Math.max(0,Math.min(1,(f-firstFlight.launch)/(firstFlight.land-firstFlight.launch)));
      turn=u*u*(3-2*u)*Math.PI/2;
    }
    const ax=trace.axleXY[2*f],ay=trace.axleXY[2*f+1];
    for(const {parts,prop,head,pivot,body,placement,laneX,laneY,shadow,index} of performers){
      const x=frames[base+6],y=frames[base+7],z=frames[base+8];
      const side=index===0?1:-1;
      const yaw=paired?pairYaw[f]-trace.headings[f]+side*turn:0,cos=Math.cos(yaw),sin=Math.sin(yaw);
      const lane=mirrored?side*lanes[f]:lanes[f];
      const dx=lane*laneX-stageOrigin.x,dy=lane*laneY-stageOrigin.y;
      placement.rotation.z=yaw;
      placement.position.set(dx+(paired?pairXY[2*f]-cos*ax+sin*ay:0),dy+(paired?pairXY[2*f+1]-sin*ax-cos*ay:0),0);
      body.position.set(-x,-y,-z);pivot.position.set(x,y,z);pivot.rotation.set(0,0,0);pivot.scale.setScalar(1);
      if(cue){
        const phase=Math.min(1,Math.max(0,(t-cue.from)/Math.min(.9,cue.to-cue.from)));
        const smooth=phase*phase*(3-2*phase);
        if(cue.command.startsWith("flip")){
          const yaw=trace.headings[f];
          const pitch=cue.command==="flip1" || cue.command==="flip2";
          if(pitch)flipAxis.set(-Math.sin(yaw),Math.cos(yaw),0);
          else flipAxis.set(Math.cos(yaw),Math.sin(yaw),0);
          const sign=cue.command==="flip1" || cue.command==="flip4"?1:-1;
          pivot.quaternion.setFromAxisAngle(flipAxis,sign*smooth*2*Math.PI);
          pivot.position.z+=.14*Math.sin(Math.PI*phase);
        }else {
          const lowered=cue.command==="lock"?smooth:1-smooth;
          pivot.scale.z=1-.32*lowered;pivot.position.z-=z*.32*lowered;
        }
      }
      if(shadow){
        shadow.position.set(ax,ay,.0001);shadow.rotation.z=trace.headings[f];
        const scale=1+Math.max(0,pivot.position.z-.115)*2;
        shadow.scale.set(.12*scale,.085*scale,1);
      }
      for(let k=0;k<parts.length;k++){
        const i=base+6+k*12,p=frames;
        parts[k].matrix.set(p[i+3],p[i+4],p[i+5],p[i],p[i+6],p[i+7],p[i+8],p[i+1],
          p[i+9],p[i+10],p[i+11],p[i+2],0,0,0,1);
        parts[k].matrixWorldNeedsUpdate=true;
      }
      if(prop && head>=0){
        prop.position.setFromMatrixPosition(parts[head].matrix);
        prop.position.z+=.098;
      }
    }
    delta.copy(targetAt(frames[base+6],frames[base+7])).sub(followCenter);
    followCenter.add(delta);camera.position.add(delta);controls.target.add(delta);
    if(stage){
      light.target.position.copy(followCenter);
      light.position.copy(followCenter).add(offset.set(.8,-1.2,2));
    }
    camera.lookAt(controls.target);
    renderScene();
    const hit=nearest(hits,t);
    root.querySelector(".sim-pulse").classList.toggle("active",Math.abs(hit-t)<.065);
    if(cue){
      root.querySelector(".sim-reading").textContent="固件动作分镜 · 此区间无物理实测";
      ctx.clearRect(0,0,graph.width,graph.height);return;
    }
    const axis=Math.max(0,axes.findIndex(a=>a.id===(select.value || primary)));
    const spec=axes[axis],center=spec.center||0;
    const cmd=i=>inputs[Math.min(inputs.length-6,i*12)+axis];
    const measured=i=>frames[i*stride+axis];
    const format=v=>(spec.degrees?v*180/Math.PI:spec.id==="height"?v*100:v).toFixed(spec.id==="forward"?2:1);
    const actual=measured(f);
    let direction="";
    if(spec.id==="roll" || spec.id==="pitch"){
      if(Math.abs(actual)<Math.PI/360)direction=" · 接近水平";
      else if(spec.id==="roll")direction=actual>0?" · 机身右侧低":" · 机身左侧低";
      else direction=actual>0?" · 低头":" · 抬头";
    }
    const rise=actual-frames[4];
    const lift=spec.id==="height"?" · 较起始 "+(rise>=0?"+":"")+(rise*100).toFixed(1)+" cm":"";
    let facing="";
    if(Number.isFinite(references[f])){
      const a=trace.headings[0];
      const lateral=-(ax-trace.axleXY[0])*Math.sin(a)+(ay-trace.axleXY[1])*Math.cos(a);
      const difference=trace.headings[f]-frames[base+5]-references[f];
      const angle=Math.atan2(Math.sin(difference),Math.cos(difference))*180/Math.PI;
      facing=` · 横移 ${Math.round(Math.abs(lateral)*100)} cm${Math.abs(lateral)<.005?"":lateral>0?" 向左":" 向右"} · 镜头偏航 ${angle.toFixed(1)}°`;
    }
    root.querySelector(".sim-reading").textContent=spec.label+"　目标 "+format(cmd(f))+"　实测 "+format(actual)+" "+spec.unit+direction+lift+facing+(sideJumps.length?" · 编舞横移 "+Math.round(lanes[f]*100)+" cm（真机原地跳）":"");
    const w=graph.clientWidth,h=graph.clientHeight,dpr=Math.min(2,devicePixelRatio);
    if(!w||!h)return;
    if(graph.width!==Math.round(w*dpr)||graph.height!==Math.round(h*dpr)){
      graph.width=Math.round(w*dpr);graph.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const left=t-1.4,span=2.8,xx=v=>(v-left)*w/span;
    const lo=Math.max(0,Math.ceil((left-start)/frameDt)),hi=Math.min(n-1,Math.floor((left+span-start)/frameDt));
    let range=spec.span*1.1;
    for(let i=lo;i<=hi;i++)range=Math.max(range,Math.abs(measured(i)-center)*1.05,Math.abs(cmd(i)-center)*1.05);
    const yy=v=>h/2-(v-center)/range*(h*.46);
    ctx.fillStyle="#40504a";ctx.fillRect(0,h/2,w,1);
    ctx.fillStyle="#50897e";for(const [hit] of hits)if(hit>=left && hit<=left+span)ctx.fillRect(xx(hit),0,1,h);
    for(const [val,color] of [[cmd,"#ffbc78"],[measured,"#c1affa"]]){
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=2;
      for(let i=lo;i<=hi;i++){const x=xx(start+i*frameDt),y=yy(val(i));if(i===lo)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      ctx.stroke();
    }
    ctx.fillStyle="#ffffffb0";ctx.fillRect(w/2,0,1,h);
  }
  select.onchange=()=>draw(lastTime,lastAxis,lastOrigin);
  const resize=new ResizeObserver(()=>draw(lastTime,lastAxis,lastOrigin));resize.observe(canvas);
  function responseRange(from,to,id){
    const k=axes.findIndex(axis=>axis.id===id),spec=axes[k];
    const first=Math.max(0,Math.ceil((from-start)/frameDt-1e-7));
    const limit=Math.min(n,Math.ceil((to-start)/frameDt-1e-7));
    if(k<0 || first>=limit)return null;
    let targetMin=Infinity,targetMax=-Infinity,actualMin=Infinity,actualMax=-Infinity;
    for(let f=first;f<limit;f++){
      const target=inputs[Math.min(inputs.length-6,f*12)+k],actual=frames[f*stride+k];
      targetMin=Math.min(targetMin,target);targetMax=Math.max(targetMax,target);
      actualMin=Math.min(actualMin,actual);actualMax=Math.max(actualMax,actual);
    }
    const scale=spec.degrees?180/Math.PI:id==="height"?100:1;
    const range=(lo,hi)=>[lo,hi].map(v=>(v*scale).toFixed(id==="forward"?2:1)).join(" 至 ")+" "+spec.unit;
    return {target:range(targetMin,targetMax),actual:range(actualMin,actualMax)};
  }
  function attitudeAt(t){
    if(t<start || t>end || story.some(c=>c.from<=t && t<c.to))return null;
    const offset=Math.min(n-1,Math.round((t-start)/frameDt))*stride;
    return [2,3,5].map(axis=>frames[offset+axis]*180/Math.PI);
  }
  const positions=result.axleXY;
  let furthest=0,finish=0;
  for(let i=0;i<positions.length;i+=2){
    finish=Math.hypot(positions[i]-positions[0],positions[i+1]-positions[1]);
    furthest=Math.max(furthest,finish);
  }
  const travelSummary=`仿真轮轴距起点最远 ${(furthest*100).toFixed(1)} cm · 结束偏移 ${(finish*100).toFixed(1)} cm`;
  return {start,end,travelSummary,draw,frontView,sideView,responseRange,attitudeAt,changeLook(id){set?.changeLook(id);renderScene();},async dress(cast){
    const revision=++dressRevision,snapshot=structuredClone(cast);
    const maps=await castAtlases(snapshot);
    if(disposed || revision!==dressRevision)return;
    const resizeFormation=snapshot.members.length!==performers.length || (wide && formation!==snapshot.formation);
    dress(snapshot,maps);
    if(resizeFormation){
      reset.onclick();
    }
    draw(lastTime,lastAxis,lastOrigin);
  },dispose(){
    clearEnsemble();
    front.onclick=null;side.onclick=null;reset.onclick=null;controls.removeEventListener("change",changeView);controls.removeEventListener("start",manualView);controls.dispose();
    select.onchange=null;resize.disconnect();geometries.forEach(p=>p.geo.dispose());
    grid?.geometry.dispose();grid?.material.dispose();startMark?.geometry.dispose();startMark?.material.dispose();set?.dispose();light.shadow.dispose();disposeAtlases();renderer.dispose();
    renderer.forceContextLoss();canvas.replaceWith(canvas.cloneNode(false));
  }};
}
