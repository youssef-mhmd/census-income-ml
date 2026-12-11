"""Download the raw Adult (Census Income) files from the UCI repository.

Used in two places:
- the web app calls ensure_raw_data() when it starts, so the data is ready
  without a manual step (it only downloads the first time);
- scripts/download_data.py calls it from the command line.

The files are saved unchanged into data/raw/. Dataset license: CC BY 4.0
(Becker, B. & Kohavi, R. (1996). Adult. UCI Machine Learning Repository).
"""
import urllib.request
from pathlib import Path

BASE_URL = "https://archive.ics.uci.edu/ml/machine-learning-databases/adult/"
FILES = ["adult.data", "adult.test", "adult.names"]
NEEDED = ["adult.data", "adult.test"]  # adult.names is only the description


def raw_files_present(raw_dir: Path) -> bool:
    return all((raw_dir / f).exists() and (raw_dir / f).stat().st_size > 0 for f in NEEDED)


def ensure_raw_data(raw_dir: Path, log=print, include_names: bool = False) -> bool:
    """Download any missing raw file. Returns True when the needed files are there.

    The app only fetches the two data files. The command-line script also
    fetches adult.names, the text file that describes the columns."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    for name in (FILES if include_names else NEEDED):
        target = raw_dir / name
        if target.exists() and target.stat().st_size > 0:
            continue
        log(f"Downloading {name} from UCI ...")
        partial = target.with_suffix(target.suffix + ".part")
        try:
            urllib.request.urlretrieve(BASE_URL + name, partial)
            partial.replace(target)  # only a complete file gets the real name
        except Exception as error:  # no internet, blocked site, etc.
            partial.unlink(missing_ok=True)
            log(f"Could not download {name}: {error}")
            if name in NEEDED:
                return False
            continue
        log(f"  saved {target.stat().st_size:,} bytes")
    return raw_files_present(raw_dir)
