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
    assert r.status_code == 200 and "Census Income ML" in r.text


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
    ec = client.get("/api/explore/clean").json()
    assert ec["insights"] and "before_after" in ec["figures"]
