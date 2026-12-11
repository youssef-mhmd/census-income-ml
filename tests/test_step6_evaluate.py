from src.step6_evaluate import evaluate, readable_feature, write_results_md


def test_scores_and_baseline(trained_quick):
    ev = evaluate(trained_quick)
    assert {r["key"] for r in ev["results"]} == {"logreg", "rf"}
    for r in ev["results"]:
        for k in ["accuracy", "precision", "recall", "f1", "roc_auc"]:
            assert 0 <= r[k] <= 1
        assert r["f1"] > ev["baseline"]["f1"]  # a model must beat always guessing one class
    assert ev["baseline"]["recall"] == 0
    assert ev["best"] in {"logreg", "rf"}


def test_confusion_matrix_adds_up(trained_quick):
    ev = evaluate(trained_quick)
    for cm in ev["confusion"].values():
        assert sum(sum(row) for row in cm) == ev["test_rows"]


def test_figures_groups_and_discussion(trained_quick):
    ev = evaluate(trained_quick)
    assert {"metrics", "roc", "threshold", "groups", "cm_logreg", "cm_rf", "importance", "coefficients"} <= set(ev["figures"])
    assert {g["column"] for g in ev["groups"]} <= {"sex", "race"}
    assert len(ev["discussion"]) >= 5


def test_readable_feature_names():
    assert readable_feature("categorical__marital_status_Never-married") == "marital_status = Never-married"
    assert readable_feature("numeric__age") == "age"


def test_results_markdown(trained_quick, tmp_path):
    path = write_results_md(evaluate(trained_quick), trained_quick, tmp_path / "results.md")
    text = path.read_text()
    assert "## Test-set scores" in text and "Random Forest" in text and "## Discussion" in text
