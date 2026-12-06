import {groupTemplates,loadBook,skills,templateGroup} from "./motion-studio.js?v=axis-library4";
import {actionAxes,actionCatalogGroups,actionCombinationGroups,actionFamilies,availableSkills,flipSkills} from "./dance-library.js?v=axis-library4";
import {axisCoverageView} from "./axis-catalog.js?v=axis-library4";

const categories=[["all","全部"],["basic","基础动作"],["move","同拍动作组"],["preset","内置舞段"],["mine","我的舞段"]];

export function choreoLibraryView(){
  return `<dialog id="choreo-library" aria-labelledby="choreo-library-title">
    <header class="dialog-head"><div><h2 id="choreo-library-title">动作库</h2><p id="choreo-library-target"></p></div>
      <form method="dialog"><button class="icon-button" aria-label="关闭动作库" type="submit">×</button></form></header>
    <div class="choreo-library-tools">
      <input id="choreo-search" type="search" placeholder="搜索动作、舞段或运动轴" aria-label="搜索动作、舞段或运动轴" autocomplete="off">
      <div class="choreo-categories" role="group" aria-label="动作分类">${categories.map(([id,label])=>
        `<button type="button" data-library-category="${id}" aria-pressed="${id==="all"}">${label}</button>`).join("")}</div>
    </div>
    <div id="choreo-library-list" class="choreo-library-list" aria-label="匹配的动作"></div>
    <footer class="choreo-library-footer"><a href="#basics">基础动作练习</a><a href="#group-test">独立试跳</a><a href="#sequence">编辑我的舞段</a></footer>
  </dialog>`;
}

function libraryEntries(){
  const singles=availableSkills().map(([skill,move])=>({
    id:"move:"+skill,kind:move.layers || flipSkills.includes(skill)?"move":"basic",name:move.name,skill,
    parts:[{skill,beats:4,repeat:1,amplitude:skill==="rest"?0:90}]
  }));
  const presets=groupTemplates.map((_,i)=>({...templateGroup(i),id:"preset:"+i,kind:"preset"}));
  const saved=loadBook().groups.map((group,i)=>({...group,id:"mine:"+i,kind:"mine"}));
  return [...singles,...presets,...saved].filter(entry=>entry.parts.length);
}

export function bindChoreoLibrary(dialog,{esc,target,run}){
  const search=dialog.querySelector("#choreo-search"),list=dialog.querySelector("#choreo-library-list");
  let active="all",entries=[];
  function action(entry){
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
  }
  function render(){
    const terms=search.value.trim().toLowerCase().split(/[\s+＋]+/).filter(Boolean);
    const matching=entries.filter(entry=>{
      if(active!=="all" && entry.kind!==active)return false;
      const names=entry.parts.flatMap(({skill})=>[skills[skill].name,...Object.keys(skills[skill].mix).map(axis=>actionAxes[axis])]);
      const text=[entry.name,...names].join(" ").toLowerCase();
      return terms.every(term=>text.includes(term));
    });
    const empty=`<p class="choreo-library-empty">${terms.length?"没有找到匹配的动作":"这类动作库还没有内容"}</p>`;
    if(active!=="all" && active!=="move"){list.innerHTML=matching.map(action).join("") || empty;return;}
    const combinations=actionCombinationGroups(),catalog=actionCatalogGroups(combinations);
    const entriesBySkill=new Map(matching.filter(entry=>entry.kind==="move").map(entry=>[entry.skill,entry]));
    function family(name,count,body){
      if(!count && terms.length)return "";
      return `<details class="catalog-family" data-library-family="${esc(name)}" ${terms.length?"open":'name="library-family"'}>
        <summary><strong>${esc(name)}</strong><span>${count} ${name.endsWith("舞段")?"个舞段":"个动作"}</span></summary>
        <div class="catalog-family-body">${body}</div>
      </details>`;
    }
    const moves=actionFamilies.map(name=>{
      const subgroups=catalog.filter(group=>group.filter===name).map(group=>({
        ...group,items:group.moves.map(([id])=>entriesBySkill.get(id)).filter(Boolean)
      })).filter(group=>group.items.length);
      const coverage=terms.length?"":axisCoverageView(combinations.filter(group=>group.filter===name),esc);
      const sections=subgroups.map(group=>`<section class="library-axis-group">
        <h3>${esc(group.name)}<small>${group.items.length} 个</small></h3>${group.items.map(action).join("")}</section>`).join("");
      const count=subgroups.reduce((total,group)=>total+group.items.length,0);
      return count || coverage?family(name,count,coverage+(sections || empty)):"";
    }).join("");
    const other=Object.fromEntries(categories.slice(1).filter(([id])=>id!=="move").map(([id,name])=>{
      const items=matching.filter(entry=>entry.kind===id);
      return [id,items.length?family(name,items.length,items.map(action).join("")):""];
    }));
    list.innerHTML=(active==="move"?moves:other.basic+moves+other.preset+other.mine) || empty;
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
