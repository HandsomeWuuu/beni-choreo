import {jumpTimingIssue,simulationView} from "./rehearsal.js?v=axis-library4";
import {bindSequencePreview} from "./sequence-preview.js?v=axis-library4";
import {bindStepSorting} from "./motion-sort.js?v=edit1";
import {jumpCue,movementSignal} from "./dance-moves.js?v=axis-library4";
import {availableSkills,skills} from "./dance-library.js?v=axis-library4";
export {skills};
export const axes = {
  turn:   {label:"转向", center:1000, color:"#ffc285"},
  pitch:  {label:"俯仰", center:31,   color:"#9cdac6"},
  roll:   {label:"横滚", center:31, max:63, color:"#b8b2ed"},
  forward:{label:"前后", center:1000, color:"#a4c9f3"},
  gimbal: {label:"云台", center:1000, color:"#f1afa7"},
  height: {label:"高度", center:15, max:31, color:"#c6d68f"},
};
const storageKey = "beni.motion.groups.v1";
function step(skill,beats=4,amplitude=85) {
  return {skill,beats,amplitude,repeat:1};
}
export const groupTemplates=[
  {name:"退步回望",bpm:100,parts:["retreat","lookLeft","backSway","lookRight"]},
  {name:"交叉换边",bpm:116,parts:["cross","press","leftTurn","cross","press","rightTurn"]},
  {name:"四向问答",bpm:110,parts:["lookLeft","lookRight","lookUp","lookDown"]},
  {name:"开场问好",bpm:96,parts:["greeting","salute","backGlance"]},
  {name:"副歌摆肩",bpm:112,parts:["swing","doubleShoulder","nodGroove","springTurn"]},
  {name:"谢幕回望",bpm:88,parts:["moonGaze","shoulderPeek","salute","backGlance"]},
  {name:"前翻 · 探步亮相",bpm:108,category:"空翻舞段",parts:[
    step("greeting",4,90),step("lookDown",2,84),step("flipFront",4),step("doubleShoulder",4,96),step("lookUp",2,89)
  ]},
  {name:"后翻 · 回眸望月",bpm:96,category:"空翻舞段",parts:[
    step("backGlance",4,94),step("moonGaze",2,87),step("flipBack",4),step("swing",4,91),step("salute",2,85)
  ]},
  {name:"左翻 · 交叉切拍",bpm:112,category:"空翻舞段",parts:[
    step("cross",4,92),step("lookLeft",2,86),step("flipLeft",4),step("springTurn",2,96),step("lowBow",4,88)
  ]},
  {name:"右翻 · 弹肩回望",bpm:104,category:"空翻舞段",parts:[
    step("doubleShoulder",2,95),step("lookRight",2,88),step("flipRight",4),step("backSway",4,92),step("shoulderPeek",4,87)
  ]},
  {name:"双侧翻 · 左右对答",bpm:104,category:"空翻舞段",parts:[
    step("shoulderPeek",4,90),step("lookLeft",2,86),step("flipLeft",4),step("doubleShoulder",4,94),
    step("cross",4,91),step("lookRight",2,86),step("flipRight",4),step("nodGroove",4,96),step("salute",4,85)
  ]},
  {id:"frog-laugh",name:"奶蛙 · 捧腹大笑与左右跳",category:"趣味舞段",bpm:108,parts:[
    step("laughUp",4,100),step("laughDown",4,100),step("hopStepLeft",2),step("hopStepRight",2)
  ]},
  {id:"front-facing-side-step",name:"云台朝前 · 左移右移回位（8 拍）",bpm:96,parts:[
    step("stageLeft",4,90),step("stageRight",4,90)
  ]},
];
const cycles = [2,4,8], repeats = [1,2,3,4,6,8];
const length = part => part.beats * part.repeat;
const beatsIn = parts => parts.reduce((sum, part)=>sum+length(part),0);
const color = skill => axes[Object.keys(skills[skill].mix)[0]]?.color ?? "#b4b7af";
const integers = (v,min,max) => Number.isInteger(v) && v>=min && v<=max;

export function loadBook() {
  try {
    const book = JSON.parse(localStorage.getItem(storageKey));
    if (book?.groups?.length && integers(book.current,0,book.groups.length-1) &&
      book.groups.every(g=>typeof g.name==="string" && integers(g.bpm,40,180) &&
        Array.isArray(g.parts) && g.parts.every(p=>Object.hasOwn(skills,p.skill) &&
          integers(p.amplitude,1,100) && cycles.includes(p.beats) && repeats.includes(p.repeat)))) return book;
  } catch { /* Use the starter group when storage is unavailable. */ }
  return {current:0, groups:[{name:"摆动练习", bpm:96, parts:["sway","nod","pan"].map(skill=>step(skill))}]};
}

export function templateGroup(index) {
  const t=groupTemplates[index];
  return {name:t.name,bpm:t.bpm,parts:t.parts.map(part=>typeof part==="string"?step(part):{...part})};
}

export function sampleCycle(skill,phase,amplitude) {
  return movementSignal(skills[skill],phase,amplitude/100);
}
function sample(part,beat) {
  return sampleCycle(part.skill,beat/part.beats,part.amplitude);
}

export function signalFrame(signal, fullStroke=false) {
  return Object.fromEntries(Object.entries(axes).map(([axis,{center,max=2*center}])=>{
    const value=signal[axis] ?? 0;
    const span=fullStroke && value>0 ? max-center : center;
    return [axis,center+Math.round(span*value)];
  }));
}

export function createMotionStudio({card,esc,notice,getState,driveData,sendHold,button}) {
  const book = loadBook();
  const group = () => book.groups[book.current];
  const $ = id => document.getElementById(id);
  let selected = 0, solo = false, run = null, timer, storageFailed = false;
  const parts = () => solo ? group().parts.slice(selected,selected+1) : group().parts;

  const histories=new WeakMap();
  let sliding=false,simulation;
  function preview(whole=false,play=true){
    if(!run)simulation?.show(group(),selected,whole,play);
  }
  function leave(){
    simulation?.dispose();simulation=null;
  }
  function history(){
    const g=group();
    if(!histories.has(g))histories.set(g,{undo:[],redo:[]});
    return histories.get(g);
  }
  const snapshot=()=>({group:structuredClone(group()),selected});
  function remember(){
    const h=history();
    h.undo.push(snapshot());
    if(h.undo.length>50)h.undo.shift();
    h.redo.length=0;
  }
  function restore(direction){
    const h=history(),value=h[direction].pop();
    if(!value)return;
    h[direction==="undo"?"redo":"undo"].push(snapshot());
    Object.assign(group(),value.group);selected=value.selected;
    save();render();
    preview(true,false);
    if(group().parts.length)focusStep();
    else $(direction==="undo"?"motion-redo":"motion-undo").focus({preventScroll:true});
  }
  function movePart(from,to){
    const items=group().parts;
    if(run || from===to || !items[from] || !items[to])return;
    remember();
    const [part]=items.splice(from,1);
    items.splice(to,0,part);selected=to;
    save();render();focusStep();preview(true);
  }
  function focusStep(){
    const list=$("motion-list"),row=list.children[selected];
    if(!row?.matches("button"))return;
    row.focus({preventScroll:true});
    if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop;
    else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight;
  }
  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify(book)); }
    catch { if (!storageFailed) notice("浏览器无法保存，动作组仅在当前页面保留",true); storageFailed=true; }
  }
  function page() {
    return `<div id="motion-studio" class="motion-layout">
      ${card("舞段编辑",`<p class="dance-link"><a href="#group-test" id="motion-test-link">返回试跳此舞段 →</a></p><div class="motion-book"><select id="motion-group" aria-label="选择动作组"></select><button id="motion-new">新建舞段</button></div><div class="workshop-tools"><label>示例组合<select id="motion-template">${groupTemplates.map((t,i)=>`<option value="${i}">${t.name}</option>`).join("")}</select></label><button id="motion-use-template">复制为自定义舞段</button></div>
        <div class="motion-meta"><label>名称<input id="motion-name" maxlength="60"></label><label>速度 · BPM<input id="motion-bpm" type="number" min="40" max="180" step="1"></label></div>
        <div class="motion-desk"><section class="sequence-preview" aria-label="舞段 MuJoCo 仿真">
          <div class="motion-caption"><strong>MuJoCo 仿真预演</strong></div>
          ${simulationView(axes,"舞段编辑实时仿真")}
          <div class="motion-order"><button class="primary" id="motion-preview">播放整段</button>
          <button id="motion-single">重播选中步骤</button><button class="sequence-stop" disabled>停止预演</button></div>
          <output class="sequence-status" role="status"></output>
        </section><div><div class="motion-score"><div class="motion-caption"><strong>节拍谱</strong><span id="motion-duration"></span></div>
        <div class="motion-plot"><canvas id="motion-wave" aria-label="各动作按节拍排列的输入幅度曲线"></canvas><i id="motion-cursor" hidden></i></div>
        <div class="motion-caption motion-step-tools"><strong>拖动步骤排序</strong><div class="motion-order">
          <button id="motion-undo" title="⌘ / Ctrl + Z">撤销</button><button id="motion-redo" title="⌘ / Ctrl + Shift + Z">重做</button></div></div>
        <div id="motion-list" aria-label="动作顺序"></div></div>
        <div id="motion-edit"></div></div></div>`)}
      ${card("设备排练",`<div class="motion-transport"><label>播放范围<select id="motion-scope"><option value="all">整个动作组</option><option value="one">选中片段</option></select></label>
        <button class="primary" id="motion-play">真机播放</button><button class="danger" id="motion-stop">停止</button></div>
        <p class="section-note" id="motion-ready"></p><p id="motion-status" role="status">待播放</p>
        <div class="motion-axes" aria-label="编排输入幅度">${Object.entries(axes).map(([key,axis])=>
          `<div style="--ink:${axis.color}"><span>${axis.label}</span><i><b id="motion-meter-${key}"></b></i><output id="motion-value-${key}">0%</output></div>`).join("")}</div>`)}
      ${card("舞步库",`<label>查找舞步<input id="motion-search" type="search" placeholder="输入动作名或轴名"></label>
        <label class="motion-insert">添加位置<select id="motion-insert"><option value="after">当前步骤之后</option><option value="end">舞段末尾</option></select></label><p id="motion-no-results" hidden>没有匹配的舞步</p><div class="motion-library">${availableSkills().map(([key,s])=>
        `<button data-add="${key}" style="--ink:${color(key)}"><span><strong>${esc(s.name)}</strong><small>${esc(s.hint)}</small></span><b aria-hidden="true">＋</b></button>`).join("")}</div>`)}</div>`;
  }

  function draw() {
    const canvas=$("motion-wave"), ctx=canvas.getContext("2d");
    const w=canvas.clientWidth, h=canvas.clientHeight, dpr=window.devicePixelRatio || 1;
    canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
    ctx.scale(dpr,dpr);
    const segments=group().parts, total=beatsIn(segments);
    if (!total) return;
    const perBeat=w/total;
    let start=0;
    segments.forEach((p,i)=>{
      const n=length(p), x=start*perBeat;
      if (i===selected) {
        ctx.fillStyle="#ffbe7c10"; ctx.fillRect(x,0,n*perBeat,h);
      }
      ctx.fillStyle="#44483f"; ctx.fillRect(x,0,1,h);
      ctx.fillStyle="#30342d";
      for(let b=1;b<n;b++) ctx.fillRect(x+b*perBeat,h/2-3,1,6);
      ctx.strokeStyle=color(p.skill); ctx.lineWidth=2; ctx.beginPath();
      for(let k=0;k<=n*12;k++) {
        const beat=k/12, v=Object.values(sample(p,beat))[0] ?? 0;
        const y=h*(0.5-v*0.43);
        if(k===0) ctx.moveTo(x,y); else ctx.lineTo(x+beat*perBeat,y);
      }
      ctx.stroke(); start+=n;
    });
  }
  const options = (values,active) => values.map(v=>`<option value="${v}" ${v===active?"selected":""}>${v}</option>`).join("");
  function render() {
    const g=group(), p=g.parts[selected];
    $("motion-group").innerHTML=book.groups.map((item,i)=>`<option value="${i}">${esc(item.name)}</option>`).join("");
    $("motion-group").value=book.current;
    $("motion-name").value=g.name; $("motion-bpm").value=g.bpm;
    $("motion-scope").value=solo?"one":"all";
    sliding=false;
    $("motion-undo").disabled=!history().undo.length;$("motion-redo").disabled=!history().redo.length;
    let beat=1;
    $("motion-list").innerHTML=g.parts.map((part,i)=>{
      const start=beat;beat+=length(part);
      return `<button type="button" data-part="${i}" aria-pressed="${i===selected}" style="--ink:${color(part.skill)}">
        <span class="motion-grip" title="拖动排序" aria-hidden="true">⠿</span><small>${i+1}</small><strong>${esc(skills[part.skill].name)}</strong>
        <small>第 ${start}–${beat-1} 拍</small></button>`;
    }).join("") || "<p>从舞步库选择第一个动作。</p>";
    $("motion-edit").innerHTML=p?`<div class="motion-caption"><strong>步骤 ${selected+1} · ${esc(skills[p.skill].name)}</strong><div class="motion-order">
      <button data-order="-1" aria-label="前移片段" ${selected===0?"disabled":""}>↑</button><button data-order="1" aria-label="后移片段" ${selected===g.parts.length-1?"disabled":""}>↓</button>
      <button id="motion-duplicate">复制一步</button><button id="motion-remove">移除</button></div></div>
      <label class="motion-replace">更换本步动作<select id="motion-skill">${availableSkills(p.skill).map(([id,s])=>`<option value="${id}" ${id===p.skill?"selected":""}>${esc(s.name)}</option>`).join("")}</select></label>
      <div class="motion-fields"><label>幅度 <output id="motion-percent">${p.amplitude}%</output><input id="motion-amp" type="range" min="1" max="100" value="${p.amplitude}" ${p.skill==="rest" || skills[p.skill].command?"disabled":""}></label>
      <label>每轮拍数<select id="motion-beats">${options(cycles,p.beats)}</select></label><label>重复轮数<select id="motion-repeat">${options(repeats,p.repeat)}</select></label></div>`:"";
    const beats=beatsIn(g.parts);
    $("motion-duration").textContent=`${beats} 拍 · ${(beats*60/g.bpm).toFixed(1)} 秒`;
    draw(); sync();
  }

  function issue(s){
    const current=skills[run?.current || parts()[0]?.skill]?.command;
    if(s.driveIssue==="等待机身起身并进入活动状态" && (current==="unlock" || (run?.posture && current==="lock")))return null;
    return s.driveIssue;
  }
  function sync() {
    if (!$("motion-studio")) return;
    const s=getState(), simulationOnly=parts().some(p=>skills[p.skill].simulationOnly);
    const timingIssue=jumpTimingIssue(parts(),group().bpm);
    const runnable=["live","demo"].includes(s.mode) && !issue(s) && !simulationOnly && !timingIssue;
    if (run?.gesture && (!runnable || s.mode!==run.mode)) {
      stop(s.driveIssue || "设备连接已切换"); return;
    }
    const empty=!group().parts.length;
    $("motion-play").textContent=s.mode==="demo"?"模拟播放":"真机播放";
    $("motion-play").disabled=!!run || empty || !runnable;
    $("motion-preview").disabled=$("motion-single").disabled=!!run || empty;
    $("motion-stop").disabled=!run;
    $("motion-ready").textContent=timingIssue || (simulationOnly?"所选舞步仅供 MuJoCo 预演":(runnable?"设备播放使用慢速挡":s.driveIssue || "连接 BENI 后可真机播放")+" · Esc 停止"+(parts().some(p=>skills[p.skill].landingY)?" · 横向落点仅供预演，真机执行原地起跳":""));
  }

  function showSignal(signal) {
    for (const key of Object.keys(axes)) {
      const v=Math.round((signal[key] ?? 0)*100);
      $("motion-meter-"+key).style.left=(50+Math.min(0,v)/2)+"%";
      $("motion-meter-"+key).style.width=(Math.abs(v)/2)+"%";
      $("motion-value-"+key).textContent=(v>0?"+":"")+v+"%";
    }
  }
  function stop(message="已停止") {
    simulation?.stop();
    if (!run) return;
    const previous=run; run=null;
    clearTimeout(timer);
    if (previous.gesture) sendHold({active:false,gesture:previous.gesture}).catch(err=>notice(err.message,true));
    previous.test?.onStop(message);
    if ($("motion-studio")) {
      $("motion-status").textContent=message;
      $("motion-cursor").hidden=true;
      $("motion-studio").querySelectorAll("[data-playing]").forEach(el=>el.removeAttribute("data-playing"));
      showSignal({}); lockEditor(false); render();
    }
  }
  function lockEditor(locked) {
    for (const el of $("motion-studio").querySelectorAll(".motion-book, .motion-meta, .motion-score, #motion-edit, .motion-library, #motion-scope")) el.inert=locked;
  }
  function start(device,test=null) {
    const s=getState();
    const sequence=test?test.parts:parts().slice();
    const bpm=test?test.bpm:group().bpm;
    const first=skills[sequence[0]?.skill]?.command;
    const blocked=s.driveIssue && !(first==="unlock" && s.driveIssue==="等待机身起身并进入活动状态");
    if(run || !sequence.length || jumpTimingIssue(sequence,bpm,{fullStroke:test?.fullStroke}) || (device && (!["demo","live"].includes(s.mode) || blocked ||
        sequence.some(p=>skills[p.skill].simulationOnly))) || (test && s.mode!=="live"))return false;
    simulation?.stop();
    $("motion-list")?.querySelector("[data-playing]")?.removeAttribute("data-playing");
    const total=beatsIn(sequence);
    const offset=!test && solo?beatsIn(group().parts.slice(0,selected)):0;
    const session={gesture:device?crypto.randomUUID():null,mode:s.mode,test,current:sequence[0].skill};
    const started=performance.now();
    let previousTick=started,lastTrigger="";
    run=session; if(!test){lockEditor(true);sync();}
    async function tick() {
      if (run!==session) return;
      const now=performance.now();
      if (document.hidden || !document.hasFocus() || document.querySelector("dialog[open]") ||
          (device && (issue(getState()) || getState().mode!==session.mode || now-previousTick>300))) {
        stop("播放已中断"); return;
      }
      previousTick=now;
      const beat=Math.min(total,(now-started)*bpm/60000);
      let local=beat, i=0;
      while(i<sequence.length-1 && local>=length(sequence[i])) local-=length(sequence[i++]);
      const p=sequence[i], index=solo?selected:i;
      session.current=p.skill;
      const signal=beat===total?{}:test?.sample?test.sample(beat*60/bpm):sample(p,local);
      if(test)test.onTick(beat*60/bpm,signal);
      else {
        const status=`${device?(s.mode==="demo"?"模拟播放":"真机播放"):"本地预演"} · ${skills[p.skill].name} · 第 ${Math.min(total,Math.floor(beat)+1)} / ${total} 拍`;
        if ($("motion-status").textContent!==status) $("motion-status").textContent=status;
        $("motion-list").querySelector("[data-playing]")?.removeAttribute("data-playing");
        $("motion-list").children[index].dataset.playing="";
        $("motion-cursor").hidden=false;
        $("motion-cursor").style.left=(offset+beat)/beatsIn(group().parts)*100+"%";
        showSignal(signal);
      }
      try {
        const move=skills[p.skill],round=Math.floor(local/p.beats);
        const trigger=i+"-"+round;
        const cue=move.jumpPhase?jumpCue(move,0,p.beats*60/bpm):null;
        const triggeredJump=cue && trigger!==lastTrigger && (local-round*p.beats)*60/bpm>=cue.time;
        const cmd=move.command || (triggeredJump?"jump":null);
        if(device && cmd && beat<total){
          if(trigger!==lastTrigger){
            lastTrigger=trigger;
            await sendHold({active:false,gesture:session.gesture});if(run!==session)return;
            session.gesture=crypto.randomUUID();session.posture=["lock","unlock"].includes(cmd);
            await button(cmd);previousTick=performance.now();
          }
        }else if (device && beat<total) await sendHold({active:true, gesture:session.gesture,
          data:{...driveData([0,0]),...signalFrame(signal,test?.fullStroke),speed:0}});
      } catch (err) { if(run===session) stop(err.message); return; }
      if (run!==session) return;
      if (beat===total) { stop(device?"指令播放完毕":"预演完毕"); return; }
      timer=setTimeout(tick,40);
    }
    tick();return true;
  }

  function newGroup(){
    book.groups.push({name:"自定义舞段 "+(book.groups.length+1),bpm:group().bpm,parts:[]});
    book.current=book.groups.length-1;selected=0;solo=false;save();
  }
  function bind() {
    $("motion-status").textContent="待播放";
    simulation=bindSequencePreview($("motion-studio").querySelector(".sequence-preview"),(index,fraction,signal,playing)=>{
      if(run)return;
      const list=$("motion-list"),row=list.children[index];
      if(!row.hasAttribute("data-playing")){
        list.querySelector("[data-playing]")?.removeAttribute("data-playing");
        row.dataset.playing="";
      }
      $("motion-cursor").hidden=!playing;
      $("motion-cursor").style.left=fraction*100+"%";
      showSignal(signal);
    });
    bindStepSorting($("motion-list"),movePart);
    $("motion-search").oninput=e=>{
      const query=e.target.value.trim().toLowerCase();
      let matches=0;
      for(const b of $("motion-studio").querySelectorAll("[data-add]")){
        const skill=skills[b.dataset.add];
        const names=Object.keys(skill.mix).map(k=>axes[k].label);
        b.hidden=![skill.name,skill.hint,...names].join(" ").toLowerCase().includes(query);
        if(!b.hidden)matches++;
      }
      $("motion-no-results").hidden=!!matches;
    };
    $("motion-studio").onkeydown=e=>{
      if(run || e.defaultPrevented || e.isComposing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase()!=="z" ||
        e.target.closest("input,textarea,select,[contenteditable=true]"))return;
      e.preventDefault();restore(e.shiftKey?"redo":"undo");
    };
    $("motion-studio").addEventListener("click",e=>{
      const btn=e.target.closest("button");
      if (!btn) return;
      if (btn.id==="motion-stop") { stop(); return; }
      if (run) return;
      const g=group();
      if(btn.id==="motion-preview" || btn.id==="motion-single"){preview(btn.id==="motion-preview");return;}
      if(btn.id==="motion-play"){start(true);return;}
      if(btn.id==="motion-undo" || btn.id==="motion-redo"){restore(btn.id.slice(7));return;}
      if(btn.id==="motion-use-template"){
        book.groups.push(templateGroup(+$("motion-template").value));book.current=book.groups.length-1;selected=0;
      }else if (btn.dataset.add) {
        remember();
        selected=$("motion-insert").value==="end"?g.parts.length:Math.min(selected+1,g.parts.length);
        g.parts.splice(selected,0,step(btn.dataset.add));
      } else if (btn.dataset.part!==undefined) {
        selected=Number(btn.dataset.part);
      } else if (btn.dataset.order) {
        movePart(selected,selected+Number(btn.dataset.order));return;
      } else if(btn.id==="motion-duplicate"){
        remember();
        const copy={...g.parts[selected]};
        g.parts.splice(++selected,0,copy);
      } else if (btn.id==="motion-remove") {
        remember();g.parts.splice(selected,1); selected=Math.max(0,Math.min(selected,g.parts.length-1));
      } else if (btn.id==="motion-new") {
        newGroup();render();preview(false,false);return;
      } else return;
      save(); render();
      preview(false,btn.id!=="motion-use-template");
      if(btn.dataset.part!==undefined || btn.dataset.add || ["motion-duplicate","motion-remove"].includes(btn.id))focusStep();
    });
    $("motion-studio").addEventListener("input",e=>{
      if (run || e.target.id!=="motion-amp") return;
      if(!sliding){simulation.stop();remember();sliding=true;}
      $("motion-undo").disabled=false;$("motion-redo").disabled=true;
      group().parts[selected].amplitude=e.target.valueAsNumber;
      $("motion-percent").textContent=e.target.value+"%"; save(); draw();
    });
    $("motion-studio").addEventListener("change",e=>{
      if(run) return;
      const el=e.target,g=group();
      switch(el.id) {
        case "motion-group": book.current=Number(el.value); selected=0; break;
        case "motion-amp": sliding=false;preview();return;
        case "motion-skill": remember();g.parts[selected].skill=el.value;break;
        case "motion-name": remember();g.name=el.value.trim() || g.name; break;
        case "motion-bpm": if (integers(el.valueAsNumber,40,180)){remember();g.bpm=el.valueAsNumber;} else notice("速度范围为 40 至 180 BPM",true); break;
        case "motion-scope": solo=el.value==="one"; break;
        case "motion-beats": remember();g.parts[selected].beats=Number(el.value); break;
        case "motion-repeat": remember();g.parts[selected].repeat=Number(el.value); break;
        default: return;
      }
      save(); render();
      if(!["motion-name","motion-scope"].includes(el.id))preview(false,el.id!=="motion-group");
      if(!el.isConnected)$(el.id)?.focus({preventScroll:true});
    });
    render();preview(false,false);
  }
  window.addEventListener("keydown",e=>{if(e.key==="Escape")stop();});
  window.addEventListener("resize",()=>{if ($("motion-wave")) draw();});
  window.addEventListener("blur",()=>stop());
  window.addEventListener("pagehide",()=>stop());
  document.addEventListener("visibilitychange",()=>{if(document.hidden) stop();});
  return {page,bind,sync,stop,leave,book,newGroup,
    playTest:test=>start(true,test),
    editGroup(index,template){
      if(template){book.groups.push(templateGroup(index));index=book.groups.length-1;}
      book.current=index;selected=0;save();
    },
  };
}
