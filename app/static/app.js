// Census Income ML: the web page.
// Each page calls one API route, and each route runs one step in src/.

const PAGES = [
  { id: "load", num: 1, title: "Load the raw data", short: "Load data",
    desc: "Step 1. Read adult.data and adult.test exactly as downloaded and combine them into one table. Nothing is cleaned yet.",
    needs: null, render: renderLoad },
  { id: "raw", num: 2, title: "Explore the raw data", short: "Raw data",
    desc: "Step 2. Measure and chart the data quality problems before changing anything.",
    needs: "load", doneKey: "explore_raw", render: renderRaw },
  { id: "clean", num: 3, title: "Clean and preprocess", short: "Clean",
    desc: "Step 3. Fix every problem found in Step 2. Each action shows what it changed.",
    needs: "load", render: renderClean },
  { id: "explore-clean", num: 4, title: "Explore the clean data", short: "Clean data",
    desc: "Step 4. Chart the cleaned data and compare it with the raw data.",
    needs: "clean", render: null },
  { id: "train", num: 5, title: "Train the models", short: "Train",
    desc: "Step 5. Train Logistic Regression and Random Forest on the clean data.",
    needs: "clean", render: null },
  { id: "results", num: 6, title: "Evaluate the results", short: "Results",
    desc: "Step 6. Compare the models on the test set and discuss what they get right and wrong.",
    needs: "train", render: null },
  { id: "predict", num: 7, title: "Predict", short: "Predict",
    desc: "Try the trained model on a person you describe.",
    needs: "train", render: null },
];

let status = { done: {} };
const cache = {}; // results of each page, so switching pages keeps them

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) node.append(c instanceof Node ? c : document.createTextNode(c ?? ""));
  return node;
};
const fmt = (n) => Number(n).toLocaleString();

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
  return data;
}

function toast(message) {
  const t = $("#toast");
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 6000);
}

function runButton(label, onClick) {
  const btn = el("button", { class: "btn", type: "button" }, label);
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.replaceChildren(el("span", { class: "spinner" }), "Running...");
    try {
      await onClick();
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.replaceChildren(label);
    }
  });
  return btn;
}

function table(rows, columns) {
  columns = columns || Object.keys(rows[0] || {});
  return el("div", { class: "table-wrap" },
    el("table", {},
      el("thead", {}, el("tr", {}, columns.map((c) => el("th", {}, c)))),
      el("tbody", {}, rows.map((r) => el("tr", {}, columns.map((c) => el("td", { class: "mono" }, String(r[c]))))))));
}

function stat(value, label) {
  return el("div", { class: "stat" }, el("div", { class: "stat-value" }, value), el("div", { class: "stat-label" }, label));
}

// ---------- charts ----------
function chartColors() {
  const css = getComputedStyle(document.documentElement);
  return { text: css.getPropertyValue("--text").trim(), muted: css.getPropertyValue("--text-2").trim() };
}

function drawChart(container, fig) {
  const c = chartColors();
  const layout = { ...fig.layout, autosize: true, font: { ...(fig.layout.font || {}), color: c.text } };
  Plotly.newPlot(container, fig.data, layout, { responsive: true, displaylogo: false });
}

function chartCard(fig) {
  const box = el("div", { class: "chart" });
  const card = el("div", { class: "card" }, box);
  requestAnimationFrame(() => drawChart(box, fig));
  return card;
}

function recolorCharts() {
  const c = chartColors();
  document.querySelectorAll(".chart").forEach((node) => {
    if (node.data) Plotly.relayout(node, { "font.color": c.text });
  });
}

// ---------- Step 1 ----------
function renderLoad(page) {
  const out = el("div");
  const show = (s) => {
    out.replaceChildren(
      el("div", { class: "stats" },
        stat(fmt(s.rows), "rows"),
        stat(s.columns, "columns (14 features, the target and our source column)"),
        ...Object.entries(s.rows_per_file).map(([f, n]) => stat(fmt(n), `rows from ${f}`))),
      el("div", { class: "card" }, el("h2", {}, "First 10 rows, exactly as loaded"),
        el("p", { class: "muted" }, "Look closely: text values start with a space, and missing values are written as \"?\"."),
        table(s.head)),
      el("div", { class: "card" }, el("h2", {}, "Column types"), table(s.dtypes)));
  };
  const btn = runButton("Run Step 1: Load data", async () => {
    cache.load = await api("/api/load", { method: "POST" });
    await refreshStatus();
    show(cache.load);
  });
  if (!status.raw_files_present) {
    page.append(el("div", { class: "notice" },
      "The raw data files are not in data/raw/ yet. Run ", el("code", {}, "uv run python scripts/download_data.py"),
      " in the project folder, then come back."));
  }
  page.append(el("div", { class: "actions" }, btn), out);
  if (cache.load) show(cache.load);
}

// ---------- Step 2 ----------
function renderRaw(page) {
  const out = el("div");
  const show = (r) => {
    const f = r.figures;
    out.replaceChildren(
      el("div", { class: "card" }, el("h2", {}, `${r.problems.length} problems found`),
        el("ul", { class: "list problems" }, r.problems.map((p) =>
          el("li", {}, el("span", { class: "badge" }, fmt(p.count)),
            el("div", {}, el("strong", {}, p.problem), el("span", { class: "muted" }, p.detail)))))),
      el("div", { class: "grid" }, chartCard(f.missing), chartCard(f.target_labels)),
      el("div", { class: "card" }, el("div", { class: "chart" })),
      el("div", { class: "grid" }, chartCard(f.outliers), chartCard(f.correlation)),
      el("div", { class: "grid" }, chartCard(f.workclass), chartCard(f.occupation)),
      el("div", { class: "grid" }, chartCard(f.native_country)));
    const hist = out.children[2].querySelector(".chart");
    requestAnimationFrame(() => drawChart(hist, f.numeric_histograms));
  };
  page.append(el("div", { class: "actions" }, runButton("Run Step 2: Explore raw data", async () => {
    cache.raw = await api("/api/explore/raw");
    await refreshStatus();
    show(cache.raw);
  })), out);
  if (cache.raw) show(cache.raw);
}

// ---------- Step 3 ----------
function renderClean(page) {
  const out = el("div");
  const strategy = el("select", { id: "strategy" },
    el("option", { value: "mode" }, "Fill missing values with the most frequent value"),
    el("option", { value: "drop" }, "Drop rows with missing values"));
  const show = (r) => {
    strategy.value = r.missing_strategy;
    out.replaceChildren(
      el("div", { class: "stats" },
        stat(fmt(r.rows_before), "rows before"),
        stat(fmt(r.rows_after), "rows after"),
        stat(r.columns_after, "columns after"),
        stat(r.report.length, "cleaning actions")),
      el("div", { class: "card" }, el("h2", {}, "Cleaning report"),
        el("ul", { class: "list report" }, r.report.map((a) =>
          el("li", {}, el("span", { class: "badge" }, fmt(a.changed)),
            el("div", {}, el("strong", {}, `${a.step}. ${a.action}`),
              el("span", { class: "muted" }, `${a.why} ${a.detail}`)))))),
      el("div", { class: "card" }, el("h2", {}, "Before: first 5 raw rows"), table(r.preview_before)),
      el("div", { class: "card" }, el("h2", {}, "After: first 5 clean rows"), table(r.preview_after)));
  };
  page.append(el("div", { class: "actions" }, strategy, runButton("Run Step 3: Clean data", async () => {
    cache.clean = await api("/api/clean", { method: "POST", body: { missing_strategy: strategy.value } });
    await refreshStatus();
    show(cache.clean);
  })), out);
  if (cache.clean) show(cache.clean);
}

// ---------- navigation ----------
function isUnlocked(p) {
  return p.render && (!p.needs || status.done[p.needs]);
}

function renderNav() {
  const current = currentPage();
  $("#nav").replaceChildren(...PAGES.map((p) => {
    const locked = !isUnlocked(p);
    const done = status.done[p.doneKey || p.id];
    const classes = ["nav-item", p.id === current.id ? "active" : "", locked ? "locked" : "", done ? "done" : ""].join(" ");
    const item = el("button", { class: classes, type: "button", title: !p.render ? "Built in a later milestone" : locked ? "Run the earlier steps first" : "" },
      el("span", { class: "nav-num" }, done ? "✓" : p.num), p.short);
    item.addEventListener("click", () => { if (!locked) location.hash = p.id; });
    return item;
  }));
}

function currentPage() {
  const id = location.hash.slice(1);
  const p = PAGES.find((x) => x.id === id);
  return p && isUnlocked(p) ? p : PAGES[0];
}

function renderPage() {
  const p = currentPage();
  $("#page-title").textContent = p.title;
  $("#page-desc").textContent = p.desc;
  const page = $("#page");
  page.replaceChildren();
  p.render(page);
  renderNav();
}

async function refreshStatus() {
  status = await api("/api/status");
  renderNav();
}

// ---------- theme ----------
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  $("#theme-toggle").textContent = theme === "dark" ? "Light mode" : "Dark mode";
  recolorCharts();
}
$("#theme-toggle").addEventListener("click", () =>
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

window.addEventListener("hashchange", renderPage);

(async () => {
  setTheme(localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  await refreshStatus();
  renderPage();
})();
