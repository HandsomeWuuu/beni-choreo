// A lyric line starts a new count. A nearby detected hit gives its musical
// timestamp; with no nearby hit the transcription's onset stands on its own.
export function phraseSections(from,to,lines,hits,stride,bpm){
  const tolerance=Math.min(.1,60/bpm*.22);
  const starts=[{start:from,strength:0}];
  for(const line of [...lines].sort((a,b)=>a.start-b.start)){
    if(!line.text?.trim() || line.start<from-.001 || line.start>=to)continue;
    let time=line.start,strength=0,distance=Infinity;
    for(const [t,v] of hits){
      if(t<from || t<line.start-tolerance)continue;
      if(t>=to || t>line.start+tolerance)break;
      const d=Math.abs(t-line.start);
      if(d<distance){time=t;strength=v;distance=d;}
    }
    if(to-time<.055)continue;
    if(time-starts.at(-1).start<.055)Object.assign(starts.at(-1),{line,strength});
    else starts.push({start:time,line,strength});
  }
  return starts.map((phrase,i)=>{
    const end=starts[i+1]?.start ?? to;
    const inside=hits.filter(([t])=>t>phrase.start+.055 && t<end-.12);
    const bars=inside.filter((_,j)=>(j+1)%stride===0).map(([t])=>t);
    return {...phrase,end,boundaries:[phrase.start,...bars,end]};
  });
}
