/* Real-browser checks of the demo.   npx playwright install chromium && npm run test:browser */
const test = require("node:test");
const assert = require("node:assert/strict");
const { open } = require("./browser.cjs");
const control = require("../data/synthetic/control_totals.json");
const PAGES = ["overview", "customers", "customers/C-1082", "winback", "crm", "crm/C-1014", "b2b", "inventory", "quality", "erp", "about"];
const text = (page, s) => page.locator(s).first().innerText();
const refresh = async ({ page, go }) => { await go("erp"); await page.click("[data-act=erp-run]"); await page.waitForSelector("[data-act=reset-data]"); };

async function session(run, viewport, options) {
  const s = await open(viewport, options);
  try { await run(s); assert.deepEqual(s.problems, []); } finally { await s.browser.close(); }
}

test("the complete walkthrough, from ERP refresh to outreach status", () => session(async (s) => {
  const { page } = s, dock = () => text(page, ".dock .say b");
  const at = async (n) => assert.match(await dock(), new RegExp(`Step ${n} of 9`));
  const next = async () => { await page.click(".dock a.btn, .dock [data-act=guide-next]"); await page.waitForTimeout(60); };
  await page.click("[data-act=guide-start]"); await at(1);
  await page.click("[data-act=erp-run]"); await page.waitForSelector("[data-act=reset-data]");
  assert.match(await text(page, ".log"), /429/); await at(2);
  await next(); await at(2);                                   // now on the data quality page
  await page.click("#t-iss tbody button");
  assert.match(await text(page, ".issue"), /What was done/);
  await next(); await at(3);
  assert.match(await text(page, ".panel.mark"), /Dormant customers/);
  await next(); await at(4);
  await page.click("#tbl tbody tr:not(:has(.info, .warn)) a"); await page.waitForTimeout(60); await at(5);
  const code = (await page.evaluate(() => location.hash)).split("/")[2];
  assert.ok(control.refreshed.winback.some((w) => w.code === code));
  await next();
  assert.match(await page.evaluate(() => location.hash), new RegExp(`customers/${code}`));
  await next(); await at(6);
  const product = await text(page, ".picks b");
  await page.check(".picks li:nth-child(1) input");
  await page.check(".picks li:nth-child(2) input"); await at(7);
  assert.ok((await page.inputValue("[name=next]")).includes(product));
  await page.click("form[data-form=followup] [type=submit]"); await at(8);
  await next();
  await page.fill("[name=outcome]", "Interested, asked for a quote");
  await page.fill("[name=note]", "<img src=x onerror=alert(1)> call after 14:00");
  await page.click("form[data-form=contact] [type=submit]");
  assert.match(await text(page, ".timeline"), /<img src=x/); await at(9);
  await next(); await next();
  assert.match(await dock(), /Walkthrough complete/);
  const row = await text(page, "tr.marked");
  assert.ok(row.includes(code));
  assert.match(row, /Follow-up planned/);
  await page.reload();
  assert.match(await text(page, ".asof"), /30 Nov 2026/);
}));

test("figures on screen equal the control totals before and after the refresh", () => session(async (s) => {
  const { page, go } = s;
  const tiles = async () => (await page.locator(".stats strong").allInnerTexts());
  const expect = (y) => [`₺${(y.revenue / 1e6).toFixed(1)}M`, String(y.customers), String(y.orders), `₺${Math.round(y.average_order / 1000)}K`, `${(y.b2b_share * 100).toFixed(1)}%`];
  assert.deepEqual(await tiles(), expect(control.baseline.ytd));
  await refresh(s); await go("overview");
  assert.deepEqual(await tiles(), expect(control.refreshed.ytd));
  await go("quality");
  assert.deepEqual((await page.locator(".equation strong").allInnerTexts()).map(Number),
    ["received", "published", "held", "duplicates", "out_of_scope"].map((k) => control.refresh[k]));
}));

test("failed refreshes publish nothing", () => session(async (s) => {
  const { page, go } = s;
  for (const kind of ["auth", "down"]) {
    await go("erp"); await page.selectOption("[data-act=erp-case]", kind); await page.click("[data-act=erp-run]");
    await page.waitForSelector("[role=alert]:not([hidden])");
    assert.match(await text(page, ".notice.bad"), /Nothing was published/);
    assert.match(await text(page, ".asof"), /31 Oct 2026/);
  }
}));

test("search, filters, sorting, paging and drill-downs", () => session(async (s) => {
  const { page, go } = s, rows = () => page.locator("#tbl tbody tr.go");
  await go("customers");
  await page.fill("#tbl [type=search]", "ISTANBUL");
  const names = await rows().allInnerTexts();
  assert.ok(names.length > 0 && names.every((n) => n.includes("Istanbul")));
  await page.fill("#tbl [type=search]", "zzz");
  assert.match(await text(page, "#tbl .empty"), /Nothing matches/);
  await page.fill("#tbl [type=search]", "");
  await page.click("#tbl [data-step='1']");
  assert.match(await text(page, "#tbl .pager"), /page 2/);
  await page.click("[data-seg=dormant]");
  assert.match(await text(page, "#tbl .pager"), new RegExp(`^${control.baseline.segments.dormant} of 102`));
  await page.click("#tbl th[data-k=last] button");
  const years = (await page.locator("#tbl tbody td:last-child").allInnerTexts()).map((d) => +d.slice(-4));
  assert.deepEqual(years, [...years].sort((a, b) => b - a));
  await rows().first().click();
  assert.match(await text(page, ".tags"), /Dormant/);
  await page.click("#t-orders tbody button");
  assert.ok(await page.locator("#t-orders .lines li").count() > 0);
  await go("overview");
  await page.selectOption("[data-act=rep]", "R2");
  assert.notEqual(await text(page, ".stats strong"), `₺${(control.baseline.ytd.revenue / 1e6).toFixed(1)}M`);
  await page.click("[data-act=clear-filters]");
  await page.locator("#c-month rect[data-i='2']").click();
  assert.equal(await page.inputValue("[data-act=from]"), "2026-03-01");
  assert.equal(await page.inputValue("[data-act=to]"), "2026-03-31");
  await go("inventory?status=excess");
  assert.match(await text(page, "#t-stock .pager"), new RegExp(`^${control.baseline.inventory.excess} of`));
  await page.click("#t-stock tbody button");
  assert.match(await text(page, "#t-stock .detail"), /bought it most/);
  await go("b2b"); await page.click("[data-k=verify]");
  assert.match(await text(page, "#tbl .pager"), /^7 of/);
}));

test("charts show values on hover", () => session(async ({ page }) => {
  await page.locator("#c-month rect[data-i='4']").hover();
  assert.match(await text(page, ".tip"), /May 2026[\s\S]*₺/);
}));

test("CRM rules and the proposed sync", () => session(async (s) => {
  const { page, go } = s, closed = await page.evaluate(() => HALSA_DATA.customers.find((c) => c.closed).code);
  await go(`crm/${closed}`);
  await page.click("form[data-form=followup] [type=submit]");
  assert.match(await text(page, "form[data-form=followup] .error"), /account is closed/);
  await page.fill("[name=on]", "2026-12-24"); await page.fill("[name=outcome]", "x"); await page.click("form[data-form=contact] [type=submit]");
  assert.match(await text(page, "form[data-form=contact] .error"), /cannot be after today/);
  await go("crm");
  await page.click("[data-act=sync]");
  const box = page.locator("section:has([data-act=sync])");
  assert.match(await box.innerText(), /Will retry[\s\S]*mock CRM: 4/);
  await page.click("[data-act=sync]");
  assert.doesNotMatch(await box.innerText(), /Will retry/);
  assert.match(await box.innerText(), /mock CRM: 4/);
  await page.click("[data-act=sync-reset]"); await page.selectOption("[data-act=sync-case]", "unmapped"); await page.click("[data-act=sync]");
  assert.match(await box.innerText(), /customer not mapped/);
}));

for (const [name, viewport] of [["desktop", { width: 1360, height: 850 }], ["tablet", { width: 900, height: 1100 }], ["phone", { width: 390, height: 844 }]])
  test(`${name}: every page fits, in English and Turkish`, () => session(async (s) => {
    const { page, go } = s;
    await refresh(s);
    for (const lang of ["en", "tr"]) {
      await page.click(`[data-lang=${lang}]`);
      for (const p of PAGES) {
        await go(p);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${p} overflows`);
        assert.ok((await text(page, "h1")).length > 1);
      }
    }
    assert.equal(await page.evaluate(() => document.documentElement.lang), "tr");
    if (name === "phone") { await page.click(".menu"); await page.click("nav a[href='#/b2b']"); assert.ok(await page.locator("nav").isHidden()); }
  }, viewport));
