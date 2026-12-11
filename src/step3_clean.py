"""Step 3: Data preprocessing and cleaning.

Part A, cleaning (clean): fixes every problem found in Step 2 and logs what
each action changed, so the UI can show a cleaning report.

Part B, preprocessing for the model (split_data, build_preprocessor): the
train/test split, and the encoding and scaling that are fitted on the training
data only, inside a scikit-learn pipeline.
"""
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from src.config import PROCESSED_DIR, RANDOM_STATE, TARGET

TEXT_COLUMNS = ["workclass", "education", "marital_status", "occupation", "relationship",
                "race", "sex", "native_country", "income"]
MISSING_COLUMNS = ["workclass", "occupation", "native_country"]

# Columns the model uses after cleaning
CATEGORICAL = ["workclass", "marital_status", "occupation", "relationship", "race", "sex",
               "native_country"]
NUMERIC = ["age", "education_num", "capital_gain", "capital_loss", "hours_per_week",
           "capital_gain_capped"]
FEATURES = NUMERIC + CATEGORICAL

RARE_THRESHOLD = 50
LABELS = {"<=50K": 0, ">50K": 1}


@dataclass
class CleaningParams:
    """Values learned during cleaning, reused to prepare new inputs in the UI."""
    missing_strategy: str = "mode"
    fill_values: dict = field(default_factory=dict)
    hours_low: float = 0.0
    hours_high: float = 0.0
    kept_countries: list = field(default_factory=list)
    education_names: dict = field(default_factory=dict)  # education_num -> name
    duplicates_left: int = 0  # exact duplicate records left after step 5 (should be 0)

    def to_dict(self) -> dict:
        return asdict(self)


def clean(raw: pd.DataFrame, missing_strategy: str = "mode",
          rare_threshold: int = RARE_THRESHOLD) -> tuple[pd.DataFrame, list[dict], CleaningParams]:
    """Clean the raw table. Returns (clean table, cleaning report, learned params).

    missing_strategy: "mode" fills missing values with the most frequent value;
    "drop" removes rows with missing values instead (kept for comparison).
    """
    if missing_strategy not in ("mode", "drop"):
        raise ValueError("missing_strategy must be 'mode' or 'drop'")
    df = raw.copy()
    params = CleaningParams(missing_strategy=missing_strategy)
    report = []

    def log(action, why, changed, detail=""):
        report.append({"step": len(report) + 1, "action": action, "why": why,
                       "changed": int(changed), "detail": detail})

    # 1. Strip extra spaces from every text value
    changed = 0
    for col in TEXT_COLUMNS:
        before = df[col].astype(str)
        df[col] = before.str.strip()
        changed += int((before != df[col]).sum())
    log("Stripped extra spaces from text values",
        "\" Private\" and \"Private\" would otherwise count as two different categories.",
        changed, f"{changed:,} text values changed.")

    # 2. Turn "?" into real missing values
    changed = 0
    for col in MISSING_COLUMNS:
        is_q = df[col] == "?"
        changed += int(is_q.sum())
        df[col] = df[col].mask(is_q, np.nan)
    log("Converted \"?\" to missing values (NaN)",
        "Pandas and scikit-learn only recognise NaN as missing.",
        changed, f"{changed:,} values in {', '.join(MISSING_COLUMNS)}.")

    # 3. Fix the target labels: ">50K." -> ">50K", then map to 0/1
    with_dot = int(df[TARGET].str.endswith(".").sum())
    df[TARGET] = df[TARGET].str.rstrip(".").map(LABELS)
    if df[TARGET].isna().any():
        raise ValueError("Unexpected target label found after cleaning")
    df[TARGET] = df[TARGET].astype(int)
    log("Fixed the target labels",
        "The test file ends labels with a full stop, so 2 classes looked like 4.",
        with_dot, f"{with_dot:,} labels had a trailing full stop. Then <=50K -> 0, >50K -> 1.")

    # 4. Drop our helper column from Step 1
    df = df.drop(columns=["source"])
    log("Dropped the source column",
        "It only recorded which file a row came from, which says nothing about income.", 1)

    # 5. Remove exact duplicate rows
    before = len(df)
    df = df.drop_duplicates().reset_index(drop=True)
    removed = before - len(df)
    params.duplicates_left = int(df.duplicated().sum())
    log("Removed duplicate rows",
        "Copies give some people extra weight and can leak between train and test sets.",
        removed, f"{removed:,} rows removed, {len(df):,} left.")

    # 6. Handle missing values
    missing_rows = int(df[MISSING_COLUMNS].isna().any(axis=1).sum())
    if missing_strategy == "mode":
        filled = 0
        for col in MISSING_COLUMNS:
            mode = df[col].mode().iloc[0]
            params.fill_values[col] = mode
            filled += int(df[col].isna().sum())
            df[col] = df[col].fillna(mode)
        log("Filled missing values with the most frequent value (mode)",
            "These are text columns, so the mode is the natural choice; dropping rows would lose data.",
            filled, ", ".join(f"{c} -> \"{v}\"" for c, v in params.fill_values.items()) + ".")
    else:
        df = df.dropna(subset=MISSING_COLUMNS).reset_index(drop=True)
        for col in MISSING_COLUMNS:
            params.fill_values[col] = df[col].mode().iloc[0]  # still needed for UI inputs
        log("Dropped rows with missing values",
            "Alternative strategy: keep only complete rows.",
            missing_rows, f"{missing_rows:,} rows removed, {len(df):,} left.")

    # 7. Drop the redundant education column (keep the name mapping for charts)
    params.education_names = {
        int(k): v for k, v in df.groupby("education_num")["education"].first().items()
    }
    df = df.drop(columns=["education"])
    log("Dropped the education column",
        "education_num holds the same information as a number.", 1)

    # 8. Drop fnlwgt
    df = df.drop(columns=["fnlwgt"])
    log("Dropped the fnlwgt column",
        "It is the census sampling weight, not something about the person.", 1)

    # 9. Cap outliers in hours_per_week at the 1st and 99th percentiles
    low, high = df["hours_per_week"].quantile([0.01, 0.99])
    params.hours_low, params.hours_high = float(low), float(high)
    capped = int(((df["hours_per_week"] < low) | (df["hours_per_week"] > high)).sum())
    df["hours_per_week"] = df["hours_per_week"].clip(low, high)
    log("Capped hours_per_week at the 1st and 99th percentiles",
        "Extreme values like 99 hours are rare and would pull the model.",
        capped, f"Kept between {low:g} and {high:g} hours; {capped:,} values changed.")

    # 10. Flag the 99999 cap in capital_gain
    df["capital_gain_capped"] = (df["capital_gain"] == 99999).astype(int)
    flagged = int(df["capital_gain_capped"].sum())
    log("Added a flag for capital_gain = 99999",
        "99999 is a cap, not a real amount; the flag lets the model treat it separately.",
        flagged, f"{flagged:,} rows flagged.")

    # 11. Reduce skew with log(1 + x)
    nonzero = int(((df["capital_gain"] > 0) | (df["capital_loss"] > 0)).sum())
    for col in ["capital_gain", "capital_loss"]:
        df[col] = np.log1p(df[col])
    log("Applied log(1 + x) to capital_gain and capital_loss",
        "It shrinks very large values so they do not dominate; 0 stays 0.",
        nonzero, f"{nonzero:,} rows have a non-zero value in at least one of them.")

    # 12. Group rare countries into "Other"
    counts = df["native_country"].value_counts()
    params.kept_countries = sorted(counts[counts >= rare_threshold].index.tolist())
    rare = ~df["native_country"].isin(params.kept_countries)
    df.loc[rare, "native_country"] = "Other"
    log(f"Grouped countries with fewer than {rare_threshold} rows into \"Other\"",
        "Categories with very few rows add noise and many near-empty columns after encoding.",
        int(rare.sum()), f"{int((counts < rare_threshold).sum())} countries grouped, "
                         f"{int(rare.sum()):,} rows changed.")

    df = df[FEATURES + [TARGET]]
    return df, report, params


def prepare_input(record: dict, params: CleaningParams) -> pd.DataFrame:
    """Apply the same cleaning to one new person (from the UI's Predict form)."""
    row = {}
    for col in FEATURES:
        if col == "capital_gain_capped":
            continue
        value = record.get(col)
        if isinstance(value, str):
            value = value.strip()
            if value in ("", "?"):
                value = None
        if value is None and col in params.fill_values:
            value = params.fill_values[col]
        if value is None:
            raise ValueError(f"Missing value for {col}")
        row[col] = value
    for col in ["age", "education_num", "capital_gain", "capital_loss", "hours_per_week"]:
        row[col] = float(row[col])
    row["capital_gain_capped"] = int(row["capital_gain"] == 99999)
    row["hours_per_week"] = min(max(row["hours_per_week"], params.hours_low), params.hours_high)
    row["capital_gain"] = float(np.log1p(row["capital_gain"]))
    row["capital_loss"] = float(np.log1p(row["capital_loss"]))
    if row["native_country"] not in params.kept_countries:
        row["native_country"] = "Other"
    return pd.DataFrame([row])[FEATURES]


def compare_strategies(raw: pd.DataFrame) -> list[dict]:
    """Run the cleaning both ways, so the UI can show what each choice costs.

    Filling keeps every person but invents some values; dropping keeps only
    real values but loses people, and can change the share of >50K."""
    rows = []
    for strategy, name in (("mode", "Fill with the most common value"), ("drop", "Drop rows with missing values")):
        df, _, _ = clean(raw, missing_strategy=strategy)
        rows.append({"strategy": strategy, "name": name, "rows_after": int(len(df)),
                     "rows_lost": int(len(raw) - len(df)),
                     "positive_share": float(df[TARGET].mean())})
    return rows


def save_clean(df: pd.DataFrame, folder: Path = PROCESSED_DIR) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "adult_clean.csv"
    df.to_csv(path, index=False)
    return path


# ---------- Part B: preprocessing for the model ----------

def split_data(df: pd.DataFrame, test_size: float = 0.2):
    """80/20 split, stratified so both parts keep the same share of >50K."""
    X = df[FEATURES]
    y = df[TARGET]
    return train_test_split(X, y, test_size=test_size, stratify=y, random_state=RANDOM_STATE)


def build_preprocessor() -> ColumnTransformer:
    """One-hot encode text columns and scale numeric columns.

    It sits inside the model pipeline, so .fit() only ever sees training data.
    handle_unknown="ignore" means a category never seen in training becomes all
    zeros instead of an error.
    """
    return ColumnTransformer([
        ("numeric", StandardScaler(), NUMERIC),
        ("categorical", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL),
    ])
