import {SKINS} from "/sim/skins.mjs";
import {dancerSkin,skinNames} from "./dance-skins.js";

export const lyricTools = `<section data-stages="2" class="card workshop-card lyric-tools">
<header><h2>歌词识别</h2><span id="lyric-status" role="status"></span><span id="lyric-elapsed" aria-hidden="true" hidden></span><button id="ws-lyrics">识别选区歌词</button></header>
<details id="lyric-list"><summary>查看与校对歌词</summary><div id="ws-lines"></div></details></section>`;

export const beatTools = `<div data-stages="2" class="timeline-beat-tools"><label>踩点密度<select id="ws-density"><option value="sparse">稀疏</option><option value="detail">稠密</option></select></label><label>每组拍数<select id="ws-stride"><option>8</option><option selected>16</option><option>32</option></select></label>
<button id="ws-detect" title="Beat This! 小节首拍 · SuperFlux 多频段起音">分析选区</button></div>`;

export const preciseBeats = `<details data-stages="2" class="beat-precision"><summary>编辑分组与细拍</summary><div class="workshop-tools"><button id="group-cut" title="在当前游标处分开两个动作组">此处分组</button><button id="group-join" title="移除当前区间的起点">合并前组</button><label>时间（秒）<input id="ws-time" type="number" min="0" step=".001"></label>
<button id="ws-add">添加踩点</button><button id="ws-remove">删除最近踩点</button><button id="ws-shift" title="选中波形上的踩点，输入新秒数后移动">移动游标旁踩点</button></div></details>`;

export const groupControls = `<div class="dance-caption"><strong id="match-group"></strong><span id="group-steps"></span></div>
<div class="group-replace"><label>替换为<select id="ws-library"><option value="">选择动作组或舞段</option></select></label>
<button id="ws-place" disabled>替换当前整组</button></div>`;

export const castTools=`<details class="dance-cast"><summary>舞者设置 · 数量、队形与换装</summary>
<div class="workshop-tools"><label>台数<select id="cast-count">${[1,2,3,4,5,6].map(n=>`<option>${n}</option>`).join("")}</select></label>
<label>队形<select id="cast-formation"><option value="line">横排</option><option value="v">V 形</option><option value="rows">双排</option><option value="facePair">双机面对面</option></select></label>
<label>给哪台换装<select id="cast-member"></select></label>
<label>配件<select id="cast-prop"><option value="none">无</option><option value="halo">光环</option><option value="hat">派对帽</option></select></label></div>
<fieldset class="cast-skins"><legend>机身皮肤</legend>
${SKINS.map(s=>`<label title="${s.name}"><input type="radio" name="cast-skin" value="${s.id}">
<span class="cast-swatch" style="--paint:${s.primary};--accent:${s.accent}"></span>${skinNames[s.id]}</label>`).join("")}</fieldset>
</details>`;

export function bindCast(cast,update) {
  const $=id=>document.getElementById(id);let i=0;
  function render(){
    $("cast-formation").querySelector('[value="facePair"]').disabled=cast.members.length>2;
    $("cast-count").value=cast.members.length;$("cast-formation").value=cast.formation;
    $("cast-member").innerHTML=cast.members.map((_,idx)=>`<option value="${idx}">BENI ${idx+1}</option>`).join("");
    $("cast-member").value=i;document.querySelector(`[name="cast-skin"][value="${dancerSkin(cast.members[i]).id}"]`).checked=true;$("cast-prop").value=cast.members[i].prop;
  }
  function setCount(count){
    while(cast.members.length<count) cast.members.push({skinId:["white","red","blue","purple","green","yellow"][cast.members.length],prop:"none"});
    cast.members.length=count;i=Math.min(i,count-1);
    if(count!==2 && cast.formation==="facePair")cast.formation="line";
  }
  $("cast-count").onchange=e=>{
    setCount(+e.target.value);render();update();
  };
  $("cast-member").onchange=e=>{i=+e.target.value;render();};
  for(const radio of document.querySelectorAll('[name="cast-skin"]')){
    radio.onchange=()=>{cast.members[i].skinId=radio.value;delete cast.members[i].color;update();};
  }
  $("cast-prop").onchange=e=>{cast.members[i].prop=e.target.value;update();};
  $("cast-formation").onchange=e=>{cast.formation=e.target.value;if(cast.formation==="facePair")setCount(2);render();update();};render();
}
