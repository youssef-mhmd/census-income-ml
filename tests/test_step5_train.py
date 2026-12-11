import joblib
import pytest

from src.step5_train import chart_cv_results, chart_overfit, save_models, train_models


def test_split_is_stratified_and_unseen(trained_quick):
    split = trained_quick["split"]
    assert split["train_rows"] + split["test_rows"] == len(trained_quick["X_train"]) + len(trained_quick["X_test"])
    assert abs(split["train_positive_share"] - split["test_positive_share"]) < 0.01
    # no row index is in both parts
    assert not set(trained_quick["X_train"].index) & set(trained_quick["X_test"].index)


def test_both_models_trained(trained_quick):
    assert set(trained_quick["models"]) == {"logreg", "rf"}
    for pipeline in trained_quick["models"].values():
        probs = pipeline.predict_proba(trained_quick["X_test"])[:, 1]
        assert ((probs >= 0) & (probs <= 1)).all()


def test_grid_search_keeps_the_best(cleaned):
    trained = train_models(cleaned[0], models=("logreg",), tune=True, cv=3)
    rows = trained["cv_tables"]["logreg"]
    best = [r for r in rows if r["best"]]
    assert len(rows) == 3 and len(best) == 1
    assert best[0]["cv_f1"] == max(r["cv_f1"] for r in rows)
    assert trained["summary"][0]["cv_f1"] == pytest.approx(best[0]["cv_f1"])
    assert chart_cv_results(trained) is not None and chart_overfit(trained) is not None


def test_unknown_model_rejected(cleaned):
    with pytest.raises(ValueError):
        train_models(cleaned[0], models=("svm",), tune=False)


def test_saved_model_can_predict(trained_quick, cleaned, tmp_path):
    paths = save_models(trained_quick, cleaned[2], tmp_path)
    bundle = joblib.load(paths[0])
    assert {"pipeline", "params", "name"} <= set(bundle)
    assert len(bundle["pipeline"].predict(trained_quick["X_test"].head(3))) == 3
