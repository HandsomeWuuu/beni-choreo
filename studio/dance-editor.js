import {bindChoreoLibrary,choreoLibraryView} from "./choreo-library.js?v=axis-library4";
import {musicStyle,movementStyle} from "./dance-style.js?v=1";
import {trimPanel,bindTrim} from "./dance-trim.js?v=timeline1";
import {accentAxis,compactTravel,jumpOnAccent,musicAmplitude,planDance,stageStyles} from "./dance-match.js?v=rhythm-lock1";
import {metricalAccents,posePeaks,detailPlan,mappedPhase,dynamicsEnvelope,amplitudeAt} from "./dance-rhythm.js?v=rhythm-lock1";
import {soundEntries,danceIntervals,fitSteps} from "./dance-intervals.js?v=rhythm-lock1";
import {phraseSections} from "./dance-phrases.js?v=phrase1";
import {analyzeWaveform,paintWave} from "./dance-waveform.js?v=detail1";
import {axes, skills, signalFrame, loadBook, sampleCycle, groupTemplates, templateGroup} from "./motion-studio.js?v=axis-library4";
import {actionCatalogGroups,availableSkills,composites,flipSkills} from "./dance-library.js?v=axis-library4";
import {jumpCue,minimumJumpCycle,movementSignal} from "./dance-moves.js?v=axis-library4";
import {analyze,songRecord,listSongs,cueMoves,croppedWav} from "./dance-audio.js?v=cutflow1";
import {lyricTools,beatTools,preciseBeats,groupControls,castTools,bindCast} from "./dance-workshop.js?v=stagewide1";

const moves=skills;
const naiwaSong="642d733857a6514c5a32c6cd85dccb6da6fe1ed2a4423c03eaee195680a5841b";
const phraseSong="zuixuan-phrase";
const builtins=[{id:phraseSong,title:"最炫民族风 · 乐句编舞"},{id:"default",title:"最炫民族风"},{id:naiwaSong,title:"奶娃 BGM"}];
const defaultUrl="/assets/music/zuixuan.mp3";
const scoreUrl="/assets/music/zuixuan.json?v=songaccents1";
const defaultKey="beni.dance.zuixuan.edits.v1";
const $=id=>document.getElementById(id);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const ink=move=>axes[Object.keys(moves[move].mix)[0]]?.color ?? "#aaa99f";
const stamp=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0")+"."+Math.floor((t%1)*10);
const simulationLead={pitch:.07,roll:.05,height:.05,gimbal:.03};
const zoomLevels=[10,18,32,64,128];
const hitStamp=t=>new Date(Math.round(t*1000)).toISOString().slice(14,23);
const int=(n,min,max)=>Number.isInteger(n) && n>=min && n<=max;

function floorIndex(array, value, get) {
  let left=0,right=array.length;
  while(left<right) {
    const mid=(left+right)>>>1;
    if(get(array[mid])<=value) left=mid+1; else right=mid;
  }
  return Math.max(0,left-1);
}

const aliases={左右摇摆:"sway",摇摆:"sway",点头:"nod",俯仰:"nod",俯仰变换:"nod",左右横滚:"tilt",横滚:"tilt",
  前后移动:"glide",前后:"glide",云台摇摆:"pan",云台:"pan",机身起伏:"bounce",起伏:"bounce",
  点头致意:"salute",齐舞摆肩:"swing",摆肩:"swing",停拍:"rest"};

function readInstruction(text) {
  const patch={};
  for (const piece of text.trim().replace(/[。.!！]+$/,"").split(/[,，、；;\n]+/)) {
    const phrase=piece.replace(/\s+/g,"").replace(/^(请|把这段|这一段|这段)/g,"");
    const name=phrase.replace(/^(动作)?(换成|改成|改为|换为|用)/,"");
    const found=availableSkills().find(([,m])=>m.name===name)?.[0] ?? aliases[name];
    if(typeof found==="string" && Object.hasOwn(moves,found)){patch.move=found;continue;}
    const amplitude=phrase.match(/^幅度(?:改成|设为|调到|改为|到)?(\d{1,3})[%％]?$/);
    if (amplitude && int(+amplitude[1],1,100)) {patch.amp=+amplitude[1];continue;}
    const cycle=phrase.match(/^(?:每轮|周期|每)?([1248一两二四八])拍(?:一轮|一次)?$/);
    if (cycle) {patch.cycle=Number(cycle[1]) || ({一:1,两:2,二:2,四:4,八:8})[cycle[1]];continue;}
    return null;
  }
  return Object.keys(patch).length?patch:null;
}

export function createDanceEditor({card,esc,notice,getState,driveData,sendHold,button,choreo=false,beforePlay}) {
  let activeAccents=[],score,clips,selected=0,position=0,px=32,zoomMode="32",initialZoom=true,play=null,timer,drag=null;
  let songUrl=defaultUrl,storageKey=defaultKey,songId="default",songFile,settings,sourceHits,offerMove,applyMove,busy=false,epoch=0;
  let saved=true, stateText="待播放";
  let plans=[],envelopes=[],groups=[],entries=[],manualHits=[],musicGrid=[];
  let analyzedWave;
  let alternatives=[],aiOption=null,aiPending=null;
  const aiRow=stageStyles.length;
  const poses=new Map(),motionStyles=new Map();
  function styleOf(skill){
    if(!motionStyles.has(skill))motionStyles.set(skill,movementStyle(phase=>sampleCycle(skill,phase,100)));
    return motionStyles.get(skill);
  }
  function groupStyle(g,hits){
    return musicStyle(score.waveform,g,hits,(g.end-g.start)/(beatAt(g.end)-beatAt(g.start)));
  }
  const viewpoint={};
  let physics=null,simMusic=null,audioLoad=null,pending=null,refreshTimer;
  function clearPhysics() {
    clearTimeout(refreshTimer);
    pending?.controller.abort();pending=null;
    if(physics){physics.dispose();physics=null;}
  }
  function loading(message) {
    if(message)$("stage-travel").textContent="";
    $("sim-loading").textContent=message;
    $("sim-loading").hidden=!message;
    $("dance-simulation").classList.toggle("sim-loading",Boolean(message));
  }
  function loadPhysics(start,end,compare=false) {
    const segmentStart=start,segmentEnd=end;
    // Derive the duet's blocking from both jumps, including when scrubbing
    // or starting a preview between the two contacts.
    if(songId===naiwaSong){start=0;end=duration();}
    const inputStart=compare?segmentStart:start,inputEnd=compare?segmentEnd:end;
    const key=[start,end,inputStart,inputEnd].join("/");
    if(physics?.key===key)return Promise.resolve();
    if(pending?.key===key)return pending.promise;
    clearPhysics();
    const root=$("dance-simulation"),controller=new AbortController();
    const job={controller,key};pending=job;
    loading("正在载入 MuJoCo 三维模型…");
    job.promise=(async()=>{
      try {
        const inRange=clips.filter((c,i)=>timeAt(endBeat(i))>start+.00001 && timeAt(c.start)<end-.00001);
        const story=inRange.filter(c=>moves[c.move].command && moves[c.move].command!=="jump")
          .map(c=>({command:moves[c.move].command,name:moves[c.move].name,
            from:timeAt(c.start),to:timeAt(endBeat(clips.indexOf(c)))}));
        const jumpTimes=inRange.map(c=>clipJump(clips.indexOf(c))).filter(cue=>cue && cue.time>=start-.00001 && cue.time<end);
        const {preparePhysics}=await import("./dance-physics.js?v=axis-library1");
        controller.signal.throwIfAborted();
        const ready=await preparePhysics({root,start,end,viewpoint,stage:true,naiwa:songId===naiwaSong,sample:t=>t>=inputStart && t<=inputEnd?sample(t,inputStart,inputEnd,!compare):sample(t,start,end,!compare),
          cues:musicalCues(start,end),hits:score.drumHits,jumpTimes,story,ensemble:settings.cast,signal:controller.signal,onProgress:f=>loading("正在计算动作轨迹 "+Math.round(f*100)+"%")});
        if(controller.signal.aborted){ready.dispose();return;}
        physics={...ready,key};$("stage-travel").textContent=ready.travelSummary;physics.changeLook(settings.sceneLook || "prairie");loading("");paintPosition();
      } catch(error) {
        if(controller.signal.aborted)return;
        loading("MuJoCo 加载失败 · "+error.message+"。点「仿真预演」重试。");
        throw error;
      } finally {if(pending===job)pending=null;}
    })();
    return job.promise;
  }
  function previewPhysics() {
    if(stage<3 || !$("dance-simulation") || play)return;
    $("dance-simulation").hidden=false;
    const group=stage===3?groups[groupAt(position)]:null;
    loadPhysics(group?.start ?? settings.from,group?.end ?? settings.to).catch(()=>{});
  }
  const history=[],future=[];
  let stage=1,trimView=null,library=null,openLibraryOnMount=false,requestedStage=null;
  const stepNames=["裁剪音频","选择踩点","配舞与调整"];
  let snap="beat",markedDuringPreview=false;
  function checkpoint(marker=false){
    if(marker==="groups")return {marker,position,stride:settings.stride,groupCuts:[...(settings.groupCuts ?? [])],joinedCuts:[...(settings.joinedCuts ?? [])]};
    if(marker==="range")return {marker,from:settings.from,to:settings.to,position};
    return marker?{marker,custom:structuredClone(settings.custom),muted:[...(settings.muted ?? [])],position}:
      {clips:structuredClone(clips),selected,position};
  }
  function remember(marker=false) {
    future.length=0;history.push(checkpoint(marker));
    if(history.length>20) history.shift();
  }
  const total=()=>score.beats.length-1, duration=()=>score.beats.at(-1);
  const endBeat=i=>clips[i+1]?.start ?? total();
  const clipAt=beat=>floorIndex(clips,beat+1e-8,c=>c.start);
  const sectionAt=beat=>floorIndex(score.sections,beat,s=>s.start);
  const timeAt=b=>{
    const i=Math.min(total()-1,Math.floor(b));
    return score.beats[i]+(b-i)*(score.beats[i+1]-score.beats[i]);
  };
  function beatAt(t) {
    const i=Math.min(total()-1,floorIndex(score.beats,t,x=>x));
    return i+clamp((t-timeAt(i))/(timeAt(i+1)-timeAt(i)),0,1);
  }
  function save(motionChanged=true) {
    if(motionChanged) {
      updateAccents();
      clearPhysics();$("dance-simulation").hidden=false;loading("正在更新动作轨迹…");
      refreshTimer=setTimeout(previewPhysics,450);
    }
    persistClips();
  }
  function persistClips(){
    try {
      // Keep the user's arrangement and only override movement settings they changed.
      const entries=clips.map(c=>{
        const base=score.clips.find(original=>original.id===c.id);
        const entry={id:c.id,start:c.start};
        for(const key of ["move","amp","cycle","note","fit","groupCycle","accentIn","muteAccents","alignBeats","dynamics","compactTravel","jumpCue"]) if(c[key]!==base?.[key]) entry[key]=c[key];
        return entry;
      });
      localStorage.setItem(storageKey,JSON.stringify({version:2,entries})); saved=true;
    }
    catch {saved=false; notice("本次编辑仅保存在当前页面",true);}
  }
  function loadEdits() {
    try {
      const record=JSON.parse(localStorage.getItem(storageKey));
      const old=[1,2].includes(record?.version) && Array.isArray(record.entries)
        ? record.entries.map(entry=>({...score.clips.find(c=>c.id===entry.id),...entry}))
        : record;
      if (Array.isArray(old) && old.length && old[0].start===0 &&
        new Set(old.map(c=>c.id)).size===old.length && old.every((c,i)=>
          typeof c.id==="string" && Number.isFinite(c.start) && c.start>=0 && c.start<total() && (!i || old[i-1].start<c.start) &&
          Object.hasOwn(moves,c.move) && int(c.amp,c.move==="rest"?0:1,100) &&
          [1,2,4,8].includes(c.cycle) && (c.note===undefined || typeof c.note==="string"))){
        if(songId==="default" && record?.version!==2){
          // Apply the corrected factory interval only when its old neighbours
          // are still adjacent and the affected choreography is untouched.
          const i=old.findIndex(c=>c.id==="b304");
          const a=old[i],b=old[i+1],base=score.clips.find(c=>c.id==="b304");
          if(a && b?.id==="b316" && b.start===316 &&
            ["start","move","amp","cycle","fit","groupCycle","note"].every(k=>a[k]===base[k])){
            old.splice(i+1,0,{...score.clips.find(c=>c.id==="phrase-147907")});
          }
        }
        return old;
      }
    } catch { /* Restore the supplied score if this browser has no usable edits. */ }
    return structuredClone(score.clips);
  }
  function page() {
    return `<div id="dance-editor"><p role="status">正在载入编舞…</p></div>`;
  }
  function stepMoveOptions(){
    const groupForSkill=new Map(actionCatalogGroups().flatMap(group=>group.moves
      .filter(([id,move])=>move.layers || flipSkills.includes(id))
      .map(([id])=>[id,`${group.filter} · ${group.name}`])));
    const groups=new Map([["基础动作",[]],...[...new Set(groupForSkill.values())].map(label=>[label,[]]),
      ["其他同拍动作",[]],["固件动作",[]],["仅仿真",[]]]);
    for(const [id,move] of Object.entries(moves)){
      const name=move.simulationOnly?"仅仿真":groupForSkill.get(id) ??
        (move.command?"固件动作":move.layers?"其他同拍动作":"基础动作");
      groups.get(name).push(`<option value="${esc(id)}"${move.archived?" hidden":""}>${esc(move.name)}</option>`);
    }
    return [...groups].filter(([,options])=>options.length).map(([label,options])=>
      `<optgroup label="${esc(label)}">${options.join("")}</optgroup>`).join("");
  }
  function stepEditor(){
    return `<aside data-stages="3" id="step-editor" class="step-editor card" aria-labelledby="step-editor-heading">
      <header class="step-editor-header">
        <h2 id="step-editor-heading">选中舞步</h2>
        <div class="step-navigation">
          <button id="step-prev" type="button" aria-label="选中上一步" title="选中上一步">‹</button>
          <button id="step-next" type="button" aria-label="选中下一步" title="选中下一步">›</button>
        </div>
      </header>
      <div class="step-identity" aria-live="polite"><strong id="dance-clip-title"></strong><span id="dance-range"></span></div>
      <div class="step-fields">
        <label class="step-move">动作类型<select id="dance-move">${stepMoveOptions()}</select></label>
        <div class="step-strength"><label for="dance-amp">强度</label>
          <div class="step-strength-controls"><input id="dance-amp" type="range" min="1" max="100"><label class="strength-number">
            <input id="dance-amp-value" type="number" min="1" max="100" step="1" aria-label="强度百分比"><span aria-hidden="true">%</span></label></div>
        </div>
      </div>
      <div class="step-actions" id="step-actions"><button id="step-solo" type="button" class="primary">▶ 预演这一步</button></div>
      <details class="step-extra"><summary>节奏与调序 <span id="step-cycle-summary"></span></summary>
        <label class="step-cycle">动作循环<select id="dance-period"><option value="fit">整步一轮</option>
          ${[1,2,4,8].map(n=>`<option value="${n}">${n} 拍一轮</option>`).join("")}</select></label>
        <output id="tempo-reading"></output>
        <label class="motion-align"><input type="checkbox" id="align-detail">动作重音对齐踩点</label>
        <label class="motion-align"><input type="checkbox" id="dance-dynamics">力度跟随鼓点</label>
        <label id="dance-accents-row" hidden><input type="checkbox" id="dance-accents">乐句与强拍重音 <span id="dance-accents-times"></span></label>
        <div class="dance-buttons"><button id="dance-earlier" type="button">向前调序</button><button id="dance-later" type="button">向后调序</button></div>
        <div class="dance-readings" aria-label="编舞输入幅度">${Object.entries(axes).map(([k,a])=>`<div class="axis-meter" style="--axis-color:${a.color}"><span>${a.label}</span><b id="dance-axis-${k}">0%</b><i aria-hidden="true"></i></div>`).join("")}</div>
      </details>
    </aside>`;
  }
  function workspace() {
    return `<audio id="dance-audio" preload="auto" src="${songUrl}"></audio>
      <header class="studio-song" data-cover="${songId===naiwaSong?"duet":"record"}">
        <div class="record-sleeve" aria-hidden="true"><i></i></div>
        <div class="studio-track-info"><h2>${esc(score.title)}</h2><p>${esc(score.artist || "本地音轨")} <span>${stamp(duration())}</span> <span>${score.bpm} BPM</span></p></div>
        <div class="studio-library"><label class="studio-picker">曲库<select id="studio-song" aria-label="选择曲库中的曲目"><optgroup label="内置曲目">${builtins.map(s=>`<option value="${s.id}">${s.title}</option>`).join("")}</optgroup></select></label>
        <label class="studio-import">＋ 导入 BGM<input id="ws-file" type="file" accept="audio/*" aria-label="导入 BGM"></label></div>
      </header>
      <div class="edit-steps" role="group" aria-label="编舞步骤">${stepNames.map((name,i)=>`<button type="button" data-step="${i+1}"><b>${i+1}</b>${name}</button>`).join("")}</div>
      ${lyricTools}${trimPanel}
      <div class="rehearsal-workspace" data-stages="2 3">
      <div class="dance-desk" data-stages="3"><section class="dance-transport card"><header class="studio-preview-head"><h2>舞台预演</h2><div class="stage-head-tools">${choreo?'<button id="stage-library-open" type="button">动作库</button>':""}<button id="stage-expand" type="button">全屏编辑</button></div></header>
      <div id="dance-simulation" class="sim-loading">
        <div class="sim-stage"><span id="sim-loading" role="status">正在载入 MuJoCo 三维模型…</span><canvas class="sim-view" aria-label="由 MuJoCo 计算的 BENI 三维动作"></canvas><span class="sim-pulse">● 鼓点</span><span class="sim-story" hidden></span><div class="sim-orbit"><span>拖动旋转 · 滚动或双指缩放</span><button type="button" class="sim-front">横滚正视</button><button type="button" class="sim-side">俯仰侧视</button><button type="button" class="sim-reset">视角复位</button></div></div>
        <details><summary>仿真响应与节拍偏差</summary><div class="sim-tools"><strong>MuJoCo 实测</strong><select class="sim-axis" aria-label="对比轴"><option value="">跟随动作主轴</option>
          ${Object.entries(axes).map(([id,a])=>`<option value="${id}">${a.label}</option>`).join("")}</select>
          <span class="sim-reading"></span></div>
        <p class="sim-cue-audit"></p><canvas class="sim-trace" aria-label="过去和未来各 1.4 秒的指令、物理响应和鼓点"></canvas>
        <p class="sim-legend"><span>橙线 · 发给机器人的目标</span> <span>紫线 · 仿真做出的动作</span> <span>绿竖线 · 音乐鼓点</span>　白线是播放位置</p>
        <details><summary>各轴实测峰值与鼓点的偏差</summary><table class="sim-metrics"><thead><tr><th>动作轴</th><th>候选峰</th><th>匹配峰</th><th>±80 ms 内</th><th>中位偏差</th></tr></thead><tbody class="sim-summary"></tbody></table>
          <p>正值为晚于鼓点。只统计目标峰值与鼓点相距 80 ms 以内的动作，查找提前 100 ms 至滞后 300 ms 内、同方向且达到目标幅度 25% 的实测峰值。偏差取匹配峰的中位数。</p></details></details>
      </div>
      <div class="rehearsal-settings"><fieldset class="look-picker"><legend>舞台场景</legend>
      ${[["prairie","晴日草原"],["dune","落日沙丘"],["atrium","薄荷回廊"]].map(([id,name])=>`<label><input type="radio" name="stage-look" value="${id}" ${(settings.sceneLook || "prairie")===id?"checked":""}><i aria-hidden="true" class="look-${id}"></i>${name}</label>`).join("")}</fieldset><div class="dance-toolbar"><output id="dance-clock" aria-label="当前时间"></output><select id="dance-scope" aria-label="排练范围"><option value="all" selected>整个音频选区</option><option value="cursor">从游标开始</option><option value="group">当前橙色区间</option><option value="clip">仅选中片段</option></select>
      <button id="dance-sim" class="primary"><i class="studio-play" aria-hidden="true"></i>仿真预演</button><button id="dance-live" disabled>真机执行</button><button id="dance-stop" class="danger">停止</button>
      <label class="simreal-switch"><input type="checkbox" id="simreal-toggle" checked>真机同步仿真</label>
      <label class="simreal-switch"><input type="checkbox" id="stage-compact" ${settings.compactStage?"checked":""}>小范围走位，移动后回位</label><small id="stage-travel"></small><span id="dance-status" role="status"></span></div>
      ${castTools}
      <section id="simreal-comparison" hidden><div class="simreal-heading"><strong>Sim2Real 姿态对照</strong><span id="simreal-time"></span></div>
        <table><thead><tr><th>角度</th><th>MuJoCo</th><th>真机回馈</th><th>真机 − 仿真</th></tr></thead><tbody>
        ${["俯仰","横滚","云台偏航"].map(name=>`<tr><th>${name}</th><td>—</td><td>—</td><td>—</td></tr>`).join("")}</tbody></table>
      </section></div></section></div>
      <div class="rehearsal-tracks" tabindex="0" aria-label="音轨与舞步编辑区"><div data-stages="2 3" class="cut-timeline">${card('<span data-stages="2">节拍时间线</span><span data-stages="3">配舞时间线</span>',`<div class="timeline-controls">
        <div id="timeline-transport" data-stages="2"></div>
        ${beatTools}
        <button id="cut-mark" title="在游标处打点（M）">＋ 打点</button>
        <button data-stages="3" id="track-detail-toggle" aria-pressed="false" aria-controls="detail-beats">显示重音</button><button id="dance-split" title="⌘ / Ctrl + B">分割舞步</button>
        <label>缩放<select id="dance-zoom"><option value="range">选区适配</option><option value="10">紧凑</option><option value="18" selected>标准</option><option value="32">精细</option><option value="64">近景</option><option value="128">逐点</option></select></label>
        </div>
        <div class="cut-lanes"><div class="cut-labels" aria-hidden="true"><span>时间</span><span>BGM</span><span class="rhythm-label"><b>动作组</b><small>组内细拍</small></span><span id="cut-lyric-label">歌词</span><span>舞步</span><span title="实线为踩点，虚线为拍格或原动作位置。点击标记定位。">动作重音</span></div><div class="dance-scroll" id="dance-scroll" tabindex="0" aria-label="可横向滚动的节拍时间线"><div id="dance-track">
        <div id="dance-ruler"></div><div id="cut-wave"><canvas id="cut-wave-detail" aria-label="随时间线缩放的 BGM 波形"></canvas><i id="wave-step-range" aria-hidden="true" hidden></i><span id="wave-loading" role="status">正在读取音频细节…</span></div><div class="rhythm-lane"><div id="group-intervals" aria-label="选择动作组区间"></div><div id="dance-drums" role="slider" tabindex="0" aria-label="音轨踩点，左右方向键切换" aria-valuemin="${settings.from}" aria-valuemax="${settings.to}">
        </div></div><div id="cut-lyrics"></div><div id="dance-clips"></div><div id="detail-beats" aria-label="组内动作拍"></div><i id="dance-playhead"></i></div></div></div><div data-stages="3" class="active-sequence"><strong id="active-sequence-title"></strong><div id="active-steps"></div></div><div class="timeline-options">${preciseBeats}
        <details class="timeline-display"><summary>时间线设置</summary><div class="workshop-tools">
        <label>BGM 显示<select id="cut-wave-view" title="节奏强弱显示低频和整体音量的起音，原声波形显示录音振幅"><option value="rhythm">节奏强弱</option><option value="audio">原声波形</option></select></label>
        <label>吸附<select id="dance-snap"><option value="beat">整拍</option><option value="hit">附近踩点</option><option value="free">关闭</option></select></label><label id="section-picker">跳转段落<select id="dance-section"></select></label></div></details>
        <div class="detail-key"><span>已踩点</span><span>拍格或原动作</span></div></div>
        <section class="match-heading" data-stages="3" aria-label="自动配舞">
          <div class="match-preferences"><label>幅度偏好<select id="match-amplitude"><option value="-4">柔和</option><option value="0">跟随音乐</option><option value="6">更有力</option></select></label>
          <label>走位偏好<select id="match-travel"><option value="center">原地为主</option><option value="steps">允许小步往返</option></select></label></div>
          <div class="match-buttons"><button id="ws-generate" class="primary">本地生成三版</button><button id="match-ai">AI 匹配本组</button></div>
          <div class="match-feedback"><output id="match-result" role="status"></output><output id="match-summary"></output></div>
        </section><div id="dance-options" data-stages="3" aria-label="候选舞序"></div>
        <div class="arrangement-tools" data-stages="3">
          <details><summary>手动替换整组</summary>${groupControls}</details>
          <details id="step-ai"><summary>用 AI 修改选中舞步</summary>
            <label for="dance-note" class="section-note">写下想改的动作、强度或节奏</label>
            <p id="dance-clip-lyrics" class="section-note"></p><textarea id="dance-note" rows="3" maxlength="1600" placeholder="换成云台摇摆，幅度 92，每 4 拍一轮"></textarea>
            <div class="dance-buttons"><button id="dance-ai" class="primary">Codex 修改此区间</button><button id="dance-apply">快速应用指令</button><button id="dance-copy">复制给 Codex</button></div>
            <p class="section-note" id="dance-note-status"></p>
          </details>
        </div><output id="ws-info" data-stages="2" role="status"></output>`,'<span id="studio-track-count" data-stages="2"></span>')}</div>
      ${stepEditor()}</div>${choreo?choreoLibraryView():""}</div>
      <footer class="cut-footer" id="cut-footer"><div id="dance-history"><button id="dance-undo" title="⌘ / Ctrl + Z">撤销</button><button id="dance-redo" title="⌘ / Ctrl + Shift + Z">重做</button></div><button class="primary" id="cut-next"></button></footer>
      `;
  }

  let waveFrame=0;
  async function loadWaveform(){
    const song=score,lane=$("cut-wave");
    if(!song.waveform){
      try{
        const audio=await loadAudioBuffer();
        if(score!==song || lane!==$("cut-wave"))return;
        song.waveform=analyzeWaveform(audio);
      }catch{
        if(lane===$("cut-wave")){
          waveFailed=true;$("wave-loading").textContent="精细波形读取失败，当前显示音量概览";
          if(styleMatchPending && stage===3 && !play && !busy)generateCandidates();
        }
        return;
      }
    }
    refreshHits();rebuildPlans();renderWorkshop();drawTrack();trimView?.refreshPoints();$("wave-loading").hidden=true;alignedWave();
    if(styleMatchPending && stage===3 && !play && !busy)generateCandidates();
  }
  function alignedWave(){
    const lane=$("cut-wave"),box=$("dance-scroll");
    if(!lane)return;
    const canvas=$("cut-wave-detail"),w=Math.min(box.clientWidth,lane.clientWidth),h=lane.clientHeight;
    if(!w || !h)return;
    const dpr=Math.min(2,devicePixelRatio || 1);
    canvas.style.width=w+"px";
    if(canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    const ctx=canvas.getContext("2d");
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const offset=box.scrollLeft,firstTick=Math.ceil(beatAtX(offset));
    for(let beat=firstTick;timelineX(beat)<offset+w && beat<=lastBeat();beat++){
      ctx.fillStyle=beat%4===0?"#537769":"#29463b";
      ctx.fillRect(Math.floor(timelineX(beat)-offset),0,1,h);
    }
    const timeForX=x=>timeAt(beatAtX(x+offset));
    if(score.waveform)paintWave(ctx,score.waveform,w,h,timeForX,settings.waveView!=="audio");
    else{
      ctx.fillStyle="#76c6b1";
      for(let x=0;x<w;x+=2){
        const index=Math.min(score.wave.length-1,Math.floor(timeForX(x)/duration()*score.wave.length));
        const height=(score.wave[index] || 0)*h/100;
        ctx.fillRect(x,(h-height)/2,1,height);
      }
    }
  }
  function scheduleWave(){
    cancelAnimationFrame(waveFrame);
    waveFrame=requestAnimationFrame(alignedWave);
  }
  const firstBeat=()=>beatAt(settings.from), lastBeat=()=>beatAt(settings.to);
  const timelineX=b=>(b-firstBeat())*px;
  const beatAtX=x=>clamp(firstBeat()+x/px,firstBeat(),lastBeat());
  const beatPercent=b=>100*(b-firstBeat())/(lastBeat()-firstBeat());
  const inRange=t=>t>=settings.from && t<settings.to;
  const visibleSpan=(a,b)=>Math.max(0,Math.min(b,lastBeat())-Math.max(a,firstBeat()));
  const visibleClipAt=b=>clipAt(clamp(b,firstBeat(),lastBeat()-1e-7));
  let visibleHits=[];
  function snapBeat(b){
    b=clamp(b,firstBeat(),lastBeat());
    if(snap==="beat")return clamp(Math.round(b),firstBeat(),lastBeat());
    if(snap==="hit"){
      const hit=beatAt(nearestHit(timeAt(b)));
      if(Math.abs(b-hit)*px<=8)return hit;
    }
    return b;
  }
  function nearestHit(t) {
    const hits=visibleHits;
    if(!hits.length)return t;
    const i=floorIndex(hits,t,h=>h[0]);
    const left=hits[i][0],right=hits[i+1]?.[0] ?? left;
    return Math.abs(t-left)<=Math.abs(right-t)?left:right;
  }
  function stageMoveName(id){
    if(songId===naiwaSong && settings.cast.formation==="facePair"){
      if(id==="hopStepLeft")return "左右分跳 · 转身相对";
      if(id==="hopStepRight")return "相向跳回位";
    }
    return moves[id].name;
  }
  function trackCount(){
    $("studio-track-count").textContent=groups.length+" 组 · "+visibleHits.length+" 个细拍"+(stage>=3?" · "+clips.filter((c,i)=>visibleSpan(c.start,endBeat(i))>1e-8).length+" 段舞步":"");
  }
  function drawTrack() {
    const track=$("dance-track");
    trackCount();
    const from=firstBeat(),to=lastBeat(),span=to-from;
    const fit=Math.max(1,$("dance-scroll").clientWidth)/span;
    px=zoomMode==="range"?fit:Math.max(fit,Number(zoomMode));
    const width=span*px;
    track.style.width=width+"px";track.style.setProperty("--beat-width",px+"px");
    track.style.setProperty("--beat-offset",-(from%1)*px+"px");
    $("dance-zoom").value=zoomMode;scheduleWave();
    const stride=2**Math.max(0,Math.ceil(Math.log2(94/px)));
    const ticks=[`<span style="left:0">${hitStamp(settings.from)}</span>`];
    for(let beat=Math.ceil(from/stride)*stride;beat<to;beat+=stride){
      const x=timelineX(beat);
      if(x>82 && x<width-82)ticks.push(`<span style="left:${x}px">${stamp(timeAt(beat))}</span>`);
    }
    if(width>155)ticks.push(`<span style="right:0">${hitStamp(settings.to)}</span>`);
    $("dance-ruler").innerHTML=ticks.join("");
    const sections=score.sections.map((part,i)=>({part,i,span:visibleSpan(part.start,score.sections[i+1]?.start ?? total())})).filter(s=>s.span>1e-8);
    $("section-picker").hidden=sections.length<2;
    $("dance-section").innerHTML=sections.map(({part,i})=>`<option value="${i}">${stamp(Math.max(settings.from,timeAt(part.start)))}　${esc(part.name)}</option>`).join("");
    $("group-intervals").innerHTML=groups.map((g,i)=>{
      const width=timelineX(beatAt(g.end))-timelineX(beatAt(g.start));
      const title=`第 ${i+1} 组 · ${hitStamp(g.start)} – ${hitStamp(g.end)} · ${g.reason}`;
      return `<button type="button" data-group="${i}" title="${title}" aria-label="${title}" style="width:${width}px">${i+1}</button>`;
    }).join("");
    $("dance-clips").innerHTML=clips.map((c,i)=>{
      const length=visibleSpan(c.start,endBeat(i));if(length<=1e-8)return "";
      const metadata=c.move==="rest"?"回中":c.amp+"%";
      return `<button type="button" data-cut="${i}" aria-controls="step-editor" aria-pressed="${selected===i}" title="${esc(stageMoveName(c.move))} · ${c.move==="rest"?"回中":c.amp+"%"}" aria-label="${esc(stageMoveName(c.move))}，第 ${+(Math.max(from,c.start)+1).toFixed(2)} 拍" style="width:${length*px}px;--ink:${ink(c.move)}">
      <strong>${esc(stageMoveName(c.move))}</strong><small>${metadata}${length*px>=100?" · "+(+length.toFixed(2))+" 拍":""}</small>${endBeat(i)<to-1e-8?'<i data-edge title="拖动分界"></i>':""}</button>`;
    }).join("");
    const band=$("wave-step-range"),current=clips[selected];
    const start=Math.max(from,current.start),end=Math.min(to,endBeat(selected));
    band.hidden=stage!==3 || end<=start;
    if(!band.hidden){
      band.style.left=timelineX(start)+"px";
      band.style.width=(timelineX(end)-timelineX(start))+"px";
      band.style.setProperty("--step-ink",ink(current.move));
    }
    drawDetailBeats();$("active-steps").removeAttribute("data-group");paintPosition();updateMatchSummary();
    const group=groups[groupAt(position)];
    if(stage===3 && group){
      const start=beatAt(group.start),end=beatAt(group.end);
      const profile=groupStyle(group,visibleHits.filter(([t])=>t>=group.start && t<group.end));
      const names=clips.filter((c,i)=>c.start<end-1e-8 && endBeat(i)>start+1e-8).map(c=>stageMoveName(c.move));
      $("group-steps").textContent=profile.label+" · "+names.join(" → ");
    }
  }
  function paintPosition() {
    const b=beatAt(position);
    if(physics && !$("dance-simulation").hidden) {
      if(position>=physics.start-.001 && position<=physics.end+.001) {
        const active=clips[clipAt(b)];
        physics.draw(position,Object.keys(moves[active.move].mix)[0] || "height",play?.source?play.sourceOffset:position);
      } else {
        previewPhysics();
      }
    }
    const group=groupAt(position),rail=$("group-intervals");
    if(stage===3 && groups[group]){
      if($("dance-options").dataset.group!==String(group))renderOptions();
      const strip=$("active-steps");
      if(strip.dataset.group!==String(group)){
        strip.dataset.group=String(group);
        const g=groups[group];
        $("active-sequence-title").textContent=`第 ${group+1} 组舞步`;
        strip.innerHTML=clips.flatMap((c,i)=>c.start<beatAt(g.end)-1e-8 && endBeat(i)>beatAt(g.start)+1e-8?
          [`<button data-sequence-clip="${i}" aria-controls="step-editor" title="调整这个动作">${esc(stageMoveName(c.move))} <small>${+(endBeat(i)-c.start).toFixed(1)} 拍</small></button>`]:[]).join("");
      }
      const active=strip.querySelector(`[data-sequence-clip="${play?clipAt(b):selected}"]`);
      const previous=strip.querySelector("[aria-current]");
      if(active!==previous){
        previous?.removeAttribute("aria-current");active?.setAttribute("aria-current","step");
      }
      const g=groups[group],label=$("match-group");
      const text=`第 ${group+1} 组 · ${hitStamp(g.start)} – ${hitStamp(g.end)}`;
      if(label.textContent!==text)label.textContent=text;
    }
    const old=rail.querySelector("[aria-current]"),current=rail.children[group];
    if(old!==current){old?.removeAttribute("aria-current");current?.setAttribute("aria-current","true");}
    $("group-join").disabled=group<=0;
    $("group-cut").disabled=!groups[group] || position-groups[group].start<.055 || groups[group].end-position<.055;
    trimView?.cursor(position);
    $("dance-clock").textContent=hitStamp(position);
    $("dance-drums").setAttribute("aria-valuenow",position.toFixed(3));
    $("dance-drums").setAttribute("aria-valuetext",hitStamp(position));
    $("dance-playhead").style.left=Math.max(0,Math.min(timelineX(lastBeat())-1,timelineX(b)))+"px";
    $("dance-section").value=sectionAt(b);
    if(play || $("ws-time").dataset.cursor!==String(position)){
      $("ws-time").value=position.toFixed(3);$("ws-time").dataset.cursor=String(position);
    }
    const cut=snapBeat(b);
    $("dance-split").disabled=!!play || cut<=clips[selected].start+.00001 || cut>=endBeat(selected)-.00001;
  }
  function reveal(b) {
    const box=$("dance-scroll"),x=timelineX(b);
    if (x<box.scrollLeft || x>box.scrollLeft+box.clientWidth-24) box.scrollLeft=Math.max(0,x-box.clientWidth*.18);
  }
  function editor() {
    const c=clips[selected],start=Math.max(firstBeat(),c.start),end=Math.min(lastBeat(),endBeat(selected));
    $("dance-clip-title").textContent=stageMoveName(c.move);
    $("step-editor").style.setProperty("--step-color",ink(c.move));
    $("dance-range").textContent=`${hitStamp(timeAt(start))} – ${hitStamp(timeAt(end))} · ${+(end-start).toFixed(2)} 拍`;
    const cues=activeAccents.filter(cue=>cue.clip===c.id);
    $("dance-accents-row").hidden=!cues.length;
    $("dance-accents").checked=!c.muteAccents;
    $("dance-accents-times").textContent=cues.map(cue=>hitStamp(cue.t)).join("、");
    $("align-detail").checked=!!c.alignBeats;
    const jumpCombo=!!moves[c.move].jumpPhase;
    $("align-detail").disabled=c.move==="rest" || !!moves[c.move].command || jumpCombo;
    $("dance-dynamics").checked=!!c.dynamics;
    $("dance-dynamics").disabled=$("align-detail").disabled || !c.alignBeats;
    $("dance-move").value=c.move;
    const special=c.move==="rest" || !!moves[c.move].command;
    $("dance-period").disabled=special || jumpCombo;
    $("dance-period").value=c.fit?"fit":String(c.cycle);
    $("step-cycle-summary").textContent=special?"":jumpCombo?"组合起跳":c.fit?"整步一轮":c.cycle+" 拍一轮";
    const span=endBeat(selected)-c.start;
    $("tempo-reading").textContent=jumpCombo?(clipJump(selected)?"整步一轮，保留蓄力和落地时间":`这一舞步需要至少 ${minimumJumpCycle} 秒`):
      special?"这个动作按指令执行":`这一步占 ${+span.toFixed(2)} 拍 · 播放 ${c.fit?1:+(span/c.cycle).toFixed(2)} 轮`;
    $("step-solo").disabled=!!play || busy;
    $("dance-amp").value=c.amp || 84;
    $("dance-amp-value").value=c.move==="rest"?0:c.amp;
    $("dance-amp").disabled=$("dance-amp-value").disabled=special;
    $("step-prev").disabled=$("dance-earlier").disabled=selected<=visibleClipAt(firstBeat());
    $("step-next").disabled=$("dance-later").disabled=selected>=visibleClipAt(lastBeat());
    $("step-prev").title=$("step-prev").disabled?"已是第一步":"上一步 · "+stageMoveName(clips[selected-1].move);
    $("step-next").title=$("step-next").disabled?"已是最后一步":"下一步 · "+stageMoveName(clips[selected+1].move);
    $("dance-undo").disabled=!history.length;$("dance-redo").disabled=!future.length;
    $("dance-note").value=c.note ?? "";
    const line=settings.lines.filter(l=>l.start<timeAt(end) && l.end>timeAt(c.start)).map(l=>l.text).join(" ");
    $("dance-clip-lyrics").textContent=line?"歌词 · "+line:"";
    $("dance-note-status").textContent=saved?"动作和备注自动保存在当前浏览器。":"当前浏览器无法保存编辑。";
    drawTrack(); sync();
  }
  function seek(t,pick=true,index){
    if(trimView?.active)trimView.stop();
    position=clamp(t,settings.from,settings.to);
    const b=beatAt(position);
    if(pick){selected=index ?? visibleClipAt(b);editor();}
    else paintPosition();
    reveal(b);
  }
  function selectClip(index,t){
    if(!clips[index])return;
    const start=Math.max(settings.from,timeAt(clips[index].start));
    const end=Math.min(settings.to,timeAt(endBeat(index)));
    seek(clamp(t ?? start,start,Math.max(start,end-.000001)),true,index);
  }
  function reorder(from,to) {
    if (from===to || to<0 || to>=clips.length) return;
    remember();
    const spans=clips.map((c,i)=>endBeat(i)-c.start);
    const [moved]=clips.splice(from,1),[span]=spans.splice(from,1);
    clips.splice(to,0,moved);spans.splice(to,0,span);
    let b=0;clips.forEach((c,i)=>{c.start=b;b+=spans[i];});
    selected=to;save();selectClip(to);
  }
  function attachDrag() {
    const lane=$("dance-clips"),box=$("dance-scroll");
    const indexAt=x=>visibleClipAt(beatAtX(x-lane.getBoundingClientRect().left));
    lane.addEventListener("pointerdown",e=>{
      const btn=e.target.closest("[data-cut]");
      if(play || busy || !btn || e.button!==0 || drag) return;
      drag={pointer:e.pointerId,from:+btn.dataset.cut,edge:e.target.hasAttribute("data-edge"),x:e.clientX,scroll:box.scrollLeft,moved:false};
      lane.setPointerCapture(e.pointerId);
    });
    lane.addEventListener("pointermove",e=>{
      if(!drag || e.pointerId!==drag.pointer) return;
      if(Math.abs(e.clientX-drag.x)<4 && !drag.moved) return;
      drag.moved=true;
      const r=box.getBoundingClientRect();
      if(e.clientX<r.left+24) box.scrollLeft-=px;
      if(e.clientX>r.right-24) box.scrollLeft+=px;
      const i=drag.from;
      if(drag.edge) {
        const delta=e.clientX-drag.x+box.scrollLeft-drag.scroll;
        const a=Math.max(firstBeat(),clips[i].start),b=Math.min(lastBeat(),endBeat(i+1));
        const gap=Math.min(1,(b-a)/4);
        const margin=snap==="beat"?gap:Math.min(gap,.02);
        drag.cut=clamp(snapBeat(endBeat(i)+delta/px),a+margin,b-margin);
        lane.querySelector(`[data-cut="${i}"]`).style.width=(drag.cut-a)*px+"px";
        lane.querySelector(`[data-cut="${i+1}"]`).style.width=(b-drag.cut)*px+"px";
      } else {
        lane.querySelector(".drop-target")?.classList.remove("drop-target");
        lane.querySelector(`[data-cut="${indexAt(e.clientX)}"]`).classList.add("drop-target");
      }
    });
    function finish(e,cancel) {
      if(!drag || drag.pointer!==e.pointerId) return;
      const d=drag;drag=null;
      if(!lane.isConnected) return;
      if(lane.hasPointerCapture(e.pointerId)) lane.releasePointerCapture(e.pointerId);
      if(cancel) {drawTrack();return;}
      if(d.moved && !d.edge){
        const target=indexAt(e.clientX);
        if(target===d.from)selectClip(d.from);
        else reorder(d.from,target);
      }else if(d.moved && d.cut!==undefined){
        remember();clips[d.from+1].start=d.cut;save();selectClip(d.from);
      }else{
        const t=timeAt(beatAtX(e.clientX-lane.getBoundingClientRect().left));
        selectClip(d.from,t);
      }
    }
    lane.addEventListener("pointerup",e=>finish(e,false));
    for(const name of ["pointercancel","lostpointercapture"]) lane.addEventListener(name,e=>finish(e,true));
    lane.addEventListener("click",e=>{
      const btn=e.target.closest("[data-cut]");
      if(!play && !busy && btn && e.detail===0){
        const index=+btn.dataset.cut;
        selectClip(index);lane.querySelector(`[data-cut="${index}"]`)?.focus({preventScroll:true});
      }
    });
  }

  function rehearsalRange(scope=$("dance-scope").value){
    if(scope==="group" && groups.length){const g=groups[groupAt(position)];return [g.start,g.end];}
    const start=scope==="clip"?Math.max(settings.from,timeAt(clips[selected].start)):
      scope==="all" || position>=settings.to-.02?settings.from:Math.max(position,settings.from);
    const end=scope==="clip"?Math.min(settings.to,timeAt(endBeat(selected))):settings.to;
    return [start,end];
  }
  function clipJump(index){
    const clip=clips[index];
    return jumpCue(moves[clip.move],timeAt(clip.start),timeAt(endBeat(index)));
  }
  function jumpRangeIssue(from,to){
    for(const [index,clip] of clips.entries()){
      const start=timeAt(clip.start),end=timeAt(endBeat(index));
      if(!moves[clip.move].jumpPhase || end<=from || start>=to)continue;
      const cue=clipJump(index),name=moves[clip.move].name;
      if(!cue)return `${name}需要至少 ${minimumJumpCycle} 秒，请延长舞步。`;
      if(cue.time>=from && cue.time<to && (from>start+.001 || to<end-.001))
        return `请完整选中「${name}」，为蓄力和落地留出时间。`;
    }
    return "";
  }
  function liveIssue(s){
    const [at,end]=play?[position,play.until]:rehearsalRange();
    if(clips.some((part,i)=>moves[part.move].simulationOnly && timeAt(part.start)<end && timeAt(endBeat(i))>at))
      return "排练范围含仅供仿真的移步";
    if(!play){
      const timingIssue=jumpRangeIssue(at,end);
      if(timingIssue)return timingIssue;
    }
    if(s.driveIssue!=="等待机身起身并进入活动状态")return s.driveIssue;
    const cmd=moves[clips[clipAt(beatAt(at))].move].command;
    return cmd==="unlock" || (play?.posture && cmd==="lock")?null:s.driveIssue;
  }
  function updateComparison(s){
    const run=play;
    if(!run?.compare || !run.source || !physics)return;
    const report=s.latest?.["device/status/robot/status"];
    const age=report?Date.now()/1000-report.time:Infinity;
    const t=run.sourceOffset+run.context.currentTime-run.started-age;
    const fresh=age>=-.05 && age<2 && t>=run.sourceOffset && t<=run.until;
    const sim=fresh?physics.attitudeAt(t):null;
    $("simreal-time").textContent=fresh?"回馈接收时刻 "+hitStamp(t):"等待本段姿态回馈";
    const fields=["pitch_angle","roll_angle","gimbal_angle"];
    const rows=$("simreal-comparison").querySelector("tbody").rows;
    for(let i=0;i<fields.length;i++){
      const raw=fresh?report.data?.[fields[i]]:null;
      const actual=Number.isFinite(raw)?raw/10:null;
      const model=sim?.[i] ?? null;
      const diff=model!==null && actual!==null?((actual-model+540)%360)-180:null;
      const values=[model,actual,diff];
      for(let j=0;j<values.length;j++)rows[i].cells[j+1].textContent=values[j]===null?"—":values[j].toFixed(1)+"°";
    }
  }
  function sync() {
    if(!$("dance-live")) return;
    const s=getState(),ready=s.mode==="live" && !liveIssue(s);
    if(play?.gesture && (!ready || s.mode!==play.mode)) {stop(s.driveIssue || "设备连接已变化");return;}
    updateComparison(s);
    for(const el of $("dance-editor").querySelectorAll("[data-step],#cut-next"))el.disabled=busy || !!play;
    if(choreo){
      for(const el of document.querySelectorAll("[data-choreo-step],#choreo-open-library,#stage-library-open"))el.disabled=busy || !!play;
    }
    $("simreal-toggle").disabled=busy || !!play;
    $("cut-mark").disabled=busy || (!!play && (!play.simulate || !play.source));
    $("dance-live").disabled=busy || !!play || !ready;
    $("dance-sim").disabled=busy || !!play;
    $("dance-stop").disabled=!play;
    $("match-ai").disabled=busy || !!play || !!aiPending || !matchGroupHasBeats();
    const reason=s.mode!=="live"?"请连接 BENI":s.driveIssue==="设备自主互动正在接管"
      ?"请在 Mondo App 的「驾驶 → ♥」关闭「与 Beni 互动」":liveIssue(s);
    $("dance-live").title=ready?"跟随音乐向 BENI 实时发送动作":reason;
    const hasSideHops=clips?.some(c=>moves[c.move]?.landingY);
    $("dance-status").textContent=(stage===3 && !play && !ready?stateText+" · 真机执行需就绪："+reason:stateText)+
      (stage===3 && hasSideHops?" · 横向落点仅供预演，真机执行原地起跳":"");
  }
  function lock(locked) {
    for(const el of $("dance-editor").querySelectorAll("#step-editor,.arrangement-tools,.active-sequence,#stage-compact,.cut-footer,.studio-library,.cut-source,.timeline-controls > :not(#cut-mark),.timeline-options,.match-heading,#dance-options,#dance-track,#dance-scope,.workshop-card:not(.lyric-tools),.lyric-tools details,.timeline-beat-tools")) el.inert=locked;
    $("ws-lyrics").disabled=locked;
  }
  function showAxes(signal) {
    for(const key of Object.keys(axes)){
      const value=Math.round((signal[key]||0)*100),label=$("dance-axis-"+key);
      label.textContent=value+"%";
      label.parentElement.style.setProperty("--axis-width",Math.min(100,Math.abs(value))/2+"%");
      label.parentElement.style.setProperty("--axis-left",value<0?50-Math.min(100,-value)/2+"%":"50%");
    }
  }
  function stop(message="已停止") {
    trimView?.stop();
    if(!play) return;
    const old=play;play=null;clearTimeout(timer);
    old.abort.abort();old.audio.pause();
    const sampleTime=$("simreal-time");
    if(old.compare && sampleTime)sampleTime.textContent=old.source?sampleTime.textContent+" · 已停止":"准备已结束";
    old.source?.stop();if(old.context) old.context.close().catch(()=>{});
    if(old.gesture && old.sentMotion) sendHold({active:false,gesture:old.gesture}).catch(e=>notice(e.message,true));
    if(old.originalClips){clips=old.originalClips;updateAccents();clearPhysics();}
    if(old.restoreCursor!==undefined)position=old.restoreCursor;
    if(!$("dance-editor")) return;
    stateText=message;lock(false);showAxes({});
    selected=visibleClipAt(beatAt(position));editor();
    $("dance-clips").querySelector(".playing")?.classList.remove("playing");
    if(markedDuringPreview){markedDuringPreview=false;rebuildPlans();clearPhysics();editor();previewPhysics();}
    else if(!old.simulate || old.originalClips) previewPhysics();
    paintPosition();sync();
  }

  // These accents belong to the recording. Only apply them to the matching
  // factory passage so a replacement, cut, or rearrangement keeps its own motion.
  function movementPeaks(id,sine=true,compact=false,primaryOnly=false){
    const key=id+(sine?"/sin":"/cos")+(compact?"/compact":"")+(primaryOnly?"/primary":"");
    if(!poses.has(key))poses.set(key,posePeaks(phase=>{
      const signal=movementSignal(moves[id],phase,1,sine?Math.sin:Math.cos);
      if(compact){delete signal.forward;delete signal.turn;}
      if(!primaryOnly)return signal;
      const main=accentAxis[id] ?? Object.entries(moves[id].mix).filter(([axis])=>axis in signal)
        .sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))[0]?.[0];
      return main?{[main]:signal[main]}:{};
    }));
    return poses.get(key);
  }
  function rebuildPlans(){
    plans=clips.map((part,i)=>{
      const end=endBeat(i);
      const sine=!part.accentIn && (part.groupCycle || (part.fit && !["swing","salute"].includes(part.move)));
      const peaks=movementPeaks(part.move,sine,part.compactTravel,part.dynamics);
      return detailPlan(part.start,end,part.fit?end-part.start:part.cycle,peaks,score.drumHits,timeAt,part.alignBeats,manualHits,part.dynamics);
    });
    envelopes=plans.map((points,i)=>clips[i].dynamics?dynamicsEnvelope(points,clips[i].amp):null);
  }
  function jumpLanding(part){
    if(moves[part.move].command!=="jump" || !Number.isFinite(part.jumpCue))return null;
    const expected=timeAt(part.start)+.50;
    const matched=Math.abs(part.jumpCue-expected)<.075 &&
      score.drumHits.some(([t])=>Math.abs(part.jumpCue-t)<.002);
    return {t:matched?part.jumpCue:expected,matched};
  }
  function drawDetailBeats(){
    const lane=$("detail-beats");
    const details=[];
    for(const [i,part] of clips.entries()){
      const from=timeAt(part.start),end=timeAt(endBeat(i));
      const factory=score.clips.find(c=>c.id===part.id);
      const authored=!part.alignBeats && factory?.move===part.move && factory.start===part.start &&
        score.performanceCues?.filter(c=>c.move===part.move && c.t>=from && c.t<end);
      const points=authored?.length?authored.map(c=>({t:c.t,label:c.label,matched:score.drumHits.some(h=>Math.abs(h[0]-c.t)<.001)})):
        plans[i].filter(p=>p.label);
      for(const p of points)details.push({...p,clip:i});
      if(!authored?.length && moves[part.move].command)details.push({t:from,label:moves[part.move].name,clip:i});
      const combinedJump=moves[part.move].jumpPhase && clipJump(i);
      if(combinedJump && combinedJump.time>=from && combinedJump.time<end)
        details.push({t:combinedJump.time,label:"起跳指令",clip:i});
      const landing=jumpLanding(part);
      if(landing && landing.t<end)details.push({...landing,label:landing.matched?"落地重音":"预计落地",clip:i});
    }
    for(const cue of activeAccents){
      if(!cue.muted)details.push({t:cue.t,label:axes[cue.axis].label+"重音",matched:true,clip:clipAt(beatAt(cue.t))});
    }
    const ordered=details.filter(p=>inRange(p.t)).sort((a,b)=>a.t-b.t);
    lane.innerHTML=ordered.map((p,i)=>{
      const left=timelineX(beatAt(p.t)),next=ordered[i+1];
      const width=Math.max(0,timelineX(next?beatAt(next.t):lastBeat())-left);
      const strength=p.matched && envelopes[p.clip]?.length?" · 目标幅度 "+Math.round(amplitudeAt(envelopes[p.clip],p.t,clips[p.clip].amp))+"%":"";
      const title=p.label+" · "+hitStamp(p.t)+(p.matched?" · 踩点":p.onGrid?" · 半拍网格":" · 动作相位")+strength;
      return `<button type="button" data-time="${p.t}" data-clip="${p.clip}" class="${p.matched?"matched":""}" title="${esc(title)}" aria-label="${esc(title)}" style="left:${left}px;width:${width}px"><i></i>${width>40?esc(p.label):""}</button>`;
    }).join("");
  }
  function updateAccents() {
    rebuildPlans();
    const originals=new Map(score.clips.map(c=>[c.id,c]));
    const factory=clips.map(part=>{
      const base=originals.get(part.id);
      return base && Math.abs(part.start-base.start)<1e-6 && part.move===base.move &&
        part.cycle===base.cycle && !!part.fit===!!base.fit && !moves[part.move].command && part.move!=="rest";
    });
    activeAccents=[];
    for(const cue of score.accents ?? []){
      const i=clipAt(beatAt(cue.t)),part=clips[i];
      if(!factory[i] || part.id!==cue.clip)continue;
      const prior=factory[i-1] && !clips[i-1].muteAccents;
      const next=factory[i+1] && !clips[i+1].muteAccents;
      activeAccents.push({...cue,amp:part.amp/100,muted:!!part.muteAccents,
        from:timeAt(clips[prior?i-1:i].start),to:timeAt(endBeat(next?i+1:i))});
    }
  }
  function musicalCues(start,end){
    const aligned=plans.flatMap((points,i)=>clips[i].alignBeats
      ?points.filter(p=>p.matched && p.t>=start && p.t<end).map(p=>({t:p.t,axes:p.axes,sides:p.sides,label:p.label})):[]);
    for(const [i,c] of clips.entries()){
      const landing=jumpLanding(c);
      if(landing?.matched && landing.t>=start && landing.t<Math.min(end,timeAt(endBeat(i))))
        aligned.push({t:landing.t,event:"landing",enabled:true});
    }
    if(score.performanceCues){
      const authored=score.performanceCues.filter(c=>c.t>=start && c.t<end &&
        !clips[clipAt(beatAt(c.t))].alignBeats && score.drumHits.some(([t])=>Math.abs(t-c.t)<.001))
        .map(c=>({...c,enabled:clips[clipAt(beatAt(c.t))].move===c.move}));
      return [...authored,...aligned].sort((a,b)=>a.t-b.t);
    }
    if(clips.every(c=>c.alignBeats))return aligned;
    const times=new Set(score.drumHits.filter(([t,v])=>t>=start && t<end && v>=65).map(([t])=>t));
    for(const phrase of phraseSections(start,end,settings.lines,score.drumHits,settings.stride,score.bpm)){
      if(phrase.line)times.add(phrase.start);
    }
    const original=[...times].filter(t=>!clips[clipAt(beatAt(t))].alignBeats).map(t=>{
      const accent=activeAccents.find(c=>!c.muted && Math.abs(c.t-t)<.001);
      const move=moves[clips[clipAt(beatAt(t))].move];
      return {t,axes:accent?[accent.axis]:move.command?[]:Object.keys(move.mix),side:accent?.side};
    });
    return [...original,...aligned].sort((a,b)=>a.t-b.t);
  }
  function sample(t,start,end,simulate=false) {
    const beat=beatAt(t),idx=clipAt(beat),part=clips[idx],local=beat-part.start;
    const move=moves[part.move];
    if(move.jumpPhase){
      const from=timeAt(part.start),to=timeAt(endBeat(idx));
      return movementSignal(move,clamp((t-from)/(to-from),0,1),part.amp/100);
    }
    const span=endBeat(idx)-part.start;
    // Start the shoulder accent slightly ahead of the soundtrack to allow
    // the chassis to reach its first peak on the beat. Fade the offset by the end.
    const advance=part.accentIn?Math.min(.05*score.bpm/60,span*.1):0;
    const lead=simulate && part.dynamics?simulationLead[plans[idx].find(p=>p.label)?.axes[0]] ?? 0:0;
    const timed=Math.min(t+lead,timeAt(endBeat(idx)),end);
    const phase=part.alignBeats?mappedPhase(plans[idx],timed):(local+advance*(1-local/span))/(part.fit?span:part.cycle);
    const playbackEdge=clamp(Math.min(t-start,end-t)*score.bpm/60*4,0,1);
    const edge=clamp(Math.min(part.accentIn?1:local,span-local)*4,0,1);
    const amplitude=amplitudeAt(envelopes[idx],timed,part.amp);
    let signal;
    if(!part.accentIn && (part.groupCycle || (part.fit && !["swing","salute"].includes(part.move)))){
      signal=sampleCycle(part.move,phase,amplitude);
    }else{
      signal=movementSignal(moves[part.move],phase,amplitude/100*Math.min(edge,playbackEdge),Math.cos);
    }
    const next=clips[idx+1];
    if(next?.accentIn && !signal.holdHeading && !moves[part.move].command && !moves[next.move].command && part.move!=="rest"){
      const until=timeAt(next.start)-t,lead=Math.min(.19,(timeAt(next.start)-timeAt(part.start))*.45);
      const nextSpan=endBeat(idx+1)-next.start;
      const advanceSec=Math.min(.05,nextSpan*.1*60/score.bpm);
      if(until>=0 && until<lead+advanceSec && timeAt(next.start)<end){
        const phase=Math.max(0,advanceSec-until)*score.bpm/60/(next.fit?nextSpan:next.cycle);
        const target=movementSignal(moves[next.move],phase,next.amp/100*playbackEdge,Math.cos);
        const u=Math.min(1,1+(advanceSec-until)/lead),blend=u*u*(3-2*u);
        signal=Object.fromEntries(Object.keys(axes).map(k=>[k,(signal[k]||0)*(1-blend)+(target[k]||0)*blend]));
      }
    }
    if(!part.muteAccents && activeAccents.length){
      // Smooth a single posture axis into the accent, then return it to the
      // original movement. Keep adjacent clips and deliberate rests intact.
      const first=floorIndex(activeAccents,t-.48,a=>a.t);
      for(let i=first;i<activeAccents.length;i++){
        const cue=activeAccents[i];
        if(cue.t>t+.48)break;
        if(cue.muted || t<cue.from || t>=cue.to || cue.t<start || cue.t>=end)continue;
        const lead=cue.axis==="gimbal" ? .065 : .075;
        const phase=(t-cue.t+lead)/.24;
        if(Math.abs(phase)>=1)continue;
        const blend=(1+Math.cos(Math.PI*phase))*.5;
        const base=signal[cue.axis] || 0;
        signal[cue.axis]=base+(cue.side*cue.amp*playbackEdge-base)*blend;
      }
    }
    if((settings.compactStage || part.compactTravel) && move.mix.forward && !move.preserveTravel && !move.simulationOnly && !move.command){
      const period=part.fit?span:part.cycle;
      const onset=part.start+period*Math.floor(Math.max(0,local)/period);
      const from=Math.max(start,timeAt(onset)),to=Math.min(end,timeAt(Math.min(endBeat(idx),onset+period)));
      Object.assign(signal,compactTravel(t-from,to-from,part.amp/100,Math.sign(move.mix.forward),move.mix.turn || 0));
    }
    if(moves[part.move].pitchSpan)signal.rehearsalPitch=signal.pitch*moves[part.move].pitchSpan;
    return signal;
  }

  async function start(simulate,scope,audition) {
    const s=getState(),a=$("dance-audio");
    if(stage<3 || busy || play || drag || (!simulate && (s.mode!=="live" || liveIssue(s)))) return;
    const [startTime,until]=rehearsalRange(scope);
    if(startTime>=until){notice("选中片段位于裁剪范围之外",true);return;}
    beforePlay?.();
    const compare=!simulate && $("simreal-toggle").checked;
    $("simreal-comparison").hidden=!compare;
    if(compare){$("simreal-time").textContent="准备同步";for(const cell of $("simreal-comparison").querySelectorAll("td"))cell.textContent="—";}
    const run={audio:a,simulate,compare,until,abort:new AbortController(),mode:s.mode,gesture:simulate?null:crypto.randomUUID()};
    if(simulate && scope==="clip")run.restoreCursor=position;
    if(simulate && audition){
      run.originalClips=clips;run.restoreCursor=position;run.audition=audition.name;
      clips=replaceRange(startTime,until,audition.steps.map(s=>arrangedClip(s,beatAt(s.start))));
      updateAccents();clearPhysics();
    }
    const timingIssue=jumpRangeIssue(startTime,until);
    if(timingIssue){
      if(run.originalClips){clips=run.originalClips;updateAccents();previewPhysics();}
      notice(timingIssue,true);return;
    }
    position=startTime;play=run;lock(true);stateText="正在载入音乐";if(run.audition)drawTrack();sync();
    if(play!==run)return;
    try {
      if(simulate || compare) {
        // Unlock the audio clock in the click event, before asynchronous physics preparation.
        run.context=new AudioContext();
        await run.context.resume();
        if(play!==run)return;
        if(!simMusic) {
          const file=await fetch(songUrl,{signal:run.abort.signal});
          if(!file.ok) throw Error("无法读取配乐");
          const decoded=await run.context.decodeAudioData(await file.arrayBuffer());
          if(play!==run)return;
          simMusic=decoded;
        }
        $("dance-simulation").hidden=false;stateText=compare?"准备真机与仿真同步播放":"准备仿真预演";position=startTime;sync();
        await loadPhysics(startTime,until,compare);
        if(play!==run)return;
        if(compare && (getState().mode!=="live" || liveIssue(getState()) || document.hidden || !document.hasFocus())){stop("真机执行条件已变化");return;}
        position=startTime;paintPosition();

        const source=run.context.createBufferSource();
        source.buffer=simMusic;source.connect(run.context.destination);
        run.sourceOffset=startTime;run.started=run.context.currentTime;
        source.start(run.started,startTime,until-startTime);
        run.source=source;
      } else {
        $("dance-simulation").hidden=true;
        a.currentTime=startTime;
        await a.play();
      }
    } catch(e) {if(play===run) stop((compare?"同步播放准备失败 · ":simulate?"仿真预演失败 · ":"音乐无法播放 · ")+e.message);return;}
    if(play!==run) return;
    const musicTime=()=>run.source?startTime+run.context.currentTime-run.started:a.currentTime;
    let lastTick=performance.now(),lastTime=musicTime(),advancedAt=lastTick,active=-1;
    async function tick() {
      if(play!==run) return;
      const now=performance.now();
      if(document.hidden || (!simulate && !document.hasFocus()) || document.querySelector("dialog[open]") ||
        (!simulate && (getState().mode!==run.mode || liveIssue(getState()) || now-lastTick>300))) {stop("播放已中断");return;}
      lastTick=now;
      const current=musicTime();
      position=Math.min(current,until);
      const done=(!run.source && a.ended) || position>=until;
      if(current!==lastTime) {lastTime=current;advancedAt=now;}
      if(!done && ((!run.source && a.paused) || now-advancedAt>(simulate?5000:300))) {stop("音乐已暂停或缓冲，请重新播放");return;}
      const b=beatAt(position),i=clipAt(b),c=clips[i];
      const signal=sample(position,startTime,until);
      paintPosition();reveal(b);showAxes(signal);
      if(!moves[c.move].command)run.posture=false;
      const entered=active!==i;
      if(entered) {
        $("dance-clips").querySelector(".playing")?.classList.remove("playing");
        $("dance-clips").querySelector(`[data-cut="${i}"]`)?.classList.add("playing");active=i;
        stateText=(run.audition?"候选试跳 · "+run.audition:simulate?"仿真预演":compare?"真机与仿真同步":"真机执行")+" · "+(simulate?stageMoveName(c.move):moves[c.move].name);sync();
      }
      try {
        if(play!==run)return;
        if(run.gesture && !done)run.sentMotion=true;
        const move=moves[c.move],cue=move.jumpPhase && clipJump(i);
        const needJump=cue && cue.time>=startTime && position>=cue.time && run.embeddedJump!==i;
        if(run.gesture && needJump && !done){
          run.embeddedJump=i;
          await sendHold({active:false,gesture:run.gesture});if(play!==run)return;
          run.gesture=crypto.randomUUID();
          await button("jump");
          lastTick=performance.now();
        }else if(run.gesture && move.command) {
          if(entered && !done && timeAt(c.start)>=startTime-.001){
            run.posture=["lock","unlock"].includes(moves[c.move].command);
            await sendHold({active:false,gesture:run.gesture});if(play!==run)return;
            run.gesture=crypto.randomUUID();
            await button(moves[c.move].command);
            lastTick=performance.now();
          }
        } else if(run.gesture && !done) await sendHold({active:true,gesture:run.gesture,data:{...driveData([0,0]),...signalFrame(signal),speed:0}});
      } catch(e) {if(play===run) stop(e.message);return;}
      if(play!==run) return;
      if(done) {stop("本段播放完毕");return;}
      timer=setTimeout(tick,36);
    }
    tick();
  }

  function localEdit(change){remember();change(clips[selected]);save();editor();}
  function changeStepMove(clip,id){
    if(clip.move===id)return;
    const previousWasFixed=clip.move==="rest" || Boolean(moves[clip.move].command);
    clip.move=id;
    delete clip.jumpCue;
    clip.accentIn=false;
    clip.groupCycle=true;
    clip.muteAccents=true;
    clip.compactTravel=!!clip.compactTravel && !!moves[id].mix.forward;
    if(previousWasFixed && id!=="rest" && !moves[id].command){
      clip.fit=true;clip.alignBeats=true;
    }
    clip.amp=id==="rest"?0:clip.amp || 86;
  }
  function events() {
    for(const radio of $("dance-editor").querySelectorAll('[name="stage-look"]')){
      radio.onchange=()=>{settings.sceneLook=radio.value;persistSettings();physics?.changeLook(radio.value);};
    }
    $("track-detail-toggle").onclick=e=>{
      const enabled=e.currentTarget.getAttribute("aria-pressed")!=="true";
      $("dance-editor").classList.toggle("show-step-accents",enabled);
      e.currentTarget.setAttribute("aria-pressed",String(enabled));
      e.currentTarget.textContent=enabled?"收起重音":"显示重音";
      drawTrack();
    };
    $("active-steps").onclick=e=>{
      const chip=e.target.closest("[data-sequence-clip]");
      if(!chip || busy || play)return;
      const i=Number(chip.dataset.sequenceClip),g=groups[groupAt(position)];
      selectClip(i,Math.max(g.start,timeAt(clips[i].start)));
      if(e.detail===0)$("active-steps").querySelector(`[data-sequence-clip="${i}"]`)?.focus({preventScroll:true});
    };

    const expand=$("stage-expand"),stageCard=expand.closest(".rehearsal-workspace");
    expand.hidden=!document.fullscreenEnabled;
    expand.onclick=async()=>{
      try{
        if(document.fullscreenElement===stageCard)await document.exitFullscreen();
        else await stageCard.requestFullscreen();
      }catch(error){notice(error.message,true);}
    };
    stageCard.onfullscreenchange=()=>{requestAnimationFrame(()=>{if($("dance-track"))drawTrack();});expand.textContent=document.fullscreenElement===stageCard?"退出全屏":"全屏编辑";};

    $("detail-beats").onclick=e=>{
      const mark=e.target.closest("[data-time]");
      if(mark && !play && !busy)selectClip(+mark.dataset.clip,+mark.dataset.time);
    };
    $("dance-dynamics").onchange=e=>localEdit(c=>{c.dynamics=e.target.checked;});
    $("align-detail").onchange=e=>localEdit(c=>{
      c.alignBeats=e.target.checked;
      if(c.alignBeats){c.groupCycle=true;c.accentIn=false;c.muteAccents=true;}
    });
    const drums=$("dance-drums");
    function hitUnderPointer(e) {
      return nearestHit(timeAt(beatAtX(e.clientX-drums.getBoundingClientRect().left)));
    }
    let markerDrag=null;
    drums.onpointerdown=e=>{
      if(play || busy || !e.isPrimary || e.button!==0)return;
      const t=hitUnderPointer(e),index=floorIndex(visibleHits,t,h=>h[0]);
      const x=beatAtX(e.clientX-drums.getBoundingClientRect().left);
      if(!visibleHits.length || Math.abs(x-beatAt(t))*px>7){seek(groups[groupAt(timeAt(x))].start);return;}
      markerDrag={id:e.pointerId,x:e.clientX,t,index,near:Math.abs(x-beatAt(t))*px<=7,moved:false};
      drums.setPointerCapture(e.pointerId);drums.focus({preventScroll:true});
    };
    function draggedTime(e){
      return timeAt(beatAtX(e.clientX-drums.getBoundingClientRect().left));
    }
    drums.onpointermove=e=>{
      if(!markerDrag || !markerDrag.near || markerDrag.id!==e.pointerId){
        drums.title="踩点 "+hitStamp(hitUnderPointer(e));return;
      }
      if(!markerDrag.moved && Math.abs(e.clientX-markerDrag.x)<4)return;
      markerDrag.moved=true;
      const t=draggedTime(e),marker=drums.children[markerDrag.index];
      marker.style.left=beatPercent(beatAt(t))+"%";marker.classList.add("dragging");
      seek(t,false);
    };
    drums.onpointerup=e=>{
      if(!markerDrag || markerDrag.id!==e.pointerId)return;
      const d=markerDrag;markerDrag=null;
      if(d.moved){moveMarker(d.t,draggedTime(e));renderWorkshop();}
      else seek(d.t);
    };
    drums.onlostpointercapture=drums.onpointercancel=()=>{
      if(markerDrag?.moved){renderWorkshop();seek(markerDrag.t);}
      markerDrag=null;
    };
    drums.onkeydown=e=>{
      if(play || !["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
      e.preventDefault();
      const hits=visibleHits;if(!hits.length)return;
      let i=floorIndex(hits,position,h=>h[0]);
      if(e.key==="Home") i=0;
      if(e.key==="End") i=hits.length-1;
      if(e.key==="ArrowRight" && hits[i][0]<=position) i++;
      if(e.key==="ArrowLeft" && hits[i][0]>=position) i--;
      seek(hits[clamp(i,0,hits.length-1)][0]);
    };
    for(const surface of [$("dance-ruler"),$("cut-wave")]){
      const scrub=(e,pick)=>{
        const beat=beatAtX(e.clientX-surface.getBoundingClientRect().left);
        seek(timeAt(stage===3?beat:snapBeat(beat)),pick);
      };
      surface.onpointerdown=e=>{
        if(play || busy || e.button!==0 || !e.isPrimary)return;
        surface.setPointerCapture(e.pointerId);scrub(e,false);
      };
      surface.onpointermove=e=>{if(surface.hasPointerCapture(e.pointerId))scrub(e,false);};
      surface.onpointerup=e=>{
        if(!surface.hasPointerCapture(e.pointerId))return;
        surface.releasePointerCapture(e.pointerId);scrub(e,true);
      };
    }
    $("dance-snap").value=snap;
    $("dance-snap").onchange=e=>{snap=e.target.value;paintPosition();};
    $("cut-mark").onclick=markNow;
    $("dance-scroll").title="拖动标尺定位 · M 打点 · 空格试听或预演 · ⌘ / Ctrl + 滚轮缩放";
    $("dance-sim").title="空格播放或停止仿真，播放时按 M 打点";
    $("cut-wave-view").value=settings.waveView==="audio"?"audio":"rhythm";
    $("cut-wave-view").onchange=e=>{settings.waveView=e.target.value;persistSettings();alignedWave();};
    $("dance-scroll").addEventListener("scroll",scheduleWave,{passive:true});
    $("dance-section").onchange=e=>seek(timeAt(score.sections[+e.target.value].start));
    function zoom(value,anchor,offset){
      zoomMode=String(value);drawTrack();
      $("dance-scroll").scrollLeft=Math.max(0,timelineX(anchor)-offset);
    }
    $("dance-zoom").onchange=e=>{
      const b=beatAt(position),box=$("dance-scroll");
      zoom(e.target.value,b,clamp(timelineX(b)-box.scrollLeft,0,box.clientWidth*.75));
    };
    $("dance-scroll").addEventListener("wheel",e=>{
      if(!(e.ctrlKey || e.metaKey) || play || busy || drag)return;
      e.preventDefault();
      const box=e.currentTarget,offset=e.clientX-box.getBoundingClientRect().left;
      const next=e.deltaY<0?zoomLevels.find(v=>v>px) ?? 128:zoomLevels.findLast(v=>v<px) ?? 10;
      zoom(next,beatAtX(box.scrollLeft+offset),offset);
    },{passive:false});
    $("dance-accents").onchange=e=>localEdit(c=>{c.muteAccents=!e.target.checked;});
    $("dance-move").onchange=e=>localEdit(c=>changeStepMove(c,e.target.value));
    $("dance-period").onchange=e=>localEdit(c=>{
      c.fit=e.target.value==="fit";
      if(!c.fit)c.cycle=+e.target.value;
      c.groupCycle=true;c.accentIn=false;c.muteAccents=true;
    });
    $("step-solo").onclick=()=>start(true,"clip");
    $("step-prev").onclick=()=>selectClip(selected-1);
    $("step-next").onclick=()=>selectClip(selected+1);
    $("stage-compact").onchange=e=>{settings.compactStage=e.target.checked;persistSettings();clearPhysics();previewPhysics();};
    let amplitudeGesture=null;
    $("dance-amp").oninput=e=>{
      const clip=clips[selected],value=+e.target.value;
      if(value===clip.amp)return;
      if(amplitudeGesture!==clip.id)remember();
      amplitudeGesture=clip.id;clip.amp=value;
      $("dance-amp-value").value=value;
      save();drawTrack();$("dance-undo").disabled=false;$("dance-redo").disabled=true;
    };
    $("dance-amp").onchange=()=>{amplitudeGesture=null;};
    $("dance-amp").onblur=()=>{amplitudeGesture=null;};
    $("dance-amp-value").onchange=e=>{
      const entered=e.target.valueAsNumber;
      const value=Number.isFinite(entered)?clamp(Math.round(entered),1,100):clips[selected].amp;
      e.target.value=value;
      if(value!==clips[selected].amp)localEdit(c=>{c.amp=value;});
    };
    $("dance-amp-value").onkeydown=e=>{if(e.key==="Enter")e.target.blur();};
    let noteId=null;
    $("dance-note").onblur=()=>{noteId=null;};
    $("dance-note").oninput=e=>{
      if(noteId!==clips[selected].id){remember();noteId=clips[selected].id;}
      clips[selected].note=e.target.value;save(false);$("dance-undo").disabled=false;$("dance-redo").disabled=true;
    };
    $("dance-apply").onclick=()=>{
      const c=clips[selected], p=readInstruction(c.note ?? "");
      if(!p) {
        $("dance-note-status").textContent="可直接应用「换成点头，幅度 92，每 4 拍一轮」。其他要求可点「复制给 Codex」发到对话里。";return;
      }
      localEdit(c=>{
        if(p.move)changeStepMove(c,p.move);
        Object.assign(c,p);
        if(p.cycle)c.fit=false;
        if(c.move==="rest")c.amp=0;
      });
      $("dance-note-status").textContent="修改已应用，可选择「仅选中片段」进行仿真预演。";
    };
    $("dance-copy").onclick=async()=>{
      const c=clips[selected];
      const text=`请修改 BENI《${score.title}》编舞，片段 ${c.id}，${$("dance-range").textContent}。当前为${moves[c.move].name}，幅度 ${c.amp}%，${c.cycle} 拍一轮。\n修改要求：${c.note || "（请补充）"}`;
      try {await navigator.clipboard.writeText(text);notice("已复制时间、拍号和修改要求");}
      catch {$("dance-note-status").textContent=text;}
    };
    function restore(source,target){
      const prior=source.pop();if(!prior)return;noteId=null;
      target.push(checkpoint(prior.marker));
      position=clamp(prior.position,settings.from,settings.to);
      if(prior.marker==="range"){
        applyRange(prior.from,prior.to,prior.position);
      }else if(prior.marker==="groups"){
        Object.assign(settings,{stride:prior.stride,groupCuts:prior.groupCuts,joinedCuts:prior.joinedCuts});updateWorkshop();
      }else if(prior.marker){
        settings.custom=prior.custom;settings.muted=prior.muted;
        updateWorkshop();selected=visibleClipAt(beatAt(position));
      }else{
        clips=prior.clips;selected=prior.selected;save();
      }
      editor();reveal(beatAt(position));
    }
    $("dance-undo").onclick=()=>restore(history,future);
    $("dance-redo").onclick=()=>restore(future,history);
    $("dance-earlier").onclick=()=>reorder(selected,selected-1);
    $("dance-later").onclick=()=>reorder(selected,selected+1);
    $("dance-split").onclick=()=>{
      const b=snapBeat(beatAt(position)),c=clips[selected];
      if(b<=c.start+.00001 || b>=endBeat(selected)-.00001) return;
      remember();clips.splice(selected+1,0,{...c,id:crypto.randomUUID(),start:b,note:"",accentIn:false});save();seek(timeAt(b));
    };
    $("dance-sim").onclick=()=>start(true);
    $("dance-live").onclick=()=>start(false);
    $("dance-stop").onclick=()=>stop();
    $("dance-audio").addEventListener("error",()=>{if(play) stop("音乐文件读取失败");});
    attachDrag();bindWorkshop();
  }
  function persistSettings() {
    try{localStorage.setItem(storageKey+".project",JSON.stringify(settings));}
    catch{notice("本机存储已满，本次音轨设置仅在当前页面有效",true);}
  }
  async function openSong(id,record,active=()=>true) {
    const naiwa=id===naiwaSong;
    const data=naiwa?await (await fetch("/assets/music/naiwa.json",{cache:"no-cache"})).json():
      record?.score ?? await (await fetch(scoreUrl)).json();
    if(id===phraseSong){
      const version=await (await fetch("/assets/music/zuixuan-phrase.json",{cache:"no-cache"})).json();
      if(version.clips.length)data.clips=version.clips;
      data.choruses=version.choruses;data.accents=[];data.title="最炫民族风 · 乐句编舞";
    }
    if(!active())return false;
    alternatives=[];aiOption=null;if(aiPending)aiPending.stale=true;
    trimView?.dispose();trimView=null;stage=1;clearPhysics();
    if(naiwa && record?.score.waveform)data.waveform=record.score.waveform;
    if(songUrl.startsWith("blob:"))URL.revokeObjectURL(songUrl);
    styleMatchPending=false;waveFailed=false;initialZoom=true;songId=id;songFile=record?.file;songUrl=songFile?URL.createObjectURL(songFile):naiwa?"/assets/music/naiwa.mp3":defaultUrl;
    storageKey=id==="default"?defaultKey:"beni.dance.song."+id+(naiwa?".duet":"");
    score=structuredClone(data);sourceHits=score.drumHits;simMusic=null;audioLoad=null;
    settings={matchAmplitude:0,matchTravel:"center",compactStage:!naiwa,from:0,to:duration(),custom:[],lines:score.lyrics ?? [],stride:16,density:"sparse",
      cast:naiwa?{formation:"facePair",members:[{skinId:"white",prop:"none"},{skinId:"red",prop:"none"}]}:
        {formation:"line",members:[{skinId:"white",prop:"none"}]}};
    try{
      const project=JSON.parse(localStorage.getItem(storageKey+".project"));
      if(project){
        Object.assign(settings,project);
        if(!["prairie","dune","atrium"].includes(settings.sceneLook)) settings.sceneLook="prairie";
        if(![-4,0,6].includes(settings.matchAmplitude))settings.matchAmplitude=0;
        if(settings.matchTravel!=="steps")settings.matchTravel="center";
        // Legacy source and algorithm preferences do not apply to saved SuperFlux results.
        for(const key of ["algorithm","kind","detected","onsets"])delete settings[key];
        if(settings.density!=="detail")settings.density="sparse";
        if(!project.density)settings.stride=project.stride===8?32:16;
      }
    }catch{}
    localStorage.setItem("beni.dance.activeSong",id);
    const url=new URL(location.href);
    if(url.searchParams.has("song") && url.searchParams.get("song")!==(naiwa?"naiwa":id)){url.searchParams.delete("song");window.history.replaceState(window.history.state,"",url);}
    position=settings.from;history.length=0;future.length=0;selected=0;stateText="待播放";
    refreshHits();return true;
  }
  function refreshHits(){
    if(analyzedWave!==score.waveform){analyzedWave=score.waveform;entries=soundEntries(analyzedWave);}
    const muted=new Set(settings.muted ?? []);
    manualHits=settings.custom.filter(([t])=>!muted.has(Math.round(t*1000))).sort((a,b)=>a[0]-b[0]);
    const analyses=settings.beatAnalyses ?? [];
    const factoryHits=songId===phraseSong?sourceHits.filter(([t])=>!analyses.some(r=>t>=r.from && t<r.to)):[];
    const auto=[...factoryHits,...analyses.flatMap(r=>metricalAccents(r,score.waveform,settings.density))];
    const chartGrid=score.beats.filter(t=>!analyses.some(r=>t>=r.from && t<r.to));
    musicGrid=[...chartGrid,...analyses.flatMap(r=>r.beats)].sort((a,b)=>a-b);
    const points=[...auto.filter(([t])=>!manualHits.some(([m])=>Math.abs(t-m)<.08)),...manualHits];
    score.drumHits=Array.from(new Map(points.map(([t,s])=>[Math.round(t*1000),[t,s]])).values())
      .filter(([t])=>!muted.has(Math.round(t*1000))).sort((a,b)=>a[0]-b[0]);
    groups=danceIntervals(score,settings,sourceHits,entries);
    visibleHits=score.drumHits.filter(([t])=>inRange(t));
  }
  function setStage(next) {
    if(play || !stepNames[next-1])return;
    trimView?.stop();
    if(stage>=3 && next<3)clearPhysics();
    stage=next;
    const root=$("dance-editor");root.dataset.stage=next;
    const transport=next===2?$("timeline-transport"):root.querySelector(".cut-source");
    transport.append(root.querySelector(".audition-bar"));
    for(const el of root.querySelectorAll("[data-stages]"))el.hidden=!el.dataset.stages.split(" ").includes(String(next));
    for(const btn of root.querySelectorAll("[data-step]"))btn.setAttribute("aria-pressed",String(+btn.dataset.step===next));
    if(choreo)for(const btn of document.querySelectorAll("[data-choreo-step]"))
      btn.setAttribute("aria-pressed",String(Number(btn.dataset.choreoStep)===next));
    $("cut-next").hidden=next===stepNames.length;
    $("cut-next").textContent=next===stepNames.length?"":"下一步 · "+stepNames[next];
    $("cut-footer").hidden=next===3;
    if(next===3)$("step-actions").append($("dance-history"));
    else $("cut-footer").prepend($("dance-history"));
    position=clamp(position,settings.from,settings.to);selected=visibleClipAt(beatAt(position));
    if(next>1 && (settings.from>0 || settings.to<duration()))zoomMode="range";
    editor();reveal(beatAt(position));
    if(next>1 && zoomMode==="range")$("dance-scroll").scrollLeft=0;
    scheduleWave();
    if(next===3){
      if(styleMatchPending && (score.waveform || waveFailed))generateCandidates();
      previewPhysics();
      root.querySelector(".rehearsal-workspace").scrollIntoView({block:"start"});
    }
  }
  function applyRange(from,to,at=from) {
    trimView?.stop();
    settings.from=from;settings.to=to;position=clamp(at,from,to);selected=visibleClipAt(beatAt(position));
    updateWorkshop();editor();reveal(beatAt(position));trimView?.syncRange();
  }
  function trim(from,to){
    if(!Number.isFinite(from) || !Number.isFinite(to) || from<0 || to>duration()+.001 || to-from<.099999){
      notice("入点和出点需位于音轨内，间隔至少 0.1 秒",true);trimView?.paintRange();return;
    }
    to=Math.min(duration(),to);
    if(Math.abs(from-settings.from)<1e-6 && Math.abs(to-settings.to)<1e-6)return;
    remember("range");applyRange(from,to);
  }
  function mount(){
    trimView?.dispose();trimView=null;
    clips=loadEdits();updateAccents();selected=visibleClipAt(beatAt(position));
    $("dance-editor").innerHTML=workspace();
    if(initialZoom){zoomMode=total()*32<$("dance-scroll").clientWidth?"range":"32";initialZoom=false;}
    events();
    trimView=bindTrim({score,settings,loadAudio:loadAudioBuffer,format:hitStamp,commit:trim,getPosition:()=>position,notify:notice,
      onPosition:t=>{position=t;paintPosition();if(stage>1)reveal(beatAt(t));}});
    const root=$("dance-editor");
    for(const btn of root.querySelectorAll("[data-step]"))btn.onclick=()=>setStage(+btn.dataset.step);
    $("cut-next").onclick=()=>{setStage(stage+1);if(stage!==3)root.scrollIntoView({block:"start"});};
    setStage(applyMove || offerMove?3:stage);loadWaveform();
    if(openLibraryOnMount)openLibrary();
    if(applyMove && moves[applyMove.move]){
      const {move,amplitude}=applyMove;applyMove=null;
      localEdit(c=>{
        changeStepMove(c,move);
        if(Number.isFinite(amplitude) && c.move!=="rest")c.amp=amplitude;
      });
    }
    if(offerMove && moves[offerMove]){
      $("step-ai").open=true;$("dance-note").value="换成"+moves[offerMove].name;
      $("dance-note-status").textContent="点「快速应用指令」替换选中区间";
      $("step-ai").scrollIntoView({block:"nearest"});offerMove=null;
    }
  }
  function lyricLane(){
    const lane=$("cut-lyrics");
    const lines=settings.lines.map((line,i)=>({line,i})).filter(({line})=>line.start<settings.to && line.end>settings.from);
    lane.hidden=$("cut-lyric-label").hidden=!lines.length;
    lane.innerHTML=lines.map(({line,i})=>{
      const start=Math.max(firstBeat(),beatAt(line.start)),end=Math.min(lastBeat(),beatAt(line.end));
      return `<button data-line="${i}" style="left:${beatPercent(start)}%;width:${beatPercent(end)-beatPercent(start)}%" title="${esc(line.text)}">${esc(line.text)}</button>`;
    }).join("");
  }
  function beatSummary(result){
    const sparse=metricalAccents(result,score.waveform,"sparse"),detail=metricalAccents(result,score.waveform,"detail");
    const chosen=settings.density==="sparse"?sparse:detail;
    const offsets=manualHits.filter(([t])=>t>=result.from && t<result.to).map(([t])=>{
      const nearest=chosen.reduce((best,[v])=>Math.abs(v-t)<Math.abs(best-t)?v:best,Infinity);
      return Number.isFinite(nearest)?hitStamp(t)+" ("+Math.round((nearest-t)*1000)+" ms)":"";
    }).filter(Boolean);
    return `${hitStamp(result.from)} – ${hitStamp(result.to)} · 稀疏 ${sparse.length} 点 / 稠密 ${detail.length} 点 · 小节首拍 ${result.downbeats.length} 个`+
      (offsets.length?" · 自动点相对手打点 "+offsets.join("、"):"");
  }
  function renderWorkshop(){
    trackCount();lyricLane();
    $("dance-drums").setAttribute("aria-valuemin",settings.from);
    $("dance-drums").setAttribute("aria-valuemax",settings.to);
    $("ws-in").value=settings.from.toFixed(3);$("ws-out").value=settings.to.toFixed(3);
    $("ws-density").value=settings.density;$("ws-stride").value=settings.stride;
    const selectedLines=settings.lines.map((line,i)=>({line,i})).filter(({line})=>line.start<settings.to && line.end>settings.from);
    const result=settings.beatAnalyses?.find(r=>r.from===settings.from && r.to===settings.to);
    $("ws-info").textContent=result?beatSummary(result):"";
    $("lyric-status").textContent=`${hitStamp(settings.from)} – ${hitStamp(settings.to)} · ${selectedLines.length} 句`;
    $("ws-lines").innerHTML=selectedLines.map(({line:l,i})=>
      `<label class="lyric-row"><button type="button" data-lyric-at="${i}" title="定位歌词">${hitStamp(l.start)}</button>
      <input data-lyric="${i}" aria-label="修改 ${hitStamp(l.start)} 的歌词" value="${esc(l.text)}"></label>`).join("") || "选区内暂无歌词";
    const customTimes=new Set(settings.custom.map(([t])=>Math.round(t*1000)));
    const cueLabels=new Map((score.performanceCues ?? []).map(c=>[Math.round(c.t*1000),c.label]));
    $("dance-drums").innerHTML=visibleHits.map(([t,v])=>{
      const ms=Math.round(t*1000),label=cueLabels.get(ms);
      return `<i ${label?`data-cue="${esc(label)}" title="${esc(label)} · ${hitStamp(t)}"`:'aria-hidden="true"'} class="${customTimes.has(ms)?"custom":""}" style="left:${beatPercent(beatAt(t))}%;height:${5+v*.19}px"></i>`;
    }).join("");
  }
  function updateWorkshop(){
    refreshHits();resetOptions();rebuildPlans();persistSettings();clearPhysics();renderWorkshop();drawTrack();previewPhysics();
  }
  function replaceRange(start,end,items) {
    const b0=beatAt(start),b1=beatAt(end),tail={...clips[clipAt(b1)],id:crypto.randomUUID(),start:b1};
    const before=clips.filter(c=>c.start<b0-.00001),after=clips.filter(c=>c.start>=b1-.00001);
    if(b1<total()-.00001 && (!after.length || after[0].start>b1+.00001))after.unshift(tail);
    return [...before,...items,...after];
  }
  function rangeClips(start,end,items) {
    clips=replaceRange(start,end,items);selected=clipAt(beatAt(start));position=start;save();editor();reveal(beatAt(start));
  }
  function selectedDanceParts(){
    const group=$("ws-library").value;
    if(group==="")return null;
    if(group.startsWith("move:"))return [{skill:group.slice(5),repeat:1,beats:4,amplitude:90}];
    return group.startsWith("preset:")?templateGroup(Number(group.slice(7))).parts:loadBook().groups[+group]?.parts;
  }
  function groupAt(t){return floorIndex(groups,t+1e-8,g=>g.start);}
  function movementCandidates(){
    const singles=Object.keys(moves).filter(eligibleForMatch);
    const sequences=[...groupTemplates.map((_,i)=>templateGroup(i)),...loadBook().groups];
    const authored=sequences.filter(g=>g.parts.length && g.parts.every(p=>eligibleForMatch(p.skill)))
      .map(g=>g.parts.map(p=>({...p,bpm:g.bpm})));
    const mainAxis=skill=>Object.keys(moves[skill].mix)[0];
    const repeats=singles.flatMap(skill=>[1,2,3,4,6,8,12,16].map(repeat=>[{skill,repeat,beats:4}]));
    const variations=singles.flatMap(skill=>{
      const energy=styleOf(skill);
      const partner=singles.filter(id=>mainAxis(id)!==mainAxis(skill))
        .sort((a,b)=>Math.abs(styleOf(a)-energy)-Math.abs(styleOf(b)-energy))[0];
      if(!partner)return [];
      return [2,4,6,8].map(length=>Array.from({length},(_,i)=>({
        skill:i%3===1?partner:skill,repeat:1,beats:4
      })));
    });
    return [...authored,...variations,...repeats];
  }
  function eligibleForMatch(id){
    const move=moves[id];
    return move && !move.archived && id!=="rest" && id!=="pivot" && !move.command && !move.jumpPhase && !move.preserveTravel && !move.simulationOnly &&
      (!move.mix.forward || (settings.matchTravel==="steps" &&
        [move.mix.pitch,move.mix.roll,move.mix.height,move.mix.gimbal].some(Boolean)));
  }
  const seamCache=new Map();
  function transition(left,right){
    const key=left+"/"+right;
    if(!seamCache.has(key)){
      const a=sampleCycle(left,.94,100),b=sampleCycle(right,.06,100);
      const gap=Object.keys(axes).reduce((sum,id)=>sum+Math.abs((a[id]||0)-(b[id]||0)),0);
      seamCache.set(key,.09*gap);
    }
    return seamCache.get(key);
  }
  function createOptions(){
    return planDance(groups,{hits:visibleHits,manual:manualHits,lines:settings.lines,candidates:movementCandidates(),
      amplitudeOffset:settings.matchAmplitude,grid:musicGrid,
      peaksFor:id=>movementPeaks(id,true,Boolean(moves[id].mix.forward),true),beatAt,timeAt,styleFor:groupStyle,styleOf,transition,
      preferred:g=>settings.lines.filter(l=>l.start<g.end && l.end>g.start).flatMap(l=>cueMoves(l.text)),
      chorusAt:t=>score.choruses?.some(([a,b])=>t>=a && t<b) || /副歌|chorus/i.test(score.sections[sectionAt(beatAt(t))]?.name ?? "")});
  }
  function optionSteps(row,group){
    return row===aiRow?(aiOption?.group===group?aiOption.steps:undefined):alternatives[row]?.[group];
  }
  function renderOptions(){
    const rail=$("dance-options");
    if(!rail)return;
    const i=groupAt(position);
    rail.dataset.group=String(i);
    $("match-ai").disabled=busy || !!play || !!aiPending || !matchGroupHasBeats();
    rail.innerHTML=[...stageStyles.keys(),aiRow].map(r=>{
      const steps=optionSteps(r,i),runs=[];
      if(!steps?.length)return "";
      for(const [j,step] of steps.entries()){
        const beats=beatAt(steps[j+1]?.start ?? groups[i].end)-beatAt(step.start);
        const name=stageMoveName(step.skill),last=runs.at(-1);
        if(last?.name===name){last.count++;last.beats+=beats;}
        else runs.push({name,count:1,beats});
      }
      const sequence=runs.map(run=>`<li>${esc(run.name)}${run.count>1?" ×"+run.count:""} <small>${+run.beats.toFixed(1)} 拍</small></li>`).join("");
      const liveSteps=steps.filter(step=>step.skill!=="rest");
      const average=liveSteps.length?Math.round(liveSteps.reduce((sum,step)=>sum+step.amplitude,0)/liveSteps.length):0;
      const descriptor=average?`${steps.length} 步 · 基准幅度 ${average}%`:"留拍";
      const heading=r===aiRow?"AI 匹配":`<i>${"ABC"[r]}</i>${stageStyles[r].name}`;
      return `<article class="style-option"><header><strong>${heading}</strong><small>${descriptor}</small></header><ol>${sequence}</ol>
      ${r===aiRow && aiOption.reason?`<p>${esc(aiOption.reason)}</p>`:""}
      <footer><button data-audition="${r}">▶ 试跳</button><button data-option="${r}/${i}" title="点击采用本组，或拖到目标区间">采用本组</button>
      ${r!==aiRow?`<button data-whole="${r}">用于整个选区</button>`:""}</footer></article>`;
    }).join("");
  }
  function applyOption(row,source,dest){
    const steps=optionSteps(row,source),group=groups[dest],original=groups[source];
    if(play || busy || !steps || !group)return;
    if(source===dest){arrange([group],null,[steps]);return;}
    const transferable=steps.filter(step=>!Number.isFinite(step.jumpCue) && !step.jumpPreparation);
    const parts=transferable.map((step,i)=>({...step,repeat:1,beats:beatAt(transferable[i+1]?.start ?? original.end)-beatAt(step.start)}));
    const fitted=fitSteps(parts,group,visibleHits,manualHits,beatAt,timeAt,musicGrid)
      .map((step,i)=>({...step,beats:transferable[i].beats}));
    const aligned=applyMusicAmplitude(fitted,group);
    const route=transferable.length!==steps.length
      ?jumpOnAccent(aligned,group,visibleHits):aligned;
    arrange([group],null,[route]);
  }
  function applyMusicAmplitude(steps,group){
    const hits=visibleHits.filter(([t])=>t>=group.start && t<group.end);
    const {intensity}=groupStyle(group,hits);
    return steps.map((step,i)=>{
      const end=steps[i+1]?.start ?? group.end;
      const local=hits.filter(([t])=>t>=step.start && t<end);
      return {...step,dynamics:step.skill!=="rest",amplitude:step.skill==="rest"?0:musicAmplitude(intensity,local,step.offset ?? 0)};
    });
  }

  function arrangedClip(p,start){
    return {id:crypto.randomUUID(),start,move:p.skill,amp:p.amplitude,cycle:p.beats,jumpCue:p.jumpCue,fit:true,groupCycle:true,alignBeats:true,muteAccents:true,dynamics:!!p.dynamics,compactTravel:!!(p.dynamics && moves[p.skill].mix.forward)};
  }
  function arrange(intervals,parts,route){
    if(!intervals.length || (parts && !parts.length))return;
    const result=[];
    for(const [i,g] of intervals.entries()){
      const steps=parts?fitSteps(parts,g,visibleHits,manualHits,beatAt,timeAt,musicGrid):route[i];
      for(const [j,p] of steps.entries()){
        const start=beatAt(p.start),end=beatAt(steps[j+1]?.start ?? g.end);
        if(moves[p.skill].command && !Number.isFinite(p.jumpCue) && end-start<p.beats-.1){
          notice(`第 ${groupAt(g.start)+1} 组留给「${moves[p.skill].name}」的时间不足，请合并区间或更换动作组`,true);return;
        }
        result.push(arrangedClip(p,start));
      }
    }
    remember();rangeClips(intervals[0].start,intervals.at(-1).end,result);
    updateMatchSummary();
    notice(`已编排 ${intervals.length} 个区间，可撤销`);
  }
  function placeDance(){const parts=selectedDanceParts();if(parts)arrange([groups[groupAt(position)]],parts);}
  function updateMatchSummary(){
    const output=$("match-summary");
    if(!output || stage!==3)return;
    if(!visibleHits.length){output.textContent="当前选区没有踩点。请先分析选区或手动打点。";return;}
    const landed=new Set(plans.flatMap(points=>points.filter(p=>p.matched && inRange(p.t)).map(p=>p.t)));
    const hand=manualHits.filter(([t])=>inRange(t));
    output.textContent=`当前编排 · ${groups.length} 个区间 · 动作峰值对齐 ${landed.size} / ${visibleHits.length} 个踩点`+
      (hand.length?` · 手打点 ${hand.filter(([t])=>landed.has(t)).length} / ${hand.length}`:"");
  }
  let styleMatchPending=false,waveFailed=false;
  function resetOptions(){
    styleMatchPending=false;alternatives=[];aiOption=null;if(aiPending)aiPending.stale=true;
    if($("match-result"))$("match-result").textContent="";
    renderOptions();
  }
  function generateCandidates(){
    const status=$("match-result");
    if(!visibleHits.length){updateMatchSummary();return;}
    if(!score.waveform && !waveFailed){
      styleMatchPending=true;status.textContent="正在读取乐段强弱…";return;
    }
    styleMatchPending=false;
    alternatives=createOptions();renderOptions();
    status.textContent="三版已生成。选择橙色区间，试跳后再采用。";
  }
  function matchGroupHasBeats(){
    const group=groups[groupAt(position)];
    return !!group && visibleHits.some(([t])=>t>=group.start && t<group.end);
  }
  async function matchWithAI(){
    if(aiPending || busy || play)return;
    const groupIndex=groupAt(position),group=groups[groupIndex],status=$("match-result");
    const hits=visibleHits.filter(([t])=>t>=group.start && t<group.end);
    if(!hits.length)return;
    if(!alternatives.length){generateCandidates();if(!alternatives.length)return;}
    const proposals=alternatives.map(row=>row[groupIndex]);
    const choices=Object.fromEntries(proposals.map((steps,i)=>{
      const seq=[...new Set(steps.map(step=>stageMoveName(step.skill)))].slice(0,4).join("、");
      return ["plan_"+i,(stageStyles[i].name+" · "+seq).slice(0,60)];
    }));
    const request={stale:false};aiPending=request;
    const active=()=>!request.stale && status===$("match-result") &&
      groups[groupIndex]?.start===group.start && groups[groupIndex].end===group.end;
    $("match-ai").textContent="AI 匹配中…";sync();
    try{
      const {label}=groupStyle(group,hits),preferredAmplitude=$("match-amplitude").selectedOptions[0].textContent;
      const relativeHits=hits.map(([time,strength])=>[+(time-group.start).toFixed(2),strength]).slice(0,120);
      const reply=await ask("choreograph",{
        choices,range:[group.start,group.end],
        lyrics:settings.lines.filter(line=>line.start<group.end && line.end>group.start)
          .map(line=>line.text).join(" ").slice(0,1600),
        current:{beats:+(beatAt(group.end)-beatAt(group.start)).toFixed(1),intensity:label,hits:relativeHits},
        instruction:`动作库里的每个 plan 都是已经对好拍的整组候选。请只选择一个最适合歌词和乐段的 plan，返回一个包含该 move 的步骤，并说明选择原因。乐段${label}，幅度偏好${preferredAmplitude}。${settings.matchTravel==="center"?"以原地动作编排。":"可用小步往返。"}鼓点是相对区间起点的秒数和强度。`
      },true);
      if(!active())return;
      const picked=reply.steps.find(step=>Object.hasOwn(choices,step.move));
      if(!picked)throw Error("AI 未返回可用候选");
      const steps=proposals[Number(picked.move.slice(5))];
      aiOption={group:groupIndex,steps,reason:String(reply.reason ?? "").slice(0,160)};
      renderOptions();status.textContent="AI 候选已生成，可以试跳或采用。";
    }catch(error){
      if(active())status.textContent="AI 匹配失败 · "+error.message;
    }finally{
      aiPending=null;
      if($("match-ai")){$("match-ai").textContent="AI 匹配本组";sync();}
    }
  }
  async function work(task){
    if(busy || play)return;
    trimView?.stop();const run=++epoch;busy=true;lock(true);sync();
    const active=()=>run===epoch && !!$("dance-editor");
    try{await task(active);}
    catch(error){if(active()){stateText=error.message;notice(error.message,true);$("ws-info").textContent=error.message;}}
    finally{if(active()){busy=false;lock(false);sync();}}
  }
  async function blobAudio(){return songFile ?? (await (await fetch(songUrl)).blob());}
  function loadAudioBuffer(){
    if(simMusic)return Promise.resolve(simMusic);
    if(!audioLoad){
      const job=blobAudio().then(decode).then(buffer=>{
        if(audioLoad===job)simMusic=buffer;
        return buffer;
      }).finally(()=>{if(audioLoad===job)audioLoad=null;});
      audioLoad=job;
    }
    return audioLoad;
  }
  async function decode(blob){
    const ctx=new AudioContext();
    try{return await ctx.decodeAudioData(await blob.arrayBuffer());}finally{await ctx.close();}
  }
  async function ask(path,body,json){
    const headers={"X-Beni-Panel":"1"};if(json)headers["Content-Type"]="application/json";
    const response=await fetch("/api/"+path,{method:"POST",headers,body:json?JSON.stringify(body):body});
    if(!response.ok && !response.headers.get("content-type")?.includes("json"))throw Error("本机服务未响应 · "+response.status);
    const result=await response.json();if(!response.ok || result.error)throw Error(result.error || "请求失败");return result;
  }
  function moveMarker(old,t){
    if(Math.round(old*1000)===Math.round(t*1000))return;
    const strength=score.drumHits.find(([v])=>v===old)?.[1];
    if(strength===undefined)return;
    remember(true);
    const dest=Math.round(t*1000),origin=Math.round(old*1000);
    settings.custom=settings.custom.filter(([v])=>![origin,dest].includes(Math.round(v*1000)));
    settings.custom.push([t,strength]);
    settings.muted=[...new Set([...(settings.muted ?? []).filter(k=>k!==dest),origin])];
    updateWorkshop();seek(t);
  }
  function markNow(){
    if(busy || (play && (!play.simulate || !play.source)))return;
    const t=play?clamp(play.sourceOffset+play.context.currentTime-play.started,settings.from,play.until):position;
    addMarker(t);
  }
  function addMarker(t){
    if(!Number.isFinite(t) || t<settings.from || t>settings.to){notice("请输入裁剪范围内的秒数",true);return;}
    const at=Math.round(t*1000);
    if(score.drumHits.some(([v])=>Math.round(v*1000)===at))return;
    remember(true);
    settings.muted=(settings.muted || []).filter(k=>k!==at);
    settings.custom.push([t,100]);
    if(play?.simulate){
      resetOptions();markedDuringPreview=true;refreshHits();persistSettings();renderWorkshop();
    }else{updateWorkshop();if(!trimView?.active)seek(t);else editor();}
  }
  function showStage(next){
    if(!choreo || busy || play)return;
    const root=$("dance-editor");
    if(!$("dance-clips")){requestedStage=next;return;}
    requestedStage=null;setStage(next);
    if(next<3)root.scrollIntoView({block:"start"});
  }
  function openLibrary(){
    if(!choreo || busy || play)return;
    if(!library){openLibraryOnMount=true;return;}
    openLibraryOnMount=false;
    if(stage!==3)setStage(3);
    library.open();
  }
  function bindWorkshop(){
    if(choreo){
      const dialog=$("choreo-library");
      library=bindChoreoLibrary(dialog,{
        esc,target:()=>`${stageMoveName(clips[selected].move)} · 第 ${groupAt(position)+1} 组 · ${hitStamp(position)}`,
        run(entry,action){
          if(play || busy)return;
          dialog.close();
          if(action==="apply"){
            if(entry.skill)localEdit(clip=>changeStepMove(clip,entry.skill));
            else arrange([groups[groupAt(position)]],entry.parts);
            return;
          }
          const scope=entry.skill?"clip":"group",[startTime,end]=rehearsalRange(scope);
          const span={start:startTime,end};
          const steps=fitSteps(entry.parts,span,visibleHits,manualHits,beatAt,timeAt,musicGrid);
          start(true,scope,{name:entry.name,steps});
        }
      });
      $("stage-library-open").onclick=openLibrary;
    }
    const options=$("dance-options"),drop=$("group-intervals").parentElement;
    let picking=null,suppressClick=false;
    function targetGroup(e){
      const box=drop.getBoundingClientRect(),scroller=$("dance-scroll").getBoundingClientRect();
      if(e.clientY<box.top || e.clientY>box.bottom || e.clientX<Math.max(box.left,scroller.left) || e.clientX>Math.min(box.right,scroller.right))return -1;
      return groupAt(timeAt(beatAtX(e.clientX-box.left)));
    }
    options.onclick=e=>{
      if(play || busy || suppressClick)return;
      if(e.target.dataset.audition!==undefined){
        const row=Number(e.target.dataset.audition),steps=optionSteps(row,groupAt(position));
        if(steps)start(true,"group",{name:stageStyles[row]?.name ?? "AI 匹配",steps});
        return;
      }
      if(e.target.dataset.whole!==undefined)arrange(groups,null,alternatives[Number(e.target.dataset.whole)]);
      const chip=e.target.closest("[data-option]");
      if(chip){const [r,i]=chip.dataset.option.split("/").map(Number);applyOption(r,i,i);}
    };
    options.onpointerdown=e=>{
      const chip=e.target.closest("[data-option]");
      if(!chip || play || busy || e.button!==0 || !e.isPrimary)return;
      picking={id:e.pointerId,source:chip.dataset.option,x:e.clientX,y:e.clientY,moved:false};
      suppressClick=false;chip.setPointerCapture(e.pointerId);
    };
    options.onpointermove=e=>{
      if(picking?.id!==e.pointerId)return;
      if(!picking.moved && Math.hypot(e.clientX-picking.x,e.clientY-picking.y)<4)return;
      picking.moved=true;
      const i=targetGroup(e);drop.querySelector(".candidate-target")?.classList.remove("candidate-target");
      if(i>=0)$("group-intervals").children[i]?.classList.add("candidate-target");
    };
    function finishOption(e){
      if(picking?.id!==e.pointerId)return;
      const gesture=picking;picking=null;
      if(options.hasPointerCapture(e.pointerId))options.releasePointerCapture(e.pointerId);
      drop.querySelector(".candidate-target")?.classList.remove("candidate-target");
      if(!gesture.moved)return;
      suppressClick=true;setTimeout(()=>{suppressClick=false;},0);
      const dest=targetGroup(e),[r,i]=gesture.source.split("/").map(Number);
      if(e.type==="pointerup" && dest>=0)applyOption(r,i,dest);
    }
    options.onpointerup=options.onpointercancel=options.onlostpointercapture=finishOption;
    renderWorkshop();
    $("group-intervals").onclick=e=>{
      const item=e.target.closest("[data-group]");
      if(item && !busy && !play){
        seek(groups[Number(item.dataset.group)].start);
      }
    };
    $("group-cut").onclick=()=>{
      remember("groups");(settings.groupCuts ??=[]).push(position);
      updateWorkshop();editor();
    };
    $("group-join").onclick=()=>{
      const i=groupAt(position);if(!i)return;
      const t=groups[i].start;remember("groups");
      settings.groupCuts=(settings.groupCuts ?? []).filter(v=>Math.abs(v-t)>=.055);
      (settings.joinedCuts ??=[]).push(Math.round(t*1000));
      updateWorkshop();editor();
    };
    $("ws-lines").onchange=e=>{
      if(e.target.dataset.lyric===undefined)return;
      settings.lines[+e.target.dataset.lyric].text=e.target.value.trim();updateWorkshop();trimView?.refreshPoints();editor();
    };
    $("cut-lyrics").onclick=e=>{
      const btn=e.target.closest("[data-line]");
      if(btn && !play)seek(settings.lines[+btn.dataset.line].start);
    };
    $("ws-lines").onclick=e=>{
      const target=e.target.closest("[data-lyric-at]");if(target)seek(settings.lines[+target.dataset.lyricAt].start);
    };
    bindCast(settings.cast,()=>{persistSettings();if(songId===naiwaSong)editor();physics?.dress(settings.cast).catch(()=>notice("配色贴图加载失败，请重新选择。",true));});
    if(songId===naiwaSong)$("cast-formation").querySelector('[value="facePair"]').textContent="正面开场 · 分跳相对";
    const book=loadBook();
    if(book.groups.length){
      const custom=document.createElement("optgroup");custom.label="我的舞段";
      book.groups.forEach((g,i)=>custom.append(new Option(g.name,i)));
      $("ws-library").append(custom);
    }
    const singles=document.createElement("optgroup");singles.label="动作组";
    for(const [id,move] of composites())singles.append(new Option(move.name,"move:"+id));
    $("ws-library").append(singles);
    const presets=document.createElement("optgroup");presets.label="内置舞段";
    groupTemplates.forEach((g,i)=>presets.append(new Option(g.name,"preset:"+i)));
    $("ws-library").append(presets);
    $("ws-library").onchange=()=>{$("ws-place").disabled=!selectedDanceParts()?.length;};
    $("ws-place").onclick=placeDance;
    $("ws-file").onchange=e=>{const file=e.target.files[0];if(!file)return;
      work(async active=>{
        if(file.size>96*1024*1024)throw Error("请选择 96 MB 以内的音轨");
        stateText="正在读取音轨…";sync();
        const buffer=await decode(file);if(buffer.duration<.2)throw Error("音轨过短");
        const hash=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
        const id=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
        const existing=await songRecord(id);
        if(!active())return;
        if(existing){if(await openSong(id,existing,active))mount();return;}
        const record={file,score:analyze(buffer,file.name.replace(/\.[^.]+$/,""))};
        record.score.waveform=analyzeWaveform(buffer);
        await songRecord(id,record);if(!active())return;
        if(await openSong(id,record,active))mount();
      });
    };
    const picker=$("studio-song");
    const imports=document.createElement("optgroup");imports.label="本机导入";
    const isBuiltin=id=>builtins.some(song=>song.id===id);
    if(!isBuiltin(songId))imports.append(new Option(score.title,songId));
    picker.append(imports);picker.value=songId;
    listSongs().then(songs=>{
      if(picker!==$("studio-song"))return;
      for(const song of songs){
        if(song.id!==songId && !isBuiltin(song.id))imports.append(new Option(song.title,song.id));
      }
      if(!imports.children.length)imports.remove();
    }).catch(()=>{if(!imports.children.length)imports.remove();});
    picker.onchange=()=>{
      const id=picker.value;picker.value=songId;
      work(async active=>{
        const record=isBuiltin(id)?null:await songRecord(id);
        if(!record && !isBuiltin(id))throw Error("这首曲目的音频已从本机清除");
        if(active() && await openSong(id,record,active))mount();
      });
    };
    $("ws-detect").onclick=()=>work(async active=>{
      const {from,to}=settings,button=$("ws-detect"),status=$("ws-info");
      const started=performance.now();
      const tick=()=>{status.textContent=`正在分析 ${hitStamp(from)} – ${hitStamp(to)} · 已用 ${Math.floor((performance.now()-started)/1000)} 秒`;};
      tick();button.textContent="分析中…";
      const timer=setInterval(()=>{if(active())tick();else clearInterval(timer);},1000);
      try{
        const audio=await loadAudioBuffer();if(!active())return;
        const analysisFrom=Math.max(0,from-8),analysisTo=Math.min(audio.duration,to+8);
        const length=analysisTo-analysisFrom;
        if(length<=0)throw Error("选区内没有音频");
        const ctx=new OfflineAudioContext(1,Math.ceil(length*22050),22050);
        const source=ctx.createBufferSource();source.buffer=audio;source.connect(ctx.destination);
        source.start(0,analysisFrom,length);
        const rendered=await ctx.startRendering();if(!active())return;
        const response=await fetch("/api/beat-analysis",{method:"POST",headers:{"Content-Type":"audio/wav","X-Beni-Panel":"1"},body:croppedWav(rendered,0,length)});
        if(!active())return;
        const data=await response.json();
        if(!response.ok || data.error)throw Error(data.error || "选区分析失败");
        const inside=t=>t>=from && t<to;
        const times=seq=>seq.map(t=>t+analysisFrom);
        const hits=seq=>seq.map(([t,v])=>[t+analysisFrom,v]).filter(([t])=>inside(t));
        const meter=times(data.beats),bars=times(data.downbeats);
        const result={from,to,meter,bars,beats:meter.filter(inside),downbeats:bars.filter(inside),sparse:hits(data.sparse),detail:hits(data.detail)};
        const runs=[];
        for(const old of settings.beatAnalyses ?? []){
          if(old.to<=from || old.from>=to){runs.push(old);continue;}
          for(const [a,b] of [[old.from,from],[to,old.to]]){
            if(b<=a)continue;
            const inside=t=>t>=a && t<b;
            runs.push({from:a,to:b,beats:old.beats.filter(inside),downbeats:old.downbeats.filter(inside),
              sparse:old.sparse.filter(([t])=>inside(t)),detail:old.detail.filter(([t])=>inside(t))});
          }
        }
        settings.beatAnalyses=[...runs,result].sort((a,b)=>a.from-b.from);
        updateWorkshop();
        status.textContent=beatSummary(result);
        document.title=score.title+" · "+status.textContent+" · BENI";
      }finally{clearInterval(timer);if(active())button.textContent="分析选区";}
    });
    $("ws-density").onchange=e=>{settings.density=e.target.value;updateWorkshop();};
    $("ws-stride").onchange=e=>{remember("groups");settings.stride=+e.target.value;updateWorkshop();editor();};
    $("ws-trim").onclick=()=>trim($("ws-in").valueAsNumber,$("ws-out").valueAsNumber);
    $("ws-full").onclick=()=>trim(0,duration());
    $("ws-add").onclick=()=>addMarker($("ws-time").valueAsNumber);
    $("ws-shift").onclick=()=>{
      const t=$("ws-time").valueAsNumber;
      if(!Number.isFinite(t) || t<settings.from || t>settings.to){notice("请输入裁剪范围内的秒数",true);return;}
      const points=score.drumHits.filter(([v])=>v>=settings.from && v<=settings.to);
      if(!points.length){notice("当前范围没有可移动的踩点",true);return;}
      const [old]=points.reduce((a,b)=>Math.abs(a[0]-position)<=Math.abs(b[0]-position)?a:b);
      moveMarker(old,t);
    };
    $("ws-remove").onclick=()=>{
      const t=$("ws-time").valueAsNumber,points=score.drumHits.filter(([time])=>time>=settings.from && time<=settings.to);
      if(!Number.isFinite(t) || !points.length)return;
      const [target]=points.reduce((a,b)=>Math.abs(a[0]-t)<=Math.abs(b[0]-t)?a:b);
      remember(true);settings.custom=settings.custom.filter(([v])=>v!==target);
      settings.muted=[...new Set([...(settings.muted || []),Math.round(target*1000)])];
      updateWorkshop();editor();
    };
    $("ws-export").onclick=()=>work(async active=>{
      const audio=await loadAudioBuffer();if(!active())return;
      const url=URL.createObjectURL(croppedWav(audio,settings.from,settings.to));
      const link=document.createElement("a");link.href=url;link.download=score.title+"-"+settings.from.toFixed(2)+"-"+settings.to.toFixed(2)+".wav";
      link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    $("match-amplitude").value=String(settings.matchAmplitude);
    $("match-travel").value=settings.matchTravel;
    $("match-amplitude").onchange=e=>{settings.matchAmplitude=+e.target.value;persistSettings();resetOptions();};
    $("match-travel").onchange=e=>{settings.matchTravel=e.target.value;persistSettings();resetOptions();};
    $("ws-generate").onclick=generateCandidates;
    $("match-ai").onclick=matchWithAI;
    $("ws-lyrics").onclick=()=>work(async active=>{
      const {from,to}=settings,range=hitStamp(from)+" – "+hitStamp(to);
      const status=$("lyric-status"),button=$("ws-lyrics"),elapsed=$("lyric-elapsed");
      const started=performance.now();
      button.textContent="识别中";button.setAttribute("aria-busy","true");
      status.textContent="正在准备选区音频 · "+range;
      elapsed.hidden=false;elapsed.textContent="已用 0 秒";
      const timer=setInterval(()=>{
        if(!active() || !elapsed.isConnected){clearInterval(timer);return;}
        elapsed.textContent="已用 "+Math.floor((performance.now()-started)/1000)+" 秒";
      },1000);
      try{
        const audio=await loadAudioBuffer();
        if(!active())return;
        const length=Math.min(to,audio.duration)-from;
        if(length<=0)throw Error("选区内没有可用音频");
        // Whisper reads mono 16 kHz PCM. Render only the selected source interval.
        const ctx=new OfflineAudioContext(1,Math.ceil(length*16000),16000);
        const source=ctx.createBufferSource();source.buffer=audio;source.connect(ctx.destination);
        source.start(0,from,length);
        const segment=await ctx.startRendering();if(!active())return;
        status.textContent="正在识别选区歌词 · "+range;
        const result=await ask("lyrics",croppedWav(segment,0,length),false);if(!active())return;
        const lines=result.lines.filter(l=>typeof l.text==="string" && l.text.trim() && Number.isFinite(l.start) && Number.isFinite(l.end))
          .map(l=>({text:l.text,start:from+clamp(l.start,0,length),end:from+clamp(l.end,0,length)}))
          .filter(l=>l.end>l.start);
        if(!lines.length){status.textContent=range+" · 未识别到清晰人声，原歌词已保留";return;}
        // Each lyric cue belongs to the interval containing its onset, as in phraseSections.
        settings.lines=[...settings.lines.filter(l=>l.start<from || l.start>=to),...lines].sort((a,b)=>a.start-b.start);
        updateWorkshop();trimView?.refreshPoints();editor();$("lyric-list").open=true;
        status.textContent=range+" · 已识别 "+lines.length+" 句";
      }catch(error){if(active())status.textContent="识别失败 · "+error.message;throw error;}
      finally{
        clearInterval(timer);elapsed.hidden=true;
        button.removeAttribute("aria-busy");button.textContent="识别选区歌词";
      }
    });
    $("dance-ai").onclick=()=>work(async active=>{
      const c=clips[selected],from=Math.max(settings.from,timeAt(c.start)),to=Math.min(settings.to,timeAt(endBeat(selected))),instruction=$("dance-note").value.trim();
      if(!instruction)throw Error("请先写下希望怎样修改这个区间");
      $("dance-note-status").textContent="Codex 正在处理 "+hitStamp(from)+" – "+hitStamp(to);
      const reply=await ask("choreograph",{range:[from,to],current:{move:c.move,amp:c.amp,cycle:c.cycle},
        instruction,lyrics:settings.lines.filter(l=>l.start<to && l.end>from).map(l=>l.text).join(" "),
        choices:Object.fromEntries(availableSkills(c.move).sort(([a,ma],[b,mb])=>{
          const priority=(id,m)=>id===c.move?3:instruction.includes(m.name)?2:id.startsWith("combo_")?0:1;
          return priority(b,mb)-priority(a,ma);
        }).slice(0,60).map(([k,v])=>[k,v.name]))},true);
      if(!active())return;
      const n=reply.steps.length;remember();
      rangeClips(from,to,reply.steps.map((p,j)=>({...p,id:crypto.randomUUID(),start:beatAt(from+(to-from)*j/n),note:instruction})));
      $("dance-note-status").textContent=hitStamp(from)+" – "+hitStamp(to)+" · "+reply.reason;
    });
  }

  async function bind() {
    const root=$("dance-editor");
    try {
      if(!score) {
        const linked=new URLSearchParams(location.search).get("song");
        const id=linked==="naiwa"?naiwaSong:linked===phraseSong?phraseSong:localStorage.getItem("beni.dance.activeSong") || "default";
        const record=builtins.some(s=>s.id===id)?null:await songRecord(id);
        if(root!==$("dance-editor"))return;
        if(record || id===naiwaSong || id===phraseSong) await openSong(id,record,()=>root===$("dance-editor"));
        else await openSong("default",null,()=>root===$("dance-editor"));
      }
      if(root!==$("dance-editor"))return;
      mount();
      const url=new URL(location.href);
      if(songId===phraseSong && url.searchParams.has("at")){
        const t=Number(url.searchParams.get("at"));
        if(Number.isFinite(t) && t>=settings.from && t<settings.to){
          setStage(3);seek(t);$("dance-scope").value="cursor";
        }
      }
      if(url.searchParams.has("analyzeSelection")){
        url.searchParams.delete("analyzeSelection");window.history.replaceState(window.history.state,"",url);
        setStage(2);$("ws-detect").click();
      }
      if(requestedStage!==null)showStage(requestedStage);
    } catch(e) {if(root===$("dance-editor")) root.textContent="载入编舞失败 · "+e.message;}
  }
  window.addEventListener("blur",()=>stop());
  window.addEventListener("pagehide",()=>stop());
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"){stop();return;}
    if(!$("dance-sim") || busy || drag || e.defaultPrevented || e.isComposing || e.repeat || e.altKey ||
      document.querySelector("dialog[open]") || e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    const key=e.key.toLowerCase(),cmd=e.metaKey || e.ctrlKey;
    if(key===" " && !cmd && !e.target.closest?.("button,summary") && (e.target===document.body || e.target.closest?.("#dance-editor"))){
      e.preventDefault();if(stage<3)trimView?.toggle();else if(play)stop();else start(true);return;
    }
    if((stage===2 || stage===3) && !cmd && key==="m" && (!play || (play.simulate && play.source))){
      e.preventDefault();markNow();return;
    }
    if(play || !cmd)return;
    const id=key==="b" && stage===3?"dance-split":key==="z"?(e.shiftKey?"dance-redo":"dance-undo"):null;
    if(id){e.preventDefault();$(id).click();}
  });
  window.addEventListener("resize",()=>{if($("dance-track"))drawTrack();scheduleWave();});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
  return {page,bind,sync,stop,openLibrary,showStage,isPlaying:()=>!!play,applyComposite(move,amplitude){applyMove={move,amplitude};},suggest(move){offerMove=move;},leave(){epoch++;busy=false;stop();library=null;trimView?.dispose();trimView=null;clearPhysics();simMusic=null;audioLoad=null;}};
}
