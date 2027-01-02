/** Fixed commercial scope for the Wuhan 2027 middle-school speaking exam.
 *  Existing exam item ledger is the sole entitlement authority.
 *  No link, browser flag, or successful checkout alone grants paid access.
 */
export const WUHAN_EXAM_PRODUCT_ID="wuhan_2027_speaking_buyout_v1";
export const WUHAN_EXAM_CONTENT_ID="english-speaking:wuhan-2027";
export const WUHAN_EXAM_PRICE_MINOR=3990;
export const WUHAN_EXAM_TITLE="武汉2027中考英语听说机考模拟软件";
export const WUHAN_EXAM_PAGE="/assessments/english-speaking/wuhan/2027";
export const WUHAN_EXAM_BUY_PAGE="/assessments/english-speaking/wuhan-buyout";
export const WUHAN_EXAM_SIMULATOR="/english/pronunciation/app/exam-simulator?paper=wuhan-2027&mode=simulation&edition=city&version=W2";
export const WUHAN_FREE_FULL_PAPER="WH01";
export const WUHAN_FREE_FULL_SIMULATOR=WUHAN_EXAM_SIMULATOR+"&set="+WUHAN_FREE_FULL_PAPER+"&access=full-trial";

/** Separate, explicit rollout switch. It does not create a paid entitlement. */
export function wuhanFullTrialEnabled(env:Readonly<Record<string,string|undefined>>=process.env):boolean {
  return env.SOCTHINK_WUHAN_FULL_TRIAL_ENABLED==="1";
}

/** Only the exact fixed WH01 simulation may bypass the paid entitlement gate. */
export function isWuhanFreeFullEntry(uri:string,env:Readonly<Record<string,string|undefined>>=process.env):boolean {
  if(!wuhanFullTrialEnabled(env))return false;
  try {
    const expected=new URL(WUHAN_FREE_FULL_SIMULATOR,"https://socthink.cn");
    const actual=new URL(uri,"https://socthink.cn");
    if(actual.origin!==expected.origin||actual.pathname!==expected.pathname||actual.hash||actual.username||actual.password)return false;
    if(Array.from(actual.searchParams).length!==Array.from(expected.searchParams).length)return false;
    return Array.from(expected.searchParams).every(([key,value])=>
      actual.searchParams.getAll(key).length===1&&actual.searchParams.get(key)===value);
  }catch{return false;}
}
export function isWuhanExamItem(kind:unknown,contentId:unknown):boolean {
  return kind==="exam" && contentId===WUHAN_EXAM_CONTENT_ID;
}
export function isWuhanExamReserved(productId:unknown,contentId:unknown):boolean {
  return productId===WUHAN_EXAM_PRODUCT_ID || contentId===WUHAN_EXAM_CONTENT_ID;
}
export function wuhanExamDeliveryEnforced(env:Readonly<Record<string,string|undefined>>=process.env):boolean {
  return env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED==="1";
}
export type WuhanProductRow={
  id?:unknown;product_kind:unknown;content_kind:unknown;content_id:unknown;
  amount_minor:unknown;currency:unknown;title_zh:unknown;
  rights_approved:unknown;delivery_verified:unknown;access_restricted:unknown;
};
export function wuhanProductSaleReady(id:unknown,p:WuhanProductRow,env:Readonly<Record<string,string|undefined>>=process.env):boolean {
  // Wuhan has its own rollout switch. Do not turn on the global item-sale
  // switch here: that would also expose every other approved resource SKU.
  return wuhanExamDeliveryEnforced(env) &&
    id===WUHAN_EXAM_PRODUCT_ID && p.product_kind==="item" &&
    isWuhanExamItem(p.content_kind,p.content_id) &&
    Number(p.amount_minor)===WUHAN_EXAM_PRICE_MINOR && p.currency==="CNY" &&
    p.title_zh===WUHAN_EXAM_TITLE && p.rights_approved===true &&
    p.delivery_verified===true && p.access_restricted===true;
}

/** Official schedule is not fixed yet; set the exclusive ISO timestamp once announced. */
export function wuhanInventoryCycleOpen(env:Readonly<Record<string,string|undefined>>=process.env, now=Date.now()):boolean {
  const end=env.SOCTHINK_WUHAN_2027_CARD_ACCESS_END?.trim();
  if(!end)return true;
  const timestamp=Date.parse(end);
  return Number.isFinite(timestamp)&&now<timestamp;
}
