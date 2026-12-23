/* The browser half of the pipeline. It applies the same rules as pipeline/*.py to the same records, and
   tests/engine.test.cjs checks both against data/synthetic/control_totals.json. No DOM access in this file. */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else (root.Halsa = root.Halsa || {}).engine = make();
})(globalThis, function () {
  "use strict";
  const DAY = 864e5;
  const ms = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const addDays = (day, n) => iso(ms(day) + n * DAY);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(ms(s)) === s;
  const sameDay = (day, year) => (day.slice(5) === "02-29" && !isDate(`${year}-02-29`) ? `${year}-02-28` : year + day.slice(4));
  const yearOf = (day) => +day.slice(0, 4);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const count = (list) => list.reduce((o, k) => ((o[k] = (o[k] || 0) + 1), o), {});
  const groupBy = (rows, key) => {
    const out = new Map();
    for (const r of rows) { const k = key(r); if (!out.has(k)) out.set(k, []); out.get(k).push(r); }
    return out;
  };
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const uniq = (rows, key) => new Set(rows.map((r) => r[key])).size;

  /* line: {order, day, customer, sku, qty, net, channel} */
  function unpack(data) {
    return data.lines.map(([o, day, c, s, qty, net, b]) => ({
      order: o > 0 ? `SO-${o}` : `RT-${-o}`, day, customer: data.customers[c].code, sku: data.products[s].sku, qty, net,
      channel: b ? "B2B" : "Rep",
    }));
  }
  const between = (lines, from, to) => lines.filter((l) => l.day >= from && l.day <= to);

  function kpis(lines, from, to) {
    const part = between(lines, from, to), sales = part.filter((l) => l.net > 0);
    const revenue = sum(part, "net"), orders = uniq(sales, "order");
    const b2b = sum(part.filter((l) => l.channel === "B2B"), "net");
    return { revenue, orders, customers: uniq(sales, "customer"), average_order: orders ? revenue / orders : null,
      b2b_share: revenue ? b2b / revenue : null };
  }

  function totals(lines, from, to) {
    const out = new Map();
    for (const l of lines) if (l.day >= from && l.day <= to) out.set(l.customer, (out.get(l.customer) || 0) + l.net);
    return out;
  }
  const firstOrders = (lines) => {
    const out = new Map();
    for (const l of lines) if (l.net > 0 && (!out.has(l.customer) || l.day < out.get(l.customer))) out.set(l.customer, l.day);
    return out;
  };

  function trends(lines, from, to, band) {
    const now = totals(lines, from, to), was = totals(lines, sameDay(from, yearOf(from) - 1), sameDay(to, yearOf(to) - 1));
    const first = firstOrders(lines), out = new Map();
    for (const code of new Set([...now.keys(), ...was.keys()])) {
      const current = now.get(code) || 0, previous = was.get(code) || 0;
      if (current <= 0 && previous <= 0) continue;
      const change = previous > 0 ? (current - previous) / previous : null;
      const status = previous <= 0 ? (first.get(code) >= from ? "new" : "returned") : current <= 0 ? "stopped"
        : change >= band ? "growing" : change <= -band ? "declining" : "stable";
      out.set(code, { current, previous, change, status });
    }
    return out;
  }

  function lifecycle(lines, customers, asof, P) {
    const span = new Map();
    for (const l of lines) {
      if (l.net <= 0) continue;
      const s = span.get(l.customer);
      if (!s) span.set(l.customer, { first: l.day, last: l.day });
      else { if (l.day < s.first) s.first = l.day; if (l.day > s.last) s.last = l.day; }
    }
    const out = new Map();
    for (const c of customers) {
      const s = span.get(c.code) || { first: null, last: null };
      const segment = c.closed ? "closed" : !s.last ? "no_sales" : yearOf(s.last) < yearOf(asof) ? "dormant"
        : daysBetween(s.first, asof) <= P.newDays ? "new" : daysBetween(s.last, asof) > P.inactiveDays ? "inactive" : "active";
      out.set(c.code, { segment, ...s });
    }
    return out;
  }

  function yearly(rows) {
    return [...groupBy(rows, (l) => yearOf(l.day))].sort((a, b) => a[0] - b[0]).map(([year, part]) => ({
      year, net: sum(part, "net"), orders: uniq(part.filter((l) => l.net > 0), "order"),
      b2b: sum(part.filter((l) => l.channel === "B2B"), "net"),
    }));
  }

  function winback(byCustomer, life, asof, P) {
    const year = yearOf(asof), rows = [];
    for (const [code, l] of life) {
      if (l.segment !== "dormant") continue;
      const years = yearly(byCustomer.get(code)).filter((y) => y.year >= year - 5 && y.year < year);
      const total = sum(years, "net"), strong = years.filter((y) => y.net >= P.strongYear).map((y) => y.year);
      if (total < P.winbackMinTotal) continue;
      const tier = strong.length >= 3 ? 1 : strong.length === 2 ? 2 : strong.length && strong[0] >= year - 2 ? 3 : null;
      if (tier) rows.push({ code, tier, strong, total, last: l.last });
    }
    return rows.sort((a, b) => a.tier - b.tier || b.total - a.total || cmp(a.code, b.code));
  }

  function associations(lines, groupOf, asof, P) {
    const start = addDays(asof, -P.windowDays);
    const recent = lines.filter((l) => l.day > start && l.day <= asof && l.net > 0);
    const bought = new Map();
    for (const l of recent) {
      const g = groupOf.get(l.sku);
      if (!bought.has(g)) bought.set(g, new Set());
      bought.get(g).add(l.customer);
    }
    const cohort = uniq(recent, "customer"), pairs = [];
    for (const [source, a] of bought) for (const [target, b] of bought) {
      const both = [...a].filter((c) => b.has(c)).length;
      if (source === target || !both) continue;
      const confidence = both / a.size, lift = both / a.size / (b.size / cohort);
      if (a.size >= P.minSource && b.size >= P.minTarget && both >= P.minPair && confidence >= P.minConfidence && lift >= P.minLift)
        pairs.push({ source, target, source_buyers: a.size, pair_buyers: both, confidence, lift });
    }
    return pairs.sort((x, y) => y.confidence - x.confidence || y.lift - x.lift || y.pair_buyers - x.pair_buyers
      || cmp(x.source, y.source) || cmp(x.target, y.target));
  }

  function productHistory(rows) {
    return [...groupBy(rows.filter((l) => l.net > 0), (l) => l.sku)].map(([sku, part]) => ({
      sku, spend: sum(part, "net"), qty: sum(part, "qty"), orders: uniq(part, "order"),
      last: part.reduce((d, l) => (l.day > d ? l.day : d), ""),
    })).sort((a, b) => b.spend - a.spend || cmp(a.sku, b.sku));
  }

  function recommend(ctx, code) {
    const { P, products, stock, groupOf } = ctx;
    const available = new Set(products.filter((p) => p.status === "active" && stock[p.sku] > 0).map((p) => p.sku));
    const own = (ctx.byCustomer.get(code) || []).filter((l) => l.net > 0), history = productHistory(own);
    const reorder = history.filter((h) => available.has(h.sku)).slice(0, P.maxReorder);
    const skipped = history.slice(0, P.maxReorder).filter((h) => !available.has(h.sku));
    const owned = new Set(own.map((l) => groupOf.get(l.sku))), seen = new Set(), gaps = [];
    const start = addDays(ctx.asof, -P.windowDays);
    for (const pair of ctx.pairs) {
      if (!owned.has(pair.source) || owned.has(pair.target) || seen.has(pair.target)) continue;
      seen.add(pair.target);
      const buyers = [...groupBy(ctx.lines.filter((l) => l.day > start && l.day <= ctx.asof && l.net > 0 && available.has(l.sku)
        && groupOf.get(l.sku) === pair.target), (l) => l.sku)].map(([sku, part]) => ({ sku, buyers: uniq(part, "customer") }))
        .sort((a, b) => b.buyers - a.buyers || cmp(a.sku, b.sku));
      if (buyers.length) gaps.push({ ...pair, sku: buyers[0].sku, sku_buyers: buyers[0].buyers });
    }
    return { reorder, gaps: gaps.slice(0, P.maxGaps), skipped };
  }

  function b2b(lines, customers, registration, asof, P) {
    const codes = new Set(registration), trimmed = new Set(registration.map((c) => c.trim()));
    const window = addDays(asof, -P.b2bWindowDays), last = new Map(), known = new Set();
    for (const l of lines) {
      if (l.net <= 0) continue;
      known.add(l.customer);
      if (l.channel === "B2B" && (!last.has(l.customer) || l.day > last.get(l.customer))) last.set(l.customer, l.day);
    }
    const status = new Map();
    for (const c of customers) {
      if (c.closed || !known.has(c.code)) continue;
      const day = last.get(c.code);
      status.set(c.code, codes.has(c.code) ? (!day ? "never_used" : day > window ? "buying" : "lapsed")
        : trimmed.has(c.code) ? "verify_space" : c.invoice !== c.code && codes.has(c.invoice) ? "verify_invoice"
          : day ? "verify_buyer" : "not_listed");
    }
    const accounts = new Set(customers.flatMap((c) => [c.code, c.invoice]));
    return { status, last, registrationOnly: [...codes].filter((c) => !accounts.has(c.trim())).sort() };
  }

  function inventory(lines, products, stock, asof) {
    const start = addDays(asof, -365), out = new Map(), last = new Map();
    for (const l of lines) {
      if (l.day > start && l.day <= asof) out.set(l.sku, (out.get(l.sku) || 0) + l.qty);
      if (l.qty > 0 && l.day > (last.get(l.sku) || "")) last.set(l.sku, l.day);
    }
    return products.map((p) => {
      const onHand = stock[p.sku], monthly = (out.get(p.sku) || 0) / 12, cover = monthly > 0 ? onHand / monthly : null;
      const status = p.status === "discontinued" ? "discontinued" : cover === null ? "no_movement"
        : cover < p.min ? "reorder" : cover > p.max ? "excess" : "healthy";
      return { ...p, stock: onHand, monthly, cover, status, value: onHand * p.cost, last: last.get(p.sku) || null };
    });
  }

  function ageing(entries, asof) {
    const out = new Map();
    for (const [account, issued, amount] of entries) {
      if (!out.has(account)) out.set(account, { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0, credit: 0 });
      const age = daysBetween(issued, asof);
      out.get(account)[amount < 0 ? "credit" : age <= 30 ? "0-30" : age <= 60 ? "31-60" : age <= 90 ? "61-90" : "90+"] += amount;
    }
    return out;
  }

  /* ---- ERP refresh ------------------------------------------------------------------------------------------ */
  const OUTCOME = { duplicate_record: "corrected", missing_order_account: "corrected", possible_duplicate: "flagged",
    source_conflict: "flagged", missing_amount: "undetermined", ambiguous_customer: "undetermined",
    unknown_customer: "undetermined", invalid_date: "undetermined", foreign_currency: "undetermined" };

  /* A mock transport. faults: {requestNumber: status}. Returns {log, rows, error}; rows is null unless complete. */
  function extract(records, from, to, faults = {}, limit = 50) {
    const inRange = records.filter((r) => r.doc_date >= from && r.doc_date < to), log = [], rows = [];
    let request = 0;
    for (let page = 1; ; page++) {
      for (let attempt = 1; ; attempt++) {
        const status = faults[++request] || 200, part = inRange.slice((page - 1) * limit, page * limit);
        log.push({ page, attempt, status, rows: status === 200 ? part.length : 0 });
        if (status === 200) { rows.push(...part); break; }
        if (status === 401 || status === 403) return { log, rows: null, error: "auth" };
        if (status !== 429 || attempt >= 3) return { log, rows: null, error: "failed" };
      }
      if (page * limit >= inRange.length) return { log, rows, error: null };
    }
  }

  function fromApi(r) {
    const parts = [r.gross, r.discount_1, r.discount_2];
    return { order: `${r.doc_series}-${r.doc_no}`, day: isDate(r.doc_date) ? r.doc_date : null, customer: r.order_account,
      invoice: r.invoice_account, sku: r.sku, qty: r.qty, net: parts.includes(null) ? null : parts[0] - parts[1] - parts[2],
      currency: r.currency, channel: r.channel, kind: r.line_type, guid: r.guid, created: r.created_at, source: "ERP API" };
  }
  function fromExcel(r) {
    const day = r["Tarih"].split(".").reverse().join("-");
    return { order: r["Belge No"], day: isDate(day) ? day : null, customer: r["Cari Kod"], invoice: r["Cari Kod"], sku: r["Ürün Kodu"],
      qty: r["Miktar"], net: r["Net Tutar"], currency: "TRY", channel: r["Kanal"], kind: "stock", guid: null, created: null,
      source: "Excel export" };
  }

  function validate(records, customers) {
    const codes = new Set(customers.map((c) => c.code)), byGuid = new Map(), contents = new Set();
    const out = { received: records.length, published: [], held: [], duplicates: 0, outOfScope: 0, issues: [] };
    const note = (kind, line, received, raw) => out.issues.push({ id: out.issues.length + 1, kind, outcome: OUTCOME[kind],
      order: line.order, sku: line.sku, amount: line.net, customer: line.customer, received, raw });
    for (const raw of records) {
      let line = fromApi(raw);
      const identical = JSON.stringify(line), earlier = byGuid.get(line.guid);
      if (earlier) {
        if (earlier !== identical) throw new Error(`Line identity ${line.guid} carries two different records`);
        out.duplicates++; note("duplicate_record", line, line.guid, raw); continue;
      }
      byGuid.set(line.guid, identical);
      if (line.kind !== "stock") { out.outOfScope++; continue; }
      let problem = null;
      if (!line.day) problem = ["invalid_date", raw.doc_date];
      else if (line.net === null) problem = ["missing_amount", "—"];
      else if (line.currency !== "TRY") problem = ["foreign_currency", `${line.net} ${line.currency}`];
      else if (!line.customer.trim()) {
        if (codes.has(line.invoice)) { note("missing_order_account", line, "—", raw); line = { ...line, customer: line.invoice }; out.issues.at(-1).customer = line.invoice; }
        else problem = ["unknown_customer", line.invoice];
      } else if (!codes.has(line.customer))
        problem = [codes.has(line.customer.trim()) ? "ambiguous_customer" : "unknown_customer", `“${line.customer}”`];
      if (problem) { note(problem[0], line, problem[1], raw); out.held.push(line); continue; }
      const content = JSON.stringify([line.order, line.day, line.customer, line.sku, line.qty, line.net, line.currency]);
      if (contents.has(content)) note("possible_duplicate", line, line.guid, raw);
      contents.add(content);
      out.published.push(line);
    }
    return out;
  }

  function reconcile(api, excel, exportedAt, held) {
    const totalsOf = (lines) => { const m = new Map(); for (const l of lines) m.set(l.order, (m.get(l.order) || 0) + (l.net || 0)); return m; };
    const a = totalsOf(api), e = totalsOf(excel), created = new Map(api.map((l) => [l.order, l.created])), incomplete = new Set(held.map((l) => l.order));
    return [...new Set([...a.keys(), ...e.keys(), ...incomplete])].sort().map((order) => ({
      order, api: a.has(order) ? a.get(order) : null, excel: e.has(order) ? e.get(order) : null,
      status: incomplete.has(order) ? "not_comparable" : !e.has(order) ? (created.get(order) > exportedAt ? "after_export" : "only_api")
        : !a.has(order) ? "only_excel" : a.get(order) === e.get(order) ? "matched" : "amount_differs",
    }));
  }

  function refresh(data, faults) {
    const P = data.params, from = addDays(P.baselineAsof, 1), to = addDays(P.batchAsof, 1);
    const got = extract(data.batch.api, from, to, faults);
    if (!got.rows) return got;
    const v = validate(got.rows, data.customers);
    if (v.received !== v.published.length + v.held.length + v.duplicates + v.outOfScope) throw new Error("Record counts do not balance");
    const reconciliation = reconcile(v.published, data.batch.excel.map(fromExcel), data.meta.exportedAt, v.held);
    for (const r of reconciliation) if (r.status === "amount_differs")
      v.issues.push({ id: v.issues.length + 1, kind: "source_conflict", outcome: "flagged", order: r.order, sku: "", amount: r.api - r.excel,
        customer: v.published.find((l) => l.order === r.order).customer, received: "", api: r.api, excel: r.excel });
    return { ...got, validation: v, reconciliation };
  }

  /* ---- CRM -------------------------------------------------------------------------------------------------- */
  const dueState = (due, today) => (due < today ? "overdue" : due === today ? "today" : "planned");
  function outreach(orderDays, contacts, followup) {
    for (const c of contacts) {
      const before = orderDays.filter((d) => d < c), after = orderDays.filter((d) => d > c);
      if (before.length && after.length && daysBetween(before.reduce((a, b) => (a > b ? a : b)), c) >= 300) return "reactivated";
    }
    return followup ? `followup_${followup}` : contacts.length ? "contacted" : "no_record";
  }
  function queue(followups, lost, declines) {
    const seen = new Set(followups.filter((f) => f.state === "planned").map((f) => f.code)), cards = [];
    for (const [reason, rows] of [["followup", followups.filter((f) => f.state !== "planned")], ["winback", lost], ["decline", declines]])
      for (const r of rows) if (!seen.has(r.code)) { seen.add(r.code); cards.push({ code: r.code, reason }); }
    return cards;
  }

  const LIMITS = { outcome: 120, next: 160, owner: 80, note: 500 };
  const tooLong = (body) => Object.keys(LIMITS).find((k) => (body[k] || "").length > LIMITS[k]);
  /* Both checks return an error code, or null when the write is allowed. */
  function checkFollowup(customer, body) {
    if (!customer) return "customer_not_found";
    if (!isDate(body.due || "")) return "invalid_date";
    if (customer.closed && !["collection", "service"].includes(body.purpose)) return "customer_closed";
    return tooLong(body) ? `${tooLong(body)}_too_long` : null;
  }
  function checkContact(customer, body, today) {
    if (!customer) return "customer_not_found";
    if (!isDate(body.on || "")) return "invalid_date";
    if (body.on > today) return "contact_in_future";
    return tooLong(body) ? `${tooLong(body)}_too_long` : null;
  }

  /* Design proposal: one-way outbox to an external CRM. Mirrors pipeline/crm/sync_proposal.py. */
  function flushOutbox(messages, remote, faults, mapped) {
    let request = 0;
    for (const m of messages) {
      if (m.status !== "pending" && m.status !== "retry") continue;
      if (!mapped(m.code)) { m.status = "blocked"; continue; }
      m.attempts++;
      const fault = faults[++request];
      if (fault !== 503 && fault !== 409 && !remote.includes(m.key)) remote.push(m.key);
      m.status = !fault ? "synced" : fault === 409 ? "conflict" : m.attempts < 3 ? "retry" : "failed";
    }
  }

  /* Everything the pages need for one published generation. */
  function analyse(data, lines, state) {
    const P = data.params, asof = state === "batch" ? P.batchAsof : P.baselineAsof, year = yearOf(asof);
    const groupOf = new Map(data.products.map((p) => [p.sku, p.group])), byCustomer = groupBy(lines, (l) => l.customer);
    const life = lifecycle(lines, data.customers, asof, P), stock = data.stock[state];
    const ytd = trends(lines, `${year}-01-01`, asof, P.trendBand);
    const declines = [...ytd].filter(([code, t]) => t.change !== null && t.change <= P.declineAlert && t.previous >= P.declineMinPrior
      && ["active", "inactive"].includes(life.get(code).segment)).map(([code, t]) => ({ code, ...t })).sort((a, b) => a.change - b.change || cmp(a.code, b.code));
    const ctx = { P, data, lines, state, asof, year, products: data.products, stock, groupOf, byCustomer, life, ytd, declines,
      winback: winback(byCustomer, life, asof, P), pairs: associations(lines, groupOf, asof, P),
      b2b: b2b(lines, data.customers, data.registration, asof, P), inventory: inventory(lines, data.products, stock, asof),
      receivables: ageing(data.receivables[state].map(([c, , d, a]) => [c, d, a]), asof),
      payables: ageing(data.payables[state].map(([, n, d, a]) => [n, d, a]), asof) };
    ctx.orderDays = new Map([...byCustomer].map(([c, rows]) => [c, rows.filter((l) => l.net > 0).map((l) => l.day)]));
    return ctx;
  }

  return { addDays, daysBetween, isDate, sameDay, yearOf, count, groupBy, sum, uniq, unpack, between, kpis, trends, lifecycle, yearly,
    winback, associations, productHistory, recommend, b2b, inventory, ageing, extract, fromApi, fromExcel, validate, reconcile, refresh,
    dueState, outreach, queue, checkFollowup, checkContact, flushOutbox, analyse, OUTCOME };
});
