"""The web app: a FastAPI back end that runs each step and a web page that shows it.

Start it with:  uv run uvicorn app.main:app --port 8003
Then open:      http://localhost:8003

Each button in the UI calls exactly one API route below, and each route calls
exactly one step module in src/. The app keeps results in memory while it runs.

When the app starts it loads the data (Step 1), then runs Steps 2 to 7 in the
background with quick training, so every step is ready when the page opens.
"""
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from src.charts import to_json
from src import config
from src.download import ensure_raw_data, raw_files_present
from src.step1_load import RawDataMissing, load_raw, summarize
from src.step2_explore_raw import explore_raw
from src.step3_clean import clean, compare_strategies, save_clean
from src.step4_explore_clean import explore_clean
from src.step5_train import chart_cv_results, chart_overfit, save_models, train_models
from src.step6_evaluate import evaluate
from src.step7_predict import example, form_options, predict

STATIC_DIR = Path(__file__).resolve().parent / "static"


# Results of each step, kept in memory while the server runs.
# Each value is None until its step runs.
STATE: dict = {"raw": None, "explore_raw": None, "clean": None, "report": None, "params": None,
                 "explore_clean": None, "train": None, "evaluate": None, "predict": None}


# The last response of the slow POST steps, so the page can show them again
# after a refresh without re-running them.
LAST: dict = {}


def reset_after(key: str):
    """Re-running a step clears the results of every later step."""
    order = list(STATE)
    for later in order[order.index(key) + 1:]:
        STATE[later] = None
        LAST.pop(later, None)


# While the app runs the steps on start, PREPARE says which step it is on.
PREPARE: dict = {"step": None, "error": None, "thread": None}


def preparing() -> bool:
    """True while the start-up run is busy, for requests that come from the page."""
    thread = PREPARE["thread"]
    return PREPARE["step"] is not None and threading.current_thread() is not thread


def not_while_preparing():
    if preparing():
        raise HTTPException(status_code=409, detail=f"The app is still getting the steps ready (step {PREPARE['step']} of 7). Try again in a moment.")


def require(key: str, step_name: str):
    if STATE.get(key) is None:
        raise HTTPException(status_code=409, detail=f"Run \"{step_name}\" first.")
    return STATE[key]


def figures_json(figures: dict) -> dict:
    return {name: to_json(fig) for name, fig in figures.items()}


def autoload() -> bool:
    """Make the data ready before anyone opens the page: download the raw files
    the first time, then run Step 1 so the dataset is already loaded."""
    if not ensure_raw_data(config.RAW_DIR, log=lambda m: print(f"[data] {m}")):
        print("[data] The raw files are missing. Run: uv run python scripts/download_data.py")
        return False
    STATE["raw"] = load_raw(config.RAW_DIR)
    print(f"[data] Step 1 done: loaded {len(STATE['raw']):,} rows")
    return True


def sample_prediction():
    """Step 7 on start: predict for one real person from the test set."""
    ex = example(STATE["train"], STATE["params"], seed=0)
    return api_predict(PredictInput(record=ex["form"], actual=ex["actual"]))


def prepare_all():
    """Run Steps 2 to 7 once, with quick training, so every step is ready.
    Tuned training is still one press away on Step 5."""
    steps = [
        (2, "Explore the raw data", api_explore_raw),
        (3, "Clean", lambda: api_clean(CleanOptions())),
        (4, "Explore the clean data", api_explore_clean),
        (5, "Train the models (quick)", lambda: api_train(TrainOptions(tune=False))),
        (6, "Evaluate the results", api_evaluate),
        (7, "Predict for one person", sample_prediction),
    ]
    PREPARE.update(error=None, thread=threading.current_thread())
    try:
        for num, name, run in steps:
            PREPARE["step"] = num
            print(f"[data] Step {num}: {name}")
            run()
        print("[data] All 7 steps are ready")
    except Exception as error:  # the page still works; the user can run the step by hand
        PREPARE["error"] = f"Step {PREPARE['step']} did not finish on start: {error}"
        print(f"[data] {PREPARE['error']}")
    finally:
        PREPARE["step"] = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if autoload():
        threading.Thread(target=prepare_all, daemon=True).start()
    yield


app = FastAPI(title="Census Income ML", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/status")
def status():
    """Which steps have run, so the UI can tick them off and unlock the next."""
    return {
        "raw_files_present": raw_files_present(config.RAW_DIR),
        "done": {
            "load": STATE["raw"] is not None,
            "explore_raw": STATE["explore_raw"] is not None,
            "clean": STATE["clean"] is not None,
            "explore_clean": STATE["explore_clean"] is not None,
            "train": STATE["train"] is not None,
            "evaluate": STATE["evaluate"] is not None,
            "predict": STATE["predict"] is not None,
        },
        "models": list(STATE["train"]["models"]) if STATE["train"] else [],
        "facts": facts(),
        "preparing": PREPARE["step"],
        "prepare_error": PREPARE["error"],
    }


def facts() -> dict:
    """The key figure of each finished step, for the navigation and the overview."""
    train = STATE["train"]
    return {
        "rows_loaded": int(len(STATE["raw"])) if STATE["raw"] is not None else None,
        "problems": STATE["explore_raw"],
        "rows_clean": int(len(STATE["clean"])) if STATE["clean"] is not None else None,
        "findings": STATE["explore_clean"],
        "models": [s["name"] for s in train["summary"]] if train else [],
        "train_rows": train["split"]["train_rows"] if train else None,
        "test_rows": train["split"]["test_rows"] if train else None,
        "best": STATE["evaluate"],
    }


# ----- Step 1 -----
@app.post("/api/load")
def api_load():
    not_while_preparing()
    try:
        STATE["raw"] = load_raw(config.RAW_DIR)
        reset_after("raw")
    except RawDataMissing as error:
        raise HTTPException(status_code=404, detail=str(error))
    return summarize(STATE["raw"])


@app.get("/api/load")
def api_load_result():
    """The data is loaded when the app starts; this shows what was loaded."""
    return summarize(require("raw", "Load data"))


# ----- Step 2 -----
@app.get("/api/explore/raw")
def api_explore_raw():
    raw = require("raw", "Load data")
    result = explore_raw(raw)
    STATE["explore_raw"] = len(result["problems"])
    return {"problems": result["problems"], "figures": figures_json(result["figures"])}


# ----- Step 3 -----
class CleanOptions(BaseModel):
    missing_strategy: str = "mode"


@app.post("/api/clean")
def api_clean(options: CleanOptions):
    not_while_preparing()
    raw = require("raw", "Load data")
    try:
        df, report, params = clean(raw, missing_strategy=options.missing_strategy)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    reset_after("explore_raw")
    STATE.update(clean=df, report=report, params=params)
    save_clean(df, config.PROCESSED_DIR)
    LAST["clean"] = {
        "missing_strategy": options.missing_strategy,
        "rows_before": int(len(raw)),
        "rows_after": int(len(df)),
        "columns_after": int(df.shape[1]),
        "report": report,
        "preview_before": raw.head(5).astype(str).to_dict(orient="records"),
        "preview_after": df.head(5).round(3).astype(str).to_dict(orient="records"),
        "comparison": compare_strategies(raw),
    }
    return LAST["clean"]


@app.get("/api/clean")
def api_clean_result():
    require("clean", "Clean")
    return LAST["clean"]


@app.get("/api/clean/download")
def api_clean_download():
    """The clean table that Step 3 saved, as a CSV file."""
    require("clean", "Clean")
    path = config.PROCESSED_DIR / "adult_clean.csv"
    if not path.exists():
        raise HTTPException(status_code=404, detail="The clean file is missing. Run Step 3 again.")
    return FileResponse(path, media_type="text/csv", filename="adult_clean.csv")


# ----- Step 4 -----
@app.get("/api/explore/clean")
def api_explore_clean():
    clean_df = require("clean", "Clean")
    result = explore_clean(STATE["raw"], clean_df, STATE["params"])
    STATE["explore_clean"] = len(result["insights"])
    return {"comparison": result["comparison"], "insights": result["insights"],
            "figures": figures_json(result["figures"])}


# ----- Step 5 -----
class TrainOptions(BaseModel):
    models: list[str] = ["logreg", "rf"]
    tune: bool = True


@app.post("/api/train")
def api_train(options: TrainOptions):
    not_while_preparing()
    clean_df = require("clean", "Clean")
    try:
        trained = train_models(clean_df, models=tuple(options.models), tune=options.tune)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    reset_after("explore_clean")
    STATE["train"] = trained
    paths = save_models(trained, STATE["params"], config.MODELS_DIR)
    figures = {"cv_results": chart_cv_results(trained), "overfit": chart_overfit(trained)}
    LAST["train"] = {"split": trained["split"], "summary": trained["summary"],
            "saved": [f"models/{p.name}" for p in paths],
            "figures": figures_json({k: f for k, f in figures.items() if f is not None})}
    return LAST["train"]


@app.get("/api/train")
def api_train_result():
    require("train", "Train the models")
    return LAST["train"]


# ----- Step 6 -----
@app.get("/api/evaluate")
def api_evaluate():
    trained = require("train", "Train the models")
    result = evaluate(trained)
    best = next(r for r in result["results"] if r["key"] == result["best"])
    (tn, _), (_, tp) = result["confusion"][result["best"]]
    STATE["evaluate"] = {"name": best["name"], "f1": best["f1"], "accuracy": best["accuracy"],
                         "baseline_accuracy": result["baseline"]["accuracy"],
                         "correct": int(tn + tp), "test_rows": result["test_rows"]}
    payload = {k: v for k, v in result.items() if k != "figures"}
    return {**payload, "figures": figures_json(result["figures"])}


# ----- Step 7 -----
@app.get("/api/predict/options")
def api_predict_options():
    require("train", "Train the models")
    return {**form_options(STATE["raw"], STATE["clean"], STATE["params"]),
            "models": [{"key": s["key"], "name": s["name"]} for s in STATE["train"]["summary"]]}


@app.get("/api/predict/example")
def api_predict_example():
    trained = require("train", "Train the models")
    return example(trained, STATE["params"])


class PredictInput(BaseModel):
    record: dict
    actual: str | None = None   # the real answer, when the person came from the test set


@app.post("/api/predict")
def api_predict(body: PredictInput):
    trained = require("train", "Train the models")
    try:
        result = predict(trained["models"], body.record, STATE["params"])
    except (ValueError, KeyError) as error:
        raise HTTPException(status_code=400, detail=str(error))
    STATE["predict"] = True
    LAST["predict"] = {"form": body.record, "actual": body.actual, "result": result}
    return result


@app.get("/api/predict/last")
def api_predict_last():
    """The last prediction, so the Predict page can show it again."""
    require("predict", "Predict")
    return LAST["predict"]
