from src.charts import to_json
from src.step3_clean import clean
from src.step4_explore_clean import explore_clean


def test_explore_clean(raw_df):
    df, _, params = clean(raw_df)
    out = explore_clean(raw_df, df, params)
    checks = {r["check"]: r for r in out["comparison"]}
    assert checks["Missing values"]["after"] == 0
    assert checks["Duplicate rows"]["after"] == 0
    assert checks["Target labels"]["after"] == 2
    assert len(out["insights"]) >= 5
    for fig in out["figures"].values():
        assert "data" in to_json(fig)
