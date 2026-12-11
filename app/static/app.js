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
  {
    id: "train", num: 5, title: "Train the models", sub: "Logistic Regression and Random Forest", needs: "clean",
    desc: "Step 5. Split the clean data 80/20, then train two models inside a pipeline that scales and encodes the data.",
    intro: { icon: "brain", heading: "What this step does", points: [
      "Keeps 20% of the people aside as a test set that no model sees until Step 6.",
      "Trains Logistic Regression, a simple and explainable baseline, and Random Forest, which can learn more complex patterns.",
      "Tries several settings for each model with 5-fold cross-validation and keeps the best one.",
      "Tuning takes a minute or two on the full data. Quick mode skips it."] },
    controls: trainControls,
    run: async () => {
      const result = await api("/api/train", { method: "POST", body: trainOptions() });
      predictState = { options: null, form: null, result: null, actual: null };  // new models
      return result;
    },
    render: renderTrain,
  },
  {
    id: "results", num: 6, title: "Evaluate the results", sub: "Scores, errors and discussion", needs: "train", doneKey: "evaluate",
    desc: "Step 6. Score both models on the test set, compare them with a simple baseline and discuss what the results mean.",
    intro: { icon: "target", heading: "What this step does", points: [
      "Scores each model on people it has never seen: accuracy, precision, recall, F1 and ROC-AUC.",
      "Compares them with a baseline that always guesses \"<=50K\".",
      "Shows where the models go wrong, what they learned and whether they work equally well for each group.",
      "Writes up a discussion of the results."] },
    run: () => api("/api/evaluate"),
    render: renderResults,
  },
  {
    id: "predict", num: 7, title: "Predict", sub: "Try the models on one person", needs: "train",
    desc: "Step 7. Describe a person and see what each trained model predicts, and why.",
    custom: renderPredict,
  },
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

// ---------- Step 5 ----------
const MODEL_INFO = {
  logreg: { name: "Logistic Regression", color: "#3E63DD" },
  rf: { name: "Random Forest", color: "#12A594" },
};
const trainChoice = { models: ["logreg", "rf"], tune: true };

function trainOptions() { return { models: [...trainChoice.models], tune: trainChoice.tune }; }

function trainControls() {
  const toggles = el("div", { class: "toggles", role: "group", "aria-label": "Models" });
  for (const [key, info] of Object.entries(MODEL_INFO)) {
    const box = el("input", { type: "checkbox", value: key });
    box.checked = trainChoice.models.includes(key);
    box.addEventListener("change", () => {
      trainChoice.models = Object.keys(MODEL_INFO).filter((k) =>
        toggles.querySelector(`input[value="${k}"]`).checked);
    });
    toggles.append(el("label", { class: "toggle" }, box, el("span", { class: "dot", style: `background:${info.color}` }), info.name));
  }
  const mode = el("div", { class: "segmented", role: "group", "aria-label": "Tuning" });
  const setMode = (tune) => {
    trainChoice.tune = tune;
    mode.querySelectorAll("button").forEach((b) => b.classList.toggle("on", (b.dataset.tune === "1") === tune));
  };
  mode.append(
    el("button", { type: "button", "data-tune": "1", onclick: () => setMode(true) }, "Tuned"),
    el("button", { type: "button", "data-tune": "0", onclick: () => setMode(false) }, "Quick"));
  setMode(trainChoice.tune);
  return el("div", { class: "controls" }, toggles, mode);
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
    el("div", { class: "stats fade-in" },
      stat("Training rows", fmt(s.train_rows), "80% of the clean data"),
      stat("Test rows", fmt(s.test_rows), "kept aside until Step 6"),
      stat("Earn more than $50K", pct(s.train_positive_share), "the same share in both parts"),
      stat("Models trained", r.summary.length, s.tuned ? chip("tuned", "good") : chip("quick mode", "info"))),
    section("Models trained", "Each model is saved with the cleaning settings, so it can predict on new people later.",
      el("div", { class: "model-grid" }, r.summary.map((m) =>
        el("div", { class: "card model-card" },
          el("div", { class: "model-head" },
            el("span", { class: "dot", style: `background:${MODEL_INFO[m.key].color}` }),
            el("h3", {}, m.name),
            chip(`${m.seconds}s`, "info")),
          el("p", { class: "card-sub" }, m.why),
          el("dl", { class: "kv" },
            el("dt", {}, "Settings kept"), el("dd", {}, m.settings),
            el("dt", {}, "Mean F1 in cross-validation"), el("dd", {}, m.cv_f1 === null ? "not tuned" : `${m.cv_f1.toFixed(3)} ± ${m.cv_f1_std.toFixed(3)}`),
            el("dt", {}, "Settings tried"), el("dd", {}, String(m.combinations)),
            el("dt", {}, "Saved to"), el("dd", {}, el("code", {}, `models/${m.key}.joblib`))))))),
    section("How the training works", "The same pipeline is used for both models. Every part of it is fitted on the training rows only.",
      el("div", { class: "card" }, el("ol", { class: "timeline" }, steps.map(([title, text], i) =>
        el("li", {}, el("span", { class: "t-num" }, i + 1), el("div", {}, el("h3", {}, title), el("p", {}, text))))))),
    r.figures.cv_results
      ? section("Tuning results", "The F1 score of every setting tried. The thin line on each bar shows how much it varied between the 5 parts.",
          chartCard(r.figures.cv_results),
          el("div", { class: "grid-2" }, chartCard(r.figures.overfit), el("div", { class: "card explain" },
            el("h3", { class: "card-title" }, "Reading this chart"),
            el("p", {}, "The light bar is the score on the data the model trained on, and the dark bar is the score on the part it did not see."),
            el("p", {}, "When the light bar is much higher, the model has memorised the training data instead of learning patterns that carry over to new people. This is called overfitting."))))
      : null);
}

// ---------- Step 6 ----------
const METRIC_LABELS = [["accuracy", "Accuracy"], ["precision", "Precision"], ["recall", "Recall"], ["f1", "F1"], ["roc_auc", "ROC-AUC"]];

function metricsTable(r) {
  const rows = [r.baseline, ...r.results];
  return el("div", { class: "table-wrap plain" }, el("table", {},
    el("thead", {}, el("tr", {}, el("th", {}, "Model"), METRIC_LABELS.map(([, l]) => el("th", {}, l)))),
    el("tbody", {}, rows.map((row) => el("tr", { class: row.key === r.best ? "best" : null },
      el("td", {}, row.key === "baseline" ? el("span", { class: "muted" }, row.name) : row.name, row.key === r.best ? chip("best", "good") : null),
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
    el("div", { class: "stats fade-in" },
      stat("Best model", best.name, chip(`F1 ${best.f1.toFixed(3)}`, "good")),
      stat("Accuracy", pct(best.accuracy), `the baseline gets ${pct(r.baseline.accuracy)}`),
      stat("Recall", pct(best.recall), "of the people earning >$50K are found"),
      stat("Precision", pct(best.precision), "of its >$50K predictions are right"),
      stat("ROC-AUC", best.roc_auc.toFixed(3), "0.5 is a coin flip, 1 is perfect")),
    section("Discussion", `What the results mean, worked out from the numbers on ${fmt(r.test_rows)} people the models never saw.`,
      el("div", { class: "card" }, el("ul", { class: "insights" },
        r.discussion.map((t) => el("li", {}, icon("sparkle"), el("span", {}, t)))))),
    section("Scores on the test set", "Accuracy alone is misleading here, because always guessing \"<=50K\" is right most of the time. F1 balances precision and recall.",
      el("div", { class: "card" }, metricsTable(r)),
      el("div", { class: "grid-2" }, chartCard(f.metrics), chartCard(f.roc))),
    section("Where the models go wrong", "Rows are the real answer and columns are the prediction. The top right box counts false alarms and the bottom left box counts the people the model missed.",
      el("div", { class: "grid-2" }, ...Object.keys(r.confusion).map((k) => chartCard(f[`cm_${k}`])))),
    section("Choosing the threshold", "The model gives a probability, and 0.5 turns it into a yes or no. A higher threshold means fewer false alarms but more people missed.",
      chartCard(f.threshold)),
    (f.importance || f.coefficients)
      ? section("What the models learned", "The features each model relies on most.",
          el("div", { class: "grid-2" }, f.importance ? chartCard(f.importance) : null, f.coefficients ? chartCard(f.coefficients) : null))
      : null,
    section("Does it work equally well for every group?", `How ${r.best_name} does for each sex and race group with at least 30 people in the test set.`,
      chartCard(f.groups),
      el("div", { class: "card" }, table(groupRows))));
}

// ---------- Step 7 ----------
let predictState = { options: null, form: null, result: null, actual: null };

async function renderPredict(out) {
  const actions = $("#header-actions");
  const exampleBtn = el("button", { class: "btn secondary", type: "button" }, icon("sparkle"), "Fill with a real person");
  actions.replaceChildren(exampleBtn);
  out.append(el("div", { class: "skeleton tall" }));
  try {
    if (!predictState.options) predictState.options = await api("/api/predict/options");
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
    let input;
    if (f.type === "select") {
      input = el("select", { id, name: f.name }, f.choices.map((c) => el("option", { value: c }, c)));
    } else {
      input = el("input", { id, name: f.name, type: "number", min: f.min, max: f.max, step: f.step, required: true });
    }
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
  const preparedBox = el("div");
  const predictBtn = el("button", { class: "btn", type: "submit" }, icon("play"), "Predict");
  const resetBtn = el("button", { class: "btn secondary", type: "button" }, icon("refresh"), "Reset");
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
        el("div", { class: "intro-art small" }, icon("target")),
        el("h3", {}, "No prediction yet"),
        el("p", {}, "Describe a person on the left and press Predict, or fill the form with a real person from the test set.")));
      preparedBox.replaceChildren();
      return;
    }
    const actual = predictState.actual;
    resultBox.replaceChildren(
      actual ? el("div", { class: "card actual" }, el("span", {}, "This is a real person from the test set. Their real income is"), chip(actual === ">50K" ? "more than $50K" : "$50K or less", "info")) : null,
      ...res.predictions.map((p) => {
        const high = p.label === ">50K";
        const right = actual ? p.label === actual : null;
        return el("div", { class: "card result-card fade-in" },
          el("div", { class: "model-head" },
            el("span", { class: "dot", style: `background:${MODEL_INFO[p.key].color}` }),
            el("h3", {}, p.name),
            right === null ? null : chip(right ? "correct" : "wrong", right ? "good" : "bad")),
          el("div", { class: "prob" }, pct(p.probability, 0)),
          el("div", { class: "prob-label" }, "chance of earning more than $50K"),
          el("div", { class: "meter", role: "img", "aria-label": `${pct(p.probability, 0)}` },
            el("div", { class: "meter-fill", style: `width:${(p.probability * 100).toFixed(1)}%;background:${MODEL_INFO[p.key].color}` }),
            el("div", { class: "meter-mark", title: "0.5 threshold" })),
          el("div", { class: "verdict" }, "Prediction: ", chip(high ? "more than $50K" : "$50K or less", high ? "good" : "info")),
          p.reasons && p.reasons.length
            ? el("div", { class: "reasons" },
                el("h4", {}, "What moved this prediction"),
                el("ul", {}, p.reasons.map((x) => el("li", {},
                  el("span", { class: `arrow ${x.direction}` }, x.direction === "up" ? "▲" : "▼"),
                  el("span", { class: "reason-text" }, x.feature),
                  el("span", { class: "reason-effect" }, `${x.effect > 0 ? "+" : "−"}${Math.abs(x.effect).toFixed(2)}`)))))
            : null);
      }));
    const prepared = res.prepared;
    preparedBox.replaceChildren(section("What the model receives",
      "The form values after the same cleaning as Step 3: education becomes a number, hours are capped, capital amounts go through log(1 + x) and rare countries become \"Other\".",
      el("div", { class: "card" }, table([prepared]))));
  };

  const doPredict = async () => {
    predictBtn.disabled = true;
    predictBtn.replaceChildren(el("span", { class: "spinner" }), "Predicting...");
    try {
      predictState.result = await api("/api/predict", { method: "POST", body: { record: { ...predictState.form } } });
      await refreshStatus();
      showResult();
    } catch (err) {
      toast(err.message);
    } finally {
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
    el("div", { class: "predict-layout fade-in" },
      el("div", { class: "card" },
        el("h2", { class: "card-title" }, "About the person"),
        el("p", { class: "card-sub" }, "Change any value, then press Predict. Every field starts at the most common value in the data."),
        form),
      resultBox),
    preparedBox);
}

// ---------- page shell ----------
function isBuilt(p) { return typeof p.run === "function" || typeof p.custom === "function"; }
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

  if (p.custom) {
    $("#header-actions").replaceChildren();
    page.append(out);
    p.custom(out);
    renderNav();
    window.scrollTo({ top: 0 });
    return;
  }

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
  if (!status.done.train) predictState = { options: null, form: null, result: null, actual: null };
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
