import pytest

from src.step7_predict import example, form_options, predict


def defaults(raw_df, cleaned):
    opts = form_options(raw_df, cleaned[0], cleaned[2])
    return {f["name"]: f["default"] for f in opts["fields"]}, opts


def test_form_has_every_field(raw_df, cleaned):
    form, opts = defaults(raw_df, cleaned)
    assert len(opts["fields"]) == 12
    country = next(f for f in opts["fields"] if f["name"] == "native_country")
    assert country["choices"][-1] == "Other"


def test_predict_gives_probability_and_reasons(raw_df, cleaned, trained_quick):
    form, _ = defaults(raw_df, cleaned)
    out = predict(trained_quick["models"], form, cleaned[2])["predictions"]
    assert {p["key"] for p in out} == {"logreg", "rf"}
    for p in out:
        assert 0 <= p["probability"] <= 1
        assert p["label"] == (">50K" if p["probability"] >= 0.5 else "<=50K")
    assert next(p for p in out if p["key"] == "logreg")["reasons"]


def test_bad_input_is_rejected(raw_df, cleaned, trained_quick):
    form, _ = defaults(raw_df, cleaned)
    with pytest.raises(ValueError):
        predict(trained_quick["models"], {**form, "age": 200}, cleaned[2])
    with pytest.raises(ValueError):
        predict(trained_quick["models"], {**form, "education": "PhD in magic"}, cleaned[2])


def test_example_round_trips(cleaned, trained_quick):
    ex = example(trained_quick, cleaned[2], seed=0)
    assert ex["actual"] in {"<=50K", ">50K"}
    assert predict(trained_quick["models"], ex["form"], cleaned[2])["predictions"]
