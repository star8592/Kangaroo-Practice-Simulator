import { test, expect, type Page } from "@playwright/test";

async function grantKeaiAccess(page: Page, role: "caregiver" | "parent" | "teacher" | "all" | "student") {
  const response = await page.request.get("/api/keai/e2e-auth?role=" + role);
  expect(response.status()).toBe(200);
}

async function returnToHome(page: Page) {
  await page.getByRole("button", { name: /回到.*乐园/ }).first().click();
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();
}

async function completeAnswer(page: Page, answer: number) {
  const options = page.locator('[class*="answerChoices"] button');
  await expect(options.filter({ hasText: new RegExp("^" + answer + "$") })).toBeVisible();
  await options.filter({ hasText: new RegExp("^" + answer + "$") }).first().click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await returnToHome(page);
}

test("Keai's adaptive plan starts from the observed 1–4 baseline with 1–3 daily practice and does not force reverse counting", async ({ page }) => {
  await page.goto("/keai");
  const plan = await page.evaluate(async () => await (await fetch("/api/keai/plan")).json());
  expect(plan.stage).toBe("数感重建 · 1～3");
  const count = plan.tasks.find((task: { gameId: string }) => task.gameId === "count");
  const collect = plan.tasks.find((task: { gameId: string }) => task.gameId === "collect");
  expect(count.rangeMax).toBe(3);
  expect(collect.rangeMax).toBe(3);
  const path = plan.tasks.find((task: { gameId: string }) => task.gameId === "path");
  expect(path.rangeMax).toBe(4);
  expect(path.direction).toBe("forward");
  expect(path.goal).toContain("向前走一步");
  expect(plan.note).toContain("倒数暂不作为默认日常任务");

  await page.goto("/keai");
  await expect(page.getByRole("button",{name:"🌱 10 以内"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByText("小兔子接数小路")).toBeVisible();
});

test("child enters the number playground directly without password or adult unlock", async ({ page }) => {
  await page.goto("/keai");
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /开始今天的探险/ })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByText(/访问码|输入密码|解锁游戏/)).toHaveCount(0);
  const denied = await page.evaluate(async () => (await fetch("/api/keai/dashboard?role=teacher")).status);
  expect(denied).toBe(403);
});

test("Little Number Lab completes all six teaching games with no password step after family bootstrap", async ({ page }) => {
  await grantKeaiAccess(page, "all");
  await page.goto("/keai");
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();

  // One-to-one correspondence and cardinality.
  await page.locator('button[class*="gameCard"]').filter({ hasText: "点点数数" }).click();
  const apples = page.locator('button[aria-label^="点第"]');
  const appleCount = await apples.count();
  for (let index = 0; index < appleCount; index += 1) await apples.nth(index).click();
  await expect(page.locator('h1[class*="prompt"]')).toContainText("一共有几个苹果");
  await completeAnswer(page, appleCount);

  // Map a requested number to a set of objects.
  await page.getByRole("button", { name: /小小商店/ }).click();
  const requested = Number(await page.locator('[class*="targetNumber"]').innerText());
  const fruits = page.locator('button[aria-label^="选择第"]');
  for (let index = 0; index < requested; index += 1) await fruits.nth(index).click();
  await page.getByRole("button", { name: "装好了！" }).click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await returnToHome(page);

  // Flexible counting: start from a middle number and continue two steps in order.
  await page.locator('button[class*="gameCard"]').filter({ hasText: "数字小路" }).click();
  const start = Number(await page.locator('[class*="pathCurrent"] b').innerText());
  expect(start).toBeGreaterThanOrEqual(1);
  expect(start).toBeLessThanOrEqual(5);
  const pathCells = page.locator('[class*="numberPath"] button');
  await pathCells.filter({ hasText: new RegExp("^" + (start + 1) + "$") }).click();
  await expect(page.locator('[class*="pathCurrent"] b')).toHaveText(String(start + 1));
  await pathCells.filter({ hasText: new RegExp("^" + (start + 2) + "$") }).click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  const pathEvidence = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
  const pathRecord = pathEvidence.evidence.find((item: { gameId: string }) => item.gameId === "path");
  expect(pathRecord.sequenceLength).toBe(2);
  expect(pathRecord.rangeMax).toBe(3);
  expect(pathRecord.direction).toBe("forward");
  await returnToHome(page);

  // Missing-number reasoning.
  await page.getByRole("button", { name: /数字侦探/ }).click();
  const sequence = await page.locator('[class*="sequenceCell"]').allTextContents();
  const missingIndex = sequence.indexOf("?");
  expect(sequence).toHaveLength(3);
  expect(Number(sequence[0])).toBeGreaterThanOrEqual(1);
  expect(sequence.length).toBeGreaterThanOrEqual(3);
  await completeAnswer(page, Number(sequence[missingIndex - 1]) + 1);

  // Build a quantity in the five-frame while the daily quantity range is 1–3.
  await page.locator('button[class*="gameCard"]').filter({ hasText: "五格阵侦探" }).click();
  const frameTarget = Number(await page.locator('[class*="targetNumber"]').innerText());
  const cells = page.locator('[class*="frameCell"]');
  await expect(cells).toHaveCount(5);
  for (let index = 0; index < frameTarget; index += 1) await cells.nth(index).click();
  await page.getByRole("button", { name: "放好了！" }).click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await returnToHome(page);

  // Auditory quantity: listen to the generated drum sequence.
  await page.getByRole("button", { name: /节奏乐队/ }).click();
  await page.evaluate(()=>{const w=window as Window & {auditBeats?:number};w.auditBeats=0;const start=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(...args){if(this.frequency.value===220)w.auditBeats=(w.auditBeats||0)+1;return start.apply(this,args)}});
  await page.getByRole("button", { name: /听鼓声/ }).click();
  await expect(page.locator('[class*="answerChoices"] button').first()).toBeVisible({ timeout: 8000 });
  const beats = await page.evaluate(()=>(window as Window & {auditBeats?:number}).auditBeats||0);
  expect(beats).toBeGreaterThanOrEqual(1);
  expect(beats).toBeLessThanOrEqual(7);
  await completeAnswer(page, beats);

  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

test("extended-frame hidden-part reasoning reveals the covered counters and records the decomposition", async ({ page }) => {
  await grantKeaiAccess(page, "all");
  await page.goto("/keai");
  await page.getByRole("button",{name:"🚀 100 以内"}).click();
  await page.locator('button[class*="gameCard"]').filter({ hasText: "五格阵侦探" }).click();

  // At the 100-range tier, the frame grows into a complete ten-frame.
  const buildTarget = Number(await page.locator('[class*="targetNumber"]').innerText());
  const buildCells = page.getByTestId('five-frame-build').locator('[class*="frameCell"]');
  await expect(buildCells).toHaveCount(15);
  for (let index = 0; index < buildTarget; index += 1) await buildCells.nth(index).click();
  await page.getByRole("button", { name: "放好了！" }).click();
  await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
  await page.getByRole("button", { name: /再来一个小挑战/ }).click();

  // Round two hides both occupied and empty cells so the child cannot count the curtain.
  const hiddenBoard = page.getByTestId('five-frame-hidden');
  await expect(hiddenBoard).toBeVisible();
  const total = Number(await page.locator('[class*="targetNumber"]').innerText());
  const visibleGroups = hiddenBoard.locator('[class*="groupDisplay"] > div');
  let visible = 0;
  for(let i=0;i<await visibleGroups.count();i++){
    visible += await visibleGroups.nth(i).locator('[class*="tenPack"]').count() ? 10 : 1;
  }
  const hidden = total - visible;
  expect(total).toBeGreaterThan(1);
  expect(visible).toBeGreaterThan(0);
  expect(hidden).toBeGreaterThan(0);
  await page.locator('[class*="answerChoices"] button').filter({ hasText: new RegExp("^" + hidden + "$") }).click();
  await expect(page.getByText(`一共${total}个，看到${visible}个，藏起来${hidden}个！`)).toBeVisible();
  const revealed=page.locator('[class*="frameReveal"] [class*="groupDisplay"] > div');
  let revealedQuantity=0;
  for(let i=0;i<await revealed.count();i++)revealedQuantity+=await revealed.nth(i).locator('[class*="tenPack"]').count()?10:1;
  expect(revealedQuantity).toBe(total);

  await expect.poll(async () => {
    const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
    return data.evidence.find((item: { gameId: string; frameMode?: string }) => item.gameId === "frames" && item.frameMode === "hidden") || null;
  }).toBeTruthy();
  const teacher = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
  const record = teacher.evidence.find((item: { gameId: string; frameMode?: string }) => item.gameId === "frames" && item.frameMode === "hidden");
  expect(record.totalCount).toBe(total);
  expect(record.visibleCount).toBe(visible);
  expect(record.expected).toBe(hidden);
  expect(record.arrangement).toBe("five-frame-hidden");
});

test("counting rounds vary materials and arrangements within one session", async ({ page }) => {
  await grantKeaiAccess(page, "all");
  await page.goto("/keai");
  const startedAt = Date.now();
  await page.locator('button[class*="gameCard"]').filter({ hasText: "点点数数" }).click();
  for (let round = 0; round < 3; round += 1) {
    const objects = page.locator('button[aria-label^="点第"]');
    const count = await objects.count();
    for (let index = 0; index < count; index += 1) await objects.nth(index).click();
    await page.locator('[class*="answerChoices"] button').filter({ hasText: new RegExp("^" + count + "$") }).click();
    if (round < 2) {
      await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
      await page.getByRole("button", { name: /再来一个小挑战/ }).click();
    } else {
      await expect(page.getByText("找到了！你用自己的办法发现了答案。")).toBeVisible();
      await page.getByRole("button", { name: /完成今天的小冒险/ }).click();
      await returnToHome(page);
    }
  }
  await expect.poll(async () => {
    const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
    const rows = data.evidence.filter((item: { gameId: string; createdAt: number }) => item.gameId === "count" && item.createdAt >= startedAt).slice(0, 3);
    return rows.length === 3 && new Set(rows.map((item: { sessionId: string }) => item.sessionId)).size === 1;
  }).toBe(true);
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
  const rows = data.evidence.filter((item: { gameId: string; createdAt: number }) => item.gameId === "count" && item.createdAt >= startedAt).slice(0, 3);
  expect(rows).toHaveLength(3);
  expect(new Set(rows.map((item: { sessionId: string }) => item.sessionId)).size).toBe(1);
  expect(new Set(rows.map((item: { materialId: string }) => item.materialId)).size).toBeGreaterThanOrEqual(2);
  expect(new Set(rows.map((item: { arrangement: string }) => item.arrangement)).size).toBeGreaterThanOrEqual(2);
});

test("dashboard opens directly and switches only between explicitly authorized views", async ({ page }) => {
  await grantKeaiAccess(page, "all");
  await page.goto("/keai/dashboard");
  await expect(page.getByText("家长 · 成长观察")).toBeVisible();
  await expect(page.getByText("正在发展的数学能力")).toBeVisible();
  await expect(page.getByText("隔日保持与迁移")).toBeVisible();

  await page.getByRole("button", { name: "阿姨", exact: true }).click();
  await expect(page.getByText("阿姨 · 日常陪练")).toBeVisible();
  await expect(page.getByText("今天的陪练任务")).toBeVisible();

  await page.getByRole("button", { name: "老师", exact: true }).click();
  await expect(page.getByText("老师 · 教学分析")).toBeVisible();
  await expect(page.getByText("能力观察画像")).toBeVisible();
  await expect(page.getByText("延迟保持与迁移证据")).toBeVisible();
  await expect(page.getByText("下一阶段教学设置")).toBeVisible();
});

test("guest dashboard clearly accepts both caregiver and teacher grants", async ({ page }) => {
  await page.goto("/keai/dashboard");
  await expect(page.getByText(/当前记录只属于此临时会话/)).toBeVisible();
  await expect(page.getByLabel("陪练或教师授权码")).toBeVisible();
  await expect(page.getByPlaceholder("粘贴家长分享的陪练或教师授权码")).toBeVisible();
});

test("an ordinary student session can play but cannot open adult dashboard roles", async ({ page }) => {
  await grantKeaiAccess(page, "student");
  await page.goto("/keai");
  await expect(page.getByRole("heading", { name: /探险吧/ })).toBeVisible();
  expect((await page.request.get("/api/keai/plan")).status()).toBe(200);
  const status = await page.request.get("/api/keai/access/status");
  expect((await status.json()).roles).toEqual([]);
  expect((await page.request.get("/api/keai/dashboard?role=caregiver")).status()).toBe(403);
  expect((await page.request.get("/api/keai/dashboard?role=parent")).status()).toBe(403);
  expect((await page.request.get("/api/keai/dashboard?role=teacher")).status()).toBe(403);
  const event = await page.request.post("/api/keai/events", {
    data: { sessionId: "ordinary-student-session", gameId: "count", expected: 1, answer: 1, attempts: 1, hintLevel: 0, durationMs: 700, interactionCount: 1, wrongAnswers: [], skipped: false },
  });
  expect(event.status()).toBe(201);
});

test("parent-issued caregiver and teacher grants are scoped, expire, and can be revoked independently", async ({ page }) => {
  await grantKeaiAccess(page, "parent");
  await page.goto("/keai/dashboard");
  await expect(page.getByText("家长 · 成长观察")).toBeVisible();

  await page.getByRole("button", { name: "生成阿姨陪练授权码" }).click();
  const caregiverToken = await page.locator('textarea[aria-label="生成的授权码"]').inputValue();
  expect(caregiverToken.length).toBeGreaterThan(100);
  const caregiverRedeem = await page.request.post("/api/keai/access/redeem", { data: { token: caregiverToken } });
  expect(caregiverRedeem.status()).toBe(200);
  expect((await page.request.get("/api/keai/dashboard?role=caregiver")).status()).toBe(200);
  expect((await page.request.get("/api/keai/dashboard?role=teacher")).status()).toBe(403);

  await page.getByRole("button", { name: "生成老师教学授权码" }).click();
  const teacherToken = await page.locator('textarea[aria-label="生成的授权码"]').inputValue();
  const teacherRedeem = await page.request.post("/api/keai/access/redeem", { data: { token: teacherToken } });
  expect(teacherRedeem.status()).toBe(200);
  expect((await page.request.get("/api/keai/dashboard?role=teacher")).status()).toBe(200);

  const revoke = await page.request.post("/api/keai/access/revoke");
  expect(revoke.status()).toBe(200);
  expect((await page.request.get("/api/keai/dashboard?role=teacher")).status()).toBe(403);
  expect((await page.request.get("/api/keai/dashboard?role=parent")).status()).toBe(200);
  const status = await page.request.get("/api/keai/access/status");
  expect((await status.json()).roles).toEqual(["caregiver", "parent"]);
});

test("learning events require a scoped family or caregiver session; public client headers are not authorization", async ({ page }) => {
  expect((await page.request.get("/api/keai/plan")).status()).toBe(401);
  const denied = await page.request.post("/api/keai/events", {
    headers: { "X-Keai-Client": "little-number-lab", "X-Keai-Scope": "a".repeat(64) },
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
  expect(denied.status()).toBe(401);
  await grantKeaiAccess(page, "caregiver");
  const response = await page.request.post("/api/keai/events", {
    data: {
      sessionId: "authorized-caregiver-session",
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

test("different family identities cannot see each other's learning records", async ({ page }) => {
  await grantKeaiAccess(page, "caregiver");
  const firstWrite = await page.request.post("/api/keai/events", {
    data: {
      sessionId: "family-one-session", gameId: "count", expected: 2, answer: 2,
      attempts: 1, hintLevel: 0, durationMs: 900, interactionCount: 2,
      wrongAnswers: [], skipped: false,
    },
  });
  expect(firstWrite.status()).toBe(201);
  const firstDashboard = await page.request.get("/api/keai/dashboard?role=caregiver");
  expect((await firstDashboard.json()).summary.totalRounds).toBe(1);

  await grantKeaiAccess(page, "caregiver");
  const secondDashboard = await page.request.get("/api/keai/dashboard?role=caregiver");
  expect((await secondDashboard.json()).summary.totalRounds).toBe(0);
});

test("caregiver view only shows daily tasks and limited recent activity", async ({ page }) => {
  await grantKeaiAccess(page, "caregiver");
  await page.goto("/keai/dashboard?role=caregiver");
  await expect(page.getByText("阿姨 · 日常陪练")).toBeVisible();
  await expect(page.getByText("今天的陪练任务")).toBeVisible();
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=caregiver")).json());
  expect(data.role).toBe("caregiver");
  expect(data.skills).toBeUndefined();
  expect(data.errors).toBeUndefined();
  expect(data.evidence).toBeUndefined();
  expect(data.recent.every((item: Record<string, unknown>) => !("attempts" in item) && !("errorLabel" in item))).toBe(true);
  expect(await page.evaluate(async () => (await fetch("/api/keai/dashboard?role=parent")).status)).toBe(403);
  expect(await page.evaluate(async () => (await fetch("/api/keai/dashboard?role=teacher")).status)).toBe(403);
  expect(await page.evaluate(async () => (await fetch("/api/keai/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rangeLimit: "10", pathDirection: "backward" }) })).status)).toBe(403);
});

test("parent sees progress summary without detailed error evidence", async ({ page }) => {
  await grantKeaiAccess(page, "parent");
  await page.goto("/keai/dashboard");
  await expect(page.getByText("家长 · 成长观察")).toBeVisible();
  await expect(page.getByText("正在发展的数学能力")).toBeVisible();
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=parent")).json());
  expect(data.role).toBe("parent");
  expect(data.skills).toBeTruthy();
  expect(data.trend).toBeTruthy();
  expect(data.retention).toBeTruthy();
  expect(data.errors).toBeUndefined();
  expect(data.evidence).toBeUndefined();
  const settingsAttempt = await page.request.post("/api/keai/settings", {
    data: { rangeLimit: "10", pathDirection: "backward" },
  });
  expect(settingsAttempt.status()).toBe(403);
});

test("teacher evidence preserves answer timing and displays first-response and retry intervals", async ({ page }) => {
  await grantKeaiAccess(page, "all");
  const saved = await page.request.post("/api/keai/events", {
    data: {
      sessionId: "response-trace-session", gameId: "count", expected: 3, answer: 3,
      attempts: 2, hintLevel: 1, durationMs: 5300, interactionCount: 3,
      wrongAnswers: [2], skipped: false, rangeMax: 4, responseTimesMs: [1800, 5300],
    },
  });
  expect(saved.status()).toBe(201);
  const data = await (await page.request.get("/api/keai/dashboard?role=teacher")).json();
  const evidence = data.evidence.find((item: { sessionId: string }) => item.sessionId === "response-trace-session");
  expect(evidence.responseTimesMs).toEqual([1800, 5300]);
  await page.goto("/keai/dashboard");
  await page.getByRole("button", { name: "老师", exact: true }).click();
  await expect(page.getByText("作答节奏")).toBeVisible();
  await expect(page.getByText("1.8秒 → +3.5秒", { exact: true })).toBeVisible();
});

test("teacher can inspect evidence and adjust the adaptive plan only with a parent-issued teacher grant", async ({ page }) => {
  await grantKeaiAccess(page, "teacher");
  await page.goto("/keai/dashboard");
  await expect(page.getByText("老师 · 教学分析")).toBeVisible();
  await expect(page.getByText("能力观察画像")).toBeVisible();
  await expect(page.getByText("最近任务记录")).toBeVisible();
  const data = await page.evaluate(async () => await (await fetch("/api/keai/dashboard?role=teacher")).json());
  expect(data.role).toBe("teacher");
  expect(data.skills).toBeTruthy();
  expect(data.errors).toBeTruthy();
  expect(data.evidence).toBeTruthy();
  expect(data.retention).toBeTruthy();
  expect(data.retentionEvidence).toBeTruthy();
  const teacherEvent = await page.request.post("/api/keai/events", {
    data: { sessionId: "teacher-cannot-write", gameId: "count", expected: 1, answer: 1, attempts: 1, hintLevel: 0, durationMs: 700, interactionCount: 1, wrongAnswers: [], skipped: false },
  });
  expect(teacherEvent.status()).toBe(401);

  await page.locator("select").first().selectOption("5");
  await page.locator("select").nth(1).selectOption("forward");
  await page.getByRole("button", { name: "保存教学设置" }).click();
  await expect(page.getByText("教学设置已保存")).toBeVisible();
  const overriddenPlan = await page.evaluate(async () => await (await fetch("/api/keai/plan")).json());
  expect(overriddenPlan.tasks.every((task: { rangeMax: number }) => task.rangeMax === 5)).toBe(true);
  expect(overriddenPlan.tasks.find((task: { gameId: string }) => task.gameId === "path").direction).toBe("forward");

  await page.locator("select").first().selectOption("10");
  await page.locator("select").nth(1).selectOption("backward");
  await page.getByRole("button", { name: "保存教学设置" }).click();
  await expect(page.getByText("教学设置已保存")).toBeVisible();
  const backwardObservation = await page.evaluate(async () => await (await fetch("/api/keai/plan")).json());
  const backwardTask = backwardObservation.tasks.find((task: { gameId: string }) => task.gameId === "path");
  expect(backwardTask.direction).toBe("backward");
  expect(backwardTask.rangeMax).toBe(3);
  expect(backwardTask.goal).toContain("3以内");

  await page.locator("select").first().selectOption("auto");
  await page.locator("select").nth(1).selectOption("forward");
  await page.getByRole("button", { name: "保存教学设置" }).click();
  await expect(page.getByText("教学设置已保存")).toBeVisible();
  const restoredPlan = await page.evaluate(async () => await (await fetch("/api/keai/plan")).json());
  expect(restoredPlan.tasks.find((task: { gameId: string }) => task.gameId === "path").direction).toBe("forward");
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
  expect(manifest.clips).toHaveLength(35);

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
  await page.getByRole("button",{name:/回到乐园/}).click();
  await page.locator('button[class*="gameCard"]').filter({hasText:"分类小侦探"}).click();
  await expect.poll(async()=>page.evaluate(()=>{
    const state=window as Window & {__keaiAudioPlays?:string[];__keaiSpeechCalls?:number};
    return {clip:state.__keaiAudioPlays?.some(url=>url.includes("goal-classify.mp3"))||false,speech:state.__keaiSpeechCalls||0};
  })).toEqual({clip:true,speech:0});
});

test("Keai personalized curriculum map is limited to early years through Grade 1", async ({ page }) => {
  await page.goto("/keai/curriculum");
  await expect(page.getByRole("heading", { name: "从理解数量，到独立解决问题" })).toBeVisible();
  await expect(page.getByText("课程地图 V1.2 · 当前生产范围：启蒙至小学一年级")).toBeVisible();
  await expect(page.getByText(/五格阵侦探（摆放与遮挡）/)).toBeVisible();
  await expect(page.getByText(/第2或第3天换材料、换排列/)).toBeVisible();
  await expect(page.getByText("4 个学习阶段")).toBeVisible();
  await expect(page.getByText("19 个课程单元")).toBeVisible();
  await expect(page.getByRole("heading", { name: "可爱个性化学习路径" })).toBeVisible();
  await expect(page.getByText("当前以1–4做基线观察")).toBeVisible();
  await expect(page.locator("li").filter({ hasText: "16、17、18遮盖数字侦探作为兴趣挑战" }).first()).toBeVisible();

  const currentLevel = page.locator("details").filter({ hasText: "启蒙进阶｜1–5数量关系" });
  await expect(currentLevel.getByText("1–3点数、一一对应与总量")).toBeVisible();
  const gradeOne = page.locator("details").filter({ hasText: "小学一年级｜基础数学与问题解决" });
  await gradeOne.locator("summary").click();
  await expect(gradeOne.getByText("看图列式与一步应用题")).toBeVisible();
  await expect(page.getByText("小学二年级")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

test("45-minute lesson contains teaching, two games, homework and tracked return flow", async ({page})=>{
  await grantKeaiAccess(page,"all");
  await page.goto("/keai?lesson=01");
  await expect(page.getByRole("heading",{name:"苹果森林 · 数量的秘密"})).toBeVisible();
  await expect(page.getByText("第 1 课 · 45 分钟课堂")).toBeVisible();
  await expect(page.getByRole("heading",{name:"实物教学"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"课后 · 阿姨陪练"})).toBeVisible();
  await expect(page.getByRole("button",{name:"开始这个游戏"})).toHaveCount(2);
  await page.getByRole("button",{name:"标记本次完成"}).first().click();
  await page.getByRole("button",{name:"开始这个游戏"}).first().click();
  for(let i=0;i<3;i++){
    const apples=page.locator('button[aria-label^="点第"]');
    const amount=await apples.count();
    expect(amount).toBeGreaterThanOrEqual(1);
    for(let j=0;j<amount;j++) await apples.nth(j).click();
    await page.locator('[class*="answerChoices"] button').filter({hasText:new RegExp("^"+amount+"$")}).click();
    await expect(page.getByText("学习记录已保存")).toBeVisible();
    await page.getByRole("button",{name:i===2?"完成今天的小冒险":/再来一个小挑战/}).click();
  }
  await page.getByRole("button",{name:/返回本课，继续课堂/}).click();
  await expect(page.getByText("本次已走过游戏组（含跳过）")).toBeVisible();
  await expect(page.getByRole("button",{name:"✓ 本次已走过"})).toBeVisible();
  const response=await page.request.get("/api/keai/dashboard?role=teacher");
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  const rows=data.evidence.filter((item:{sessionId?:string})=>item.sessionId?.startsWith("kl01-a-"));
  expect(rows.length).toBeGreaterThanOrEqual(3);
  const stats=data.lessonGameStats.find((item:{lessonId:string;phase:string;gameId:string})=>item.lessonId==="01"&&item.phase==="a"&&item.gameId==="count");
  expect(stats.rounds).toBeGreaterThanOrEqual(3);
  expect(stats.independent).toBeGreaterThanOrEqual(3);
  expect(stats.validRounds).toBeGreaterThanOrEqual(3);
  expect(stats.targets.length).toBeGreaterThan(0);
  const caregiver=await (await page.request.get("/api/keai/dashboard?role=caregiver")).json();
  expect(caregiver.lessonGameStats.find((item:{lessonId:string;phase:string})=>item.lessonId==="01"&&item.phase==="a").errors).toBeUndefined();
  await page.goto("/keai/dashboard");
  await expect(page.getByRole("heading",{name:"每课 · 每个游戏的学习统计"})).toBeVisible();
  const report=page.locator("article").filter({has:page.getByRole("heading",{name:"课堂游戏一 · 苹果森林巡查"})});
  await expect(report).toContainText("独立率");
  await expect(report).toContainText("练习回合");
});

test("original playground composition survives classroom expansion", async ({page})=>{
  await page.goto("/keai");
  const hero=page.getByRole("heading",{name:/今天，去数字世界/});
  const daily=page.getByRole("heading",{name:"今天的三个小任务"});
  const free=page.getByRole("heading",{name:"还想玩点什么？"});
  const lessons=page.getByRole("heading",{name:"一课一课去探险"});
  for(const heading of [hero,daily,free,lessons]) await expect(heading).toBeVisible();
  const boxes=await Promise.all([hero,daily,free,lessons].map(h=>h.boundingBox()));
  expect(boxes.every((b,i)=>b&&(!i||b.y>boxes[i-1]!.y))).toBeTruthy();
  await expect(page.getByRole("button",{name:/开始今天的探险/})).toHaveCount(1);
  await expect(page.getByRole("button",{name:"开始完整课堂"})).toHaveCount(0);
  await page.getByRole("button",{name:/第 1 课 · 45 分钟.*苹果森林/}).click();
  await expect(page.getByRole("heading",{name:"苹果森林 · 数量的秘密"})).toBeVisible();
  await expect(page.locator('[class*="heroScene"]:visible')).toBeVisible();
  await expect(page.getByRole("heading",{name:"课堂流程"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByRole("button",{name:/返回探险乐园/}).click();
  await expect(hero).toBeVisible();
});

test("100以内 is playable and saves grouped collection evidence", async ({page})=>{
  await grantKeaiAccess(page,"all");
  await page.goto("/keai");
  await page.getByRole("button",{name:"🚀 100 以内"}).click();
  await page.locator('button[class*="gameCard"]').filter({hasText:"小小商店"}).click();
  const target=Number(await page.locator('[class*="targetNumber"]').innerText());
  expect(target).toBeGreaterThan(10);
  expect(target).toBeLessThanOrEqual(29);
  const groups=page.locator('button[aria-label^="选择第"][aria-label*="组"]');
  const singles=page.locator('button[aria-label^="选择第"]:not([aria-label*="组"])');
  for(let i=0;i<Math.floor(target/10);i++)await groups.nth(i).click();
  for(let i=0;i<target%10;i++)await singles.nth(i).click();
  await page.getByRole("button",{name:"装好了！"}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  const data=await page.evaluate(async()=>await(await fetch("/api/keai/dashboard?role=teacher")).json());
  expect(data.evidence.some((x:{gameId:string;rangeMax:number;expected:number})=>x.gameId==="collect"&&x.rangeMax===29&&x.expected===target)).toBe(true);
});

test("continuous practice keeps playing past 12 rounds and shows optional 30 minute reminder", async ({page})=>{
  test.setTimeout(90000);
  await grantKeaiAccess(page,"all");
  await page.clock.install();
  await page.goto("/keai");
  await page.getByRole("checkbox",{name:"自适应进阶"}).uncheck();
  await page.getByRole("button",{name:"🌱 10 以内"}).click();
  await page.getByRole("button",{name:/数字侦探/}).click();
  for(let i=1;i<=12;i++){
    const seq=await page.locator('[class*="sequenceCell"]').allTextContents();
    const hidden=seq.indexOf("?");
    const answer=Number(seq[0])+hidden*((Number(seq.at(-1))-Number(seq[0]))/(seq.length-1));
    await page.locator('[class*="answerChoices"] button').filter({hasText:new RegExp("^"+answer+"$")}).click();
    await expect(page.getByText("学习记录已保存")).toBeVisible();
    if(i<12)await page.getByRole("button",{name:/再来一个小挑战/}).click();
  }
  await expect(page.getByText(/第 12 题/)).toBeVisible();
  await page.getByRole("button",{name:/再来一个小挑战/}).click();
  await expect(page.getByText(/第 13 题/)).toBeVisible();
  const before=await page.locator('[class*="answerChoices"] button').allTextContents();
  await page.clock.fastForward(30*60*1000);
  await expect(page.getByText("🌿 已经探险30分钟啦！")).toBeVisible();
  await expect(page.getByText(/第 13 题/)).toBeVisible();
  await page.getByRole("button",{name:"继续探险",exact:true}).click();
  await expect(page.getByText("🌿 已经探险30分钟啦！")).toHaveCount(0);
  expect(await page.locator('[class*="answerChoices"] button').allTextContents()).toEqual(before);
});

test("new CPA games save independent comparison and part-whole evidence", async ({page})=>{
  await grantKeaiAccess(page,"all");
  await page.goto("/keai");
  await page.getByRole("button",{name:/数量比大小/}).click();
  const sides=page.locator('[class*="mathPair"] > button');
  const a=await sides.nth(0).locator('[class*="groupDisplay"] > div').count();
  const b=await sides.nth(1).locator('[class*="groupDisplay"] > div').count();
  await sides.nth(a>b?0:1).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  await returnToHome(page);
  await page.getByRole("button",{name:/数字好朋友/}).click();
  const total=Number((await page.locator('[class*="bondTotal"] strong').innerText()).match(/\d+/)?.[0]);
  const part=Number(await page.locator('[class*="bondBranches"] strong').first().innerText());
  await page.locator('[class*="answerChoices"] button').filter({hasText:new RegExp("^"+(total-part)+"$")}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  const data=await page.evaluate(async()=>await(await fetch("/api/keai/dashboard?role=teacher")).json());
  expect(data.evidence.some((x:{gameId:string})=>x.gameId==="compare")).toBe(true);
  expect(data.evidence.some((x:{gameId:string})=>x.gameId==="bonds")).toBe(true);
});

test("pattern, geometry and measurement games produce saved evidence", async ({page})=>{
  await grantKeaiAccess(page,"all");
  await page.goto("/keai");
  await page.getByRole("button",{name:/规律列车/}).click();
  const seq=await page.locator('[class*="patternTile"]').allTextContents();
  expect(seq.length).toBeGreaterThanOrEqual(6);
  const hidden=seq.indexOf("?");
  const period=[2,3,4,5,6].find(n=>seq.every((v,i)=>v==="?"||seq[i%n]==="?"||v===seq[i%n]))||2;
  const answer=seq[hidden>=period?hidden-period:hidden+period];
  const palette=["","🔴","🟡","🔵","🟢","🟣","🟠"];
  const code=palette.indexOf(answer);
  await page.getByRole("button",{name:"选择颜色 "+code}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  await returnToHome(page);
  await page.getByRole("button",{name:/形状小侦探/}).click();
  const sides=Number(await page.locator('[class*="shapeGlyph"]').getAttribute("data-sides"));
  await page.getByRole("button",{name:sides+" 条边"}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  await returnToHome(page);
  await page.getByRole("button",{name:/长度小工匠/}).click();
  const units=await page.locator('[class*="measureBar"] i').count();
  await page.getByRole("button",{name:units+" 格"}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  const data=await page.evaluate(async()=>await(await fetch("/api/keai/dashboard?role=teacher")).json());
  for(const gameId of ["pattern","shape","measure"])expect(data.evidence.some((x:{gameId:string})=>x.gameId===gameId)).toBe(true);
});

test("classification, balance and area games record three separate mathematical skills",async({page})=>{
  await grantKeaiAccess(page,"all");
  await page.goto("/keai");
  await page.locator('button[class*="gameCard"]').filter({hasText:"分类小侦探"}).click();
  const item=await page.locator('[class*="classifyObject"]').innerText();
  const category=item.includes("🍎")||item.includes("🍌")||item.includes("🍓")||item.includes("🍐")?"水果":item.includes("🐶")||item.includes("🐱")||item.includes("🐰")||item.includes("🦊")?"动物":item.includes("🚗")||item.includes("🚲")||item.includes("🚌")||item.includes("🚂")?"交通工具":"家居用品";
  await page.getByRole("button",{name:new RegExp(category)}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  await returnToHome(page);
  await page.locator('button[class*="gameCard"]').filter({hasText:"天平平衡"}).click();
  const pans=page.locator('[class*="balancePans"] > div');
  const total=Number((await pans.nth(0).locator("b").innerText()).match(/\d+/)?.[0]);
  const known=Number((await pans.nth(1).locator("b").innerText()).match(/\d+/)?.[0]);
  await page.getByRole("button",{name:String(total-known),exact:true}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  await returnToHome(page);
  await page.locator('button[class*="gameCard"]').filter({hasText:"铺砖小工匠"}).click();
  const area=await page.locator('[class*="areaGrid"] i').count();
  await page.getByRole("button",{name:area+" 块"}).click();
  await expect(page.getByText("学习记录已保存")).toBeVisible();
  const data=await page.evaluate(async()=>await(await fetch("/api/keai/dashboard?role=teacher")).json());
  for(const gameId of ["classify","balance","area"])expect(data.evidence.some((x:{gameId:string})=>x.gameId===gameId)).toBe(true);
});
