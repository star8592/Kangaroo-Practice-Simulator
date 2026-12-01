// Evidence-only draft: no inference of fluency or mastery from a composite score.
type Row={sentence_id:string;attempt_id:string;sentence:string;score:number|null;result_json:unknown};
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const score=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=100?x:null;
const safe=(x:unknown,max=60)=>typeof x==="string"?[...x].filter(ch=>ch!=="<"&&ch!==">"&&ch.charCodeAt(0)>=32&&ch.charCodeAt(0)!==127).join("").trim().slice(0,max):"";
const rate=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)&&x>=0?x:null;
export function buildTeacherReview(required:number,rows:Row[]){
 const items=rows.map(r=>{
  const result=obj(r.result_json),diff=obj(result.differences);
  const errors=Array.isArray(diff.errors)?diff.errors.map(obj):[];
  const words=[...new Set([...errors.map(e=>safe(e.word)),...(Array.isArray(diff.words_with_errors)?diff.words_with_errors.map(safe):[])].filter(Boolean))].slice(0,15);
  const wer=rate(diff.word_error_rate),per=rate(diff.phoneme_error_rate);
  const transcript=safe(result.transcribe,350)||null;
  const phoneme_evidence=errors.flatMap(e=>{
   const word=safe(e.word);
   if(!word||!Array.isArray(e.phones))return [];
   const phones=e.phones.map(obj).map(p=>({expected:safe(p.expected,24)||null,heard:safe(p.heard,24)||null,confidence:typeof p.confidence==="number"&&p.confidence>=0&&p.confidence<=1?p.confidence:null})).filter(p=>p.expected||p.heard).slice(0,12);
   return phones.length?[{word,phones}]:[];
  }).slice(0,15);
  const needs_transcript_review=wer!==null&&wer>0&&words.length===0;
  return {attempt_id:r.attempt_id,sentence:r.sentence,score:score(r.score),suspected_words:words,
   transcript,word_error_rate:wer,phoneme_error_rate:per,phoneme_evidence,needs_transcript_review,
   has_word_evidence:Array.isArray(diff.errors)||Array.isArray(diff.words_with_errors)};
 });
 const valid=items.flatMap(i=>i.score===null?[]:[i.score]);
 const average=valid.length?Math.round(valid.reduce((a,b)=>a+b,0)/valid.length*10)/10:null;
 const words=[...new Set(items.flatMap(i=>i.suspected_words))].slice(0,5);
 const transcriptReview=items.filter(i=>i.needs_transcript_review).length;
 const coverage=items.length+" / "+required;
 const draft=items.length?("本次已练习 "+coverage+" 句。"+(average===null?"":"最新有效录音平均参考分 "+average+" 分。")+
  (words.length?"建议回听并重点练习 "+words.join("、")+"（疑似发音问题，需核实）。":"")+
  (transcriptReview?"另有 "+transcriptReview+" 句识别文本存在差异，但没有定位具体词，请回听核实。":"")+
  "继续坚持练习，每一次尝试都是进步！").slice(0,480):"";
 return {required,practiced:items.length,average,items,draft,fluency_status:"待回听核实",mastery_status:"本次练习覆盖率不等于知识掌握程度",needs_review:true};
}
