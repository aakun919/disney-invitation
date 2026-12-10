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
  const realErrors = JS_ERRORS.filter((m) => !m.includes("Warning:"));
  expect(realErrors).toEqual([]);
  JS_ERRORS.length = 0;
});

/** オープニングをスキップしてプレビュー画面に到達する */
async function reachPreview(page, { width, height }) {
  await page.setViewportSize({ width, height });
  await page.goto(`${BASE}/?unmask=1`);
  // 開封ゲート: 「招待状をひらく」を押してから、スキップ（通常）か本編入口（reduced-motion）を押す
  const gate = page.getByRole("button", { name: "招待状をひらく" });
  try {
    await gate.click({ timeout: 8000 });
  } catch {
    /* gate already passed */
  }
  const skip = page.getByRole("button", { name: "演出をスキップ" });
  const enter = page.getByRole("button", { name: "旅のしおりへ" });
  await Promise.race([
    skip.click({ timeout: 4000 }).catch(() => {}),
    enter.click({ timeout: 4000 }).catch(() => {}),
  ]);
  await expect(page.getByRole("heading", { name: "1日目" }).first()).toBeVisible({
    timeout: 10000,
  });
}

async function scrollToSelector(page, selector: string, block: ScrollLogicalPosition = "start") {
  await page.evaluate(
    ([sel, blk]) => {
      document.querySelector(sel)?.scrollIntoView({ block: blk, behavior: "instant" as ScrollBehavior });
    },
    [selector, block] as const
  );
  await page.waitForTimeout(450);
}

test("S13+S12: スクロール誘導は消え、戻るボタンで先頭に戻れる（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const cue = page.locator(".scroll-cue");
  await expect(cue).not.toHaveClass(/is-hidden/);
  const backToTop = page.locator(".back-to-top");
  await expect(backToTop).not.toHaveClass(/is-visible/);

  await page.evaluate(() => window.scrollTo(0, 2000));
  await expect(cue).toHaveClass(/is-hidden/);
  await expect(backToTop).toHaveClass(/is-visible/);

  await backToTop.click();
  await page.waitForFunction(() => window.scrollY < 10, null, { timeout: 5000 });
});

test("S08: スクロールスパイが今いる日の行を示す（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  await scrollToSelector(page, "#day2");
  await expect(page.locator('a.intro__overview-item[href="#day2"]')).toHaveClass(/is-current/);
  await expect(page.locator('a.intro__overview-item[href="#day2"]')).toHaveAttribute(
    "aria-current",
    "true"
  );

  await scrollToSelector(page, "#departure");
  await expect(page.locator('a.intro__overview-item[href="#departure"]')).toHaveClass(
    /is-current/
  );
  await expect(page.locator('a.intro__overview-item[href="#day2"]')).not.toHaveClass(
    /is-current/
  );
});

test("S10: タイムラインの金の線が読み進めで伸びる（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const readProgress = () =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#day1 .timeline");
      return parseFloat(el?.style.getPropertyValue("--tl-progress") || "0");
    });

  expect(await readProgress()).toBeLessThan(0.05);

  await scrollToSelector(page, "#day1 .timeline", "center");
  await expect.poll(readProgress, { timeout: 5000 }).toBeGreaterThan(0.25);

  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("#day1 .timeline");
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY + el.offsetHeight;
      window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
    }
  });
  await expect.poll(readProgress, { timeout: 5000 }).toBe(1);
});

test("S09: 出発の事実と確定した時刻にマーカーが付く（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const marker = page.locator(".marker-sweep");
  await expect(marker).toHaveCount(1);
  await expect(marker).toContainText("のぞみ46号");

  // 確定した時刻: 往路の列車・チェックイン・復路の列車
  await expect(page.locator(".timeline__time--confirmed")).toHaveCount(3);
});

test("S01+S16: ヒーローは横から、カードはフリップで登場する（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  await expect(page.locator("#departure .section-hero")).toHaveClass(/reveal--left/);
  await expect(page.locator("#day1 .section-hero")).toHaveClass(/reveal--right/);
  await expect(page.locator("#day2 .section-hero")).toHaveClass(/reveal--left/);

  const card = page.locator("#departure .timeline__item").first();
  await expect(card).toHaveClass(/reveal--flip/);
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveClass(/is-visible/);
});

test("S14: アーチ映像は中央に来たら色づく（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const frame = page.locator(".entrance__frame");
  await expect(frame).not.toHaveClass(/is-colorized/);

  await scrollToSelector(page, ".entrance__frame", "center");
  await expect(frame).toHaveClass(/is-colorized/);
  const filter = await page.evaluate(() => {
    const media = document.querySelector(".entrance__media");
    return media ? getComputedStyle(media).filter : "";
  });
  // 色づきの遷移が終わるまで待つ
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const media = document.querySelector(".entrance__media");
          return media ? getComputedStyle(media).filter : "";
        }),
      { timeout: 5000 }
    )
    .toBe("none");
  expect(filter).not.toBe("");
});

test("reduced-motion: 線は全長で静止し、映像は最初からカラー（390px）", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await reachPreview(page, { width: 390, height: 844 });

  const progress = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("#day1 .timeline");
    return el?.style.getPropertyValue("--tl-progress");
  });
  expect(progress).toBe("1");

  const filter = await page.evaluate(() => {
    const media = document.querySelector(".entrance__media");
    return media ? getComputedStyle(media).filter : "";
  });
  expect(filter).toBe("none");
});

test("読了プログレス: 上部の金の線が読み進めで伸びる（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const bar = page.locator(".reading-progress__bar");
  await expect(bar).toHaveCount(1);
  const scaleOf = async () =>
    bar.evaluate((el) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return m.a;
    });
  expect(await scaleOf()).toBeLessThan(0.05);

  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await page.waitForTimeout(500);
  expect(await scaleOf()).toBeGreaterThan(0.8);
});

test("タイトルに金箔シマーが付く（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const title = page.locator(".intro__title");
  await expect(title).toHaveClass(/gold-text--shimmer/);
  const anim = await title.evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toContain("gold-shimmer");
});

test("雲マスク: アトラクションは直前まで？？？で隠れる（390px）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);
  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await page.getByRole("button", { name: "演出をスキップ" }).click({ timeout: 5000 }).catch(() => {});

  // 旅行前（現在は2026年）なのでアトラクションは雲の中
  const masked = page.locator(".timeline__item--masked");
  await expect(masked.first()).toBeVisible({ timeout: 10000 });
  await expect(masked.first().locator(".timeline__title--masked")).toHaveText("？？？");
  await expect(masked.first().locator(".timeline__cloud")).toHaveCount(1);
  // 本当のタイトルは見えない
  await expect(page.getByText("入園・パーク内を楽しむ")).toHaveCount(0);
});

test("雲マスク: 当日の開始3時間前から雲が晴れる（390px）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // 2027-03-13 06:30 JST: 1日目の10:00開始アトラクションはまだ雲の中（公開は07:00）
  await page.clock.install({ time: new Date("2027-03-13T06:30:00+09:00") });
  await page.goto(BASE);
  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await page.getByRole("button", { name: "演出をスキップ" }).click({ timeout: 5000 }).catch(() => {});

  const day1 = page.locator("#day1");
  await expect(day1.locator(".timeline__item--masked")).toHaveCount(1);

  // 07:30（開始3時間前を過ぎた）: 1日目は公開、2日目はまだ雲の中
  await page.clock.setFixedTime(new Date("2027-03-13T07:30:00+09:00"));
  await page.reload();
  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await page.getByRole("button", { name: "旅のしおりへ" }).click({ timeout: 5000 }).catch(() => {});
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toBeVisible({
    timeout: 10000,
  });
  await expect(day1.locator(".timeline__item--masked")).toHaveCount(0);
  await expect(page.locator("#day2 .timeline__item--masked")).toHaveCount(1);
});

test("雲マスク解除演出: ?unmask=1 プレビューで画面内に入ると雲が晴れる（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  // プレビューでも最初は雲の中（本番と同じ見た目から始まる）
  const day1 = page.locator("#day1");
  const masked = day1.locator(".timeline__item--masked");
  await expect(masked).toHaveCount(1);
  await expect(masked.locator(".timeline__cloud")).toHaveCount(1);
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toHaveCount(0);

  // 画面内に入れると解除演出が再生され、雲が消えてタイトルが現れる
  await masked.scrollIntoViewIfNeeded();
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toBeVisible({
    timeout: 10000,
  });
  await expect(day1.locator(".timeline__cloud")).toHaveCount(0);
  await expect(day1.locator(".timeline__item--masked")).toHaveCount(0);

  // 解除後もカード自体が透明になっていないこと（is-visible が再描画で消える回帰の防止）
  const revealedCard = day1.locator(".timeline__item", { hasText: "入園・パーク内を楽しむ" });
  await expect
    .poll(() => revealedCard.evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 })
    .toBe("1");
});

test("雲マスク解除演出: プレビューでは雲が一拍見えてから晴れ、もう一度再生できる（390px）", async ({ page }) => {
  await reachPreview(page, { width: 390, height: 844 });

  const day1 = page.locator("#day1");
  const masked = day1.locator(".timeline__item--masked");
  await expect(masked).toHaveCount(1);

  // 画面内に入れた直後は雲の状態が一拍残る（登場と重ならない）
  await masked.scrollIntoViewIfNeeded();
  await expect(day1.locator(".timeline__cloud")).toHaveCount(1);
  await expect(day1.getByRole("heading", { name: "？？？" })).toBeVisible();

  // その後、雲が晴れてタイトルが現れる
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toBeVisible({
    timeout: 10000,
  });
  await expect(day1.locator(".timeline__cloud")).toHaveCount(0);

  // 「もう一度」で雲に戻り、再び晴れる
  await day1.getByRole("button", { name: "雲の演出をもう一度" }).click();
  await expect(day1.locator(".timeline__item--masked")).toHaveCount(1);
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toBeVisible({
    timeout: 10000,
  });
  await expect(day1.locator(".timeline__cloud")).toHaveCount(0);

  // 再生後もカードが透明になっていないこと
  const replayedCard = day1.locator(".timeline__item", { hasText: "入園・パーク内を楽しむ" });
  await expect
    .poll(() => replayedCard.evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 })
    .toBe("1");
});

test("雲マスク解除演出: reduced-motion では雲が残らず即時に公開される（390px）", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await reachPreview(page, { width: 390, height: 844 });

  const day1 = page.locator("#day1");
  const masked = day1.locator(".timeline__item--masked");
  await expect(masked).toHaveCount(1);

  await masked.scrollIntoViewIfNeeded();
  // 演出の途中状態（--revealing）を挟まず、雲は消えてタイトルが見える
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toBeVisible({
    timeout: 5000,
  });
  await expect(day1.locator(".timeline__cloud")).toHaveCount(0);
  await expect(day1.locator(".timeline__cloud--revealing")).toHaveCount(0);
});

test("雲マスク解除演出: 当日に開始3時間前を迎えるとリロードなしで雲が晴れる（390px）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // 2027-03-13 06:30 JST: 10:00開始アトラクションはまだ雲の中（公開は07:00）
  await page.clock.install({ time: new Date("2027-03-13T06:30:00+09:00") });
  await page.goto(BASE);
  await page.getByRole("button", { name: "招待状をひらく" }).click();
  await page.getByRole("button", { name: "演出をスキップ" }).click({ timeout: 5000 }).catch(() => {});

  const day1 = page.locator("#day1");
  await expect(day1.locator(".timeline__item--masked")).toHaveCount(1);

  // 07:31 まで時計を進める（20秒間隔の再判定→解除演出600ms→公開）。
  // runFor は rAF ループまで全部回してしまうため、タイマーを最大1回だけ発火させる fastForward を使う
  await page.clock.fastForward(61 * 60 * 1000);
  await expect(day1.getByRole("heading", { name: "入園・パーク内を楽しむ" })).toBeVisible({
    timeout: 10000,
  });
  await page.clock.fastForward(1000);
  await expect(day1.locator(".timeline__cloud")).toHaveCount(0);
  await expect(day1.locator(".timeline__item--masked")).toHaveCount(0);
  // 2日目はまだ雲の中
  await expect(page.locator("#day2 .timeline__item--masked")).toHaveCount(1);
});
