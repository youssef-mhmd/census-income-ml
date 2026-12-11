import pytest

from src.step3_clean import (FEATURES, TARGET, build_preprocessor, clean, prepare_input,
                             split_data)


@pytest.fixture(scope="module")
def cleaned(raw_df):
    return clean(raw_df)


def test_no_missing_values(cleaned):
    df, _, _ = cleaned
    assert not df.isna().any().any()


def test_target_is_binary(cleaned):
    df, _, _ = cleaned
    assert set(df[TARGET].unique()) == {0, 1}


def test_no_spaces_or_question_marks(cleaned):
    df, _, _ = cleaned
    for col in ["workclass", "occupation", "native_country", "sex"]:
        assert not df[col].str.startswith(" ").any()
        assert not (df[col] == "?").any()


def test_columns(cleaned):
    df, _, _ = cleaned
    assert list(df.columns) == FEATURES + [TARGET]
    assert "education" not in df and "fnlwgt" not in df


def test_report_counts(cleaned, raw_df):
    _, report, _ = cleaned
    dup = next(a for a in report if a["action"] == "Removed duplicate rows")
    assert dup["changed"] >= 20


def test_hours_capped(cleaned, raw_df):
    df, _, params = cleaned
    assert df["hours_per_week"].max() <= params.hours_high
    assert df["hours_per_week"].min() >= params.hours_low


def test_raw_not_changed(raw_df):
    before = raw_df.copy()
    clean(raw_df)
    assert raw_df.equals(before)


def test_drop_strategy(raw_df):
    df, _, _ = clean(raw_df, missing_strategy="drop")
    assert not df.isna().any().any()
    assert len(df) < len(clean(raw_df)[0])


def test_prepare_input_matches_features(cleaned):
    _, _, params = cleaned
    row = prepare_input({"age": 40, "workclass": " ?", "education_num": 13,
                         "marital_status": "Married-civ-spouse", "occupation": "Sales",
                         "relationship": "Husband", "race": "White", "sex": "Male",
                         "capital_gain": 99999, "capital_loss": 0, "hours_per_week": 120,
                         "native_country": "Atlantis"}, params)
    assert list(row.columns) == FEATURES
    assert row.loc[0, "workclass"] == params.fill_values["workclass"]
    assert row.loc[0, "native_country"] == "Other"
    assert row.loc[0, "capital_gain_capped"] == 1
    assert row.loc[0, "hours_per_week"] == params.hours_high


def test_split_is_stratified(cleaned):
    df, _, _ = cleaned
    X_train, X_test, y_train, y_test = split_data(df)
    assert abs(y_train.mean() - y_test.mean()) < 0.02
    assert len(X_test) == pytest.approx(0.2 * len(df), abs=1)


def test_preprocessor_fits_on_train_only(cleaned):
    df, _, _ = cleaned
    X_train, X_test, *_ = split_data(df)
    pre = build_preprocessor().fit(X_train)
    assert pre.transform(X_test).shape[0] == len(X_test)


def test_compare_strategies(raw_df):
    from src.step3_clean import compare_strategies
    fill, drop = compare_strategies(raw_df)
    assert (fill["strategy"], drop["strategy"]) == ("mode", "drop")
    assert drop["rows_after"] < fill["rows_after"]  # dropping loses people
    assert fill["rows_after"] + fill["rows_lost"] == len(raw_df)
    assert 0 < fill["positive_share"] < 1
