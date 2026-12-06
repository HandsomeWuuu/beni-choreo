const source = "http://127.0.0.1:8765";
const marker = "beni.choreo.import.v1";

function result(request) {
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

function next(port, ms=60000) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("读取旧作品超时，请重试")),ms);
    port.onmessage=({data})=>{
      clearTimeout(timer);
      if(data.error)reject(Error(data.error));
      else resolve(data);
    };
    port.onmessageerror=()=>{clearTimeout(timer);reject(Error("浏览器未能读取音频，请重试"));};
  });
}

function connect(frame, port) {
  return new Promise((resolve,reject)=>{
    function finish(error) {
      clearTimeout(timer);
      window.removeEventListener("message",ready);
      if(error)reject(error);else resolve();
    }
    function ready(event) {
      if(event.origin!==source || event.source!==frame.contentWindow || event.data!=="beni-choreo.source.v1")return;
      event.source.postMessage("beni-choreo.read.v1",source,[port]);
      finish();
    }
    const timer=setTimeout(()=>finish(Error("请先在同一浏览器打开旧控制台，再点「迁入旧作品」")),3500);
    window.addEventListener("message",ready);
    frame.hidden=true;
    frame.src=source+"/assets/choreo-transfer.html";
    document.body.append(frame);
  });
}

async function addSong(db, id, record) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("songs","readwrite"), store=tx.objectStore("songs");
    const lookup=store.getKey(id);
    let added=false;
    lookup.onsuccess=()=>{
      if(lookup.result===undefined){store.add(record,id);added=true;}
    };
    tx.oncomplete=()=>resolve(added);
    tx.onabort=()=>reject(tx.error);
  });
}

// Keep edits made in the new studio. Compose the two libraries if both have custom entries.
function mergeSetting(key, incoming, previous) {
  if(previous===null)return incoming;
  if(previous===incoming)return previous;
  if(key==="beni.motion.groups.v1"){
    const old=JSON.parse(incoming),current=JSON.parse(previous);
    const seen=new Set(current.groups.map(item=>JSON.stringify(item)));
    for(const group of old.groups){
      const value=JSON.stringify(group);
      if(!seen.has(value)){current.groups.push(group);seen.add(value);}
    }
    return JSON.stringify(current);
  }
  if(key==="beni.dance.composites.v1")return JSON.stringify({...JSON.parse(incoming),...JSON.parse(previous)});
  return previous;
}

async function database() {
  const request=indexedDB.open("beni.dance.music.v1",1);
  request.onupgradeneeded=()=>request.result.createObjectStore("songs");
  return result(request);
}

async function importRecords(db,settings,ids,report,readSong){
  let songs=0;
  for(const [i,id] of ids.entries()){
    if(await result(db.transaction("songs").objectStore("songs").getKey(id))!==undefined)continue;
    report(`正在复制本机音频 ${i+1} / ${ids.length}`);
    const record=await readSong(id,i);
    if(await addSong(db,id,record))songs++;
  }
  const changes=[];
  try{
    for(const [key,value] of settings){
      const previous=localStorage.getItem(key);
      const merged=mergeSetting(key,value,previous);
      if(previous===merged)continue;
      localStorage.setItem(key,merged);
      changes.push([key,previous]);
    }
    localStorage.setItem(marker,JSON.stringify({songs,settings:changes.length,time:Date.now()}));
  }catch(error){
    for(const [key,value] of changes.reverse()){
      if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
    }
    throw error;
  }
  return {songs,settings:changes.length};
}

async function copyLibrary(report) {
  const channel=new MessageChannel(),frame=document.createElement("iframe");
  let db;
  try{
    await connect(frame,channel.port2);
    const {settings,ids,version}=await next(channel.port1);
    if(version!==1 || !Array.isArray(settings) || !Array.isArray(ids))throw Error("旧作品格式无法读取");
    db=await database();
    return await importRecords(db,settings,ids,report,async id=>{
      const reply=next(channel.port1);
      channel.port1.postMessage({id});
      const row=await reply;
      if(row.id!==id || !(row.audio instanceof ArrayBuffer))throw Error("旧作品的音频无效");
      const file=new File([row.audio],row.name,{type:row.type,lastModified:row.lastModified});
      return {...row.fields,file};
    });
  }finally{channel.port1.close();channel.port2.close();db?.close();frame.remove();}
}

async function readProject(report) {
  const response=await fetch("/api/works",{cache:"no-store"});
  if(!response.ok)throw Error("读取项目作品包失败");
  const project=await response.json();
  if(!project.revision)return null;
  const db=await database();
  try{
    return await importRecords(db,project.settings,project.songs.map(song=>song.id),report,async (_,i)=>{
      const song=project.songs[i];
      const response=await fetch(`/api/works/${project.revision}/${i}`);
      if(!response.ok)throw Error("作品包音频读取失败");
      const blob=await response.blob();
      if(blob.size!==song.size)throw Error("作品包音频不完整");
      return {...song.fields,file:new File([blob],song.name,{type:song.type,lastModified:song.lastModified})};
    });
  }finally{db.close();}
}

const fixedKeys=new Set(["beni.dance.activeSong","beni.dance.composites.v1","beni.motion.groups.v1",
  "beni.rehearsal.amplitude.v1","beni.dance.zuixuan.edits.v1","beni.dance.zuixuan.edits.v1.project"]);

export async function saveProject() {
  const settings=Object.keys(localStorage).filter(key=>fixedKeys.has(key) || /^beni\.dance\.song\.[\w.-]+$/.test(key))
    .sort().map(key=>[key,localStorage.getItem(key)]);
  const db=await database();
  try{
    const tx=db.transaction("songs"),store=tx.objectStore("songs");
    const [ids,records]=await Promise.all([result(store.getAllKeys()),result(store.getAll())]);
    const songs=records.map(({file,...fields},i)=>({id:ids[i],fields,name:file.name,
      type:file.type,lastModified:file.lastModified,size:file.size}));
    const body=new FormData();
    body.append("library",new Blob([JSON.stringify({version:1,songs,settings})],{type:"application/json"}),"library.json");
    records.forEach(({file},i)=>body.append("audio-"+i,file,"audio"));
    const response=await fetch("/api/works",{method:"POST",headers:{"X-Beni-Panel":"1"},body});
    const saved=await response.json();
    if(!response.ok)throw Error(saved.error || "保存作品包失败");
    return {revision:saved.revision,songs:songs.length,settings:settings.length};
  }finally{db.close();}
}

export async function migrate({force=false,report}) {
  const copy=async()=>{
    if(!force){
      if(localStorage.getItem(marker))return null;
      const saved=await readProject(report);
      if(saved)return {...saved,project:true};
    }
    return copyLibrary(report);
  };
  return navigator.locks?navigator.locks.request("beni-choreo-migration",copy):copy();
}
