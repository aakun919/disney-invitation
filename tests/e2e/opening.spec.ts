import { test, expect } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173";
const JS_ERRORS: string[] = [];

test.beforeEach(async ({ page }) => {
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") {
      JS_ERRORS.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (e) => JS_ERRORS.push(e.message));
});

test.afterEach(() => {
  // React の StrictMode 関連の二重描画警告などはテスト対象外とするため、
  // 実エラー（pageerror）のみを厳密にチェックする
  const realErrors = JS_ERRORS.filter((m) => !m.includes("Warning:"));
  expect(realErrors).toEqual([]);
  JS_ERRORS.length = 0;
});

test("初回表示: 封筒は勝手に開かず、「招待状をひらく」で開封が始まる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);

  // 開封前: ゲートボタンがあり、本編への入口はまだ無い
  await expect(page.locator(".opening")).toBeVisible();
  const gate = page.getByRole("button", { name: "招待状をひらく" });
  await expect(gate).toBeVisible();
  await expect(page.getByRole("button", { name: "旅のしおりへ" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "演出をスキップ" })).toHaveCount(0);

  // 待っても勝手に開かない
  await page.waitForTimeout(2500);
  await expect(page.getByRole("button", { name: "旅のしおりへ" })).toHaveCount(0);
  await expect(gate).toBeVisible();

  // タップで開封が始まり、メッセージと本編への入口が現れる
  await gate.click();
  const enter = page.getByRole("button", { name: "旅のしおりへ" });
  await expect(enter).toBeVisible({ timeout: 8000 });
  await expect(page.locator("h1.opening__title")).toHaveText("星の夜へのご招待");

  await enter.click();
  await expect(page.locator(".opening")).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible({
    timeout: 10000,
  });
});

test("開封中のSkip操作で演出を待たずに本編へ移行", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);

  await page.getByRole("button", { name: "招待状をひらく" }).click();
  const skip = page.getByRole("button", { name: "演出をスキップ" });
  await expect(skip).toBeVisible({ timeout: 5000 });
  await skip.click();
  await expect(page.locator(".opening")).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible({
    timeout: 10000,
  });
});

test("封筒そのもののタップでも開封が始まる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);

  // 封筒は浮遊アニメーション中のため、実クリック相当のイベントで開封を確かめる
  await page.evaluate(() => {
    document.querySelector<HTMLElement>(".opening__envelope")?.click();
  });
  await expect(page.getByRole("button", { name: "旅のしおりへ" })).toBeVisible({
    timeout: 8000,
  });
});

test("同一タブ内の再訪ではタップでそのまま本編へ進む（sessionStorage）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();

  // 1回目: 開封して本編へ（sessionStorage に done を書き込む）
  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await page.getByRole("button", { name: "演出をスキップ" }).click();
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible();

  // 2回目: 同一タブで再訪 → ゲートは出るが、タップで演出なしに本編へ
  await page.goto(BASE);
  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible({
    timeout: 3000,
  });
  await expect(page.locator(".opening")).not.toBeVisible();
});

test("prefers-reduced-motion: reduce ではタップ後に静止したメッセージが出る", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(BASE);

  const gate = page.getByRole("button", { name: "招待状をひらく" });
  await expect(gate).toBeVisible({ timeout: 5000 });
  await gate.click();

  const enter = page.getByRole("button", { name: "旅のしおりへ" });
  await expect(enter).toBeVisible({ timeout: 5000 });
  await enter.click();
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible({
    timeout: 10000,
  });
});

test("キーボード操作でボタンにフォーカスできる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);

  const button = page.getByRole("button", { name: "招待状をひらく" });
  await expect(button).toBeVisible({ timeout: 5000 });

  let focused = "";
  for (let i = 0; i < 4 && !focused.includes("招待状をひらく"); i++) {
    await page.keyboard.press("Tab");
    focused =
      (await page.evaluate(() => (document.activeElement as HTMLElement)?.textContent)) ?? "";
  }
  expect(focused).toContain("招待状をひらく");
});

test("PC(1440px) でもレイアウトが崩れない", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE);

  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await page.getByRole("button", { name: "旅のしおりへ" }).click({ timeout: 8000 });
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible();
});

test.describe("スクリーンショット", () => {
  test("mobile opening", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "screenshots/e2e-mobile-opening.png" });
  });

  test("mobile after open", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE);
    await page.getByRole("button", { name: "招待状をひらく" }).click();
    await page.getByRole("button", { name: "旅のしおりへ" }).click({ timeout: 8000 });
    await page.screenshot({ path: "screenshots/e2e-mobile-after-open.png" });
  });

  test("desktop opening", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "screenshots/e2e-desktop-opening.png" });
  });

  test("desktop after open", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE);
    await page.getByRole("button", { name: "招待状をひらく" }).click();
    await page.getByRole("button", { name: "旅のしおりへ" }).click({ timeout: 8000 });
    await page.screenshot({ path: "screenshots/e2e-desktop-after-open.png" });
  });
});

test("開封の瞬間に封蝋から光の粒が散る", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);

  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await expect(page.locator(".opening__burst-particle")).toHaveCount(16, { timeout: 3000 });
});
