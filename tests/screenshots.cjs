/* Re-create the README screenshots from the synthetic demo.   npm run screenshots */
const path = require("node:path");
const { open } = require("./browser.cjs");
const out = (name) => path.join(__dirname, "../docs/images", `${name}.png`);

(async () => {
  const { browser, page, problems, go } = await open({ width: 1360, height: 850 }, { deviceScaleFactor: 1.5 });
  const shot = async (name, height = 850) => { await page.setViewportSize({ width: 1360, height }); await page.waitForTimeout(250); await page.screenshot({ path: out(name) }); };
  await shot("overview", 830);
  await go("erp"); await page.click("[data-act=erp-run]"); await page.waitForSelector("[data-act=reset-data]");
  await page.evaluate(() => { document.getElementById("toast").hidden = true; });
  await shot("erp-refresh", 760);
  await go("quality"); await page.click("#t-iss tbody tr:nth-child(3) button"); await shot("data-quality", 1000);
  await go("winback"); const code = await page.evaluate(() => Halsa.app.x.winback.find((w) => Halsa.app.outreach(w.code) === "no_record" && Halsa.engine.recommend(Halsa.app.x, w.code).gaps.length).code);
  await go(`winback/${code}`); await page.check(".picks li:nth-child(1) input"); await page.check(".picks li:nth-child(2) input");
  await shot("win-back", 1130);
  await page.click("form[data-form=followup] [type=submit]");
  await go(`crm/${code}`); await page.fill("[name=outcome]", "Interested, asked for a quote"); await page.fill("[name=note]", "Wants prices before the new term."); await page.click("form[data-form=contact] [type=submit]");
  await page.evaluate(() => { document.getElementById("toast").hidden = true; });
  await go("crm"); await shot("crm", 1000);
  await go(`customers/${code}`); await shot("customer-360", 1100);
  await go("b2b"); await page.click("#tbl tbody button"); await shot("b2b-tracking", 860);
  await page.setViewportSize({ width: 390, height: 844 }); await go("winback"); await page.waitForTimeout(250); await page.screenshot({ path: out("mobile") });
  await browser.close();
  if (problems.length) throw new Error(problems.join("\n"));
})();
