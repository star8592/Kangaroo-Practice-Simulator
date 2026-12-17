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
