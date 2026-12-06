import {detailPlan} from "./dance-rhythm.js?v=rhythm-lock1";
import {fitSteps} from "./dance-intervals.js?v=rhythm-lock1";

// Score exactly the phase map used by playback. A candidate gains credit once
// per musical event; extra unmatched poses and extreme retiming cost points.
export function rankSpan(group,hits,manual,candidates,peaksFor,beatAt,timeAt,preferred,style,styleOf,anchors=[],grid=[]){
  const manualTimes=new Set(manual.map(([t])=>t));
  const weights=new Map(hits.map(([t,strength])=>[t,(manualTimes.has(t)?3:1)*(.5+strength/100)]));
  const total=[...weights.values()].reduce((a,b)=>a+b,0);
  const ranked=[];
  for(const parts of candidates){
    const steps=fitSteps(parts,group,hits,manual,beatAt,timeAt,grid);
    if(steps.length>1 && steps.some((p,i)=>(steps[i+1]?.start ?? group.end)-p.start<.32))continue;
    let characterError=0,periodError=0,movementEnergy=0;
    let landings=0,matched=0,covered=0,drift=0,semantic=0;
    const used=new Set();
    for(const [i,step] of steps.entries()){
      const a=beatAt(step.start),end=steps[i+1]?.start ?? group.end,b=beatAt(end);
      const fraction=(end-step.start)/(group.end-group.start);
      const targetBeats=8*2**(-2.6*style.intensity);
      const energy=styleOf(step.skill);
      movementEnergy+=fraction*energy;
      characterError+=fraction*Math.abs(energy-style.intensity);
      periodError+=fraction*Math.min(2,Math.abs(Math.log2((b-a)/targetBeats)));
      const plan=detailPlan(a,b,b-a,peaksFor(step.skill),hits,timeAt,true,manual,true);
      for(const p of plan){
        if(!p.label)continue;
        landings++;
        if(!p.matched || used.has(p.t))continue;
        used.add(p.t);matched++;covered+=weights.get(p.t) ?? 0;
        drift+=Math.abs(timeAt(p.beat)-p.t)/(end-step.start);
      }
      if(preferred.includes(step.skill))semantic++;
    }
    const recall=covered/total,precision=matched/Math.max(1,landings);
    const fit=(recall+precision)>0?2*recall*precision/(recall+precision):0;
    let accentScore=0;
    for(const anchor of anchors){
      if(!used.has(anchor.time))continue;
      const owner=steps.findLast(p=>p.start<=anchor.time);
      const axis=accentAxis[owner?.skill];
      const stop=steps[steps.indexOf(owner)+1]?.start ?? group.end;
      const a=beatAt(owner.start),b=beatAt(stop);
      const points=detailPlan(a,b,b-a,peaksFor(owner.skill),hits,timeAt,true,manual,true);
      const onAxis=points.some(p=>p.t===anchor.time && p.axes?.includes(axis));
      accentScore+=onAxis?1:.25;
    }
    const repeats=steps.length-new Set(steps.map(p=>p.skill)).size;
    const score=fit+1.2*accentScore/Math.max(1,anchors.length)-.055*repeats-.39*characterError-.31*periodError-.18*drift/Math.max(1,matched)+.045*semantic/steps.length;
    const beats=beatAt(group.end)-beatAt(group.start);
    const pace=Math.min(1,1.75*steps.length/beats);
    ranked.push({score,fit,accentScore,steps,energy:.77*movementEnergy+.23*pace});
  }
  return ranked.sort((a,b)=>b.score-a.score);
}

// Principal visual accent by skill; unannotated user skills retain detected extrema.
export const accentAxis={salute:"pitch",lookDown:"pitch",lookUp:"pitch",lookLeft:"gimbal",lookRight:"gimbal",
  swing:"roll",doubleShoulder:"roll",nodGroove:"pitch",springTurn:"height",bounce:"height",moonGaze:"pitch",
  shoulderPeek:"roll",lowBow:"roll",laughDown:"pitch",laughUp:"pitch",bellyLaugh:"pitch"};

export const stageStyles=[
  {name:"舒缓",amplitude:-5},
  {name:"律动",amplitude:0},
  {name:"强劲",amplitude:5}
];

export function musicAmplitude(intensity,hits,offset=0){
  const mean=hits.reduce((sum,h)=>sum+h[1],0)/Math.max(1,hits.length);
  return Math.round(Math.min(100,Math.max(80,80+14*intensity+.08*mean+offset)));
}

// Bound both wheel inputs and their accumulated travel. The negative half
// reverses the same wheel ratio, including on curved steps.
export function compactTravel(elapsed,seconds,amp,direction,bend){
  if(seconds<=0 || elapsed<=0 || elapsed>=seconds)return {forward:0,turn:0};
  const speed=amp*Math.min(.32,.28/seconds)*Math.sin(2*Math.PI*elapsed/seconds);
  return {forward:direction*speed,turn:bend*.45*speed};
}

// MuJoCo's standing jump lands about half a second after the trigger.
export function jumpOnAccent(steps,group,hits,preferred=[]){
  if(!steps.some(step=>step.skill!=="rest"))return steps;
  const cue=hits.filter(([t,v])=>v>=76 && t-group.start>=1.1 && group.end-t>=.52)
    .sort((a,b)=>jumpWeight(b)-jumpWeight(a))[0];
  if(!cue)return steps;
  function jumpWeight([time,strength]){
    return strength+(preferred.some(t=>Math.abs(t-time)<.085)?25:0);
  }
  const launch=cue[0]-.50,prep=launch-.26,ready=launch+.97;
  const first=steps.filter(step=>step.start<prep-.34),last=steps.filter(step=>step.start>=ready);
  if(!first.length)return steps;
  const rest=start=>({skill:"rest",start,beats:1,amplitude:0,jumpPreparation:true});
  const gap=(last[0]?.start ?? group.end)-ready;
  const resume=gap>=.34?steps.findLast(step=>step.start<ready):null;
  return [...first,rest(prep),
    {skill:"jump",start:launch,beats:1,amplitude:100,jumpCue:cue[0]},
    ...(resume?[{...resume,start:ready,jumpPreparation:true}]:[]),...last];
}

function path(nodes,transition){
  let frontier=[];
  const history=[];
  for(const node of nodes){
    const layer=node.map(option=>{
      const first=option.steps[0].skill,last=option.steps.at(-1).skill;
      const local=option.score;
      let best=-Infinity,parent=-1;
      for(const [j,previous] of frontier.entries()){
        const v=previous.value-transition(previous.last,first)-(previous.last===first ? .16 : 0);
        if(v>best){best=v;parent=j;}
      }
      return {option,last,parent,value:local+(parent<0?0:best)};
    });
    frontier=layer;history.push(layer);
  }
  let index=frontier.reduce((best,v,i)=>v.value>frontier[best].value?i:best,0);
  return history.map((_,i)=>history[history.length-1-i]).map(layer=>{
    const choice=layer[index];index=choice.parent;return choice.option;
  }).reverse();
}

export function planDance(groups,{hits,manual,lines,candidates,peaksFor,beatAt,timeAt,preferred,styleFor,styleOf,transition,chorusAt,amplitudeOffset,grid}){
  const anchors=lines.filter(l=>l.text?.trim()).map(l=>{
    const near=hits.filter(([t])=>Math.abs(t-l.start)<=.1).sort((a,b)=>Math.abs(a[0]-l.start)-Math.abs(b[0]-l.start));
    return {time:near[0]?.[0] ?? l.start};
  });
  const nodes=groups.map(group=>{
    const local=hits.filter(([t])=>t>=group.start && t<group.end);
    const rest=[{score:0,steps:[{skill:"rest",start:group.start,beats:4,amplitude:0}]}];
    if(!local.length)return stageStyles.map(()=>rest);
    const style=styleFor(group,local),chorus=chorusAt((group.start+group.end)/2);
    if(chorus)style.intensity=Math.min(1,.18+.88*style.intensity);
    const options=rankSpan(group,local,manual.filter(([t])=>t>=group.start && t<group.end),candidates,
      peaksFor,beatAt,timeAt,preferred(group),style,styleOf,anchors.filter(a=>a.time>=group.start && a.time<group.end),grid);
    for(const option of options){
      const bpm=option.steps[0].bpm;
      if(bpm){
        const authored=option.steps.reduce((sum,step)=>sum+step.beats,0)*60/bpm;
        option.score-=.14*Math.abs(Math.log2(authored/(group.end-group.start)));
      }
    }
    // Rank by movement energy and cadence first to reserve distinct ranges
    // for each version. Within each range select by musical fit.
    const bestFit=Math.max(0,...options.map(o=>o.fit));
    const bestAccent=Math.max(0,...options.map(o=>o.accentScore));
    const onBeat=options.filter(o=>o.fit>=bestFit-.20 && o.accentScore>=bestAccent-.75);
    const pool=onBeat.length?onBeat:options;
    pool.sort((a,b)=>a.energy-b.energy);
    return stageStyles.map(({amplitude},row)=>{
      if(!pool.length)return rest;
      const first=Math.min(pool.length-1,Math.floor(pool.length*row/3));
      const last=Math.max(first+1,Math.floor(pool.length*(row+1)/3));
      return pool.slice(first,last).sort((a,b)=>b.score-a.score).slice(0,12).map(option=>({
        ...option,
        steps:option.steps.map((step,index)=>{
          const end=option.steps[index+1]?.start ?? group.end;
          const accent=local.filter(([t])=>t>=step.start && t<end);
          const offset=amplitudeOffset+amplitude;
          return {...step,amplitude:musicAmplitude(style.intensity,accent,offset),dynamics:true,offset};
        })
      }));
    });
  });
  if(!nodes.length)return [];
  return stageStyles.map((_,row)=>path(nodes.map(n=>n[row]),transition).map((option,i)=>{
    if(row!==2)return option.steps;
    const group=groups[i],local=hits.filter(([t])=>t>=group.start && t<group.end);
    const {intensity}=styleFor(group,local);
    return intensity>=.55 || chorusAt((group.start+group.end)/2)
      ?jumpOnAccent(option.steps,group,local,anchors.map(a=>a.time)):option.steps;
  }));
}
