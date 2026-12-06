// Compare sustained valleys with the sound on both sides. The midpoint leaves
// room for the previous syllable to decay before the next phrase begins.
export function pausePoints(waveform){
  if(!waveform?.level?.length)return [];
  const {level,seconds}=waveform,step=Math.max(1,Math.round(.04/seconds));
  const count=Math.ceil(level.length/step),sums=[0];
  for(let i=0;i<count;i++){
    const end=Math.min(level.length,(i+1)*step);
    let sum=0;
    for(let j=i*step;j<end;j++)sum+=level[j];
    sums.push(sums[i]+sum/(end-i*step));
  }
  const mean=(from,to)=>(sums[to]-sums[from])/(to-from);
  const valleys=[];
  let start=-1,best=0;
  for(let i=13;i<=count-13;i++){
    const shoulder=Math.min(mean(i-13,i-3),mean(i+3,i+13));
    const ratio=mean(i-2,i+3)/Math.max(1,shoulder);
    if(i<count-13 && shoulder>=3 && ratio<.64){
      if(start<0)start=i;
      best=Math.max(best,1-ratio);
    }else if(start>=0){
      valleys.push({time:(start+i)/2*step*seconds,rank:2,weight:best,label:"音量停顿"});
      start=-1;best=0;
    }
  }
  return valleys;
}

export function cutPoints(score,lines,pauses){
  const end=score.beats.at(-1),candidates=[];
  for(const line of lines){
    if(!line.text?.trim())continue;
    candidates.push({time:line.end,rank:3,label:"句尾 · "+line.text},
                    {time:line.start,rank:3,label:"句首 · "+line.text});
  }
  candidates.push(...pauses);
  for(let i=(score.downbeat ?? 0)+8;i<score.beats.length-1;i+=8){
    candidates.push({time:score.beats[i],rank:1,label:"八拍参考"});
  }
  candidates.sort((a,b)=>b.rank-a.rank || (b.weight||0)-(a.weight||0) || a.time-b.time);
  const kept=[];
  for(const p of candidates){
    if(!(p.time>=.1 && p.time<=end-.1))continue;
    const spacing=p.rank===3?.001:p.rank===2?1.2:2;
    if(!kept.some(k=>Math.abs(k.time-p.time)<spacing))kept.push(p);
  }
  return kept.sort((a,b)=>a.time-b.time);
}
