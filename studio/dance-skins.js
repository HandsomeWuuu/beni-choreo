import {SKINS, getSkin} from "/sim/skins.mjs";

export const skinNames={white:"极地白",black:"曜石黑",red:"熔岩红",blue:"海洋蓝",
  green:"霓虹绿",yellow:"赛车橙",purple:"宇宙紫",camo:"沙漠迷彩"};

const legacyPalette={"#ffffff":"white","#ffbfa1":"red","#a4d9ff":"blue",
  "#dbbbff":"purple","#c9ec9c":"green","#fff2a8":"yellow"};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));

export function dancerSkin(member){
  if(member.skinId)return getSkin(member.skinId);
  const color=member.color?.toLowerCase();
  if(!/^#[0-9a-f]{6}$/.test(color))return SKINS[0];
  if(legacyPalette[color])return getSkin(legacyPalette[color]);
  const target=rgb(color);
  const distance=skin=>rgb(skin.primary).reduce((sum,v,i)=>sum+(v-target[i])**2,0);
  return SKINS.reduce((best,skin)=>distance(skin)<distance(best)?skin:best);
}
