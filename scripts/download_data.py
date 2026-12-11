"""Download the raw Adult (Census Income) files from the UCI repository.

Run once from the project folder:

    uv run python scripts/download_data.py

The files are saved unchanged into data/raw/. Dataset license: CC BY 4.0
(Becker, B. & Kohavi, R. (1996). Adult. UCI Machine Learning Repository).
"""
import sys
import urllib.request
from pathlib import Path

BASE_URL = "https://archive.ics.uci.edu/ml/machine-learning-databases/adult/"
FILES = ["adult.data", "adult.test", "adult.names"]
RAW_DIR = Path(__file__).resolve().parent.parent / "data" / "raw"


def main() -> int:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        target = RAW_DIR / name
        if target.exists() and target.stat().st_size > 0:
            print(f"Already there: {target.name}")
            continue
        print(f"Downloading {name} ...")
        try:
            urllib.request.urlretrieve(BASE_URL + name, target)
        except Exception as error:  # network problems, blocked site, etc.
            print(f"Could not download {name}: {error}")
            return 1
        print(f"  saved {target.stat().st_size:,} bytes")
    print("Done. The raw files are in data/raw/.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
