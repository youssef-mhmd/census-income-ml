"""Run Steps 1 to 6 without the web app and write docs/results.md.

    uv run python scripts/run_all.py            # tuned, same as the app's default
    uv run python scripts/run_all.py --quick    # default settings, no grid search

Useful for checking the numbers in the report and for a teammate who wants the
results without opening the browser.
"""
import argparse
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src import config  # noqa: E402
from src.step1_load import load_raw  # noqa: E402
from src.step3_clean import clean, save_clean  # noqa: E402
from src.step5_train import save_models, train_models  # noqa: E402
from src.step6_evaluate import METRICS, evaluate, write_results_md  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--quick", action="store_true", help="skip the grid search")
    parser.add_argument("--out", default=str(ROOT / "docs" / "results.md"))
    args = parser.parse_args()

    start = time.perf_counter()
    raw = load_raw(config.RAW_DIR)
    print(f"Step 1: loaded {len(raw):,} rows")
    df, report, params = clean(raw)
    save_clean(df, config.PROCESSED_DIR)
    print(f"Step 3: {len(report)} cleaning actions, {len(df):,} rows left")
    trained = train_models(df, tune=not args.quick)
    save_models(trained, params, config.MODELS_DIR)
    for s in trained["summary"]:
        print(f"Step 5: {s['name']} ({s['settings']}) in {s['seconds']}s")
    result = evaluate(trained)
    print("Step 6: test-set scores")
    for r in [result["baseline"]] + result["results"]:
        print(f"  {r['name']:<28}" + "  ".join(f"{label} {r[k]:.3f}" for k, label in METRICS))
    path = write_results_md(result, trained, Path(args.out))
    print(f"Wrote {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path} "
          f"in {time.perf_counter() - start:.0f}s")


if __name__ == "__main__":
    main()
