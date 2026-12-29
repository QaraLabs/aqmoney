import { launch } from "./lib.mjs";
const out = process.argv[2];
const browser = await launch();
for (const [tag, app] of [[process.argv[3], "http://localhost:3100"]]) {
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: scheme,
      locale: "en-GB",
      reducedMotion: "reduce",
    });
    await ctx.addCookies([{ name: "PARAGLIDE_LOCALE", value: "en", url: app }]);
    const page = await ctx.newPage();
    await page.goto(`${app}/demo?redirect=${encodeURIComponent("/transactions?open=new")}`);
    await page.waitForLoadState("networkidle");
    await page.waitForSelector('[data-slot="card"]');
    const editor = async () => {
      const box = await page.locator('button:has-text("Save")').last().boundingBox();
      return { x: box.x - 24, y: 0, width: box.width + 48, height: 560 };
    };
    // add Groceries and Taxi, then open the list from the add button
    await page.locator('button:has-text("Category")').first().click();
    await page.locator('[role=option]:has-text("Groceries")').click();
    await page.keyboard.press("Escape");
    await page.locator('button[aria-label="Add a category"]').click();
    await page.locator('[role=option]:has-text("Taxi")').click();
    await page.keyboard.press("Escape");
    await page.locator('button[aria-label="Add a category"]').click();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${tag}-list-${scheme}.png`, clip: await editor() });
    if (tag === "after") {
      await page.keyboard.press("Escape");
      await page.locator('button[aria-label^="Replace Food"]').click();
      await page.mouse.move(5, 5);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}/after-replace-${scheme}.png`, clip: await editor() });
    }
    await ctx.close();
  }
}
await browser.close();
