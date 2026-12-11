"""Step 2: Initial data visualization, on the raw data.

Nothing is changed here. We only measure and chart the problems, so we know
what Step 3 has to fix. (For counting, we sometimes look at a stripped copy of
a value, but the table itself stays untouched.)
"""
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from src.charts import DIVERGING, NEUTRAL, PROBLEM as CONTRAST, style

NUMERIC = ["age", "fnlwgt", "education_num", "capital_gain", "capital_loss", "hours_per_week"]
TEXT = ["workclass", "education", "marital_status", "occupation", "relationship",
        "race", "sex", "native_country", "income"]
DATA_COLUMNS = NUMERIC + TEXT  # everything except our "source" column


def _stripped(df: pd.DataFrame, col: str) -> pd.Series:
    return df[col].astype(str).str.strip()


def missing_counts(df: pd.DataFrame) -> pd.Series:
    """Count missing values per column, treating "?" as missing."""
    counts = {}
    for col in DATA_COLUMNS:
        if col in TEXT:
            counts[col] = int((_stripped(df, col) == "?").sum() + df[col].isna().sum())
        else:
            counts[col] = int(df[col].isna().sum())
    return pd.Series(counts).sort_values(ascending=False)


def find_problems(df: pd.DataFrame) -> list[dict]:
    """Measure every known data quality problem. Returns a list for the UI."""
    problems = []

    missing = missing_counts(df)
    missing = missing[missing > 0]
    if len(missing):
        problems.append({
            "problem": "Missing values hidden as \"?\"",
            "detail": ", ".join(f"{c}: {n:,}" for c, n in missing.items())
                      + ". Pandas does not see \"?\" as missing until we convert it.",
            "count": int(missing.sum()),
        })

    spaced = sum(int(df[c].astype(str).str.startswith(" ").sum()) for c in TEXT)
    if spaced:
        problems.append({
            "problem": "Extra spaces in text values",
            "detail": "Text values start with a space, for example \"" +
                      str(df["workclass"].iloc[0]) + "\" instead of \"" +
                      str(df["workclass"].iloc[0]).strip() + "\".",
            "count": spaced,
        })

    labels = _stripped(df, "income").value_counts()
    if len(labels) > 2:
        problems.append({
            "problem": "Inconsistent target labels",
            "detail": f"The target has {len(labels)} different spellings instead of 2: "
                      + ", ".join(f"\"{k}\" ({v:,})" for k, v in labels.items()) + ".",
            "count": int(len(labels)),
        })

    dups = int(df.duplicated(subset=DATA_COLUMNS).sum())
    if dups:
        problems.append({
            "problem": "Duplicate rows",
            "detail": f"{dups:,} rows are exact copies of another row.",
            "count": dups,
        })

    capped = int((df["capital_gain"] == 99999).sum())
    if capped:
        problems.append({
            "problem": "Capped value in capital_gain",
            "detail": f"{capped:,} rows have capital_gain = 99999, a cap value, not a real amount.",
            "count": capped,
        })

    q1, q3 = df["hours_per_week"].quantile([0.25, 0.75])
    iqr = q3 - q1
    outliers = int(((df["hours_per_week"] < q1 - 1.5 * iqr) |
                    (df["hours_per_week"] > q3 + 1.5 * iqr)).sum())
    if outliers:
        problems.append({
            "problem": "Outliers in hours_per_week",
            "detail": f"{outliers:,} rows fall outside 1.5 x IQR (range {df['hours_per_week'].min()}"
                      f" to {df['hours_per_week'].max()} hours).",
            "count": outliers,
        })

    for col in ["capital_gain", "capital_loss"]:
        zero_share = float((df[col] == 0).mean())
        problems.append({
            "problem": f"Strong skew in {col}",
            "detail": f"{zero_share:.1%} of rows are 0, while a few values are very large "
                      f"(skewness {df[col].skew():.1f}).",
            "count": int((df[col] != 0).sum()),
        })

    pairs = df[["education", "education_num"]].astype(str).drop_duplicates()
    if pairs["education"].nunique() == pairs["education_num"].nunique() == len(pairs):
        problems.append({
            "problem": "Redundant columns",
            "detail": "education and education_num match one to one, so they carry the same information.",
            "count": 1,
        })

    norm = _stripped(df, "income").str.rstrip(".")
    share = float((norm == "<=50K").mean())
    problems.append({
        "problem": "Class imbalance",
        "detail": f"{share:.1%} of people are in <=50K and {1 - share:.1%} in >50K.",
        "count": int((norm == ">50K").sum()),
    })

    country_counts = _stripped(df, "native_country").value_counts()
    rare = country_counts[country_counts < 50]
    if len(rare):
        problems.append({
            "problem": "Rare categories in native_country",
            "detail": f"{len(rare)} of {len(country_counts)} countries have fewer than 50 rows.",
            "count": int(len(rare)),
        })

    return problems


# ---------- charts ----------

def chart_missing(df: pd.DataFrame) -> go.Figure:
    m = missing_counts(df)
    colors = [CONTRAST if v > 0 else NEUTRAL for v in m.values]
    fig = go.Figure(go.Bar(x=m.index, y=m.values, marker_color=colors,
                           hovertemplate="%{x}: %{y:,} missing<extra></extra>"))
    return style(fig, "Missing values per column (\"?\" counted as missing)")


def chart_target_labels(df: pd.DataFrame) -> go.Figure:
    labels = df["income"].astype(str).value_counts()
    names = [f"\"{k}\"" for k in labels.index]  # quotes show the hidden spaces and dots
    # Red marks the spellings with a trailing ".", the ones that need fixing
    colors = [CONTRAST if k.strip().endswith(".") else NEUTRAL for k in labels.index]
    fig = go.Figure(go.Bar(x=names, y=labels.values, marker_color=colors,
                           hovertemplate="%{x}: %{y:,} rows<extra></extra>"))
    return style(fig, "Target labels as written in the raw files")


def chart_numeric_histograms(df: pd.DataFrame) -> go.Figure:
    fig = make_subplots(rows=2, cols=3, subplot_titles=NUMERIC)
    for i, col in enumerate(NUMERIC):
        fig.add_trace(go.Histogram(x=df[col], nbinsx=40, marker_color=NEUTRAL, name=col,
                                   showlegend=False),
                      row=i // 3 + 1, col=i % 3 + 1)
    return style(fig, "Distributions of the numeric columns", height=520)


def chart_outliers(df: pd.DataFrame) -> go.Figure:
    fig = make_subplots(rows=1, cols=2, subplot_titles=["capital_gain", "hours_per_week"])
    fig.add_trace(go.Box(y=df["capital_gain"], name="capital_gain", marker_color=CONTRAST,
                         showlegend=False), row=1, col=1)
    fig.add_trace(go.Box(y=df["hours_per_week"], name="hours_per_week", marker_color=NEUTRAL,
                         showlegend=False), row=1, col=2)
    return style(fig, "Outliers: the 99999 cap and extreme working hours", height=420)


def chart_top_categories(df: pd.DataFrame, col: str, top: int = 10) -> go.Figure:
    counts = df[col].astype(str).value_counts().head(top)[::-1]
    names = [f"\"{k}\"" for k in counts.index]
    colors = [CONTRAST if k.strip() == "?" else NEUTRAL for k in counts.index]
    fig = go.Figure(go.Bar(x=counts.values, y=names, orientation="h", marker_color=colors,
                           hovertemplate="%{y}: %{x:,} rows<extra></extra>"))
    return style(fig, f"Top {top} values of {col}", height=400)


def chart_correlation(df: pd.DataFrame) -> go.Figure:
    corr = df[NUMERIC].corr().round(2)
    fig = go.Figure(go.Heatmap(z=corr.values, x=corr.columns, y=corr.index, zmin=-1, zmax=1,
                               colorscale=DIVERGING, text=corr.values, texttemplate="%{text}"))
    return style(fig, "Correlation between numeric columns", height=460)


def explore_raw(df: pd.DataFrame) -> dict:
    """Run Step 2: all problems plus all charts."""
    return {
        "problems": find_problems(df),
        "figures": {
            "missing": chart_missing(df),
            "target_labels": chart_target_labels(df),
            "numeric_histograms": chart_numeric_histograms(df),
            "outliers": chart_outliers(df),
            "workclass": chart_top_categories(df, "workclass"),
            "occupation": chart_top_categories(df, "occupation"),
            "native_country": chart_top_categories(df, "native_country"),
            "correlation": chart_correlation(df),
        },
    }
