import { test, expect } from "@playwright/test";

test("Wuhan map supports zoom, pan, district focus and reset", async ({ page, context }, testInfo) => {
  await page.goto("/wuhan-map/");
  const map = page.getByTestId("wuhan-map-viewport");
  const zoomIn = page.getByRole("button", { name: "放大地图", exact: true });
  const zoomOut = page.getByRole("button", { name: "缩小地图", exact: true });
  const reset = page.getByRole("button", { name: "重置地图", exact: true });
  const scale = page.getByLabel("当前地图缩放倍率");
  const focus = page.getByRole("button", { name: "聚焦当前行政区", exact: true });
  await expect(focus).toBeDisabled();
  await expect(map).toHaveAttribute("viewBox", "0 0 1000 760");
  await expect(scale).toHaveText("100%");
  await zoomIn.click();
  await expect(scale).toHaveText("125%");
  await zoomOut.click();
  await expect(scale).toHaveText("100%");
  await reset.click();
  await map.scrollIntoViewIfNeeded();
  const box = await map.boundingBox();
  if (!box) throw new Error("Map viewport not visible");
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (testInfo.project.name === "mobile-chromium") {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x - 25, y, id: 1 }, { x: x + 25, y, id: 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 60, y, id: 1 }, { x: x + 60, y, id: 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(scale).not.toHaveText("100%");
    const zoomed = await map.getAttribute("viewBox");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 28, y: y + 24, id: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(map).not.toHaveAttribute("viewBox", zoomed!);
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -480);
    await expect(scale).not.toHaveText("100%");
    const zoomed = await map.getAttribute("viewBox");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 45, y + 32, { steps: 8 });
    await page.mouse.up();
    await expect(map).not.toHaveAttribute("viewBox", zoomed!);
    await map.focus();
    await map.press("Home");
    await expect(map).toHaveAttribute("viewBox", "0 0 1000 760");
    await map.press("+");
    await expect(scale).toHaveText("125%");
  }
  await expect(focus).toBeDisabled(); // dragging and pinching must not select a district
  await reset.click();
  await expect(map).toHaveAttribute("viewBox", "0 0 1000 760");
  const district = map.getByRole("button", { name: "筛选武昌区", exact: true });
  // Keyboard selection avoids ambiguous overlapping paths on the small mobile viewport.
  await district.focus();
  await district.press("Enter");
  await expect(focus).toBeEnabled();
  await focus.click();
  await expect(scale).not.toHaveText("100%");
  await reset.click();
  await expect(map).toHaveAttribute("viewBox", "0 0 1000 760");
});
