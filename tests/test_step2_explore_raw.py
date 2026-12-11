from src.charts import to_json
from src.step2_explore_raw import explore_raw, missing_counts


def test_missing_counts_question_marks(raw_df):
    m = missing_counts(raw_df)
    assert m["workclass"] > 0
    assert m["age"] == 0


def test_finds_known_problems(raw_df):
    names = {p["problem"] for p in explore_raw(raw_df)["problems"]}
    for expected in ["Missing values hidden as \"?\"", "Extra spaces in text values",
                     "Inconsistent target labels", "Duplicate rows",
                     "Capped value in capital_gain", "Class imbalance"]:
        assert expected in names


def test_duplicate_count(raw_df):
    dup = next(p for p in explore_raw(raw_df)["problems"] if p["problem"] == "Duplicate rows")
    assert dup["count"] >= 20  # 15 + 5 planted copies


def test_does_not_change_data(raw_df):
    before = raw_df.copy()
    explore_raw(raw_df)
    assert raw_df.equals(before)


def test_figures_serialize(raw_df):
    for fig in explore_raw(raw_df)["figures"].values():
        assert "data" in to_json(fig)
