// Values are normalized SDK inputs. A directional pulse returns to neutral without reversing direction.
export const foundations = {
  advance:{name:"前进",hint:"前后轴 · 正向",mix:{forward:1},pulse:true},
  retreat:{name:"后退",hint:"前后轴 · 反向",mix:{forward:-1},pulse:true},
  leftTurn:{name:"左转弯",hint:"前进并向左转",mix:{forward:.65,turn:-1},pulse:true},
  rightTurn:{name:"右转弯",hint:"前进并向右转",mix:{forward:.65,turn:1},pulse:true},
  pivot:{name:"原地掉头",hint:"只给转向杆量，角度随时间和地面而变",mix:{turn:1},pulse:true},
  wheelPivotLeft:{name:"绕左轮转身",hint:"左轮附近作支点，右轮沿弧线推行。轮速按窄弧的比例变化。",mix:{forward:.30,turn:-1},pulse:true,preserveTravel:true},
  wheelPivotRight:{name:"绕右轮转身",hint:"右轮附近作支点，左轮沿弧线推行。轮速按窄弧的比例变化。",mix:{forward:.30,turn:1},pulse:true,preserveTravel:true},
  lookLeft:{name:"向左看",hint:"云台向左",mix:{gimbal:-1},pulse:true},
  lookRight:{name:"向右看",hint:"云台向右",mix:{gimbal:1},pulse:true},
  lookUp:{name:"抬头",hint:"机身俯仰",mix:{pitch:-1},pulse:true},
  lookDown:{name:"低头",hint:"机身俯仰",mix:{pitch:1},pulse:true},
  pressLeft:{name:"左侧压腿",hint:"左侧降低，保持一拍的重心再回正。",mix:{roll:-1},pulse:true},
  pressRight:{name:"右侧压腿",hint:"右侧降低，保持一拍的重心再回正。",mix:{roll:1},pulse:true},
  bodyUp:{name:"升高机身",hint:"逐步抬高机身，再回到站姿高度。",mix:{height:1},pulse:true},
  bodyDown:{name:"降低机身",hint:"双侧一起压低，再恢复站姿高度。",mix:{height:-1},pulse:true},
  press:{name:"左右压腿",hint:"横滚交替，重心随之降低",mix:{roll:1,height:-.6},pattern:"press"},
  cross:{name:"交叉轮步",hint:"两轮用弧线交替走位，模拟交叉步",mix:{forward:.65,turn:.9,roll:.5},pattern:"cross"},
  stageLeft:{name:"云台朝前 · 左移",hint:"两轮走一对反向弧线，云台补偿底盘偏航。用于 MuJoCo 预演。",mix:{forward:1,turn:-1,gimbal:1},sideStep:1,simulationOnly:true},
  stageRight:{name:"云台朝前 · 右移",hint:"镜像走位，云台仍朝舞台正前方。用于 MuJoCo 预演。",mix:{forward:1,turn:1,gimbal:1},sideStep:-1,simulationOnly:true},
  backSway:{name:"边退边摇",hint:"持续后退，同时左右摆肩",mix:{forward:-.65,roll:1,gimbal:.5},pattern:"cross"},
};
export const nativeMoves={
  jump:{name:"起跳",command:"jump",hint:"原地起跳 · MuJoCo / 真机",mix:{height:1}},
  hopLeft:{name:"跳至左侧落点",command:"jump",landingY:-.32,hint:"预演落在舞台中心左侧 32 cm；真机执行原地起跳。",mix:{height:1}},
  hopRight:{name:"跳至右侧落点",command:"jump",landingY:.32,hint:"预演落在舞台中心右侧 32 cm；真机执行原地起跳。",mix:{height:1}},
  hopStepLeft:{name:"向左跳一步",command:"jump",landingY:-.32,relativeLanding:true,hint:"从当前位置向左跳 32 cm；真机执行原地起跳。",mix:{height:1}},
  hopStepRight:{name:"向右跳一步",command:"jump",landingY:.32,relativeLanding:true,hint:"从当前位置向右跳 32 cm，可接在左跳后回位；真机执行原地起跳。",mix:{height:1}},
  fold:{name:"卧下收纳",command:"lock",hint:"真机姿态切换",mix:{}},
  rise:{name:"起身",command:"unlock",hint:"真机姿态切换",mix:{}},
  flipFront:{name:"前空翻",command:"flip1",hint:"固件空翻动作，舞台显示分镜示意。",mix:{}},
  flipBack:{name:"后空翻",command:"flip2",hint:"固件空翻动作，舞台显示分镜示意。",mix:{}},
  flipLeft:{name:"左空翻",command:"flip3",hint:"固件空翻动作，舞台显示分镜示意。",mix:{}},
  flipRight:{name:"右空翻",command:"flip4",hint:"固件空翻动作，舞台显示分镜示意。",mix:{}},
};
export const basicSkills = {
  ...foundations,...nativeMoves,
  sway:  {name:"左右摇摆", hint:"交替转向，机身随节奏轻倾", mix:{turn:1,roll:0.45}},
  steer: {name:"原地左右转",hint:"转向轴 · 交替向左右转动",mix:{turn:1}},
  nod:   {name:"俯仰变换", hint:"点头 · 以俯仰角参考往复点头", mix:{pitch:1}},
  tilt:  {name:"左右横滚", hint:"机身向两侧交替倾斜", mix:{roll:1}},
  glide: {name:"前后移动", hint:"逐渐加速、减速，再反向", mix:{forward:1}},
  pan:   {name:"云台摇摆", hint:"摇头 · 云台左右扫动", mix:{gimbal:1}},
  bounce:{name:"机身起伏", hint:"随拍升高和降低机身", mix:{height:1}},
  rest:  {name:"停拍", hint:"摇杆回中，留出节拍", mix:{}},
};

export const minimumJumpCycle=2.4;

export function jumpCue(move,from,to){
  if(move.command!=="jump" && (!move.jumpPhase || to-from<minimumJumpCycle-1e-6))return null;
  const time=move.command==="jump"?from:from+(to-from)*move.jumpPhase;
  return {time,landingY:move.landingY,relativeLanding:move.relativeLanding};
}

// Four-beat greeting. Ease through a small lift, a deeper nod, a hold, and a return.
function salutePitch(angle) {
  const cycles=angle/(2*Math.PI), t=cycles-Math.floor(cycles);
  function ease(start,end) {
    const u=Math.max(0,Math.min(1,(t-start)/(end-start)));
    return u*u*(3-2*u);
  }
  return -.7*ease(0,.20)+1.7*ease(.20,.50)-ease(.68,.93);
}

// Each hold is a pair of identical levels. Ease between them and return to
// neutral at the loop seam so the same gesture also works as an editable step.
function poseCurve(keys,phase){
  const t=phase-Math.floor(phase);
  const i=keys.findIndex(([end])=>end>t);
  if(i<=0)return keys[0][1];
  const [start,a]=keys[i-1],[end,b]=keys[i],u=(t-start)/(end-start);
  return a+(b-a)*u*u*(3-2*u);
}

export function movementSignal(move,phase,amplitude,oscillate=Math.sin) {
  if(move.command)return {};
  if(move.sideStep){
    // Forward on the first arc and reverse on the second. The body angle also
    // changes sign, so both arcs travel sideways in the same direction.
    const progress=Math.min(1,(phase-Math.floor(phase))/.90);
    const leg=progress<.5?1:-1;
    const arc=2*progress%1;
    const pace=Math.sin(Math.PI*arc)**2;
    // Trim each direction's reverse speed to compensate for the balance
    // policy's asymmetric rolling response and reduce drift on return.
    const left=move.sideStep>0;
    const reverseScale=left?.72:.93;
    const speed=Math.min(1,pace*amplitude*(left?1.25:1)*(leg<0?reverseScale:1));
    return {
      forward:leg*speed,
      turn:-move.sideStep*leg*Math.sin(2*Math.PI*arc)*amplitude*.82,
      holdHeading:true,
    };
  }
  if(move.layers){
    const combined={};
    for(const {skill,gain,cycles=1,gesture,keys} of move.layers){
      let wave=gesture==="salute"?salutePitch:oscillate;
      if(keys)wave=()=>poseCurve(keys,phase*cycles);
      const signal=movementSignal(basicSkills[skill],phase*cycles,gain/100,wave);
      for(const [axis,v] of Object.entries(signal))combined[axis]=(combined[axis]??0)+v;
    }
    for(const axis of Object.keys(combined))combined[axis]=amplitude*Math.max(-1,Math.min(1,combined[axis]));
    if(move.pitchSpan)combined.rehearsalPitch=combined.pitch*move.pitchSpan;
    return combined;
  }
  const wave=oscillate(2*Math.PI*phase);
  const pulse=(1-Math.cos(2*Math.PI*phase))*.5;
  return Object.fromEntries(Object.entries(move.mix).map(([axis,gain])=>{
    let v=move.pulse?pulse:wave;
    if(move.pattern==="press" && axis==="height")v=Math.abs(wave);
    if(move.pattern==="cross" && axis==="forward")v=.65+.35*pulse;
    return [axis,amplitude*gain*v];
  }));
}
