# analysis/

Python analysis for calibration, validation and the paper's figures. The physics is not reimplemented here. [engine.py](engine.py) runs the TypeScript engine through `node cli/src/serve.ts` and talks to it over JSON lines.

## Setup (once)

Requires Python 3.11+ and Node 22.6+, with `npm install` already run at the repo root.

```sh
py -3.12 -m venv analysis/.venv            # macOS/Linux: python3 -m venv analysis/.venv
analysis/.venv/Scripts/python -m pip install -r analysis/requirements.txt
```

## Run (from the repo root)

```sh
analysis/.venv/Scripts/python analysis/calibrate.py     # ~30 s -> results/calibration.json, figures/calibration_*.png
analysis/.venv/Scripts/python analysis/sensitivity.py   # ~1 min -> results/sensitivity.json, figures/sensitivity_*.png
analysis/.venv/Scripts/python analysis/curlit.py        # downloads data/ on first run -> results/curlit_shot_types.csv, app/src/data/position-density.json
analysis/.venv/Scripts/python analysis/landscape.py     # ~1 min -> results/landscape.json, figures/landscape.png
analysis/.venv/Scripts/python analysis/optimizer.py     # ~2 min, after landscape.py -> results/optimizer.json, figures/optimizer_best_vs_safest.png
analysis/.venv/Scripts/python analysis/experiments.py   # ~30 min on 12 workers, resumable -> data/experiments/ (raw, gitignored)
analysis/.venv/Scripts/python analysis/experiments_report.py  # -> results/experiments*.{json,csv}, figures/experiments_*.png
```

On Windows, set `PYTHONIOENCODING=utf-8` if the console fails to print Greek letters.

## Files

| File                                           | What                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| [CALIBRATION.md](CALIBRATION.md)               | Write-up of the calibration, validation and sensitivity results (draft paper section) |
| [EXPERIMENTS.md](EXPERIMENTS.md)               | Batch experiments on real game situations (draft paper section)                       |
| [OPTIMIZER.md](OPTIMIZER.md)                   | The optimizer, and best vs. safest shots (draft paper section)                        |
| [GOALS.md](GOALS.md)                           | Goals as loss functions, and what their landscapes look like (draft paper section)    |
| [references.py](references.py)                 | Every reference value used, with its source and assigned uncertainty                  |
| [jensen.py](jensen.py)                         | Jensen & Shegelski's trajectory forms, used as estimators                             |
| [calibrate.py](calibrate.py)                   | Stage A (shape), Stage B (championship level), validation                             |
| [sensitivity.py](sensitivity.py)               | Release-error and parameter-uncertainty analysis                                      |
| [experiments.py](experiments.py)               | Runs the batch experiments on ~1,000 real situations, in parallel                     |
| [experiments_report.py](experiments_report.py) | Tables, bootstrap CIs and figures from the batch experiments                          |
| [optimizer.py](optimizer.py)                   | Optimizer vs. dense grid; best vs. safest shot under release error                    |
| [landscape.py](landscape.py)                   | Loss over speed × aim for a draw, takeout, guard and raise                            |
| [curlit.py](curlit.py)                         | Loader and summary of the CurlIT shot data (CSAS 2026)                                |
| [engine.py](engine.py)                         | Python bridge to the TypeScript engine                                                |

The CurlIT data has no redistribution license, so `data/` is gitignored. Only aggregate summaries are committed, including the binned stone-position counts the app's "Randomize" samples from (`app/src/data/position-density.json`).

After re-running `calibrate.py`, copy the championship values into `DEFAULT_PARAMS` in [engine/src/physics.ts](../engine/src/physics.ts).
