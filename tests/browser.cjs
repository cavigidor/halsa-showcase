/* Shared set-up: opens the demo from disk and records every console problem and outside request. */
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const HOME = process.env.DEMO_URL || pathToFileURL(path.join(__dirname, "../demo/index.html")).href;

exports.open = async (viewport = { width: 1360, height: 850 }, options = {}) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport, reducedMotion: "reduce", ...options });
  const problems = [], own = HOME.startsWith("file:") ? "file:" : new URL(HOME).origin;
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("requestfailed", (r) => problems.push(`failed: ${r.url()}`));
  page.on("request", (r) => { if (!r.url().startsWith(own) && !r.url().startsWith("data:")) problems.push(`outside request: ${r.url()}`); });
  await page.goto(HOME);
  const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, `#/${hash}`); await page.waitForTimeout(60); };
  return { browser, page, problems, go };
};
