"""Step 4: Visualization after preprocessing.

Compares the clean table with the raw one, then looks for patterns: who earns
more than $50K? The charts here use the cleaned data from Step 3.
"""
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from src.charts import ACCENT, AFTER, BEFORE, CLASS_COLORS, DIVERGING, NEUTRAL, style
from src.step2_explore_raw import DATA_COLUMNS, missing_counts
from src.step3_clean import CleaningParams, NUMERIC

AGE_BINS = [16, 25, 35, 45, 55, 65, 100]
AGE_LABELS = ["17-25", "26-35", "36-45", "46-55", "56-65", "66+"]


def compare(raw: pd.DataFrame, clean_df: pd.DataFrame, params: CleaningParams) -> list[dict]:
    """Before/after numbers for the main data quality checks.

    Duplicates are compared on full records (all original columns). After
    cleaning drops fnlwgt and education, different people can share the same
    answers, and those rows are not duplicates.
    """
    raw_labels = raw["income"].astype(str).str.strip().nunique()
    return [
        {"check": "Rows", "before": int(len(raw)), "after": int(len(clean_df))},
        {"check": "Missing values", "before": int(missing_counts(raw).sum()),
         "after": int(clean_df.isna().sum().sum())},
        {"check": "Duplicate rows", "before": int(raw.duplicated(subset=DATA_COLUMNS).sum()),
         "after": int(params.duplicates_left)},
        {"check": "Target labels", "before": int(raw_labels),
         "after": int(clean_df["income"].nunique())},
        {"check": "Columns", "before": int(len(DATA_COLUMNS)), "after": int(clean_df.shape[1])},
    ]


def _income_rate(df: pd.DataFrame, by: pd.Series) -> pd.DataFrame:
    g = df.groupby(by, observed=True)["income"].agg(["mean", "size"])
    return g.rename(columns={"mean": "rate", "size": "rows"})


# ---------- charts ----------

def chart_before_after(rows: list[dict]) -> go.Figure:
    checks = [r for r in rows if r["check"] in ("Missing values", "Duplicate rows")]
    names = [r["check"] for r in checks]
    fig = go.Figure([
        go.Bar(name="Before", x=names, y=[r["before"] for r in checks], marker_color=BEFORE,
               text=[f"{r['before']:,}" for r in checks], textposition="outside"),
        go.Bar(name="After", x=names, y=[r["after"] for r in checks], marker_color=AFTER,
               text=[f"{r['after']:,}" for r in checks], textposition="outside"),
    ])
    fig.update_layout(barmode="group")
    return style(fig, "Missing values and duplicates, before and after cleaning")


def chart_target_balance(clean_df: pd.DataFrame) -> go.Figure:
    counts = clean_df["income"].map({0: "<=50K", 1: ">50K"}).value_counts()
    fig = go.Figure(go.Pie(labels=counts.index, values=counts.values, hole=0.6, sort=False,
                           marker={"colors": [CLASS_COLORS[k] for k in counts.index]},
                           textinfo="label+percent"))
    fig.update_layout(showlegend=False)
    return style(fig, "Target after cleaning: 2 classes")


def chart_skew_fix(raw: pd.DataFrame, clean_df: pd.DataFrame) -> go.Figure:
    fig = make_subplots(rows=1, cols=2, subplot_titles=[
        "capital_gain before (non-zero values)", "capital_gain after log(1 + x)"])
    fig.add_trace(go.Histogram(x=raw.loc[raw["capital_gain"] > 0, "capital_gain"], nbinsx=40,
                               marker_color=BEFORE, showlegend=False), row=1, col=1)
    fig.add_trace(go.Histogram(x=clean_df.loc[clean_df["capital_gain"] > 0, "capital_gain"],
                               nbinsx=40, marker_color=AFTER, showlegend=False), row=1, col=2)
    return style(fig, "Skew before and after the log transform", height=400)


def chart_hours(raw: pd.DataFrame, clean_df: pd.DataFrame) -> go.Figure:
    fig = go.Figure([
        go.Box(y=raw["hours_per_week"], name="Before", marker_color=BEFORE),
        go.Box(y=clean_df["hours_per_week"], name="After", marker_color=AFTER),
    ])
    fig.update_layout(showlegend=False)
    return style(fig, "hours_per_week before and after capping", height=400)


def chart_rate(rate: pd.DataFrame, title: str, horizontal: bool = False) -> go.Figure:
    pct = (rate["rate"] * 100).round(1)
    # The group with the highest share gets the ink color, the rest stay neutral
    colors = [ACCENT if v == pct.max() else NEUTRAL for v in pct]
    hover = "%{customdata:,} people<br>%{" + ("x" if horizontal else "y") + ":.1f}% earn >50K<extra></extra>"
    if horizontal:
        bar = go.Bar(x=pct, y=rate.index.astype(str), orientation="h", marker_color=colors,
                     customdata=rate["rows"], hovertemplate=hover)
    else:
        bar = go.Bar(x=rate.index.astype(str), y=pct, marker_color=colors,
                     customdata=rate["rows"], hovertemplate=hover)
    fig = go.Figure(bar)
    if horizontal:
        fig.update_xaxes(title_text="% earning >50K")
    else:
        fig.update_yaxes(title_text="% earning >50K")
    return style(fig, title, height=420 if horizontal else 380)


def chart_correlation(clean_df: pd.DataFrame) -> go.Figure:
    cols = [c for c in NUMERIC] + ["income"]
    data = clean_df[cols].copy()
    data["sex_male"] = (clean_df["sex"] == "Male").astype(int)
    data["married"] = clean_df["marital_status"].str.startswith("Married-civ").astype(int)
    corr = data.corr().round(2)
    fig = go.Figure(go.Heatmap(z=corr.values, x=corr.columns, y=corr.index, zmin=-1, zmax=1,
                               colorscale=DIVERGING,
                               text=corr.values, texttemplate="%{text}"))
    return style(fig, "Correlation after encoding (including the target)", height=520)


def insights(clean_df: pd.DataFrame, rates: dict) -> list[str]:
    overall = clean_df["income"].mean()
    occ = rates["occupation"]
    edu = rates["education"]
    sex = rates["sex"]
    age = rates["age"]
    notes = [
        f"Overall, {overall:.1%} of people earn more than $50K.",
        f"Education makes a big difference: {edu['rate'].iloc[-1]:.0%} of people with "
        f"{edu.index[-1]} earn more than $50K, against {edu['rate'].iloc[0]:.0%} with {edu.index[0]}.",
        f"By occupation, {occ.index[-1]} has the highest share ({occ['rate'].iloc[-1]:.0%}) "
        f"and {occ.index[0]} the lowest ({occ['rate'].iloc[0]:.0%}).",
        f"By age, the {age['rate'].idxmax()} group has the highest share "
        f"({age['rate'].max():.0%}) and the {age['rate'].idxmin()} group the lowest "
        f"({age['rate'].min():.0%}).",
    ]
    if {"Male", "Female"} <= set(sex.index):
        notes.append(f"By sex, {sex.loc['Male', 'rate']:.0%} of men and "
                     f"{sex.loc['Female', 'rate']:.0%} of women earn more than $50K. "
                     "A model can learn a gap like this, so Step 6 checks its results by group.")
    corr = clean_df[NUMERIC + ["income"]].corr()["income"].drop("income").abs().sort_values()
    notes.append(f"Among numeric columns, {corr.index[-1]} is most related to income "
                 f"(correlation {clean_df[[corr.index[-1], 'income']].corr().iloc[0, 1]:.2f}).")
    return notes


def explore_clean(raw: pd.DataFrame, clean_df: pd.DataFrame, params: CleaningParams) -> dict:
    """Run Step 4: before/after comparison, income patterns and insights."""
    rows = compare(raw, clean_df, params)
    edu_names = clean_df["education_num"].map(
        lambda n: params.education_names.get(int(n), str(n)))
    order = sorted(params.education_names)  # education_num order
    edu_rate = _income_rate(clean_df, edu_names)
    edu_rate = edu_rate.reindex([params.education_names[n] for n in order if
                                 params.education_names[n] in edu_rate.index])
    rates = {
        "education": edu_rate,
        "occupation": _income_rate(clean_df, clean_df["occupation"]).sort_values("rate"),
        "sex": _income_rate(clean_df, clean_df["sex"]),
        "age": _income_rate(clean_df, pd.cut(clean_df["age"], AGE_BINS, labels=AGE_LABELS)),
    }
    return {
        "comparison": rows,
        "insights": insights(clean_df, rates),
        "figures": {
            "before_after": chart_before_after(rows),
            "target_balance": chart_target_balance(clean_df),
            "skew_fix": chart_skew_fix(raw, clean_df),
            "hours": chart_hours(raw, clean_df),
            "by_education": chart_rate(rates["education"], "Share earning >50K by education"),
            "by_occupation": chart_rate(rates["occupation"], "Share earning >50K by occupation",
                                        horizontal=True),
            "by_sex": chart_rate(rates["sex"], "Share earning >50K by sex"),
            "by_age": chart_rate(rates["age"], "Share earning >50K by age group"),
            "correlation": chart_correlation(clean_df),
        },
    }
