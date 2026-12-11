// Census Income ML: the web page.
// Each page calls one API route, and each route runs one step in src/.

// ---------- small helpers ----------
const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const fmt = (n) => Number(n).toLocaleString("en-US");
const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;

const ICON_PATHS = {
  play: "M7 5v14l11-7z",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 8v5M12 16.5v.5M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  chart: "M4 20h16M7 16v-4M12 16V7M17 16v-7",
  brain: "M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01",
  wand: "M4 20 15 9M14 4v3M18 6l-2 2M20 10h-3M9 4l.5 1.5L11 6l-1.5.5L9 8l-.5-1.5L7 6l1.5-.5z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v10H6z",
  dot: "M12 12h.01",
};

function icon(name, cls = "icon") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", name === "play" ? "currentColor" : "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", cls);
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", ICON_PATHS[name]);
  svg.append(path);
  return svg;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json" },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
  return data;
}

function toast(message) {
  const root = $("#toast-root");
  const t = el("div", { class: "toast", role: "alert" }, icon("alert"), el("div", {}, message));
  root.replaceChildren(t);
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.remove(), 7000);
}

// ---------- reusable pieces ----------
function stat(label, value, note) {
  return el("div", { class: "stat" },
    el("div", { class: "stat-label" }, label),
    el("div", { class: "stat-value" }, value),
    note ? el("div", { class: "stat-note" }, note) : null);
}

function chip(text, kind = "info") {
  return el("span", { class: `chip ${kind}` }, text);
}

function section(title, sub, ...content) {
  return el("section", { class: "section fade-in" },
    el("div", { class: "section-head" }, el("h2", {}, title), sub ? el("p", {}, sub) : null),
    ...content);
}

// Show hidden spaces as dots and "?" as a red marker, so raw problems are visible.
function cell(value) {
  const s = String(value);
  if (s.trim() === "?") return el("td", {}, el("span", { class: "q" }, s.replace(/ /g, "·")));
  const lead = s.length - s.trimStart().length;
  if (lead > 0) return el("td", {}, el("span", { class: "ws" }, "·".repeat(lead)), s.trimStart());
  return el("td", {}, s);
}

function table(rows, columns) {
  columns = columns || Object.keys(rows[0] || {});
  return el("div", { class: "table-wrap" },
    el("table", {},
      el("thead", {}, el("tr", {}, columns.map((c) => el("th", {}, c)))),
      el("tbody", {}, rows.map((r) => el("tr", {}, columns.map((c) => cell(r[c])))))));
}

function rawLegend() {
  return el("div", { class: "legend-row" },
    el("span", {}, el("span", { class: "ws" }, "·"), " a hidden space at the start of a value"),
    el("span", {}, el("span", { class: "q" }, "?"), " a missing value written as \"?\""));
}

// ---------- charts ----------
function themeColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name) => css.getPropertyValue(name).trim();
  return { text: v("--text"), muted: v("--text-2"), grid: v("--border"), surface: v("--surface") };
}

function themedLayout(fig) {
  const c = themeColors();
  const layout = JSON.parse(JSON.stringify(fig.layout || {}));
  layout.autosize = true;
  layout.font = { ...(layout.font || {}), color: c.text };
  layout.hoverlabel = { ...(layout.hoverlabel || {}), bgcolor: c.surface, bordercolor: c.grid, font: { color: c.text } };
  if (layout.title) layout.title.font = { ...(layout.title.font || {}), color: c.text };
  for (const key of Object.keys(layout)) {
    if (/^[xy]axis\d*$/.test(key)) {
      layout[key] = { ...layout[key], gridcolor: c.grid, linecolor: c.grid, tickfont: { color: c.muted } };
    }
  }
  const cartesian = (fig.data || []).some((tr) => tr.type !== "pie");
  if (cartesian && !Object.keys(layout).some((k) => /^[xy]axis/.test(k))) {
    layout.xaxis = { gridcolor: c.grid, linecolor: c.grid, tickfont: { color: c.muted } };
    layout.yaxis = { gridcolor: c.grid, linecolor: c.grid, tickfont: { color: c.muted } };
  }
  (layout.annotations || []).forEach((a) => (a.font = { ...(a.font || {}), color: c.muted, size: 12.5 }));
  return layout;
}

function drawChart(node, fig) {
  node._fig = fig;
  Plotly.react(node, fig.data, themedLayout(fig), { responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"] });
}

function chartCard(fig, extraClass = "") {
  const box = el("div", { class: "chart" });
  const card = el("div", { class: `card chart-card ${extraClass}` }, box);
  requestAnimationFrame(() => drawChart(box, fig));
  return card;
}

function redrawCharts() {
  document.querySelectorAll(".chart").forEach((node) => node._fig && drawChart(node, node._fig));
}

// ---------- pages ----------
const PAGES = [
  {
    id: "load", num: 1, title: "Load the raw data", sub: "Read the two raw files",
    desc: "Step 1. Read adult.data and adult.test exactly as downloaded and combine them into one table. Nothing is cleaned yet.",
    intro: { icon: "file", heading: "What this step does", points: [
      "Reads both UCI files, which have no header row, and names the 15 columns.",
      "Skips the junk first line of adult.test.",
      "Stacks the two files into one table and records which file each row came from.",
      "Changes nothing else, so Step 2 can see every problem."] },
    run: () => api("/api/load", { method: "POST" }),
    render: renderLoad,
  },
  {
    id: "raw", num: 2, title: "Explore the raw data", sub: "Find the data problems", needs: "load", doneKey: "explore_raw",
    desc: "Step 2. Measure and chart every data quality problem before changing anything.",
    intro: { icon: "search", heading: "What this step does", points: [
      "Counts missing values, hidden spaces, duplicates, outliers and inconsistent labels.",
      "Charts the distributions of the numeric columns and the top categories.",
      "Leaves the data untouched: this is only a look."] },
    run: () => api("/api/explore/raw"),
    render: renderRaw,
  },
  {
    id: "clean", num: 3, title: "Clean and preprocess", sub: "Fix every problem", needs: "load",
    desc: "Step 3. Fix every problem found in Step 2, in 12 actions. Each action shows what it changed.",
    intro: { icon: "wand", heading: "What this step does", points: [
      "Strips spaces, turns \"?\" into real missing values and fixes the target labels.",
      "Removes duplicates and fills missing values.",
      "Drops redundant columns, caps outliers, reduces skew and groups rare countries."] },
    controls: () => {
      const select = el("select", { id: "strategy", "aria-label": "Missing values" },
        el("option", { value: "mode" }, "Fill missing with the most frequent value"),
        el("option", { value: "drop" }, "Drop rows with missing values"));
      if (cache.clean) select.value = cache.clean.missing_strategy;
      return select;
    },
    run: () => api("/api/clean", { method: "POST", body: { missing_strategy: $("#strategy").value } }),
    render: renderClean,
  },
  {
    id: "explore-clean", num: 4, title: "Explore the clean data", sub: "Compare and find patterns", needs: "clean", doneKey: "explore_clean",
    desc: "Step 4. Compare the clean data with the raw data, then look at who earns more than $50K.",
    intro: { icon: "chart", heading: "What this step does", points: [
      "Shows the before and after numbers for missing values, duplicates and labels.",
      "Shows how the log transform and the capping changed the distributions.",
      "Charts the share of people earning more than $50K by education, occupation, sex and age."] },
    run: () => api("/api/explore/clean"),
    render: renderExploreClean,
  },
  { id: "train", num: 5, title: "Train the models", sub: "Coming in the next milestone", needs: "clean" },
  { id: "results", num: 6, title: "Evaluate the results", sub: "Coming in the next milestone", needs: "train" },
  { id: "predict", num: 7, title: "Predict", sub: "Coming in the next milestone", needs: "train" },
];

let status = { done: {} };
const cache = {};

function renderLoad(s, out) {
  out.append(
    el("div", { class: "stats fade-in" },
      stat("Rows", fmt(s.rows), "both files combined"),
      ...Object.entries(s.rows_per_file).map(([f, n]) => stat(`Rows from ${f}`, fmt(n))),
      stat("Columns", s.columns, "14 features, the target and the source")),
    section("First 10 rows, exactly as loaded", "Every text value starts with a hidden space, and missing values are written as \"?\".",
      el("div", { class: "card" }, rawLegend(), table(s.head))),
    section("Column types", "Text columns are read as text and numbers as integers.",
      el("div", { class: "card" }, table(s.dtypes))));
}

function renderRaw(r, out) {
  const f = r.figures;
  out.append(
    section(`${r.problems.length} problems found`, "Each problem is fixed in Step 3.",
      el("div", { class: "problem-grid" }, r.problems.map((p) =>
        el("div", { class: "problem" },
          el("div", { class: "problem-icon" }, icon("alert")),
          el("div", {}, el("h3", {}, p.problem, chip(fmt(p.count), "bad")), el("p", {}, p.detail)))))),
    section("Missing values and labels", "\"?\" is counted as missing. Quotes around labels show the hidden spaces and full stops.",
      el("div", { class: "grid-2" }, chartCard(f.missing), chartCard(f.target_labels))),
    section("Numeric columns", "Distributions, outliers and how the numbers relate to each other.",
      chartCard(f.numeric_histograms),
      el("div", { class: "grid-2" }, chartCard(f.outliers), chartCard(f.correlation))),
    section("Text columns", "The 10 most common values. Red bars are \"?\", the hidden missing values.",
      el("div", { class: "grid-2" }, chartCard(f.workclass), chartCard(f.occupation)),
      el("div", { class: "grid-2" }, chartCard(f.native_country))));
}

function renderClean(r, out) {
  const removed = r.rows_before - r.rows_after;
  const tabs = el("div", { class: "segmented" });
  const tableBox = el("div");
  const showTab = (which) => {
    tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === which));
    tableBox.replaceChildren(
      which === "before" ? rawLegend() : null,
      table(which === "before" ? r.preview_before : r.preview_after));
  };
  ["before", "after"].forEach((t) =>
    tabs.append(el("button", { type: "button", "data-tab": t, onclick: () => showTab(t) }, t === "before" ? "Before" : "After")));
  showTab("after");

  out.append(
    el("div", { class: "stats fade-in" },
      stat("Rows before", fmt(r.rows_before)),
      stat("Rows after", fmt(r.rows_after), chip(`${fmt(removed)} removed`, removed ? "bad" : "good")),
      stat("Columns after", r.columns_after, "13 features and the target"),
      stat("Cleaning actions", r.report.length, r.missing_strategy === "mode" ? "missing values filled" : "missing rows dropped")),
    section("Cleaning report", "The actions run in this order. The number on the right is how many values or rows each one changed.",
      el("div", { class: "card" }, el("ol", { class: "timeline" }, r.report.map((a) =>
        el("li", {},
          el("span", { class: "t-num" }, a.step),
          el("div", {}, el("h3", {}, a.action), el("p", {}, a.why), a.detail ? el("div", { class: "t-detail" }, a.detail) : null),
          chip(fmt(a.changed), "info")))))),
    section("The first 5 rows, before and after", "Switch between the raw rows and the clean rows.",
      el("div", { class: "card" },
        el("div", { class: "card-head" }, el("p", { class: "card-sub" }, "Raw rows come from Step 1. Clean rows are the result of the actions above."), tabs),
        tableBox)));
}

function renderExploreClean(r, out) {
  const f = r.figures;
  const by = Object.fromEntries(r.comparison.map((c) => [c.check, c]));
  const delta = (c) => {
    const d = c.after - c.before;
    return chip(d === 0 ? "no change" : `${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}`, d < 0 ? "good" : "info");
  };
  out.append(
    el("div", { class: "stats fade-in" },
      ...["Missing values", "Duplicate rows", "Target labels", "Rows"].map((k) =>
        stat(k, fmt(by[k].after), el("span", {}, delta(by[k]), ` from ${fmt(by[k].before)}`)))),
    section("What the data tells us", "Patterns found in the clean data.",
      el("div", { class: "card" }, el("ul", { class: "insights" },
        r.insights.map((t) => el("li", {}, icon("sparkle"), el("span", {}, t)))))),
    section("Before and after cleaning", "Red is the raw data and green is the clean data.",
      el("div", { class: "grid-2" }, chartCard(f.before_after), chartCard(f.target_balance)),
      el("div", { class: "grid-2" }, chartCard(f.skew_fix), chartCard(f.hours))),
    section("Who earns more than $50K?", "The share of people earning more than $50K in each group. Hover over a bar to see how many people it covers.",
      el("div", { class: "grid-2" }, chartCard(f.by_education), chartCard(f.by_age)),
      el("div", { class: "grid-2" }, chartCard(f.by_occupation), chartCard(f.by_sex)),
      el("div", { class: "grid-2" }, chartCard(f.correlation, "span-2"))));
}

// ---------- page shell ----------
function isBuilt(p) { return typeof p.run === "function"; }
function isUnlocked(p) { return isBuilt(p) && (!p.needs || status.done[p.needs]); }
function isDone(p) { return Boolean(status.done[p.doneKey || p.id]); }

function currentPage() {
  const p = PAGES.find((x) => x.id === location.hash.slice(1));
  return p && isUnlocked(p) ? p : PAGES[0];
}

function renderNav() {
  const current = currentPage();
  const doneCount = PAGES.filter(isDone).length;
  $("#progress-text").textContent = `${doneCount} of ${PAGES.length} steps`;
  $("#progress-fill").style.width = `${(doneCount / PAGES.length) * 100}%`;
  $("#nav").replaceChildren(...PAGES.map((p) => {
    const locked = !isUnlocked(p);
    const done = isDone(p);
    const classes = ["nav-item", p.id === current.id && "active", locked && "locked", done && "done"].filter(Boolean).join(" ");
    const sub = !isBuilt(p) ? p.sub : locked ? "Run the earlier steps first" : p.sub;
    return el("button", {
      class: classes, type: "button", "aria-current": p.id === current.id ? "page" : null,
      onclick: () => { if (!locked) location.hash = p.id; },
    },
      el("span", { class: "nav-num" }, done ? icon("check") : String(p.num)),
      el("span", { class: "nav-text" }, el("span", { class: "nav-title" }, p.title), el("span", { class: "nav-sub" }, sub)));
  }));
}

function introCard(p) {
  return el("div", { class: "card intro fade-in" },
    el("div", {},
      el("h2", {}, p.intro.heading),
      el("ul", {}, p.intro.points.map((t) => el("li", {}, icon("check"), el("span", {}, t))))),
    el("div", { class: "intro-art" }, icon(p.intro.icon)));
}

function renderPage() {
  const p = currentPage();
  $("#page-title").textContent = p.title;
  $("#page-desc").textContent = p.desc;
  const page = $("#page");
  const out = el("div");
  page.replaceChildren();

  if (p.id === "load" && !status.raw_files_present) {
    page.append(el("div", { class: "notice" }, icon("alert"), el("div", {},
      el("strong", {}, "The raw data files are not downloaded yet. "),
      "In the project folder, run ", el("code", {}, "uv run python scripts/download_data.py"), ", then press Run.")));
  }

  const runBtn = el("button", { class: cache[p.id] ? "btn secondary" : "btn", type: "button" });
  const setLabel = () => runBtn.replaceChildren(icon(cache[p.id] ? "refresh" : "play"), cache[p.id] ? "Run again" : `Run Step ${p.num}`);
  setLabel();
  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    runBtn.replaceChildren(el("span", { class: "spinner" }), "Running...");
    out.replaceChildren(el("div", { class: "skeleton" }), el("div", { class: "skeleton tall" }));
    try {
      cache[p.id] = await p.run();
      await refreshStatus();
      out.replaceChildren();
      p.render(cache[p.id], out);
      runBtn.className = "btn secondary";
    } catch (err) {
      out.replaceChildren(cache[p.id] ? "" : introCard(p));
      if (cache[p.id]) p.render(cache[p.id], out);
      toast(err.message);
    } finally {
      runBtn.disabled = false;
      setLabel();
    }
  });
  $("#header-actions").replaceChildren(...[p.controls ? p.controls() : null, runBtn].filter(Boolean));

  if (cache[p.id]) p.render(cache[p.id], out);
  else out.append(introCard(p));
  page.append(out);
  renderNav();
  window.scrollTo({ top: 0 });
}

async function refreshStatus() {
  status = await api("/api/status");
  // A step that was re-run clears the results of later steps on the server.
  for (const p of PAGES) if (cache[p.id] && !isDone(p)) delete cache[p.id];
  renderNav();
}

// ---------- theme ----------
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  document.querySelectorAll("[data-theme-choice]").forEach((b) => b.classList.toggle("on", b.dataset.themeChoice === theme));
  redrawCharts();
}
document.querySelectorAll("[data-theme-choice]").forEach((b) =>
  b.addEventListener("click", () => setTheme(b.dataset.themeChoice)));

window.addEventListener("hashchange", renderPage);

(async () => {
  setTheme(localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  try {
    await refreshStatus();
  } catch (err) {
    toast("Could not reach the server. Is it running?");
  }
  renderPage();
})();
