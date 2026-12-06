import {rehearsal} from "./rehearsal.js?v=axis-library1";
import {skills} from "./dance-library.js?v=axis-library1";

// Compute the current score once. A step plays its interval in that trace, so
// its starting posture includes the preceding movement, even after a reorder.
export function bindSequencePreview(root,onFrame){
  const status=root.querySelector(".sequence-status");
  const stage=root.querySelector(".sim-stage");
  const halt=root.querySelector(".sequence-stop");
  const viewpoint={},ensemble={formation:"line",members:[{skinId:"white",prop:"none"}]};
  let signature,plan,scene,controller,frame,request;
  function stop(){
    cancelAnimationFrame(frame);
    if(request?.play){
      request.play=false;
      status.textContent="预演已停止";
    }
    halt.disabled=true;
  }
  function release(){
    stop();controller?.abort();scene?.dispose();
    scene=null;signature=null;request=null;
    const graph=root.querySelector(".sim-trace");
    graph.getContext("2d").clearRect(0,0,graph.width,graph.height);
    root.querySelector(".sim-story").hidden=true;
    root.querySelector(".sim-reading").textContent="";
  }
  function present(){
    const {index,whole,play}=request;
    const range=plan.parts[index];
    const from=whole?0:range.begin*plan.seconds;
    const to=whole?plan.duration:range.end*plan.seconds;
    const started=performance.now();
    let shown=-1;
    function paint(now){
      const t=play?Math.min(to,from+(now-started)/1000):from;
      // The exact end of a step is also the first frame of the next step.
      const at=Math.max(from,Math.min(t,to-0.000001));
      const {entry,signal}=plan.at(at);
      const move=skills[entry.part.skill],primary=Object.keys(move.mix)[0] || "height";
      scene.draw(at,primary);
      onFrame(entry.index,t/plan.duration,signal,play);
      if(shown!==entry.index){
        status.textContent=(play?(whole?"整段预演":"单步预演"):"就绪")+" · 第 "+(entry.index+1)+" 步 · "+move.name;
        shown=entry.index;
      }
      if(play && t<to)frame=requestAnimationFrame(paint);
      else if(play){
        halt.disabled=true;request.play=false;
        status.textContent=(whole?"整段":"第 "+(index+1)+" 步")+"预演完毕";
      }
    }
    paint(started);
  }
  async function show(group,index,whole,play){
    const key=JSON.stringify([group.bpm,group.parts]);
    const changed=key!==signature;
    if(changed)release();
    else cancelAnimationFrame(frame);
    if(!group.parts.length){
      stage.hidden=true;halt.disabled=true;status.textContent="添加动作后即可预演";return;
    }
    stage.hidden=false;halt.disabled=!play;
    request={index,whole,play};
    if(scene){present();return;}
    if(!changed)return; // The in-flight build will use the latest request.
    signature=key;
    plan=rehearsal(structuredClone(group),0,false);
    if(plan.timingIssue){release();status.textContent=plan.timingIssue;return;}
    controller=new AbortController();
    const {signal}=controller;
    status.textContent="正在计算 MuJoCo 动作…";
    try{
      const {preparePhysics}=await import("./dance-physics.js?v=axis-library1");
      signal.throwIfAborted();
      const model=await preparePhysics({root,start:0,end:plan.duration,viewpoint,ensemble,
        sample:t=>plan.at(t).signal,hits:plan.hits,jumpTimes:plan.jumpTimes,story:plan.story,signal,
        onProgress:portion=>{if(!signal.aborted && request.play)status.textContent="正在计算动作 · "+Math.round(100*portion)+"%";}});
      if(signal.aborted){model.dispose();return;}
      scene=model;present();
    }catch(e){
      if(!signal.aborted){
        release();status.textContent="仿真加载失败 · "+e.message;
      }
    }
  }
  halt.onclick=stop;
  return {show,stop,dispose:release};
}
