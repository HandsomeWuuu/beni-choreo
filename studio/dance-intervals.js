import {bestHit} from "./dance-rhythm.js?v=interval2";

// A sustained re-entry after silence can start a phrase even without a kick.
export function soundEntries(wave){
  if(!wave?.level?.length)return [];
  const {level,seconds}=wave,entries=[];
  let peak=0;
  for(const v of level)peak=Math.max(peak,v);
  const quiet=Math.max(1,peak*.035),loud=Math.max(3,peak*.095);
  let quietFor=0,armed=false;
  for(let i=0;i<level.length;i++){
    if(level[i]<=quiet){
      quietFor+=seconds;
      if(quietFor>=.38)armed=true;
      continue;
    }
    quietFor=0;
    if(!armed || level[i]<loud)continue;
    const stop=Math.min(level.length,i+Math.ceil(.10/seconds));
    let audible=0;
    for(let j=i;j<stop;j++)if(level[j]>=quiet+1)audible+=seconds;
    if(audible<.06)continue;
    entries.push(i*seconds);armed=false;
  }
  return entries;
}

export function danceIntervals(score,settings,accents,entries){
  const {from,to,stride,lines}=settings;
  const runs=settings.beatAnalyses ?? [];
  const periods=runs.flatMap(r=>r.beats.slice(1).flatMap((t,i)=>t>=from && t<to && r.beats[i]>=from?[t-r.beats[i]]:[])).sort((a,b)=>a-b);
  const step=periods.length>=2?periods[Math.floor(periods.length/2)]:60/score.bpm;
  const starts=[{t:from,reason:"选区起点"}],duration=stride*step,minSpan=duration*.66;
  const sectionTime=b=>{
    const i=Math.floor(b);
    return score.beats[i]+(b-i)*((score.beats[i+1] ?? score.beats[i])-score.beats[i]);
  };
  const anchors=[
    ...score.sections.slice(1).map(s=>({t:sectionTime(s.start),reason:"段落",priority:3})),
    ...entries.map(t=>({t,reason:"声音进入",priority:2})),
    ...lines.filter(l=>l.text?.trim()).map(l=>({t:bestHit(accents,l.start,Math.min(.09,step*.2))?.[0] ?? l.start,reason:"歌词起句",priority:1}))
  ].filter(a=>a.t>from && a.t<to);
  const manual=(settings.groupCuts ?? []).filter(t=>t>=from+.055 && t<=to-.055).sort((a,b)=>a-b);
  const suppressed=new Set(settings.joinedCuts ?? []);
  const bars=score.beats.filter((_,i)=>i>= (score.downbeat ?? 0) && (i-(score.downbeat ?? 0))%4===0)
    .map(t=>({t:bestHit(accents,t,step*.22)?.[0] ?? t,reason:"拍组",priority:0}));
  const modelBars=runs.flatMap(r=>r.downbeats.map(t=>({t,reason:"小节首拍",priority:2})));
  const candidates=[...anchors,...bars.filter(b=>!runs.some(r=>r.downbeats.length && b.t>=r.from && b.t<r.to)),...modelBars];
  // A silent lead-in is a separate interval, even on a short recording.
  const entry=entries.find(t=>t>from+.38 && t<to-.1);
  if(entry && score.waveform){
    const {level,seconds}=score.waveform;
    if(!level.subarray(Math.floor(from/seconds),Math.floor((entry-.06)/seconds)).some(v=>v>3))
      starts.push({t:entry,reason:"声音进入"});
  }
  let start=starts.at(-1).t;
  while(to-start>=duration+minSpan){
    const target=start+duration;
    const options=candidates.filter(a=>a.t>=start+minSpan && a.t<=to-minSpan && Math.abs(a.t-target)<=duration*.34);
    const cost=a=>Math.abs(a.t-target)-a.priority*step*.8;
    const cut=options.reduce((best,a)=>!best || cost(a)<cost(best)?a:best,null);
    if(!cut)break;
    starts.push(cut);start=cut.t;
  }
  const kept=starts.filter((a,i)=>!i || (!suppressed.has(Math.round(a.t*1000)) && !manual.some(t=>Math.abs(a.t-t)<.055)));
  kept.push(...manual.map(t=>({t,reason:"手动分组"})));kept.sort((a,b)=>a.t-b.t);
  return kept.map((a,i)=>({start:a.t,end:kept[i+1]?.t ?? to,reason:a.reason}));
}

// Preserve authored proportions and order. Interior transitions may land on
// a nearby fine beat, but the first and last timestamps are the group's edges.
export function fitSteps(parts,group,hits,manual,beatAt,timeAt,grid=[]){
  const steps=parts.flatMap(p=>Array(p.repeat).fill(p)),total=steps.reduce((s,p)=>s+p.beats,0);
  const a=beatAt(group.start),span=beatAt(group.end)-a;
  let count=0;
  const times=steps.map(p=>{const t=timeAt(a+span*count/total);count+=p.beats;return t;});
  const pulse=grid.filter(t=>t>group.start && t<group.end).map(t=>[t,70]);
  return steps.map((p,i)=>{
    let start=group.start;
    if(i){
      const t=times[i],radius=.49*Math.min(t-times[i-1],(times[i+1] ?? group.end)-t);
      const beat=bestHit(pulse,t,Math.min(.28,radius))?.[0];
      const attacks=hits.filter(([h])=>Math.abs(h-t)<radius);
      const timed=beat===undefined?undefined:(bestHit(attacks,beat,.075)?.[0] ?? beat);
      start=bestHit(manual,t,radius)?.[0] ?? timed ?? bestHit(hits,t,Math.min(.15,radius))?.[0] ?? t;
    }
    return {...p,start};
  });
}
