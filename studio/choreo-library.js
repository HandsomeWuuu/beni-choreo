import {groupTemplates,loadBook,skills,templateGroup} from "./motion-studio.js?v=axis-library1";
import {availableSkills} from "./dance-library.js?v=axis-library1";

const categories=[["all","全部"],["basic","基础动作"],["move","同拍动作组"],["preset","内置舞段"],["mine","我的舞段"]];

export function choreoLibraryView(){
  return `<dialog id="choreo-library" aria-labelledby="choreo-library-title">
    <header class="dialog-head"><div><h2 id="choreo-library-title">动作库</h2><p id="choreo-library-target"></p></div>
      <form method="dialog"><button class="icon-button" aria-label="关闭动作库" type="submit">×</button></form></header>
    <div class="choreo-library-tools">
      <input id="choreo-search" type="search" placeholder="搜索动作或舞段" aria-label="搜索动作或舞段" autocomplete="off">
      <div class="choreo-categories" role="group" aria-label="动作分类">${categories.map(([id,label])=>
        `<button type="button" data-library-category="${id}" aria-pressed="${id==="all"}">${label}</button>`).join("")}</div>
    </div>
    <div id="choreo-library-list" class="choreo-library-list" aria-label="匹配的动作"></div>
    <footer class="choreo-library-footer"><a href="#basics">基础动作练习</a><a href="#group-test">独立试跳</a><a href="#sequence">编辑我的舞段</a></footer>
  </dialog>`;
}

function libraryEntries(){
  const singles=availableSkills().map(([skill,move])=>({
    id:"move:"+skill,kind:move.layers?"move":"basic",name:move.name,skill,
    parts:[{skill,beats:4,repeat:1,amplitude:skill==="rest"?0:90}]
  }));
  const presets=groupTemplates.map((_,i)=>({...templateGroup(i),id:"preset:"+i,kind:"preset"}));
  const saved=loadBook().groups.map((group,i)=>({...group,id:"mine:"+i,kind:"mine"}));
  return [...singles,...presets,...saved].filter(entry=>entry.parts.length);
}

export function bindChoreoLibrary(dialog,{esc,target,run}){
  const search=dialog.querySelector("#choreo-search"),list=dialog.querySelector("#choreo-library-list");
  let active="all",entries=[];
  function render(){
    const filter=search.value.trim().toLocaleLowerCase();
    const matching=entries.filter(entry=>(active==="all" || entry.kind===active) &&
      [entry.name,...entry.parts.map(part=>skills[part.skill].name)].some(name=>name.toLocaleLowerCase().includes(filter)));
    list.innerHTML=matching.map(entry=>{
      const names=entry.parts.map(part=>skills[part.skill].name);
      const count=entry.parts.reduce((n,part)=>n+part.repeat,0);
      const move=entry.skill && skills[entry.skill];
      const fixed=entry.parts.some(({skill})=>skills[skill].command || skills[skill].jumpPhase);
      const mode=entry.parts.some(part=>skills[part.skill].simulationOnly)?"仅仿真":
        fixed?"含固件动作":entry.parts.some(part=>skills[part.skill].mix.forward)?"含走位":"";
      const detail=entry.skill?(move.hint || ""):names.join(" → ");
      return `<article class="choreo-library-item"><div><strong>${esc(entry.name)}</strong>
        ${mode?`<small class="choreo-action-mode">${mode}</small>`:""}
        ${detail?`<p title="${esc(detail)}">${esc(detail)}</p>`:""}</div>
        <div class="choreo-item-actions">${!entry.skill?`<small>${count} 步</small>`:""}
        <button type="button" data-library-key="${entry.id}" data-library-action="preview" aria-label="试跳 ${esc(entry.name)}">试跳</button>
        <button type="button" class="primary" data-library-key="${entry.id}" data-library-action="apply" aria-label="${entry.skill?"替换这一步为":"整组采用"} ${esc(entry.name)}">${entry.skill?"用到这一步":"用到这一组"}</button></div></article>`;
    }).join("") || `<p class="choreo-library-empty">${filter?"没有找到匹配的动作":"这类动作库还没有内容"}</p>`;
  }
  search.oninput=render;
  dialog.onclick=event=>{
    const tab=event.target.closest("[data-library-category]");
    if(tab){
      active=tab.dataset.libraryCategory;
      for(const button of dialog.querySelectorAll("[data-library-category]"))
        button.setAttribute("aria-pressed",String(button===tab));
      list.scrollTop=0;render();return;
    }
    const button=event.target.closest("[data-library-action]");
    if(!button)return;
    const entry=entries.find(item=>item.id===button.dataset.libraryKey);
    if(entry)run(entry,button.dataset.libraryAction);
  };
  return {
    open(){
      if(dialog.open)return;
      entries=libraryEntries();
      dialog.querySelector("#choreo-library-target").textContent=target();
      render();dialog.showModal();
    }
  };
}
