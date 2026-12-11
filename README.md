# Census Income ML

A machine learning course project: predict whether a person earns more than $50K a year from US census data. The project follows the 7 steps of the course workflow, and a web UI runs each step.

- The plan: [PRD.md](PRD.md)
- How it was built, step by step: [docs/build-log.md](docs/build-log.md)

## Run it

You need [uv](https://docs.astral.sh/uv/) installed. Then, in a terminal:

```
git clone https://github.com/youssef-mhmd/census-income-ml
cd census-income-ml
uv sync
uv run python scripts/download_data.py
uv run uvicorn app.main:app
```

Open http://localhost:8000 in your browser.

- `uv sync` installs Python packages into a local `.venv` folder.
- `scripts/download_data.py` downloads the raw dataset from UCI into `data/raw/` (only needed once).
- `uvicorn` starts the web app. Stop it with Ctrl+C.

## Run the tests

```
uv run pytest
```

The tests use a small set of made-up rows in the same format as the real files, so they run without internet.

## Progress

| Step | Code | In the web UI |
|---|---|---|
| 1. Load the raw data | `src/step1_load.py` | Done |
| 2. Explore the raw data | `src/step2_explore_raw.py` | Done |
| 3. Clean and preprocess | `src/step3_clean.py` | Done |
| 4. Explore the clean data | `src/step4_explore_clean.py` | Done |
| 5. Train the models | | Next |
| 6. Evaluate the results | | |
| 7. Predict | | |

## Dataset

Adult (Census Income), UCI Machine Learning Repository, https://archive.ics.uci.edu/dataset/2/adult. Licensed CC BY 4.0. Citation: Becker, B. & Kohavi, R. (1996). Adult. UCI Machine Learning Repository.
