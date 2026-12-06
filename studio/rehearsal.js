import {skills} from "./dance-library.js?v=sidestep2";
import {movementSignal} from "./dance-moves.js?v=sidestep2";

export function rehearsal(group, selected, solo) {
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
      if(move.command==="jump")jumpTimes.push({time:from,landingY:move.landingY,relativeLanding:move.relativeLanding});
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
    return {entry,repeat:Math.min(entry.part.repeat,Math.floor(phase+1e-9)+1),
      signal:t>=duration?{}:movementSignal(skills[entry.part.skill],phase,entry.part.amplitude/100)};
  }
  return {seconds,duration,parts,at,jumpTimes,story,hits:Array.from({length:beats},(_,b)=>[b*seconds,100])};
}

export function simulationView(axes,label){
  return `<div class="sim-stage"><canvas class="sim-view" aria-label="${label}"></canvas>
      <span class="sim-pulse">● 节拍</span><span class="sim-story" hidden></span>
      <div class="sim-orbit"><span>拖动旋转</span><button type="button" class="sim-front">横滚正视</button><button type="button" class="sim-side">俯仰侧视</button><button class="sim-reset">视角复位</button></div></div>
      <div class="sim-tools"><select class="sim-axis" aria-label="对比轴"><option value="">当前动作主轴</option>${Object.entries(axes).map(([id,a])=>`<option value="${id}">${a.label}</option>`).join("")}</select>
      <span class="sim-reading"></span></div><canvas class="sim-trace" aria-label="指令、物理响应与节拍"></canvas>
      <p class="sim-legend"><span>━ 目标</span>　<span>━ 仿真实测</span>　<span>│ 节拍</span></p><table hidden><tbody class="sim-summary"></tbody></table>`;
}
