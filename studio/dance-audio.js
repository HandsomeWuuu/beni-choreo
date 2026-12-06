import {locateBeatGrid} from "./dance-rhythm.js";
const dbName="beni.dance.music.v1";
async function database() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(dbName,1);
    request.onupgradeneeded=()=>request.result.createObjectStore("songs");
    request.onerror=()=>reject(request.error);request.onsuccess=()=>resolve(request.result);
  });
}
export async function songRecord(key,record) {
  const db=await database();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("songs",record?"readwrite":"readonly"),store=tx.objectStore("songs");
      const req=record?store.put(record,key):store.get(key);
      tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}
export async function listSongs() {
  const db=await database();
  try{
    return await new Promise((resolve,reject)=>{
      const songs=[],tx=db.transaction("songs");
      const request=tx.objectStore("songs").openCursor();
      request.onsuccess=()=>{
        const cursor=request.result;
        if(!cursor)return;
        songs.push({id:cursor.key,title:cursor.value.score.title});
        cursor.continue();
      };
      tx.oncomplete=()=>resolve(songs.sort((a,b)=>a.title.localeCompare(b.title,"zh-CN")));
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}
export function analyze(buffer,title) {
  const rate=buffer.sampleRate,hop=Math.max(1,Math.round(rate*.012));
  const bass=[],attack=[],levels=[];
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const lows=new Float64Array(channels.length);
  let lastLow=0,lastLevel=0,meanBass=0,meanAttack=0;
  const alpha=1-Math.exp(-2*Math.PI*150/rate);
  for(let i=0;i<buffer.length;i+=hop){
    let e=0,b=0;
    const end=Math.min(buffer.length,i+hop);
    for(let ch=0;ch<channels.length;ch++){
      const samples=channels[ch];let low=lows[ch];
      for(let j=i;j<end;j++){
        const x=samples[j];low+=alpha*(x-low);b+=low*low;e+=x*x;
      }
      lows[ch]=low;
    }
    const count=(end-i)*channels.length,l=Math.sqrt(e/count),f=Math.sqrt(b/count);
    const db=Math.max(0,f-lastLow),da=Math.max(0,l-lastLevel);
    bass.push(Math.max(0,db-meanBass*.8));attack.push(Math.max(0,da-meanAttack*.8));levels.push(l);
    meanBass+=.04*(db-meanBass);meanAttack+=.04*(da-meanAttack);lastLow=f;lastLevel=l;
  }
  const sec=hop/rate;
  function peaks(values) {
    const sorted=values.slice().sort((a,b)=>a-b),threshold=Math.max(.0004,sorted[Math.floor(.86*sorted.length)]);
    const result=[];
    for(let i=1;i+1<values.length;i++){
      const v=values[i];
      if(v<threshold || v<values[i-1] || v<=values[i+1])continue;
      const last=result.at(-1);
      if(last && i-last[0]<.16/sec){if(v>last[1])last.splice(0,2,i,v);}
      else result.push([i,v]);
    }
    const max=sorted.at(-1)||1;
    return result.map(([i,v])=>[i*sec,Math.round(100*Math.sqrt(v/max))]);
  }
  const drums=peaks(bass),onsets=peaks(attack);
  let best=0,bpm=120;
  for(let candidate=70;candidate<=175;candidate++){
    const lag=Math.round(60/(candidate*sec));let v=0;
    for(let i=lag;i<bass.length;i++)v+=bass[i]*bass[i-lag];
    if(v>best){best=v;bpm=candidate;}
  }
  const hits=drums.length>=2?drums:onsets;
  // Refine the quantized autocorrelation period using onset pairs near that tempo.
  let periodSum=0,weights=0;
  const estimate=60/bpm;
  for(let i=0;i<hits.length;i++){
    for(let j=i+1;j<hits.length;j++){
      const delta=hits[j][0]-hits[i][0];
      if(delta>4.1*estimate)break;
      const count=Math.round(delta/estimate);
      if(!count || Math.abs(delta/count-estimate)>estimate*.035)continue;
      const weight=Math.min(hits[i][1],hits[j][1])*count;
      periodSum+=delta/count*weight;weights+=weight;
    }
  }
  if(weights)bpm=Math.round(600*weights/periodSum)/10;
  const {beats,downbeat}=locateBeatGrid(buffer.duration,bpm,hits);
  const peak=levels.reduce((a,b)=>Math.max(a,b),.001),wave=[];
  for(let i=0;i<1000;i++){const start=Math.floor(i*levels.length/1000),end=Math.max(start+1,Math.floor((i+1)*levels.length/1000));
    let v=0;for(let j=start;j<end;j++)v=Math.max(v,levels[j]||0);wave.push(Math.round(100*v/peak));}
  const score={title,artist:"本地音轨",bpm,beats,downbeat,drumHits:drums,onsets,wave,sections:[{name:"全曲",start:0}]};
  score.clips=[{id:"source-rest",start:0,move:"rest",amp:0,cycle:4}];
  return score;
}

export function cueMoves(text) {
  const matches=[];
  for(const match of text.matchAll(/左看|向左|看左|右看|向右|看右|上看|向上|抬头|抬頭|下看|向下|低头|低頭|后退|後退|前进|前進|摇摆|搖擺|点头|點頭|转身|轉身/g)){
    const word=match[0];
    matches.push(/左/.test(word)?"lookLeft":/右/.test(word)?"lookRight":/上|抬/.test(word)?"lookUp":/下|低/.test(word)?"lookDown":
      /退/.test(word)?"retreat":/进|進/.test(word)?"advance":/点|點/.test(word)?"nod":/转|轉/.test(word)?"pivot":"sway");
  }
  return matches;
}

export function croppedWav(audio,from,to) {
  const start=Math.max(0,Math.floor(from*audio.sampleRate)),end=Math.min(audio.length,Math.ceil(to*audio.sampleRate));
  const channels=audio.numberOfChannels,bytes=(end-start)*channels*2;
  const buffer=new ArrayBuffer(44+bytes),view=new DataView(buffer);
  const tag=(at,s)=>Array.from(s,(c,i)=>view.setUint8(at+i,c.charCodeAt(0)));
  tag(0,"RIFF");view.setUint32(4,36+bytes,true);tag(8,"WAVE");tag(12,"fmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
  view.setUint32(24,audio.sampleRate,true);view.setUint32(28,audio.sampleRate*channels*2,true);
  view.setUint16(32,channels*2,true);view.setUint16(34,16,true);tag(36,"data");view.setUint32(40,bytes,true);
  const samples=Array.from({length:channels},(_,i)=>audio.getChannelData(i));let offset=44;
  for(let i=start;i<end;i++)for(const channel of samples){
    const v=Math.max(-1,Math.min(1,channel[i]));view.setInt16(offset,Math.round(v*(v<0?32768:32767)),true);offset+=2;
  }
  return new Blob([buffer],{type:"audio/wav"});
}
