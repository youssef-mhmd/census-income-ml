"""Shared settings: file paths and column names used by every step."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
PROCESSED_DIR = ROOT / "data" / "processed"
MODELS_DIR = ROOT / "models"

RAW_FILES = ["adult.data", "adult.test"]

# The raw files have no header row, so we name the columns ourselves.
# UCI writes them with hyphens (education-num); we use underscores so they
# are valid Python names.
COLUMNS = [
    "age",
    "workclass",
    "fnlwgt",
    "education",
    "education_num",
    "marital_status",
    "occupation",
    "relationship",
    "race",
    "sex",
    "capital_gain",
    "capital_loss",
    "hours_per_week",
    "native_country",
    "income",
]

TARGET = "income"
RANDOM_STATE = 42
