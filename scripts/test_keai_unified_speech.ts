import assert from "node:assert/strict";
import { LESSONS } from "../src/app/keai/lesson-content";
import { chooseMandarinVoice, cleanCourseSpeechText, isCourseSpeechTextAllowed, splitCourseSpeechText } from "../src/lib/course-speech";

assert.equal(cleanCourseSpeechText("  每个苹果  只数一次。 "), "每个苹果 只数一次。");
assert.equal(isCourseSpeechTextAllowed("数清贝壳，再说一共有几个。"), true);
assert.equal(isCourseSpeechTextAllowed("Chinese level, Chinese level"), false);
assert.equal(isCourseSpeechTextAllowed("voice_name=Chinese Level"), false);
assert.equal(isCourseSpeechTextAllowed("zh-CN"), false);
assert.equal(isCourseSpeechTextAllowed("<span>English level</span>"), false);

assert.equal(isCourseSpeechTextAllowed(""), false);
const longSpeech = "先仔细观察每一颗宝石，再把相同数量的宝石放在一起。接着数一数，看看总数有没有发生变化。最后请你说说自己发现了什么。".repeat(4);
const speechChunks = splitCourseSpeechText(longSpeech);
assert.equal(speechChunks.join(""), longSpeech);
assert.ok(speechChunks.length > 1);
assert.ok(speechChunks.every((chunk) => Array.from(chunk).length <= 28));
assert.equal(splitCourseSpeechText("数清贝壳，再说一共有几个。").length, 1);

const voices = [
  { lang: "en-US", name: "Google US English", default: true, localService: true },
  { lang: "zh-TW", name: "Mei-Jia", default: false, localService: true },
  { lang: "zh-CN", name: "Microsoft Xiaoxiao Online (Natural)", default: false, localService: false },
  { lang: "zh-CN", name: "Microsoft Huihui", default: false, localService: true },
];
assert.equal(chooseMandarinVoice(voices)?.name, "Microsoft Xiaoxiao Online (Natural)");
assert.equal(chooseMandarinVoice(voices.slice(0, 1)), null);
assert.equal(chooseMandarinVoice([{ lang: "zh-TW", name: "Mei-Jia", default: true, localService: true }]), null);
assert.equal(chooseMandarinVoice([{ lang: "zh-HK", name: "Cantonese", default: true, localService: true }]), null);
assert.equal(chooseMandarinVoice([{ lang: "zh-CN", name: "Chinese Level", default: true, localService: true }]), null);
assert.equal(chooseMandarinVoice([{ lang: "cmn", name: "Chinese (Mandarin, latin as English)", default: true, localService: true }]), null);
assert.equal(chooseMandarinVoice([{ lang: "cmn-Latn-pinyin", name: "Chinese Mandarin", default: true, localService: true }]), null);
assert.equal(chooseMandarinVoice([{ lang: "cmn", name: "Chinese (Mandarin, latin as Pinyin)", default: true, localService: true }]), null);

let phaseCount = 0;
for (const lesson of LESSONS) {
  const phaseTexts = [lesson.objective, lesson.warmup, lesson.concrete, lesson.game1.goal, lesson.bridge, lesson.game2.goal, lesson.review, lesson.observe, ...lesson.homework];
  for (const text of phaseTexts) {
    assert.equal(isCourseSpeechTextAllowed(text), true, "Lesson " + lesson.id + " text should be speakable: " + text);
    const chunks = splitCourseSpeechText(text);
    assert.equal(chunks.join(""), cleanCourseSpeechText(text), "Lesson " + lesson.id + " chunking must preserve text");
    assert.ok(chunks.every((chunk) => Array.from(chunk).length <= 28), "Lesson " + lesson.id + " chunks must stay short");
    phaseCount += 1;
  }
}
console.log("KEAI_UNIFIED_SPEECH_TEST_PASS lessons=" + LESSONS.length + " texts=" + phaseCount + " metadata_blocked=true mandarin_voice_required=true");
