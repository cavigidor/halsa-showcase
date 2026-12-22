/* The browser engine must reproduce the Python control totals exactly.   node --test tests/ */
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../demo/js/engine.js");
require("../demo/data/dataset.js");
const control = require("../data/synthetic/control_totals.json");
const data = globalThis.HALSA_DATA;

const near = (a, b) => assert.ok(a === b || Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const sorted = (o) => Object.fromEntries(Object.entries(o).sort());
const base = E.unpack(data);
const done = E.refresh(data, { 2: 429 });
const all = base.concat(done.validation.published);

for (const [state, lines, key] of [["baseline", base, "baseline"], ["batch", all, "refreshed"]]) {
  test(`${key}: every published figure matches the Python pipeline`, () => {
    const c = control[key], x = E.analyse(data, lines, state), from = `${x.year}-01-01`;
    assert.equal(x.asof, c.asof);
    assert.equal(lines.length, c.lines);
    assert.equal(E.sum(lines, "net"), c.all_time_net);
    for (const [got, want] of [[E.kpis(lines, from, x.asof), c.ytd],
      [E.kpis(lines, `${x.year - 1}-01-01`, E.sameDay(x.asof, x.year - 1)), c.prior_ytd]])
      for (const k of Object.keys(want)) near(got[k], want[k]);
    assert.deepEqual(sorted(E.count([...x.ytd.values()].map((t) => t.status))), c.trend);
    assert.deepEqual(sorted(E.count([...x.life.values()].map((l) => l.segment))), c.segments);
    assert.deepEqual(x.winback.map(({ code, tier, total, last }) => ({ code, tier, total, last })), c.winback);
    assert.deepEqual(x.pairs.map((p) => [p.source, p.target, p.source_buyers, p.pair_buyers, +p.confidence.toFixed(6), +p.lift.toFixed(6)]), c.pairs);
    for (const [code, want] of Object.entries(c.recommendations)) {
      const got = E.recommend(x, code), skus = (list) => list.map((r) => r.sku);
      assert.deepEqual({ reorder: skus(got.reorder), gaps: skus(got.gaps), skipped: skus(got.skipped) }, want);
    }
    assert.deepEqual(sorted(E.count([...x.b2b.status.values()])), c.b2b);
    assert.deepEqual(x.b2b.registrationOnly, c.registration_only);
    assert.deepEqual(sorted(E.count(x.inventory.map((i) => i.status))), c.inventory);
    assert.equal(E.sum(x.inventory, "value"), c.inventory_value);
    for (const [bucket, want] of Object.entries(c.receivables)) assert.equal(E.sum([...x.receivables.values()], bucket), want);
    const today = data.params.crmToday, follow = data.crm.followups.map((f) => ({ ...f, state: E.dueState(f.due, today) }))
      .sort((a, b) => (a.due + a.code < b.due + b.code ? -1 : 1));
    for (const [code, want] of Object.entries(c.outreach))
      assert.equal(E.outreach(x.orderDays.get(code) || [], data.crm.interactions.filter((i) => i.code === code).map((i) => i.on),
        follow.find((f) => f.code === code)?.state), want, code);
    assert.deepEqual(E.queue(follow, x.winback, x.declines).map((q) => [q.code, q.reason]), c.queue);
  });
}

test("the refresh balances and matches the Python validation", () => {
  const v = done.validation, c = control.refresh;
  assert.deepEqual([v.received, v.published.length, v.held.length, v.duplicates, v.outOfScope, E.sum(v.published, "net")],
    [c.received, c.published, c.held, c.duplicates, c.out_of_scope, c.published_net]);
  assert.deepEqual(sorted(E.count(v.issues.map((i) => i.kind))), c.issues);
  assert.deepEqual(sorted(E.count(done.reconciliation.map((r) => r.status))), c.reconciliation);
  assert.deepEqual(done.log.map((l) => l.status), [200, 429, 200, 200]);
});

test("a failed refresh returns nothing to publish", () => {
  assert.deepEqual([E.refresh(data, { 2: 401 }).error, E.refresh(data, { 2: 401 }).log.length], ["auth", 2]);
  assert.equal(E.refresh(data, { 3: 500 }).rows, null);
  assert.equal(E.refresh(data, { 1: 429, 2: 429, 3: 429 }).error, "failed");
});

test("calendar edge cases", () => {
  assert.equal(E.sameDay("2028-02-29", 2027), "2027-02-28");
  assert.equal(E.isDate("2026-11-31"), false);
});

test("CRM writes follow the same rules as the service", () => {
  const open = { closed: false }, closed = { closed: true }, today = "2026-12-01";
  assert.equal(E.checkFollowup(undefined, { due: today }), "customer_not_found");
  assert.equal(E.checkFollowup(open, { due: "2026-02-30" }), "invalid_date");
  assert.equal(E.checkFollowup(closed, { due: today, purpose: "sales" }), "customer_closed");
  assert.equal(E.checkFollowup(closed, { due: today, purpose: "service" }), null);
  assert.equal(E.checkContact(open, { on: "2026-12-02" }, today), "contact_in_future");
  assert.equal(E.checkContact(open, { on: today, outcome: "x".repeat(121) }, today), "outcome_too_long");
});

test("the proposed outbox survives a lost response without duplicating the task", () => {
  const box = [{ key: "a", code: "C-1", status: "pending", attempts: 0 }], remote = [];
  E.flushOutbox(box, remote, { 1: "lost" }, () => true);
  assert.equal(box[0].status, "retry");
  E.flushOutbox(box, remote, {}, () => true);
  assert.deepEqual([box[0].status, remote.length], ["synced", 1]);
});

test("every interface text has a Turkish version with the same placeholders", () => {
  const fs = require("node:fs"), path = require("node:path");
  require("../demo/js/tr.js");
  const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  const used = new Set();
  for (const f of ["pages", "ui", "app"])
    for (const m of fs.readFileSync(path.join(__dirname, `../demo/js/${f}.js`), "utf8").matchAll(/\b[tN]\(("(?:[^"\\]|\\.)*")/g)) used.add(JSON.parse(m[1]));
  for (const text of used) {
    assert.ok(globalThis.Halsa.tr[text], `missing: ${text}`);
    assert.equal(marks(globalThis.Halsa.tr[text]), marks(text), text);
  }
  assert.deepEqual(Object.keys(globalThis.Halsa.tr).filter((k) => !used.has(k)), []);
});
