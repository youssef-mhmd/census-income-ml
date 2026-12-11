"""The web app: a FastAPI back end that runs each step and a web page that shows it.

Start it with:  uv run uvicorn app.main:app
Then open:      http://localhost:8000

Each button in the UI calls exactly one API route below, and each route calls
exactly one step module in src/. The app keeps results in memory while it runs.
"""
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from src.charts import to_json
from src import config
from src.step1_load import RawDataMissing, load_raw, summarize
from src.step2_explore_raw import explore_raw
from src.step3_clean import clean, save_clean
from src.step4_explore_clean import explore_clean
from src.step5_train import chart_cv_results, chart_overfit, save_models, train_models
from src.step6_evaluate import evaluate
from src.step7_predict import example, form_options, predict

STATIC_DIR = Path(__file__).resolve().parent / "static"

app = FastAPI(title="Census Income ML")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Results of each step, kept in memory while the server runs.
STATE: dict = {"raw": None, "explore_raw": None, "clean": None, "report": None, "params": None,
                 "explore_clean": None, "train": None, "evaluate": None, "predict": None}


def reset_after(key: str):
    """Re-running a step clears the results of every later step."""
    order = list(STATE)
    for later in order[order.index(key) + 1:]:
        STATE[later] = None


def require(key: str, step_name: str):
    if STATE.get(key) is None:
        raise HTTPException(status_code=409, detail=f"Run \"{step_name}\" first.")
    return STATE[key]


def figures_json(figures: dict) -> dict:
    return {name: to_json(fig) for name, fig in figures.items()}


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/status")
def status():
    """Which steps have run, so the UI can tick them off and unlock the next."""
    return {
        "raw_files_present": all((config.RAW_DIR / f).exists() for f in ["adult.data", "adult.test"]),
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
    }


# ----- Step 1 -----
@app.post("/api/load")
def api_load():
    try:
        STATE["raw"] = load_raw(config.RAW_DIR)
        reset_after("raw")
    except RawDataMissing as error:
        raise HTTPException(status_code=404, detail=str(error))
    return summarize(STATE["raw"])


# ----- Step 2 -----
@app.get("/api/explore/raw")
def api_explore_raw():
    raw = require("raw", "Load data")
    result = explore_raw(raw)
    STATE["explore_raw"] = True
    return {"problems": result["problems"], "figures": figures_json(result["figures"])}


# ----- Step 3 -----
class CleanOptions(BaseModel):
    missing_strategy: str = "mode"


@app.post("/api/clean")
def api_clean(options: CleanOptions):
    raw = require("raw", "Load data")
    try:
        df, report, params = clean(raw, missing_strategy=options.missing_strategy)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    reset_after("explore_raw")
    STATE.update(clean=df, report=report, params=params)
    save_clean(df, config.PROCESSED_DIR)
    return {
        "missing_strategy": options.missing_strategy,
        "rows_before": int(len(raw)),
        "rows_after": int(len(df)),
        "columns_after": int(df.shape[1]),
        "report": report,
        "preview_before": raw.head(5).astype(str).to_dict(orient="records"),
        "preview_after": df.head(5).round(3).astype(str).to_dict(orient="records"),
    }


# ----- Step 4 -----
@app.get("/api/explore/clean")
def api_explore_clean():
    clean_df = require("clean", "Clean")
    result = explore_clean(STATE["raw"], clean_df, STATE["params"])
    STATE["explore_clean"] = True
    return {"comparison": result["comparison"], "insights": result["insights"],
            "figures": figures_json(result["figures"])}


# ----- Step 5 -----
class TrainOptions(BaseModel):
    models: list[str] = ["logreg", "rf"]
    tune: bool = True


@app.post("/api/train")
def api_train(options: TrainOptions):
    clean_df = require("clean", "Clean")
    try:
        trained = train_models(clean_df, models=tuple(options.models), tune=options.tune)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    reset_after("explore_clean")
    STATE["train"] = trained
    paths = save_models(trained, STATE["params"], config.MODELS_DIR)
    figures = {"cv_results": chart_cv_results(trained), "overfit": chart_overfit(trained)}
    return {"split": trained["split"], "summary": trained["summary"],
            "saved": [f"models/{p.name}" for p in paths],
            "figures": figures_json({k: f for k, f in figures.items() if f is not None})}


# ----- Step 6 -----
@app.get("/api/evaluate")
def api_evaluate():
    trained = require("train", "Train the models")
    result = evaluate(trained)
    STATE["evaluate"] = True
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


@app.post("/api/predict")
def api_predict(body: PredictInput):
    trained = require("train", "Train the models")
    try:
        result = predict(trained["models"], body.record, STATE["params"])
    except (ValueError, KeyError) as error:
        raise HTTPException(status_code=400, detail=str(error))
    STATE["predict"] = True
    return result
