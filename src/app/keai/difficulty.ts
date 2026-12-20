export type Tier=10|100;
export type Progress={level:number;streak:number;struggle:number};
export const BANDS=[[1,3],[4,7],[8,10],[11,29],[30,69],[70,100]] as const;
export function initialProgress(tier:Tier):Progress{return {level:tier===10?0:3,streak:0,struggle:0}}
export function advanceProgress(p:Progress,tier:Tier,independent:boolean):Progress{
  const floor=tier===100?3:0;
  if(independent){const streak=p.streak+1;return streak>=4?{level:Math.min(5,p.level+1),streak:0,struggle:0}:{...p,streak,struggle:0}}
  const struggle=p.struggle+1;return struggle>=2?{level:Math.max(floor,p.level-1),streak:0,struggle:0}:{...p,streak:0,struggle};
}
export function units(n:number,grouped:boolean):number[]{
  return grouped?[...Array(Math.floor(n/10)).fill(10),...Array(n%10).fill(1)]:Array(n).fill(1);
}
export function totalUnits(items:number[],indices:number[]){return indices.reduce((sum,i)=>sum+(items[i]||0),0)}

// Independent teaching limits: listening is not place-value practice.
export const GAME_BANDS: Record<string, readonly (readonly [number,number])[]> = {
  rhythm:[[1,3],[4,5],[5,6],[6,8],[8,10],[10,12]],
  frames:[[1,3],[4,5],[6,10],[11,15],[16,20],[16,20]],
  compare:[[1,3],[4,5],[6,10],[11,20],[21,50],[51,100]],
  bonds:[[1,3],[4,5],[6,10],[11,15],[16,20],[16,20]],
  pattern:[[1,2],[1,3],[1,3],[1,4],[1,5],[1,6]],
  shape:[[3,4],[3,4],[3,5],[3,6],[3,6],[3,6]],
  measure:[[1,3],[1,5],[1,8],[1,10],[1,15],[1,20]],
  classify:[[1,2],[1,2],[1,3],[1,4],[1,4],[1,4]],
  balance:[[1,3],[1,5],[1,10],[1,15],[1,20],[1,20]],
  area:[[1,4],[1,6],[1,10],[1,20],[1,50],[1,100]],
};
export function gameBand(game:string,level:number){return (GAME_BANDS[game]||BANDS)[Math.max(0,Math.min(5,level))]}
export function gameLimit(game:string){return gameBand(game,6)[1]}
export function gameRange(game:string,tier:Tier,adaptive:boolean,level:number):readonly [number,number]{
  if(adaptive)return gameBand(game,level);
  const max=Math.min(tier,gameLimit(game));
  const specialist=["rhythm","frames","bonds","pattern","shape","measure","classify","balance","area"].includes(game);
  const min=game==="shape"?3:(tier===100&&max>10&&!specialist?11:1);
  return [min,max];
}
export function rhythmOffsets(n:number,grouped:boolean){return Array.from({length:n},(_,i)=>i*550+(grouped?Math.floor(i/3)*350:0))}
