// Census income: the web page.
// Each step page calls one API route, and each route runs one step module in src/.
// Navigation: an overview page plus a track of the 7 steps across the top.
// The arrow keys and the pager at the bottom move between pages.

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

// One icon set: 24px grid, drawn at 16px with a 1.5 stroke.
const ICON_PATHS = {
  alert: "M12 8v5M12 16.5v.5M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  play: "M8 5.5v13l10-6.5z",
  again: "M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5",
  forward: "M5 5.5v13l7-6.5zM13 5.5v13l7-6.5z",
  arrow: "M5 12h14M13 6l6 6-6 6",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0",
};

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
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
function stat(label, value, note, small = false) {
  return el("div", { class: "stat" },
    el("div", { class: "stat-label" }, label),
    el("div", { class: small ? "stat-value small" : "stat-value" }, value),
    note ? el("div", { class: "stat-note" }, note) : null);
}

// The top right of every page: the controls and the main button on one row,
// then one plain line that says what pressing the button does.
function setActions(controls, button, hint) {
  $("#header-actions").replaceChildren(
    el("div", { class: "action-row" }, controls, button),
    hint ? el("div", { class: "action-hint" }, hint) : null);
}

function labelled(text, control) {
  return el("label", { class: "inline-label" }, text, control);
}

// Shows "Running step 5  12s" on a button while a step runs.
function busy(button, text) {
  const started = Date.now();
  const time = el("span", { class: "elapsed" }, "0s");
  button.disabled = true;
  button.replaceChildren(el("span", { class: "spinner" }), text, time);
  const timer = setInterval(() => { time.textContent = `${Math.round((Date.now() - started) / 1000)}s`; }, 1000);
  return () => clearInterval(timer);
}

function emptyCard(title, text) {
  return el("div", { class: "card empty" }, el("div", {}, el("h3", {}, title), el("p", {}, text)));
}

function tag(text, kind = "") {
  return el("span", { class: `tag ${kind}` }, text);
}

function section(title, sub, ...content) {
  return el("section", { class: "section" },
    el("div", { class: "section-head" }, el("div", {}, el("h2", {}, title), sub ? el("p", {}, sub) : null)),
    ...content);
}

function notes(items) {
  return el("div", { class: "card" }, el("ol", { class: "notes" }, items.map((t) => el("li", {}, el("span", {}, t)))));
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
  return { text: v("--text"), muted: v("--text-2"), faint: v("--text-3"), grid: v("--hairline"), line: v("--hairline-strong"), surface: v("--surface") };
}

function themedLayout(fig) {
  const c = themeColors();
  const layout = JSON.parse(JSON.stringify(fig.layout || {}));
  const axis = (a) => ({ ...a, gridcolor: c.grid, linecolor: c.line, zerolinecolor: c.line,
    tickfont: { ...((a && a.tickfont) || {}), color: c.muted },
    title: a && a.title ? { ...(typeof a.title === "string" ? { text: a.title } : a.title), font: { color: c.muted, size: 12 } } : undefined });
  layout.autosize = true;
  layout.font = { ...(layout.font || {}), color: c.text };
  layout.hoverlabel = { ...(layout.hoverlabel || {}), bgcolor: c.surface, bordercolor: c.line, font: { color: c.text, family: "IBM Plex Sans, sans-serif" } };
  if (layout.title) layout.title.font = { ...(layout.title.font || {}), color: c.text };
  if (layout.legend) layout.legend.font = { ...(layout.legend.font || {}), color: c.muted };
  for (const key of Object.keys(layout)) {
    if (/^[xy]axis\d*$/.test(key)) layout[key] = axis(layout[key]);
  }
  const cartesian = (fig.data || []).some((tr) => tr.type !== "pie");
  if (cartesian && !Object.keys(layout).some((k) => /^[xy]axis/.test(k))) {
    layout.xaxis = axis({});
    layout.yaxis = axis({});
  }
  (layout.annotations || []).forEach((a) => (a.font = { ...(a.font || {}), color: c.muted, size: 12 }));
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

// ---------- state ----------
let status = { done: {}, facts: {} };
const cache = {};          // the last result of each step page
const running = new Set(); // pages whose step is running now
let runAllState = null;    // set while "Run all steps" works through the steps

const MODEL_INFO = {
  logreg: { name: "Logistic Regression", color: "#8E8E96" },
  rf: { name: "Random Forest", color: "#1A9583" },
};
const trainChoice = { models: ["logreg", "rf"], tune: true };
function trainOptions() { return { models: [...trainChoice.models], tune: trainChoice.tune }; }

let predictState = { options: null, form: null, result: null, actual: null };

// ---------- pages ----------
const OVERVIEW = { id: "overview", short: "Overview" };

const STEPS = [
  {
    id: "load", num: 1, short: "Load", title: "Load the raw data", auto: true,
    desc: "Read adult.data and adult.test exactly as downloaded and stack them into one table. The app does this when it starts, so the data is already here.",
    about: [
      "Reads both UCI files, which have no header row, and names the 15 columns",
      "Skips the junk first line of adult.test",
      "Stacks the two files into one table and records which file each row came from",
      "Changes nothing else, so Step 2 can see every problem"],
    hint: "Reads the two raw files again. The later steps are cleared.",
    figure: (f) => f.rows_loaded == null ? null : `${fmt(f.rows_loaded)} rows`,
    fetch: () => api("/api/load"),
    run: () => api("/api/load", { method: "POST" }),
    render: renderLoad,
  },
  {
    id: "raw", num: 2, short: "Raw data", title: "Explore the raw data", needs: "load", doneKey: "explore_raw", auto: true,
    desc: "Measure and chart every data quality problem before changing anything. This step only looks, so it runs as soon as you open it.",
    about: [
      "Counts missing values, hidden spaces, duplicates, outliers and inconsistent labels",
      "Charts the distributions of the numeric columns and the most common categories",
      "Leaves the data untouched"],
    hint: "Measures the problems again. The data is not changed.",
    figure: (f) => f.problems == null ? null : `${f.problems} problems`,
    fetch: () => api("/api/explore/raw"),
    run: () => api("/api/explore/raw"),
    render: renderRaw,
  },
  {
    id: "clean", num: 3, short: "Clean", title: "Clean and preprocess", needs: "load",
    desc: "Fix every problem found in Step 2, in 12 actions. Each action shows what it changed and why.",
    about: [
      "Strips spaces, turns \"?\" into real missing values and fixes the target labels",
      "Removes duplicates and fills or drops missing values",
      "Drops redundant columns, caps outliers, reduces skew and groups rare countries"],
    hint: "Runs the 12 cleaning actions with the choice on the left. Steps 4 to 7 are cleared.",
    empty: "Choose how to handle missing values, then press Run step 3. The cleaning report and the before and after rows appear here.",
    figure: (f) => f.rows_clean == null ? null : `${fmt(f.rows_clean)} rows`,
    controls: () => {
      const select = el("select", { id: "strategy", "aria-label": "Missing values" },
        el("option", { value: "mode" }, "Fill missing with the most common value"),
        el("option", { value: "drop" }, "Drop rows with missing values"));
      if (cache.clean) select.value = cache.clean.missing_strategy;
      return labelled("Missing values", select);
    },
    fetch: () => api("/api/clean"),
    run: () => api("/api/clean", { method: "POST", body: { missing_strategy: $("#strategy") ? $("#strategy").value : "mode" } }),
    render: renderClean,
  },
  {
    id: "explore-clean", num: 4, short: "Clean data", title: "Explore the clean data", needs: "clean", doneKey: "explore_clean", auto: true,
    desc: "Compare the clean data with the raw data, then look at who earned more than $50K.",
    about: [
      "Shows the before and after numbers for missing values, duplicates and labels",
      "Shows how the log transform and the capping changed the distributions",
      "Charts the share of people earning more than $50K by education, occupation, sex and age"],
    hint: "Draws the clean data charts again. The data is not changed.",
    figure: (f) => f.findings == null ? null : `${f.findings} findings`,
    fetch: () => api("/api/explore/clean"),
    run: () => api("/api/explore/clean"),
    render: renderExploreClean,
  },
  {
    id: "train", num: 5, short: "Train", title: "Train the models", needs: "clean", gapBefore: true,
    desc: "Split the clean data 80/20, then train Logistic Regression and Random Forest inside a pipeline that scales and encodes the data.",
    about: [
      "Keeps 20% of the people aside as a test set that no model sees until Step 6",
      "Trains Logistic Regression, a simple and explainable baseline, and Random Forest, which can learn more complex patterns",
      "Tries several settings for each model with 5-fold cross-validation and keeps the best",
      "Tuning takes a minute or two on the full data, and Quick mode skips it"],
    hint: "Trains the ticked models. Tuned takes a minute or two and Quick a few seconds. Steps 6 and 7 are cleared.",
    empty: "Tick the models, choose Tuned or Quick, then press Run step 5. The split, each model's settings and the tuning charts appear here.",
    figure: (f) => (f.models || []).length ? `${f.models.length} models` : null,
    controls: trainControls,
    fetch: () => api("/api/train"),
    run: () => api("/api/train", { method: "POST", body: trainOptions() }),
    render: renderTrain,
  },
  {
    id: "results", num: 6, short: "Evaluate", title: "Evaluate the results", needs: "train", doneKey: "evaluate", auto: true,
    desc: "Score both models on the test set, compare them with a simple baseline and discuss what the results mean.",
    about: [
      "Scores each model on people it has never seen: accuracy, precision, recall, F1 and ROC-AUC",
      "Compares them with a baseline that always guesses \"<=50K\"",
      "Shows where the models go wrong, what they learned and whether they work equally well for each group"],
    hint: "Scores the trained models on the test set again.",
    figure: (f) => f.best ? `F1 ${f.best.f1.toFixed(3)}` : null,
    fetch: () => api("/api/evaluate"),
    run: () => api("/api/evaluate"),
    render: renderResults,
  },
  {
    id: "predict", num: 7, short: "Predict", title: "Predict", needs: "train", gapBefore: true,
    desc: "Describe a person and see what each trained model predicts, and why.",
    about: [
      "Takes one person's answers, in everyday units such as dollars and hours",
      "Cleans them with the same settings Step 3 learned, so the model sees them exactly like the training data",
      "Shows each model's chance that the person earned more than $50K, and for Logistic Regression which answers moved it most"],
    figure: () => status.done.predict ? "Tried" : status.done.train ? "Ready" : null,
    custom: renderPredict,
  },
];
const PAGES = [OVERVIEW, ...STEPS];
const byId = Object.fromEntries(PAGES.map((p) => [p.id, p]));
const stepOf = (key) => STEPS.find((s) => (s.doneKey || s.id) === key || s.id === key);

function isUnlocked(p) { return !p.needs || Boolean(status.done[p.needs]); }
function isDone(p) { return p.id !== "overview" && Boolean(status.done[p.doneKey || p.id]); }
// A step that is next in line while the app works through the steps says so,
// in place of "Needs step N", which would read as if something were missing.
function queued(p) {
  const at = status.preparing || (runAllState && runAllState.num);
  return Boolean(at) && p.num > at;
}
function needsText(p) { return queued(p) ? "Coming up" : `Needs step ${stepOf(p.needs).num}`; }

function currentPage() {
  const p = byId[location.hash.slice(1)];
  return p && isUnlocked(p) ? p : OVERVIEW;
}

// ---------- step renderers ----------
function renderLoad(s, out) {
  out.append(
    el("div", { class: "stats" },
      stat("Rows", fmt(s.rows), "both files combined"),
      ...Object.entries(s.rows_per_file).map(([f, n]) => stat(`Rows from ${f}`, fmt(n))),
      stat("Columns", s.columns, "14 features, the target and the source file")),
    section("The first 10 rows, exactly as loaded", "Every text value starts with a hidden space, and missing values are written as \"?\".",
      el("div", { class: "card" }, rawLegend(), table(s.head))),
    section("What each column means", "Text columns are read as text (object) and numbers as whole numbers (int64). The source column is ours, not part of the data.",
      el("div", { class: "card" }, table(s.dtypes.map((d) => ({ Column: d.column, Type: d.dtype, Meaning: d.meaning || "" }))))));
}

function renderRaw(r, out) {
  const f = r.figures;
  out.append(
    section(`${r.problems.length} problems found`, "Each one is fixed in Step 3. The figure on the right is how many values or rows it affects.",
      el("div", { class: "card" }, el("ul", { class: "rows" }, r.problems.map((p) =>
        el("li", {}, el("h3", {}, p.problem), el("p", {}, p.detail), el("span", { class: "count" }, fmt(p.count))))))),
    section("Missing values and labels", "\"?\" is counted as missing. Quotes around the labels show the hidden spaces and full stops.",
      el("div", { class: "grid" }, chartCard(f.missing), chartCard(f.target_labels))),
    section("Numeric columns", "Distributions, outliers and how the numbers relate to each other.",
      chartCard(f.numeric_histograms),
      el("div", { class: "grid" }, chartCard(f.outliers), chartCard(f.correlation))),
    section("Text columns", "The 10 most common values. Red bars are \"?\", the hidden missing values.",
      el("div", { class: "grid" }, chartCard(f.workclass), chartCard(f.occupation)),
      chartCard(f.native_country)));
}

function renderClean(r, out) {
  const removed = r.rows_before - r.rows_after;
  const tabs = el("div", { class: "segmented", role: "group", "aria-label": "Rows to show" });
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
    el("div", { class: "stats" },
      stat("Rows before", fmt(r.rows_before)),
      stat("Rows after", fmt(r.rows_after), `${fmt(removed)} removed`),
      stat("Columns after", r.columns_after, "13 features and the target"),
      stat("Cleaning actions", r.report.length, r.missing_strategy === "mode" ? "missing values filled" : "missing rows dropped")),
    section("Cleaning report", "The actions run in this order. The figure on the right is how many values or rows each one changed.",
      el("div", { class: "card" }, el("ol", { class: "steps-list" }, r.report.map((a) =>
        el("li", {},
          el("span", { class: "n" }, String(a.step).padStart(2, "0")),
          el("div", {}, el("h3", {}, a.action), el("p", {}, a.why), a.detail ? el("div", { class: "detail" }, a.detail) : null),
          el("span", { class: "count" }, fmt(a.changed))))))),
    r.comparison ? section("Fill or drop: the two choices compared", "The cleaning was run both ways on the same raw data, so you can see what each choice costs.",
      el("div", { class: "card" },
        el("div", { class: "table-wrap plain" }, el("table", {},
          el("thead", {}, el("tr", {}, el("th", {}, "Missing values"), el("th", { class: "num" }, "Rows left"), el("th", { class: "num" }, "Rows lost"), el("th", { class: "num" }, "Share earning >$50K"))),
          el("tbody", {}, r.comparison.map((c) => el("tr", { class: c.strategy === r.missing_strategy ? "best" : null },
            el("td", {}, c.name, c.strategy === r.missing_strategy ? tag("used now", "info") : null),
            el("td", { class: "num" }, fmt(c.rows_after)),
            el("td", { class: "num" }, fmt(c.rows_lost)),
            el("td", { class: "num" }, pct(c.positive_share))))))),
        el("p", { class: "card-foot" }, compareText(r.comparison)))) : null,
    section("The first 5 rows, before and after", "Switch between the raw rows and the clean rows.",
      el("div", { class: "card" },
        el("div", { class: "card-head" }, el("p", { class: "card-sub" }, "Raw rows come from Step 1. Clean rows are the result of the actions above."),
          el("div", { class: "action-row" }, tabs,
            el("a", { class: "btn secondary", href: "/api/clean/download", download: "adult_clean.csv" }, icon("download"), "Download the clean data"))),
        tableBox)));
}

function compareText(c) {
  const fill = c.find((x) => x.strategy === "mode");
  const drop = c.find((x) => x.strategy === "drop");
  if (!fill || !drop) return "";
  const extra = drop.rows_lost - fill.rows_lost;
  return `Dropping loses ${fmt(extra)} more people (${pct(extra / (fill.rows_after || 1))} of the data), while the share earning more than $50K moves from ${pct(fill.positive_share)} to ${pct(drop.positive_share)}. `
    + "Filling keeps everyone and only guesses a few text values, which is why the app fills by default.";
}

function renderExploreClean(r, out) {
  const f = r.figures;
  const by = Object.fromEntries(r.comparison.map((c) => [c.check, c]));
  const delta = (c) => {
    const d = c.after - c.before;
    return d === 0 ? `no change from ${fmt(c.before)}` : `${d > 0 ? "+" : "−"}${fmt(Math.abs(d))} from ${fmt(c.before)}`;
  };
  out.append(
    el("div", { class: "stats" },
      ...["Missing values", "Duplicate rows", "Target labels", "Rows"].map((k) => stat(k, fmt(by[k].after), delta(by[k])))),
    section("What the clean data shows", "Patterns found in the clean data, worked out from the numbers.", notes(r.insights)),
    section("Before and after cleaning", "Grey is the raw data and teal is the clean data.",
      chartCard(f.before_after),
      el("div", { class: "grid" }, chartCard(f.target_balance), chartCard(f.hours)),
      chartCard(f.skew_fix)),
    section("Who earned more than $50K", "The share of people earning more than $50K in each group. The highest group is in teal. Hover over a bar to see how many people it covers.",
      el("div", { class: "grid" }, chartCard(f.by_education), chartCard(f.by_age)),
      el("div", { class: "grid" }, chartCard(f.by_occupation), chartCard(f.by_sex)),
      chartCard(f.correlation)));
}

function trainControls() {
  const toggles = el("div", { class: "toggles", role: "group", "aria-label": "Models" });
  for (const [key, info] of Object.entries(MODEL_INFO)) {
    const box = el("input", { type: "checkbox", value: key });
    box.checked = trainChoice.models.includes(key);
    box.addEventListener("change", () => {
      trainChoice.models = Object.keys(MODEL_INFO).filter((k) => toggles.querySelector(`input[value="${k}"]`).checked);
    });
    toggles.append(el("label", { class: "toggle" }, box, info.name));
  }
  return el("div", { class: "controls" }, labelled("Models", toggles), labelled("Training", modeSwitch()));
}

function modeSwitch() {
  const mode = el("div", { class: "segmented", role: "group", "aria-label": "Tuning" });
  const paint = () => mode.querySelectorAll("button").forEach((b) => b.classList.toggle("on", (b.dataset.tune === "1") === trainChoice.tune));
  const set = (tune) => { trainChoice.tune = tune; paint(); };
  mode.append(
    el("button", { type: "button", "data-tune": "1", title: "Tries several settings with cross-validation", onclick: () => set(true) }, "Tuned"),
    el("button", { type: "button", "data-tune": "0", title: "Fits each model once with default settings", onclick: () => set(false) }, "Quick"));
  paint();
  return mode;
}

function renderTrain(r, out) {
  const s = r.split;
  const steps = [
    ["Split the data 80/20", `${fmt(s.train_rows)} people to learn from and ${fmt(s.test_rows)} kept aside for Step 6. The split is stratified, so both parts have the same share of people earning more than $50K.`],
    ["Scale the numbers", "StandardScaler gives every numeric column a mean of 0 and a spread of 1, so age and capital gain are on the same scale."],
    ["One-hot encode the text", `OneHotEncoder turns each text value into its own 0/1 column, giving ${r.summary[0].features_after_encoding} columns in total.`],
    ["Fit each model", "Both models use balanced class weights, so the smaller \">50K\" group counts as much as the larger one."],
    s.tuned
      ? ["Tune with cross-validation", `GridSearchCV splits the training data into ${s.folds} parts, trains on 4 and scores F1 on the fifth, 5 times for every setting, and keeps the setting with the best average.`]
      : ["Tuning skipped", "Quick mode fits each model once with sensible default settings."],
  ];
  out.append(
    el("div", { class: "stats" },
      stat("Training rows", fmt(s.train_rows), "80% of the clean data"),
      stat("Test rows", fmt(s.test_rows), "kept aside until Step 6"),
      stat("Earn more than $50K", pct(s.train_positive_share), "the same share in both parts"),
      stat("Models trained", r.summary.length, s.tuned ? "tuned" : "quick mode")),
    section("Models trained", "Each model is saved with the cleaning settings, so it can predict on new people later.",
      el("div", { class: "model-grid" }, r.summary.map((m) =>
        el("div", { class: "card" },
          el("div", { class: "model-head" },
            el("span", { class: "swatch", style: `background:${MODEL_INFO[m.key].color}` }),
            el("h3", {}, m.name),
            tag(`${m.seconds}s`)),
          el("p", { class: "card-sub" }, m.why),
          el("dl", { class: "kv" },
            el("dt", {}, "Settings kept"), el("dd", {}, m.settings),
            el("dt", {}, "Mean F1 in cross-validation"), el("dd", {}, m.cv_f1 === null ? "not tuned" : `${m.cv_f1.toFixed(3)} ± ${m.cv_f1_std.toFixed(3)}`),
            el("dt", {}, "Settings tried"), el("dd", {}, String(m.combinations)),
            el("dt", {}, "Saved to"), el("dd", {}, `models/${m.key}.joblib`)))))),
    section("How the training works", "The same pipeline is used for both models. Every part of it is fitted on the training rows only.",
      el("div", { class: "card" }, el("ol", { class: "steps-list" }, steps.map(([title, text], i) =>
        el("li", {}, el("span", { class: "n" }, String(i + 1).padStart(2, "0")), el("div", {}, el("h3", {}, title), el("p", {}, text))))))),
    r.figures.cv_results
      ? section("Tuning results", "The F1 score of every setting tried. The thin line on each bar shows how much it varied between the 5 parts.",
          chartCard(r.figures.cv_results),
          el("div", { class: "grid wide-left" }, chartCard(r.figures.overfit), el("div", { class: "card explain" },
            el("h3", { class: "card-title" }, "Reading this chart"),
            el("p", {}, "The grey bar is the score on the data the model trained on, and the teal bar is the score on the part it did not see."),
            el("p", {}, "When the grey bar is much higher, the model has memorised the training data instead of learning patterns that carry over to new people. This is called overfitting."))))
      : null);
}

const METRIC_LABELS = [["accuracy", "Accuracy"], ["precision", "Precision"], ["recall", "Recall"], ["f1", "F1"], ["roc_auc", "ROC-AUC"]];

function metricsTable(r) {
  const rows = [r.baseline, ...r.results];
  return el("div", { class: "table-wrap plain" }, el("table", {},
    el("thead", {}, el("tr", {}, el("th", {}, "Model"), METRIC_LABELS.map(([, l]) => el("th", { class: "num" }, l)))),
    el("tbody", {}, rows.map((row) => el("tr", { class: row.key === r.best ? "best" : null },
      el("td", {}, row.key === "baseline" ? el("span", { class: "muted" }, row.name) : row.name, row.key === r.best ? tag("best", "info") : null),
      METRIC_LABELS.map(([k]) => el("td", { class: "num" }, row[k].toFixed(3))))))));
}

function renderResults(r, out) {
  const best = r.results.find((x) => x.key === r.best);
  const f = r.figures;
  const groupRows = r.groups.map((g) => ({
    Group: `${g.column}: ${g.group}`, People: fmt(g.people), "Actually >50K": pct(g.actual_share),
    "Predicted >50K": pct(g.predicted_share), Recall: pct(g.recall), Precision: pct(g.precision),
  }));
  out.append(
    el("div", { class: "stats" },
      stat("Best model", best.name, `F1 ${best.f1.toFixed(3)}`, true),
      stat("Accuracy", pct(best.accuracy), `the baseline gets ${pct(r.baseline.accuracy)}`),
      stat("Recall", pct(best.recall), "of the people earning >$50K are found"),
      stat("Precision", pct(best.precision), "of its >$50K predictions are right"),
      stat("ROC-AUC", best.roc_auc.toFixed(3), "0.5 is a coin flip, 1 is perfect")),
    section("Discussion", `What the results mean, worked out from the numbers on ${fmt(r.test_rows)} people the models never saw.`, notes(r.discussion)),
    section("Scores on the test set", "Accuracy alone is misleading here, because always guessing \"<=50K\" is right most of the time. F1 balances precision and recall.",
      el("div", { class: "card" }, metricsTable(r)),
      el("div", { class: "grid" }, chartCard(f.metrics), chartCard(f.roc))),
    section("Where the models go wrong", "Rows are the real answer and columns are the prediction. The top right box counts false alarms and the bottom left box counts the people the model missed.",
      el("div", { class: "grid" }, ...Object.keys(r.confusion).map((k) => chartCard(f[`cm_${k}`])))),
    section("Choosing the threshold", "The model gives a probability, and 0.5 turns it into a yes or no. Move the slider to see what a different cut-off would change.",
      r.thresholds ? thresholdExplorer(r) : null,
      chartCard(f.threshold)),
    (f.importance || f.coefficients)
      ? section("What the models learned", "The features each model relies on most.",
          el("div", { class: "grid" }, f.importance ? chartCard(f.importance) : null, f.coefficients ? chartCard(f.coefficients) : null))
      : null,
    section("Does it work equally well for every group", `How ${r.best_name} does for each sex and race group with at least 30 people in the test set.`,
      chartCard(f.groups),
      el("div", { class: "card" }, table(groupRows))));
}

// Try any threshold live. The server sends the confusion counts at every
// threshold from 0.05 to 0.95, so moving the slider needs no new request.
function thresholdExplorer(r) {
  let key = r.best;
  const slider = el("input", { type: "range", min: "0.05", max: "0.95", step: "0.01", value: "0.5", "aria-label": "Threshold" });
  const value = el("span", { class: "slider-value" }, "0.50");
  const grid = el("div");
  const figures = el("div", { class: "mini-stats" });
  const sentence = el("p", { class: "card-foot" });
  const models = el("div", { class: "segmented", role: "group", "aria-label": "Model" });
  const paint = () => models.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.key === key));
  for (const res of r.results) {
    models.append(el("button", { type: "button", "data-key": res.key, onclick: () => { key = res.key; paint(); update(); } }, res.name));
  }
  paint();
  const cellBox = (label, n, kind) => el("div", { class: `cm-cell ${kind}` }, el("span", {}, label), el("strong", {}, fmt(n)));
  const update = () => {
    const t = Number(slider.value);
    value.textContent = t.toFixed(2);
    const row = r.thresholds[key].reduce((a, b) => (Math.abs(b.threshold - t) < Math.abs(a.threshold - t) ? b : a));
    const { tp, fp, fn, tn } = row;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    const accuracy = (tp + tn) / (tp + fp + fn + tn);
    grid.replaceChildren(el("div", { class: "cm" },
      el("span", {}), el("span", { class: "cm-head" }, "Predicted <=50K"), el("span", { class: "cm-head" }, "Predicted >50K"),
      el("span", { class: "cm-side" }, "Really <=50K"), cellBox("right", tn, "ok"), cellBox("false alarms", fp, "bad"),
      el("span", { class: "cm-side" }, "Really >50K"), cellBox("missed", fn, "bad"), cellBox("found", tp, "ok")));
    figures.replaceChildren(
      ...[["Precision", precision], ["Recall", recall], ["F1", f1], ["Accuracy", accuracy]].map(([l, v]) =>
        el("div", {}, el("span", {}, l), el("strong", {}, v.toFixed(3)))));
    sentence.textContent = `At ${t.toFixed(2)}, the model says ">50K" for ${fmt(tp + fp)} people: ${fmt(tp)} of them really earn more and ${fmt(fp)} are false alarms. It misses ${fmt(fn)} of the ${fmt(tp + fn)} people who earn more.`;
  };
  slider.addEventListener("input", update);
  update();
  return el("div", { class: "card" },
    el("div", { class: "card-head" },
      el("div", { class: "slider-row" }, el("label", { class: "inline-label" }, "Threshold", slider), value),
      models),
    el("div", { class: "explorer" }, grid, figures),
    sentence);
}

// ---------- Step 7 ----------
async function renderPredict(out) {
  const exampleBtn = el("button", { class: "btn secondary", type: "button" }, icon("person"), "Fill with a real person");
  setActions(null, exampleBtn, "Picks someone from the test set, fills the form and predicts, so you can see if the models get them right.");
  out.append(el("div", { class: "skeleton tall" }));
  try {
    if (!predictState.options) predictState.options = await api("/api/predict/options");
    if (!predictState.result && status.done.predict) {
      const last = await api("/api/predict/last");
      predictState = { ...predictState, form: { ...last.form }, result: last.result, actual: last.actual };
    }
  } catch (err) {
    out.replaceChildren();
    toast(err.message);
    return;
  }
  const opts = predictState.options;
  if (!predictState.form) predictState.form = Object.fromEntries(opts.fields.map((f) => [f.name, f.default]));

  const form = el("form", { class: "form-grid", novalidate: true });
  const inputs = {};
  for (const f of opts.fields) {
    const id = `f-${f.name}`;
    const input = f.type === "select"
      ? el("select", { id, name: f.name }, f.choices.map((c) => el("option", { value: c }, c)))
      : el("input", { id, name: f.name, type: "number", min: f.min, max: f.max, step: f.step, required: true });
    input.value = predictState.form[f.name];
    input.addEventListener("input", () => {
      predictState.form[f.name] = input.value;
      predictState.actual = null;
    });
    inputs[f.name] = input;
    form.append(el("div", { class: "field" },
      el("label", { for: id }, f.label),
      input,
      f.type === "number" ? el("span", { class: "hint" }, `${fmt(f.min)} to ${fmt(f.max)}`) : null));
  }

  const resultBox = el("div", { class: "result-col" });
  const preparedBox = el("div", { class: "stack" });
  const predictBtn = el("button", { class: "btn", type: "submit" }, icon("play"), "Predict");
  const resetBtn = el("button", { class: "btn secondary", type: "button" }, "Reset");
  form.append(el("div", { class: "form-actions" }, predictBtn, resetBtn));

  const fill = (values) => {
    for (const [k, v] of Object.entries(values)) {
      if (inputs[k]) inputs[k].value = v;
      predictState.form[k] = v;
    }
  };

  const showResult = () => {
    const res = predictState.result;
    if (!res) {
      resultBox.replaceChildren(el("div", { class: "card result-empty" },
        el("h3", {}, "No prediction yet"),
        el("p", {}, "Describe a person and press Predict, or fill the form with a real person from the test set.")));
      preparedBox.replaceChildren();
      return;
    }
    const actual = predictState.actual;
    resultBox.replaceChildren(
      actual ? el("div", { class: "card actual" }, el("span", {}, "A real person from the test set. Their real income was"), el("strong", {}, actual === ">50K" ? "more than $50K" : "$50K or less")) : null,
      ...res.predictions.map((p) => {
        const high = p.label === ">50K";
        const right = actual ? p.label === actual : null;
        return el("div", { class: "card result-card" },
          el("div", { class: "model-head" },
            el("span", { class: "swatch", style: `background:${MODEL_INFO[p.key].color}` }),
            el("h3", {}, p.name),
            right === null ? null : tag(right ? "correct" : "wrong", right ? "good" : "bad")),
          el("div", { class: "prob" }, pct(p.probability, 0)),
          el("div", { class: "prob-label" }, "chance of earning more than $50K"),
          el("div", { class: "meter", role: "img", "aria-label": pct(p.probability, 0) },
            el("div", { class: `meter-fill${high ? " high" : ""}`, style: `transform:scaleX(${p.probability.toFixed(3)})` }),
            el("div", { class: "meter-mark", title: "0.5 threshold" })),
          el("div", { class: "verdict" }, "Prediction: ", el("strong", {}, high ? "more than $50K" : "$50K or less")),
          p.reasons && p.reasons.length
            ? el("div", { class: "reasons" },
                el("h4", {}, "What moved this prediction"),
                el("ul", {}, p.reasons.map((x) => el("li", {},
                  el("span", { class: `arrow ${x.direction}` }, x.direction === "up" ? "▲" : "▼"),
                  el("span", { class: "reason-text" }, x.feature),
                  el("span", { class: "reason-effect" }, `${x.effect > 0 ? "+" : "−"}${Math.abs(x.effect).toFixed(2)}`)))))
            : null);
      }));
    preparedBox.replaceChildren(section("What the model receives",
      "The form values after the same cleaning as Step 3: education becomes a number, hours are capped, capital amounts go through log(1 + x) and rare countries become \"Other\".",
      el("div", { class: "card" }, table([res.prepared]))));
  };

  const doPredict = async () => {
    const stop = busy(predictBtn, "Predicting");
    try {
      predictState.result = await api("/api/predict", { method: "POST", body: { record: { ...predictState.form } } });
      await refreshStatus();
      showResult();
    } catch (err) {
      toast(err.message);
    } finally {
      stop();
      predictBtn.disabled = false;
      predictBtn.replaceChildren(icon("play"), "Predict");
    }
  };

  form.addEventListener("submit", (e) => { e.preventDefault(); doPredict(); });
  resetBtn.addEventListener("click", () => {
    fill(Object.fromEntries(opts.fields.map((f) => [f.name, f.default])));
    predictState.result = null;
    predictState.actual = null;
    showResult();
  });
  exampleBtn.addEventListener("click", async () => {
    try {
      const ex = await api("/api/predict/example");
      fill(ex.form);
      predictState.actual = ex.actual;
      await doPredict();
      predictState.actual = ex.actual;
      showResult();
    } catch (err) {
      toast(err.message);
    }
  });

  showResult();
  out.replaceChildren(
    aboutCard(byId.predict),
    el("div", { class: "predict-layout" },
      el("div", { class: "card" },
        el("h2", { class: "card-title" }, "About the person"),
        el("p", { class: "card-sub" }, "Change any value, then press Predict. Every field starts at the most common value in the data."),
        form),
      resultBox),
    preparedBox);
}

// ---------- overview ----------
function renderOverview(out) {
  const f = status.facts || {};
  const runBtn = el("button", { class: "btn", type: "button", onclick: runAll });
  if (status.preparing) {
    runBtn.replaceChildren(el("span", { class: "spinner" }), `Getting step ${status.preparing} of 7 ready`);
  } else if (runAllState) {
    const t = el("span", { class: "elapsed" }, `${Math.round((Date.now() - runAllState.started) / 1000)}s`);
    runBtn.replaceChildren(el("span", { class: "spinner" }), `Running step ${runAllState.num} of 7`, t);
    clearInterval(renderOverview.timer);
    renderOverview.timer = setInterval(() => {
      if (!t.isConnected || !runAllState) return clearInterval(renderOverview.timer);
      t.textContent = `${Math.round((Date.now() - runAllState.started) / 1000)}s`;
    }, 1000);
  } else {
    runBtn.replaceChildren(icon("forward"), isDone(byId.results) ? "Run all steps again" : "Run all steps");
  }
  runBtn.disabled = Boolean(runAllState) || Boolean(status.preparing) || !status.done.load;
  setActions(labelled("Training", modeSwitch()), runBtn, status.preparing
    ? "The app runs every step once when it starts, with Quick training, so all 7 are ready. You can run any step again once it has finished."
    : "Runs Steps 2 to 7 in order with the missing values filled, then predicts for one real person. Tuned training takes a minute or two, Quick a few seconds.");

  if (status.prepare_error) {
    out.append(el("div", { class: "notice" }, icon("alert"), el("div", {},
      status.prepare_error, ". Open that step and run it, or press Run all steps.")));
  }

  if (!status.raw_files_present || !status.done.load) {
    out.append(el("div", { class: "notice" }, icon("alert"), el("div", {},
      "The raw data could not be downloaded when the app started. In the project folder, run ",
      el("code", {}, "uv run python scripts/download_data.py"), ", then restart the app.")));
  }

  const best = f.best;
  if (best) {
    out.append(el("div", { class: "stats" },
      stat("Best model", best.name, null, true),
      stat("F1 on the test set", best.f1.toFixed(3)),
      stat("Accuracy", pct(best.accuracy), `the baseline gets ${pct(best.baseline_accuracy)}`),
      stat("People in the test set", fmt(best.test_rows))));
  } else if (status.done.load) {
    out.append(emptyCard("No scores yet",
      status.preparing
        ? "The app is training the models and scoring them now. The scores appear here in a few seconds."
        : "The best model's scores appear here once Steps 5 and 6 have run. Press Run all steps, or open each step from the table below."));
  }

  const total = f.rows_loaded || 1;
  const flow = [
    ["Loaded from the raw files", "Step 1, adult.data and adult.test", f.rows_loaded],
    ["Left after cleaning", "Step 3, duplicates removed", f.rows_clean],
    ["Used to train the models", "Step 5, 80% of the clean rows", f.train_rows],
    ["Kept aside to test them", "Step 5, 20% of the clean rows", f.test_rows],
    ["Predicted correctly", best ? `Step 6, by ${best.name}` : "Step 6, by the best model", best ? best.correct : null],
  ];
  out.append(section("Where the records go", "How many of the census records reach each stage of the project.",
    el("div", { class: "card" }, el("div", { class: "flow" }, flow.map(([label, sub, n], i) =>
      el("div", { class: `flow-row${i === flow.length - 1 ? " result" : ""}` },
        el("div", { class: "flow-label" }, label, el("span", {}, sub)),
        el("div", { class: "flow-bar" }, el("div", { class: "flow-fill", style: `transform:scaleX(${n == null ? 0 : (n / total).toFixed(4)})` })),
        n == null ? el("div", { class: "flow-value empty" }, "Not run yet") : el("div", { class: "flow-value" }, fmt(n))))))));

  out.append(section("The seven steps", "Each step is one page. Open one to see what it did and why.",
    el("div", { class: "card", style: "padding: 8px 12px" }, el("div", { class: "ledger" }, STEPS.map((s) => {
      const locked = !isUnlocked(s);
      const figure = s.figure(f);
      const state = running.has(s.id) ? ["running", "Running"] : isDone(s) ? ["done", "Done"] : locked ? ["", needsText(s)] : ["", queued(s) ? "Coming up" : "Not run"];
      return el("button", { class: "ledger-row", type: "button", disabled: locked, onclick: () => go(s.id) },
        el("span", { class: "ledger-n" }, String(s.num).padStart(2, "0")),
        el("span", { class: "ledger-name" }, s.title),
        el("span", { class: "ledger-what" }, s.about ? s.about[0] : s.desc),
        el("span", { class: "ledger-figure" }, figure || ""),
        el("span", { class: `ledger-state ${state[0]}` }, state[1]),
        el("span", { class: "ledger-go" }, icon("arrow")));
    })))));

  out.append(section("About the data", null,
    el("div", { class: "card about" },
      el("div", {}, el("h2", {}, "The question"),
        el("p", {}, "Can we predict from a person's census answers whether they earned more than $50K a year? Each person is one row with 14 answers such as age, education, occupation and hours worked.")),
      el("div", {}, el("h2", {}, "The source"),
        el("p", {}, "The Adult dataset from the UCI Machine Learning Repository, extracted from the 1994 US census by Barry Becker and Ronny Kohavi. 48,842 rows in two files, shared under CC BY 4.0.")))));
}

// Step 7 in "Run all": predict for one real person from the test set.
async function samplePrediction() {
  const ex = await api("/api/predict/example");
  const result = await api("/api/predict", { method: "POST", body: { record: ex.form, actual: ex.actual } });
  predictState = { options: predictState.options, form: { ...ex.form }, result, actual: ex.actual };
  return result;
}

async function runAll() {
  if (runAllState) return;
  const sequence = [
    ["raw", () => api("/api/explore/raw")],
    ["clean", () => api("/api/clean", { method: "POST", body: { missing_strategy: (cache.clean && cache.clean.missing_strategy) || "mode" } })],
    ["explore-clean", () => api("/api/explore/clean")],
    ["train", () => api("/api/train", { method: "POST", body: trainOptions() })],
    ["results", () => api("/api/evaluate")],
    ["predict", samplePrediction],
  ];
  try {
    for (const [id, call] of sequence) {
      runAllState = { num: byId[id].num, started: (runAllState && runAllState.started) || Date.now() };
      running.add(id);
      refreshView();
      try {
        cache[id] = await call();
        if (id === "train") predictState = { options: null, form: null, result: null, actual: null };
      } finally {
        running.delete(id);
      }
      await refreshStatus();
    }
  } catch (err) {
    toast(err.message);
  } finally {
    runAllState = null;
    await refreshStatus().catch(() => {});
    refreshView();
  }
}

// Re-render the overview while "Run all" moves on; on step pages only the track changes.
function refreshView() {
  renderTrack();
  if (currentPage() === OVERVIEW) renderPage();
}

// ---------- the page shell ----------
function go(id) { location.hash = id; }

function renderTrack() {
  const current = currentPage();
  const f = status.facts || {};
  const doneCount = STEPS.filter(isDone).length;
  const items = [];
  for (const p of PAGES) {
    if (p.gapBefore) items.push(el("span", { class: "track-gap", "aria-hidden": "true" }));
    const locked = !isUnlocked(p);
    const done = isDone(p);
    const figure = p === OVERVIEW
      ? `${doneCount} of 7 done`
      : running.has(p.id) ? "Running" : (!locked && p.figure(f)) || (locked || queued(p) ? needsText(p) : "Not run");
    const classes = ["stage", p === OVERVIEW && "overview", p.id === current.id && "active", locked && "locked", done && "done", running.has(p.id) && "running"].filter(Boolean).join(" ");
    items.push(el("button", {
      class: classes, type: "button", "aria-current": p.id === current.id ? "page" : null, "aria-disabled": locked ? "true" : null,
      title: locked ? (queued(p) ? "The app is getting this step ready" : `Run step ${stepOf(p.needs).num} first`) : p.title || "Overview",
      onclick: () => { if (!locked) go(p.id); },
    },
      el("span", { class: "stage-num" }, p === OVERVIEW ? "00" : String(p.num).padStart(2, "0")),
      el("span", { class: "stage-title" }, p.short),
      el("span", { class: "stage-figure" }, figure)));
  }
  $("#track").replaceChildren(...items);
  const active = $("#track .stage.active");
  if (active && active.scrollIntoView) active.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function renderPager() {
  const current = currentPage();
  const i = PAGES.indexOf(current);
  const link = (p, cls, label) => {
    if (!p) return null;
    const locked = !isUnlocked(p);
    return el("a", { class: `${cls}${locked ? " disabled" : ""}`, href: locked ? null : `#${p.id}`, "aria-disabled": locked ? "true" : null },
      el("span", {}, locked ? needsText(p) : label),
      p === OVERVIEW ? "Overview" : `${p.num}. ${p.title}`);
  };
  $("#pager").replaceChildren(...[link(PAGES[i - 1], "prev", "Previous"), link(PAGES[i + 1], "next", "Next")].filter(Boolean));
}

function aboutCard(p) {
  return el("div", { class: "card" },
    el("h2", { class: "card-title" }, "What this step does"),
    el("ul", { class: "about-list" }, p.about.map((t) => el("li", {}, t))));
}

async function renderPage() {
  const p = currentPage();
  $("#page-title").textContent = p === OVERVIEW ? "Who earned more than $50K in 1994" : `${p.num}. ${p.title}`;
  $("#page-desc").textContent = p === OVERVIEW
    ? "A course project that takes the raw census files through cleaning, two models and an evaluation, then lets you try the models on one person. Every step is shown with what it did and why."
    : p.desc;
  document.title = p === OVERVIEW ? "Census income" : `${p.num}. ${p.title} · Census income`;
  const page = $("#page");
  const out = el("div");
  page.replaceChildren(out);
  renderTrack();
  renderPager();

  if (p === OVERVIEW) { renderOverview(out); return; }
  if (p.custom) { $("#header-actions").replaceChildren(); p.custom(out); return; }

  const runBtn = el("button", { type: "button" });
  const setLabel = () => {
    runBtn.className = "btn";
    runBtn.replaceChildren(icon(cache[p.id] ? "again" : "play"), cache[p.id] ? `Run step ${p.num} again` : `Run step ${p.num}`);
  };
  setLabel();
  const body = el("div");
  const show = () => {
    body.replaceChildren();
    if (cache[p.id]) p.render(cache[p.id], body);
    else if (p.empty) body.append(emptyCard("Not run yet", p.empty));
  };

  const run = async (call) => {
    const stop = busy(runBtn, `Running step ${p.num}`);
    running.add(p.id);
    renderTrack();
    if (!cache[p.id]) body.replaceChildren(el("div", { class: "skeleton" }), el("div", { class: "skeleton tall" }));
    try {
      const result = await call();
      cache[p.id] = result;
      if (p.id === "train") predictState = { options: null, form: null, result: null, actual: null };
      await refreshStatus();
    } catch (err) {
      toast(err.message);
    } finally {
      stop();
      running.delete(p.id);
      runBtn.disabled = false;
      setLabel();
      renderTrack();
      if (currentPage() === p) show();
    }
  };
  runBtn.addEventListener("click", () => run(p.run));
  setActions(p.controls ? p.controls() : null, runBtn, p.hint);

  body.className = "stack";
  out.append(aboutCard(p), body);
  if (cache[p.id]) show();
  else if (running.has(p.id)) body.append(el("div", { class: "skeleton" }), el("div", { class: "skeleton tall" }));
  else if (isDone(p) && p.fetch) run(p.fetch);       // done earlier: show the saved result
  else if (p.auto && isUnlocked(p)) run(p.run);       // a step that only looks runs by itself
  else show();
}

let prepId = null;     // the step page the start-up run is on
let pageReady = false; // true once the first page has been drawn
let prepTimer = null;

async function refreshStatus() {
  const before = status.preparing || null;
  status = await api("/api/status");
  followPreparation(before);
  // Re-running a step clears the results of later steps on the server.
  for (const p of STEPS) if (cache[p.id] && !isDone(p)) delete cache[p.id];
  if (!status.done.train) predictState = { options: null, form: null, result: null, actual: null };
  renderTrack();
}

// While the app runs every step on start, show that step as running and check
// again every second. When a step finishes, redraw the page if it was waiting.
function followPreparation(before) {
  const now = status.preparing || null;
  if (prepId) running.delete(prepId);
  prepId = now ? STEPS.find((s) => s.num === now).id : null;
  if (prepId) running.add(prepId);
  if (now && !prepTimer) {
    prepTimer = setInterval(() => refreshStatus().catch(() => {}), 1000);
  } else if (!now && prepTimer) {
    clearInterval(prepTimer);
    prepTimer = null;
  }
  if (before === now || !pageReady) return;
  const page = currentPage();
  if (page === OVERVIEW) { if (before) renderPage(); return; }
  if (location.hash.slice(1) !== page.id) { renderPage(); return; }  // a page that was locked is open now
  if (page.id === "predict" ? !predictState.result : !cache[page.id]) renderPage();
}

// ---------- keyboard ----------
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.target.closest && e.target.closest("input, select, textarea, [contenteditable]")) return;
  const i = PAGES.indexOf(currentPage());
  const next = PAGES[i + (e.key === "ArrowRight" ? 1 : -1)];
  if (next && isUnlocked(next)) { e.preventDefault(); go(next.id); }
});

// ---------- theme ----------
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  const btn = $("#theme-toggle");
  btn.replaceChildren(icon(theme === "dark" ? "sun" : "moon"));
  btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
  btn.title = btn.getAttribute("aria-label");
  redrawCharts();
}
$("#theme-toggle").addEventListener("click", () =>
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

window.addEventListener("hashchange", () => renderPage());

// The skip link jumps to the page content without changing the address,
// because the address is what picks the step.
document.querySelector(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  $("#main").focus();
});

(async () => {
  setTheme(localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  try {
    await refreshStatus();
  } catch (err) {
    toast("Could not reach the server. Is it running?");
  }
  renderPage();
  pageReady = true;
})();
