"""Step 1: Load the uncleaned dataset.

Reads the two raw UCI files exactly as they are and stacks them into one
table. Nothing is cleaned here: every problem must still be visible in Step 2.
"""
from pathlib import Path

import pandas as pd

from src.config import COLUMN_INFO, COLUMNS, RAW_DIR


class RawDataMissing(FileNotFoundError):
    """Raised when the raw files have not been downloaded yet."""


def load_raw(raw_dir: Path = RAW_DIR) -> pd.DataFrame:
    """Load adult.data and adult.test into one raw DataFrame.

    - header=None: the files have no header row, so we pass the column names.
    - adult.test starts with a junk line ("|1x3 Cross validator"), so we skip it.
    - We do NOT strip spaces or convert "?" to missing. That is Step 3's job.
    - A "source" column records which file each row came from, because the
      two files write the target labels differently.
    """
    raw_dir = Path(raw_dir)
    train_path = raw_dir / "adult.data"
    test_path = raw_dir / "adult.test"
    missing = [p.name for p in (train_path, test_path) if not p.exists()]
    if missing:
        raise RawDataMissing(
            "Missing raw file(s): " + ", ".join(missing)
            + ". Run: uv run python scripts/download_data.py"
        )

    train = pd.read_csv(train_path, header=None, names=COLUMNS)
    test = pd.read_csv(test_path, header=None, names=COLUMNS, skiprows=1)
    train["source"] = "adult.data"
    test["source"] = "adult.test"
    return pd.concat([train, test], ignore_index=True)


def summarize(df: pd.DataFrame, n_rows: int = 10) -> dict:
    """A quick description of the table for the UI and the report."""
    return {
        "rows": int(len(df)),
        "columns": int(df.shape[1]),
        "rows_per_file": {k: int(v) for k, v in df["source"].value_counts().items()},
        "dtypes": [
            {"column": col, "dtype": str(dtype), "meaning": COLUMN_INFO.get(col, "")}
            for col, dtype in df.dtypes.items()
        ],
        "head": df.head(n_rows).astype(str).to_dict(orient="records"),
    }
