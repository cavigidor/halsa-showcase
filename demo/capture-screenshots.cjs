const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const demo = pathToFileURL(path.join(__dirname, "index.html")).href;
const output = path.join(root, "docs", "images");

async function main() {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
    const errors = [];
    const remote = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      if (!request.url().startsWith("file:")) remote.push(request.url());
    });
    await page.goto(demo);
    await page.getByRole("heading", { name: "Dashboard overview" }).waitFor();
    assert.equal(await page.locator("#kpis article").count(), 4);
    assert.equal(await page.locator(".bar").count(), 6);
    assert.equal(await page.locator("#kpis article").nth(1).locator("strong").textContent(), "25");
    assert.equal(await page.getByText("Synthetic Data / Illustrative Demo").isVisible(), true);

    const captures = [];
    const capture = async name => {
      await page.evaluate(() => document.fonts.ready);
      captures.push([name, await page.screenshot({ fullPage: true, animations: "disabled" })]);
    };
    await capture("dashboard-overview");

    await page.getByRole("link", { name: "B2B tracking" }).click();
    await page.getByRole("heading", { name: "B2B tracking", exact: true }).waitFor();
    const b2b = page.locator("#b2b-rows tr");
    assert.equal(await b2b.count(), 8);
    await capture("b2b-tracking");
    await page.getByRole("searchbox", { name: "Search" }).fill("DEMO-106");
    assert.equal(await b2b.count(), 1);
    assert.match(await b2b.textContent(), /Needs review/);
    await page.getByRole("searchbox", { name: "Search" }).clear();
    await page.getByLabel("B2B Kaydı").selectOption("registered");
    assert.equal(await b2b.count(), 5);
    await page.getByLabel("İzahat").selectOption({ label: "Registered · B2B purchases in Q1 only" });
    assert.equal(await b2b.count(), 1);
    assert.match(await b2b.textContent(), /DEMO-104/);
    await page.getByLabel("B2B Kaydı").selectOption("review");
    assert.equal(await page.getByText("No customers match these filters.").isVisible(), true);

    await page.getByRole("link", { name: "Customer insights" }).click();
    await page.getByRole("heading", { name: "Customer insights", exact: true }).waitFor();
    assert.equal(await page.locator("#customer-rows tr").count(), 8);
    await capture("customer-insights");
    await page.getByLabel("Sales trend").selectOption({ label: "Inactive in Q2" });
    assert.match(await page.locator("#customer-rows").textContent(), /DEMO-105/);
    assert.equal(await page.locator("#customer-rows tr").count(), 1);
    assert.match(await page.locator("#customer-rows").textContent(), /[-−]100%/u);

    await page.setViewportSize({ width: 390, height: 820 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(await page.locator("#customers .table-wrap").evaluate(box => box.scrollWidth > box.clientWidth), true);
    assert.deepEqual(errors, []);
    assert.deepEqual(remote, []);

    await mkdir(output, { recursive: true });
    for (const [name, bytes] of captures) {
      await writeFile(path.join(output, name + ".png"), bytes);
      console.log(name + ".png " + createHash("sha256").update(bytes).digest("hex"));
    }
    console.log("Browser checks passed for all three views, search, filters, mobile overflow and offline loading.");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
