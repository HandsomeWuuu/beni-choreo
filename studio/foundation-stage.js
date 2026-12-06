import {movementSignal} from "./dance-moves.js?v=sidestep2";

export function createFoundationStage({moves,axes,esc,card,suggest}) {
  const $=id=>document.getElementById(id);
  const view={},cast={formation:"line",members:[{skinId:"white",prop:"none"}]};
  let id="advance",abort,scene,frame;
  function leave(){
    cancelAnimationFrame(frame);abort?.abort();scene?.dispose();scene=null;
  }
  function page(){
    const cards=Object.entries(moves).map(([key,m])=>
      `<button type="button" class="foundation-item" data-study="${key}"><strong>${esc(m.name)}</strong><small>${esc(m.hint)}</small></button>`).join("");
    return card("单步练习",`<div class="foundation-layout"><div id="foundation-model">
      <div class="sim-stage"><canvas class="sim-view" aria-label="单动作物理预演"></canvas><span class="sim-pulse">● 拍</span><span class="sim-story" hidden></span><div class="sim-orbit"><button type="button" class="sim-front">横滚正视</button><button type="button" class="sim-side">俯仰侧视</button><button class="sim-reset">视角复位</button></div></div>
      <div class="sim-tools"><select class="sim-axis" aria-label="运动轴">${Object.entries(axes).map(([k,a])=>`<option value="${k}">${a.label}</option>`).join("")}</select><span class="sim-reading"></span></div>
      <canvas class="sim-trace" aria-label="单轴输入与仿真响应"></canvas><table hidden><tbody class="sim-summary"></tbody></table>
      </div><div><h2 id="foundation-title"></h2><p id="foundation-hint"></p>
      <div class="dance-buttons"><button id="foundation-replay" class="primary">仿真练习</button><a class="foundation-link" id="foundation-use" href="#dance">用于选中舞段 →</a></div>
      <output id="foundation-status" role="status"></output></div></div>`)+card("基础动作",`<div class="foundation-grid">${cards}</div>`);
  }
  async function preview(autoPlay) {
    leave();abort=new AbortController();const {signal}=abort;
    const m=moves[id],axis=Object.keys(m.mix)[0] || "height",unsupported=m.command && m.command!=="jump";
    document.querySelectorAll("[data-study]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.study===id)));
    $("foundation-title").textContent=m.name;
    $("foundation-hint").textContent=m.hint;
    $("foundation-replay").textContent=unsupported?"播放动作分镜":"仿真练习";
    $("foundation-status").textContent="正在计算四秒动作…";
    try{
      const {preparePhysics}=await import("./dance-physics.js?v=sidestep2");signal.throwIfAborted();
      const root=$("foundation-model");root.querySelector(".sim-axis").value=axis;
      const model=await preparePhysics({root,start:0,end:4,viewpoint:view,ensemble:cast,
        sample:t=>movementSignal(m,t/(m.sideStep?4:2),.88*Math.min(1,t*5,(4-t)*5)),hits:[0,1,2,3].map(t=>[t,100]),
        story:unsupported?[{from:0,to:4,command:m.command,name:m.name}]:[],jumpTimes:m.command==="jump"?[{time:1,landingY:m.landingY,relativeLanding:m.relativeLanding}]:[],signal,onProgress:()=>{}});
      if(signal.aborted){model.dispose();return;}
      scene=model;scene.draw(0,axis);
      if(axis==="roll")scene.frontView();
      $("foundation-status").textContent=autoPlay?"练习中":"待练习";
      if(autoPlay){
        const begin=performance.now();
        function tick(){
          if(signal.aborted)return;
          const t=Math.min(4,(performance.now()-begin)/1000);
          model.draw(t,axis);
          if(t<4)frame=requestAnimationFrame(tick);
          else $("foundation-status").textContent="练习完毕";
        }
        tick();
      }
    }catch(e){if(!signal.aborted)$("foundation-status").textContent=e.message;}
  }
  function bind(){
    for(const el of document.querySelectorAll("[data-study]"))el.onclick=()=>{id=el.dataset.study;preview(true);};
    $("foundation-use").onclick=()=>suggest(id);
    $("foundation-replay").onclick=()=>preview(true);preview(false);
  }
  return {page,bind,leave};
}
