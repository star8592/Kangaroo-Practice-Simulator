import assert from "node:assert/strict";
import { LESSONS } from "../src/app/keai/lesson-content";
import { chooseMandarinVoice, cleanCourseSpeechText, isCourseSpeechTextAllowed } from "../src/lib/course-speech";

assert.equal(cleanCourseSpeechText("  每个苹果  只数一次。 "), "每个苹果 只数一次。");
assert.equal(isCourseSpeechTextAllowed("数清贝壳，再说一共有几个。"), true);
assert.equal(isCourseSpeechTextAllowed("Chinese level, Chinese level"), false);
assert.equal(isCourseSpeechTextAllowed("voice_name=Chinese Level"), false);
assert.equal(isCourseSpeechTextAllowed("zh-CN"), false);
assert.equal(isCourseSpeechTextAllowed("<span>English level</span>"), false);
assert.equal(isCourseSpeechTextAllowed(""), false);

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

let phaseCount = 0;
for (const lesson of LESSONS) {
  const phaseTexts = [lesson.objective, lesson.warmup, lesson.concrete, lesson.game1.goal, lesson.bridge, lesson.game2.goal, lesson.review, lesson.observe, ...lesson.homework];
  for (const text of phaseTexts) {
    assert.equal(isCourseSpeechTextAllowed(text), true, "Lesson " + lesson.id + " text should be speakable: " + text);
    phaseCount += 1;
  }
}
console.log("KEAI_UNIFIED_SPEECH_TEST_PASS lessons=" + LESSONS.length + " texts=" + phaseCount + " metadata_blocked=true mandarin_voice_required=true");
