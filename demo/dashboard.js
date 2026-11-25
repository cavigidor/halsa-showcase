const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});
const money = value => value === null ? "—" : "₺" + number.format(value);
const sum = rows => rows.reduce((total, row) => total + row.net, 0);
const orderCount = rows => new Set(rows.map(row => row.order)).size;
const byId = id => document.getElementById(id);

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function kpi(title, value, note, accent = "#157d75") {
  const article = element("article", undefined, "kpi");
  article.style.setProperty("--accent", accent);
  article.append(element("h2", title), element("strong", value), element("p", note));
  return article;
}

function showOverview() {
  byId("kpis").append(
    kpi("Net sales", money(sum(sales)), "All recorded sales lines"),
    kpi("Orders", orderCount(sales), "Distinct order documents", "#4b7ab8"),
    kpi("Buying accounts", new Set(sales.map(row => row.code)).size, "Customers with an order", "#7b65ad"),
    kpi("Average order value", money(sum(sales) / orderCount(sales)), "Net sales ÷ distinct orders", "#b47b35"),
  );

  const chart = byId("sales-chart");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const totals = months.map((_, index) => sum(sales.filter(row => Number(row.date.slice(5, 7)) === index + 1)));
  const scale = Math.ceil(Math.max(...totals) / 20000) * 20000;
  chart.setAttribute("aria-label", months.map((month, index) => month + " " + money(totals[index])).join(", "));
  const axis = element("div", undefined, "axis");
  for (const fraction of [1, .75, .5, .25, 0]) {
    const tick = element("span", scale * fraction / 1000 + "k");
    tick.style.setProperty("--tick", ((1 - fraction) * 100) + "%");
    axis.append(tick);
  }
  const bars = element("div", undefined, "bars");
  months.forEach((month, index) => {
    const bar = element("div", undefined, "bar");
    const value = totals[index];
    const fill = element("span", undefined, "bar-fill");
    fill.style.setProperty("--height", (value / scale * 100) + "%");
    bar.append(element("span", (value / 1000).toFixed(1) + "k", "bar-value"), fill, element("span", month, "bar-label"));
    bars.append(bar);
  });
  chart.append(axis, bars);

  const ranked = products.map((name, index) => ({ name, net: sum(sales.filter(row => row.product === index)) }));
  ranked.sort((a, b) => b.net - a.net);
  for (const { name, net } of ranked) {
    const item = element("li");
    const line = element("div", undefined, "product-line");
    const track = element("div", undefined, "product-track");
    const fill = element("span");
    fill.style.setProperty("--width", (net / ranked[0].net * 100) + "%");
    line.append(element("span", name), element("strong", money(net)));
    track.append(fill);
    item.append(line, track);
    byId("product-list").append(item);
  }
}

function b2bSummary(code, rows) {
  const online = rows.filter(row => row.channel === "B2B");
  const orders = orderCount(online);
  if (!registrationCodes.has(code)) {
    return orders
      ? { status: "review", orders, reason: "B2B orders found, but code is absent from the list" }
      : { status: "unlisted", orders, reason: "Code absent from the supplied list" };
  }
  let reason = "Registered · orders through other channels";
  if (!rows.length) reason = "Registered · no orders under this code";
  else if (online.some(row => row.date >= "2025-04-01")) reason = "Registered · bought through B2B in Q2";
  else if (orders) reason = "Registered · B2B purchases in Q1 only";
  return { status: "registered", orders, reason };
}

function customerSummary(rows) {
  const q1 = rows.filter(row => row.date < "2025-04-01");
  const q2 = rows.filter(row => row.date >= "2025-04-01");
  const previous = sum(q1);
  const current = sum(q2);
  let trend = "No sales";
  if (q1.length && !q2.length) trend = "Inactive in Q2";
  else if (!q1.length && q2.length) trend = "First sale in Q2";
  else if (current > previous) trend = "Growing";
  else if (current < previous) trend = "Declining";
  else if (q1.length) trend = "Flat";
  return {
    previous, current, trend,
    change: previous > 0 ? (current - previous) / previous : null,
    average: q2.length ? current / orderCount(q2) : null,
  };
}

const summaries = customers.map(([code, name, segment]) => {
  const rows = sales.filter(row => row.code === code);
  return { code, name, segment, ...b2bSummary(code, rows), ...customerSummary(rows) };
});
const statuses = {
  registered: ["Registered", "green"],
  unlisted: ["Not on list", ""],
  review: ["Needs review", "amber"],
};
const trendColors = {
  Growing: "green",
  Declining: "amber",
  "Inactive in Q2": "amber",
  "First sale in Q2": "blue",
};

function customerCell({ name, code, segment }, detail = segment) {
  const cell = element("th", name);
  cell.scope = "row";
  cell.append(element("span", detail === code ? code : code + " · " + detail, "customer-code"));
  return cell;
}

function pill(label, color = "") {
  const cell = element("td");
  cell.append(element("span", label, "pill " + color));
  return cell;
}

function renderRows(table, status, rows, columns) {
  if (rows.length) {
    table.replaceChildren(...rows);
  } else {
    const empty = element("tr");
    const cell = element("td", "No customers match these filters.");
    cell.colSpan = columns;
    empty.append(cell);
    table.replaceChildren(empty);
  }
  status.textContent = rows.length + " of " + summaries.length + " customers";
}

function showB2B() {
  const search = byId("b2b-search").value.trim().toLocaleLowerCase("tr");
  const status = byId("registration-filter").value;
  const reason = byId("reason-filter").value;
  const matching = summaries.filter(row =>
    (!search || (row.name + " " + row.code).toLocaleLowerCase("tr").includes(search))
    && (!status || row.status === status) && (!reason || row.reason === reason)
  );
  const rows = matching.map(row => {
    const tr = element("tr");
    tr.append(customerCell(row, row.code), pill(...statuses[row.status]),
      element("td", row.orders, "number"), element("td", row.reason));
    return tr;
  });
  renderRows(byId("b2b-rows"), byId("b2b-count"), rows, 4);
}

function showCustomerInsights() {
  const filter = byId("trend-filter").value;
  const rows = summaries.filter(row => !filter || row.trend === filter)
    .sort((a, b) => b.current - a.current)
    .map(row => {
      const tr = element("tr");
      tr.append(customerCell(row), pill(row.trend, trendColors[row.trend]),
        element("td", money(row.previous), "number"), element("td", money(row.current), "number"),
        element("td", row.change === null ? "—" : percent.format(row.change), "number"),
        element("td", money(row.average), "number"));
      return tr;
    });
  renderRows(byId("customer-rows"), byId("customer-count"), rows, 6);
}

function showView() {
  const requested = location.hash.slice(1);
  const links = document.querySelectorAll("nav a");
  if (requested === "main" && document.querySelector("nav [aria-current]")) return;
  const active = [...links].some(link => link.hash === "#" + requested) ? requested : "overview";
  for (const view of document.querySelectorAll(".view")) view.hidden = view.id !== active;
  for (const link of links) {
    if (link.hash === "#" + active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

for (const reason of new Set(summaries.map(row => row.reason))) {
  byId("reason-filter").append(new Option(reason));
}
byId("customer-kpis").append(
  kpi("Growing accounts", summaries.filter(row => row.trend === "Growing").length, "Sales rose from Q1 to Q2"),
  kpi("Declining accounts", summaries.filter(row => row.trend === "Declining").length, "Bought in both periods", "#4b7ab8"),
  kpi("Win-back candidates", summaries.filter(row => row.trend === "Inactive in Q2").length, "Bought in Q1 and inactive in Q2", "#b47b35"),
);
byId("b2b-search").addEventListener("input", showB2B);
byId("registration-filter").addEventListener("change", showB2B);
byId("reason-filter").addEventListener("change", showB2B);
byId("trend-filter").addEventListener("change", showCustomerInsights);
window.addEventListener("hashchange", showView);
showOverview();
showB2B();
showCustomerInsights();
showView();
