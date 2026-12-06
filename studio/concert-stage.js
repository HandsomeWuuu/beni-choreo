import * as THREE from "three";

// Each set has its own cyclorama, floor treatment and illuminated rim.
const looks={
  prairie:{sky:["#72b7d8","#d8e9df","#f5eed2"],floor:["#799754","#b2bc70"],rim:0xffe6b4},
  dune:{sky:["#925c81","#e6a783","#f5c894"],floor:["#995c51","#e0ac83"],line:"#edd1a5",rim:0xffd1a0},
  atrium:{sky:["#88afa9","#d4e8df","#f1ead4"],floor:["#73978f","#c2cbc0"],line:"#d1ede2",rim:0x93e0d4}
};
// Seeded detail keeps the meadow stable across rehearsals and camera changes.
function meadowRandom(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
function prairieHorizon(ctx,n){
  ctx.save();ctx.scale(n,n);
  const random=meadowRandom(142);
  for(const [x,y,w] of [[.08,.068,.12],[.27,.123,.055],[.54,.041,.10],[.80,.095,.14],[.96,.15,.05]]){
    const cloud=ctx.createLinearGradient(0,y-.025,0,y+.015);
    cloud.addColorStop(0,"#fff9eae8");cloud.addColorStop(1,"#edf4f03b");
    ctx.fillStyle=cloud;ctx.beginPath();ctx.moveTo(x-w*.55,y);
    ctx.bezierCurveTo(x-w*.47,y-.006,x-w*.37,y-.012,x-w*.23,y-.009);
    ctx.bezierCurveTo(x-w*.12,y-.036,x+w*.09,y-.028,x+w*.15,y-.012);
    ctx.bezierCurveTo(x+w*.34,y-.022,x+w*.4,y-.003,x+w*.58,y);
    ctx.bezierCurveTo(x+w*.26,y+.009,x-w*.32,y+.008,x-w*.55,y);ctx.fill();
  }
  const hill=(x,i)=>.202+.045*i+.029*Math.sin(8*x+i*1.9)+.012*Math.sin(17*x+1.8*i)+.008*Math.cos(25*x+i);
  ["#a6c8c4","#94b6a4","#a8ba85","#99b06c"].forEach((color,i)=>{
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,1);
    for(let k=0;k<=240;k++) ctx.lineTo(k/240,hill(k/240,i));
    ctx.lineTo(1,1);ctx.fill();
    if(i===1){
      ctx.fillStyle="#799d8e";
      for(let k=0;k<70;k++){
        const x=.1+random()*.12+(k%2)*.54,h=.003+random()*.011,y=hill(x,i);
        ctx.beginPath();ctx.moveTo(x-.002,y+.001);ctx.lineTo(x,y-h);ctx.lineTo(x+.003,y+.001);ctx.fill();
      }
    }
  });
  ctx.restore();
}
function prairieSward(ctx,n){
  const random=meadowRandom(7331);
  // Thin, wind-combed blades over broad sunlit patches. Keep the center quiet
  // so the silhouettes of the wheels and the cast shadows stay legible.
  for(let i=0;i<150;i++){
    const x=random()*n,y=random()*n,r=(.025+random()*.09)*n;
    const patch=ctx.createRadialGradient(x,y,0,x,y,r);
    patch.addColorStop(0,i%2?"#d3cc761f":"#507e5422");patch.addColorStop(1,"transparent");
    ctx.fillStyle=patch;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  for(let i=0;i<11500;i++){
    const x=random()*n,y=random()*n,h=1.5+random()*5;
    ctx.strokeStyle=i%3?"#4e744d46":"#e7dda272";ctx.lineWidth=.9;
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+1,y-h*.6,x+h*.65,y-h);ctx.stroke();
    if(i%74===0){
      ctx.fillStyle=i%148?"#fff3c9":"#f4ce69";ctx.beginPath();ctx.ellipse(x+h*.65,y-h,1.9,1.35,0,0,Math.PI*2);ctx.fill();
    }
  }
}
function backdropArt(ctx,n,id,palette){
  const g=ctx.createLinearGradient(0,0,0,n);
  palette.sky.forEach((color,i)=>g.addColorStop(i/2,color));
  ctx.fillStyle=g;ctx.fillRect(0,0,n,n);
  if(id==="dune"){
    ctx.fillStyle="#ffdfac";ctx.beginPath();ctx.arc(.76*n,.13*n,.054*n,0,2*Math.PI);ctx.fill();
    ["#c78d87","#af7477","#905e69"].forEach((c,i)=>{
      ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(0,n);
      for(let x=0;x<=n;x+=2)ctx.lineTo(x,n*(.22+i*.055+.040*Math.sin(x/n*6+i*2)+.018*Math.cos(x/n*14+i)));
      ctx.lineTo(n,n);ctx.fill();
    });
  }else if(id==="atrium"){
    for(let i=-1;i<6;i++){
      const x=n*(i*.25-.05);ctx.strokeStyle="#f5f4e3";ctx.lineWidth=n*.023;
      ctx.beginPath();ctx.moveTo(x,n);ctx.lineTo(x,n*.34);ctx.bezierCurveTo(x,n*.025,x+n*.25,n*.025,x+n*.25,n*.34);ctx.lineTo(x+n*.25,n);ctx.stroke();
    }
  }else{
    prairieHorizon(ctx,n);
  }
}
export function concertStage(scene,{axleXY,pairXY,lanes}){
  const resources=[];
  function own(item){resources.push(item);return item;}
  function texture(size,draw){
    const canvas=document.createElement("canvas");canvas.width=canvas.height=size;
    draw(canvas.getContext("2d"),size);
    const map=own(new THREE.CanvasTexture(canvas));map.colorSpace=THREE.SRGBColorSpace;
    return map;
  }
  const stage=new THREE.Group(),deck=new THREE.Group();
  stage.add(deck);scene.add(stage);
  const disc=own(new THREE.CircleGeometry(1,144));
  function surface(parent,material,z){
    const mesh=new THREE.Mesh(disc,own(material));mesh.position.z=z;parent.add(mesh);return mesh;
  }
  function tier(bottom,top,r0,r1,material){
    const geo=own(new THREE.CylinderGeometry(r1,r0,top-bottom,144));
    geo.rotateX(Math.PI/2);
    const mesh=new THREE.Mesh(geo,own(material));mesh.position.z=(top+bottom)/2;deck.add(mesh);return mesh;
  }
  const satin=color=>new THREE.MeshStandardMaterial({color,metalness:.35,roughness:.48});
  tier(-.091,-.064,.89,.92,satin(0x171f2c));
  tier(-.064,-.043,.967,.992,satin(0x424754));
  const band=tier(-.043,-.037,.992,.994,new THREE.MeshBasicMaterial({color:0xffcb91}));
  tier(-.037,-.006,.994,1,satin(0x505963));
  tier(-.006,-.001,1,.992,satin(0x828892));

  const top=surface(deck,new THREE.MeshStandardMaterial({metalness:.14,roughness:.62}),-.0007);
  top.scale.setScalar(.992);top.receiveShadow=true;
  const groundFade=texture(256,(ctx,n)=>{
    const fade=ctx.createRadialGradient(n/2,n/2,n*.24,n/2,n/2,n*.5);
    fade.addColorStop(0,"white");fade.addColorStop(1,"black");
    ctx.fillStyle=fade;ctx.fillRect(0,0,n,n);
  });
  const ground=surface(stage,new THREE.MeshBasicMaterial({alphaMap:groundFade,transparent:true,depthWrite:false}),-.092);
  const cache=new Map();
  function changeLook(choice){
    const id=Object.hasOwn(looks,choice)?choice:"prairie",p=looks[id];
    if(!cache.has(id)){
      const sky=texture(768,(ctx,n)=>backdropArt(ctx,n,id,p));
      const floor=texture(1024,(ctx,n)=>{
        const wash=ctx.createRadialGradient(.39*n,.38*n,0,.5*n,.5*n,.64*n);
        wash.addColorStop(0,p.floor[1]);wash.addColorStop(1,p.floor[0]);
        ctx.fillStyle=wash;ctx.fillRect(0,0,n,n);
        if(id==="prairie"){prairieSward(ctx,n);return;}
        ctx.strokeStyle=p.line;ctx.globalAlpha=.32;ctx.lineWidth=1.5;
        if(id==="dune"){
          for(let i=-2;i<14;i++){ctx.beginPath();for(let x=0;x<=n;x+=4)ctx.lineTo(x,(i/12+.035*Math.sin(x/n*6+i*.4))*n);ctx.stroke();}
        }else{
          for(let i=0;i<12;i++){ctx.beginPath();ctx.arc(n/2,n/2,n*(.07+i*.04),0,Math.PI*2);ctx.stroke();}
        }
        ctx.globalAlpha=.85;ctx.lineWidth=3;
        for(const radius of [.44,.48]){ctx.beginPath();ctx.arc(n/2,n/2,n*radius,0,Math.PI*2);ctx.stroke();}
      });
      cache.set(id,{sky,floor});
    }
    const {sky,floor}=cache.get(id);scene.background=sky;top.material.map=floor;top.material.needsUpdate=true;
    const meadow=id==="prairie";
    top.material.roughness=meadow?1:.62;top.material.metalness=meadow?0:.14;
    // Continue the grass across the deck edge in the outdoor set.
    for(const side of deck.children) if(side!==top) side.visible=!meadow;
    ground.material.color.set(meadow?"#a4b778":p.sky[1]);
    band.material.color.setHex(p.rim);rim.color.setHex(p.rim);
    foot.visible=!meadow;
  }
  const softShadow=texture(128,(ctx,n)=>{
    const g=ctx.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2);
    g.addColorStop(0,"rgba(13,16,27,.7)");g.addColorStop(.57,"rgba(16,19,30,.51)");
    g.addColorStop(1,"rgba(20,23,35,0)");ctx.fillStyle=g;ctx.fillRect(0,0,n,n);
  });
  const shadowMaterial=own(new THREE.MeshBasicMaterial({map:softShadow,transparent:true,depthWrite:false}));
  const foot=new THREE.Mesh(disc,shadowMaterial);foot.position.z=-.0918;stage.add(foot);
  const rim=new THREE.DirectionalLight(0xffe3cd,1.05);rim.position.set(-1,.7,1);scene.add(rim);

  changeLook("prairie");
  let radius=1;
  return {
    center:stage.position,changeLook,
    get radius(){return radius;},
    fit(rigs,paired,mirrored=false){
      const path=paired?pairXY:axleXY;
      // Playback starts at the origin. Fit the full travel of every wheel pair,
      // including the footprint of the robot at the edge of the formation.
      let maxDistanceSq=0;
      for(const [index,{position,rotation}] of rigs.entries()){
        const cos=Math.cos(rotation.z),sin=Math.sin(rotation.z);
        for(let i=0;i<path.length;i+=2){
          const dx=path[i]-path[0],dy=path[i+1]-path[1];
          const x=cos*dx-sin*dy+position.x,y=sin*dx+cos*dy+position.y+lanes[i/2]*(mirrored && index===1?-1:1);
          maxDistanceSq=Math.max(maxDistanceSq,x*x+y*y);
        }
      }
      radius=Math.max(.39,Math.sqrt(maxDistanceSq)+.19);
      deck.scale.set(radius,radius,1);
      ground.scale.setScalar(radius*1.85);foot.scale.setScalar(radius*1.23);
    },
    shadow(rig){
      const shadow=new THREE.Mesh(disc,shadowMaterial);rig.add(shadow);return shadow;
    },
    dispose(){scene.remove(stage,rim);scene.background=null;resources.forEach(item=>item.dispose());}
  };
}
