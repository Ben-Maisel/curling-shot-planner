"""Best vs. safest: does optimizing for release error pick better shots?

For each test situation we run the optimizer twice:
  * "best": the shot that is best for a perfect throw (noise = null);
  * "safest": the robust optimum, which minimizes expected loss under release
    error (1% speed, 0.1 degree aim, 1 s.d.) and ranks shots by success probability.
Both shots are then checked with an independent Monte Carlo (fresh i.i.d. Gaussian
release errors, not the optimizer's lattice), at the noise level the optimizer
assumed and at twice that.

We also check that the optimizer's perfect-throw loss is at least as good as the
best point of the dense 61 x 81 grids of landscape.py.

Run from the repo root after landscape.py (about 2 minutes):
    analysis/.venv/Scripts/python analysis/optimizer.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from engine import Engine  # noqa: E402
from landscape import SCENARIOS as LANDSCAPE, stone  # noqa: E402

HERE = Path(__file__).parent
FIG, OUT = HERE / "figures", HERE / "results"
plt.rcParams.update({"figure.dpi": 150, "font.size": 8, "axes.spines.top": False, "axes.spines.right": False})
RNG = np.random.default_rng(11)
N_MC = 1000
NOISE = {"assumed (1%, 0.1°)": (0.01, 0.1), "doubled (2%, 0.2°)": (0.02, 0.2)}

# The app's demo position (app/src/App.tsx): red to throw.
DEMO = {"stones": [
    stone("r1", "red", 0.25, 0.35), stone("r2", "red", -0.9, -0.6), stone("r3", "red", 0.3, -3.2),
    stone("y1", "yellow", -0.15, -0.55), stone("y2", "yellow", 1.1, 1.0), stone("y3", "yellow", -0.6, -4.1),
]}

SCENARIOS = {k: {"title": v["title"], "state": v["state"], "goal": v["goal"]} for k, v in LANDSCAPE.items()}
SCENARIOS |= {
    "demo_takeout": {"title": "Demo: take out yellow shot stone", "state": DEMO,
                     "goal": {"terms": [{"kind": "remove", "id": "y1"}]}},
    "demo_hit_stay": {"title": "Demo: hit and stay on it", "state": DEMO,
                      "goal": {"terms": [{"kind": "remove", "id": "y1"},
                                         {"kind": "drawTo", "target": {"x": -0.15, "y": -0.55}, "tolerance": 0.6, "weight": 0.3}]}},
    "demo_raise": {"title": "Demo: raise red guard to the button", "state": DEMO,
                   "goal": {"terms": [{"kind": "moveTo", "id": "r3", "target": {"x": 0, "y": 0}}]}},
    "demo_lie2": {"title": "Demo: lie two", "state": DEMO,
                  "goal": {"terms": [{"kind": "score", "team": "red", "points": 2}]}},
}


def monte_carlo(eng: Engine, sc: dict, shot: dict, sv: float, sa_deg: float) -> dict:
    zs, za = RNG.standard_normal((2, N_MC))
    reqs = [{"op": "evaluate", "goal": sc["goal"], "state": sc["state"], "team": "red",
             "shot": {**shot, "speed": shot["speed"] * (1 + sv * a), "angle": shot["angle"] + np.radians(sa_deg) * b}}
            for a, b in zip(zs, za)]
    out = []
    for i in range(0, len(reqs), 500):
        out += eng.batch(reqs[i:i + 500])
    ok = np.array([o["success"] for o in out], dtype=float)
    p = ok.mean()
    return {"p": float(p), "se": float(np.sqrt(p * (1 - p) / N_MC)), "mean_loss": float(np.mean([o["loss"] for o in out]))}


def describe(c: dict) -> dict:
    s = c["shot"]
    return {"turn": s["turn"], "speed": s["speed"], "aim_deg": float(np.degrees(s["angle"])), "weight": c["weight"],
            "loss": c["loss"], "lattice_p": c.get("robust", {}).get("successProbability")}


def main() -> None:
    landscape = json.loads((OUT / "landscape.json").read_text())
    results: dict = {}
    with Engine() as eng:
        for key, sc in SCENARIOS.items():
            best = eng.optimize(sc["goal"], sc["state"], options={"noise": None})
            safe = eng.optimize(sc["goal"], sc["state"])
            b, s = best["candidates"][0], safe["candidates"][0]
            r = {"title": sc["title"], "best": describe(b), "safest": describe(s),
                 "best_ms": best["elapsedMs"], "safest_ms": safe["elapsedMs"],
                 "best_sims": best["simulations"], "safest_sims": safe["simulations"], "mc": {}}
            for label, (sv, sa) in NOISE.items():
                r["mc"][label] = {"best": monte_carlo(eng, sc, b["shot"], sv, sa), "safest": monte_carlo(eng, sc, s["shot"], sv, sa)}
            if key in landscape:
                r["grid_best_loss"] = min(landscape[key][t]["best_loss"] for t in ("cw", "ccw"))
            results[key] = r
            m = r["mc"]["assumed (1%, 0.1°)"]
            print(f"{key:14s} best {b['shot']['turn']:3s} {b['shot']['speed']:.2f} m/s {np.degrees(b['shot']['angle']):+.2f}°  "
                  f"P={m['best']['p']:.2f}   safest {s['shot']['turn']:3s} {s['shot']['speed']:.2f} m/s "
                  f"{np.degrees(s['shot']['angle']):+.2f}°  P={m['safest']['p']:.2f}   "
                  f"({safe['elapsedMs'] / 1000:.1f} s single-process)"
                  + (f"   loss {b['loss']:.4f} vs grid {r['grid_best_loss']:.4f}" if "grid_best_loss" in r else ""))

    (OUT / "optimizer.json").write_text(json.dumps(results, indent=2))

    keys = list(results)
    fig, axes = plt.subplots(1, len(NOISE), figsize=(7.4, 3.2), sharey=True)
    y = np.arange(len(keys))
    for ax, label in zip(axes, NOISE):
        for off, which, color in ((-0.18, "best", "#94a3b8"), (0.18, "safest", "#2f6fb3")):
            p = [results[k]["mc"][label][which]["p"] * 100 for k in keys]
            se = [results[k]["mc"][label][which]["se"] * 100 for k in keys]
            ax.barh(y + off, p, height=0.34, xerr=se, color=color, label=f"{which} shot", error_kw={"lw": 0.6})
        ax.set(xlim=(0, 100), xlabel="Success rate (%)", title=f"Release error {label}")
        ax.title.set_fontsize(8)
    axes[0].set_yticks(y, [results[k]["title"] for k in keys])
    axes[0].invert_yaxis()
    handles, labels = axes[0].get_legend_handles_labels()
    fig.legend(handles, ["best shot for a perfect throw", "robust optimum (safest)"], loc="lower center", ncol=2, fontsize=7, frameon=False)
    fig.suptitle(f"Success rate of each shot under release error ({N_MC:,} simulated throws each)", fontsize=9)
    fig.tight_layout(rect=(0, 0.06, 1, 1))
    fig.savefig(FIG / "optimizer_best_vs_safest.png")
    plt.close(fig)
    print("Wrote results/optimizer.json and figures/optimizer_best_vs_safest.png")


if __name__ == "__main__":
    main()
