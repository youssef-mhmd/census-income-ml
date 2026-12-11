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
