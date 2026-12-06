// Sorted onset/beat lists are shared by the arranger and the playhead sampler.
function lowerBound(list,value,key){
  let lo=0,hi=list.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(key(list[mid])<value)lo=mid+1;else hi=mid;
  }
  return lo;
}
const hitTime=h=>h[0];
function nearby(hits,time,radius){
  const first=lowerBound(hits,time-radius,hitTime),last=lowerBound(hits,time+radius,hitTime);
  return hits.slice(first,last);
}
export function bestHit(hits,time,radius){
  let winner=null,best=0;
  for(const hit of nearby(hits,time,radius)){
    const weight=(.4+.006*hit[1])*(1-Math.abs(hit[0]-time)/radius);
    if(weight>best){best=weight;winner=hit;}
  }
  return winner;
}
// Use the beat model for meter and the transient for the audible instant.
export function metricalAccents(run,wave,mode){
  const grid=run.meter ?? run.beats,bars=run.bars ?? run.downbeats;
  if(grid.length<3)return run[mode];
  const audible=run.detail, result=[];
  let down=lowerBound(grid,bars[0] ?? grid[0],t=>t);
  for(const [i,beat] of grid.entries()){
    if(bars.some(t=>Math.abs(t-beat)<.045))down=i;
    if(beat<run.from-.12 || beat>=run.to+.12 || (mode==="sparse" && (i-down)%2))continue;
    const before=grid[i-1] ?? beat-.5,after=grid[i+1] ?? beat+.5;
    const radius=Math.min(.115,(beat-before)*.25,(after-beat)*.25);
    const hit=bestHit(audible,beat,radius) ?? waveformAttack(wave,beat,radius);
    if(hit && hit[0]>=run.from && hit[0]<run.to)result.push(hit);
  }
  // Keep a strongly articulated syncopation in the dense view.
  if(mode==="detail"){
    for(const hit of audible){
      const [t,strength]=hit,after=lowerBound(grid,t,x=>x),a=grid[after-1],b=grid[after];
      if(strength>=77 && b-a<.85 && Math.abs(t-(a+b)/2)<=.06 && !result.some(([s])=>Math.abs(s-t)<.14))result.push(hit);
    }
  }
  return result.sort((a,b)=>a[0]-b[0]);
}

function waveformAttack(wave,beat,radius){
  if(!wave?.rhythm?.length)return null;
  const {rhythm,seconds}=wave,first=Math.max(1,Math.ceil((beat-radius)/seconds));
  const end=Math.min(rhythm.length-2,Math.floor((beat+radius)/seconds));
  let peak=-1,best=0;
  for(let i=first;i<=end;i++){
    if(rhythm[i]<34 || rhythm[i]<rhythm[i-1] || rhythm[i]<=rhythm[i+1])continue;
    const rise=rhythm[i]-rhythm[Math.max(0,i-7)];
    const score=rise*(1-.45*Math.abs(i*seconds-beat)/radius);
    if(score>best && rise>=14){peak=i;best=score;}
  }
  if(peak<0)return null;
  let onset=peak;
  while(onset>first && peak-onset<6 && rhythm[onset-1]>.55*rhythm[peak])onset--;
  return [+(onset*seconds).toFixed(4),Math.min(76,Math.round(28+.26*rhythm[peak]))];
}
export function locateBeatGrid(duration,bpm,hits){
  const step=60/bpm,phaseBins=64,votes=new Float64Array(phaseBins);
  // Estimate phase over several bars, so a pickup or an isolated noise needn't set beat one.
  for(const [t,strength] of hits){
    if(t>32*step)break;
    const bin=Math.round(t/step*phaseBins)%phaseBins;
    for(let d=-4;d<=4;d++)votes[(bin+d+phaseBins)%phaseBins]+=strength*(5-Math.abs(d));
  }
  let first=votes.indexOf(Math.max(...votes))*step/phaseBins;
  if(first>step*.9)first-=step;
  const beats=[0],gridStart=first>.065?1:0;
  if(!gridStart)first=0;
  let period=step;
  for(let target=first;target<duration-.04;){
    const onset=bestHit(hits,target,period*.20);
    const time=onset?.[0] ?? target,previous=beats.at(-1);
    if(time>previous+.055 && time<duration-.035){
      beats.push(time);
      if(beats.length>gridStart+2)period=Math.max(step*.86,Math.min(step*1.14,.89*period+.11*(time-previous)));
    }
    target=time+period;
  }
  beats.push(duration);
  const accents=[0,0,0,0],counts=[0,0,0,0];
  for(let i=gridStart;i<beats.length-1;i++){
    const slot=(i-gridStart)%4;
    accents[slot]+=(bestHit(hits,beats[i],step*.18)?.[1] ?? 0)**2;counts[slot]++;
  }
  const mean=accents.map((v,i)=>v/Math.max(1,counts[i]));
  const downbeat=gridStart+mean.findIndex(v=>v>=Math.max(...mean)*.92);
  return {beats,downbeat};
}
export function groupBoundaries(score,hits,from,to,stride,phraseStart=false){
  const step=60/score.bpm,result=[from];
  const anchor=phraseStart?lowerBound(score.beats,from-step*.5,t=>t):(score.downbeat ?? 0);
  const phaseOffset=phraseStart?from-score.beats[anchor]:0;
  const first=lowerBound(score.beats,from-phaseOffset,t=>t);
  for(let i=Math.max(anchor,first);i<score.beats.length-1;i++){
    const t=score.beats[i]+phaseOffset;
    if(t>=to)break;
    if((i-anchor)%stride)continue;
    const start=bestHit(hits,t,step*.22)?.[0] ?? t;
    if(start-result.at(-1)>(step*.65) && to-start>step*.65)result.push(start);
  }
  result.push(to);
  return result;
}
const poseNames={pitch:["仰头","低头"],roll:["左倾","右倾"],turn:["左转","右转"],
  height:["压低","抬高"],forward:["后移","前移"],gimbal:["左看","右看"]};
// Extract the actual extrema of each authored motion, including layered gestures
// and the first frame of a held pose. Merge simultaneous axes into one landing.
export function posePeaks(sample){
  const steps=192,frames=Array.from({length:steps+1},(_,i)=>sample(i/steps)),at=new Map();
  for(const [axis,names] of Object.entries(poseNames)){
    const initial=frames[0][axis] ?? 0;
    if(Math.abs(initial)>.8 && Math.abs(initial-(frames[steps][axis] ?? 0))<.001){
      const labels=at.get(0) ?? [];labels.push({axis,side:Math.sign(initial),name:names[Number(initial>0)]});at.set(0,labels);
    }
    let direction=0,lastChange=0;
    for(let i=1;i<=steps;i++){
      const delta=(frames[i][axis] || 0)-(frames[i-1][axis] || 0);
      if(Math.abs(delta)<.00001)continue;
      const sign=Math.sign(delta);
      if(direction && sign!==direction){
        const v=frames[lastChange][axis];
        if(Math.abs(v)>.18){
          const bin=lastChange;
          const labels=at.get(bin) ?? [];labels.push({axis,side:Math.sign(v),name:names[Number(v>0)]});at.set(bin,labels);
        }
      }
      direction=sign;lastChange=i;
    }
  }
  return [...at].sort(([a],[b])=>a-b).map(([bin,names])=>({phase:bin/steps,axes:names.map(n=>n.axis),sides:Object.fromEntries(names.map(n=>[n.axis,n.side])),label:names.map(n=>n.name).join("·")}));
}
export function detailPlan(start,end,cycle,peaks,hits,timeAt,align,manualHits=[],musical=false){
  const points=[{beat:start,phase:0}],span=end-start;
  for(let round=0;round*cycle<span-.00001;round++){
    for(const peak of peaks){
      const phase=round+peak.phase,nominal=start+phase*cycle;
      if(nominal<=start || nominal>=end-.00001)continue;
      points.push({beat:nominal,phase,label:peak.label,axes:peak.axes,sides:peak.sides});
    }
  }
  points.push({beat:end,phase:span/cycle});
  if(musical && align)return alignPeaks(points,hits,manualHits,timeAt);
  // Disjoint windows preserve the order of closely spaced gestures and prevent
  // two successive poses from being assigned to the same transient.
  return points.map((p,i)=>{
    const t=timeAt(p.beat);
    if(!p.label || !align)return {...p,t};
    const radius=.49*Math.min(t-timeAt(points[i-1].beat),timeAt(points[i+1].beat)-t);
    const hit=bestHit(manualHits,t,radius) ?? bestHit(hits,t,radius);
    const grid=Math.round(p.beat*2)/2;
    const gridTime=grid>=start && grid<=end?timeAt(grid):t;
    const onGrid=Math.abs(gridTime-t)<=radius;
    return {...p,t:hit?.[0] ?? (onGrid?gridTime:t),strength:hit?.[1],matched:!!hit,onGrid:!hit && onGrid};
  });
}
// Find the best ordered placement of accents, including the unshifted position.
function alignPeaks(points,hits,manualHits,timeAt){
  const nominal=points.map(p=>timeAt(p.beat)),layers=[];
  const manual=new Set(manualHits.map(([t])=>t));
  for(const [i,p] of points.entries()){
    const t=nominal[i],options=[{t,strength:undefined,score:0}];
    if(p.label){
      const gap=Math.max(nominal[i+1]-t,t-nominal[i-1]);
      const radius=Math.min(.29,gap*.65);
      for(const [s,strength] of nearby(hits,t,radius)){
        if(s<=nominal[0] || s>=nominal.at(-1))continue;
        options.push({t:s,strength,score:(manual.has(s)?2.1:.85+strength/140)-.83*Math.abs(s-t)/radius});
      }
    }
    const previous=layers.at(-1);
    const layer=options.map(choice=>{
      let value=-Infinity,parent=-1;
      if(!previous)return {...choice,value:choice.score,parent};
      const gap=t-nominal[i-1],minimum=Math.min(.16,.5*gap);
      for(const [j,prior] of previous.entries()){
        const elapsed=choice.t-prior.t;
        if(elapsed<minimum-1e-7 || elapsed>gap*1.9+.045)continue;
        const cost=.22*Math.abs(Math.log(elapsed/gap));
        const score=prior.value+choice.score-cost;
        if(score>value){value=score;parent=j;}
      }
      return {...choice,value,parent};
    });
    layers.push(layer);
  }
  let j=0;
  return points.map((_,i)=>{
    const index=points.length-1-i,choice=layers[index][j];j=choice.parent;
    return {...points[index],t:choice.t,strength:choice.strength,matched:choice.strength!==undefined};
  }).reverse();
}

export function mappedPhase(points,time){
  const i=Math.max(1,Math.min(points.length-1,lowerBound(points,time,p=>p.t)));
  const a=points[i-1],b=points[i],u=Math.min(1,Math.max(0,(time-a.t)/(b.t-a.t)));
  return a.phase+(b.phase-a.phase)*u;
}


// Smooth amplitude changes between matched pose peaks. The derivative is zero
// at each peak so the envelope does not pull the emphasis off its beat.
export function dynamicsEnvelope(points,base){
  if(points.length<2)return [];
  return [
    {t:points[0].t,amp:base},
    ...points.filter(p=>p.matched).map(p=>({t:p.t,amp:Math.round(Math.min(100,Math.max(Math.min(80,base),base+.24*(p.strength-62))))})),
    {t:points.at(-1).t,amp:base}
  ];
}
export function amplitudeAt(envelope,t,fallback){
  if(!envelope?.length)return fallback;
  const i=Math.max(1,Math.min(envelope.length-1,lowerBound(envelope,t,p=>p.t)));
  const a=envelope[i-1],b=envelope[i],u=Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t)));
  return a.amp+(b.amp-a.amp)*u*u*(3-2*u);
}
