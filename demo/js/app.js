/* State, routing, the guided walkthrough and user actions. Nothing leaves the browser tab. */
(function () {
  "use strict";
  const H = globalThis.Halsa, E = H.engine, ui = H.ui, data = globalThis.HALSA_DATA, { html, t, N, date } = ui;
  const $ = (s, el = document) => el.querySelector(s), KEY = "halsa-demo-3", calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fresh = () => ({ lang: "en", refreshed: false, filters: { period: "ytd", from: "", to: "", rep: "" }, picks: {}, crm: structuredClone(data.crm), version: 1,
    outbox: data.crm.followups.map((f) => ({ key: `${f.code}:followup:1`, code: f.code, due: f.due, status: "pending", attempts: 0 })), remote: [], syncCase: "lost", guide: { on: false, done: {}, code: null } });
  let state = fresh();
  try { state = { ...state, ...JSON.parse(sessionStorage.getItem(KEY) || "{}") }; } catch { /* storage is optional */ }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage is optional */ } };
  ui.lang = state.lang;

  const base = E.unpack(data), before = E.analyse(data, base, "baseline"), today = data.params.crmToday;
  const idle = (kind = "limit") => ({ kind, stage: -1, busy: false, error: null, log: [], notes: [] });
  const byDue = (a, b) => (a.due + a.code < b.due + b.code ? -1 : 1);
  const app = (H.app = {
    data, state, today, before, x: before, refreshed: null, run: idle(),
    customers: new Map(data.customers.map((c) => [c.code, c])), products: new Map(data.products.map((p) => [p.sku, p])),
    contacts: (code) => state.crm.interactions.filter((i) => i.code === code).sort((a, b) => (a.on === b.on ? b.id - a.id : a.on < b.on ? 1 : -1)),
    followup(code) { const f = state.crm.followups.find((v) => v.code === code); return f ? { ...f, state: E.dueState(f.due, today) } : null; },
    outreach(code) { const f = app.followup(code); return E.outreach(app.x.orderDays.get(code) || [], app.contacts(code).map((i) => i.on), f && f.state); },
    queue: () => E.queue(state.crm.followups.map((f) => ({ ...f, state: E.dueState(f.due, today) })).sort(byDue), app.x.winback, app.x.declines),
    picked: (code) => state.picks[code] || [],
    filter(f) { Object.assign(state.filters, f); render(); },
  });
  function publish(result) { app.refreshed = result; app.x = E.analyse(data, base.concat(result.validation.published), "batch"); state.refreshed = true; }
  if (state.refreshed) { publish(E.refresh(data, { 2: 429 })); app.run = finished(app.refreshed); }

  function finished(r) {
    const v = r.validation;
    return { ...idle(), stage: 5, log: r.log, notes: [t("{n} records", { n: v.received }), t("one format for both sources"), t("{a} published, {b} held", { a: v.published.length, b: v.held.length }), t("{a} of {b} orders match", { a: r.reconciliation.filter((q) => q.status === "matched").length, b: r.reconciliation.length }), t("data to {d}", { d: date(data.params.batchAsof) })] };
  }

  /* ---- guided walkthrough: a step completes when its action really happened, or, for the four reading steps
     (VIEW), when the person continues ---- */
  const VIEW = ["validate", "metrics", "history", "status"];
  const target = () => state.guide.code || app.x.winback.find((w) => app.outreach(w.code) === "no_record" && E.recommend(app.x, w.code).gaps.length)?.code || app.x.winback[0].code;
  const STEPS = [
    ["refresh", N("Load ERP data"), N("Run the ERP refresh. It loads the November orders from a mock ERP and recovers from a rate limit."), () => "#/erp"],
    ["validate", N("Check the records"), N("See which records were corrected, flagged or held, and why. Select any issue for details."), () => "#/quality"],
    ["metrics", N("See the new figures"), N("The figures are recalculated from the published records. Compare before and after."), () => "#/overview"],
    ["find", N("Find a dormant customer"), N("Open a customer from the win-back list. They are ranked by how much and how steadily they used to buy."), () => "#/winback"],
    ["history", N("Review the purchase history"), N("Look at what this customer bought, how often, and when it stopped."), () => `#/customers/${target()}`],
    ["pick", N("Choose products to offer"), N("Select one or more products. Each one states why it is suggested."), () => `#/winback/${target()}`],
    ["followup", N("Plan the follow-up"), N("Save a follow-up. The selected products are already in the next action."), () => `#/winback/${target()}`],
    ["contact", N("Record the conversation"), N("Record what the customer said, for example that they asked for a quote."), () => `#/crm/${target()}`],
    ["status", N("See the outreach status"), N("Your customer is highlighted under Outreach results. When a new ERP order arrives after the call, the status becomes Reactivated."), () => "#/crm"],
  ];
  const current = () => STEPS.findIndex((s) => !state.guide.done[s[0]]);
  const mark = (id) => { const i = STEPS.findIndex((s) => s[0] === id); if (state.guide.on && !state.guide.done[id] && i === current()) { state.guide.done[id] = true; state.guide.just = id; } };
  function drawGuide() {
    const el = $("#guide"), g = state.guide;
    document.body.classList.toggle("guided", g.on);
    if (!g.on) { el.innerHTML = ""; return; }
    const i = current(), end = i < 0, s = STEPS[end ? STEPS.length - 1 : i], here = !end && location.hash.split("?")[0] === s[3]();
    el.innerHTML = html`<section class="dock" aria-label="${t("Walkthrough")}"><ol>${STEPS.map((q, k) => html`<li class="${g.done[q[0]] ? "done" : k === i ? "now" : ""}"><span class="sr">${t(q[1])}</span></li>`)}</ol>
      <div class="say" role="status"><b>${end ? t("Walkthrough complete") : html`${t("Step {a} of {b}", { a: i + 1, b: STEPS.length })}: ${t(s[1])}`}</b><p>${end ? t("ERP records became a planned call with a recorded result. Explore any page, or start over with fresh data.") : t(s[2])}</p></div>
      <div class="actions">${end ? html`<button type="button" data-act="restart">${t("Start over")}</button>` : here ? (VIEW.includes(s[0]) ? html`<button type="button" data-act="guide-next">${i === STEPS.length - 1 ? t("Finish") : t("Continue")}</button>` : "") : html`<a class="btn" href="${s[3]()}">${t("Go to this step")}</a>`}<button type="button" class="quiet" data-act="guide-stop">${end ? t("Close") : t("Leave walkthrough")}</button></div></section>`;
  }

  /* ---- shell ---- */
  const NAV = [["overview", N("Overview")], ["customers", N("Customers")], ["winback", N("Win-back")], ["crm", N("CRM")], ["b2b", N("B2B tracking")], ["inventory", N("Inventory and finance")], ["quality", N("Data quality")], ["erp", N("ERP integration")], ["about", N("About this demo")]];
  function shell(page) {
    document.documentElement.lang = state.lang;
    $("#side").innerHTML = html`<a class="brand" href="#/overview"><span class="logo" aria-hidden="true">H</span><span><b>Halsa</b><small>${t("ERP analytics")}</small></span></a>
      <button type="button" class="menu" data-act="menu" aria-expanded="false" aria-controls="nav">${t("Menu")}</button>
      <nav id="nav" aria-label="${t("Pages")}">${NAV.map(([k, l]) => html`<a href="#/${k}" ${k === page ? new ui.Raw('aria-current="page"') : ""}>${t(l)}</a>`)}
      <div class="foot"><p>${t("Synthetic data. No figure is a Halsa result.")}</p><button type="button" class="quiet" data-act="restart">${t("Reset the demo")}</button></div></nav>`;
    $("#top").innerHTML = html`<span class="asof">${t("Data to {d}", { d: date(app.x.asof) })}</span>${state.refreshed ? "" : html`<a href="#/erp">${t("November is ready to load")}</a>`}<span class="space"></span><a class="synthetic" href="#/about">${t("Synthetic data")}</a>
      <span class="lang" role="group" aria-label="${t("Language")}">${["en", "tr"].map((l) => html`<button type="button" data-act="lang" data-lang="${l}" aria-pressed="${state.lang === l}">${l.toUpperCase()}</button>`)}</span>`;
  }

  function route() {
    const [path, q = ""] = location.hash.replace(/^#\/?/, "").split("?"), [page, id] = path.split("/");
    return { page: H.pages[page] ? page : "overview", id: id ? decodeURIComponent(id) : null, query: Object.fromEntries(new URLSearchParams(q)) };
  }
  let shown = null;
  function render() {
    const { page, id, query } = route(), key = `${page}/${id}`;
    const g = state.guide;
    if (page === "winback" && id && app.x.winback.some((w) => w.code === id)) { if (g.on && !g.done.find && current() === 3) g.code = id; else if (g.on && !g.done.pick) g.code = id; mark("find"); }
    ui.hideTip();
    const main = $("#main"), next = H.pages[page](id, query), view = document.createElement("div");
    view.className = "view"; view.innerHTML = next.body;
    main.replaceChildren(view);
    if (next.mount) next.mount(view);
    shell(page); drawGuide(); save();
    document.title = `${$("h1", main)?.textContent || "Halsa"} | Halsa`;
    if (shown !== null && shown !== key) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
    shown = key;
  }

  let timer;
  function toast(text) { const el = $("#toast"); el.textContent = text; el.hidden = false; clearTimeout(timer); timer = setTimeout(() => (el.hidden = true), 3200); }
  const wait = (n) => new Promise((r) => setTimeout(r, calm || H.fast ? 0 : n));

  async function runRefresh() {
    const kind = app.run.kind, faults = { ok: {}, limit: { 2: 429 }, auth: { 2: 401 }, down: { 3: 500 } }[kind], r = E.refresh(data, faults), here = () => route().page === "erp";
    const run = (app.run = { ...idle(kind), busy: true, stage: 0 });
    const step = async (n) => { if (here()) render(); await wait(n); };
    await step(200);
    for (const l of r.log) { run.log = [...run.log, l]; await step(l.status === 429 ? 900 : 420); }
    if (r.error) { Object.assign(run, { busy: false, error: r.error }); render(); return; }
    const end = finished(r);
    for (let i = 0; i < 5; i++) { run.notes = end.notes.slice(0, i + 1); run.stage = i + 1; if (i < 4) await step(380); }
    publish(r); app.run = { ...end, kind }; mark("refresh");
    render(); toast(t("November is published. The dashboard is up to date."));
  }

  const actions = {
    "guide-start"() { state.guide = { on: true, done: {}, code: null }; if (state.refreshed) resetData(); location.hash = "#/erp"; render(); },
    "guide-next"() { mark(STEPS[current()][0]); const n = STEPS[current()]; if (n) location.hash = n[3](); else render(); },
    "guide-stop"() { state.guide.on = false; render(); },
    restart() { const lang = state.lang; Object.assign(state, fresh(), { lang }); resetData(); ui.tables = {}; location.hash = "#/overview"; render(); toast(t("The demo is back to its starting point.")); },
    lang(el) { state.lang = ui.lang = el.dataset.lang; if (app.refreshed) app.run = { ...finished(app.refreshed), kind: app.run.kind }; render(); },
    menu(el) { const open = $("#side").classList.toggle("open"); el.setAttribute("aria-expanded", open); },
    "clear-filters"() { app.filter({ period: "ytd", from: "", to: "", rep: "" }); },
    "erp-run": runRefresh,
    "reset-data"() { resetData(); render(); toast(t("Back to the October data.")); },
    "clear-followup"(el) { state.crm.followups = state.crm.followups.filter((f) => f.code !== el.dataset.code); render(); toast(t("Follow-up closed. The history is kept.")); },
    sync() {
      const c = state.syncCase, first = state.outbox.find((m) => ["pending", "retry"].includes(m.status));
      if (!first) return;
      const faults = first.attempts ? {} : { busy: { 1: 503 }, lost: { 1: "lost" }, conflict: { 1: 409 } }[c] || {};
      E.flushOutbox(state.outbox, state.remote, faults, (code) => c !== "unmapped" || code !== first.code);
      render();
    },
    "sync-reset"() { state.remote = []; state.outbox.forEach((m) => Object.assign(m, { status: "pending", attempts: 0 })); render(); },
  };
  function resetData() { state.refreshed = false; app.refreshed = null; app.x = before; app.run = idle(); }

  addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (el && el.tagName !== "SELECT" && el.tagName !== "INPUT" && actions[el.dataset.act]) actions[el.dataset.act](el);
    if (e.target.closest("nav a")) $("#side").classList.remove("open");
  });
  addEventListener("change", (e) => {
    const el = e.target, act = el.dataset.act;
    if (act === "period") { const [from, to] = [$("[data-act=from]").value, $("[data-act=to]").value]; app.filter({ period: el.value, from, to }); }
    else if (act === "from" || act === "to") {
      const from = $("[data-act=from]").value, to = $("[data-act=to]").value;
      if (!from || !to) return;
      if (from > to || from < "2022-01-01" || to > app.x.asof) { toast(t("Choose dates between 1 Jan 2022 and {d}, with From before To.", { d: date(app.x.asof) })); render(); } else app.filter({ period: "custom", from, to });
    } else if (act === "rep") app.filter({ rep: el.value });
    else if (act === "erp-case") app.run = idle(el.value), render();
    else if (act === "sync-case") { state.syncCase = el.value; save(); }
    else if (act === "pick") {
      const code = el.dataset.code, list = new Set(app.picked(code)), at = scrollY, sku = el.value;
      el.checked ? list.add(sku) : list.delete(sku); state.picks[code] = [...list];
      if (el.checked) mark("pick");
      render(); scrollTo(0, at); $(`[data-act=pick][value="${sku}"]`)?.focus({ preventScroll: true });
    }
  });
  addEventListener("submit", (e) => {
    const form = e.target.closest("form[data-form]"); if (!form) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form)), code = form.dataset.code, c = app.customers.get(code), fail = (k) => { const p = $(".error", form); p.textContent = t(k); p.hidden = false; };
    for (const k in v) v[k] = v[k].trim();
    if (form.dataset.form === "open-crm") {
      const q = v.q.toLocaleLowerCase("tr"), hits = data.customers.filter((p) => p.code.toLowerCase() === v.q.toLowerCase() || p.name.toLocaleLowerCase("tr") === q);
      const some = hits.length ? hits : data.customers.filter((p) => q && p.name.toLocaleLowerCase("tr").includes(q));
      if (some.length === 1) location.hash = `#/crm/${some[0].code}`; else fail(some.length ? N("Several customers match. Choose one from the list.") : N("No customer matches. Choose one from the list."));
      return;
    }
    if (form.dataset.form === "followup") {
      const error = E.checkFollowup(c, v); if (error) return fail(H.words.ERRORS[error]);
      state.crm.followups = state.crm.followups.filter((f) => f.code !== code).concat({ code, ...v });
      state.version++; state.outbox = state.outbox.filter((m) => m.code !== code || m.status === "synced").concat({ key: `${code}:followup:${state.version}`, code, due: v.due, status: "pending", attempts: 0 });
      state.picks[code] = app.picked(code); mark("followup"); render(); toast(t("Follow-up saved for {d}.", { d: date(v.due) }));
    } else {
      const error = E.checkContact(c, v, today) || (v.outcome ? null : "no_outcome"); if (error) return fail(H.words.ERRORS[error] || N("Enter the outcome of the contact."));
      state.crm.interactions.push({ id: Math.max(...state.crm.interactions.map((i) => i.id)) + 1, code, purpose: "sales", next: "", owner: data.reps.find((r) => r.id === c.rep).name, ...v });
      mark("contact"); render(); toast(t("Contact saved."));
    }
  });
  addEventListener("hashchange", render);
  let width = innerWidth, resize;
  addEventListener("resize", () => { if (innerWidth === width) return; width = innerWidth; clearTimeout(resize); resize = setTimeout(() => { if (!document.activeElement.closest("form")) render(); }, 150); });
  render();
})();
