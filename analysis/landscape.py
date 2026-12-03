"""Loss landscapes: how each goal's loss varies over the shot (speed x aim), per turn.

For four representative situations (a draw to the button, a takeout, a center
guard and a raise) we evaluate the goal's loss on a grid of hog-line speeds and
aim angles, for both turns, on championship ice. This tells us:

  * what the Phase 5 optimizer is up against: whether the loss is smooth, how
    many separate local minima it has, and whether a coarse grid can find the
    basin of the true optimum;
  * how forgiving each shot is: the size of the region of (speed, aim) that
    succeeds, and the "margin" of the most central successful shot, i.e. how
    far the release can be off (in units of 1% speed and 0.1 degree of aim)
    before the shot fails. Phase 5's robust mode optimizes for that directly.

Run from the repo root (about 2 minutes):
    analysis/.venv/Scripts/python analysis/landscape.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
from engine import Engine  # noqa: E402

HERE = Path(__file__).parent
FIG, OUT = HERE / "figures", HERE / "results"
plt.rcParams.update({"figure.dpi": 150, "font.size": 8, "axes.spines.top": False, "axes.spines.right": False})

N_SPEED, N_AIM = 61, 81
AIMS_DEG = np.linspace(-4, 4, N_AIM)  # 0.1 degree steps
CHUNK = 600


def stone(id_: str, team: str, x: float, y: float) -> dict:
    return {"id": id_, "team": team, "pos": {"x": x, "y": y}, "vel": {"x": 0, "y": 0}, "omega": 0}


SCENARIOS = {
    "draw": {
        "title": "Draw to the button",
        "state": {"stones": []},
        "goal": {"terms": [{"kind": "drawTo", "target": {"x": 0, "y": 0}}]},
        "speeds": (1.86, 2.04),
    },
    "takeout": {
        "title": "Take out a stone in the 4-foot",
        "state": {"stones": [stone("y1", "yellow", -0.4, 0.4)]},
        "goal": {"terms": [{"kind": "remove", "id": "y1"}]},
        "speeds": (2.0, 3.6),
    },
    "guard": {
        "title": "Center guard",
        "state": {"stones": []},
        "goal": {"terms": [{"kind": "inRegion", "region": {"xMin": -0.45, "xMax": 0.45, "yMin": -5.5, "yMax": -2.2}}]},
        "speeds": (1.66, 1.92),
    },
    "raise": {
        "title": "Raise a guard to the button",
        "state": {"stones": [stone("r1", "red", 0.3, -3.0)]},
        "goal": {"terms": [{"kind": "moveTo", "id": "r1", "target": {"x": 0, "y": 0}}]},
        "speeds": (1.75, 2.6),
    },
}


def grid(eng: Engine, sc: dict, turn: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    speeds = np.linspace(*sc["speeds"], N_SPEED)
    reqs = [
        {"op": "evaluate", "goal": sc["goal"], "state": sc["state"], "team": "red",
         "shot": {"speed": float(v), "angle": float(np.radians(a)), "turn": turn}}
        for v in speeds for a in AIMS_DEG
    ]
    out = []
    for i in range(0, len(reqs), CHUNK):
        out += eng.batch(reqs[i:i + CHUNK])
    loss = np.array([o["loss"] for o in out]).reshape(N_SPEED, N_AIM)
    ok = np.array([o["success"] for o in out]).reshape(N_SPEED, N_AIM)
    return speeds, loss, ok


def summarize(speeds: np.ndarray, loss: np.ndarray, ok: np.ndarray) -> dict:
    dv = speeds[1] - speeds[0]
    da = AIMS_DEG[1] - AIMS_DEG[0]
    i, j = np.unravel_index(np.argmin(loss), loss.shape)

    # Local minima a local search could get stuck in: strict minima of the loss over
    # the 8-neighbourhood with loss below 1 m. Above that the shot has missed or left play,
    # where the loss is a penalty whose small ripples (the removal point is resolved
    # only to the time step) are not real basins. Zero-loss plateaus count once.
    filt = ndimage.minimum_filter(loss, size=3, mode="nearest")
    unique = ndimage.generic_filter(loss, lambda w: np.sum(w == w[4]), size=3, mode="nearest") == 1
    plateau = ndimage.label(loss == 0)[1]
    strict = int(np.sum((loss == filt) & (loss > 0) & (loss < 1) & unique))

    # Margin: distance from each successful cell to the nearest failure, in units where
    # 1% of speed and 0.1 degree of aim are both 1. The best cell is the most robust shot.
    margin = ndimage.distance_transform_edt(ok, sampling=(dv / (0.01 * speeds.mean()), da / 0.1)) if ok.any() else np.zeros_like(loss)
    mi, mj = np.unravel_index(np.argmax(margin), margin.shape)
    _, n_regions = ndimage.label(ok)
    return {
        "best_loss": float(loss[i, j]),
        "best_shot": {"speed": float(speeds[i]), "aim_deg": float(AIMS_DEG[j])},
        "success_cells": int(ok.sum()),
        "success_area_pct_x_tenth_deg": float(ok.sum() * (dv / (0.01 * speeds.mean())) * (da / 0.1)),
        "success_regions": int(n_regions),
        "strict_local_minima": strict,
        "zero_loss_plateaus": int(plateau),
        "most_robust_shot": {"speed": float(speeds[mi]), "aim_deg": float(AIMS_DEG[mj]), "margin": float(margin[mi, mj])},
    }


def main() -> None:
    results: dict = {}
    grids: dict = {}
    with Engine() as eng:
        for key, sc in SCENARIOS.items():
            for turn in ("cw", "ccw"):
                speeds, loss, ok = grid(eng, sc, turn)
                grids[key, turn] = (speeds, loss, ok)
                results.setdefault(key, {})[turn] = s = summarize(speeds, loss, ok)
                print(f"{key:8s} {turn:3s}  best {s['best_loss']:.3f} at {s['best_shot']}  "
                      f"success cells {s['success_cells']:4d} in {s['success_regions']} region(s)  "
                      f"local minima {s['strict_local_minima']}  margin {s['most_robust_shot']['margin']:.2f}")

    OUT.mkdir(exist_ok=True)
    (OUT / "landscape.json").write_text(json.dumps({"grid": {"n_speed": N_SPEED, "aim_deg": [-4, 4, N_AIM]}, **results}, indent=2))

    fig, axes = plt.subplots(len(SCENARIOS), 2, figsize=(7.0, 2.1 * len(SCENARIOS)), sharex=True)
    for r, (key, sc) in enumerate(SCENARIOS.items()):
        for c, turn in enumerate(("cw", "ccw")):
            ax = axes[r, c]
            speeds, loss, ok = grids[key, turn]
            im = ax.pcolormesh(AIMS_DEG, speeds, np.log10(loss + 0.01), cmap="viridis_r", vmin=-2, vmax=1.2, shading="nearest", rasterized=True)
            if ok.any():
                ax.contour(AIMS_DEG, speeds, ok.astype(float), levels=[0.5], colors="#ef4444", linewidths=1.0)
            m = results[key][turn]["most_robust_shot"]
            if m["margin"] > 0:
                ax.plot(m["aim_deg"], m["speed"], marker="+", color="white", ms=7, mew=1.2)
            ax.set_title(f"{sc['title']} · {'clockwise' if turn == 'cw' else 'counter-clockwise'}", fontsize=8)
            if c == 0:
                ax.set_ylabel("Hog-line speed (m/s)")
            if r == len(SCENARIOS) - 1:
                ax.set_xlabel("Aim (degrees, + = right)")
    cb = fig.colorbar(im, ax=axes, shrink=0.5, pad=0.02)
    cb.set_label("log10(loss + 0.01)")
    fig.suptitle("Loss over the shot (red outline: success; +: most robust successful shot)", fontsize=9)
    fig.savefig(FIG / "landscape.png", bbox_inches="tight")
    plt.close(fig)
    print("Wrote results/landscape.json and figures/landscape.png")


if __name__ == "__main__":
    main()
