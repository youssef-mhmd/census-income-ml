# Census Income ML

A machine learning course project: predict whether a person earns more than $50K a year from US census data. The project follows the 7 steps of the course workflow, and a web UI runs and shows each step.

- The plan: [PRD.md](PRD.md)
- How it was built, step by step: [docs/build-log.md](docs/build-log.md)
- The results and discussion: [docs/results.md](docs/results.md)

## Run it

You need [uv](https://docs.astral.sh/uv/) installed. Then, in a terminal:

```
git clone https://github.com/youssef-mhmd/census-income-ml
cd census-income-ml
uv sync
uv run python scripts/download_data.py
uv run uvicorn app.main:app
```

Open http://localhost:8000 in your browser and run the steps in order from the sidebar.

- `uv sync` installs Python packages into a local `.venv` folder.
- `scripts/download_data.py` downloads the raw dataset from UCI into `data/raw/` (only needed once).
- `uvicorn` starts the web app. Stop it with Ctrl+C.

If you already cloned it, run `git pull` and then `uv sync` to get the latest version.

## What to check in the web UI

1. **Load the raw data:** 48,842 rows from the two files. The table shows hidden spaces as orange dots and missing values as red `?`.
2. **Explore the raw data:** 11 problems found, each with a count, and 8 charts.
3. **Clean and preprocess:** 12 numbered cleaning actions, each with how many values it changed. Try both ways of handling missing values.
4. **Explore the clean data:** before and after numbers, 9 charts and written insights.
5. **Train the models:** pick the models and Tuned or Quick. Tuned tries several settings with 5-fold cross-validation and takes a minute or two; Quick takes a few seconds.
6. **Evaluate the results:** test-set scores against a baseline, confusion matrices, ROC and threshold charts, what each model learned, results by group, and a written discussion.
7. **Predict:** describe a person and see each model's probability, and what moved the prediction. "Fill with a real person" picks someone from the test set, so you can see if the models get them right.

The light/dark switch is at the bottom of the sidebar.

## Results without the UI

```
uv run python scripts/run_all.py
```

Runs Steps 1 to 6 with the same settings as the app, prints the scores and rewrites `docs/results.md` with the real numbers. Add `--quick` to skip tuning.

## Run the tests

```
uv run pytest
```

The tests use a small set of made-up rows in the same format as the real files, so they run without internet.

## The 7 steps

| Step | Code | API route |
|---|---|---|
| 1. Load the raw data | `src/step1_load.py` | `POST /api/load` |
| 2. Explore the raw data | `src/step2_explore_raw.py` | `GET /api/explore/raw` |
| 3. Clean and preprocess | `src/step3_clean.py` | `POST /api/clean` |
| 4. Explore the clean data | `src/step4_explore_clean.py` | `GET /api/explore/clean` |
| 5. Train the models | `src/step5_train.py` | `POST /api/train` |
| 6. Evaluate the results | `src/step6_evaluate.py` | `GET /api/evaluate` |
| 7. Web UI and Predict | `app/`, `src/step7_predict.py` | `POST /api/predict` |

The web UI is plain HTML, CSS and JavaScript in `app/static/`, served by the FastAPI app in `app/main.py`. Each button calls one API route, and each route runs one step module.

## Dataset

Adult (Census Income), UCI Machine Learning Repository, https://archive.ics.uci.edu/dataset/2/adult. Licensed CC BY 4.0. Citation: Becker, B. & Kohavi, R. (1996). Adult. UCI Machine Learning Repository.
