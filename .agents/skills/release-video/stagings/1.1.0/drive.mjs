// 1.1.0: GitHub-style search, the Summary pane, a range of days on the spending chart.
// Run by scripts/capture.mjs; see the story in story.html.

/** The last whole month, which the demo fills from its first day to its last. */
function lastMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const SEARCH = '[data-slot="input-group"]:has([role=combobox])';
const LIST = '[data-slot="combobox-content"]';
const ROWS = '[data-slot="card"]:has([role=list])';
const TOGGLE = 'button[aria-label="Summary"]';

export default async function drive({ page, beat, open }) {
  const month = lastMonth();

  // 1 · Search like GitHub: an empty field offers the filters, a filter offers its values
  await open(`/transactions?month=${month}`);
  const search = page.getByRole("combobox", { name: "Search transactions" });
  await beat("start", { search: SEARCH, list: ROWS });
  await search.click();
  const TYPE_KEY = '[role=option]:has-text("type:")';
  // hover what the cursor will click, so the frame shows the app's own highlight
  await page.locator(TYPE_KEY).hover();
  await beat("keys", { search: SEARCH, list: LIST, key: TYPE_KEY });
  await page.locator(TYPE_KEY).click();
  // picking a qualifier leaves the list open on its values
  const EXPENSE = '[role=option]:has-text("Expense")';
  await page.locator(EXPENSE).hover();
  await beat("values", { search: SEARCH, list: LIST, value: EXPENSE });
  await page.locator(EXPENSE).click();
  // the pointer off the list, so no row shows a hover
  await page.mouse.move(5, 5);
  // picking a value ends the token and closes the list; the rest is typed, one beat per step
  await page.locator(LIST).waitFor({ state: "hidden" });
  await beat("type-0", { search: SEARCH, list: ROWS });
  for (const [i, text] of ["am", "ount:>", "50", "00"].entries()) {
    await search.pressSequentially(text, { delay: 30 });
    // (a half-typed word is a free-text search that matches nothing, so no list yet)
    await beat(`type-${i + 1}`, { search: SEARCH });
  }
  // the list closes itself on "amount:" (it has no values); click off to settle the field
  await page.locator(LIST).waitFor({ state: "hidden" });
  await page.mouse.click(1000, 60);
  // the toggle moves left once the pane opens, so the cursor aims at it here
  await beat("filtered", { search: SEARCH, list: ROWS, toggle: TOGGLE });

  // 2 · Summary: what the filtered list adds up to, beside it
  // (by its label: the tooltip trigger takes over the toggle's data-slot)
  await page.locator(TOGGLE).click();
  await page.waitForSelector("#summary-title");
  await page.mouse.move(5, 5);
  await beat("summary", {
    pane: 'section[aria-labelledby="summary-title"]',
    toggle: TOGGLE,
    list: ROWS,
  });

  // 3 · A range of days: drag across the spending chart
  await open(`/overview?month=${month}`);
  const frame = page.locator('[data-slot="chart-frame"]').first();
  await frame.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -16));
  // Days map to x through the x axis's tick labels. The y axis has a "0" label too, so take
  // only the labels on the lowest row, and fit the line through the smallest and largest day.
  const labels = await frame.evaluate((el) =>
    [...el.querySelectorAll("svg text")].flatMap((t) => {
      const text = t.textContent ?? "";
      const box = t.getBoundingClientRect();
      return /^\d+$/.test(text) ? { day: Number(text), x: box.x + box.width / 2, y: box.y } : [];
    }),
  );
  const bottom = Math.max(...labels.map((t) => t.y));
  const ticks = labels.filter((t) => Math.abs(t.y - bottom) < 2).sort((p, q) => p.day - q.day);
  const [lo, hi] = [ticks[0], ticks.at(-1)];
  const xOf = (day) => lo.x + ((hi.x - lo.x) * (day - lo.day)) / (hi.day - lo.day);
  const svg = await frame.locator("svg[tabindex]").boundingBox();
  const y = svg.y + svg.height * 0.45;
  const at = (day) => ({ x: xOf(day), y, width: 0, height: 0 });
  const CHART = '[data-slot="card"]:has([data-slot="chart-frame"])';
  const LIST_HEAD = '[data-slot="card"]:has([role=list]) [data-slot="card-header"]';
  await beat("chart", { chart: CHART, d8: at(8), d16: at(16) });
  // a frame per day the drag crosses, for stop-motion
  await page.mouse.move(xOf(8), y);
  await page.waitForTimeout(150);
  await page.mouse.down();
  for (let day = 9; day <= 16; day++) {
    await page.mouse.move(xOf(day), y, { steps: 4 });
    await beat(`drag-${day}`, { chart: CHART, at: at(day) });
  }
  await page.mouse.up();
  // the pointer off the plot, so no hover tooltip sits over the range
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  await beat("range", { chart: CHART, head: LIST_HEAD });
}
