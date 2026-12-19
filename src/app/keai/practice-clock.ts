export const EYE_BREAK_MS=30*60*1000;
export function advancePracticeClock(previous:number,delta:number,active:boolean){
  const elapsed=Math.max(0,previous)+(active?Math.max(0,delta):0);
  return {elapsed,reminder:elapsed>=EYE_BREAK_MS};
}
export function formatPracticeTime(ms:number){const secs=Math.floor(ms/1000);return Math.floor(secs/60).toString().padStart(2,"0")+":"+(secs%60).toString().padStart(2,"0")}
