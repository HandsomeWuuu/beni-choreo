import {rehearsal,sameBeatGroup,sameBeatPoseSpans,simulationView} from "./rehearsal.js?v=axis-library4";
import {axes, skills, groupTemplates, templateGroup} from "./motion-studio.js?v=axis-library4";

import {actionAxes,actionCatalogGroups,actionCombinationGroups,actionFamilies,composites,flipSkills} from "./dance-library.js?v=axis-library4";
import {axisCoverageView} from "./axis-catalog.js?v=axis-library4";

const sections={
  move:{title:"同拍动作组",hint:"多个动作在同一拍叠加"},
  preset:{title:"组合舞段",hint:"按顺序试跳内置舞段"},
  mine:{title:"自定义组合舞段",hint:"创建、编辑和试跳自己的舞段"}
};
const amplitudeKey="beni.rehearsal.amplitude.v1";
const beatChoices=[1,2,4,8],repeatChoices=[1,2,3,4,6,8];

function readDefaultAmplitude(){
  try{
    const n=Number(localStorage.getItem(amplitudeKey));
    if(Number.isInteger(n) && n>=1 && n<=100)return n;
  }catch{/* The current rehearsal can still be adjusted without browser storage. */}
  return null;
}
const adjustable=p=>p.skill!=="rest" && !skills[p.skill].command;

export function createGroupTest({studio,card,esc,getState,useMove}) {
  const $=id=>document.getElementById(id);
  const lastPick={};
  const timing={bpm:96,beats:4,repeat:1};
  let actionsOnly=false,homePick,homeAmplitude,selectedBeat=-1;
  let linkedPreset=new URLSearchParams(location.search).get("preset");
  let section="move",key,selected=0,solo=false,plan,scene,controller,frame,playing=false,live=false,position=0;
  const viewpoint={},homeViewpoint={axisDistance:.68};
  const jumpViewpoint={axisDistance:.90,offset:[.76,-.46,.22],targetHeight:.19};
  const flipViewpoint={axisDistance:.94,offset:[.73,-.64,.23],targetHeight:.19};
  const cast={formation:"line",members:[{skinId:"white",prop:"none"}]};
  let preferred=readDefaultAmplitude(),override=null;
  function sourceGroup(){
    if(key.startsWith("move:")){
      const skill=key.slice(5);
      if(!skills[skill])return null;
      return sameBeatGroup(skill,actionsOnly?timing:undefined);
    }
    const [type,index]=key.split("-");
    return type==="mine"?studio.book.groups[+index]:templateGroup(+index);
  }
  function group(){
    const g=sourceGroup();
    if(!g)return null;
    const peak=g.parts.reduce((max,p)=>adjustable(p)?Math.max(max,p.amplitude):max,0);
    const amplitude=(actionsOnly?homeAmplitude:override) ?? preferred ?? (peak || 85);
    const parts=g.parts.map(p=>adjustable(p) && peak!==amplitude?
      {...p,amplitude:Math.max(1,Math.round(p.amplitude*amplitude/peak))}:p);
    return {...g,parts,amplitude};
  }
  function actionCatalog(){
    const combinations=actionCombinationGroups(),groups=actionCatalogGroups(combinations);
    const families=actionFamilies.map(family=>{
      const members=groups.filter(group=>group.filter===family);
      const count=members.reduce((total,group)=>total+group.moves.length,0);
      const coverage=axisCoverageView(combinations.filter(group=>group.filter===family),esc);
      const cards=members.map(({name,moves,axes:groupAxes})=>`
        <section class="action-group" data-action-group="${esc(name)}">
          <h3>${esc(name)}${groupAxes?`<small>${groupAxes.length>3?`${groupAxes.length} 轴 · `:""}${moves.length} 个</small>`:""}</h3>
          <div class="action-group-grid">${moves.map(([id,move])=>`
            <button type="button" data-action-move="${esc(id)}" aria-pressed="false">
              <strong>${esc(move.name)}</strong><small>${[...(groupAxes?[]:Object.keys(move.mix).map(axis=>actionAxes[axis])),
                ...(move.simulationOnly?["仿真"]:[]),...(move.jumpPhase?["起跳"]:[]),
                ...(flipSkills.includes(id)?["分镜示意"]:[])].join(" · ")}</small>
            </button>`).join("")}</div>
        </section>`).join("");
      return `<details class="catalog-family" name="action-family" data-action-family="${esc(family)}">
        <summary><strong>${esc(family)}</strong><span>${count} 个动作</span></summary>
        <div class="catalog-family-body">${coverage}${cards || '<p class="section-note">这一类还没有同拍动作。</p>'}</div>
      </details>`;
    }).join("");
    return card("动作列表",`
      <div class="actions-catalog-head">
        <input id="action-search" type="search" placeholder="搜索动作或运动轴" aria-label="搜索动作">
      </div>
      <div id="action-results"><div id="action-choices" aria-label="动作列表">${families}</div>
        <p id="action-empty" role="status" hidden>没找到匹配的动作。</p></div>`,
      `<span class="actions-count">${groups.reduce((count,group)=>count+group.moves.length,0)} 个动作</span>`);
  }
  function page(focused=false){
    actionsOnly=focused;
    const selection=`
      <div id="gt-sections" role="group" aria-label="试跳分类">${Object.entries(sections).map(([id,{title,hint}])=>
        `<button type="button" data-section="${id}" aria-pressed="false"><strong>${title}</strong><small>${hint}</small></button>`).join("")}</div>
      <div class="workshop-tools"><label><span id="gt-picker-label"></span><select id="gt-group"></select></label>
      <label>测试范围<select id="gt-scope"><option value="all">整组</option><option value="one">只测选中步骤</option></select></label>
      <a id="gt-edit" class="foundation-link" href="#dance">用于选中舞段</a><a id="gt-new" href="#sequence" class="foundation-link" hidden>＋ 新建舞段</a></div>
      `;
    const amplitude=`<div class="workshop-tools gt-amplitude"><label for="gt-amplitude">强度 <output id="gt-percent" for="gt-amplitude"></output>
        <input id="gt-amplitude" type="range" min="1" max="100" step="1"></label>
        <button id="gt-save-amplitude" type="button">保存为默认</button><span id="gt-default" role="status"></span></div>`;
    const steps=`<div id="gt-steps" class="motion-library" aria-label="动作组步骤"></div><p id="gt-meta" class="section-note"></p>`;
    const controls=actionsOnly?`<div class="action-parameters">
      <div class="action-timing">
        <label>速度（BPM）<input id="gt-bpm" type="number" min="40" max="180" step="1" value="${timing.bpm}"></label>
        <label>每轮拍数<select id="gt-beats">${beatChoices.map(n=>`<option value="${n}">${n} 拍</option>`).join("")}</select></label>
        <label>重复轮数<select id="gt-repeat">${repeatChoices.map(n=>`<option value="${n}">${n} 轮</option>`).join("")}</select></label>
      </div>${amplitude}
      </div><div id="action-beats" aria-label="每轮节拍"></div>`:"";
    const transport=`<div class="workshop-tools action-transport"><button class="primary" id="gt-sim" disabled>仿真试跳</button><button id="gt-live" disabled>真机试跳</button><button id="gt-stop" class="danger" disabled>停止</button>
      <output id="gt-status" role="status"></output></div>${actionsOnly?'<p class="section-note" id="action-live-readiness"></p>':""}`;
    const preview=card(actionsOnly?'<span id="action-title"></span>':"试跳场景",`
      ${actionsOnly?steps:""}
      ${actionsOnly?transport:""}
      <div id="gt-model">${simulationView(axes,"动作组 MuJoCo 预演")}</div>
      ${controls}
      <div class="group-position"><input type="range" id="gt-time" aria-label="试跳位置" min="0" max="0" value="0" step=".01"><output id="gt-clock"></output></div>
      <strong id="gt-current"></strong><div class="dance-readings" aria-label="六轴指令">${Object.entries(axes).map(([id,a])=>`<div><span>${a.label}</span><b id="gt-axis-${id}" style="color:${a.color}">0%</b></div>`).join("")}</div>
      ${actionsOnly?"":transport}
      <details id="gt-report"><summary>逐步检查仿真响应</summary>
      <table class="sim-metrics"><thead><tr><th>步骤</th><th>轴</th><th>目标范围</th><th>仿真响应范围</th></tr></thead><tbody id="gt-results"></tbody></table>
      <button id="gt-copy" disabled>复制测试结果</button></details>`);
    if(actionsOnly)return `<div id="group-test" class="actions-home"><div hidden>${selection}</div>${actionCatalog()}${preview}</div>`;
    return '<div id="group-test">'+card("选择试跳内容",selection+amplitude+steps)+preview+'</div>';
  }
  function paint(t,signalOverride){
    position=t;
    $("gt-time").value=t;$("gt-clock").textContent=t.toFixed(2)+" / "+plan.duration.toFixed(2)+" 秒";
    if(!plan.parts.length){
      $("gt-current").textContent="";
      for(const id of Object.keys(axes))$("gt-axis-"+id).textContent="—";
      return;
    }
    const {entry,repeat,signal}=plan.at(t);
    const part=entry.part,move=skills[part.skill];
    const primary=Object.keys(move.mix)[0] || "height";
    if(!live || actionsOnly)scene?.draw(t,primary,0);
    if(actionsOnly){
      const beat=(playing || live || t>0) && t<plan.duration?Math.floor(t/plan.seconds)%part.beats:-1;
      if(beat!==selectedBeat){
        const markers=$("action-beats").children;
        markers[selectedBeat]?.classList.remove("current");
        markers[beat]?.classList.add("current");
        selectedBeat=beat;
      }
    }
    $("gt-current").textContent=`第 ${entry.index+1} 步 · ${move.name} · 第 ${repeat} / ${part.repeat} 轮`;
    for(const id of Object.keys(axes))$("gt-axis-"+id).textContent=Math.round(((signalOverride ?? signal)[id] || 0)*100)+"%";
    for(const el of $("gt-steps").children)el.classList.toggle("gt-active",Number(el.dataset.index)===entry.index);
  }
  function liveIssue(){
    if(plan?.timingIssue)return plan.timingIssue;
    if(plan?.parts.some(({part})=>skills[part.skill].simulationOnly))return "所选舞步仅供 MuJoCo 预演";
    const s=getState();
    if(s.mode!=="live")return "连接 BENI 后可真机试跳";
    if(s.driveIssue==="等待机身起身并进入活动状态" && plan?.parts[0]?.part.skill==="rise")return "";
    return s.driveIssue || "";
  }
  function sync(){
    if(!$("gt-group"))return;
    const empty=!plan?.parts.length;
    $("gt-group").disabled=live;$("gt-scope").disabled=live || empty;
    const fixed=!plan?.parts.some(({part})=>adjustable(part));
    $("gt-amplitude").disabled=live || fixed;$("gt-save-amplitude").disabled=live || fixed;
    $("gt-steps").inert=live;$("gt-time").disabled=live || empty;
    $("gt-edit").inert=live;$("gt-new").inert=live;$("gt-sections").inert=live;
    $("gt-sim").disabled=playing || live || empty || !scene;
    $("gt-live").disabled=playing || live || empty || !!liveIssue();
    $("gt-live").title=liveIssue() || "在已连接的 BENI 上从头执行当前测试范围";
    $("gt-stop").disabled=!playing && !live;
    if(actionsOnly){
      $("action-choices").inert=live;
      for(const id of ["gt-bpm","gt-beats","gt-repeat"])$(id).disabled=live;
      $("action-live-readiness").textContent=liveIssue() || "真机已就绪";
    }
  }
  function stop(){
    cancelAnimationFrame(frame);
    if(live)studio.stop();
    if(playing){playing=false;if($("gt-status"))$("gt-status").textContent="已停止";}
    sync();
  }
  function dispose(){
    stop();controller?.abort();scene?.dispose();scene=null;
  }
  function labels(){
    const g=group();$("gt-group").value=key;$("gt-scope").value=solo?"one":"all";
    $("gt-meta").textContent=g.bpm+" BPM · "+g.parts.length+" 步 · 当前范围 "+plan.duration.toFixed(2)+" 秒";
    $("gt-amplitude").value=g.amplitude;$("gt-percent").textContent=g.amplitude+"%";
    $("gt-default").textContent=preferred===null?"默认跟随原谱":"默认 "+preferred+"%";
    if(g.parts.filter(adjustable).length>1)$("gt-meta").textContent+=" · 幅度按整组最强一步计算，各步保留力度比例";
    if(plan.parts.some(({part})=>skills[part.skill].landingY))$("gt-meta").textContent+=" · 横向落点为编舞预演，真机执行原地起跳";
    const single=key.startsWith("move:");
    $("gt-scope").parentElement.hidden=g.parts.length<=1;
    if(single)$("gt-meta").textContent=skills[key.slice(5)].hint+(actionsOnly?"":" · "+$("gt-meta").textContent);
    if(actionsOnly){
      $("action-title").textContent=g.name;
      $("gt-sim").textContent=flipSkills.includes(g.parts[0].skill)?"分镜预演":"仿真试跳";
      const beats=$("action-beats");
      if(beats.children.length!==g.parts[0].beats){
        beats.replaceChildren(...Array.from({length:g.parts[0].beats},(_,i)=>{
          const marker=document.createElement("span");
          marker.textContent=i+1;
          return marker;
        }));
        selectedBeat=-1;
      }
    }
    $("gt-edit").href=single?"#dance":"#sequence";
    $("gt-edit").textContent=single?"用于选中舞段 →":section==="preset"?"复制到自定义舞段并编辑 →":"编辑舞段 →";
    const steps=$("gt-steps");
    steps.setAttribute("aria-label",single?"同拍叠加的动作":"舞段步骤");
    if(single){
      const move=skills[key.slice(5)];
      const labels=move.layers?.map(l=>skills[l.skill].name) ?? Object.keys(move.mix).map(axis=>actionAxes[axis]);
      if(move.jumpPhase)labels.push("原地起跳");
      steps.innerHTML=labels.map(label=>`<span class="gt-layer">${esc(label)}</span>`).join('<span aria-hidden="true">＋</span>');
      return;
    }
    steps.innerHTML=g.parts.map((p,i)=>`<button type="button" data-index="${i}" aria-pressed="${i===selected}" style="--ink:${axes[Object.keys(skills[p.skill].mix)[0]]?.color ?? "#ccc"}"><span><strong>${i+1}. ${esc(skills[p.skill].name)}</strong><small>${p.beats} 拍 × ${p.repeat} 轮 · ${skills[p.skill].landingY?"横移预演":skills[p.skill].command?"固件指令":p.amplitude+"%"}</small></span></button>`).join("") || "这个组还没有动作。";
  }
  async function prepare(startTime=0){
    dispose();
    const rehearsalGroup=group();
    const poseSpans=actionsOnly?sameBeatPoseSpans(rehearsalGroup.parts[0].skill):undefined;
    plan=rehearsal(rehearsalGroup,selected,solo,{fullStroke:actionsOnly});
    const root=$("gt-model");
    root.hidden=!plan.parts.length;
    $("gt-results").replaceChildren();$("gt-copy").disabled=true;
    root.querySelector(".sim-reading").textContent="";
    $("gt-time").max=plan.duration;labels();paint(Math.min(startTime,plan.duration));sync();
    if(!plan.parts.length){$("gt-status").textContent="请在顺序编排中添加动作";return;}
    if(plan.timingIssue){$("gt-status").textContent=plan.timingIssue;return;}
    $("gt-status").textContent="正在准备 MuJoCo 场景…";
    controller=new AbortController();const {signal}=controller;
    try{
      const {preparePhysics}=await import("./dance-physics.js?v=axis-library1");
      signal.throwIfAborted();
      const flip=flipSkills.includes(rehearsalGroup.parts[0]?.skill);
      const camera=actionsOnly?(flip?flipViewpoint:plan.jumpTimes.length?jumpViewpoint:homeViewpoint):viewpoint;
      const model=await preparePhysics({root,start:0,end:plan.duration,viewpoint:camera,ensemble:cast,stage:actionsOnly,poseSpans,
        sample:t=>plan.at(t).signal,story:plan.story,hits:plan.hits,jumpTimes:plan.jumpTimes,signal,onProgress:()=>{}});
      if(signal.aborted){model.dispose();return;}
      scene=model;
      if(actionsOnly)scene.changeLook("atrium");
      renderReport();paint(position);
      if(solo || key.startsWith("move:")){
        const {mix}=skills[plan.parts[0].part.skill];
        const primary=Object.keys(mix)[0];
        if(primary==="roll" && !mix.forward)scene.frontView();
        if(primary==="pitch")scene.sideView();
      }
      if(!live)$("gt-status").textContent="就绪";sync();
    }catch(e){if(!signal.aborted){$("gt-status").textContent="仿真加载失败 · "+e.message;sync();}}
  }
  function renderReport(){
    const sec=60/group().bpm;
    for(const {part,index,begin,end} of plan.parts){
      const move=skills[part.skill],label=(index+1)+". "+move.name;
      function row(...values){
        const tr=$("gt-results").insertRow();
        for(const v of values)tr.insertCell().textContent=v;
      }
      if(move.command && move.command!=="jump"){row(label,"—","固件指令","分镜示意");continue;}
      if(part.skill==="rest"){row(label,"—","回中","—");continue;}
      for(const id of Object.keys(move.mix)){
        const r=scene.responseRange(begin*sec,end*sec,id);
        if(r)row(label,axes[id].label,move.command?"起跳触发":r.target,r.actual);
      }
    }
    $("gt-copy").disabled=false;
  }
  function playSim(){
    if(!scene || live || playing)return;
    if(actionsOnly || position>=plan.duration-.001)position=0;
    const flip=actionsOnly && flipSkills.includes(key.slice(5));
    const from=position,start=performance.now();playing=true;sync();$("gt-status").textContent=flip?"分镜预演中":"仿真中";
    function tick(){
      const t=Math.min(plan.duration,from+(performance.now()-start)/1000);
      paint(t);
      if(t<plan.duration)frame=requestAnimationFrame(tick);
      else {playing=false;$("gt-status").textContent=flip?"分镜播放完毕":"试跳完毕";sync();}
    }
    tick();
  }
  function playLive(){
    if(live || playing || !plan.parts.length || liveIssue())return;
    live=true;$("gt-model").hidden=!actionsOnly;$("gt-status").textContent="真机执行中";sync();
    const started=studio.playTest({parts:plan.parts.map(p=>p.part),bpm:group().bpm,fullStroke:actionsOnly,
      sample:actionsOnly?t=>plan.at(t).signal:undefined,onTick:paint,onStop:message=>{
      live=false;if(!$("gt-group"))return;
      $("gt-model").hidden=false;$("gt-status").textContent=message;paint(position,{});sync();
    }});
    if(!started){live=false;$("gt-model").hidden=false;$("gt-status").textContent=liveIssue() || "未开始";sync();}
  }
  function showSection(id){
    section=id;
    const picker=$("gt-group");
    picker.replaceChildren();
    if(id==="move"){
      for(const [skill,m] of composites())picker.add(new Option(m.name,"move:"+skill));
    }else if(id==="preset"){
      const buckets=new Map();
      groupTemplates.forEach((g,i)=>{
        const label=g.category ?? "常规舞段";
        if(!buckets.has(label)){
          const bucket=document.createElement("optgroup");
          bucket.label=label;picker.append(bucket);buckets.set(label,bucket);
        }
        buckets.get(label).append(new Option(g.name,"preset-"+i));
      });
    }else{
      studio.book.groups.forEach((g,i)=>picker.add(new Option(g.name,"mine-"+i)));
    }
    picker.value=lastPick[id] ?? (id==="mine"?"mine-"+studio.book.current:picker.options[0].value);
    if(picker.selectedIndex<0)picker.selectedIndex=0;
    key=picker.value;
    $("gt-picker-label").textContent=sections[id].title;
    $("gt-new").hidden=id!=="mine";
    for(const btn of $("gt-sections").children)btn.setAttribute("aria-pressed",String(btn.dataset.section===id));
  }
  function bind(){
    preferred=readDefaultAmplitude();override=null;
    if(linkedPreset && !actionsOnly){
      const index=groupTemplates.findIndex(t=>t.id===linkedPreset);
      if(index>=0){section="preset";lastPick.preset="preset-"+index;}
      linkedPreset=null;
    }
    if(actionsOnly){
      const previousSection=section;
      showSection("move");
      section=previousSection;
      const choices=$("action-choices"),results=$("action-results");
      const buttons=Array.from(choices.querySelectorAll("[data-action-move]"));
      const search=$("action-search"),families=Array.from(choices.children);
      let searching=false,priorFamily;
      function selectMove(id){
        homePick=id;key="move:"+id;selected=0;solo=false;
        for(const button of buttons)button.setAttribute("aria-pressed",String(button.dataset.actionMove===id));
      }
      selectMove(homePick ?? buttons[0].dataset.actionMove);
      choices.onclick=event=>{
        const id=event.target.closest("[data-action-move]")?.dataset.actionMove;
        if(!id || id===homePick || live)return;
        selectMove(id);prepare();
      };
      function filterActions(){
        const terms=search.value.trim().toLowerCase().split(/[\s+＋]+/).filter(Boolean);
        const hasSearch=terms.length>0;
        if(hasSearch && !searching)priorFamily=families.find(family=>family.open);
        for(const family of families){
          const groups=Array.from(family.querySelectorAll("[data-action-group]"));
          for(const group of groups){
            let matches=0;
            for(const button of group.querySelectorAll("[data-action-move]")){
              const move=skills[button.dataset.actionMove];
              const text=`${button.textContent} ${move.hint} ${group.dataset.actionGroup} ${family.dataset.actionFamily}`.toLowerCase();
              button.hidden=!terms.every(term=>text.includes(term));
              if(!button.hidden)matches++;
            }
            group.hidden=hasSearch && matches===0;
          }
          const coverage=family.querySelector(".axis-coverage");
          if(coverage)coverage.hidden=hasSearch;
          family.hidden=hasSearch && groups.every(group=>group.hidden);
          if(hasSearch){
            family.removeAttribute("name");
            family.open=!family.hidden;
          }else if(searching){
            family.open=family===priorFamily;
            family.setAttribute("name","action-family");
          }
        }
        searching=hasSearch;
        $("action-empty").hidden=families.some(family=>!family.hidden);
        results.scrollTop=0;
      }
      search.oninput=filterActions;
      for(const field of ["bpm","beats","repeat"]){
        const input=$("gt-"+field);
        input.value=timing[field];
        input.onchange=()=>{
          const value=Number(input.value);
          if(live || !input.value || !input.checkValidity()){input.value=timing[field];return;}
          timing[field]=value;prepare();
        };
      }
    }else showSection(section);
    selected=Math.min(selected,Math.max(0,group().parts.length-1));
    function resetRange(){selected=0;solo=false;override=null;prepare();}
    $("gt-sections").onclick=e=>{
      const id=e.target.closest("button")?.dataset.section;
      if(!id || id===section || live)return;
      lastPick[section]=key;showSection(id);resetRange();
    };
    $("gt-group").onchange=e=>{lastPick[section]=key=e.target.value;resetRange();};
    $("gt-new").onclick=()=>{studio.newGroup();fromEditor();};
    const slider=$("gt-amplitude");
    slider.oninput=()=>{
      if(playing)stop();
      $("gt-percent").textContent=slider.value+"%";
    };
    slider.onchange=()=>{
      if(live)return;
      if(actionsOnly)homeAmplitude=slider.valueAsNumber;
      else override=slider.valueAsNumber;
      prepare(actionsOnly?0:position);
    };
    $("gt-save-amplitude").onclick=()=>{
      const value=slider.valueAsNumber;
      try{
        localStorage.setItem(amplitudeKey,String(value));preferred=value;
        $("gt-default").textContent="已保存默认幅度 "+value+"%";
      }catch{$("gt-default").textContent="浏览器无法保存默认幅度，本次试跳仍可使用";}
    };
    $("gt-scope").onchange=e=>{solo=e.target.value==="one";prepare();};
    $("gt-steps").onclick=e=>{
      const btn=e.target.closest("[data-index]");if(!btn || live)return;
      selected=Number(btn.dataset.index);
      if(solo)prepare();else {stop();labels();paint(plan.parts[selected].begin*60/group().bpm);}
    };
    $("gt-copy").onclick=async()=>{
      const text=[group().name+" · "+$("gt-meta").textContent,"步骤 / 轴 / 目标 / 仿真响应",
        ...Array.from($("gt-results").rows,r=>Array.from(r.cells,c=>c.textContent).join(" / "))].join("\n");
      try{await navigator.clipboard.writeText(text);if($("gt-status"))$("gt-status").textContent="测试结果已复制";}
      catch{if($("gt-status"))$("gt-status").textContent="可选中表格文字复制";}
    };
    $("gt-time").oninput=e=>{if(!live){stop();paint(+e.target.value);}};
    $("gt-edit").onclick=()=>{if(key.startsWith("move:")){useMove(key.slice(5),override ?? preferred);return;}const [type,i]=key.split("-");studio.editGroup(+i,type==="preset");fromEditor();};
    $("gt-sim").onclick=playSim;$("gt-live").onclick=playLive;$("gt-stop").onclick=stop;
    prepare();
  }
  window.addEventListener("keydown",e=>{if(e.key==="Escape" && $("gt-group"))stop();});
  document.addEventListener("visibilitychange",()=>{if(document.hidden && $("gt-group"))stop();});
  function fromEditor(){section="mine";lastPick.mine="mine-"+studio.book.current;selected=0;solo=false;}
  return {page,bind,sync,stop,leave:dispose,fromEditor};
}
