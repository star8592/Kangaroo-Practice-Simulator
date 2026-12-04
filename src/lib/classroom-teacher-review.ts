// Evidence-only draft: no inference of fluency or mastery from a composite score.
type Row={sentence_id:string;attempt_id:string;sentence:string;score:number|null;result_json:unknown};
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const score=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=100?x:null;
const safe=(x:unknown,max=60)=>typeof x==="string"?[...x].filter(ch=>ch!=="<"&&ch!==">"&&ch.charCodeAt(0)>=32&&ch.charCodeAt(0)!==127).join("").trim().slice(0,max):"";
const rate=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)&&x>=0?x:null;
export function readSpeechTiming(value:unknown){
 const t=obj(value),valid=(n:unknown,max:number):n is number=>typeof n==="number"&&Number.isInteger(n)&&n>=0&&n<=max;
 if(t.status!=="available"||t.basis!=="silero_vad_v1"||!valid(t.duration_ms,90000)||t.duration_ms<250||!valid(t.speech_ms,t.duration_ms)||t.speech_ms===0||!valid(t.internal_pause_count,600)||!valid(t.longest_internal_pause_ms,t.duration_ms-t.speech_ms)||(t.internal_pause_count===0)!==(t.longest_internal_pause_ms===0))return null;
 return {basis:"silero_vad_v1",duration_ms:t.duration_ms,speech_ms:t.speech_ms,speech_activity_percent:Math.round(t.speech_ms*100/t.duration_ms),internal_pause_count:t.internal_pause_count,longest_internal_pause_ms:t.longest_internal_pause_ms};
}
export function buildTeacherReview(required:number,rows:Row[]){
 const items=rows.map(r=>{
  const result=obj(r.result_json),diff=obj(result.differences);
  const errors=Array.isArray(diff.errors)?diff.errors.map(obj):[];
  const reference=new Set((r.sentence.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)||[]).map(w=>w.toLowerCase().replace(/’/g,"'")));
  const belongs=(word:string)=>reference.has(word.toLowerCase().replace(/’/g,"'"));
  const words=[...new Set([...errors.map(e=>safe(e.word)),...(Array.isArray(diff.words_with_errors)?diff.words_with_errors.map(w=>safe(w)):[])].filter(belongs))].slice(0,15);
  const wer=rate(diff.word_error_rate),per=rate(diff.phoneme_error_rate);
  const transcript=safe(result.transcribe,350)||null;
  const phoneme_evidence=errors.flatMap(e=>{
   const word=safe(e.word);
   if(!belongs(word)||!Array.isArray(e.phones))return [];
   const phones=e.phones.map(obj).map(p=>({expected:safe(p.expected,24)||null,heard:safe(p.heard,24)||null,confidence:typeof p.confidence==="number"&&p.confidence>=0&&p.confidence<=1?p.confidence:null})).filter(p=>p.expected||p.heard).slice(0,12);
   return phones.length?[{word,phones}]:[];
  }).slice(0,15);
  const needs_transcript_review=wer!==null&&wer>0&&words.length===0;
  return {attempt_id:r.attempt_id,sentence:r.sentence,score:score(r.score),suspected_words:words,
   transcript,word_error_rate:wer,phoneme_error_rate:per,phoneme_evidence,needs_transcript_review,speech_timing:readSpeechTiming(result.speech_timing),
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
 const timingCoverage=items.filter(i=>i.speech_timing!==null).length;
 return {required,practiced:items.length,average,items,draft,timing_coverage:timingCoverage,fluency_status:timingCoverage?"已有 "+timingCoverage+" 句录音的停顿证据，整体流利度仍需核实":"待回听核实",mastery_status:"本次练习覆盖率不等于知识掌握程度",needs_review:true};
}

/** Candidate review list from latest recorded evidence in distinct classroom tasks.
 * No inference of mastery, no automatic penalty, no raw ASR text from unrelated tasks. */
export function buildWeakWordCandidates(rows:Array<{assignment_id:string;sentence_id:string;sentence:string;result_json:unknown}>){
 const seen=new Set<string>(),words=new Map<string,{word:string;assignments:Set<string>;contexts:number}>();
 for(const row of rows){
  const context=row.assignment_id+":"+row.sentence_id;
  if(seen.has(context))continue;seen.add(context);
  const ref=new Set((row.sentence.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)||[]).map(w=>w.toLowerCase().replace(/’/g,"'")));
  const d=obj(obj(row.result_json).differences);
  const raw=[...(Array.isArray(d.errors)?d.errors.map(e=>obj(e).word):[]),...(Array.isArray(d.words_with_errors)?d.words_with_errors:[])];
  const matched=new Set(raw.map(w=>safe(w).toLowerCase().replace(/’/g,"'")).filter(w=>ref.has(w)));
  for(const word of matched){const value=words.get(word)||{word,assignments:new Set<string>(),contexts:0};value.assignments.add(row.assignment_id);value.contexts++;words.set(word,value);}
 }
 return [...words.values()].map(v=>({word:v.word,assignment_count:v.assignments.size,context_count:v.contexts,needs_review:true})).sort((a,b)=>b.assignment_count-a.assignment_count||b.context_count-a.context_count||a.word.localeCompare(b.word)).slice(0,20);
}

/** Class review priorities use latest evidence per student/sentence, never repeat counts. */
export function buildClassWordSummary(rows:Array<{student_id:string;sentence_id:string;sentence:string;result_json:unknown}>){
 const seen=new Set<string>(),words=new Map<string,Set<string>>();
 for(const row of rows){
  const context=JSON.stringify([row.student_id,row.sentence_id]);
  if(seen.has(context))continue;seen.add(context);
  const candidates=buildWeakWordCandidates([{...row,assignment_id:"class-report"}]);
  for(const candidate of candidates){
   const students=words.get(candidate.word)||new Set<string>();
   students.add(row.student_id);words.set(candidate.word,students);
  }
 }
 return [...words].map(([word,students])=>({word,students_affected:students.size,evidence:"suspected_model_review"})).sort((a,b)=>b.students_affected-a.students_affected||a.word.localeCompare(b.word)).slice(0,20);
}

/** Only compare separate recordings of the same target and explicitly named scorer.
 * Rows must be newest first; the window is the latest 300 report records. */
export function buildWordRetestEvidence(rows:Array<{student_id:string;word:string;attempt_id:string;score:number;model_version:string;engine?:string;at:string}>){
 const groups=new Map<string,typeof rows>();const seen=new Set<string>();
 for(const r of rows){
  if(seen.has(r.attempt_id)||score(r.score)===null||!r.engine||!r.model_version||r.model_version==="unspecified")continue;
  seen.add(r.attempt_id);const key=JSON.stringify([r.student_id,r.word,r.engine,r.model_version]);
  const list=groups.get(key)||[];list.push(r);groups.set(key,list);
 }
 return [...groups.values()].filter(g=>g.length>=2).map(g=>{
  const latest=g[0],first=g[g.length-1];
  return {student_id:latest.student_id,word:latest.word,engine:latest.engine,model_version:latest.model_version,attempt_count:g.length,first_score:first.score,latest_score:latest.score,delta:Math.round((latest.score-first.score)*10)/10,first_attempt_id:first.attempt_id,latest_attempt_id:latest.attempt_id};
 }).slice(0,40);
}

// Teaching focus is a weak operational signal, NOT a positive/negative pronunciation label.
// No comment content, audio, or implied consent is collected or exported.
export function buildTeachingFocusEvidence(rows:Array<{attempt_id:string;word_position:number|null;sentence:string;result_json:unknown}>){
 const seen=new Set<string>(),words=new Map<string,{word:string;focused_positions:number;model_also_suggested:number;model_not_suggested:number;model_evidence_unavailable:number;model_word_match_position_unresolved:number}>();
 for(const row of rows){
  if(row.word_position==null||!Number.isInteger(row.word_position)||row.word_position<0)continue;
  const tokens=row.sentence.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)||[];
  const token=tokens[row.word_position];
  if(!token)continue;
  const key=JSON.stringify([row.attempt_id,row.word_position]);if(seen.has(key))continue;seen.add(key);
  const word=token.toLowerCase().replace(/’/g,"'");
  const diff=obj(obj(row.result_json).differences);
  const value=words.get(word)||{word,focused_positions:0,model_also_suggested:0,model_not_suggested:0,model_evidence_unavailable:0,model_word_match_position_unresolved:0};
  value.focused_positions++;
  if(!Array.isArray(diff.errors)&&!Array.isArray(diff.words_with_errors))value.model_evidence_unavailable++;
  else{
   const raw=[...(Array.isArray(diff.errors)?diff.errors.map(e=>obj(e).word):[]),...(Array.isArray(diff.words_with_errors)?diff.words_with_errors:[])];
   if(raw.some(v=>safe(v).toLowerCase().replace(/’/g,"'")===word)){
    if(tokens.filter(t=>t.toLowerCase().replace(/’/g,"'")===word).length>1)value.model_word_match_position_unresolved++;
    else value.model_also_suggested++;
   }else value.model_not_suggested++;
  }
  words.set(word,value);
 }
 return {basis:"teacher_selected_teaching_focus" as const,ground_truth:false,targets:seen.size,words:[...words.values()].sort((a,b)=>b.focused_positions-a.focused_positions||a.word.localeCompare(b.word)).slice(0,20)};
}
