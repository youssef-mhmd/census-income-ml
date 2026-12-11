# PRD: Census Income ML Project

## 1. Overview

A machine learning course project for a team of 3 students. It takes a messy, real-world dataset through the seven mandatory steps of the course workflow, and presents every step in a web UI that the team can demo live.

The goal of the model is to predict whether a person earns more than $50K a year from census information such as age, education, occupation and hours worked.

Every step is built separately and in order, so each team member can explain what was done and why.

## 2. Dataset

- Name: Adult (also called Census Income)
- Source: UCI Machine Learning Repository, https://archive.ics.uci.edu/dataset/2/adult
- License: CC BY 4.0, so it can be stored and shared in a public repo with credit to UCI
- Size: 48,842 rows in total (32,561 in `adult.data` and 16,281 in `adult.test`), 14 features and 1 target
- Download: free, no account or sign-in needed
- Target: `income`, with two values, `<=50K` and `>50K`

Why this dataset:

- It is real census data, not a cleaned teaching copy, so the problems are genuine.
- It has every kind of problem the course asks for: missing values, duplicates and inconsistent values, plus outliers and imbalance.
- It mixes numeric and categorical columns, so both kinds of cleaning get covered.
- The prediction is easy to explain to an examiner, and easy to try out in the UI with a form.

### Columns

| Column | Type | Notes |
|---|---|---|
| age | numeric | |
| workclass | categorical | has missing values |
| fnlwgt | numeric | census sampling weight, not a personal trait |
| education | categorical | same information as education-num |
| education-num | numeric | education level as a number |
| marital-status | categorical | |
| occupation | categorical | has missing values |
| relationship | categorical | |
| race | categorical | |
| sex | categorical | |
| capital-gain | numeric | mostly 0, a few very large values |
| capital-loss | numeric | mostly 0 |
| hours-per-week | numeric | |
| native-country | categorical | has missing values, 40+ countries |
| income | target | `<=50K` or `>50K` |

### Known data problems

These are the problems the dataset is known to have. Step 2 must confirm each one with a chart or a count before Step 3 fixes it.

1. Missing values written as `?` instead of being empty, in `workclass`, `occupation` and `native-country`. Pandas will not see them as missing until they are converted.
2. Extra spaces at the start of every text value (for example `" Private"` instead of `"Private"`).
3. Inconsistent target labels: the test file writes `>50K.` and `<=50K.` with a full stop, the train file writes `>50K` and `<=50K`. Combined, the target looks like it has 4 classes instead of 2.
4. A junk first line in `adult.test` that is not a data row.
5. Duplicate rows.
6. No header row in the files, so column names must be added on load.
7. Outliers and caps: `capital-gain` has a cap value of 99999, and `hours-per-week` reaches 99.
8. Strong skew in `capital-gain` and `capital-loss` (most values are 0).
9. Redundant columns: `education` and `education-num` carry the same information.
10. Class imbalance: roughly 3 in 4 people are in `<=50K`.
11. Rare categories: many countries in `native-country` have only a handful of rows.

## 3. Task type

Binary classification: predict `income` (`>50K` = 1, `<=50K` = 0).

## 4. Workflow (the 7 mandatory steps, in order)

Each step is its own Python module in `src/`, so it can be run, tested and explained on its own. The web UI calls these modules; it never repeats their logic.

### Step 1. Load the uncleaned dataset

- Read `adult.data` and `adult.test` from `data/raw/` exactly as downloaded.
- Add the column names, skip the junk first line of the test file, and combine both files into one raw table.
- Change nothing else. The raw table must keep all its problems for Step 2.
- Output: the raw DataFrame, plus a summary (row count, column count, data types, first rows).

Be able to explain: why the two files are combined, and why nothing is cleaned at this point.

### Step 2. Initial data visualization (raw data)

Charts to make on the raw data:

- Missing values per column, counting `?` as missing (bar chart)
- Target label counts, which shows the 4 inconsistent labels (bar chart)
- Duplicate row count (number card)
- Distributions of the numeric columns (histograms)
- Box plots of `capital-gain` and `hours-per-week`, which show the outliers and the 99999 cap
- Top categories of `workclass`, `occupation` and `native-country` (bar charts)
- Correlation heatmap of the numeric columns

Output: the charts, plus a short written list of the problems found.

Be able to explain: what each chart shows, and which problem it revealed.

### Step 3. Data preprocessing and cleaning

Each action is logged with the number of rows or values it changed, so the UI can show a cleaning report.

Cleaning:

1. Strip extra spaces from all text values.
2. Replace `?` with a real missing value (NaN).
3. Fix the target labels: remove the trailing full stop, then map to 0 and 1.
4. Remove duplicate rows.
5. Fill missing values in `workclass`, `occupation` and `native-country` with the most frequent value of each column (the mode). An option to drop those rows instead is kept, and the page shows both choices side by side (rows kept, rows lost, share earning more than $50K).
6. Drop `education`, because `education-num` holds the same information.
7. Drop `fnlwgt`, because it is a sampling weight and not something about the person.
8. Handle outliers: cap `hours-per-week` at the 1st and 99th percentiles, and add a flag column for the 99999 value in `capital-gain`.
9. Apply a log transform, log(1 + x), to `capital-gain` and `capital-loss` to reduce skew.
10. Group rare categories: countries with fewer than 50 rows become `Other`.

Preprocessing for the model (done inside a scikit-learn Pipeline, fitted on training data only, so no information leaks from the test set):

- One-hot encode the categorical columns.
- Scale the numeric columns with StandardScaler.
- Split the data 80/20 into train and test, stratified on the target so both parts keep the same class balance.

Output: the clean DataFrame (saved to `data/processed/` and downloadable from the page as a CSV), and the cleaning report.

Be able to explain: why each action was chosen, why scaling is fitted on the training set only, and why the split is stratified.

### Step 4. Visualization after preprocessing

Charts to make on the clean data:

- Before and after comparison: missing values, row count and duplicates (side by side)
- Target balance with the 2 correct classes
- Distributions of `capital-gain` and `hours-per-week` after the log transform and capping
- Income rate by education level, by occupation, by sex and by age group (bar charts)
- Correlation heatmap after encoding

Output: the charts, plus a short written list of insights.

Be able to explain: what changed between Step 2 and Step 4, and what the data says about who earns more than $50K.

### Step 5. Apply machine learning models

Two models, trained on the same split:

- Logistic Regression: the simple baseline, easy to explain, and its coefficients show which features push the prediction up or down.
- Random Forest: the main model, which handles non-linear patterns and mixed features well.

Both use `class_weight="balanced"` to deal with the class imbalance. Each model gets a small grid search with 5-fold cross validation, scored by F1: Logistic Regression over its regularisation strength, Random Forest (100 trees) over `max_depth` and `min_samples_leaf`. A Quick mode skips the search and uses default settings.

The trained models are saved to `models/` together with the cleaning settings, so a prediction can be made without retraining.

Be able to explain: why two models, what class_weight does, and what cross validation is for.

### Step 6. Evaluate and discuss the results

Metrics, on the test set:

- Accuracy
- Precision, recall and F1-score for the `>50K` class
- ROC-AUC
- Confusion matrix
- ROC curve for both models on one chart
- Feature importance (Random Forest) and coefficients (Logistic Regression)
- A threshold slider that shows the confusion matrix, precision, recall, F1 and accuracy at any cut-off from 0.05 to 0.95

Comparison points:

- A majority-class baseline that always guesses `<=50K` scores about 76% accuracy. Both models must beat it, and accuracy alone is not enough because of the imbalance, which is why F1 and ROC-AUC are reported.
- Compare the two models on every metric, and say which one is better and why.
- Discuss the errors: which kind of mistake (false positive or false negative) the model makes more, and what that means.
- Note fairness limits: the data includes `sex` and `race`, so the discussion should say where the model's results differ between groups.

Output: a metrics table, the charts, and a short written discussion, computed from the numbers. `scripts/run_all.py` runs Steps 1 to 6 without the UI and writes the same results to `docs/results.md`.

### Step 7. Web UI that integrates and presents all steps

See section 5.

## 5. Web UI design

A single page web app that walks through the 7 steps in order. The data is already loaded when the page opens: on first start the app downloads the raw files, then runs Step 1.

Layout:

- An Overview page first: "where the records go" (rows loaded, after cleaning, used to train, kept to test, predicted correctly), the best model's scores, a table of the 7 steps with each one's result, and a Run all steps button.
- A step track across the top, one stage per step, grouped as data (1 to 4), model (5, 6) and use (7). Each stage shows its key figure in monospace (for example `48,842 rows`, `11 problems`, `F1 0.684`), or which earlier step it needs. Steps unlock in order, so the flow matches the course workflow.
- The arrow keys and Previous and Next links at the bottom move between pages.
- Each step page: a plain heading and description, a short list of what the step does, the Run button and options on the right, then the results. Steps that only look at the data (1, 2, 4, 6) run by themselves when opened.

Pages:

1. Load: Run button, row and column counts, data types table, first 10 rows of the raw data.
2. Raw data: the Step 2 charts in a grid, plus the list of problems found.
3. Clean: the cleaning report as a list of actions, each with what it changed (for example "Removed N duplicate rows", with the real count), and a before and after preview of a few rows.
4. Clean data: the Step 4 charts, with before and after charts side by side.
5. Train: choose Logistic Regression, Random Forest or both, and Tuned or Quick, then Train. Shows the split, each model's chosen settings and cross-validation score, and the tuning charts.
6. Results: metric cards for each model, the confusion matrices, the ROC curve and feature importance, plus the discussion text.
7. Predict: a form with one field per feature (dropdowns for categories, number inputs for numbers). Submitting shows each model's predicted class and probability, and the features that moved the Logistic Regression prediction most. A button fills the form with a real person from the test set, to check the prediction against their real income.

Style:

- Follows the unslop design guide (Damir Sokolovsky, CC BY 4.0): a quiet graphite palette, one ink-teal accent used only for what matters, one icon set at 16px, a 4px spacing grid, weights 400 to 600, one animation curve and one entrance animation.
- IBM Plex Sans for text and IBM Plex Mono for figures, served locally. Light and dark mode.
- Charts: one teal series for the thing that matters and grey for the rest, red only for problems.
- No small label text above headings. Each page has a plain heading and a one-line description.
- Interactive charts (hover to see values, zoom).

Why this approach instead of Streamlit or a desktop GUI:

- The team wants a web UI with more creative control than Python GUI libraries give.
- A custom HTML, CSS and JavaScript front end can look exactly as designed, and FastAPI keeps all the ML code in Python.
- It still works out of the box: there is no build step, no Node.js and no database. One command starts it, and it opens in any browser.
- The split between back end (Python) and front end (web page) is easy to explain in a presentation.

## 6. Tech stack

- Python 3.11 or newer
- uv: installs Python packages and runs the project (instead of pip)
- pandas and numpy: loading and cleaning
- scikit-learn: preprocessing pipeline, models, metrics
- Plotly (Python): builds every chart; the figure is sent to the browser as JSON
- FastAPI and Uvicorn: the web server and the API the UI calls
- joblib: saving and loading the trained model
- Front end: plain HTML, CSS and JavaScript, with Plotly.js stored in the repo (not loaded from the internet), so the demo works offline
- pytest: small tests for the cleaning and pipeline steps

## 7. Repo structure

```
census-income-ml/
  README.md
  PRD.md
  pyproject.toml    dependencies, managed with uv
  uv.lock           exact versions, so everyone installs the same ones
  data/
    raw/            adult.data, adult.test, adult.names (as downloaded)
    processed/      clean dataset written by Step 3
  src/
    step1_load.py
    step2_explore_raw.py
    step3_clean.py
    step4_explore_clean.py
    step5_train.py
    step6_evaluate.py
    step7_predict.py
  scripts/
    download_data.py
    run_all.py      Steps 1 to 6 without the UI, writes docs/results.md
  app/
    main.py         FastAPI app and API routes
    static/
      index.html
      styles.css
      app.js
      plotly.min.js
  models/           saved trained models
  docs/
    results.md      Step 6 discussion
  tests/
```

API routes (one per step, so each UI button calls exactly one step):

- `POST /api/load`
- `GET /api/explore/raw`
- `POST /api/clean`
- `GET /api/explore/clean`
- `POST /api/train`
- `GET /api/evaluate`
- `GET /api/predict/options`, `GET /api/predict/example`, `POST /api/predict`
- `GET /api/status`

## 8. How to run (target)

```
uv sync
uv run uvicorn app.main:app --port 8003
```

Then open http://localhost:8003 in a browser. The first start downloads the raw data; `uv run python scripts/download_data.py` does the same without starting the app.

## 9. Work split for 3 teammates

Each member owns two steps end to end (the Python module and its page in the UI), so each can explain their part in depth. Everyone should still read and understand all steps before the presentation.

- Member 1: Step 1 (load) and Step 2 (raw visualization), plus the app shell: overview page, step track, page layout and styles.
- Member 2: Step 3 (cleaning and preprocessing) and Step 4 (visualization after cleaning), plus the cleaning report page.
- Member 3: Step 5 (models) and Step 6 (evaluation and discussion), plus the Train, Results and Predict pages.

Shared: the FastAPI routes in `app/main.py`, the README, and rehearsing the demo together.

## 10. Build order

The project is built one step at a time, and each step is reviewed and understood before the next one starts:

1. Repo setup: folders, dependencies (uv), raw data download script, README.
2. Step 1 module.
3. Step 2 module.
4. Step 3 module, with tests.
5. Step 4 module.
6. Step 5 module.
7. Step 6 module and `docs/results.md`.
8. FastAPI back end.
9. Web front end.
10. Full run-through and demo rehearsal.

## 11. Out of scope

- Hosting the app online
- User accounts or a database
- Deep learning models
