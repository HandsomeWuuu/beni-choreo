export function axisCoverageView(groups,esc){
  if(!groups.length)return "";
  const gaps=groups.filter(group=>!group.moves.length);
  if(!gaps.length)return `<div class="axis-coverage axis-coverage-complete"><strong>组合已补齐</strong>
    <span>已覆盖 ${groups.length} / ${groups.length}</span></div>`;
  const multi=groups[0].filter==="多轴";
  const sizes=multi?[4,5,6]:[groups[0].axes.length];
  const items=sizes.map(size=>{
    const missing=gaps.filter(group=>group.axes.length===size);
    const tags=missing.map(group=>`<li>${esc(group.name)}</li>`).join("");
    return multi?`<details class="axis-gap-tier"><summary>${size} 轴 · 缺 ${missing.length} 组</summary>
      ${tags?`<ul>${tags}</ul>`:"<p>该轴数的组合已覆盖。</p>"}</details>`:`<ul>${tags}</ul>`;
  }).join("");
  return `<details class="axis-coverage" open>
    <summary><strong>组合缺口 ${gaps.length} 组</strong><span>已覆盖 ${groups.length-gaps.length} / ${groups.length}</span></summary>
    ${items}
  </details>`;
}
