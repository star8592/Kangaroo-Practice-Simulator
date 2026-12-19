export type Tier=10|100;
export type Progress={level:number;streak:number;struggle:number};
export const BANDS=[[1,3],[4,7],[8,10],[11,29],[30,69],[70,100]] as const;
export function initialProgress(tier:Tier):Progress{return {level:tier===10?1:3,streak:0,struggle:0}}
export function advanceProgress(p:Progress,tier:Tier,independent:boolean):Progress{
  const floor=tier===100?3:0;
  if(independent){const streak=p.streak+1;return streak>=4?{level:Math.min(5,p.level+1),streak:0,struggle:0}:{...p,streak,struggle:0}}
  const struggle=p.struggle+1;return struggle>=2?{level:Math.max(floor,p.level-1),streak:0,struggle:0}:{...p,streak:0,struggle};
}
export function units(n:number,grouped:boolean):number[]{
  return grouped?[...Array(Math.floor(n/10)).fill(10),...Array(n%10).fill(1)]:Array(n).fill(1);
}
export function totalUnits(items:number[],indices:number[]){return indices.reduce((sum,i)=>sum+(items[i]||0),0)}
