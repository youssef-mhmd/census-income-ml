"""The first-start download: only missing files are fetched, and a failed
download never leaves a half-written file behind."""
from src import download


def test_present_files_are_not_downloaded(raw_dir, monkeypatch):
    calls = []
    monkeypatch.setattr(download.urllib.request, "urlretrieve", lambda url, path: calls.append(url))
    assert download.ensure_raw_data(raw_dir, log=lambda m: None) is True
    assert calls == []


def test_missing_files_are_downloaded(tmp_path, monkeypatch):
    def fake(url, path):
        path.write_text("data\n")
    monkeypatch.setattr(download.urllib.request, "urlretrieve", fake)
    assert download.ensure_raw_data(tmp_path, log=lambda m: None) is True
    assert sorted(p.name for p in tmp_path.iterdir()) == ["adult.data", "adult.test"]


def test_failed_download_leaves_nothing(tmp_path, monkeypatch):
    def fail(url, path):
        path.write_text("half")
        raise OSError("no internet")
    monkeypatch.setattr(download.urllib.request, "urlretrieve", fail)
    assert download.ensure_raw_data(tmp_path, log=lambda m: None) is False
    assert list(tmp_path.iterdir()) == []
