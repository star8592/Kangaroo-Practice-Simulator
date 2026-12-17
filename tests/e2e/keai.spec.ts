import { test, expect, type Page } from "@playwright/test";

async function returnToHome(page: Page) {
  await page.getByRole("button", { name: /回到乐园/ }).first().click();
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();
}

async function completeAnswer(page: Page, answer: number) {
  const options = page.locator('[class*="answerChoices"] button');
  await expect(options.filter({ hasText: new RegExp("^" + answer + "$") })).toBeVisible();
  await options.filter({ hasText: new RegExp("^" + answer + "$") }).first().click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await returnToHome(page);
}

test("child enters the number playground directly without password or adult unlock", async ({ page, request }) => {
  await page.goto("/keai");
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /开始今天的探险/ })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByText(/访问码|输入密码|解锁游戏/)).toHaveCount(0);
  expect((await request.get("/api/keai/access")).status()).toBe(404);
});

test("Little Number Lab completes all six teaching games with no login step", async ({ page }) => {
  await page.goto("/keai");
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();

  // One-to-one correspondence and cardinality.
  await page.getByRole("button", { name: /点点数数/ }).click();
  const apples = page.locator('button[aria-label^="点第"]');
  const appleCount = await apples.count();
  for (let index = 0; index < appleCount; index += 1) await apples.nth(index).click();
  await expect(page.getByText("一共有几个苹果？")).toBeVisible();
  await completeAnswer(page, appleCount);

  // Map a requested number to a set of objects.
  await page.getByRole("button", { name: /小小商店/ }).click();
  const requested = Number(await page.locator('[class*="targetNumber"]').innerText());
  const fruits = page.locator('button[aria-label^="选择第"]');
  for (let index = 0; index < requested; index += 1) await fruits.nth(index).click();
  await page.getByRole("button", { name: "装好了！" }).click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await returnToHome(page);

  // Number sequence: take one step in the displayed direction.
  await page.getByRole("button", { name: /数字小路/ }).click();
  const current = Number(await page.locator('[class*="pathCurrent"] b').innerText());
  const direction = await page.locator('[class*="pathDirection"]').innerText();
  await completeAnswer(page, direction.includes("向后退") ? current - 1 : current + 1);

  // Missing-number reasoning.
  await page.getByRole("button", { name: /数字侦探/ }).click();
  const sequence = await page.locator('[class*="sequenceCell"]').allTextContents();
  const missingIndex = sequence.indexOf("?");
  await completeAnswer(page, Number(sequence[missingIndex - 1]) + 1);

  // Build a quantity in a ten frame.
  await page.getByRole("button", { name: /数字积木/ }).click();
  const frameTarget = Number(await page.locator('[class*="targetNumber"]').innerText());
  const cells = page.locator('[class*="frameCell"]');
  for (let index = 0; index < frameTarget; index += 1) await cells.nth(index).click();
  await page.getByRole("button", { name: "放好了！" }).click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await returnToHome(page);

  // Auditory quantity: listen to the generated drum sequence.
  await page.getByRole("button", { name: /节奏乐队/ }).click();
  await page.getByRole("button", { name: /听鼓声/ }).click();
  await expect(page.locator('[class*="answerChoices"] button').first()).toBeVisible({ timeout: 8000 });
  const beats = await page.locator('[class*="beatDots"] i[class*="beatOn"]').count();
  expect(beats).toBeGreaterThanOrEqual(1);
  expect(beats).toBeLessThanOrEqual(5);
  await completeAnswer(page, beats);

  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

test("dashboard opens directly and switches between caregiver, parent and teacher views", async ({ page }) => {
  await page.goto("/keai/dashboard");
  await expect(page.getByText("阿姨 · 日常陪练")).toBeVisible();
  await expect(page.getByText("今天的陪练任务")).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByText(/专属访问码|请输入访问码|登录/)).toHaveCount(0);

  await page.getByRole("button", { name: "家长", exact: true }).click();
  await expect(page.getByText("家长 · 成长观察")).toBeVisible();
  await expect(page.getByText("正在发展的数学能力")).toBeVisible();

  await page.getByRole("button", { name: "老师", exact: true }).click();
  await expect(page.getByText("老师 · 教学分析")).toBeVisible();
  await expect(page.getByText("能力观察画像")).toBeVisible();
  await expect(page.getByText("下一阶段教学设置")).toBeVisible();
});

test("learning events can be saved without any login or password", async ({ request }) => {
  const response = await request.post("/api/keai/events", {
    headers: { "X-Keai-Client": "little-number-lab" },
    data: {
      sessionId: "anonymous-test-session",
      gameId: "count",
      expected: 3,
      answer: 3,
      attempts: 1,
      hintLevel: 0,
      durationMs: 1200,
      interactionCount: 3,
      wrongAnswers: [],
      skipped: false,
    },
  });
  expect(response.status()).toBe(201);
  expect((await response.json()).saved).toBe(true);
});

test("caregiver view only shows daily tasks and limited recent activity", async ({ page }) => {
  await page.goto("/keai/dashboard?role=caregiver");
  await expect(page.getByText("阿姨 · 日常陪练")).toBeVisible();
  await expect(page.getByText("今天的陪练任务")).toBeVisible();
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=caregiver")).json());
  expect(data.role).toBe("caregiver");
  expect(data.skills).toBeUndefined();
  expect(data.errors).toBeUndefined();
  expect(data.evidence).toBeUndefined();
  expect(data.recent.every((item: Record<string, unknown>) => !("attempts" in item) && !("errorLabel" in item))).toBe(true);
});

test("parent sees progress summary without detailed error evidence", async ({ page }) => {
  await page.goto("/keai/dashboard");
  await expect(page.getByText("阿姨 · 日常陪练")).toBeVisible();
  await page.getByRole("button", { name: "家长", exact: true }).click();
  await expect(page.getByText("家长 · 成长观察")).toBeVisible();
  await expect(page.getByText("正在发展的数学能力")).toBeVisible();
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=parent")).json());
  expect(data.role).toBe("parent");
  expect(data.skills).toBeTruthy();
  expect(data.trend).toBeTruthy();
  expect(data.errors).toBeUndefined();
  expect(data.evidence).toBeUndefined();
});

test("teacher can inspect evidence and adjust the adaptive plan without a password", async ({ page }) => {
  await page.goto("/keai/dashboard");
  await expect(page.getByText("阿姨 · 日常陪练")).toBeVisible();
  await page.getByRole("button", { name: "老师", exact: true }).click();
  await expect(page.getByText("老师 · 教学分析")).toBeVisible();
  await expect(page.getByText("能力观察画像")).toBeVisible();
  await expect(page.getByText("最近任务记录")).toBeVisible();
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
  expect(data.role).toBe("teacher");
  expect(data.skills).toBeTruthy();
  expect(data.errors).toBeTruthy();
  expect(data.evidence).toBeTruthy();

  await page.locator("select").first().selectOption("5");
  await page.locator("select").nth(1).selectOption("forward");
  await page.getByRole("button", { name: "保存教学设置" }).click();
  await expect(page.getByText("教学设置已保存")).toBeVisible();
  const overriddenPlan = await page.evaluate(async () => await (await fetch("/api/keai/plan")).json());
  expect(overriddenPlan.tasks.every((task: { rangeMax: number }) => task.rangeMax === 5)).toBe(true);
  expect(overriddenPlan.tasks.find((task: { gameId: string }) => task.gameId === "path").direction).toBe("forward");

  await page.locator("select").first().selectOption("auto");
  await page.locator("select").nth(1).selectOption("backward");
  await page.getByRole("button", { name: "保存教学设置" }).click();
  await expect(page.getByText("教学设置已保存")).toBeVisible();
  const restoredPlan = await page.evaluate(async () => await (await fetch("/api/keai/plan")).json());
  expect(restoredPlan.tasks.find((task: { gameId: string }) => task.gameId === "path").direction).toBe("backward");
});

test("child voice uses the approved Qwen3 B audio clips, never browser speech synthesis", async ({ page, request }) => {
  await page.addInitScript(() => {
    const state = window as Window & {
      __keaiSpeechCalls?: number;
      __keaiAudioPlays?: string[];
      __keaiLastAudio?: HTMLMediaElement | null;
    };
    state.__keaiSpeechCalls = 0;
    state.__keaiAudioPlays = [];
    state.__keaiLastAudio = null;

    if ("speechSynthesis" in window) {
      const synth = window.speechSynthesis;
      const originalSpeak = synth.speak.bind(synth);
      synth.speak = ((utterance: SpeechSynthesisUtterance) => {
        state.__keaiSpeechCalls = (state.__keaiSpeechCalls || 0) + 1;
        originalSpeak(utterance);
      }) as typeof synth.speak;
    }

    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      state.__keaiAudioPlays?.push(this.currentSrc || this.src);
      state.__keaiLastAudio = this;
      return originalPlay.call(this);
    };
  });

  const manifestResponse = await request.get("/keai/voice/b-v1/manifest.json");
  expect(manifestResponse.status()).toBe(200);
  const manifest = await manifestResponse.json() as {
    model: string;
    method: string;
    reference_sha256: string;
    clips: Array<{ file: string; sha256: string; text: string }>;
  };
  expect(manifest.model).toBe("Qwen/Qwen3-TTS-12Hz-1.7B-Base");
  expect(manifest.method).toContain("ICL voice clone");
  expect(manifest.reference_sha256).toBe("4b27fcf81bdec8af39163c641a596a3b22e977c59eb79ebd43285188b30b98c8");
  expect(manifest.clips).toHaveLength(25);

  const assetChecks = await Promise.all(manifest.clips.map(async (clip) => {
    const response = await request.get("/keai/voice/b-v1/" + clip.file);
    return { status: response.status(), contentType: response.headers()["content-type"] };
  }));
  expect(assetChecks.every((item) => item.status === 200 && item.contentType?.includes("audio/mpeg"))).toBe(true);

  await page.goto("/keai");
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();
  await page.getByRole("button", { name: /开始今天的探险/ }).click();
  await expect.poll(async () => page.evaluate(() => {
    const state = window as Window & { __keaiAudioPlays?: string[] };
    return state.__keaiAudioPlays?.some((url) => url.includes("goal-daily-count.mp3")) || false;
  })).toBe(true);
  const playback = await page.evaluate(() => {
    const state = window as Window & {
      __keaiSpeechCalls?: number;
      __keaiLastAudio?: HTMLMediaElement | null;
    };
    return {
      browserSpeechCalls: state.__keaiSpeechCalls || 0,
      currentSrc: state.__keaiLastAudio?.currentSrc || "",
      paused: state.__keaiLastAudio?.paused ?? true,
      readyState: state.__keaiLastAudio?.readyState ?? 0,
    };
  });
  expect(playback.browserSpeechCalls).toBe(0);
  expect(playback.currentSrc).toContain("goal-daily-count.mp3");
  expect(playback.readyState).toBeGreaterThanOrEqual(1);
  expect(playback.paused).toBe(false);
});

test("Singapore-inspired curriculum map exposes the complete progression and the K-A01 pilot", async ({ page }) => {
  await page.goto("/keai/curriculum");
  await expect(page.getByRole("heading", { name: "从理解数量，到独立解决问题" })).toBeVisible();
  await expect(page.getByText("课程地图 V1.0 · 内容蓝图")).toBeVisible();
  await expect(page.getByText("12 个学习阶段")).toBeVisible();
  await expect(page.getByRole("heading", { name: "可爱五岁课程试点" })).toBeVisible();

  const gradeSix = page.locator("details").filter({ hasText: "小学六年级" });
  await gradeSix.locator("summary").click();
  await expect(gradeSix.getByText("P6-U04")).toBeVisible();
  await expect(gradeSix.getByText("比与比例")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "从理解数量，到独立解决问题" })).toBeVisible();
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});
