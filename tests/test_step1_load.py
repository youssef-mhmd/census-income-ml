import pytest

from src.config import COLUMNS
from src.step1_load import RawDataMissing, load_raw, summarize


def test_combines_both_files(raw_df):
    # 1500 + 15 duplicates in adult.data, 700 + 5 in adult.test
    assert len(raw_df) == 1515 + 705
    assert set(raw_df["source"]) == {"adult.data", "adult.test"}


def test_skips_junk_first_line_of_test_file(raw_df):
    test_rows = raw_df[raw_df["source"] == "adult.test"]
    assert not test_rows["age"].astype(str).str.contains("Cross").any()


def test_keeps_raw_problems(raw_df):
    # Leading spaces and "?" are still there; nothing was cleaned.
    assert raw_df["workclass"].str.startswith(" ").all()
    assert (raw_df["workclass"].str.strip() == "?").any()
    assert raw_df["income"].str.strip().nunique() == 4


def test_columns(raw_df):
    assert list(raw_df.columns) == COLUMNS + ["source"]


def test_missing_files_give_clear_error(tmp_path):
    with pytest.raises(RawDataMissing):
        load_raw(tmp_path)


def test_summary(raw_df):
    s = summarize(raw_df)
    assert s["rows"] == len(raw_df)
    assert len(s["head"]) == 10


def test_every_column_has_a_meaning(raw_df):
    from src.step1_load import summarize
    assert all(d["meaning"] for d in summarize(raw_df)["dtypes"])
