"""Make small, made-up files in the exact format of the UCI Adult files.

These rows are random and NOT real census data. They exist only so the tests
(and a quick demo without internet) can run the whole pipeline. They copy the
real files' problems on purpose: no header, a space after every comma, '?' for
missing values, duplicate rows, a junk first line in the test file, and test
labels that end with a full stop.
"""
import random
from pathlib import Path

WORKCLASS = ["Private", "Self-emp-not-inc", "Self-emp-inc", "Federal-gov",
             "Local-gov", "State-gov", "Without-pay"]
EDUCATION = [("Bachelors", 13), ("HS-grad", 9), ("Some-college", 10),
             ("Masters", 14), ("Doctorate", 16), ("11th", 7), ("Assoc-voc", 11)]
MARITAL = ["Married-civ-spouse", "Never-married", "Divorced", "Separated", "Widowed"]
OCCUPATION = ["Tech-support", "Craft-repair", "Other-service", "Sales",
              "Exec-managerial", "Prof-specialty", "Adm-clerical", "Transport-moving"]
RELATIONSHIP = ["Husband", "Wife", "Own-child", "Not-in-family", "Unmarried"]
RACE = ["White", "Black", "Asian-Pac-Islander", "Amer-Indian-Eskimo", "Other"]
SEX = ["Male", "Female"]
COUNTRY = ["United-States"] * 30 + ["Mexico", "Philippines", "Germany", "India",
                                    "Canada", "Holand-Netherlands"]


def _row(rng: random.Random, test_file: bool) -> str:
    age = rng.randint(17, 90)
    edu, edu_num = rng.choice(EDUCATION)
    hours = rng.choice([40] * 6 + [rng.randint(1, 99), 99])
    gain = rng.choice([0] * 20 + [rng.randint(1000, 20000), 99999])
    loss = rng.choice([0] * 25 + [rng.randint(500, 3000)])
    workclass = "?" if rng.random() < 0.06 else rng.choice(WORKCLASS)
    occupation = "?" if (workclass == "?" or rng.random() < 0.01) else rng.choice(OCCUPATION)
    country = "?" if rng.random() < 0.02 else rng.choice(COUNTRY)
    score = edu_num + (hours - 40) / 10 + (5 if gain > 5000 else 0) + rng.gauss(0, 3)
    label = ">50K" if score > 13 else "<=50K"
    if test_file:
        label += "."
    values = [age, workclass, rng.randint(20000, 900000), edu, edu_num,
              rng.choice(MARITAL), occupation, rng.choice(RELATIONSHIP),
              rng.choice(RACE), rng.choice(SEX), gain, loss, hours, country, label]
    return ", ".join(str(v) for v in values)


def make_sample(folder: Path, n_train: int = 1500, n_test: int = 700, seed: int = 0) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    train = [_row(rng, False) for _ in range(n_train)]
    train += train[:15]  # exact duplicates, like the real file
    test = [_row(rng, True) for _ in range(n_test)]
    test += test[:5]
    (folder / "adult.data").write_text("\n".join(train) + "\n\n")
    (folder / "adult.test").write_text("|1x3 Cross validator\n" + "\n".join(test) + "\n")


if __name__ == "__main__":
    import sys
    make_sample(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("sample_data"))
