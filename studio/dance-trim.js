import {paintWave} from "./dance-waveform.js?v=detail1";

import {cutPoints,pausePoints} from "./dance-cut-points.js";

export const trimPanel = `<section class="cut-source card" data-stages="1">
  <div data-stages="1" class="cut-source-editor">
    <div class="cut-source-heading"><h2>裁剪音频</h2><span>点波形试听 · 拖动框选 · 拖底边平移选区</span><button id="trim-zoom" type="button">放大选区</button></div>
    <div id="trim-lane" aria-label="全曲音频选区">
      <canvas id="trim-wave" aria-label="原声波形"></canvas>
      <div id="trim-selection"><i data-trim="in" title="调整入点"></i><i data-trim="out" title="调整出点"></i><span data-trim="move" title="移动整个选区"></span></div>
      <i id="trim-cursor"></i>
    </div><div id="trim-marks" aria-label="推荐断句点"></div><div id="trim-ruler"></div>
    <div class="trim-cues"><strong>推荐断句</strong><label>点标记设为 <select id="trim-edge"><option value="out">出点</option><option value="in">入点</option></select></label>
      <label><input id="trim-snap" type="checkbox" checked> 拖动吸附</label><button type="button" id="trim-tail">试听最后 2 秒</button>
      <span id="trim-cue-info" role="status"></span></div>
    <div class="trim-numbers"><label>入点（秒）<input type="number" id="ws-in" min="0" step=".001"></label><label>出点（秒）<input type="number" id="ws-out" min="0" step=".001"></label>
    <button id="ws-trim">应用时间</button><button id="ws-full">恢复全曲</button><button id="ws-export">导出选区 WAV</button></div>
  </div>
  <div class="audition-bar"><button id="trim-listen" class="primary">▶ 试听选区</button><label><input id="trim-loop" type="checkbox"> 循环</label>
  <output id="trim-clock"></output><span id="trim-length"></span></div>
</section>`;

export function bindTrim({score,settings,format,commit,getPosition,onPosition,loadAudio,notify}) {
  const $=id=>document.getElementById(id),lane=$("trim-lane"),canvas=$("trim-wave");
  const duration=score.beats.at(-1),min=.1;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  let gesture,raf=0,active=false,token=0,viewStart=0,viewEnd=duration;
  let context=null,source=null;
  const percent=t=>100*(t-viewStart)/(viewEnd-viewStart);
  function paintRange(from=settings.from,to=settings.to){
    $("trim-selection").style.left=clamp(percent(from),0,100)+"%";
    $("trim-selection").style.right=clamp(100-percent(to),0,100)+"%";
    $("trim-length").textContent=`${format(from)} – ${format(to)}　·　${(to-from).toFixed(2)} 秒`;
    $("ws-in").value=from.toFixed(3);$("ws-out").value=to.toFixed(3);
  }
  function cursor(t){
    $("trim-cursor").style.left=clamp(percent(t),0,100)+"%";
    $("trim-clock").textContent=format(t);
  }
  let pauses=[],points=[],visible=[],analyzedWave;
  const symbols={1:"·",2:"◆",3:"▾"};
  function refreshPoints(){
    if(analyzedWave!==score.waveform){
      analyzedWave=score.waveform;pauses=pausePoints(analyzedWave);
    }
    points=cutPoints(score,settings.lines,pauses);
    waveform();
  }
  function paintMarks(ctx,w,h){
    const rail=$("trim-marks");
    const inside=points.filter(p=>p.time>=viewStart && p.time<=viewEnd);
    visible=[];
    // Keep targets individually clickable at full-song zoom.
    for(const point of inside.sort((a,b)=>b.rank-a.rank || (b.weight||0)-(a.weight||0))){
      const x=percent(point.time)*w/100;
      if(visible.some(p=>Math.abs(x-percent(p.time)*w/100)<17))continue;
      visible.push(point);
    }
    visible.sort((a,b)=>a.time-b.time);
    const buttons=visible.map(p=>{
      const x=percent(p.time),btn=document.createElement("button");
      ctx.fillStyle=p.rank===1?"#afbac455":"#efcb8990";
      ctx.fillRect(Math.min(w-1,Math.round(x*w/100)),0,1,h);
      btn.type="button";btn.style.left=x+"%";btn.dataset.time=p.time;
      btn.className="cue-rank-"+p.rank;btn.textContent=symbols[p.rank];
      btn.title=format(p.time)+" · "+p.label;btn.setAttribute("aria-label",btn.title);
      return btn;
    });
    rail.replaceChildren(...buttons);
    $("trim-cue-info").textContent=visible.length?[3,2,1].filter(rank=>visible.some(p=>p.rank===rank))
      .map(rank=>symbols[rank]+" "+({3:"歌词边界",2:"音量停顿",1:"八拍参考"})[rank]).join("　"):"此范围暂无推荐点";
  }
  function snap(time,low,high){
    const t=clamp(time,low,high);
    if(!$("trim-snap").checked)return t;
    let distance=Math.min(.4,9*(viewEnd-viewStart)/Math.max(1,lane.clientWidth)),nearest=t;
    for(const p of visible){
      const d=Math.abs(p.time-t);
      if(p.time>=low && p.time<=high && d<=distance){distance=d;nearest=p.time;}
    }
    return nearest;
  }
  $("trim-marks").onclick=e=>{
    const btn=e.target.closest("button[data-time]");if(!btn)return;
    const t=Number(btn.dataset.time),out=$("trim-edge").value==="out";
    if(out?t-settings.from<min-1e-9:settings.to-t<min-1e-9){
      notify(out?"出点需在入点之后至少 0.1 秒":"入点需在出点之前至少 0.1 秒",true);return;
    }
    stop();commit(out?settings.from:t,out?t:settings.to);onPosition(t);
  };
  $("trim-tail").onclick=()=>listen(Math.max(settings.from,settings.to-2));
  function waveform(){
    if(!lane.clientWidth)return;
    const w=lane.clientWidth,h=lane.clientHeight,dpr=Math.min(2,devicePixelRatio);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);
    if(score.waveform)paintWave(ctx,score.waveform,w,h,x=>viewStart+x/w*(viewEnd-viewStart),false);
    else{
      ctx.fillStyle="#80c4b7";
      for(let x=0;x<w;x+=2){
        const amp=(score.wave[Math.min(score.wave.length-1,Math.floor((viewStart+x/w*(viewEnd-viewStart))/duration*score.wave.length))]||0)/100;
        ctx.fillRect(x,(1-amp)*h/2,1,Math.max(1,amp*h));
      }
    }
    paintMarks(ctx,w,h);
  }
  function stop(){
    active=false;token++;cancelAnimationFrame(raf);
    if(source){
      source.onended=null;source.stop();source.disconnect();source=null;
    }
    $("trim-listen").textContent="▶ 试听选区";
  }
  async function listen(requested){
    stop();
    const end=settings.to,t=clamp(requested,settings.from,end);
    onPosition(t);
    if(t>=end)return;
    const id=token;active=true;
    $("trim-listen").textContent="Ⅱ 暂停试听";
    try{
      context??=new AudioContext();
      const [,buffer]=await Promise.all([context.resume(),loadAudio()]);
      if(id!==token)return;
      const until=Math.min(end,buffer.duration);
      if(t>=until){onPosition(end);stop();return;}
      const node=context.createBufferSource();
      node.buffer=buffer;node.connect(context.destination);
      const when=context.currentTime;
      // Schedule the audio cutoff on the audio clock, independent of UI frame timing.
      node.start(when,t,until-t);
      source=node;
      node.onended=()=>{
        if(id!==token)return;
        node.disconnect();source=null;
        onPosition(end);
        if($("trim-loop").checked)listen(settings.from);
        else stop();
      };
      function tick(){
        if(id!==token)return;
        onPosition(Math.min(until,t+context.currentTime-when));
        raf=requestAnimationFrame(tick);
      }
      tick();
    }catch(e){if(id===token){stop();notify("试听失败 · "+e.message,true);}}
  }
  function toggle(){
    if(active){stop();return;}
    const t=getPosition();
    listen(t>=settings.to?settings.from:t);
  }
  $("trim-listen").onclick=toggle;
  const timeAt=e=>viewStart+clamp((e.clientX-lane.getBoundingClientRect().left)/lane.clientWidth,0,1)*(viewEnd-viewStart);
  lane.onpointerdown=e=>{
    if(gesture || e.button!==0)return;
    if(["in","out"].includes(e.target.dataset.trim))$("trim-edge").value=e.target.dataset.trim;
    stop();gesture={id:e.pointerId,type:e.target.dataset.trim||"range",t:timeAt(e),x:e.clientX,
      a:settings.from,b:settings.to,from:settings.from,to:settings.to,moved:false};
    lane.setPointerCapture(e.pointerId);e.preventDefault();
  };
  function drag(e){
    const g=gesture;if(!g || e.pointerId!==g.id)return;
    if(!g.moved && Math.abs(e.clientX-g.x)<3)return;
    g.moved=true;const t=timeAt(e),delta=t-g.t;
    if(g.type==="in")g.from=snap(g.a+delta,0,g.b-min);
    else if(g.type==="out")g.to=snap(g.b+delta,g.a+min,duration);
    else if(g.type==="move"){g.from=clamp(g.a+delta,0,duration-(g.b-g.a));g.to=g.from+(g.b-g.a);}
    else{g.from=snap(Math.min(g.t,t),0,duration-min);g.to=snap(Math.max(g.t,t),g.from+min,duration);}
    paintRange(g.from,g.to);cursor(g.type==="out"?g.to:g.from);
  }
  lane.onpointermove=drag;
  lane.onpointerup=e=>{
    const g=gesture;if(!g || e.pointerId!==g.id)return;
    drag(e);gesture=null;lane.releasePointerCapture(e.pointerId);
    if(g.moved){commit(g.from,g.to);return;}
    if(g.type==="range")listen(timeAt(e));
    else if(g.type==="in" || g.type==="out")onPosition(g.type==="in"?settings.from:settings.to);
  };
  lane.onpointercancel=lane.onlostpointercapture=()=>{if(gesture){gesture=null;paintRange();cursor(getPosition());}};
  const observer=new ResizeObserver(waveform);observer.observe(lane);
  function syncRange(){
    if(settings.from<viewStart || settings.to>viewEnd){viewStart=0;viewEnd=duration;}
    const zoomed=viewStart>0 || viewEnd<duration;
    $("trim-zoom").textContent=zoomed?"查看全曲":"放大选区";
    $("trim-zoom").disabled=!zoomed && settings.to-settings.from>=duration-.001;
    $("trim-ruler").innerHTML=[0,.25,.5,.75,1].map(k=>`<span>${format(viewStart+(viewEnd-viewStart)*k)}</span>`).join("");
    paintRange();cursor(getPosition());waveform();
  }
  $("trim-zoom").onclick=()=>{
    if(viewStart>0 || viewEnd<duration){viewStart=0;viewEnd=duration;}
    else{const pad=(settings.to-settings.from)*.15;viewStart=Math.max(0,settings.from-pad);viewEnd=Math.min(duration,settings.to+pad);}
    syncRange();
  };
  refreshPoints();syncRange();
  return {paintRange,syncRange,cursor,refreshPoints,stop,toggle,get active(){return active;},
    dispose(){stop();observer.disconnect();if(context)context.close();}};
}
