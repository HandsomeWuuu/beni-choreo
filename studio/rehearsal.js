import {skills} from "./dance-library.js?v=axis-library1";
import {jumpCue,minimumJumpCycle,movementSignal} from "./dance-moves.js?v=axis-library1";

export function sameBeatGroup(skill,{bpm=96,beats=4,amplitude=85,repeat=1}={}){
  return {name:skills[skill].name,bpm,parts:[{skill,beats,amplitude,repeat}]};
}

const postureAxes=["pitch","roll","height","gimbal"];
const posturePeaks=new Map();
const clampUnit=value=>Math.max(-1,Math.min(1,value));

function authoredPeaks(move){
  if(posturePeaks.has(move))return posturePeaks.get(move);
  const peaks={};
  for(let i=0;i<400;i++){
    const signal=movementSignal(move,i/400,1);
    for(const axis of postureAxes)peaks[axis]=Math.max(peaks[axis] ?? 0,Math.abs(signal[axis] ?? 0));
  }
  posturePeaks.set(move,peaks);
  return peaks;
}

export function sameBeatSignal(skill,phase,amplitude){
  const move=skills[skill];
  const signal=movementSignal(move,phase,1);
  // Keep authored wheel-speed ratios and custom layer gains. The factory
  // posture curves use the available travel at the top of the strength slider.
  if(move.layers && !skill.startsWith("combo_")){
    for(const [axis,peak] of Object.entries(authoredPeaks(move))){
      if(peak>0)signal[axis]=clampUnit(signal[axis]/peak);
    }
  }
  for(const axis of Object.keys(move.mix))signal[axis]=(signal[axis] ?? 0)*amplitude;
  if(move.pitchSpan)signal.rehearsalPitch=signal.pitch*(signal.pitch<0?.60:.32);
  return signal;
}

export function sameBeatPoseSpans(skill){
  const {mix,jumpPhase}=skills[skill];
  const combined=mix.pitch && mix.roll;
  // Deep forward bows need enough leg extension to stay over the axle.
  const deepBow=["laughDown","bellyLaugh","bobNod"].includes(skill);
  const height=jumpPhase ? .008 : deepBow ? .010 : skill==="bodyDown" ? .013 :
    (combined || skill==="laughUp") ? .017 : .023;
  const pitch=combined ? .16 : jumpPhase || skill==="headWiggle" ? .215 : .28;
  return {pitch,roll:combined ? .16 : .20,height,gimbal:1.05};
}

export function jumpTimingIssue(parts,bpm,{fullStroke=false}={}){
  const minimumNativeCycle=1.1;
  for(const part of parts){
    const move=skills[part.skill];
    const minimum=move.jumpPhase?minimumJumpCycle:fullStroke && move.command==="jump"?minimumNativeCycle:0;
    if(part.beats*60/bpm<minimum-1e-6){
      const name=move.jumpPhase?"组合起跳":"原地起跳";
      return `${name}每轮至少 ${minimum} 秒。请增加每轮拍数或降低 BPM。`;
    }
  }
  return "";
}

export function rehearsal(group, selected, solo, {fullStroke=false}={}) {
  let beats=0;
  const parts=[],story=[],jumpTimes=[];
  const seconds=60/group.bpm;
  group.parts.forEach((part,index)=>{
    if(solo && index!==selected)return;
    const move=skills[part.skill];
    const begin=beats;
    for(let rep=0;rep<part.repeat;rep++){
      const from=beats*seconds;
      beats+=part.beats;
      const cue=jumpCue(move,from,beats*seconds);
      if(cue)jumpTimes.push(cue);
      else if(move.command)story.push({command:move.command,name:move.name,from,to:beats*seconds});
    }
    parts.push({part,index,begin,end:beats});
  });
  const duration=beats*seconds;
  function at(t){
    const beat=t/seconds;
    const entry=parts.find(p=>beat<p.end-1e-9) ?? parts.at(-1);
    const local=Math.max(0,beat-entry.begin);
    const phase=local/entry.part.beats;
    const {skill,amplitude}=entry.part;
    const signal=t>=duration?{}:fullStroke?sameBeatSignal(skill,phase,amplitude/100):
      movementSignal(skills[skill],phase,amplitude/100);
    return {entry,repeat:Math.min(entry.part.repeat,Math.floor(phase+1e-9)+1),signal};
  }
  return {seconds,duration,parts,at,jumpTimes,story,timingIssue:jumpTimingIssue(parts.map(({part})=>part),group.bpm,{fullStroke}),
    hits:Array.from({length:beats},(_,b)=>[b*seconds,100])};
}

export function simulationView(axes,label){
  return `<div class="sim-stage"><canvas class="sim-view" aria-label="${label}"></canvas>
      <span class="sim-pulse">● 节拍</span><span class="sim-story" hidden></span>
      <div class="sim-orbit"><span>拖动旋转</span><button type="button" class="sim-front">横滚正视</button><button type="button" class="sim-side">俯仰侧视</button><button class="sim-reset">视角复位</button></div></div>
      <div class="sim-tools"><select class="sim-axis" aria-label="对比轴"><option value="">当前动作主轴</option>${Object.entries(axes).map(([id,a])=>`<option value="${id}">${a.label}</option>`).join("")}</select>
      <span class="sim-reading"></span></div><canvas class="sim-trace" aria-label="指令、物理响应与节拍"></canvas>
      <p class="sim-legend"><span>━ 目标</span>　<span>━ 仿真实测</span>　<span>│ 节拍</span></p><table hidden><tbody class="sim-summary"></tbody></table>`;
}
