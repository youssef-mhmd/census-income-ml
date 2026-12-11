"""Download the raw Adult (Census Income) files from the UCI repository.

The web app does this by itself the first time it starts, so this script is
only needed if you want the files without starting the app:

    uv run python scripts/download_data.py

The files are saved unchanged into data/raw/.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.config import RAW_DIR  # noqa: E402
from src.download import ensure_raw_data  # noqa: E402

if __name__ == "__main__":
    ok = ensure_raw_data(RAW_DIR, include_names=True)
    print("Done. The raw files are in data/raw/." if ok else "The raw files are still missing.")
    sys.exit(0 if ok else 1)
