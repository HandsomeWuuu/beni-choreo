import {createGroupTest} from "./group-test.js?v=axis-library1";
import {createFoundationStage} from "./foundation-stage.js?v=sidestep2";
import {basicSkills} from "./dance-moves.js?v=axis-library1";
import {createDanceEditor} from "./dance-editor.js?v=axis-library1";
import {createMotionStudio,axes} from "./motion-studio.js?v=axis-library1";
import {createDriveInput} from "./drive-input.js?v=choreo1";

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const DEVICE = "device/status/";
const R = DEVICE + "robot/status", S = DEVICE + "scheduler/status", P = DEVICE + "pmu/osd_status";
let state = {mode:"offline", latest:{}, driveIssue:"等待设备连接"};
let panel, linkPending=false, toastTimer;
const seen = key=>state.latest[key] && !state.latest[key].error;
const data = key=>state.latest[key]?.data ?? {};
function notice(message, error=false) {
  $("toast").textContent = message;
  $("toast").className = error ? "error" : "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").textContent = "", error ? 5600 : 2600);
}

async function api(operation, body={}) {
  const motion=operation==="hold" || operation==="button";
  const response=await fetch("/api/"+operation,{
    method:"POST",headers:{"Content-Type":"application/json","X-Beni-Panel":"1"},
    body:JSON.stringify(motion?{...body,controlSession:state.controlSession}:body),
    ...(operation==="hold"?{signal:AbortSignal.timeout(500),keepalive:!body.active}:{})
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error || "请求失败");
  return result;
}

function doAction(action) {
  return Promise.resolve().then(action).catch((error) => notice(error.message, true));
}

function card(title, content, extra="") {
  return `<section class="card"><div class="card-head"><h2>${title}</h2>${extra}</div><div class="card-body">${content}</div></section>`;
}
function driveData() {
  return {forward:1000,turn:1000,gimbal:1000,pitch:31,roll:31,height:15,speed:0,navigation:0,no_liveview:1};
}
const driveInput=createDriveInput({
  driveBlock:()=>state.mode==="live" && $("connection-dialog").open && !dance.isPlaying()
    ?state.driveIssue:"排练控制暂不可用",
  driveData:([turn,forward])=>({...driveData(),forward:1000+Math.round(forward*135),turn:1000+Math.round(turn*135)}),
  sendHold:body=>api("hold",body),onError:error=>notice(error.message,true),
  allowDialog:dialog=>dialog===$("connection-dialog"),keyboard:false
});
const motionServices = {
  card, esc, notice, getState:()=>state, driveData, sendHold:body=>api("hold",body), button:action=>api("button",{action,centered:true}),
  choreo:true,beforePlay:()=>driveInput.stop(),
};
const studio=createMotionStudio(motionServices);
const groupTest=createGroupTest({studio,card,esc,getState:()=>state,useMove:(id,amplitude)=>dance.applyComposite(id,amplitude)});
const dance=createDanceEditor(motionServices);
const foundation=createFoundationStage({moves:basicSkills,axes,esc,card,suggest:dance.suggest});
const pages={
  actions:[groupTest,"动作练习"],
  dance:[dance,"编舞工作台"],basics:[foundation,"基础动作"],
  "group-test":[groupTest,"动作组试跳"],sequence:[studio,"顺序编排"]
};
function stopHold() {
  driveInput.stop();
  studio.stop();
  groupTest.stop();
  dance.stop();
}
function visitPage() {
  const route=location.hash.slice(1);
  const linkedSong=!route && new URLSearchParams(location.search).has("song");
  const next=Object.hasOwn(pages,route)?route:linkedSong?"dance":"actions";
  if(panel===next)return;
  if(panel){stopHold();pages[panel][0].leave();}
  panel=next;
  const [page,title]=pages[next];
  $("page-title").textContent=title;
  $("workspace").innerHTML=page.page(next==="actions");
  $("choreo-actions").setAttribute("aria-pressed",String(next==="actions"));
  if(next!=="dance"){
    for(const step of document.querySelectorAll("[data-choreo-step]"))step.setAttribute("aria-pressed","false");
  }
  page.bind();
  if(next==="sequence")$("motion-test-link").onclick=groupTest.fromEditor;
  window.scrollTo(0,0);
  $("workspace").focus({preventScroll:true});
  renderState();
}
$("choreo-actions").onclick=()=>goTo("actions");
function goTo(name) {
  if(panel===name)return;
  location.hash=name;
}
function openConnection() {
  stopHold();
  const dialog=$("connection-dialog");
  if (!dialog.open) dialog.showModal();
}

let choreoMotionPending=false;
function renderChoreoDevice(){
  const live=state.mode==="live",robot=data(R),scheduler=data(S),locked=choreoMotionPending || dance.isPlaying();
  const power=data(P).soc,issue=state.driveIssue;
  let status=live?[["释放","正在起身","正在收纳","活动"][robot.robot_state],Number.isFinite(power)?power+"%":""].filter(Boolean).join(" · "):"连接 BENI 后可控制";
  if(live && issue)status=[status,issue].filter(Boolean).join(" · ");
  $("choreo-device-status").textContent=status || "等待设备回馈";
  const stick=$("choreo-drive-input").querySelector("[data-drive-stick]");
  stick.disabled=$("choreo-neutral").disabled=!live || locked || !!issue;
  for(const button of document.querySelectorAll("[data-choreo-motion]")){
    const action=button.dataset.choreoMotion;
    button.disabled=!live || !seen(S) || locked ||
      (action==="jump" && (!!issue || (Number.isFinite(power) && power<25))) ||
      (action==="unlock" && [1,3].includes(robot.robot_state)) ||
      (action==="resume" && !scheduler.is_paused);
  }
}
for(const button of document.querySelectorAll("[data-choreo-step]")){
  button.onclick=()=>{dance.showStage(Number(button.dataset.choreoStep));goTo("dance");};
}
$("choreo-open-library").onclick=()=>{dance.openLibrary();goTo("dance");};
driveInput.bind($("choreo-drive-input"),$("choreo-neutral"),null);
$("connection-dialog").addEventListener("close",()=>driveInput.stop());
for(const el of document.querySelectorAll("[data-choreo-motion]")){
  el.addEventListener("click",()=>doAction(async()=>{
    if(el.disabled || choreoMotionPending)return;
    choreoMotionPending=true;driveInput.stop();renderChoreoDevice();
    try{
      await motionServices.button(el.dataset.choreoMotion);
      notice("指令已发送，等待设备回报");
    }finally{choreoMotionPending=false;renderChoreoDevice();}
  }));
}
window.addEventListener("hashchange",visitPage);
const click=(id,fn)=>$(id).addEventListener("click",()=>doAction(fn));
click("open-connection",openConnection);
click("pick-credentials",()=>$("credentials").click());
function connectionResult(message){
  $("connect-result").textContent=message;
  $("connect-result").hidden=!message;
}
function requestPairing(message){
  connectionResult(message);
  $("pairing-options").open=true;
  $("pick-credentials").focus();
}
async function linkAction(action){
  if(linkPending)return;
  linkPending=true;syncConnected();
  try{await action();}
  catch(error){connectionResult(error.message);}
  finally{linkPending=false;syncConnected();}
}
$("ip").addEventListener("input",()=>connectionResult(""));
async function connectOrProbe(probeOnly){
  const ip=$("ip").value.trim();
  const octets=ip.split(".");
  if(ip && (octets.length!==4 || octets.some(part=>!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part)>255))){
    connectionResult("请输入有效的 IPv4 地址，例如 10.207.10.100");$("ip").focus();return;
  }
  if(!probeOnly && state.canReconnect){
    await api("reconnect",{ip});connectionResult("");return;
  }
  if(!ip && !state.ip){
    if(probeOnly){connectionResult("先输入 BENI 的局域网 IP");$("ip").focus();}
    else requestPairing("可以直接选择配对文件，控制台会读取其中的机器人 IP。");
    return;
  }
  const target=ip || state.ip;
  connectionResult("正在检查 "+target+":1024…");
  const result=await api("probe",{ip:target});
  if($("ip").value.trim()!==ip)return;
  const summary=result.endpoint+" · "+result.result;
  if(!probeOnly && result.result==="TCP 端口可达"){
    requestPairing(summary+"。请选择这台 BENI 的配对 JSON 以完成身份校验。");
  }else connectionResult(summary);
}
$("connect-form").addEventListener("submit",event=>{
  event.preventDefault();
  if(!$("connect-device").disabled)linkAction(()=>connectOrProbe(false));
});
$("credentials").addEventListener("change",event=>{
  const el=event.target,file=el.files[0];
  if(!file)return;
  el.value="";
  linkAction(async()=>{
    let credentials;
    try{credentials=JSON.parse(await file.text());}
    catch{throw Error("无法读取凭据，请选择 Mondo App 导出的 JSON 文件。");}
    await api("connect",{credentials,ip:$("ip").value.trim()});
    connectionResult("");$("pairing-options").open=false;
  });
});
click("probe",()=>linkAction(()=>connectOrProbe(true)));
click("disconnect",async()=>{stopHold();await api("disconnect");notice("已断开");});
click("pause", async()=>{stopHold();await api("button",{action:"pause"});notice("已发送暂停指令");});

function syncConnected(){
  const inSession=state.mode==="connecting" || state.mode==="live";
  $("connect-device").disabled=linkPending || inSession;
  $("connect-device").textContent=state.mode==="live"?"已连接真机":state.mode==="connecting"?"正在连接…":"连接真机";
  $("probe").disabled=linkPending || inSession;
  $("pick-credentials").disabled=linkPending || inSession;
  $("disconnect").disabled=linkPending || state.mode==="offline";
  $("pause").disabled=state.mode!=="live" || !seen(S);
  if(state.mode!=="live" || state.driveIssue)driveInput.stop();
  renderChoreoDevice();
}

function renderState() {
  const labels={live:"真机已连接",offline:"离线",connecting:"连接中"};
  $("link-state").textContent=state.linkError?"连接失败":labels[state.mode];
  $("link-detail").textContent=[state.ip,state.stage].filter(Boolean).join(" · ") || "等待连接";
  if(state.ip)$("ip").placeholder=state.ip;
  document.querySelector(".status-dot").className="status-dot "+(state.linkError?"failed":state.mode);
  syncConnected();
  studio.sync();
  dance.sync();
  groupTest.sync();
}

async function update(){
  try{
    const response=await fetch("/api/state",{cache:"no-store",signal:AbortSignal.timeout(2000)});
    if(!response.ok)throw Error();
    state=await response.json();
  }catch{
    state={mode:"offline",latest:{},linkError:true,stage:"编舞服务暂不可用",driveIssue:"编舞服务暂不可用"};
  }
  renderState();
  setTimeout(update,300);
}
visitPage();
update();
