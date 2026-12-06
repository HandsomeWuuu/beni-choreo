import {basicSkills} from "./dance-moves.js?v=sidestep2";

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
  greeting:{name:"迎面招呼",hint:"向前滑行一步，同时左右摇头打招呼",layers:[{skill:"advance",gain:100},{skill:"pan",gain:95}]},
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
  frogPrepLeft:sidePrep(-1),frogPrepRight:sidePrep(1),
  frogPoseLeft:sidePose(-1),frogPoseRight:sidePose(1),
};
function register(id,{name,layers,hint,pitchSpan}){
  const mix={};
  for(const layer of layers)Object.assign(mix,basicSkills[layer.skill].mix);
  skills[id]={name,layers,mix,pitchSpan,hint:hint || layers.map(l=>basicSkills[l.skill].name).join(" ＋ ")};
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

export const composites=()=>Object.entries(skills).filter(([,m])=>m.layers);
