"""Step 5: Apply the machine learning models.

Two models are trained on the same 80/20 split so they can be compared fairly:

- Logistic Regression: a simple, explainable baseline. Each feature gets one
  weight, so we can say which features push a prediction up or down.
- Random Forest: many decision trees that vote. It can learn non-linear
  patterns and interactions that Logistic Regression cannot.

Each model is a scikit-learn Pipeline: the preprocessor from Step 3 (scale the
numbers, one-hot encode the text) followed by the model. Because the whole
pipeline is fitted on the training split only, the test split stays unseen
until Step 6.

Both models use class_weight="balanced": only about 1 in 4 people earn more
than $50K, and without it the models lean towards predicting "<=50K".

Tuning uses GridSearchCV: every combination in the grid is scored with 5-fold
cross-validation on the training split, and the best one (highest F1) is
refitted on the whole training split.
"""
import time
from pathlib import Path

import joblib
import pandas as pd
import plotly.graph_objects as go
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.pipeline import Pipeline

from src.charts import ACCENT, MODEL_COLORS, NEUTRAL_SOFT, style
from src.config import MODELS_DIR, RANDOM_STATE, TARGET
from src.step3_clean import CleaningParams, build_preprocessor, split_data

# How strongly Logistic Regression holds its weights back (regularisation).
# scikit-learn 1.10 renamed C to alpha = 1/C; use whichever this version has.
if "alpha" in LogisticRegression().get_params():
    LR_GRID, LR_DEFAULT = {"model__alpha": [10.0, 1.0, 0.1]}, {"model__alpha": 1.0}
else:
    LR_GRID, LR_DEFAULT = {"model__C": [0.1, 1.0, 10.0]}, {"model__C": 1.0}

MODELS = {
    "logreg": {
        "name": "Logistic Regression",
        "estimator": lambda: LogisticRegression(max_iter=2000, class_weight="balanced"),
        "grid": LR_GRID,
        "default": LR_DEFAULT,
        "why": "A simple, fast and explainable baseline: one weight per feature.",
    },
    "rf": {
        "name": "Random Forest",
        "estimator": lambda: RandomForestClassifier(n_estimators=100, class_weight="balanced",
                                                    random_state=RANDOM_STATE, n_jobs=-1),
        # Limiting depth and leaf size keeps the trees small: faster and less overfitting.
        "grid": {"model__max_depth": [10, 16, 24], "model__min_samples_leaf": [2, 5]},
        "default": {"model__max_depth": 16, "model__min_samples_leaf": 5},
        "why": "Many trees that vote; it can learn non-linear patterns and interactions.",
    },
}

PARAM_LABELS = {"model__C": "C", "model__alpha": "alpha (1/C)", "model__max_depth": "max depth",
                "model__min_samples_leaf": "min samples per leaf"}


def make_pipeline(key: str) -> Pipeline:
    return Pipeline([("preprocess", build_preprocessor()), ("model", MODELS[key]["estimator"]())])


def describe_params(params: dict) -> str:
    return ", ".join(f"{PARAM_LABELS.get(k, k)} = {'no limit' if v is None else v}"
                     for k, v in params.items())


def train_models(df: pd.DataFrame, models=("logreg", "rf"), tune: bool = True,
                 cv: int = 5) -> dict:
    """Split the clean data and train each chosen model.

    tune=True runs a grid search with cross-validation; tune=False fits the
    default settings once (quicker, for a fast demo).
    Returns the fitted pipelines, the split, and a summary for the UI.
    """
    unknown = [m for m in models if m not in MODELS]
    if unknown or not models:
        raise ValueError(f"Choose at least one model from {list(MODELS)}")

    X_train, X_test, y_train, y_test = split_data(df)
    folds = StratifiedKFold(n_splits=cv, shuffle=True, random_state=RANDOM_STATE)
    fitted, summary, cv_tables = {}, [], {}

    for key in models:
        spec = MODELS[key]
        start = time.perf_counter()
        if tune:
            search = GridSearchCV(make_pipeline(key), spec["grid"], scoring="f1", cv=folds,
                                  n_jobs=-1, return_train_score=True)
            search.fit(X_train, y_train)
            pipeline, best = search.best_estimator_, search.best_params_
            results = pd.DataFrame(search.cv_results_)
            cv_tables[key] = [
                {"settings": describe_params(p), "cv_f1": float(m), "cv_f1_std": float(s),
                 "train_f1": float(t), "best": bool(r == 1)}
                for p, m, s, t, r in zip(results["params"], results["mean_test_score"],
                                         results["std_test_score"], results["mean_train_score"],
                                         results["rank_test_score"])]
            row = results.loc[search.best_index_]
            cv_f1, cv_std = float(row["mean_test_score"]), float(row["std_test_score"])
        else:
            pipeline = make_pipeline(key).set_params(**spec["default"])
            pipeline.fit(X_train, y_train)
            best, cv_f1, cv_std = spec["default"], None, None
        seconds = time.perf_counter() - start
        fitted[key] = pipeline
        summary.append({
            "key": key, "name": spec["name"], "why": spec["why"],
            "settings": describe_params(best),
            "combinations": len(cv_tables[key]) if tune else 1,
            "cv_f1": cv_f1, "cv_f1_std": cv_std, "seconds": round(seconds, 1),
            "features_after_encoding": int(len(pipeline.named_steps["preprocess"].get_feature_names_out())),
        })

    split = {
        "train_rows": int(len(X_train)), "test_rows": int(len(X_test)),
        "train_positive_share": float(y_train.mean()), "test_positive_share": float(y_test.mean()),
        "folds": cv if tune else 0, "tuned": tune,
    }
    return {"models": fitted, "summary": summary, "split": split, "cv_tables": cv_tables,
            "X_train": X_train, "X_test": X_test, "y_train": y_train, "y_test": y_test}


def save_models(trained: dict, params: CleaningParams, folder: Path = MODELS_DIR) -> list[Path]:
    """Save each pipeline with the cleaning params, so a prediction can be made later
    without re-running the steps: joblib.load(path) gives {"pipeline", "params", ...}."""
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for key, pipeline in trained["models"].items():
        path = folder / f"{key}.joblib"
        joblib.dump({"name": MODELS[key]["name"], "pipeline": pipeline,
                     "params": params.to_dict(), "target": TARGET}, path)
        paths.append(path)
    return paths


def chart_cv_results(trained: dict) -> go.Figure | None:
    """Cross-validation F1 of every setting tried, best one highlighted."""
    if not trained["cv_tables"]:
        return None
    fig = go.Figure()
    for key, rows in trained["cv_tables"].items():
        name = MODELS[key]["name"]
        fig.add_bar(
            y=[f"{name}: {r['settings']}" for r in rows], x=[r["cv_f1"] for r in rows],
            orientation="h", name=name, marker_color=MODEL_COLORS[name],
            marker_opacity=[1 if r["best"] else 0.45 for r in rows],
            error_x={"type": "data", "array": [r["cv_f1_std"] for r in rows], "thickness": 1},
            hovertemplate="%{y}<br>mean F1 %{x:.3f}<extra></extra>")
    fig.update_xaxes(title="Mean F1 across the folds", range=[0, 1])
    fig.update_yaxes(autorange="reversed")
    height = 120 + 34 * sum(len(r) for r in trained["cv_tables"].values())
    return style(fig, "Every setting tried (the darker bar is the one kept)", height=height)


def chart_overfit(trained: dict) -> go.Figure | None:
    """Train F1 vs cross-validation F1: a big gap means the model memorises."""
    if not trained["cv_tables"]:
        return None
    fig = go.Figure()
    names, train, valid = [], [], []
    for key, rows in trained["cv_tables"].items():
        best = next(r for r in rows if r["best"])
        names.append(MODELS[key]["name"])
        train.append(best["train_f1"])
        valid.append(best["cv_f1"])
    fig.add_bar(x=names, y=train, name="On the folds it trained on", marker_color=NEUTRAL_SOFT,
                texttemplate="%{y:.3f}", textposition="outside")
    fig.add_bar(x=names, y=valid, name="On the fold it did not see", marker_color=ACCENT,
                texttemplate="%{y:.3f}", textposition="outside")
    fig.update_yaxes(title="F1", range=[0, 1.1])
    return style(fig, "Seen vs unseen data (a big gap means overfitting)")
