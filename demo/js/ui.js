/* Small rendering toolkit: escaping templates, formatting, tables and SVG charts. */
(function () {
  "use strict";
  const H = globalThis.Halsa, ui = (H.ui = {});
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const show = (v) => (v == null || v === false ? "" : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(show).join("") : escape(v));
  /* Every interpolated value is escaped unless it is itself the result of html`...`. */
  const html = (parts, ...values) => new Raw(parts.reduce((out, p, i) => out + show(values[i - 1]) + p));

  ui.lang = "en";
  const N = (s) => s;                                          // marks a label that is translated later
  const t = (s, vars) => {
    let out = (ui.lang === "tr" && H.tr[s]) || s;
    if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
    return out;
  };
  const locale = () => (ui.lang === "tr" ? "tr-TR" : "en-GB");
  const num = (v, digits = 0) => (v == null ? "–" : v.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }));
  const money = (v) => (v == null ? "–" : (v < 0 ? "−" : "") + "₺" + num(Math.abs(Math.round(v))));
  const short = (v) => { const a = Math.abs(v), s = v < 0 ? "−₺" : "₺"; return a >= 1e6 ? s + num(a / 1e6, a >= 1e7 ? 1 : 2) + "M" : a >= 1e4 ? s + num(a / 1e3) + "K" : s + num(a); };
  const pct = (v, signed) => (v == null ? "–" : (signed && v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v) * 100, 1) + "%");
  const date = (d) => (!d ? "–" : new Date(d + "T00:00:00Z").toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
  const month = (d, long) => new Date(d + "-01T00:00:00Z").toLocaleDateString(locale(), { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
  Object.assign(ui, { Raw, html, t, N, num, money, short, pct, date, month, escape });

  /* ---- table: search, filters, sorting and paging over every row; only one page is drawn ---- */
  ui.tables = {};
  const fold = (s) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  ui.table = function (el, o) {
    const s = (ui.tables[o.id] = ui.tables[o.id] || { q: "", sort: o.sort || [o.cols[0].k, 1], page: 0, f: {}, open: null });
    Object.assign(s.f, o.preset || {});
    const size = o.size || 12, filters = o.filters || [];
    el.innerHTML = html`${(o.search || filters.length > 0) && html`<div class="controls">
      ${o.search && html`<label class="field grow"><span>${t("Search")}</span><input type="search" value="${s.q}" placeholder="${o.placeholder || ""}"></label>`}
      ${filters.map((f) => html`<label class="field"><span>${f.label}</span><select data-f="${f.id}"><option value="">${t("All")}</option>
        ${f.options.map(([v, l]) => html`<option value="${v}" ${s.f[f.id] === v ? new Raw("selected") : ""}>${l}</option>`)}</select></label>`)}</div>`}
      <div class="scroll" tabindex="0" role="region" aria-label="${o.label}"><table><thead><tr>${o.cols.map((c) => html`<th scope="col" class="${c.num ? "num" : ""} ${c.opt ? "opt" : ""}" data-k="${c.k}">
        ${c.sort ? html`<button type="button">${c.label}<i aria-hidden="true"></i></button>` : c.label}</th>`)}</tr></thead><tbody></tbody></table></div>
      <div class="pager"><span role="status"></span><span class="turn"><button type="button" class="ghost" data-step="-1">${t("Previous")}</button><button type="button" class="ghost" data-step="1">${t("Next")}</button></span></div>`;
    const body = el.querySelector("tbody"), status = el.querySelector("[role=status]");
    function draw() {
      const col = o.cols.find((c) => c.k === s.sort[0]) || o.cols[0], q = fold(s.q.trim());
      let rows = o.rows.filter((r) => (!q || fold(o.search(r)).includes(q)) && filters.every((f) => !s.f[f.id] || f.test(r, s.f[f.id])));
      if (col.sort) rows = rows.map((r, i) => [col.sort(r), i, r]).sort((a, b) => {
        if (a[0] == null || b[0] == null) return (a[0] == null) - (b[0] == null) || a[1] - b[1];   // unknown values always last
        const d = typeof a[0] === "string" ? a[0].localeCompare(b[0], "tr") : a[0] - b[0];
        return d * s.sort[1] || a[1] - b[1];
      }).map((x) => x[2]);
      const pages = Math.max(1, Math.ceil(rows.length / size));
      s.page = Math.min(s.page, pages - 1);
      const part = rows.slice(s.page * size, (s.page + 1) * size);
      body.innerHTML = part.length ? part.map((r) => {
        const key = o.key ? o.key(r) : null, open = key !== null && s.open === key;
        return html`<tr class="${o.href || o.expand ? "go" : ""} ${open ? "open" : ""} ${o.mark && o.mark(r) ? "marked" : ""}" ${o.href ? html`data-href="${o.href(r)}"` : ""} ${o.expand ? html`data-key="${key}"` : ""}>
          ${o.cols.map((c, i) => html`<td class="${c.num ? "num" : ""} ${c.opt ? "opt" : ""}">${i === 0 && o.expand ? html`<button type="button" class="link" aria-expanded="${open}">${c.cell(r)}</button>` : i === 0 && o.href ? html`<a href="${o.href(r)}">${c.cell(r)}</a>` : c.cell(r)}</td>`)}</tr>
          ${open ? html`<tr class="detail"><td colspan="${o.cols.length}">${o.expand(r)}</td></tr>` : ""}`;
      }).join("") : html`<tr><td colspan="${o.cols.length}" class="empty">${o.empty || t("Nothing matches these filters. Clear the search or choose All.")}</td></tr>`;
      status.textContent = t("{n} of {total} rows", { n: num(rows.length), total: num(o.rows.length) }) + (pages > 1 ? ` (${t("page {a} of {b}", { a: s.page + 1, b: pages })})` : "");
      el.querySelector(".turn").hidden = pages < 2;
      el.querySelector("[data-step='-1']").disabled = s.page === 0;
      el.querySelector("[data-step='1']").disabled = s.page >= pages - 1;
      for (const th of el.querySelectorAll("th")) th.setAttribute("aria-sort", th.dataset.k === s.sort[0] ? (s.sort[1] > 0 ? "ascending" : "descending") : "none");
    }
    el.addEventListener("input", (e) => { if (e.target.type === "search") { s.q = e.target.value; s.page = 0; draw(); } });
    el.addEventListener("change", (e) => { if (e.target.dataset.f) { s.f[e.target.dataset.f] = e.target.value; s.page = 0; draw(); } });
    el.addEventListener("click", (e) => {
      const th = e.target.closest("th"), step = e.target.closest("[data-step]"), row = e.target.closest("tbody tr.go");
      if (th && e.target.closest("button")) {
        const c = o.cols.find((x) => x.k === th.dataset.k);
        s.sort = s.sort[0] === c.k ? [c.k, -s.sort[1]] : [c.k, c.num ? -1 : 1]; s.page = 0; draw();
      } else if (step) { s.page += +step.dataset.step; draw(); }
      else if (row && row.dataset.key) { s.open = s.open === row.dataset.key ? null : row.dataset.key; draw(); }
      else if (row && !e.target.closest("a, button")) location.hash = row.dataset.href.slice(1);
    });
    draw();
  };

  /* ---- charts ---- */
  const tip = document.createElement("div");
  tip.className = "tip"; tip.hidden = true;
  const showTip = (content, x, y) => {
    if (!tip.isConnected) document.body.append(tip);
    tip.innerHTML = content; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + "px";
    tip.style.top = (y - h - 14 < 8 ? y + 18 : y - h - 14) + "px";
  };
  const hideTip = () => { tip.hidden = true; };
  addEventListener("scroll", hideTip, true);
  ui.hideTip = hideTip;
  const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].find((m) => m * p >= v) * p; };
  const legend = (series) => (series.length > 1 ? html`<div class="legend">${series.map((s) => html`<span><i style="background:${s.color}"></i>${s.name}</span>`)}</div>` : "");
  const dataTable = (o) => html`<details class="data"><summary>${t("Show as table")}</summary><div class="scroll"><table><thead><tr><th>${o.axis}</th>${o.series.map((s) => html`<th class="num">${s.name}</th>`)}</tr></thead>
    <tbody>${o.labels.map((l, i) => html`<tr><td>${l}</td>${o.series.map((s) => html`<td class="num">${s.values[i] == null ? "–" : o.fmt(s.values[i])}</td>`)}</tr>`)}</tbody></table></div></details>`;

  /* kind: "line" (series compared) or "column" (series stacked). onPick(i) makes the marks selectable. */
  ui.chart = function (el, o) {
    const W = Math.max(280, el.clientWidth || 600), Ht = o.height || 240, L = 48, R = 12, T = 14, B = 26, n = o.labels.length;
    const stacked = o.kind === "column", tops = o.labels.map((_, i) => (stacked ? o.series.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0) : Math.max(...o.series.map((s) => s.values[i] || 0))));
    const max = niceMax(Math.max(...tops, 1)), band = (W - L - R) / n, x = (i) => L + band * (i + .5), y = (v) => T + (Ht - T - B) * (1 - Math.max(0, v) / max);
    const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 44)));
    const f = (v) => v.toFixed(1), bw = Math.min(24, band * .62);
    let marks = "";
    if (stacked) o.labels.forEach((_, i) => {
      let base = 0;
      o.series.forEach((s, k) => {
        const v = Math.max(0, s.values[i] || 0); if (!v) return;
        const last = o.series.slice(k + 1).every((q) => !(q.values[i] > 0)), y0 = y(base) - (base ? 2 : 0), y1 = y(base + v), r = last ? Math.min(4, Math.max(0, y0 - y1)) : 0, a = x(i) - bw / 2, b = x(i) + bw / 2;
        if (y0 > y1) marks += `<path d="M${f(a)} ${f(y0)}V${f(y1 + r)}Q${f(a)} ${f(y1)} ${f(a + r)} ${f(y1)}H${f(b - r)}Q${f(b)} ${f(y1)} ${f(b)} ${f(y1 + r)}V${f(y0)}Z" fill="${s.color}"/>`;
        base += v;
      });
    });
    else for (const s of [...o.series].reverse()) {
      const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
      if (s.area) marks += `<path d="M${pts.map((p) => p.map(f).join(" ")).join("L")}L${f(pts.at(-1)[0])} ${Ht - B}L${f(pts[0][0])} ${Ht - B}Z" fill="${s.color}" opacity=".09"/>`;
      marks += `<path d="M${pts.map((p) => p.map(f).join(" ")).join("L")}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const e = pts.at(-1); marks += `<circle cx="${f(e[0])}" cy="${f(e[1])}" r="4" fill="${s.color}" stroke="#fff" stroke-width="2"/>`;
    }
    const grid = [0, .25, .5, .75, 1].map((g) => `<line x1="${L}" x2="${W - R}" y1="${f(y(max * g))}" y2="${f(y(max * g))}" class="grid"/><text x="${L - 8}" y="${f(y(max * g) + 4)}" text-anchor="end">${escape(o.tick(max * g))}</text>`).join("");
    const names = o.labels.map((l, i) => ((n - 1 - i) % every ? "" : `<text x="${f(x(i))}" y="${Ht - 7}" text-anchor="middle">${escape(l)}</text>`)).join("");
    const hits = o.labels.map((l, i) => `<rect x="${f(L + band * i)}" y="${T}" width="${f(band)}" height="${Ht - T - B}" fill="transparent" data-i="${i}" ${o.onPick ? `role="button" tabindex="0" aria-label="${escape((o.long || o.labels)[i])}"` : ""}/>`).join("");
    el.innerHTML = html`${legend(o.series)}${new Raw(`<svg viewBox="0 0 ${W} ${Ht}" width="100%" height="${Ht}" role="${o.onPick ? "group" : "img"}" aria-label="${escape(o.label)}">${grid}${names}<line class="cross" y1="${T}" y2="${Ht - B}" hidden/>${marks}${hits}</svg>`)}${dataTable({ ...o, labels: o.long || o.labels })}`;
    const svg = el.querySelector("svg"), cross = svg.querySelector(".cross");
    const at = (target, px, py) => {
      const i = +target.dataset.i;
      cross.removeAttribute("hidden"); cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i));
      showTip(html`<b>${(o.long || o.labels)[i]}</b>${o.series.map((s) => html`<span><i style="background:${s.color}"></i>${s.name}<strong>${s.values[i] == null ? "–" : o.fmt(s.values[i])}</strong></span>`)}${o.note ? html`<em>${o.note(i)}</em>` : ""}`, px, py);
    };
    svg.addEventListener("pointermove", (e) => { if (e.target.dataset.i) at(e.target, e.clientX, e.clientY); });
    svg.addEventListener("pointerleave", () => { hideTip(); cross.setAttribute("hidden", ""); });
    svg.addEventListener("focusin", (e) => { if (e.target.dataset.i) { const b = e.target.getBoundingClientRect(); at(e.target, b.x + b.width / 2, b.y + 40); } });
    svg.addEventListener("focusout", hideTip);
    if (o.onPick) {
      svg.classList.add("choose");
      svg.addEventListener("click", (e) => { if (e.target.dataset.i) { hideTip(); o.onPick(+e.target.dataset.i); } });
      svg.addEventListener("keydown", (e) => { if (e.target.dataset.i && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); hideTip(); o.onPick(+e.target.dataset.i); } });
    }
  };

  /* Horizontal bars as plain HTML. rows: {label, value, text, href, color} */
  ui.bars = (rows, max = Math.max(...rows.map((r) => r.value), 1)) => html`<ul class="bars">${rows.map((r) => {
    const inner = html`<span class="lbl">${r.label}</span><span class="val">${r.text}</span><span class="track"><i style="width:${(Math.max(0, r.value) / max) * 100}%;${r.color ? `background:${r.color}` : ""}"></i></span>`;
    return html`<li>${r.href ? html`<a href="${r.href}">${inner}</a>` : html`<div>${inner}</div>`}</li>`;
  })}</ul>`;
})();
