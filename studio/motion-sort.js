// Keep the score unchanged until release. The insertion marker uses the actual row
// bounds, including rows revealed while scrolling a longer sequence.
export function bindStepSorting(list,move) {
  let drag=null,frame=0;
  function clear(){
    cancelAnimationFrame(frame);
    if(drag){
      drag.row.classList.remove("dragging");
      drag.marker?.removeAttribute("data-drop");
    }
    drag=null;
  }
  function locate(scroll){
    const box=list.getBoundingClientRect();
    const {x,y}=drag;
    drag.marker?.removeAttribute("data-drop");
    drag.slot=null;
    if(x<box.left || x>box.right || y<box.top-12 || y>box.bottom+12)return;
    if(scroll){
      const edge=28;
      if(y<box.top+edge)list.scrollTop-=8;
      else if(y>box.bottom-edge)list.scrollTop+=8;
    }
    const rows=[...list.children];
    const next=rows.findIndex(row=>{
      const r=row.getBoundingClientRect();
      return y<r.top+r.height/2;
    });
    drag.slot=next<0?rows.length:next;
    drag.marker=rows[next<0?rows.length-1:next];
    drag.marker.dataset.drop=next<0?"after":"before";
  }
  function update(){
    if(!drag || !list.isConnected || !drag.row.isConnected){clear();return;}
    locate(true);
    frame=requestAnimationFrame(update);
  }
  list.onpointerdown=e=>{
    const row=e.target.closest("[data-part]");
    if(!row || !e.isPrimary || e.button!==0 || (e.pointerType!=="mouse" && !e.target.closest(".motion-grip")))return;
    drag={row,id:e.pointerId,startY:e.clientY,active:false};
  };
  list.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId)return;
    drag.x=e.clientX;drag.y=e.clientY;
    if(!drag.active && Math.abs(drag.y-drag.startY)>=4){
      drag.active=true;list.setPointerCapture(e.pointerId);
      drag.row.classList.add("dragging");update();
    }
  };
  list.onpointerleave=()=>{if(!drag?.active)clear();};
  list.onpointerup=e=>{
    if(!drag || drag.id!==e.pointerId)return;
    if(!drag.active){clear();return;}
    drag.x=e.clientX;drag.y=e.clientY;locate(false);
    const from=Number(drag.row.dataset.part), slot=drag.slot;
    clear();
    if(slot!==null)move(from,slot>from?slot-1:slot);
  };
  list.onpointercancel=clear;
  list.onlostpointercapture=e=>{
    if(e.target===list && e.pointerId===drag?.id)clear();
  };
  list.addEventListener("keydown",e=>{
    if(e.key==="Escape" && drag){
      if(list.hasPointerCapture(drag.id))list.releasePointerCapture(drag.id);
      clear();
    }
  });
}
