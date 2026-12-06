import {migrate,saveProject} from "./migration.js";

const status=document.getElementById("migration-status");
function report(text){status.hidden=false;status.textContent=text;}
async function importLibrary(force) {
  try{
    const result=await migrate({force,report});
    if(result){
      const message=result.songs || result.settings
        ? `已迁入 ${result.songs} 条本机音轨，已复制 ${result.settings} 项舞谱、动作库或偏好记录。`
        : "已核对旧作品，当前浏览器没有需要补入的记录。";
      if(force && (result.settings || result.songs)){
        sessionStorage.setItem("beni.choreo.import.notice",message);
        location.reload();
      }else report(result.project?"已从项目作品包载入。"+message:message);
    }
  }catch(error){
    sessionStorage.setItem("beni.choreo.import.deferred","1");
    report("旧作品迁移 · "+error.message);
  }
}

// Libraries and the selected score read preferences when their modules first load.
if(!sessionStorage.getItem("beni.choreo.import.deferred"))await importLibrary(false);
const notice=sessionStorage.getItem("beni.choreo.import.notice");
if(notice){report(notice);sessionStorage.removeItem("beni.choreo.import.notice");}
await import("./app.js?v=axis-library4");
const trigger=document.getElementById("migrate-library");
trigger.disabled=false;
trigger.onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try{await importLibrary(true);}finally{button.disabled=false;}
};

const save=document.getElementById("save-library");
save.disabled=false;
save.onclick=async()=>{
  save.disabled=true;
  try{
    const library=await saveProject();
    report(`已保存作品包 · ${library.songs} 条本机音轨，${library.settings} 项编舞记录。文件位于项目 works/${library.revision}.zip`);
  }catch(error){report("作品包保存失败 · "+error.message);}
  finally{save.disabled=false;save.closest("details").open=false;}
};
