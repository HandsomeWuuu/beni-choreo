import {basicSkills} from "./dance-moves.js?v=axis-library1";

const storageKey="beni.dance.composites.v1";
export const skills={...basicSkills};
const layerSkills=Object.fromEntries(Object.entries(basicSkills).filter(([,m])=>!m.command && !m.simulationOnly && Object.keys(m.mix).length));
function sidePrep(side){
  const direction=side<0?"左":"右";
  return {name:direction+"探蓄力",hint:"先看向"+direction+"侧，再压肩屈膝；起跳前轮速回零。",layers:[
    {skill:"pan",gain:side*85,keys:[[0,0],[.22,1],[.52,1],[1,0]]},
    {skill:"steer",gain:side*90,keys:[[0,0],[.22,1],[.34,1],[.64,0],[1,0]]},
    {skill:"tilt",gain:side*90,keys:[[0,0],[.38,1],[.58,1],[.94,0],[1,0]]},
    {skill:"bounce",gain:-92,keys:[[0,0],[.52,1],[.7,1],[1,0]]}
  ]};
}
function sidePose(side){
  const direction=side<0?"左":"右";
  return {name:direction+"侧亮掌",hint:"云台指向"+direction+"侧，机身探出，定格后转回正面。",layers:[
    {skill:"pan",gain:side*100,keys:[[0,0],[.24,1],[.65,1],[1,0]]},
    {skill:"tilt",gain:side*95,keys:[[0,0],[.29,1],[.60,1],[1,0]]},
    {skill:"nod",gain:85,keys:[[0,0],[.16,-.35],[.35,1],[.60,.88],[1,0]]},
    {skill:"steer",gain:-side*90,keys:[[0,0],[.58,0],[.72,1],[.84,1],[1,0]]}
  ]};
}
const presets={
  swing:{name:"齐舞摆肩",layers:[{skill:"tilt",gain:100},{skill:"steer",gain:64},{skill:"pan",gain:-52}]},
  salute:{name:"点头致意",hint:"机身带动头部略抬、低头停顿，然后回正",layers:[{skill:"nod",gain:100,gesture:"salute"}]},
  doubleShoulder:{name:"双拍弹肩",hint:"左右各压一次肩，每次换肩配一次上下弹动",layers:[{skill:"tilt",gain:100},{skill:"bounce",gain:95,cycles:2}]},
  nodGroove:{name:"双点摇肩",hint:"机身左右摆一轮，同时点头两轮",layers:[{skill:"tilt",gain:100},{skill:"nod",gain:95,cycles:2}]},
  moonGaze:{name:"抬头望月",hint:"慢慢抬头向左看，再一起回中",layers:[{skill:"lookUp",gain:100},{skill:"lookLeft",gain:95}]},
  shoulderPeek:{name:"侧肩张望",hint:"肩膀向一侧压低，云台随之转向，再换边",layers:[{skill:"tilt",gain:100},{skill:"pan",gain:95}]},
  springTurn:{name:"弹膝扭步",hint:"底盘左右转一轮，双腿起伏两轮",layers:[{skill:"bounce",gain:100,cycles:2},{skill:"steer",gain:95}]},
  lowBow:{name:"侧压鞠躬",hint:"左右压腿时各低头一次，换边时抬头",layers:[{skill:"press",gain:100},{skill:"lookDown",gain:95,cycles:2}]},
  backGlance:{name:"退步回眸",hint:"后退时朝右看，减速时视线回中",layers:[{skill:"retreat",gain:100},{skill:"lookRight",gain:95}]},
  greeting:{name:"迎面招呼",archived:true,hint:"向前滑行一步，同时左右摇头打招呼",layers:[{skill:"advance",gain:100},{skill:"pan",gain:95}]},
  arcLook:{name:"弧步侧望",hint:"沿左弧线前进，同时向右看",layers:[{skill:"leftTurn",gain:100},{skill:"lookRight",gain:95}]},
  shuttle:{name:"往返扫视",hint:"前进时向左看，后退时向右看",layers:[{skill:"glide",gain:100},{skill:"pan",gain:-95}]},
  laughUp:{name:"捧腹大笑 · 仰头",pitchSpan:.76,hint:"抬起机身仰头大笑，保持高点后回正。",layers:[
    {skill:"nod",gain:100,keys:[[0,0],[.24,-1],[.53,-1],[.63,-.82],[.72,-1],[.83,-1],[1,0]]},
    {skill:"bounce",gain:85,keys:[[0,0],[.24,.4],[.5,.4],[.62,.12],[.73,.42],[1,0]]}
  ]},
  laughDown:{name:"捧腹大笑 · 低头",pitchSpan:.76,hint:"向前弯腰低头，沉身停住，再回到起跳姿态。",layers:[
    {skill:"nod",gain:100,keys:[[0,0],[.25,1],[.52,1],[.62,.82],[.72,.94],[.9,0],[1,0]]},
    {skill:"bounce",gain:90,keys:[[0,0],[.26,-.95],[.53,-.95],[.63,-.62],[.72,-.9],[.9,0],[1,0]]}
  ]},
  bellyLaugh:{name:"捧腹仰笑",pitchSpan:.76,hint:"沉身弯腰，短颠一下，再抬头仰笑、停住回正。",layers:[
    {skill:"nod",gain:100,keys:[[0,0],[.16,1],[.35,1],[.42,.90],[.62,-1],[.87,-1],[1,0]]},
    {skill:"bounce",gain:95,keys:[[0,0],[.18,-.92],[.33,-.92],[.42,-.6],[.67,.55],[.87,.55],[1,0]]}
  ]},
  headWiggle:{name:"摇头晃脑",hint:"云台先向左看，机身随后低头，快甩到右侧停一下再回正。",layers:[
    {skill:"pan",gain:100,keys:[[0,0],[.18,-1],[.32,-.88],[.49,1],[.68,.90],[.83,-.30],[1,0]]},
    {skill:"nod",gain:75,keys:[[0,0],[.17,0],[.35,.83],[.43,.73],[.65,-1],[.77,-.75],[1,0]]},
  ]},
  bobNod:{name:"蹲蹲点头",hint:"先降身，点头紧跟一下，再带起机身回弹。",layers:[
    {skill:"bounce",gain:100,keys:[[0,0],[.22,-1],[.34,-1],[.58,.78],[.77,.69],[1,0]]},
    {skill:"nod",gain:85,keys:[[0,0],[.19,0],[.36,1],[.48,.72],[.67,-.6],[1,0]]},
  ]},
  curiousPeek:{name:"歪头探看",hint:"云台轻快探向一侧，机身稍后压腿，停一拍再各自回中。",layers:[
    {skill:"pan",gain:100,keys:[[0,0],[.23,-1],[.55,-.9],[.72,-.92],[.9,.17],[1,0]]},
    {skill:"tilt",gain:90,keys:[[0,0],[.14,0],[.39,-1],[.65,-.94],[.88,.12],[1,0]]},
  ]},
  penguinWaddle:{name:"小企鹅晃晃",hint:"左右换重心时机身先低后高，视线晚半拍跟过去。",layers:[
    {skill:"tilt",gain:100,keys:[[0,0],[.24,-1],[.33,-.92],[.64,1],[.74,.92],[1,0]]},
    {skill:"bounce",gain:75,keys:[[0,0],[.14,-.9],[.36,.64],[.52,-1],[.78,.64],[1,0]]},
    {skill:"pan",gain:80,keys:[[0,0],[.14,0],[.35,-.85],[.72,1],[.84,.84],[1,0]]},
  ]},
  hopNod:{name:"蹲跳点头",jumpPhase:.42,hint:"轻蹲蓄力，回到起跳姿态后原地跳，落地收稳再点一下头。",layers:[
    {skill:"bounce",gain:55,keys:[[0,0],[.14,-1],[.19,-1],[.25,0],[1,0]]},
    {skill:"nod",gain:85,keys:[[0,0],[.75,0],[.86,1],[.94,.90],[1,0]]},
  ]},
  hopWag:{name:"探头小跳",jumpPhase:.42,hint:"向一侧探看，视线回中后起跳，落地再快速看向另一侧。",layers:[
    {skill:"pan",gain:90,keys:[[0,0],[.13,-1],[.18,-.9],[.26,0],[.80,0],[.90,.85],[1,0]]},
    {skill:"bounce",gain:50,keys:[[0,0],[.16,-1],[.20,-.9],[.26,0],[1,0]]},
  ]},
  frogPrepLeft:sidePrep(-1),frogPrepRight:sidePrep(1),
  frogPoseLeft:sidePose(-1),frogPoseRight:sidePose(1),
};
function register(id,{name,layers,hint,pitchSpan,jumpPhase,archived=false}){
  const mix={};
  for(const layer of layers)Object.assign(mix,basicSkills[layer.skill].mix);
  skills[id]={name,layers,mix,pitchSpan,jumpPhase,archived,hint:hint || layers.map(l=>basicSkills[l.skill].name).join(" ＋ ")};
}
function valid(move){
  return typeof move?.name==="string" && move.name.trim() && move.name.length<=60 &&
    Array.isArray(move.layers) && move.layers.length>0 && move.layers.every(l=>
      l && Object.hasOwn(layerSkills,l.skill) && Number.isInteger(l.gain) && Math.abs(l.gain)>=1 && Math.abs(l.gain)<=100);
}
for(const [id,preset] of Object.entries(presets))register(id,preset);
const customId=id=>/^combo_[a-f\d]{32}$/.test(id);
function readSaved(){
  const saved=JSON.parse(localStorage.getItem(storageKey) || "{}");
  return Object.fromEntries(Object.entries(saved).filter(([id,m])=>customId(id) && valid(m)));
}
try{for(const [id,m] of Object.entries(readSaved()))register(id,m);}catch{/* Presets work without storage. */}

export const availableSkills=current=>Object.entries(skills).filter(([id,move])=>!move.archived || id===current);
export const composites=()=>availableSkills().filter(([,move])=>move.layers);

export function actionCatalogGroups(){
  const byId=ids=>ids.map(id=>[id,skills[id]]);
  const all=composites();
  const combined=all.filter(([,move])=>!move.jumpPhase);
  const byAxes=count=>combined.filter(([,move])=>count===Object.keys(move.mix).length);
  const single=(axis,ids)=>[...byId(ids),...byAxes(1).filter(([,move])=>Object.hasOwn(move.mix,axis))];
  return [
    {filter:"单轴",name:"云台偏航 · Yaw",moves:single("gimbal",["pan","lookLeft","lookRight"])},
    {filter:"单轴",name:"机身偏航 · Yaw",moves:single("turn",["steer"])},
    {filter:"单轴",name:"机身俯仰 · Pitch",moves:single("pitch",["nod","lookUp","lookDown"])},
    {filter:"单轴",name:"左右压腿 · Roll",moves:single("roll",["tilt","pressLeft","pressRight"])},
    {filter:"单轴",name:"机身升降",moves:single("height",["bodyUp","bodyDown","bounce"])},
    {filter:"移步转身",name:"移步转身",moves:single("forward",["advance","retreat","glide","stageLeft","stageRight","pivot","wheelPivotLeft","wheelPivotRight"])},
    {filter:"双轴",name:"双轴组合",moves:byAxes(2)},
    {filter:"三轴",name:"三轴组合",moves:byAxes(3)},
    {filter:"多轴",name:"四轴及以上",moves:combined.filter(([,move])=>Object.keys(move.mix).length>=4)},
    {filter:"起跳",name:"跳跃与姿态",moves:[...byId(["jump"]),...all.filter(([,move])=>move.jumpPhase)]},
  ].filter(group=>group.moves.length);
}
