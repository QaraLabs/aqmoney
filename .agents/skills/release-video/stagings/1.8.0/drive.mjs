// 1.8.0: filters inside the search field, planned operations in the list, and how long the
// money lasts on Trends. Run by scripts/capture.mjs; see the story in story.html.

const ROWS = '[data-slot="card"]:has([role=list])';
const LIST = '[data-slot="combobox-content"]';
const SEARCH = '[data-slot="input-group"]:has([role=combobox])';
const PANE = '[data-slot="card"] >> nth=-1';

export default async function drive({ page, beat, open }) {
  // 1 · Filters in the search field: a field, then its value
  await open("/transactions");
  const search = page.getByRole("combobox").first();
  await beat("start", { search: SEARCH, list: ROWS });
  await search.click();
  const FIELD = '[role=option]:has-text("Category") >> nth=0';
  await page.locator(FIELD).hover();
  await beat("fields", { search: SEARCH, list: LIST, field: FIELD });
  await page.locator(FIELD).click();
  const VALUE = '[role=option]:has-text("Groceries") >> nth=0';
  await page.locator(VALUE).hover();
  await beat("values", { search: SEARCH, list: LIST, value: VALUE });
  await page.locator(VALUE).click();
  await page.keyboard.press("Escape");
  await page.mouse.move(5, 5);
  await beat("filtered", { search: SEARCH, list: ROWS });

  // 2 · Planned operations above today; the check opens the editor on the plan's values
  await open("/transactions");
  const RECORD = 'button[aria-label="Save as transaction"], a[aria-label="Save as transaction"]';
  await beat("planned", { list: ROWS, record: RECORD });
  await page.locator(RECORD).first().click();
  await page.getByText("Scan receipt").waitFor();
  await page.mouse.move(5, 5);
  await beat("record", { pane: PANE });

  // 3 · How long the money lasts without income
  await open("/trends");
  await beat("trends", {
    card: '[data-slot="card"] >> nth=0',
    runway: 'text="Lasts without income"',
  });
}
