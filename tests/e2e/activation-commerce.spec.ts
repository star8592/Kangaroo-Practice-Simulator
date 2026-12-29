import {expect,test} from "@playwright/test";

test("buyer can enter a voucher and sees successful activation",async({page})=>{
  await page.route("**/api/activation/redeem",route=>route.fulfill({
    status:200,contentType:"application/json",
    body:JSON.stringify({ok:true,orderId:"ord_e2e_activation_success"}),
  }));
  await page.goto("/activation");
  await expect(page.getByRole("heading",{name:"输入卡密，立即激活"})).toBeVisible();
  const code=page.getByLabel("卡密");
  await code.fill("a".repeat(32));
  await expect(page.getByRole("button",{name:"立即激活"})).toBeEnabled();
  await page.getByRole("button",{name:"立即激活"}).click();
  await expect(page.getByText("激活成功")).toBeVisible();
  await expect(page.getByRole("link",{name:"进入我的账户"})).toHaveAttribute("href","/account");
});

test("buyer sees the backend validation reason rather than a generic failure",async({page})=>{
  await page.route("**/api/activation/redeem",route=>route.fulfill({
    status:404,contentType:"application/json",
    body:JSON.stringify({error:"INVALID_CODE"}),
  }));
  await page.goto("/activation");
  await page.getByLabel("卡密").fill("b".repeat(32));
  await page.getByRole("button",{name:"立即激活"}).click();
  await expect(page.getByRole("alert").filter({hasText:"卡密不正确，请检查后重试。"})).toHaveText("卡密不正确，请检查后重试。");
});

test("admin activation workbench stays behind verified administrator login",async({page})=>{
  await page.goto("/admin/commerce/activation");
  await expect(page).toHaveURL(/\/admin\/login(?:\?|$)/);
});
