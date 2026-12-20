/**
 * Single real-time speech engine for Little Number Lab.
 * Uses the device's installed Mandarin voice; never reads voice metadata or
 * silently falls back to an arbitrary/default English voice.
 */
export type CourseSpeechFailure =
  | "unsupported"
  | "invalid-text"
  | "no-chinese-voice"
  | "playback-error"
  | "cancelled";

export type CourseSpeechResult =
  | { ok: true }
  | { ok: false; reason: CourseSpeechFailure };

type VoiceLike = Pick<SpeechSynthesisVoice, "lang" | "name" | "default" | "localService">;

let generation = 0;
let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerAttached = false;

const INTERNAL_METADATA =
  /\b(?:chinese\s+level|english\s+level|zh[-_]?(?:cn|tw|hans)|en[-_]?(?:us|gb)|speechsynthesis|tts|voice[_ -]?(?:name|profile|id)|language[_ -]?code)\b/i;

export function cleanCourseSpeechText(input: string): string {
  return String(input ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "和")
    .replace(/\s+/g, " ")
    .trim();
}

export function isCourseSpeechTextAllowed(input: string): boolean {
  const text = cleanCourseSpeechText(input);
  if (!text || text.length > 500 || INTERNAL_METADATA.test(text)) return false;
  return /[\u3400-\u9fff]/u.test(text);
}


/** Split long classroom copy into short utterances to avoid cloud TTS stalls. */
export function splitCourseSpeechText(input: string, maxChars = 28): string[] {
  const text = cleanCourseSpeechText(input);
  if (!text) return [];
  const output: string[] = [];
  let pending = "";
  const appendLong = (segment: string) => {
    let rest = segment;
    while (Array.from(rest).length > maxChars) {
      const chars = Array.from(rest);
      const head = chars.slice(0, maxChars).join("");
      const breaks = ["，", ",", "、", "：", ":", " "];
      let breakAt = -1;
      for (const mark of breaks) breakAt = Math.max(breakAt, head.lastIndexOf(mark));
      const cut = breakAt >= Math.floor(maxChars * 0.45) ? breakAt + 1 : maxChars;
      output.push(chars.slice(0, cut).join(""));
      rest = chars.slice(cut).join("");
    }
    pending = rest;
  };
  const sentences = text.match(/[^。！？!?；;]+[。！？!?；;]?/gu) || [text];
  for (const sentence of sentences) {
    const combined = pending + sentence;
    if (Array.from(combined).length <= maxChars) {
      pending = combined;
    } else {
      if (pending) output.push(pending);
      pending = "";
      appendLong(sentence);
    }
  }
  if (pending) output.push(pending);
  return output;
}

function normalizeLanguage(language: string): string {
  return String(language || "").replace(/_/g, "-").toLowerCase();
}

export function chooseMandarinVoice<T extends VoiceLike>(voices: T[]): T | null {
  const candidates = voices.filter((voice) => {
    const lang = normalizeLanguage(voice.lang);
    const name = String(voice.name || "");
    const normalizedName = name.toLowerCase();
    const unsupportedVoice = ["espeak", "speech dispatcher", "latin as english", "latin as pinyin", "pinyin", "level"]
      .some((term) => normalizedName.includes(term));
    const simplifiedMandarin = lang === "zh-cn" || lang.startsWith("zh-cn-") ||
      lang === "zh-sg" || lang.startsWith("zh-hans") ||
      lang === "cmn" || (lang.startsWith("cmn-") && !lang.includes("-latn"));
    return simplifiedMandarin && !unsupportedVoice;
  });
  if (!candidates.length) return null;
  const preferred = [
    /xiaoxiao|晓晓/i,
    /yunxi|云希/i,
    /yunyang|云扬/i,
    /xiaoyi|晓伊/i,
    /huihui|慧慧/i,
    /tingting|婷婷/i,
    /mandarin|普通话|中文/i,
  ];
  const score = (voice: T): number => {
    const index = preferred.findIndex((pattern) => pattern.test(String(voice.name || "")));
    return (index < 0 ? 100 : index) + (voice.localService ? 0 : 0.25) + (voice.default ? 0.1 : 0);
  };
  return [...candidates].sort((a, b) => score(a) - score(b))[0];
}

function readVoices(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
  const voices = synth.getVoices();
  if (voices.length) cachedVoices = voices;
  return voices.length ? voices : cachedVoices;
}

async function resolveMandarinVoice(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice | null> {
  const current = chooseMandarinVoice(readVoices(synth));
  if (current) return current;
  return new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const finish = (voice: SpeechSynthesisVoice | null) => {
      if (settled) return;
      settled = true;
      synth.removeEventListener("voiceschanged", onChanged);
      window.clearTimeout(timer);
      resolve(voice);
    };
    const onChanged = () => finish(chooseMandarinVoice(readVoices(synth)));
    synth.addEventListener("voiceschanged", onChanged);
    timer = window.setTimeout(() => finish(null), 1400);
    const afterListen = chooseMandarinVoice(readVoices(synth));
    if (afterListen) finish(afterListen);
  });
}

export function prepareCourseSpeech(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  readVoices(synth);
  if (!voicesListenerAttached) {
    voicesListenerAttached = true;
    synth.addEventListener("voiceschanged", () => readVoices(synth));
  }
}

export function cancelCourseSpeech(): void {
  generation += 1;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

export async function speakCourseText(input: string): Promise<CourseSpeechResult> {
  if (typeof window === "undefined" || !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined") {
    return { ok: false, reason: "unsupported" };
  }
  const text = cleanCourseSpeechText(input);
  if (!isCourseSpeechTextAllowed(text)) return { ok: false, reason: "invalid-text" };
  const request = ++generation;
  const synth = window.speechSynthesis;
  try {
    synth.cancel();
    const voice = await resolveMandarinVoice(synth);
    if (request !== generation) return { ok: false, reason: "cancelled" };
    if (!voice) return { ok: false, reason: "no-chinese-voice" };
    const chunks = splitCourseSpeechText(text);
    for (const chunk of chunks) {
      if (request !== generation) return { ok: false, reason: "cancelled" };
      const outcome = await new Promise<CourseSpeechResult>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.voice = voice;
        utterance.lang = voice.lang;
        utterance.rate = 0.92;
        utterance.pitch = 1.04;
        utterance.volume = 1;
        const finish = (result: CourseSpeechResult) => {
          resolve(request === generation ? result : { ok: false, reason: "cancelled" });
        };
        utterance.onend = () => finish({ ok: true });
        utterance.onerror = () => finish({ ok: false, reason: "playback-error" });
        try { synth.speak(utterance); } catch { finish({ ok: false, reason: "playback-error" }); }
      });
      if (!outcome.ok) return outcome;
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "playback-error" };
  }
}
