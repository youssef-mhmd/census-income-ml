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

# What each column means, shown on the Step 1 page.
COLUMN_INFO = {
    "age": "Age in years",
    "workclass": "Type of employer, such as Private or Local-gov",
    "fnlwgt": "Census sampling weight: how many people this row stands for, not a trait of the person",
    "education": "Highest education, as a name",
    "education_num": "Highest education, as a number from 1 to 16",
    "marital_status": "Marital status",
    "occupation": "Kind of job",
    "relationship": "Role in the household, such as Husband or Own-child",
    "race": "Race, as recorded by the census",
    "sex": "Sex, as recorded by the census",
    "capital_gain": "Income from selling investments, in dollars",
    "capital_loss": "Losses from selling investments, in dollars",
    "hours_per_week": "Usual hours worked per week",
    "native_country": "Country of birth",
    "income": "The target: <=50K or >50K a year",
    "source": "Added by us: which file the row came from",
}

TARGET = "income"
RANDOM_STATE = 42
