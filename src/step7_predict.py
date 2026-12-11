"""Step 7 (back end of the Predict page): predict the income of one new person.

The form in the UI collects the person's details in everyday units (dollars,
hours, an education name). prepare_input() from Step 3 then applies exactly
the same cleaning the training data got, using the values learned in Step 3,
and each trained pipeline turns that row into a probability.

For Logistic Regression we also show *why*: each feature's contribution is its
weight times its (scaled) value, so the largest contributions are the reasons.
"""
import numpy as np
import pandas as pd

from src.step3_clean import CATEGORICAL, CleaningParams, prepare_input
from src.step5_train import MODELS
from src.step6_evaluate import readable_feature

NUMBER_FIELDS = {
    "age": {"label": "Age", "min": 17, "max": 90, "step": 1},
    "capital_gain": {"label": "Capital gain ($ per year)", "min": 0, "max": 99999, "step": 100},
    "capital_loss": {"label": "Capital loss ($ per year)", "min": 0, "max": 4356, "step": 100},
    "hours_per_week": {"label": "Hours worked per week", "min": 1, "max": 99, "step": 1},
}
LABELS = {
    "workclass": "Work class", "education": "Education", "marital_status": "Marital status",
    "occupation": "Occupation", "relationship": "Relationship in the household", "race": "Race",
    "sex": "Sex", "native_country": "Country of birth",
}
FIELD_ORDER = ["age", "sex", "race", "native_country", "education", "marital_status", "relationship",
               "workclass", "occupation", "hours_per_week", "capital_gain", "capital_loss"]


def form_options(raw: pd.DataFrame, clean_df: pd.DataFrame, params: CleaningParams) -> dict:
    """Everything the Predict form needs: the fields, their choices and sensible defaults."""
    fields = []
    edu_order = sorted(params.education_names)
    for name in FIELD_ORDER:
        if name in NUMBER_FIELDS:
            spec = NUMBER_FIELDS[name]
            series = pd.to_numeric(raw[name], errors="coerce")
            default = 0 if name.startswith("capital") else int(series.median())
            fields.append({"name": name, "type": "number", "label": spec["label"], "min": spec["min"],
                           "max": spec["max"], "step": spec["step"], "default": default})
        elif name == "education":
            choices = [params.education_names[n] for n in edu_order]
            mode_num = int(clean_df["education_num"].mode()[0])
            fields.append({"name": name, "type": "select", "label": LABELS[name], "choices": choices,
                           "default": params.education_names.get(mode_num, choices[0])})
        else:
            counts = clean_df[name].value_counts()
            choices = sorted(counts.index.astype(str).tolist())
            if name == "native_country":
                choices = sorted(c for c in choices if c != "Other") + ["Other"]
            fields.append({"name": name, "type": "select", "label": LABELS[name], "choices": choices,
                           "default": str(counts.index[0])})
    return {"fields": fields}


def to_model_record(form: dict, params: CleaningParams) -> dict:
    """Form values -> the columns prepare_input expects (education name -> education_num)."""
    record = dict(form)
    if "education" in record:
        by_name = {v: k for k, v in params.education_names.items()}
        if record["education"] not in by_name:
            raise ValueError(f"Unknown education: {record['education']}")
        record["education_num"] = by_name[record.pop("education")]
    for name, spec in NUMBER_FIELDS.items():
        if name not in record or record[name] in (None, ""):
            raise ValueError(f"{spec['label']} is required")
        value = float(record[name])
        if not spec["min"] <= value <= spec["max"]:
            raise ValueError(f"{spec['label']} must be between {spec['min']} and {spec['max']}")
    for name in CATEGORICAL:
        if not record.get(name):
            raise ValueError(f"{LABELS.get(name, name)} is required")
    return record


def explain_logreg(pipeline, row: pd.DataFrame, record: dict, n: int = 3) -> list[dict]:
    """The features that pushed this one prediction up or down the most."""
    pre, model = pipeline.named_steps["preprocess"], pipeline.named_steps["model"]
    x = pre.transform(row)
    x = x.toarray()[0] if hasattr(x, "toarray") else np.asarray(x)[0]
    contrib = x * model.coef_[0]
    names = pre.get_feature_names_out()
    order = np.argsort(contrib)
    picked = [i for i in order[::-1][:n] if contrib[i] > 0] + [i for i in order[:n] if contrib[i] < 0]
    reasons = []
    for i in picked:
        label = readable_feature(names[i])
        if names[i].startswith("numeric__"):
            col = label
            shown = record.get(col, row.iloc[0][col])
            if col == "education_num":
                label = f"education = {record.get('education_name', shown)}"
            elif col == "capital_gain_capped":
                continue
            else:
                label = f"{col} = {shown:g}" if isinstance(shown, (int, float)) else f"{col} = {shown}"
        reasons.append({"feature": label, "effect": float(contrib[i]),
                        "direction": "up" if contrib[i] > 0 else "down"})
    return reasons


def predict(models: dict, form: dict, params: CleaningParams) -> dict:
    record = to_model_record(form, params)
    row = prepare_input(record, params)
    shown = {k: float(record[k]) for k in NUMBER_FIELDS}
    shown["education_name"] = form.get("education")
    out = []
    for key, pipeline in models.items():
        prob = float(pipeline.predict_proba(row)[0, 1])
        item = {"key": key, "name": MODELS[key]["name"], "probability": prob,
                "label": ">50K" if prob >= 0.5 else "<=50K"}
        if key == "logreg":
            item["reasons"] = explain_logreg(pipeline, row, shown)
        out.append(item)
    return {"predictions": out, "prepared": row.round(3).astype(str).to_dict(orient="records")[0]}


def example(trained: dict, params: CleaningParams, seed: int | None = None) -> dict:
    """A real person from the test split, turned back into form values, with the true answer."""
    rng = np.random.default_rng(seed)
    X_test, y_test = trained["X_test"], trained["y_test"]
    i = int(rng.integers(len(X_test)))
    row = X_test.iloc[i]
    form = {
        "age": int(row["age"]),
        "capital_gain": int(round(np.expm1(row["capital_gain"]))),
        "capital_loss": int(round(np.expm1(row["capital_loss"]))),
        "hours_per_week": int(row["hours_per_week"]),
        "education": params.education_names.get(int(row["education_num"]), ""),
    }
    for col in CATEGORICAL:
        form[col] = str(row[col])
    return {"form": form, "actual": ">50K" if int(y_test.iloc[i]) == 1 else "<=50K"}
