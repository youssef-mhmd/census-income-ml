# Build log

A record of how the project was built, step by step: what was done, how and why. One entry per step.

## Entry 1: Choosing the dataset and the task

What the course requires: an uncleaned dataset with real data quality problems (missing values, duplicates, inconsistent values).

Options considered:

- Titanic: very well known, but small and already cleaned in most copies. Too easy to question.
- Kaggle datasets: many are messy, but downloading needs a Kaggle account.
- UCI Adult (Census Income): real census data with every kind of problem the course asks for, free to download without an account, and licensed CC BY 4.0.

Decision: UCI Adult. It has missing values written as `?`, extra spaces in every text value, inconsistent target labels between its two files, duplicate rows, outliers and class imbalance.

Task type: binary classification (does the person earn more than $50K), because the target column has two classes.

Note: the known problems listed in the PRD come from the dataset's documentation and its reputation. Step 2 must confirm each one with real counts.

## Entry 2: Choosing the web UI stack

Options considered:

- Tkinter or PyQt: desktop apps, but limited control over the look.
- Streamlit: quick, but every Streamlit app looks much the same.
- FastAPI with a hand-written HTML, CSS and JavaScript page: full control over the design, and all ML code stays in Python.

Decision: FastAPI plus a plain web page, with Plotly for interactive charts. No build tools, no Node.js, no database, so it runs with one command.

## Entry 3: Planning

Wrote `PRD.md`: the dataset and its problems, the 7 steps in order, the models and metrics, the UI pages, the tech stack, the repo layout and a work split for 3 teammates.

Code is written one step at a time after this, so each step can be reviewed and understood before the next.

## Milestone 1: Project setup

What was added:

- The folder layout from the PRD: `data/raw`, `data/processed`, `src`, `app/static`, `models`, `docs`, `tests`, `scripts`.
- `requirements.txt` with the libraries and the oldest versions known to work.
- `.gitignore`, so files the app rebuilds on every run (the cleaned CSV and the trained models) are not committed.
- `src/config.py`: file paths and column names in one place, so every step uses the same names.
- `scripts/download_data.py`: downloads the 3 raw files from UCI into `data/raw/`, unchanged.
- `tests/make_sample_data.py`: makes a small set of random, made-up rows in the exact format of the real files, with the same problems. It is used only by the tests, so they can run without internet. It is never used as the project's data.
- `app/static/plotly.min.js`: the chart library for the browser, copied from the Plotly Python package so the demo works without internet.

Choices:

- Column names use underscores (`education_num`) instead of UCI's hyphens (`education-num`), so they work as Python names.
- The raw data is downloaded by a script instead of by hand, so anyone on the team gets exactly the same files.

## Milestone 2: Step 1, load the raw data

Code: `src/step1_load.py`, tests in `tests/test_step1_load.py`.

How it works:

1. `pd.read_csv(..., header=None, names=COLUMNS)` reads each file. The files have no header row, so we give the column names ourselves.
2. `skiprows=1` on `adult.test` skips its first line, which is not data ("|1x3 Cross validator").
3. A `source` column records which file each row came from. This matters because the two files write the target labels differently (`>50K` vs `>50K.`).
4. `pd.concat` stacks the two files into one table of raw rows.

What we deliberately do not do here: strip spaces, convert `?` to missing, or fix labels. Step 2 has to see the data with all its problems, so cleaning waits for Step 3.

Why combine the two files: UCI split them for its own benchmark. We want to study and clean all the data together, then make our own stratified train/test split in Step 3.

Tests check that both files are combined, the junk line is skipped, the problems are still there, and a missing file gives a clear error message telling you to run the download script.

## Change: uv instead of pip

Requested by the team: the project now uses uv to manage Python packages instead of pip.

- `requirements.txt` was replaced by `pyproject.toml` (the list of libraries) and `uv.lock` (the exact version of every library and sub-library).
- `uv sync` creates a `.venv` folder and installs everything from `uv.lock`, so all 3 teammates get identical versions.
- `uv run <command>` runs a command inside that environment, so nobody has to activate a virtual environment by hand.
- pytest and httpx are in a `dev` group, because only the tests need them.
- `package = false` tells uv this is an app, not a library to publish.

Why uv: it is much faster than pip, and the lock file makes the setup reproducible on Windows, macOS and Linux.

## Milestone 3: Step 2, visualize the raw data

Code: `src/step2_explore_raw.py` and `src/charts.py`, tests in `tests/test_step2_explore_raw.py`.

How it works:

- `find_problems()` measures each known problem and returns a list with a count and a sentence for each one. It looks at stripped copies of values only for counting; the table itself is never changed (a test checks this).
  - Missing values: counts `"?"` per column, because pandas does not treat `"?"` as missing.
  - Extra spaces: counts text values that start with a space.
  - Target labels: counts how many spellings the target has (4 instead of 2).
  - Duplicates: `df.duplicated()` over all data columns.
  - Capped values: rows where `capital_gain == 99999`.
  - Outliers in `hours_per_week`: the 1.5 x IQR rule (below Q1 - 1.5 IQR or above Q3 + 1.5 IQR).
  - Skew: share of zeros and the skewness of `capital_gain` and `capital_loss`.
  - Redundant columns: checks that `education` and `education_num` match one to one.
  - Class imbalance and rare countries (fewer than 50 rows).
- Charts, all made with Plotly so they are interactive in the browser:
  - Missing values per column (problem columns in red)
  - Target labels as written in the files, in quotes so the hidden spaces and dots show
  - Histograms of the 6 numeric columns
  - Box plots of `capital_gain` and `hours_per_week` (outliers)
  - Top 10 values of `workclass`, `occupation` and `native_country`, with `"?"` in red
  - Correlation heatmap of the numeric columns
- `src/charts.py` gives every chart the same style. Backgrounds are transparent so the charts work in light and dark mode.

## Change: every milestone is a working prototype

Requested by the team: each milestone should be something you can open and test. So the web UI was started now, instead of at the end, and each new step adds its page to it.

## Milestone 4: Step 3 (clean and preprocess) and the first version of the web UI

### Step 3 code

Code: `src/step3_clean.py`, tests in `tests/test_step3_clean.py`.

`clean()` runs 12 actions in this order and logs how many values or rows each one changed:

1. Strip extra spaces from text values. Without this, `" Private"` and `"Private"` would be different categories.
2. Convert `"?"` to NaN, the value pandas and scikit-learn recognise as missing.
3. Fix the target labels: remove the trailing full stop, then map `<=50K` to 0 and `>50K` to 1.
4. Drop the `source` column from Step 1.
5. Remove exact duplicate rows. This happens after steps 1 to 3, so rows that only differed by a space or a full stop are caught too.
6. Fill missing values with the most frequent value (mode) of each column. The UI can switch to dropping those rows instead, for comparison.
7. Drop `education`, because `education_num` holds the same information. The name for each number is kept for the charts.
8. Drop `fnlwgt`, the census sampling weight.
9. Cap `hours_per_week` at its 1st and 99th percentiles.
10. Add a `capital_gain_capped` flag for rows with `capital_gain = 99999`.
11. Apply log(1 + x) to `capital_gain` and `capital_loss` to reduce skew. log(1 + 0) = 0, so zeros stay zeros.
12. Group countries with fewer than 50 rows into `"Other"`.

Part B, preprocessing for the model:

- `split_data()`: 80% train, 20% test, stratified on the target so both parts keep the same share of `>50K`. `random_state=42` makes the split the same every run.
- `build_preprocessor()`: a `ColumnTransformer` that scales numeric columns (`StandardScaler`) and one-hot encodes text columns (`OneHotEncoder`). It goes inside the model pipeline in Step 5, so it is fitted on the training data only.
- `prepare_input()`: applies the same cleaning to one new person, for the Predict page later.

A question you may get, data leakage: scaling and encoding are fitted on the training set only. The mode fill and the hours caps are computed on the whole dataset before the split, which leaks a tiny amount of information about the test rows. We accepted this so Step 4 can show one fully clean dataset. The target is never used by any cleaning action.

### The web UI (first version)

- `app/main.py`: a FastAPI server. Each button in the UI calls one route, and each route runs one step module:
  - `POST /api/load` runs Step 1
  - `GET /api/explore/raw` runs Step 2
  - `POST /api/clean` runs Step 3
  - `GET /api/status` tells the page which steps are done
  Results are kept in memory while the server runs. Re-running a step clears the results of later steps, and a step that needs an earlier one returns a clear message instead of crashing.
- `app/static/index.html`, `styles.css`, `app.js`: the page. Plain HTML, CSS and JavaScript, no build tools. A sidebar lists the 7 steps; a step unlocks once the step it needs has run, and gets a tick when done. Steps not built yet stay greyed out. Light and dark mode.
- `tests/test_app.py` runs Steps 1 to 3 through the API.

### How to test this milestone

```
uv sync
uv run python scripts/download_data.py
uv run uvicorn app.main:app
```

Open http://localhost:8000, then click through Load data, Raw data and Clean, pressing the Run button on each page.

## Milestone 5: Step 4 (explore the clean data) and a UI redesign

### Step 4 code

Code: `src/step4_explore_clean.py`, tests in `tests/test_step4_explore_clean.py`, route `GET /api/explore/clean`.

- `compare()` puts the before and after numbers side by side: rows, missing values, duplicates, target labels and columns. Duplicates are compared on full records: once `fnlwgt` and `education` are dropped, two different people can share the same answers, and that is not a duplicate. So Step 3 records how many exact duplicates were left right after removing them (always 0).
- Charts:
  - Missing values and duplicates, before (red) and after (green)
  - The target after cleaning: 2 classes, as a donut chart
  - `capital_gain` before and after the log transform
  - `hours_per_week` before and after capping, as box plots
  - The share of people earning more than $50K by education (in education order), age group, occupation and sex
  - A correlation heatmap that now includes the target, plus `sex_male` and `married` as 0/1 columns
- `insights()` writes short sentences from the numbers, for example which occupation has the highest share of people earning more than $50K. They are computed, not typed in, so they always match the data.

### UI redesign

Requested by the team: a better looking UI from here on.

- Sidebar: the 7 steps, each with a one-line description, a number that turns into a green tick when done, a progress bar, and a light/dark switch.
- Each page: a large title and description, with the Run button at the top right. Before a step runs, a card explains what it will do. While it runs, grey placeholder blocks show. After it runs, the button changes to "Run again".
- Raw rows show hidden spaces as orange dots and `"?"` as red markers, so the problems are visible in the tables.
- Step 2 shows each problem as a card with its count. Step 3 shows the cleaning report as a numbered timeline, with Before/After tabs for the rows.
- Charts redraw with the right colors when you switch between light and dark mode.
- No small label text above headings, as the team prefers.

### How to test this milestone

```
uv sync
uv run uvicorn app.main:app
```

Open http://localhost:8000 and run Steps 1 to 4 in order. Try the light/dark switch at the bottom of the sidebar.

## Change: build the rest in one go

Requested by the team: skip the in-between checkpoints and show the finished product. Steps 5, 6 and 7 were built together, at the same design standard as the redesign.

## Milestone 6: Step 5 (train the models)

Code: `src/step5_train.py`, tests in `tests/test_step5_train.py`, route `POST /api/train`.

- `train_models()` splits the clean data 80/20 with `split_data()` from Step 3. The split is stratified, so both parts keep the same share of people earning more than $50K. The test part is not touched again until Step 6.
- Each model is a scikit-learn `Pipeline`: `build_preprocessor()` from Step 3 (StandardScaler for numbers, OneHotEncoder for text) followed by the model. Fitting the pipeline fits the scaler and encoder on the training rows only, so nothing about the test rows leaks in.
- Two models:
  - Logistic Regression: a simple, fast baseline with one weight per feature, so we can explain each prediction.
  - Random Forest: 100 decision trees that vote. It can learn non-linear patterns and interactions.
- Both use `class_weight="balanced"`. Only about 1 in 4 people earn more than $50K, and without it the models lean towards always predicting "<=50K".
- Tuning: `GridSearchCV` with 5-fold cross-validation, scored by F1. The training rows are split into 5 parts; for every setting, the model trains on 4 parts and is scored on the fifth, 5 times, and the setting with the best average F1 is refitted on all training rows.
  - Logistic Regression: its regularisation strength (how much the weights are held back). scikit-learn 1.10 renamed `C` to `alpha = 1/C`; the code uses whichever the installed version has.
  - Random Forest: `max_depth` (10, 16 or 24) and `min_samples_leaf` (2 or 5). Smaller trees train faster and overfit less.
- Quick mode skips the grid search and fits each model once with default settings.
- `save_models()` writes `models/logreg.joblib` and `models/rf.joblib`. Each file holds the pipeline and the cleaning settings from Step 3, so a prediction can be made later without re-running the steps.
- Charts: the cross-validation F1 of every setting tried, and train F1 vs cross-validation F1 for the kept setting (a big gap means overfitting).

A change made while testing: the first grid used 200 trees and allowed unlimited depth. On a made-up dataset as large as the real one it took about 6 minutes on a 4-core machine. With 100 trees and limited depth it took about 2 minutes, and Quick mode a few seconds.

## Milestone 7: Step 6 (evaluate and discuss)

Code: `src/step6_evaluate.py`, tests in `tests/test_step6_evaluate.py`, route `GET /api/evaluate`.

- Every number comes from the test rows, which no model saw while training or tuning.
- A baseline that always predicts the most common class ("<=50K"). It gets high accuracy but finds no one who earns more, which is why accuracy alone is misleading here.
- Metrics: accuracy, precision, recall, F1 and ROC-AUC, with a 0.5 threshold on the predicted probability.
- Charts: the scores of both models and the baseline, the ROC curves, a confusion matrix for each model, precision and recall at every threshold, Random Forest feature importance, Logistic Regression's strongest weights each way, and results by sex and race.
- Results by group: for each sex and race group with at least 30 people in the test set, the real and predicted share of people earning more than $50K, and the recall. This is a fairness check.
- `discuss()` writes the discussion from the numbers: the best model and why, the comparison with the baseline and between the models, the kinds of mistakes, overfitting (train F1 vs test F1), the most important features, the results by group, and the limitations.
- `write_results_md()` writes the same results to `docs/results.md`. `scripts/run_all.py` runs Steps 1 to 6 without the UI and calls it.

## Milestone 8: Step 7 (the full web UI and the Predict page)

Code: `src/step7_predict.py`, tests in `tests/test_step7_predict.py`, routes `GET /api/predict/options`, `GET /api/predict/example` and `POST /api/predict`.

- The UI now has all 7 pages, and the sidebar progress counts 7 of 7 once each has run.
- Train page: choose the models and Tuned or Quick at the top right. It shows the split, a card per model (settings kept, cross-validation F1, time, saved file), the training pipeline as a numbered list, and the tuning charts.
- Results page: the best model's scores at the top, the discussion, a scores table with the best model highlighted, and the charts from Step 6.
- Predict page:
  - A form with one field per feature, in everyday units (dollars, hours, the education name). Every field starts at the most common value. Numbers are checked against their allowed range.
  - `to_model_record()` turns the education name into `education_num`, then `prepare_input()` from Step 3 applies exactly the same cleaning the training data got: hours capped, log(1 + x) on capital amounts, rare countries to "Other". The page shows the cleaned row the model receives.
  - Each model gives a probability of earning more than $50K, shown as a percentage and a bar with the 0.5 threshold marked.
  - For Logistic Regression, the reasons: each feature's contribution is its weight times its scaled value, and the largest ones each way are listed.
  - "Fill with a real person" picks someone from the test set, fills the form and shows whether each model got their real income right.
- Re-running an earlier step clears everything after it, including the trained models, so the pages never show stale results.
- Checked in a test browser: all 7 pages run, 27 charts draw, the Predict form, the real-person button and the age check work, and re-running Step 1 locks the later pages again. No errors.

### Questions you may get

- Why two models? One simple and explainable, one more flexible. Comparing them shows whether the extra complexity pays off.
- Why F1 and not accuracy? The classes are imbalanced, so a model that always says "<=50K" is about 76% accurate and useless.
- What is cross-validation for? To pick settings without touching the test set. Scoring each setting on 5 different held-out parts gives a more reliable average than one split.
- What does `class_weight="balanced"` do? It makes mistakes on the smaller ">50K" group cost more, so the model does not ignore it. The price is more false alarms (lower precision).
- How is a new person prepared? With the same cleaning settings learned in Step 3, then the same fitted scaler and encoder inside the pipeline.

### How to test this milestone

```
git pull
uv sync
uv run uvicorn app.main:app
```

Open http://localhost:8000 and run all 7 steps in order. On the Train page, Quick mode is fastest for a first try; Tuned takes a minute or two. To fill in `docs/results.md` with the real numbers, run `uv run python scripts/run_all.py`.
