# Census Income ML

A machine learning course project: predict whether a person earns more than $50K a year from US census data. The project follows the 7 steps of the course workflow, and a web UI runs and shows each step.

- The plan: [PRD.md](PRD.md)
- How it was built, step by step: [docs/build-log.md](docs/build-log.md)
- The results and discussion: [docs/results.md](docs/results.md)
- How to present it, with practice questions: [docs/presentation-guide.md](docs/presentation-guide.md)

## Run it

You need [uv](https://docs.astral.sh/uv/) installed. Then, in a terminal:

```
git clone https://github.com/youssef-mhmd/census-income-ml
cd census-income-ml
uv sync
uv run uvicorn app.main:app --port 8003
```

Open http://localhost:8003 in your browser.

- `uv sync` installs Python packages into a local `.venv` folder.
- `uvicorn` starts the web app. Stop it with Ctrl+C.
- `--port 8003` gives this app its own address, so it can run next to other web apps. If port 8003 is already in use, uvicorn stops with an "address already in use" error.
- Every step is ready when the page opens. The first time the app starts, it downloads the two raw files from UCI into `data/raw/` (about 6 MB). On every start it loads the data (Step 1), then runs Steps 2 to 7 in the background with Quick training and one sample prediction, which takes a few seconds. The step track shows which step it is on, and the terminal shows `[data]` lines. For the tuned models, press Run step 5 with Tuned, or Run all steps.
- No internet on the first start? Run `uv run python scripts/download_data.py` later, or copy `adult.data` and `adult.test` into `data/raw/` yourself, then restart the app.

If you already cloned it, run `git pull` and then `uv sync` to get the latest version.

## Moving around the app

- **Overview** is the first page. It shows where the records go (loaded, cleaned, trained on, tested, predicted correctly), the best model's scores and a table of the 7 steps. **Run all steps** runs Steps 2 to 7 in order, with Tuned or Quick training, and ends with a prediction for one real person.
- **The step track** across the top has one stage per step, grouped as data (1 to 4), model (5 and 6) and use (7). Each stage shows its key figure, such as `48,842 rows` or `F1 0.684`, so you can see how far the project has got at a glance. A stage that needs an earlier step says which one.
- **The arrow keys** ← and → move to the previous or next step, and so do the links at the bottom of each page.
- Steps 3 and 5 have options. They run once on start with the defaults (missing values filled, Quick training); change the options and press Run to try others.
- Results stay after a page refresh. Running a step again clears the steps after it.
- The button at the top right switches between light and dark.
- Keyboard: Tab moves through every control with a visible focus ring, and the first Tab offers "Skip to the page".

## What to check in the web UI

1. **Load the raw data:** 48,842 rows from the two files, and what each of the 15 columns means. The table shows hidden spaces as orange dots and missing values as red `?`.
2. **Explore the raw data:** 11 problems found, each with a count, and 8 charts.
3. **Clean and preprocess:** 12 numbered cleaning actions, each with how many values it changed. A table compares filling and dropping missing values side by side, and **Download the clean data** saves the cleaned table as a CSV.
4. **Explore the clean data:** before and after numbers, 9 charts and written insights.
5. **Train the models:** pick the models and Tuned or Quick. Tuned tries several settings with 5-fold cross-validation and takes a minute or two; Quick takes a few seconds.
6. **Evaluate the results:** test-set scores against a baseline, confusion matrices, ROC and threshold charts, what each model learned, results by group, and a written discussion. The threshold slider shows how the confusion matrix and scores change when you move the cut-off from 0.5.
7. **Predict:** describe a person and see each model's probability, and what moved the prediction. "Fill with a real person" picks someone from the test set, so you can see if the models get them right.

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
| 1. Load the raw data | `src/step1_load.py`, `src/download.py` | `POST /api/load` (runs at start) |
| 2. Explore the raw data | `src/step2_explore_raw.py` | `GET /api/explore/raw` |
| 3. Clean and preprocess | `src/step3_clean.py` | `POST /api/clean`, `GET /api/clean/download` (CSV) |
| 4. Explore the clean data | `src/step4_explore_clean.py` | `GET /api/explore/clean` |
| 5. Train the models | `src/step5_train.py` | `POST /api/train` |
| 6. Evaluate the results | `src/step6_evaluate.py` | `GET /api/evaluate` |
| 7. Web UI and Predict | `app/`, `src/step7_predict.py` | `POST /api/predict` |

The web UI is plain HTML, CSS and JavaScript in `app/static/`, served by the FastAPI app in `app/main.py`. Each button calls one API route, and each route runs one step module. The finished steps also have a `GET` route, so the page can show their results again after a refresh.

## Design

The look follows [unslop](https://github.com/heydamir/unslop), a design guide by Damir Sokolovsky (@heydamir), licensed CC BY 4.0: one quiet grey palette, one teal accent used only for what matters, one icon set, a 4px spacing grid and one animation curve. The fonts are IBM Plex Sans and IBM Plex Mono (SIL Open Font License, in `app/static/fonts/`), served from the app so it works offline. How the design was chosen is in the build log.

## Dataset

The raw files are not in the repo. The app downloads them on first start. The license lets you commit them with the citation below; if your team wants that, run `git add -f data/raw/adult.data data/raw/adult.test` and commit, and the app will skip the download.

Adult (Census Income), UCI Machine Learning Repository, https://archive.ics.uci.edu/dataset/2/adult. Licensed CC BY 4.0. Citation: Becker, B. & Kohavi, R. (1996). Adult. UCI Machine Learning Repository.
