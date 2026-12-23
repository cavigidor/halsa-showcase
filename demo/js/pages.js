/* One function per page. Each returns markup and an optional mount step for tables and charts. */
(function () {
  "use strict";
  const H = globalThis.Halsa, E = H.engine, ui = H.ui, { html, t, N, num, money, short, pct, date, month } = ui;
  const TEAL = "#00917e", BLUE = "#3f6fd1", GREY = "#9aa8b8", A = () => H.app;

  /* ---- vocabulary ---- */
  const SEGMENT = { active: [N("Active"), "good"], new: [N("New"), "info"], inactive: [N("Recently inactive"), "warn"], dormant: [N("Dormant"), "bad"], closed: [N("Closed account"), "mute"], no_sales: [N("No sales"), "mute"] };
  const TREND = { growing: [N("Growing"), "good"], declining: [N("Declining"), "bad"], stable: [N("Stable"), "mute"], new: [N("New"), "info"], returned: [N("Returned"), "info"], stopped: [N("No purchases this period"), "warn"] };
  const B2B = {
    buying: [N("Registered, buying via B2B"), "good", N("On the registration list, with a B2B order in the last 12 months.")],
    lapsed: [N("Registered, stopped using B2B"), "warn", N("Used B2B before, but not in the last 12 months. Ask what changed.")],
    never_used: [N("Registered, never used B2B"), "info", N("On the list, but every order so far came through a sales representative.")],
    not_listed: [N("Not on the registration list"), "mute", N("Existing customer whose code is not on the supplied list. A candidate for B2B registration; the list may be incomplete.")],
    verify_buyer: [N("Check: B2B orders, not on the list"), "bad", N("B2B orders exist, but the code is not on the list. Either the list is incomplete or the order used the wrong code.")],
    verify_space: [N("Check: code differs by a space"), "bad", N("The list contains this code with an extra space. It is not counted as registered until someone confirms it.")],
    verify_invoice: [N("Check: only the invoice account is listed"), "bad", N("The dealer that pays the invoice is registered; the customer that orders is not.")],
  };
  const OUTREACH = { no_record: [N("No CRM record"), "mute"], contacted: [N("Contacted"), "info"], followup_planned: [N("Follow-up planned"), "info"], followup_today: [N("Follow-up due today"), "warn"], followup_overdue: [N("Follow-up overdue"), "bad"], reactivated: [N("Reactivated"), "good"] };
  const STOCK = { reorder: [N("Below minimum"), "bad"], excess: [N("Excess stock"), "warn"], healthy: [N("Within range"), "good"], discontinued: [N("Discontinued"), "mute"], no_movement: [N("No movement"), "warn"] };
  const OUTCOME = { corrected: [N("Corrected"), "good"], flagged: [N("Flagged"), "warn"], undetermined: [N("Cannot be determined"), "bad"] };
  const RECON = { matched: [N("Matched"), "good"], amount_differs: [N("Amounts differ"), "bad"], after_export: [N("Created after the export (probable timing)"), "info"], only_api: [N("Only in the ERP API"), "warn"], only_excel: [N("Only in Excel (unexplained)"), "warn"], not_comparable: [N("Not comparable: a line is held"), "mute"] };
  const REASON = { followup: [N("Promised follow-up"), "warn"], winback: [N("Win-back"), "bad"], decline: [N("Buying less"), "info"] };
  const SYNC = { pending: [N("Waiting"), "mute"], synced: [N("Synced"), "good"], retry: [N("Will retry"), "warn"], conflict: [N("Conflict: needs a person"), "bad"], blocked: [N("Blocked: customer not mapped"), "bad"], failed: [N("Failed after 3 attempts"), "bad"] };
  const CHANNEL = { phone: N("Phone"), whatsapp: N("WhatsApp"), email: N("Email"), visit: N("Visit"), other: N("Other") };
  const PURPOSE = { sales: N("Sales"), collection: N("Collection"), service: N("Service"), other: N("Other") };
  const STATUS = {
    current: [N("In the current report"), "good", N("Part of the active monthly Classic+B2B report used at Halsa, generated as a private offline file.")],
    draft: [N("Built and tested, in review"), "info", N("Working code with automated tests in an open pull request. Not merged and not deployed.")],
    history: [N("Built and tested, earlier app"), "info", N("Part of the earlier Halsa web application. Complete and tested, never deployed, and outside the current report.")],
    extension: [N("Demo extension"), "warn", N("Added for this showcase to connect the steps. Not part of the internal project.")],
    proposal: [N("Design proposal"), "warn", N("Shows how it could work. Nothing like it exists in the internal project yet.")],
  };
  const ERRORS = { invalid_date: N("Enter a valid date."), contact_in_future: N("The contact date cannot be after today (1 Dec 2026 in this demo)."), customer_closed: N("This account is closed. Only a collection or service follow-up is allowed."),
    customer_not_found: N("This customer code does not exist in the ERP."), outcome_too_long: N("Shorten the outcome to 120 characters."), next_too_long: N("Shorten the next action to 160 characters."), note_too_long: N("Shorten the note to 500 characters."), owner_too_long: N("Shorten the owner to 80 characters.") };
  const ISSUE = {
    duplicate_record: [N("Duplicate transaction"), N("The same line identity arrived twice, a typical result of paging while data changes."), N("Counted twice, it would inflate revenue and quantity."), N("The repeat was removed; one copy is published.")],
    missing_order_account: [N("Missing customer code"), N("The ordering customer is empty, but the invoice account is filled in."), N("The sale would be missing from the customer's history."), N("The documented fallback applies: use the invoice account when no ordering customer is recorded.")],
    possible_duplicate: [N("Possible duplicate"), N("Two lines have the same order, product, quantity and amount but different identities."), N("It may be a data entry mistake or a genuine second line."), N("Both lines are published as received, and a person is asked to check the order. Nothing is deleted on suspicion.")],
    source_conflict: [N("Conflicting source data"), N("The ERP API and the Excel export give different totals for the same order."), N("The report depends on which source is used, so it must name the source."), N("The API value is published with its source named. The difference stays visible until someone explains it.")],
    missing_amount: [N("Missing amount"), N("The line has no gross amount."), N("Treating it as zero would understate the customer's purchases without anyone noticing."), N("The line is held. The customer's total is marked as incomplete instead of being shown as final.")],
    ambiguous_customer: [N("Inconsistent customer code"), N("The code differs from a known customer only by a trailing space."), N("Merging automatically could credit the wrong account; ignoring it would hide a sale."), N("The line is held and the likely match is shown. A person decides.")],
    unknown_customer: [N("Unknown customer"), N("The code is not in the customer master."), N("The sale cannot be assigned to a customer or representative."), N("The line is held until the customer card is found or created.")],
    invalid_date: [N("Invalid date"), N("The order date does not exist in the calendar."), N("It cannot be assigned to a month, so any choice would distort a trend."), N("The line is held. The date is not guessed.")],
    foreign_currency: [N("Foreign currency without a rate"), N("The amount is in euros and no conversion rule has been agreed."), N("Adding it to a lira total would be wrong, and so would an invented rate."), N("The line keeps its original currency and is held out of lira totals.")],
  };
  [N("School stationer"), N("Office supplier"), N("Art and hobby"), N("Gift shop"), N("Bookshop"), N("Notebooks"), N("Writing"), N("Art supplies"), N("Filing"), N("School sets"), N("Desk accessories"), N("Paper"), N("Gift and packaging"),
    N("Marmara"), N("Aegean"), N("Central Anatolia"), N("Mediterranean"), N("Black Sea"), N("Rep"), N("No answer"), N("Asked for the new catalogue"), N("Buying from another supplier"), N("Interested, asked for a quote"), N("Not interested for now"), N("Agreed to a trial reorder"), N("Discussed slower orders"),
    N("Send price list for previous products"), N("Try again next month"), N("Send catalogue, then call"), N("Revisit before school season"), N("Prepare quote"), N("Review range together"), N("Order promised")];

  /* ---- shared pieces ---- */
  const tag = (map, key) => html`<span class="tag ${map[key][1]}">${t(map[key][0])}</span>`;
  const scope = (...keys) => html`<span class="scopes">${keys.map((k) => html`<a class="scope ${STATUS[k][1]}" href="#/about" title="${t(STATUS[k][2])}">${t(STATUS[k][0])}</a>`)}</span>`;
  const head = (title, sub, ...keys) => html`<header class="head"><div><h1>${title}</h1><p>${sub}</p></div>${keys.length ? scope(...keys) : ""}</header>`;
  const panel = (title, sub, body, cls = "", extra = "") => html`<section class="panel ${cls}"><div class="ptop"><div><h2>${title}</h2>${sub && html`<p>${sub}</p>`}</div>${extra}</div>${body}</section>`;
  const delta = (now, was, label) => (now == null || !was ? html`<small>${label}</small>` : html`<small class="${now >= was ? "up" : "down"}">${pct((now - was) / was, true)} <span>${label}</span></small>`);
  const stat = (label, value, note, href) => { const inner = html`<span class="k">${label}</span><strong>${value}</strong>${note || ""}`; return href ? html`<a class="stat" href="${href}">${inner}</a>` : html`<div class="stat">${inner}</div>`; };
  const customer = (code) => A().customers.get(code), product = (sku) => A().products.get(sku);
  const rep = (id) => A().data.reps.find((r) => r.id === id);
  const who = (c) => html`<span class="who"><b>${c.name}</b><small>${c.code}, ${c.city}</small></span>`;
  const heldFor = (code) => (A().refreshed ? A().refreshed.validation.issues.filter((i) => i.outcome === "undetermined" && i.customer.trim() === code) : []);
  const years = (code) => E.yearly(A().x.byCustomer.get(code) || []);
  const why = (w) => t("Tier {tier}: {n} strong years ({years}), {total} over five years, nothing in {now}.", { tier: w.tier, n: w.strong.length, years: w.strong.join(", "), total: money(w.total), now: A().x.year });
  const reachOf = (code) => A().outreach(code);

  /* ---- A. Executive overview ---- */
  const periods = (asof) => {
    const y = E.yearOf(asof);
    return { ytd: [N("Year to date"), `${y}-01-01`, asof], m12: [N("Last 12 months"), E.addDays(E.sameDay(asof, y - 1), 1), asof], q: [N("Last 90 days"), E.addDays(asof, -89), asof], prev: [N("Previous year"), `${y - 1}-01-01`, `${y - 1}-12-31`] };
  };
  function range() {
    const f = A().state.filters, p = periods(A().x.asof);
    return f.period === "custom" ? [f.from, f.to] : p[f.period].slice(1);
  }
  const scoped = () => { const r = A().state.filters.rep; return r ? A().x.lines.filter((l) => customer(l.customer).rep === r) : A().x.lines; };

  function overview() {
    const { x, state, data } = A(), f = state.filters, [from, to] = range(), lines = scoped(), y = E.yearOf(to);
    const back = (d) => E.sameDay(d, E.yearOf(d) - 1), now = E.kpis(lines, from, to), was = E.kpis(lines, back(from), back(to));
    const trend = [...E.trends(lines, from, to, x.P.trendBand)].map(([code, v]) => ({ code, ...v })), counts = E.count(trend.map((r) => r.status));
    const mine = (code) => !f.rep || customer(code).rep === f.rep, lost = x.winback.filter((w) => mine(w.code)), stock = E.count(x.inventory.map((i) => i.status));
    const label = t("vs a year earlier"), refreshed = A().refreshed && state.guide.on;
    const months = [];
    for (let d = from.slice(0, 7); d <= to.slice(0, 7); d = E.addDays(d + "-28", 6).slice(0, 7)) months.push(d);
    const clip = (m, lo, hi) => [m + "-01" < lo ? lo : m + "-01", m + "-31" > hi ? hi : m + "-31"];
    const net = (m, lo, hi) => E.sum(E.between(lines, ...clip(m, lo, hi)), "net"), prior = (m) => `${+m.slice(0, 4) - 1}${m.slice(4)}`;
    const movers = trend.filter((r) => r.change !== null && r.previous >= 40000).sort((a, b) => b.current - b.previous - (a.current - a.previous));
    const quarters = [];
    for (let q = 7; q >= 0; q--) { const i = E.yearOf(x.asof) * 4 + Math.floor((+x.asof.slice(5, 7) - 1) / 3) - q; quarters.push([Math.floor(i / 4), i % 4]); }
    const quarter = ([yy, q]) => E.between(lines, `${yy}-${String(q * 3 + 1).padStart(2, "0")}-01`, `${yy}-${String(q * 3 + 3).padStart(2, "0")}-31`);
    const move = (r) => html`<li><a href="#/customers/${r.code}"><span>${customer(r.code).name}</span><b>${pct(r.change, true)}</b><small>${short(r.previous)} ${t("to")} ${short(r.current)}</small></a></li>`;
    let changed = "";
    if (refreshed) {
      const b = A().before, k0 = E.kpis(b.lines, `${b.year}-01-01`, b.asof), k1 = E.kpis(x.lines, `${x.year}-01-01`, x.asof), dorm = (c) => [...c.life.values()].filter((l) => l.segment === "dormant").length;
      const row = (n, a, c) => html`<tr><td>${n}</td><td class="num">${a}</td><td class="num"><b>${c}</b></td></tr>`;
      changed = panel(t("What the November refresh changed"), t("Year-to-date figures, recalculated from the published records."), html`<div class="scroll"><table><thead><tr><th>${t("Measure")}</th><th class="num">${t("Before")} (${date(b.asof)})</th><th class="num">${t("After")} (${date(x.asof)})</th></tr></thead><tbody>
        ${row(t("Net revenue"), money(k0.revenue), money(k1.revenue))}${row(t("Orders"), num(k0.orders), num(k1.orders))}${row(t("Purchasing customers"), num(k0.customers), num(k1.customers))}${row(t("Dormant customers"), num(dorm(b)), num(dorm(x)))}</tbody></table></div>`, "wide mark");
    }
    return {
      body: html`${head(t("Executive overview"), t("Sales, customers, stock and win-back opportunities for a stationery wholesaler in Türkiye."), "current")}
      ${!state.guide.on && !state.guide.done.status ? html`<div class="intro"><p><b>${t("From ERP records to a sales call.")}</b> ${t("Load a month of ERP data, see bad records caught, find a customer who stopped buying, choose what to offer and plan the call.")}</p><button type="button" data-act="guide-start">${t("Start the 9-step walkthrough")}</button></div>` : ""}
      <div class="controls top-controls">
        <label class="field"><span>${t("Period")}</span><select data-act="period">${Object.entries(periods(x.asof)).map(([k, p]) => html`<option value="${k}" ${f.period === k ? new ui.Raw("selected") : ""}>${t(p[0])}</option>`)}<option value="custom" ${f.period === "custom" ? new ui.Raw("selected") : ""}>${t("Custom dates")}</option></select></label>
        <label class="field"><span>${t("From")}</span><input type="date" data-act="from" value="${from}" min="2022-01-01" max="${x.asof}"></label>
        <label class="field"><span>${t("To")}</span><input type="date" data-act="to" value="${to}" min="2022-01-01" max="${x.asof}"></label>
        <label class="field"><span>${t("Representative")}</span><select data-act="rep"><option value="">${t("All")}</option>${data.reps.map((r) => html`<option value="${r.id}" ${f.rep === r.id ? new ui.Raw("selected") : ""}>${r.name}, ${t(r.region)}</option>`)}</select></label>
        ${f.period !== "ytd" || f.rep ? html`<button type="button" class="ghost" data-act="clear-filters">${t("Reset filters")}</button>` : ""}
      </div>
      <div class="stats">${stat(t("Net revenue"), short(now.revenue), delta(now.revenue, was.revenue, label))}${stat(t("Purchasing customers"), num(now.customers), delta(now.customers, was.customers, label), "#/customers")}
        ${stat(t("Orders"), num(now.orders), delta(now.orders, was.orders, label))}${stat(t("Average order value"), short(now.average_order || 0), delta(now.average_order, was.average_order, label))}
        ${stat(t("Revenue through B2B"), pct(now.b2b_share), html`<small>${t("{v} a year earlier", { v: pct(was.b2b_share) })}</small>`, "#/b2b")}</div>
      <div class="grid">${changed}
        ${panel(t("Monthly net revenue"), t("Select a month to see only that month."), html`<div id="c-month"></div>`, "two")}
        ${panel(t("Customer growth and decline"), t("Customers by change in net purchases, {label}.", { label }), html`${ui.bars(["growing", "stable", "declining", "stopped", "new", "returned"].filter((k) => counts[k]).map((k) => ({ label: t(TREND[k][0]), value: counts[k], text: num(counts[k]), color: { growing: TEAL, declining: "#d0563f", stopped: "#d0563f" }[k] || GREY, href: f.period === "ytd" && !f.rep ? `#/customers?trend=${k}` : null })))}`)}
        ${panel(t("Win-back opportunities"), t("{n} dormant customers qualify, worth {v} over their last five years.", { n: lost.length, v: short(E.sum(lost, "total")) }), html`<ol class="list">${lost.slice(0, 5).map((w) => html`<li><a href="#/winback/${w.code}"><span>${customer(w.code).name}</span><b>${short(w.total)}</b><small>${t("Tier {n}", { n: w.tier })}, ${t("last order {d}", { d: date(w.last) })}</small></a></li>`)}</ol><a class="more" href="#/winback">${t("Open the win-back list")}</a>`)}
        ${panel(t("Biggest movers"), t("Largest change in net purchases, {label}.", { label }), html`<div class="movers"><div><h3>${t("Up")}</h3><ol class="list">${movers.slice(0, 4).filter((m) => m.change > 0).map(move)}</ol></div><div><h3>${t("Down")}</h3><ol class="list">${movers.slice(-4).reverse().filter((m) => m.change < 0).map(move)}</ol></div></div>`)}
        ${panel(t("Inventory"), t("Active products by months of cover at {d}.", { d: date(x.asof) }), html`${ui.bars(["reorder", "healthy", "excess", "discontinued", "no_movement"].filter((k) => stock[k]).map((k) => ({ label: t(STOCK[k][0]), value: stock[k], text: num(stock[k]), color: { reorder: "#d0563f", excess: "#c98a12", healthy: TEAL }[k] || GREY, href: `#/inventory?status=${k}` })))}`)}
        ${panel(t("B2B adoption"), t("Net revenue by channel and quarter."), html`<div id="c-b2b"></div>`, "wide")}
      </div>`,
      mount(root) {
        ui.chart(root.querySelector("#c-month"), { kind: "line", label: t("Monthly net revenue"), axis: t("Month"), labels: months.map((m) => month(m)), long: months.map((m) => month(m, true)), fmt: money, tick: short,
          series: [{ name: t("This period"), values: months.map((m) => net(m, from, to)), color: TEAL, area: true }, { name: t("A year earlier"), values: months.map((m) => net(prior(m), back(from), back(to))), color: GREY }],
          note: () => t("Select to focus on this month"), onPick(i) { const [a, b] = clip(months[i], from, to); A().filter({ period: "custom", from: a, to: E.isDate(b) ? b : E.addDays(E.addDays(months[i] + "-28", 6).slice(0, 7) + "-01", -1) }); } });
        const parts = quarters.map(quarter);
        ui.chart(root.querySelector("#c-b2b"), { kind: "column", height: 200, label: t("B2B adoption"), axis: t("Quarter"), labels: quarters.map(([yy, q]) => `Q${q + 1} ${String(yy).slice(2)}`), long: quarters.map(([yy, q]) => `Q${q + 1} ${yy}`), fmt: money, tick: short,
          series: [{ name: "B2B", values: parts.map((p) => E.sum(p.filter((l) => l.channel === "B2B"), "net")), color: TEAL }, { name: t("Sales representative"), values: parts.map((p) => E.sum(p.filter((l) => l.channel !== "B2B"), "net")), color: BLUE }] });
      },
    };
  }

  /* ---- B. Customers ---- */
  const customerRows = () => A().data.customers.map((c) => {
    const x = A().x, l = x.life.get(c.code), y = x.ytd.get(c.code);
    return { ...c, segment: l.segment, last: l.last, ytd: y ? y.current : 0, change: y ? y.change : null, trend: y ? y.status : null, total: E.sum(x.byCustomer.get(c.code) || [], "net"), b2b: x.b2b.status.get(c.code) || null };
  });
  function customers(_, query) {
    const x = A().x, rows = customerRows(), counts = E.count(rows.map((r) => r.segment)), P = x.P;
    const rules = { active: t("Ordered in the last {n} days", { n: P.inactiveDays }), new: t("First order within {n} days", { n: P.newDays }), inactive: t("Bought in {y}, then nothing for {n} days", { y: x.year, n: P.inactiveDays }), dormant: t("Bought before, but nothing in {y}", { y: x.year }), closed: t("Marked closed in the ERP") };
    return {
      body: html`${head(t("Customers"), t("Search for a customer and open the full profile."), "current", "history")}
        <div class="stats">${Object.keys(rules).map((k) => html`<button type="button" class="stat" data-seg="${k}"><span class="k">${t(SEGMENT[k][0])}</span><strong>${num(counts[k] || 0)}</strong><small>${rules[k]}</small></button>`)}</div>
        <section class="panel" id="tbl"></section>`,
      mount(root) {
        const draw = (preset) => ui.table(root.querySelector("#tbl"), { id: "customers", label: t("Customers"), rows, preset, search: (r) => `${r.name} ${r.code} ${r.city} ${rep(r.rep).name}`, placeholder: t("Name, code, city or representative"), sort: ["ytd", -1], href: (r) => `#/customers/${r.code}`,
          filters: [{ id: "seg", label: t("Segment"), options: Object.keys(rules).map((k) => [k, t(SEGMENT[k][0])]), test: (r, v) => r.segment === v }, { id: "trend", label: t("Trend"), options: Object.keys(TREND).map((k) => [k, t(TREND[k][0])]), test: (r, v) => r.trend === v },
            { id: "rep", label: t("Representative"), options: A().data.reps.map((r) => [r.id, r.name]), test: (r, v) => r.rep === v }],
          cols: [{ k: "name", label: t("Customer"), cell: who, sort: (r) => r.name }, { k: "seg", label: t("Segment"), cell: (r) => tag(SEGMENT, r.segment), sort: (r) => t(SEGMENT[r.segment][0]) }, { k: "type", label: t("Type"), opt: 1, cell: (r) => t(r.type), sort: (r) => t(r.type) }, { k: "rep", label: t("Representative"), opt: 1, cell: (r) => rep(r.rep).name, sort: (r) => rep(r.rep).name },
            { k: "ytd", label: t("{y} to date", { y: x.year }), num: 1, cell: (r) => money(r.ytd), sort: (r) => r.ytd }, { k: "change", label: t("Change"), num: 1, cell: (r) => (r.change == null ? "–" : html`<span class="${r.change < 0 ? "down" : "up"}">${pct(r.change, true)}</span>`), sort: (r) => r.change }, { k: "last", label: t("Last order"), num: 1, cell: (r) => date(r.last), sort: (r) => r.last }] });
        draw(query.trend ? { trend: query.trend, seg: "" } : undefined);
        root.addEventListener("click", (e) => { const b = e.target.closest("[data-seg]"); if (b) { ui.tables.customers.page = 0; const el = root.querySelector("#tbl"), n = el.cloneNode(false); el.replaceWith(n); draw({ seg: ui.tables.customers.f.seg === b.dataset.seg ? "" : b.dataset.seg, trend: "" }); } });
      },
    };
  }

  function timeline(code) {
    const items = A().contacts(code);
    return items.length ? html`<ol class="timeline">${items.map((i) => html`<li><time>${date(i.on)}</time><div><b>${t(i.outcome) || t("Contact recorded")}</b><small>${t(CHANNEL[i.channel])}, ${i.owner}</small>${i.next && html`<p>${t("Next action")}: ${t(i.next)}</p>`}${i.note && html`<p>${i.note}</p>`}</div></li>`)}</ol>`
      : html`<p class="none">${t("No contact is recorded for this customer. That means unknown, not “never contacted”.")}</p>`;
  }

  function customer360(code) {
    const x = A().x, c = customer(code);
    if (!c) return missing();
    const l = x.life.get(code), lines = x.byCustomer.get(code) || [], y = x.ytd.get(code), hist = years(code), w = x.winback.find((r) => r.code === code), held = heldFor(code), rec = E.recommend(x, code), all = E.productHistory(lines), b = x.b2b.status.get(code), r = x.receivables.get(code), f = A().followup(code);
    const groups = [...E.groupBy(lines, (q) => x.groupOf.get(q.sku))].map(([g, part]) => ({ label: t(g), value: E.sum(part, "net"), text: short(E.sum(part, "net")) })).sort((p, q) => q.value - p.value);
    const orders = [...E.groupBy(lines, (q) => q.order)].map(([order, part]) => ({ order, day: part[0].day, net: E.sum(part, "net"), channel: part[0].channel, part }));
    const n = new Set(lines.filter((q) => q.net > 0).map((q) => q.order)).size, dormant = l.segment === "dormant";
    return {
      body: html`<a class="back" href="#/customers">${t("All customers")}</a>
        <header class="head"><div><h1>${c.name}</h1><p>${c.code}, ${t(c.type)}, ${c.city}. ${t("Representative")}: ${rep(c.rep).name}</p><p class="tags">${tag(SEGMENT, l.segment)}${y && tag(TREND, y.status)}${b && tag(B2B, b)}${reachOf(code) !== "no_record" ? tag(OUTREACH, reachOf(code)) : ""}</p></div>
          <div class="actions">${w ? html`<a class="btn" href="#/winback/${code}">${t("Choose products to offer")}</a>` : ""}<a class="btn ${w ? "second" : ""}" href="#/crm/${code}">${t("Open CRM record")}</a></div></header>
        ${held.length ? html`<div class="notice bad"><b>${t("The {y} total is incomplete.", { y: x.year })}</b> ${t("{n} line for this customer is held because its value cannot be determined.", { n: held.length })} <a href="#/quality">${t("See the record")}</a></div>` : ""}
        <div class="stats">${stat(t("{y} to date", { y: x.year }), short(y ? y.current : 0), y && y.change != null ? html`<small class="${y.change < 0 ? "down" : "up"}">${pct(y.change, true)} <span>${t("vs a year earlier")}</span></small>` : "")}
          ${stat(t("All-time net purchases"), short(E.sum(lines, "net")), html`<small>${t("since {d}", { d: date(l.first) })}</small>`)}${stat(t("Orders"), num(n), html`<small>${t("about {n} a year", { n: num(n / Math.max(1, hist.length), 1) })}</small>`)}
          ${stat(t("Average order value"), short(n ? E.sum(lines, "net") / n : 0))}${stat(t("Last order"), date(l.last), html`<small>${t("{n} days before {d}", { n: num(E.daysBetween(l.last, x.asof)), d: date(x.asof) })}</small>`)}</div>
        <div class="grid">
          ${panel(t("Purchases by year"), w ? why(w) : dormant ? t("Dormant, but below the win-back value threshold.") : t("Net purchases per calendar year, by channel."), html`<div id="c-year"></div>`, "two")}
          ${panel(t("Product groups"), t("Share of all-time net purchases."), ui.bars(groups))}
          ${panel(t("Products bought"), t("Every product this customer has ordered."), html`<div id="t-prod"></div>`, "two")}
          ${panel(t("Sales opportunities"), dormant ? t("What to offer when you call.") : t("Product groups that similar customers buy and this one never has."), html`${dormant ? html`<ul class="plain">${rec.reorder.slice(0, 3).map((q) => html`<li><b>${product(q.sku).name}</b><small>${t("ordered {n} times, {v}", { n: q.orders, v: short(q.spend) })}</small></li>`)}</ul>` : ""}${rec.gaps.length ? html`<ul class="plain">${rec.gaps.map((g) => html`<li><b>${t(g.target)}</b><small>${gapWhy(g)}</small></li>`)}</ul>` : dormant ? "" : html`<p class="none">${t("No product-group gap passes the evidence thresholds.")}</p>`}`, "", scope("history"))}
          ${panel(t("CRM history"), f ? t("Next follow-up {d}: {a}", { d: date(f.due), a: t(f.next) || t(PURPOSE[f.purpose]) }) : t("No follow-up is planned."), timeline(code), "two", scope("history"))}
          ${panel(t("Open invoices by age"), t("Age since the invoice date. Payment terms are not in the source, so nothing here is called overdue."), r ? ui.bars(["0-30", "31-60", "61-90", "90+"].map((k) => ({ label: t("{k} days", { k }), value: r[k], text: money(r[k]) })).concat(r.credit ? [{ label: t("Credit balance"), value: 0, text: money(r.credit) }] : [])) : html`<p class="none">${t("No open invoices.")}</p>`, "", scope("history"))}
          ${panel(t("Orders"), t("Select an order to see its lines."), html`<div id="t-orders"></div>`, "wide")}
        </div>`,
      mount(root) {
        ui.chart(root.querySelector("#c-year"), { kind: "column", height: 210, label: t("Purchases by year"), axis: t("Year"), labels: hist.map((h) => String(h.year)), fmt: money, tick: short, note: (i) => t("{n} orders", { n: hist[i].orders }),
          series: [{ name: "B2B", values: hist.map((h) => h.b2b), color: TEAL }, { name: t("Sales representative"), values: hist.map((h) => h.net - h.b2b), color: BLUE }] });
        ui.table(root.querySelector("#t-prod"), { id: "prod-" + code, label: t("Products bought"), rows: all, size: 6, sort: ["spend", -1], cols: [{ k: "name", label: t("Product"), cell: (p) => html`<span class="who"><b>${product(p.sku).name}</b><small>${p.sku}, ${t(product(p.sku).group)}</small></span>`, sort: (p) => product(p.sku).name },
          { k: "orders", label: t("Orders"), num: 1, cell: (p) => num(p.orders), sort: (p) => p.orders }, { k: "spend", label: t("Net"), num: 1, cell: (p) => money(p.spend), sort: (p) => p.spend }, { k: "last", label: t("Last order"), num: 1, opt: 1, cell: (p) => date(p.last), sort: (p) => p.last }] });
        ui.table(root.querySelector("#t-orders"), { id: "ord-" + code, label: t("Orders"), rows: orders, size: 8, sort: ["day", -1], key: (o) => o.order, search: (o) => `${o.order} ${o.part.map((q) => product(q.sku).name).join(" ")}`, placeholder: t("Order number or product"),
          expand: (o) => html`<ul class="lines">${o.part.map((q) => html`<li><span>${product(q.sku).name}</span><span>${num(q.qty)} ${t("units")}</span><b>${money(q.net)}</b></li>`)}</ul>`,
          cols: [{ k: "order", label: t("Order"), cell: (o) => o.order, sort: (o) => o.order }, { k: "day", label: t("Date"), cell: (o) => date(o.day), sort: (o) => o.day }, { k: "ch", label: t("Channel"), cell: (o) => t(o.channel), sort: (o) => o.channel }, { k: "n", label: t("Lines"), num: 1, opt: 1, cell: (o) => num(o.part.length), sort: (o) => o.part.length }, { k: "net", label: t("Net"), num: 1, cell: (o) => money(o.net), sort: (o) => o.net }] });
      },
    };
  }
  const gapWhy = (g) => t("{p} of active customers who buy {s} also buy {g} ({a} of {b}). This customer never has.", { p: pct(g.confidence), s: t(g.source), g: t(g.target), a: g.pair_buyers, b: g.source_buyers });

  /* ---- C. Win-back ---- */
  function winback() {
    const x = A().x, rows = x.winback.map((w, i) => ({ ...w, rank: i + 1, c: customer(w.code), reach: reachOf(w.code), orders: new Set(x.byCustomer.get(w.code).filter((l) => l.net > 0).map((l) => l.order)).size, n: years(w.code).length })), P = x.P;
    const tiers = [[1, t("Three or more strong years")], [2, t("Two strong years")], [3, t("One strong year, recently")]];
    return {
      body: html`${head(t("Win-back"), t("Customers who used to buy well and have ordered nothing in {y}, in the order they should be called.", { y: x.year }), "current")}
        <div class="stats three">${tiers.map(([n, label]) => stat(t("Tier {n}", { n }), num(rows.filter((r) => r.tier === n).length), html`<small>${label}</small>`))}</div>
        <details class="rule"><summary>${t("How customers are chosen and ranked")}</summary><p>${t("A customer qualifies with no purchases in {y} and at least {v} over the five years before. A strong year is {s} or more. Closed accounts are left out. Customers are ranked by tier, then by five-year purchases. These are fixed rules, not a predictive model, and the amounts are demo values.", { y: x.year, v: money(P.winbackMinTotal), s: money(P.strongYear) })}</p></details>
        <section class="panel" id="tbl"></section>`,
      mount(root) {
        ui.table(root.querySelector("#tbl"), { id: "winback", label: t("Win-back"), rows, size: 20, sort: ["rank", 1], href: (r) => `#/winback/${r.code}`, search: (r) => `${r.c.name} ${r.code} ${r.c.city} ${rep(r.c.rep).name}`, placeholder: t("Name, code, city or representative"),
          filters: [{ id: "tier", label: t("Tier"), options: tiers.map(([n]) => [String(n), t("Tier {n}", { n })]), test: (r, v) => String(r.tier) === v }, { id: "reach", label: t("Outreach"), options: Object.keys(OUTREACH).map((k) => [k, t(OUTREACH[k][0])]), test: (r, v) => r.reach === v }],
          cols: [{ k: "name", label: t("Customer"), cell: (r) => who(r.c), sort: (r) => r.c.name }, { k: "rank", label: t("Tier"), cell: (r) => t("Tier {n}", { n: r.tier }), sort: (r) => r.rank }, { k: "total", label: t("Five-year purchases"), num: 1, cell: (r) => money(r.total), sort: (r) => r.total }, { k: "freq", label: t("Orders a year"), num: 1, opt: 1, cell: (r) => num(r.orders / r.n, 1), sort: (r) => r.orders / r.n },
            { k: "last", label: t("Last order"), num: 1, cell: (r) => date(r.last), sort: (r) => r.last }, { k: "rep", label: t("Representative"), opt: 1, cell: (r) => rep(r.c.rep).name, sort: (r) => rep(r.c.rep).name }, { k: "reach", label: t("Outreach"), cell: (r) => tag(OUTREACH, r.reach), sort: (r) => t(OUTREACH[r.reach][0]) }] });
      },
    };
  }

  function winbackOne(code) {
    const x = A().x, w = x.winback.find((r) => r.code === code), c = customer(code);
    if (!w) return { body: html`<a class="back" href="#/winback">${t("Win-back list")}</a>${head(c ? c.name : t("Not found"), t("This customer is not on the win-back list. It may have ordered again or fall below the threshold."))}${c ? html`<a class="btn" href="#/customers/${code}">${t("Open the customer profile")}</a>` : ""}` };
    const rec = E.recommend(x, code), hist = years(code), picked = A().picked(code), i = x.winback.indexOf(w), nextOne = x.winback[i + 1];
    const orders = new Set(x.byCustomer.get(code).filter((l) => l.net > 0).map((l) => l.order)).size;
    const item = (p, reason, kind) => html`<li><label class="pick"><input type="checkbox" data-act="pick" data-code="${code}" value="${p.sku}" ${picked.includes(p.sku) ? new ui.Raw("checked") : ""}><span><b>${p.name}</b><small>${kind}: ${reason}</small></span><span class="stock">${money(p.price)}<small>${t("{n} in stock", { n: num(x.stock[p.sku]) })}</small></span></label></li>`;
    return {
      body: html`<a class="back" href="#/winback">${t("Win-back list")}</a>
        <header class="head"><div><h1>${c.name}</h1><p>${c.code}, ${t(c.type)}, ${c.city}. ${t("Representative")}: ${rep(c.rep).name}</p><p class="tags"><span class="tag bad">${t("Tier {n}", { n: w.tier })}</span>${tag(OUTREACH, reachOf(code))}</p></div>${nextOne ? html`<a class="btn second" href="#/winback/${nextOne.code}">${t("Next customer")}</a>` : ""}</header>
        <div class="split"><div>
          ${panel(t("Why this customer"), "", html`<p class="lead">${why(w)}</p><dl class="facts"><div><dt>${t("Last order")}</dt><dd>${date(w.last)}</dd></div><div><dt>${t("Orders a year")}</dt><dd>${num(orders / hist.length, 1)}</dd></div><div><dt>${t("Average order value")}</dt><dd>${short(E.sum(x.byCustomer.get(code), "net") / orders)}</dd></div></dl><div id="c-year"></div><a class="more" href="#/customers/${code}">${t("Open full purchase history")}</a>`, "", scope("current"))}
        </div><div>
          ${panel(t("Products to offer"), t("Select what to mention on the call."), html`<h3>${t("Bought before and in stock")}</h3><ul class="picks">${rec.reorder.map((r) => item(product(r.sku), t("ordered {n} times for {v}, last on {d}", { n: r.orders, v: short(r.spend), d: date(r.last) }), t("Reorder")))}</ul>
            ${rec.gaps.length ? html`<h3>${t("Never bought, but common among similar customers")}</h3><ul class="picks">${rec.gaps.map((g) => item(product(g.sku), gapWhy(g), t("New for them")))}</ul>` : html`<p class="none">${t("No product-group gap passes the evidence thresholds.")}</p>`}
            ${rec.skipped.length ? html`<p class="none">${t("Left out although bought often: {list}. Discontinued or out of stock.", { list: rec.skipped.map((s) => product(s.sku).name).join(", ") })}</p>` : ""}
            <p class="small">${t("Counts from order history only. No machine learning, and no claim about how likely a purchase is.")}</p>`, "", scope("history", "extension"))}
          ${panel(t("Plan the follow-up"), picked.length ? t("{n} products selected. They are added to the next action.", { n: picked.length }) : t("Select at least one product above, or plan the call without one."), followupForm(code, picked), "", scope("history"))}
        </div></div>`,
      mount(root) {
        ui.chart(root.querySelector("#c-year"), { kind: "column", height: 170, label: t("Purchases by year"), axis: t("Year"), labels: hist.map((h) => String(h.year)).concat(E.yearOf(x.asof) > hist.at(-1).year ? Array.from({ length: E.yearOf(x.asof) - hist.at(-1).year }, (_, k) => String(hist.at(-1).year + k + 1)) : []), fmt: money, tick: short, series: [{ name: t("Net purchases"), values: hist.map((h) => h.net).concat(Array(E.yearOf(x.asof) - hist.at(-1).year).fill(0)), color: TEAL }] });
      },
    };
  }

  /* ---- D. CRM ---- */
  const option = (map, chosen) => Object.entries(map).map(([k, l]) => html`<option value="${k}" ${k === chosen ? new ui.Raw("selected") : ""}>${t(l)}</option>`);
  function followupForm(code, picked = []) {
    const f = A().followup(code), today = A().today, next = picked.length ? t("Offer: {list}", { list: picked.map((s) => product(s).name).join(", ") }) : f ? f.next : "";
    return html`<form data-form="followup" data-code="${code}" novalidate><div class="row"><label class="field"><span>${t("Follow up on")}</span><input type="date" name="due" value="${f ? f.due : E.addDays(today, 3)}" required></label>
      <label class="field"><span>${t("Purpose")}</span><select name="purpose">${option(PURPOSE, f ? f.purpose : "sales")}</select></label><label class="field"><span>${t("Owner")}</span><input name="owner" value="${f ? f.owner : rep(customer(code).rep).name}" maxlength="80"></label></div>
      <label class="field"><span>${t("Next action")}</span><textarea name="next" rows="2" maxlength="160">${next.slice(0, 160)}</textarea></label><p class="error" role="alert" hidden></p>
      <div class="actions"><button type="submit">${f ? t("Update follow-up") : t("Save follow-up")}</button>${f ? html`<button type="button" class="ghost" data-act="clear-followup" data-code="${code}">${t("Mark as done")}</button>` : ""}</div></form>`;
  }

  function crm() {
    const app = A(), x = app.x, cards = app.queue(), codes = [...new Set([...app.state.crm.interactions.map((i) => i.code), ...app.state.crm.followups.map((f) => f.code)])];
    const rows = codes.map((code) => { const list = app.contacts(code), f = app.followup(code), first = [...list].reverse()[0], after = first ? (x.orderDays.get(code) || []).filter((d) => d > first.on) : []; return { code, c: customer(code), reach: reachOf(code), last: list[0], f, orders: new Set((x.byCustomer.get(code) || []).filter((l) => first && l.net > 0 && l.day > first.on).map((l) => l.order)).size, first: after[0] || null, contacts: list.length }; });
    const counts = E.count(rows.map((r) => r.reach)), outbox = app.state.outbox;
    return {
      body: html`${head(t("CRM"), t("Follow-ups and customer contacts, joined to ERP purchases by customer code."), "history")}
        <div class="notice"><b>${t("What is real here.")}</b> ${t("Halsa has its own follow-up CRM: contact history, one follow-up per customer and a daily queue, built and tested in the earlier web app. It is not connected to an external CRM product. The sync panel at the end of this page is a design proposal.")}</div>
        <div class="stats">${["followup_overdue", "followup_today", "followup_planned", "contacted", "reactivated"].map((k) => stat(t(OUTREACH[k][0]), num(counts[k] || 0)))}</div>
        <div class="grid">
          ${panel(t("Today’s queue"), t("{d}. Promised follow-ups first, then win-back, then customers buying much less. One card per customer.", { d: date(app.today) }), html`<div id="t-queue"></div>`, "two")}
          ${panel(t("Add a contact"), t("Choose the customer you spoke to."), html`<form data-form="open-crm"><label class="field"><span>${t("Customer")}</span><input name="q" list="crm-c" placeholder="${t("Name or code")}" autocomplete="off" required><datalist id="crm-c">${app.data.customers.map((c) => html`<option value="${c.code}">${c.name}, ${c.city}</option>`)}</datalist></label><p class="error" role="alert" hidden></p><div class="actions"><button type="submit">${t("Open CRM record")}</button></div></form><p class="small">${t("Records may be incomplete, because not every call is logged. They are never used to compare employees.")}</p><h3>${t("Recent contacts")}</h3><ol class="list">${[...app.state.crm.interactions].sort((p, q) => (p.on === q.on ? q.id - p.id : p.on < q.on ? 1 : -1)).slice(0, 5).map((i) => html`<li><a href="#/crm/${i.code}"><span>${customer(i.code).name}</span><b>${date(i.on).replace(/ \d{4}$/, "")}</b><small>${t(i.outcome)}</small></a></li>`)}</ol>`)}
          ${panel(t("Outreach results"), t("“Reactivated” needs both systems to agree: a contact after 300 or more days without an order, then a new ERP order. It does not prove the call caused the order."), html`<div id="t-out"></div>`, "wide", scope("extension"))}
          ${panel(t("Sync to an external CRM"), t("One direction only. Follow-ups you save are queued here, sent once and retried safely."), html`<div class="controls"><label class="field grow"><span>${t("What happens when sending")}</span><select data-act="sync-case">${[["ok", t("Everything works")], ["busy", t("The CRM is unavailable once")], ["lost", t("The first reply is lost after saving")], ["conflict", t("Someone changed the task in the CRM")], ["unmapped", t("A customer is not mapped")]].map(([k, l]) => html`<option value="${k}" ${app.state.syncCase === k ? new ui.Raw("selected") : ""}>${l}</option>`)}</select></label><button type="button" data-act="sync" ${outbox.some((m) => ["pending", "retry"].includes(m.status)) ? "" : new ui.Raw("disabled")}>${t("Send waiting items")}</button><button type="button" class="ghost" data-act="sync-reset">${t("Start over")}</button></div>
            <div class="scroll"><table><thead><tr><th>${t("Customer")}</th><th>${t("Follow-up")}</th><th class="num">${t("Attempts")}</th><th>${t("Status")}</th></tr></thead><tbody>${outbox.map((m) => html`<tr><td>${customer(m.code).name}</td><td>${date(m.due)}</td><td class="num">${m.attempts}</td><td>${tag(SYNC, m.status)}</td></tr>`)}</tbody></table></div>
            <p class="small">${t("Tasks created in the mock CRM: {n}. Each item carries a key, so repeating a send after a lost reply never creates a second task.", { n: app.state.remote.length })}</p>`, "wide", scope("proposal"))}
        </div>`,
      mount(root) {
        ui.table(root.querySelector("#t-queue"), { id: "queue", label: t("Today’s queue"), rows: cards.map((q, i) => ({ ...q, i, c: customer(q.code) })), size: 8, sort: ["i", 1], href: (r) => (r.reason === "winback" ? `#/winback/${r.code}` : `#/crm/${r.code}`),
          filters: [{ id: "why", label: t("Reason"), options: Object.keys(REASON).map((k) => [k, t(REASON[k][0])]), test: (r, v) => r.reason === v }],
          cols: [{ k: "c", label: t("Customer"), cell: (r) => who(r.c) }, { k: "why", label: t("Reason"), cell: (r) => tag(REASON, r.reason) }, { k: "d", label: t("Detail"), cell: (r) => { if (r.reason === "followup") { const f = app.followup(r.code); return html`${date(f.due)}: ${t(f.next)}`; } if (r.reason === "winback") { const w = x.winback.find((v) => v.code === r.code); return t("Tier {n}", { n: w.tier }) + ", " + short(w.total); } return html`${pct(x.ytd.get(r.code).change, true)} ${t("this year")}`; } }] });
        ui.table(root.querySelector("#t-out"), { id: "outreach", label: t("Outreach results"), rows, size: 10, sort: ["last", -1], href: (r) => `#/crm/${r.code}`, mark: (r) => r.code === app.state.guide.code && app.state.guide.on, search: (r) => `${r.c.name} ${r.code}`, placeholder: t("Name or code"),
          filters: [{ id: "reach", label: t("Status"), options: Object.keys(OUTREACH).filter((k) => k !== "no_record").map((k) => [k, t(OUTREACH[k][0])]), test: (r, v) => r.reach === v }],
          cols: [{ k: "c", label: t("Customer"), cell: (r) => who(r.c), sort: (r) => r.c.name }, { k: "st", label: t("Status"), cell: (r) => tag(OUTREACH, r.reach), sort: (r) => t(OUTREACH[r.reach][0]) }, { k: "last", label: t("Last contact"), num: 1, cell: (r) => date(r.last && r.last.on), sort: (r) => r.last && r.last.on + String(r.last.id).padStart(5, "0") }, { k: "o", label: t("Outcome"), cell: (r) => (r.last ? t(r.last.outcome) : "–") }, { k: "due", label: t("Follow-up"), num: 1, opt: 1, cell: (r) => date(r.f && r.f.due), sort: (r) => r.f && r.f.due }, { k: "n", label: t("ERP orders since first contact"), num: 1, opt: 1, cell: (r) => num(r.orders), sort: (r) => r.orders }] });
      },
    };
  }

  function crmOne(code) {
    const app = A(), c = customer(code), x = app.x;
    if (!c) return missing();
    const l = x.life.get(code), f = app.followup(code), y = x.ytd.get(code), picked = app.picked(code);
    return {
      body: html`<a class="back" href="#/crm">${t("CRM")}</a><header class="head"><div><h1>${c.name}</h1><p>${c.code}, ${c.city}. ${t("Representative")}: ${rep(c.rep).name}</p><p class="tags">${tag(OUTREACH, reachOf(code))}${tag(SEGMENT, l.segment)}</p></div><a class="btn second" href="#/customers/${code}">${t("Open the customer profile")}</a></header>
        ${c.closed ? html`<div class="notice bad">${t(ERRORS.customer_closed)}</div>` : ""}
        <div class="split"><div>${panel(t("Record a contact"), t("Entries are never edited or deleted. To correct one, add another."), html`<form data-form="contact" data-code="${code}" novalidate><div class="row"><label class="field"><span>${t("Date")}</span><input type="date" name="on" value="${app.today}" max="${app.today}" required></label><label class="field"><span>${t("Channel")}</span><select name="channel">${option(CHANNEL, "phone")}</select></label></div>
            <label class="field"><span>${t("Outcome")}</span><input name="outcome" list="outcomes" maxlength="120" placeholder="${t("Choose or type")}" required><datalist id="outcomes">${["Interested, asked for a quote", "No answer", "Order promised", "Buying from another supplier", "Not interested for now"].map((o) => html`<option value="${t(o)}"></option>`)}</datalist></label>
            <label class="field"><span>${t("Note")}</span><textarea name="note" rows="2" maxlength="500"></textarea></label><p class="error" role="alert" hidden></p><div class="actions"><button type="submit">${t("Save contact")}</button></div></form>`, "", scope("history"))}
          ${panel(t("Follow-up"), f ? t("Current: {d}, {a}", { d: date(f.due), a: t(f.next) || t(PURPOSE[f.purpose]) }) : t("No follow-up is planned."), followupForm(code, f ? [] : picked))}</div>
        <div>${panel(t("Contact history"), "", timeline(code))}${panel(t("What the ERP says"), "", html`<dl class="facts"><div><dt>${t("Last order")}</dt><dd>${date(l.last)}</dd></div><div><dt>${t("{y} to date", { y: x.year })}</dt><dd>${short(y ? y.current : 0)}</dd></div><div><dt>${t("All-time net purchases")}</dt><dd>${short(E.sum(x.byCustomer.get(code) || [], "net"))}</dd></div></dl><h3>${t("Most bought products")}</h3><ul class="plain">${E.productHistory(x.byCustomer.get(code) || []).slice(0, 4).map((p) => html`<li><b>${product(p.sku).name}</b><small>${short(p.spend)}</small></li>`)}</ul>`)}</div></div>`,
    };
  }

  /* ---- E. B2B ---- */
  function b2b(_, query) {
    const x = A().x, rows = [...x.b2b.status].map(([code, k]) => ({ code, k, c: customer(code), last: x.b2b.last.get(code) || null, recent: E.sum((x.byCustomer.get(code) || []).filter((l) => l.day > E.addDays(x.asof, -365)), "net"), f: A().followup(code) })), counts = E.count(rows.map((r) => r.k)), only = x.b2b.registrationOnly;
    const verify = (counts.verify_buyer || 0) + (counts.verify_space || 0) + (counts.verify_invoice || 0);
    return {
      body: html`${head(t("B2B tracking"), t("Who is registered for online ordering, who uses it, and which records need checking."), "current")}
        <div class="stats">${["buying", "never_used", "lapsed", "not_listed"].map((k) => html`<button type="button" class="stat" data-k="${k}"><span class="k">${t(B2B[k][0])}</span><strong>${num(counts[k] || 0)}</strong></button>`)}<button type="button" class="stat" data-k="verify"><span class="k">${t("Needs checking")}</span><strong>${num(verify)}</strong></button></div>
        <section class="panel" id="tbl"></section>
        ${panel(t("Registered codes without any sales"), t("On the registration list but not found in the ERP sales history."), html`<p>${only.join(", ")}</p>`)}
        <details class="rule"><summary>${t("How registration is matched")}</summary><p>${t("The registration list comes from outside the ERP. Codes must match exactly. A near match is sent for checking and never counted as registered. A code missing from the list is “not on the list”, which does not prove the customer is unregistered.")}</p></details>`,
      mount(root) {
        const draw = (preset) => ui.table(root.querySelector("#tbl"), { id: "b2b", label: t("B2B tracking"), rows, preset, sort: ["recent", -1], key: (r) => r.code, search: (r) => `${r.c.name} ${r.code} ${r.c.city} ${t(B2B[r.k][0])}`, placeholder: t("Name, code, city or status"),
          expand: (r) => html`<p>${t(B2B[r.k][2])}</p>${r.k === "verify_invoice" ? html`<p>${t("Invoice account")}: ${r.c.invoice}</p>` : ""}<div class="actions"><a class="btn" href="#/crm/${r.code}">${r.f ? t("Open follow-up") : t("Plan a follow-up")}</a><a class="btn second" href="#/customers/${r.code}">${t("Open the customer profile")}</a></div>`,
          filters: [{ id: "k", label: t("Status"), options: Object.keys(B2B).map((k) => [k, t(B2B[k][0])]).concat([["verify", t("Needs checking")]]), test: (r, v) => r.k === v || (v === "verify" && r.k.startsWith("verify")) }, { id: "rep", label: t("Representative"), options: A().data.reps.map((r) => [r.id, r.name]), test: (r, v) => r.c.rep === v }],
          cols: [{ k: "c", label: t("Customer"), cell: (r) => who(r.c), sort: (r) => r.c.name }, { k: "rep", label: t("Representative"), opt: 1, cell: (r) => rep(r.c.rep).name, sort: (r) => rep(r.c.rep).name }, { k: "recent", label: t("Last 12 months"), num: 1, cell: (r) => money(r.recent), sort: (r) => r.recent }, { k: "last", label: t("Last B2B order"), num: 1, cell: (r) => date(r.last), sort: (r) => r.last }, { k: "k", label: t("Status"), cell: (r) => tag(B2B, r.k), sort: (r) => t(B2B[r.k][0]) }] });
        draw(query.status ? { k: query.status } : undefined);
        root.addEventListener("click", (e) => { const b = e.target.closest("[data-k].stat"); if (b) { ui.tables.b2b.page = 0; const el = root.querySelector("#tbl"), n = el.cloneNode(false); el.replaceWith(n); draw({ k: ui.tables.b2b.f.k === b.dataset.k ? "" : b.dataset.k }); } });
      },
    };
  }

  /* ---- F. Inventory and finance ---- */
  function inventory(_, query) {
    const x = A().x, rows = x.inventory, counts = E.count(rows.map((r) => r.status)), over = rows.filter((r) => r.status === "excess"), b = ["0-30", "31-60", "61-90", "90+"];
    const tot = (m, k) => E.sum([...m.values()], k), cus = [...x.receivables].map(([code, v]) => ({ code, c: customer(code), ...v, open: E.sum(b.map((k) => ({ v: v[k] })), "v") })), sup = [...x.payables].map(([name, v]) => ({ name, ...v }));
    const buyers = (sku) => [...E.groupBy(x.lines.filter((l) => l.sku === sku && l.net > 0 && E.yearOf(l.day) >= x.year - 2), (l) => l.customer)].map(([code, part]) => ({ code, qty: E.sum(part, "qty"), last: part.at(-1).day })).filter((r) => !customer(r.code).closed).sort((p, q) => q.qty - p.qty).slice(0, 6);
    return {
      body: html`${head(t("Inventory and finance"), t("Stock cover from sales movement, and open balances by invoice age."), "current", "history")}
        <div class="stats">${stat(t("Below minimum"), num(counts.reorder || 0), html`<small>${t("active products to reorder")}</small>`)}${stat(t("Excess stock"), num(over.length), html`<small>${t("{v} at cost", { v: short(E.sum(over, "value")) })}</small>`)}${stat(t("Within range"), num(counts.healthy || 0))}${stat(t("Stock value"), short(E.sum(rows, "value")), html`<small>${t("at cost, from the stock file")}</small>`)}</div>
        ${panel(t("Stock cover by product"), t("Months of cover = stock on hand ÷ average monthly sales over 12 months. Select a product to see who buys it."), html`<div id="t-stock"></div>`, "", scope("current"))}
        <div class="notice"><b>${t("Earlier prototype.")}</b> ${t("The balances below come from the earlier Halsa app and are not part of the current report.")} ${t("They show how long an invoice has been open, not whether it is late: payment terms are missing from the source, so overdue amounts are left as unknown.")}</div>
        <div class="grid halves">
          ${panel(t("Customer balances"), t("Open invoices by age, and credits kept separate."), html`${ui.bars(b.map((k) => ({ label: t("{k} days", { k }), value: tot(x.receivables, k), text: short(tot(x.receivables, k)) })))}<p class="small">${t("Credit balances")}: ${money(tot(x.receivables, "credit"))}. ${t("Overdue")}: ${t("cannot be determined")}.</p><div id="t-rec"></div>`, "", scope("history"))}
          ${panel(t("Supplier balances"), t("What the company owes, by invoice age."), html`${ui.bars(b.map((k) => ({ label: t("{k} days", { k }), value: tot(x.payables, k), text: short(tot(x.payables, k)) })))}<div id="t-pay"></div>`, "", scope("history"))}
        </div>`,
      mount(root) {
        ui.table(root.querySelector("#t-stock"), { id: "stock", label: t("Stock cover by product"), rows, preset: query.status ? { st: query.status } : undefined, size: 10, sort: ["cover", 1], key: (r) => r.sku, search: (r) => `${r.name} ${r.sku} ${t(r.group)}`, placeholder: t("Product, code or group"),
          expand: (r) => { const list = buyers(r.sku); return html`<p>${r.status === "excess" ? t("These customers bought it most in the last three years. They are the first to call about the excess.") : t("Customers who bought it most in the last three years.")}</p><ul class="lines">${list.map((q) => html`<li><a href="#/customers/${q.code}">${customer(q.code).name}</a><span>${num(q.qty)} ${t("units")}</span><b>${date(q.last)}</b></li>`)}</ul>`; },
          filters: [{ id: "st", label: t("Status"), options: Object.keys(STOCK).map((k) => [k, t(STOCK[k][0])]), test: (r, v) => r.status === v }, { id: "g", label: t("Group"), options: [...new Set(rows.map((r) => r.group))].map((g) => [g, t(g)]), test: (r, v) => r.group === v }],
          cols: [{ k: "n", label: t("Product"), cell: (r) => html`<span class="who"><b>${r.name}</b><small>${r.sku}, ${t(r.group)}</small></span>`, sort: (r) => r.name }, { k: "stock", label: t("In stock"), num: 1, cell: (r) => num(r.stock), sort: (r) => r.stock }, { k: "m", label: t("Sold a month"), num: 1, opt: 1, cell: (r) => num(r.monthly), sort: (r) => r.monthly }, { k: "cover", label: t("Months of cover"), num: 1, cell: (r) => num(r.cover, 1), sort: (r) => r.cover }, { k: "v", label: t("Value"), num: 1, opt: 1, cell: (r) => money(r.value), sort: (r) => r.value }, { k: "st", label: t("Status"), cell: (r) => tag(STOCK, r.status), sort: (r) => t(STOCK[r.status][0]) }] });
        const money2 = (k, label, opt) => ({ k, label, num: 1, opt, cell: (r) => money(r[k]), sort: (r) => r[k] });
        ui.table(root.querySelector("#t-rec"), { id: "rec", label: t("Customer balances"), rows: cus, size: 6, sort: ["90+", -1], href: (r) => `#/customers/${r.code}`, cols: [{ k: "c", label: t("Customer"), cell: (r) => who(r.c), sort: (r) => r.c.name }, money2("open", t("Open")), money2("90+", t("{k} days", { k: "90+" })), money2("credit", t("Credit"), 1)] });
        ui.table(root.querySelector("#t-pay"), { id: "pay", label: t("Supplier balances"), rows: sup, size: 6, sort: ["90+", -1], cols: [{ k: "name", label: t("Supplier"), cell: (r) => r.name, sort: (r) => r.name }, money2("0-30", t("{k} days", { k: "0-30" }), 1), money2("61-90", t("{k} days", { k: "61-90" })), money2("90+", t("{k} days", { k: "90+" }))] });
      },
    };
  }

  /* ---- G. Data quality ---- */
  function quality() {
    const r = A().refreshed;
    if (!r) return { body: html`${head(t("Data quality"), t("Every incoming record is published, corrected, flagged or held, with a reason."), "history", "draft")}<div class="panel blank"><h2>${t("The November records have not been loaded yet")}</h2><p>${t("Run the ERP refresh to see how nine kinds of data problem are caught.")}</p><a class="btn" href="#/erp">${t("Go to the ERP refresh")}</a></div>` };
    const v = r.validation, by = E.count(v.issues.map((i) => i.outcome)), rc = E.count(r.reconciliation.map((q) => q.status));
    const known = E.sum(v.held.filter((l) => l.net !== null && l.currency === "TRY"), "net");
    const field = (raw, k) => (raw[k] === null || raw[k] === "" ? html`<em>${t("empty")}</em>` : / $/.test(raw[k]) ? html`<code>${raw[k].trim()}</code> <em>${t("+ space")}</em>` : html`<code>${raw[k]}</code>`);
    return {
      body: html`${head(t("Data quality"), t("Every incoming record is published, corrected, flagged or held, with a reason."), "history", "draft")}
        <div class="equation" role="group" aria-label="${t("Record balance")}"><span><strong>${num(v.received)}</strong>${t("received")}</span><i>=</i><span><strong>${num(v.published.length)}</strong>${t("published")}</span><i>+</i><span><strong>${num(v.held.length)}</strong>${t("held")}</span><i>+</i><span><strong>${num(v.duplicates)}</strong>${t("duplicates removed")}</span><i>+</i><span><strong>${num(v.outOfScope)}</strong>${t("service lines, out of scope")}</span></div>
        <p class="small">${t("If these numbers did not balance, nothing would be published. Known value of held lira lines: {v}, not included in any total.", { v: money(known) })}</p>
        <div class="stats three">${["corrected", "flagged", "undetermined"].map((k) => stat(t(OUTCOME[k][0]), num(by[k] || 0), html`<small>${t({ corrected: N("A documented rule fixes it. Published."), flagged: N("Published as received. A person should check it."), undetermined: N("The true value is not in the data. Held out of every total.") }[k])}</small>`))}</div>
        ${panel(t("Issues found"), t("Select an issue to see the record, its effect and what was done."), html`<div id="t-iss"></div>`)}
        ${panel(t("ERP API compared with the Excel export"), t("{m} of {n} orders match exactly. A probable cause is labelled probable; an unexplained difference stays unexplained.", { m: rc.matched, n: r.reconciliation.length }), html`<div id="t-recon"></div>`, "", scope("draft"))}`,
      mount(root) {
        ui.table(root.querySelector("#t-iss"), { id: "issues", label: t("Issues found"), rows: v.issues, size: 15, key: (i) => String(i.id), sort: ["o", 1],
          filters: [{ id: "o", label: t("Result"), options: Object.keys(OUTCOME).map((k) => [k, t(OUTCOME[k][0])]), test: (i, f) => i.outcome === f }],
          expand: (i) => html`<div class="issue"><dl><div><dt>${t("What is wrong")}</dt><dd>${t(ISSUE[i.kind][1])}</dd></div><div><dt>${t("Effect on reporting")}</dt><dd>${t(ISSUE[i.kind][2])}</dd></div><div><dt>${t("What was done")}</dt><dd>${t(ISSUE[i.kind][3])}</dd></div></dl>
            ${i.raw ? html`<table class="rawrec"><caption>${t("Record as received")}</caption><tbody>${["guid", "doc_no", "doc_date", "order_account", "invoice_account", "sku", "qty", "gross", "discount_1", "currency"].map((k) => html`<tr><th scope="row">${k}</th><td>${field(i.raw, k)}</td></tr>`)}</tbody></table>` : html`<table class="rawrec"><caption>${t("The two values")}</caption><tbody><tr><th scope="row">${t("ERP API")}</th><td>${money(i.api)}</td></tr><tr><th scope="row">${t("Excel export")}</th><td>${money(i.excel)}</td></tr><tr><th scope="row">${t("Difference")}</th><td>${money(i.amount)}</td></tr></tbody></table>`}</div>`,
          cols: [{ k: "kind", label: t("Issue"), cell: (i) => t(ISSUE[i.kind][0]), sort: (i) => t(ISSUE[i.kind][0]) }, { k: "o", label: t("Result"), cell: (i) => tag(OUTCOME, i.outcome), sort: (i) => ["undetermined", "flagged", "corrected"].indexOf(i.outcome) }, { k: "ord", label: t("Order"), cell: (i) => i.order, sort: (i) => i.order }, { k: "cus", label: t("Customer"), opt: 1, cell: (i) => { const c = customer(i.customer.trim()); return c ? c.name : i.customer.trim() || "–"; } }, { k: "amt", label: t("Amount"), num: 1, cell: (i) => (i.kind === "foreign_currency" ? `€${num(i.amount)}` : i.amount === null ? t("unknown") : money(i.amount)), sort: (i) => i.amount }] });
        ui.table(root.querySelector("#t-recon"), { id: "recon", label: t("ERP API compared with the Excel export"), rows: r.reconciliation, size: 8, sort: ["s", 1], filters: [{ id: "s", label: t("Result"), options: Object.keys(RECON).filter((k) => rc[k]).map((k) => [k, t(RECON[k][0])]), test: (q, f) => q.status === f }],
          cols: [{ k: "o", label: t("Order"), cell: (q) => q.order, sort: (q) => q.order }, { k: "a", label: t("ERP API"), num: 1, cell: (q) => money(q.api), sort: (q) => q.api }, { k: "e", label: t("Excel export"), num: 1, cell: (q) => money(q.excel), sort: (q) => q.excel }, { k: "s", label: t("Result"), cell: (q) => tag(RECON, q.status), sort: (q) => ["amount_differs", "only_excel", "only_api", "after_export", "not_comparable", "matched"].indexOf(q.status) }] });
      },
    };
  }

  /* ---- 4. ERP integration ---- */
  function erp() {
    const app = A(), s = app.run, done = app.refreshed, stages = [N("Extract"), N("Normalize"), N("Validate"), N("Reconcile"), N("Publish")], api = app.data.batch.api[0], xl = app.data.batch.excel[0], nl = E.fromApi(api);
    const at = s.stage, state = (i) => (s.error && i === at ? "fail" : i < at ? "ok" : i === at && s.busy ? "busy" : "");
    const code = (v) => html`<code>${v}</code>`;
    return {
      body: html`${head(t("ERP integration"), t("A read-only connection to the ERP that produces the same records as the Excel exports it is meant to replace."), "draft")}
        ${panel(t("Load November from the ERP"), done ? t("Published. The dashboard now runs to {d}.", { d: date(app.x.asof) }) : t("The dashboard currently ends on {d}. A mock ERP holds the November orders.", { d: date(app.x.asof) }), html`
          <div class="controls"><label class="field grow"><span>${t("Connection")}</span><select data-act="erp-case" ${s.busy || done ? new ui.Raw("disabled") : ""}>${[["limit", t("Rate limited once, then continues")], ["ok", t("No problems")], ["auth", t("API key rejected")], ["down", t("Server error on the last page")]].map(([k, l]) => html`<option value="${k}" ${s.kind === k ? new ui.Raw("selected") : ""}>${l}</option>`)}</select></label>
          ${done ? html`<button type="button" class="ghost" data-act="reset-data">${t("Go back to October")}</button><a class="btn" href="#/quality">${t("See the data quality results")}</a>` : html`<button type="button" data-act="erp-run" ${s.busy ? new ui.Raw("disabled") : ""}>${s.busy ? t("Loading…") : t("Run ERP refresh")}</button>`}</div>
          <ol class="stages">${stages.map((n, i) => html`<li class="${state(i)}"><b>${t(n)}</b><small>${s.notes[i] || ""}</small></li>`)}</ol>
          ${s.log.length ? html`<ol class="log" aria-label="${t("Requests")}">${s.log.map((l) => html`<li class="${l.status === 200 ? "" : "bad"}"><code>GET /order-lines?page=${l.page}</code><b>${l.status}</b><span>${l.status === 200 ? t("{n} records", { n: l.rows }) : l.status === 429 ? t("Too many requests: waits 30 seconds, then asks again") : l.status === 401 ? t("Key rejected: stops at once, no retry") : t("Server error: stops")}</span></li>`)}</ol>` : ""}
          ${s.error ? html`<div class="notice bad" role="alert"><b>${t("Nothing was published.")}</b> ${t("The dashboard still shows the previous complete data, up to {d}. Partial results are thrown away.", { d: date(app.x.asof) })}</div>` : ""}`)}
        ${panel(t("Two sources, one record"), t("The same order line as each source delivers it, and after normalization."), html`<div class="scroll"><table class="map"><thead><tr><th>${t("Meaning")}</th><th>${t("ERP API")}</th><th>${t("Excel export")}</th><th>${t("Normalized")}</th></tr></thead><tbody>
          <tr><td>${t("Order")}</td><td>${code(`doc_series ${api.doc_series}`)} ${code(`doc_no ${api.doc_no}`)}</td><td>${code(`Belge No ${xl["Belge No"]}`)}</td><td>${code(nl.order)}</td></tr>
          <tr><td>${t("Date")}</td><td>${code(`doc_date ${api.doc_date}`)}</td><td>${code(`Tarih ${xl["Tarih"]}`)}</td><td>${code(nl.day)}</td></tr>
          <tr><td>${t("Customer")}</td><td>${code(`order_account ${api.order_account}`)}<small>${t("or the invoice account when empty")}</small></td><td>${code(`Cari Kod ${xl["Cari Kod"]}`)}</td><td>${code(nl.customer)}</td></tr>
          <tr><td>${t("Product")}</td><td>${code(`sku ${api.sku}`)}</td><td>${code(`Ürün Kodu ${xl["Ürün Kodu"]}`)}</td><td>${code(nl.sku)}</td></tr>
          <tr><td>${t("Net amount")}</td><td>${code(`gross ${api.gross} − ${api.discount_1} − ${api.discount_2}`)}</td><td>${code(`Net Tutar ${xl["Net Tutar"]}`)}</td><td>${code(nl.net)}</td></tr>
          <tr><td>${t("Line identity")}</td><td>${code(`guid ${api.guid}`)}</td><td><em>${t("not in the export")}</em></td><td>${code(nl.guid)}</td></tr></tbody></table></div>`)}
        <div class="grid halves">${panel(t("Safeguards"), "", html`<ul class="ticks">${[N("Only GET requests exist in the client; it cannot change the ERP."), N("Requests are paced below the rate limit, and a 429 waits as long as the server asks."), N("A rejected key stops the run at once."), N("Date ranges never overlap, so no order is fetched twice or missed."), N("Every line has a unique identity, checked within and across pages."), N("Missing values stay unknown. They are never turned into zero.")].map((s2) => html`<li>${t(s2)}</li>`)}</ul>`)}
          ${panel(t("Where each figure comes from"), "", html`<table><tbody>${[[N("Sales, customers, products"), N("ERP API, checked against the export")], [N("Stock quantities and movement"), N("ERP API")], [N("Stock value and product status"), N("Stock Excel file: no confirmed ERP field yet")], [N("B2B registration"), N("Separate registration list")], [N("Contacts and follow-ups"), N("Built-in CRM")]].map(([a, b]) => html`<tr><td>${t(a)}</td><td>${t(b)}</td></tr>`)}</tbody></table>`)}</div>`,
    };
  }

  /* ---- About ---- */
  const FEATURES = [
    ["current", N("Growth and decline, order size, win-back tiers, B2B tracking, reorder and excess stock"), N("One private HTML report per month, generated with Python from ERP exports. It works offline.")],
    ["draft", N("Read-only ERP API extraction, normalization and reconciliation"), N("Compared with the Excel export on real data inside the private project. It awaits review and business sign-off, and nothing refreshes automatically.")],
    ["history", N("Customer 360, daily sales queue, follow-up CRM, product-group associations"), N("FastAPI and SQLite application with role-based access. Superseded by the monthly report before it was deployed.")],
    ["history", N("Data quality center, invoice ageing, all-or-nothing publication"), N("Issue detection with an audit trail, and figures withheld when the evidence is missing.")],
    ["extension", N("The overview layout, offering specific products to dormant customers, outreach results, this walkthrough"), N("The internal version suggests product groups to active customers and lists past products for dormant ones. This demo joins the two and adds a stock check.")],
    ["proposal", N("Sync to an external CRM"), N("No external CRM is connected. The company’s commercial CRM supplies Excel exports, one way and by hand.")],
  ];
  function about() {
    return { body: html`${head(t("About this demo"), t("What was built at Halsa, what is simulated here, and what does not exist yet."))}
      ${panel(t("Status of each part"), "", html`<div class="scroll"><table class="status"><thead><tr><th>${t("Status")}</th><th>${t("Part")}</th><th>${t("Details")}</th></tr></thead><tbody>${FEATURES.map(([k, a, b]) => html`<tr><td>${html`<span class="scope ${STATUS[k][1]}">${t(STATUS[k][0])}</span>`}</td><td>${t(a)}</td><td>${t(b)}</td></tr>`)}</tbody></table></div>`)}
      <div class="grid halves">${panel(t("Synthetic data"), "", html`<p>${t("Every customer, product, person, price and transaction was generated by a script from a fixed seed. Nothing was copied, sampled or anonymized from real records, and no figure here is a Halsa result.")}</p><p>${t("This page makes no network requests. What you enter stays in this browser tab.")}</p>`)}
        ${panel(t("Checked twice"), "", html`<p>${t("The figures are calculated in Python with pandas and again in your browser. Automated tests require both to give the same totals, before and after the refresh.")}</p><p><a href="https://github.com/cavigidor/halsa-showcase">${t("Source code and documentation on GitHub")}</a></p>`)}</div>` };
  }
  const missing = () => ({ body: html`${head(t("Not found"), t("This customer code does not exist in the ERP."))}<a class="btn" href="#/customers">${t("All customers")}</a>` });

  H.pages = { overview, customers: (id, q) => (id ? customer360(id) : customers(id, q)), winback: (id) => (id ? winbackOne(id) : winback()), crm: (id) => (id ? crmOne(id) : crm()), b2b, inventory, quality, erp, about };
  H.words = { ERRORS, STATUS };
})();
