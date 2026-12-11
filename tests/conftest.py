"""Shared test fixtures: a folder of made-up raw files in the UCI format."""
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

from make_sample_data import make_sample  # noqa: E402


@pytest.fixture(scope="session")
def raw_dir(tmp_path_factory):
    folder = tmp_path_factory.mktemp("raw")
    make_sample(folder)
    return folder


@pytest.fixture(scope="session")
def raw_df(raw_dir):
    from src.step1_load import load_raw
    return load_raw(raw_dir)
