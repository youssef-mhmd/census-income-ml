import pytest
from fastapi.testclient import TestClient

from src import config


@pytest.fixture(scope="module")
def client(raw_dir, tmp_path_factory):
    mp = pytest.MonkeyPatch()
    mp.setattr(config, "RAW_DIR", raw_dir)
    mp.setattr(config, "PROCESSED_DIR", tmp_path_factory.mktemp("processed"))
    mp.setattr(config, "MODELS_DIR", tmp_path_factory.mktemp("models"))
    from app.main import app
    yield TestClient(app)
    mp.undo()


def test_home_page(client):
    r = client.get("/")
    assert r.status_code == 200 and "Census income" in r.text


def test_step_order_enforced(client):
    assert client.get("/api/explore/raw").status_code == 409


def test_steps_1_to_3(client):
    assert client.get("/api/status").json()["raw_files_present"]
    load = client.post("/api/load").json()
    assert load["rows"] == 2220
    raw = client.get("/api/explore/raw").json()
    assert raw["problems"] and "missing" in raw["figures"]
    cl = client.post("/api/clean", json={"missing_strategy": "mode"}).json()
    assert cl["rows_after"] < cl["rows_before"]
    done = client.get("/api/status").json()["done"]
    assert done["load"] and done["explore_raw"] and done["clean"]
    assert [c["strategy"] for c in cl["comparison"]] == ["mode", "drop"]
    csv = client.get("/api/clean/download")
    assert csv.status_code == 200 and csv.text.startswith("age,")
    ec = client.get("/api/explore/clean").json()
    assert ec["insights"] and "before_after" in ec["figures"]


def test_steps_5_to_7(client):
    # runs after test_steps_1_to_3, so the data is already clean
    assert client.get("/api/evaluate").status_code == 409
    bad = client.post("/api/train", json={"models": ["svm"], "tune": False})
    assert bad.status_code == 400
    tr = client.post("/api/train", json={"models": ["logreg", "rf"], "tune": False}).json()
    assert tr["split"]["test_rows"] > 0 and len(tr["summary"]) == 2
    assert tr["saved"] == ["models/logreg.joblib", "models/rf.joblib"]
    ev = client.get("/api/evaluate").json()
    assert ev["best"] in {"logreg", "rf"} and "roc" in ev["figures"]
    opts = client.get("/api/predict/options").json()
    form = {f["name"]: f["default"] for f in opts["fields"]}
    pr = client.post("/api/predict", json={"record": form}).json()
    assert len(pr["predictions"]) == 2
    assert client.post("/api/predict", json={"record": {**form, "age": -1}}).status_code == 400
    ex = client.get("/api/predict/example").json()
    assert ex["actual"] in {"<=50K", ">50K"}
    done = client.get("/api/status").json()["done"]
    assert done["train"] and done["evaluate"] and done["predict"]


def test_cleaning_again_resets_training(client):
    client.post("/api/clean", json={"missing_strategy": "drop"})
    done = client.get("/api/status").json()["done"]
    assert done["clean"] and not done["train"] and not done["evaluate"]
    assert client.get("/api/predict/options").status_code == 409


def test_data_is_loaded_when_the_app_starts(raw_dir, monkeypatch):
    # The startup step: the files are already there, so nothing is downloaded
    # and Step 1 runs straight away.
    from app import main
    monkeypatch.setattr(config, "RAW_DIR", raw_dir)
    for key in main.STATE:
        monkeypatch.setitem(main.STATE, key, None)
    assert main.autoload() is True
    c = TestClient(main.app)
    assert c.get("/api/status").json()["done"]["load"]
    assert c.get("/api/load").json()["rows"] == 2220
    assert c.get("/api/status").json()["facts"]["rows_loaded"] == 2220
    assert c.get("/api/clean").status_code == 409  # not cleaned yet


def test_start_up_run_makes_every_step_ready(client):
    # what the app does in the background when it starts, after Step 1
    import threading
    from app.main import PREPARE, prepare_all
    client.post("/api/load")
    prepare_all()
    st = client.get("/api/status").json()
    assert all(st["done"].values()), st["done"]
    assert st["preparing"] is None and st["prepare_error"] is None
    last = client.get("/api/predict/last").json()
    assert last["actual"] in {"<=50K", ">50K"} and len(last["result"]["predictions"]) == 2
    # while it runs, the page cannot start a step that would clash with it
    PREPARE.update(step=5, thread=threading.Thread(target=lambda: None))
    try:
        assert client.post("/api/clean", json={"missing_strategy": "mode"}).status_code == 409
        assert client.get("/api/status").json()["preparing"] == 5
    finally:
        PREPARE.update(step=None, thread=None)
