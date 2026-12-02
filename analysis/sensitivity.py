"""How forgiving is a shot? Sensitivity of where a draw stops to the throw and to the model.

1. Local sensitivities of a draw to the tee: metres of error per unit of speed and aim error.
2. Execution noise: Monte Carlo of a tee draw with Gaussian release errors in speed
   and aim, for a few noise levels (scenarios; we have no direct measurement of
   elite release variability, so these are stated assumptions).
3. Model uncertainty: the same shot under calibrated parameters drawn from their
   sampling distribution (calibrate.py), to compare with execution noise.

Run from the repo root after calibrate.py:
    analysis/.venv/Scripts/python analysis/sensitivity.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import Circle

sys.path.insert(0, str(Path(__file__).parent))
from engine import Engine  # noqa: E402

HERE = Path(__file__).parent
FIG, OUT = HERE / "figures", HERE / "results"
RNG = np.random.default_rng(7)
FT = 0.3048
HOUSE = [(6 * FT, "#2f6fb3"), (4 * FT, "#ffffff"), (2 * FT, "#c8414a"), (0.5 * FT, "#ffffff")]
STONE_R = 0.914 / (2 * np.pi)
N_MC = 600

plt.rcParams.update({"figure.dpi": 150, "font.size": 9, "axes.spines.top": False, "axes.spines.right": False})
INK, BLUE, GREY = "#1e293b", "#2f6fb3", "#94a3b8"

# Release-error scenarios (1 sd): relative speed error, aim error in degrees.
SCENARIOS = {"tight": (0.005, 0.05), "moderate": (0.01, 0.1), "loose": (0.02, 0.2)}


def draw_house(ax) -> None:
    for r, c in HOUSE:
        ax.add_patch(Circle((0, 0), r, facecolor=c, edgecolor="none", alpha=0.35, zorder=0))
    ax.axhline(0, color=GREY, lw=0.5, zorder=0)
    ax.axvline(0, color=GREY, lw=0.5, zorder=0)
    ax.set_aspect("equal")


def rest_positions(eng: Engine, shots: list[dict], params_list: list[dict]) -> np.ndarray:
    reqs = [{"op": "stats", "shot": s, "params": p} for s, p in zip(shots, params_list)]
    out = eng.batch(reqs)
    return np.array([[o["restX"] if o["restX"] is not None else np.nan, o["restY"] if o["restY"] is not None else np.nan] for o in out])


def main() -> None:
    cal = json.loads((OUT / "calibration.json").read_text())
    champ = cal["stage_b"]["engine_params"]
    results: dict = {}

    with Engine() as eng:
        v0 = eng.speed_to_stop(0.0, params=champ)
        base = eng.stats({"speed": v0, "angle": 0, "turn": "cw"}, params=champ)
        # Aim so the stone curls onto the button.
        aim = -np.arctan(base["curl"] / (0 - (-28.346)))
        shot = {"speed": v0, "angle": float(aim), "turn": "cw"}
        center = eng.stats(shot, params=champ)
        results["tee_draw"] = {"speed": v0, "aim_deg": float(np.degrees(aim)), "rest": [center["restX"], center["restY"]]}

        # 1. Local sensitivities (central differences).
        dv, da = 0.005, np.radians(0.05)
        p_v = rest_positions(eng, [{**shot, "speed": v0 + dv}, {**shot, "speed": v0 - dv}], [champ] * 2)
        p_a = rest_positions(eng, [{**shot, "angle": aim + da}, {**shot, "angle": aim - da}], [champ] * 2)
        d_dv = (p_v[0] - p_v[1]) / (2 * dv)  # m per (m/s)
        d_da = (p_a[0] - p_a[1]) / (2 * np.degrees(da))  # m per degree
        results["local"] = {
            "length_per_1pct_speed_m": float(d_dv[1] * v0 * 0.01),
            "line_per_1pct_speed_m": float(d_dv[0] * v0 * 0.01),
            "line_per_0.1deg_aim_m": float(d_da[0] * 0.1),
            "length_per_0.1deg_aim_m": float(d_da[1] * 0.1),
        }
        print("Local sensitivities:", {k: round(v, 3) for k, v in results["local"].items()})

        # 2. Execution noise scenarios.
        results["execution"] = {}
        mc = {}
        for name, (sv, sa) in SCENARIOS.items():
            speeds = v0 * (1 + sv * RNG.standard_normal(N_MC))
            aims = aim + np.radians(sa) * RNG.standard_normal(N_MC)
            shots = [{"speed": float(s), "angle": float(a), "turn": "cw"} for s, a in zip(speeds, aims)]
            pos = rest_positions(eng, shots, [champ] * N_MC)
            mc[name] = pos
            d = np.hypot(pos[:, 0], pos[:, 1])
            ok = ~np.isnan(d)
            results["execution"][name] = {
                "speed_sd_pct": sv * 100,
                "aim_sd_deg": sa,
                "p_in_house": float(np.mean(ok & (d <= 6 * FT + STONE_R))),
                "p_in_four_foot": float(np.mean(ok & (d <= 2 * FT + STONE_R))),
                "p_out_of_play": float(np.mean(~ok)),
                "sd_length_m": float(np.nanstd(pos[:, 1])),
                "sd_line_m": float(np.nanstd(pos[:, 0])),
            }
            print(f"  {name}: {results['execution'][name]}")

        # 3. Model (parameter) uncertainty, same shot, perfect execution.
        cov_mk = np.array(cal["stage_b"]["cov_log_mu_log_k"])
        cov_pb = np.array(cal["stage_b"]["cov_phi_beta"])
        z = RNG.multivariate_normal([np.log(champ["mu"]), np.log(champ["curlK"])], cov_mk, size=N_MC)
        w = RNG.multivariate_normal([champ["frictionExponent"], champ["curlExponent"]], cov_pb, size=N_MC)
        plist = [{**champ, "mu": float(np.exp(a)), "curlK": float(np.exp(b)), "frictionExponent": float(c), "curlExponent": float(d)}
                 for (a, b), (c, d) in zip(z, w)]
        pos_model = rest_positions(eng, [shot] * N_MC, plist)
        results["model_uncertainty"] = {
            "sd_length_m": float(np.nanstd(pos_model[:, 1])),
            "sd_line_m": float(np.nanstd(pos_model[:, 0])),
            "p_out_of_play": float(np.mean(np.isnan(pos_model[:, 0]))),
        }
        print("Model uncertainty:", results["model_uncertainty"])

        # 3b. Same, but the thrower adjusts weight to the ice: on each sampled ice, throw
        # the speed that reaches the tee line (as curlers do by timing stones). What's
        # left is uncertainty in the curl, which the skip would still have to read.
        n_adj = 200
        speeds = [eng.speed_to_stop(0.0, params=p) for p in plist[:n_adj]]
        pos_adj = rest_positions(eng, [{**shot, "speed": float(s)} for s in speeds], plist[:n_adj])
        results["model_uncertainty_weight_adjusted"] = {
            "n": n_adj,
            "sd_length_m": float(np.nanstd(pos_adj[:, 1])),
            "sd_line_m": float(np.nanstd(pos_adj[:, 0])),
            "p_out_of_play": float(np.mean(np.isnan(pos_adj[:, 0]))),
        }
        print("Model uncertainty, weight adjusted to the ice:", results["model_uncertainty_weight_adjusted"])

        # Sweep curves for the figure.
        sweep_v = np.linspace(v0 * 0.95, v0 * 1.05, 41)
        sv_pos = rest_positions(eng, [{**shot, "speed": float(s)} for s in sweep_v], [champ] * len(sweep_v))
        sweep_a = np.radians(np.linspace(np.degrees(aim) - 0.5, np.degrees(aim) + 0.5, 41))
        sa_pos = rest_positions(eng, [{**shot, "angle": float(a)} for a in sweep_a], [champ] * len(sweep_a))

    (OUT / "sensitivity.json").write_text(json.dumps(results, indent=2))

    # Figure 1: sweeps.
    fig, ax = plt.subplots(1, 2, figsize=(7.2, 2.7))
    ax[0].plot((sweep_v / v0 - 1) * 100, sv_pos[:, 1], color=BLUE, lw=1.5)
    ax[0].axhspan(-6 * FT, 6 * FT, color=BLUE, alpha=0.08, lw=0)
    ax[0].set(xlabel="Speed error (%)", ylabel="Stops at (m past tee)", title="Length vs. speed")
    ax[1].plot(np.degrees(sweep_a - aim), sa_pos[:, 0], color=BLUE, lw=1.5)
    ax[1].axhspan(-6 * FT, 6 * FT, color=BLUE, alpha=0.08, lw=0)
    ax[1].set(xlabel="Aim error (degrees)", ylabel="Stops at (m across)", title="Line vs. aim")
    for a in ax:
        a.title.set_fontsize(9)
    fig.suptitle("How a draw to the button responds to release errors (shaded: the house)", fontsize=10)
    fig.tight_layout()
    fig.savefig(FIG / "sensitivity_sweeps.png")
    plt.close(fig)

    # Figure 2: dispersion, execution vs model.
    fig, axes = plt.subplots(1, 5, figsize=(10.0, 3.0), sharey=True)
    panels = [(f"Execution: {n}\n±{s[0]*100:g}% speed, ±{s[1]:g}°", mc[n]) for n, s in SCENARIOS.items()]
    panels.append(("Model uncertainty\n(same throw)", pos_model))
    panels.append(("Model uncertainty, weight\nadjusted to the ice", pos_adj))
    for a, (title, pos) in zip(axes, panels):
        draw_house(a)
        a.scatter(pos[:, 0], pos[:, 1], s=3, color=INK, alpha=0.35, lw=0)
        a.set(xlim=(-2.4, 2.4), ylim=(-3.5, 3.0), title=title)
        a.title.set_fontsize(8)
    axes[0].set_ylabel("m from tee (down the sheet)")
    fig.suptitle(f"Where {N_MC} draws to the button stop", fontsize=10)
    fig.tight_layout()
    fig.savefig(FIG / "sensitivity_dispersion.png")
    plt.close(fig)
    print("Wrote results/sensitivity.json and figures.")


if __name__ == "__main__":
    main()
