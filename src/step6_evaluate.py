"""Step 6: Evaluate and discuss the results.

Every number here comes from the test split, which no model saw while training
or tuning. The models are compared with each other and with a "majority class"
baseline that always predicts "<=50K": a model is only useful if it beats it.

Why several metrics:
- Accuracy alone is misleading here: predicting "<=50K" for everyone is already
  right about 76% of the time.
- Precision: of the people the model says earn >50K, how many really do.
- Recall: of the people who really earn >50K, how many the model finds.
- F1: one number that balances precision and recall.
- ROC-AUC: how well the model ranks people, across every threshold.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score, precision_recall_curve,
                             precision_score, recall_score, roc_auc_score, roc_curve)

from src.charts import ACCENT, MODEL_COLORS, NEUTRAL, NEUTRAL_SOFT, PROBLEM, style
from src.step5_train import MODELS

METRICS = [("accuracy", "Accuracy"), ("precision", "Precision"), ("recall", "Recall"),
           ("f1", "F1"), ("roc_auc", "ROC-AUC")]
GROUP_COLUMNS = ["sex", "race"]


def scores(y_true, y_pred, y_prob=None) -> dict:
    out = {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision": float(precision_score(y_true, y_pred, zero_division=0)),
        "recall": float(recall_score(y_true, y_pred, zero_division=0)),
        "f1": float(f1_score(y_true, y_pred, zero_division=0)),
    }
    out["roc_auc"] = float(roc_auc_score(y_true, y_prob)) if y_prob is not None else 0.5
    return out


def readable_feature(name: str) -> str:
    """'categorical__marital_status_Married-civ-spouse' -> 'marital_status = Married-civ-spouse'."""
    kind, _, rest = name.partition("__")
    if kind == "categorical":
        for col in ["marital_status", "native_country", "workclass", "occupation",
                    "relationship", "race", "sex"]:
            if rest.startswith(col + "_"):
                return f"{col} = {rest[len(col) + 1:]}"
    return rest


def feature_weights(pipeline) -> pd.Series:
    """RF: importance of each encoded feature. LR: its coefficient (signed)."""
    names = [readable_feature(n) for n in pipeline.named_steps["preprocess"].get_feature_names_out()]
    model = pipeline.named_steps["model"]
    values = model.feature_importances_ if hasattr(model, "feature_importances_") else model.coef_[0]
    return pd.Series(values, index=names)


def group_results(X_test, y_test, y_pred) -> list[dict]:
    """Recall and precision for each sex and race group: does the model work equally well?"""
    rows = []
    frame = X_test[GROUP_COLUMNS].copy()
    frame["y"], frame["pred"] = np.asarray(y_test), np.asarray(y_pred)
    for col in GROUP_COLUMNS:
        for value, g in frame.groupby(col):
            if len(g) < 30:
                continue
            rows.append({
                "column": col, "group": str(value), "people": int(len(g)),
                "actual_share": float(g["y"].mean()), "predicted_share": float(g["pred"].mean()),
                "recall": float(recall_score(g["y"], g["pred"], zero_division=0)),
                "precision": float(precision_score(g["y"], g["pred"], zero_division=0)),
            })
    return rows


def evaluate(trained: dict) -> dict:
    X_train, y_train = trained["X_train"], trained["y_train"]
    X_test, y_test = trained["X_test"], trained["y_test"]

    majority = int(y_train.mode()[0])
    baseline = scores(y_test, np.full(len(y_test), majority))
    baseline.update(key="baseline", name=f"Always predict \"{'>50K' if majority else '<=50K'}\"")

    results, details = [], {}
    for key, pipeline in trained["models"].items():
        prob = pipeline.predict_proba(X_test)[:, 1]
        pred = (prob >= 0.5).astype(int)
        row = scores(y_test, pred, prob)
        row["train_f1"] = float(f1_score(y_train, pipeline.predict(X_train)))
        row.update(key=key, name=MODELS[key]["name"])
        results.append(row)
        details[key] = {"prob": prob, "pred": pred, "cm": confusion_matrix(y_test, pred).tolist(),
                        "weights": feature_weights(pipeline)}

    best = max(results, key=lambda r: (r["f1"], r["roc_auc"]))
    groups = group_results(X_test, y_test, details[best["key"]]["pred"])

    figures = {
        "metrics": chart_metrics(results, baseline),
        "roc": chart_roc(y_test, details),
        "threshold": chart_threshold(y_test, details[best["key"]]["prob"], best["name"]),
        "groups": chart_groups(groups, best["name"]),
    }
    for key, d in details.items():
        figures[f"cm_{key}"] = chart_confusion(d["cm"], MODELS[key]["name"])
    if "rf" in details:
        figures["importance"] = chart_importance(details["rf"]["weights"])
    if "logreg" in details:
        figures["coefficients"] = chart_coefficients(details["logreg"]["weights"])

    confusion = {key: d["cm"] for key, d in details.items()}
    return {
        "results": results, "baseline": baseline, "best": best["key"], "best_name": best["name"],
        "test_rows": int(len(y_test)), "confusion": confusion, "groups": groups,
        "thresholds": {key: threshold_table(y_test, d["prob"]) for key, d in details.items()},
        "top_features": {key: top_features(d["weights"]) for key, d in details.items()},
        "discussion": discuss(results, baseline, best, confusion[best["key"]], groups, details),
        "figures": figures,
    }


def threshold_table(y_true, prob, step: float = 0.01) -> list[dict]:
    """True and false positives and negatives at each threshold from 0.05 to 0.95,
    so the Results page can move the threshold without calling the server."""
    y = np.asarray(y_true).astype(int)
    rows = []
    for t in np.round(np.arange(0.05, 0.95 + 1e-9, step), 2):
        pred = (prob >= t).astype(int)
        rows.append({"threshold": float(t),
                     "tp": int(((pred == 1) & (y == 1)).sum()), "fp": int(((pred == 1) & (y == 0)).sum()),
                     "fn": int(((pred == 0) & (y == 1)).sum()), "tn": int(((pred == 0) & (y == 0)).sum())})
    return rows


def top_features(weights: pd.Series, n: int = 5) -> list[str]:
    return weights.abs().sort_values(ascending=False).head(n).index.tolist()


# ---------- discussion ----------

def discuss(results, baseline, best, cm, groups, details) -> list[str]:
    """Plain sentences, computed from the numbers, for the Results page and results.md."""
    lines = []
    (tn, fp), (fn, tp) = cm
    lines.append(
        f"{best['name']} is the best model, with F1 {best['f1']:.3f} and ROC-AUC {best['roc_auc']:.3f} "
        f"on {tn + fp + fn + tp:,} people it never saw.")
    lines.append(
        f"Always predicting \"<=50K\" is already {baseline['accuracy']:.1%} accurate, but it finds "
        f"no one who earns more. {best['name']} is {best['accuracy']:.1%} accurate and finds "
        f"{best['recall']:.0%} of the people who earn more than $50K, which is why F1 and recall "
        "matter more than accuracy here.")
    if len(results) == 2:
        other = next(r for r in results if r["key"] != best["key"])
        gap = best["f1"] - other["f1"]
        lines.append(
            f"{other['name']} scores F1 {other['f1']:.3f}, {abs(gap):.3f} "
            f"{'lower' if gap >= 0 else 'higher'}. "
            + ("The gap is small, so the simpler model is a reasonable choice when you need to explain each prediction."
               if abs(gap) < 0.02 else
               "The extra flexibility of the better model pays off on this data."))
    lines.append(
        f"Precision is {best['precision']:.0%}: when {best['name']} says someone earns more than $50K, "
        f"it is right about {best['precision']:.0%} of the time. It wrongly flags {fp:,} people and misses {fn:,}. "
        "Because the models use balanced class weights, they lean towards finding more high earners "
        "(higher recall) at the cost of more false alarms (lower precision); moving the 0.5 threshold "
        "changes this trade-off, as the threshold chart shows.")
    gap = best["train_f1"] - best["f1"]
    lines.append(
        f"On the training data {best['name']} scores F1 {best['train_f1']:.3f}, against {best['f1']:.3f} on the test data. "
        + ("That gap is small, so the model is not overfitting much." if gap < 0.05 else
           "That gap shows some overfitting: the model fits the training data better than new data."))
    if best["key"] in details:
        top = top_features(details[best["key"]]["weights"], 3)
        lines.append(f"The features {best['name']} relies on most are {', '.join(top)}. "
                     "Compare them with the groups that stood out in Step 4.")
    sex = {g["group"]: g for g in groups if g["column"] == "sex"}
    if {"Male", "Female"} <= set(sex):
        f_, m_ = sex["Female"], sex["Male"]
        lines.append(
            f"The model finds {f_['recall']:.0%} of the high-earning women and {m_['recall']:.0%} of the high-earning men. "
            "The data comes from the 1994 US census and reflects the pay gaps of that time, so a model like this "
            "should not be used to make decisions about real people.")
    lines.append(
        "Limitations: the data is from 1994, a few groups are small (some countries and races), "
        "and missing values were filled with the most common value, which can hide real differences.")
    return lines


# ---------- charts ----------

def chart_metrics(results, baseline) -> go.Figure:
    fig = go.Figure()
    labels = [label for _, label in METRICS]
    fig.add_bar(x=labels, y=[baseline[k] for k, _ in METRICS], name=baseline["name"],
                marker_color=NEUTRAL_SOFT, texttemplate="%{y:.2f}", textposition="outside")
    for r in results:
        fig.add_bar(x=labels, y=[r[k] for k, _ in METRICS], name=r["name"],
                    marker_color=MODEL_COLORS[r["name"]], texttemplate="%{y:.2f}", textposition="outside")
    fig.update_yaxes(range=[0, 1.12], title="Score (higher is better)")
    return style(fig, "Test-set scores: both models vs the baseline", height=400)


def chart_confusion(cm, name) -> go.Figure:
    labels = ["<=50K", ">50K"]
    z = np.array(cm)
    share = z / z.sum()
    text = [[f"{z[i][j]:,}<br>{share[i][j]:.1%}" for j in range(2)] for i in range(2)]
    fig = go.Figure(go.Heatmap(
        z=z, x=[f"Predicted {l}" for l in labels], y=[f"Actually {l}" for l in labels],
        text=text, texttemplate="%{text}", colorscale=[[0, "rgba(26,149,131,0.06)"], [1, ACCENT]],
        showscale=False, hovertemplate="%{y}, %{x}: %{z:,}<extra></extra>"))
    fig.update_yaxes(autorange="reversed")
    return style(fig, f"Confusion matrix: {name}", height=340)


def chart_roc(y_test, details) -> go.Figure:
    fig = go.Figure()
    fig.add_scatter(x=[0, 1], y=[0, 1], mode="lines", name="Random guess",
                    line={"dash": "dot", "color": NEUTRAL})
    for key, d in details.items():
        fpr, tpr, _ = roc_curve(y_test, d["prob"])
        step = max(1, len(fpr) // 300)
        name = MODELS[key]["name"]
        fig.add_scatter(x=fpr[::step], y=tpr[::step], mode="lines", name=f"{name} (AUC {roc_auc_score(y_test, d['prob']):.3f})",
                        line={"color": MODEL_COLORS[name], "width": 2.5})
    fig.update_xaxes(title="False positive rate", range=[0, 1])
    fig.update_yaxes(title="True positive rate (recall)", range=[0, 1.02])
    return style(fig, "ROC curve: the closer to the top left, the better", height=400)


def chart_threshold(y_test, prob, name) -> go.Figure:
    precision, recall, thresholds = precision_recall_curve(y_test, prob)
    step = max(1, len(thresholds) // 200)
    t, p, r = thresholds[::step], precision[:-1][::step], recall[:-1][::step]
    f1 = 2 * p * r / np.clip(p + r, 1e-9, None)
    fig = go.Figure()
    fig.add_scatter(x=t, y=p, mode="lines", name="Precision", line={"color": NEUTRAL, "width": 2})
    fig.add_scatter(x=t, y=r, mode="lines", name="Recall", line={"color": NEUTRAL, "width": 2, "dash": "dot"})
    fig.add_scatter(x=t, y=f1, mode="lines", name="F1", line={"color": ACCENT, "width": 2.5})
    fig.add_vline(x=0.5, line={"color": NEUTRAL, "dash": "dot"},
                  annotation_text="0.5, the threshold used", annotation_position="top right")
    fig.update_xaxes(title="Threshold: predict >50K when the probability is above this", range=[0, 1])
    fig.update_yaxes(title="Score", range=[0, 1.02])
    return style(fig, f"Precision vs recall at every threshold: {name}", height=400)


def chart_importance(weights: pd.Series, n: int = 15) -> go.Figure:
    top = weights.sort_values(ascending=False).head(n)[::-1]
    fig = go.Figure(go.Bar(x=top.values, y=top.index, orientation="h", marker_color=ACCENT,
                           hovertemplate="%{y}: %{x:.3f}<extra></extra>"))
    fig.update_xaxes(title="Importance (share of the forest's splits)")
    return style(fig, f"Random Forest: the {n} most important features", height=480)


def chart_coefficients(weights: pd.Series, n: int = 8) -> go.Figure:
    ordered = weights.sort_values()
    picked = pd.concat([ordered.head(n), ordered.tail(n)])
    fig = go.Figure(go.Bar(
        x=picked.values, y=picked.index, orientation="h",
        marker_color=[PROBLEM if v < 0 else ACCENT for v in picked.values],
        hovertemplate="%{y}: %{x:.2f}<extra></extra>"))
    fig.update_xaxes(title="Weight (right pushes towards >50K, left towards <=50K)")
    return style(fig, "Logistic Regression: the strongest weights each way", height=480)


def chart_groups(groups, name) -> go.Figure:
    labels = [f"{g['column']}: {g['group']}" for g in groups]
    fig = go.Figure()
    fig.add_bar(x=labels, y=[g["actual_share"] for g in groups], name="Actually earn >50K", marker_color=NEUTRAL_SOFT)
    fig.add_bar(x=labels, y=[g["predicted_share"] for g in groups], name="Predicted to earn >50K", marker_color=ACCENT)
    fig.add_scatter(x=labels, y=[g["recall"] for g in groups], name="Recall in the group", mode="markers",
                    marker={"color": NEUTRAL, "size": 10, "symbol": "diamond"})
    fig.update_yaxes(tickformat=".0%", range=[0, 1.05])
    return style(fig, f"How {name} does for each group", height=420)


# ---------- written report ----------

def write_results_md(evaluation: dict, trained: dict, path: Path) -> Path:
    """Write docs/results.md from a real run, so the numbers in the report match the app."""
    split = trained["split"]
    lines = [
        "# Results", "",
        "This file is written by `uv run python scripts/run_all.py`, which runs Steps 1 to 6 "
        "with the same settings as the web app. Re-run it to refresh the numbers.", "",
        "## Data split", "",
        f"- Training rows: {split['train_rows']:,} ({split['train_positive_share']:.1%} earn more than $50K)",
        f"- Test rows: {split['test_rows']:,} ({split['test_positive_share']:.1%} earn more than $50K)",
        f"- Tuning: {'grid search with ' + str(split['folds']) + '-fold cross-validation' if split['tuned'] else 'default settings, no tuning'}",
        "", "## Models", "",
        "| Model | Settings kept | Mean CV F1 |", "|---|---|---|",
    ]
    for s in trained["summary"]:
        cv = f"{s['cv_f1']:.3f} ± {s['cv_f1_std']:.3f}" if s["cv_f1"] is not None else "not tuned"
        lines.append(f"| {s['name']} | {s['settings']} | {cv} |")
    lines += ["", "## Test-set scores", "",
              "| Model | Accuracy | Precision | Recall | F1 | ROC-AUC |", "|---|---|---|---|---|---|"]
    for r in [evaluation["baseline"]] + evaluation["results"]:
        lines.append(f"| {r['name']} | " + " | ".join(f"{r[k]:.3f}" for k, _ in METRICS) + " |")
    lines += ["", "## Confusion matrices", ""]
    for key, ((tn, fp), (fn, tp)) in evaluation["confusion"].items():
        lines.append(f"- {MODELS[key]['name']}: {tn:,} true <=50K, {fp:,} false alarms, "
                     f"{fn:,} missed, {tp:,} correctly found >50K")
    lines += ["", "## Most important features", ""]
    for key, feats in evaluation["top_features"].items():
        lines.append(f"- {MODELS[key]['name']}: {', '.join(feats)}")
    lines += ["", f"## Results by group ({evaluation['best_name']})", "",
              "| Group | People | Actually >50K | Predicted >50K | Recall |", "|---|---|---|---|---|"]
    for g in evaluation["groups"]:
        lines.append(f"| {g['column']}: {g['group']} | {g['people']:,} | {g['actual_share']:.1%} | "
                     f"{g['predicted_share']:.1%} | {g['recall']:.1%} |")
    lines += ["", "## Discussion", ""] + [f"- {t}" for t in evaluation["discussion"]] + [""]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")
    return path
