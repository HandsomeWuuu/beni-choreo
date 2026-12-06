// Whole-song reference in one-second windows avoids making every loud master
// energetic, while keeping quieter verses distinct from its choruses.
const unit=x=>Math.max(0,Math.min(1,x));
const references=new WeakMap();
function reference(wave){
  if(references.has(wave))return references.get(wave);
  const hop=Math.max(1,Math.round(1/wave.seconds)),levels=[];
  for(let i=0;i<wave.level.length;i+=hop){
    let sum=0;
    const end=Math.min(i+hop,wave.level.length);
    for(let j=i;j<end;j++)sum+=wave.level[j]**2;
    const rms=Math.sqrt(sum/(end-i));
    if(rms>1)levels.push(rms);
  }
  levels.sort((a,b)=>a-b);
  const typical=levels[Math.floor(levels.length*.8)] || 1;
  references.set(wave,typical);
  return typical;
}

export function musicStyle(wave,group,hits,beatSeconds){
  const duration=group.end-group.start;
  const density=unit(hits.length*beatSeconds/duration);
  let intensity=.3+.4*density;
  if(wave?.level?.length && wave.rhythm?.length && wave.seconds>0){
    const start=Math.max(0,Math.floor(group.start/wave.seconds));
    const end=Math.min(wave.level.length,Math.ceil(group.end/wave.seconds));
    let power=0,attack=0;
    for(let i=start;i<end;i++){
      power+=wave.level[i]**2;
      attack+=wave.rhythm[i]/255;
    }
    const count=Math.max(1,end-start);
    const relative=Math.sqrt(power/count)/reference(wave);
    // Include sustained energy, but reserve high intensity for articulated music.
    intensity=.45*unit((relative-.2)/.9)+.43*unit(attack/count/.24)+.12*density;
  }
  return {intensity,label:intensity<.4?"舒缓":intensity<.69?"律动":"激烈"};
}

export function movementStyle(sample){
  const axes=["pitch","roll","height","gimbal","turn","forward"];
  const travel=axes.map(()=>0);
  let last=sample(0);
  for(let i=1;i<=64;i++){
    const next=sample(i/64);
    axes.forEach((axis,k)=>travel[k]+=Math.abs((next[axis]||0)-(last[axis]||0)));
    last=next;
  }
  // Characterise the authored cycle independently of its assigned duration.
  const body=travel[1]+travel[2]+travel[4]+travel[5];
  return unit(.055*body+.022*travel.reduce((a,b)=>a+b,0));
}
