"""Calibrate the physics model against published measurements, then validate it.

Stage A (shape, club ice): indirect inference on one fully tracked draw from
  Jensen & Shegelski (2004). We simulate a draw, summarize the simulated
  trajectory with the same curve fits they used (jensen.py), and solve for the
  parameters that reproduce their summary statistics:
      moments  (tF, yF, λy, xF, λx)
      params   (v0, log μ, φ, log k, β)
  Exactly identified (5 equations, 5 unknowns); standard errors by the delta
  method, Cov(θ) = (JᵀJ)⁻¹ with J the Jacobian of σ-normalized residuals.

Stage B (level, championship ice): keep the shape exponents (φ, β) and solve for
  (log μ, log k) so that a draw to the tee has a ~15 s hog-to-hog time (Beijing
  2022) and ~1.2 m of curl (Nyberg et al. 2013). Uncertainty in (φ, β) from
  Stage A is propagated by re-solving Stage B on draws from its sampling
  distribution and combining with the law of total variance.

Validation: quantities never used in fitting (takeout interval times, release
  speeds, mean deceleration, friction curves, rotations, split-time sensitivity,
  the measured head-on collision).

Run from the repo root:  analysis/.venv/Scripts/python analysis/calibrate.py
Writes analysis/results/calibration.json and figures to analysis/figures/.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).parent))
from engine import Engine  # noqa: E402
from jensen import fit_x, fit_y, x_curve, y_curve  # noqa: E402
from references import CHAMPIONSHIP, JENSEN_DRAW, RESTITUTION, SOURCES, VALIDATION  # noqa: E402

HERE = Path(__file__).parent
FIG = HERE / "figures"
OUT = HERE / "results"
FIG.mkdir(exist_ok=True)
OUT.mkdir(exist_ok=True)

RNG = np.random.default_rng(20261202)
SPIN_A = 1.3  # rad/s; gives ~2.7 turns over Jensen's draw (checked in validation)
DT_A = 0.002  # fine step: moments must be smooth for finite-difference Jacobians
DT_B = 0.005
N_PROPAGATE = 25

plt.rcParams.update({"figure.dpi": 150, "font.size": 9, "axes.spines.top": False, "axes.spines.right": False})
INK, BLUE, RED, GREY = "#1e293b", "#2f6fb3", "#c8414a", "#94a3b8"


# ---------------------------------------------------------------- Stage A
A_NAMES = ["v0", "log_mu", "phi", "log_k", "beta"]
A_MOMENTS = ["t_F", "y_F", "lambda_y", "x_F", "lambda_x"]


def a_params(theta: np.ndarray) -> dict:
    _, log_mu, phi, log_k, beta = theta
    return {"mu": float(np.exp(log_mu)), "frictionExponent": float(phi), "curlK": float(np.exp(log_k)), "curlExponent": float(beta)}


def a_moments(eng: Engine, theta: np.ndarray) -> tuple[np.ndarray, dict]:
    shot = {"speed": float(theta[0]), "angle": 0, "turn": "cw", "spinRate": SPIN_A}
    tr = eng.call({"op": "trajectory", "shot": shot, "params": a_params(theta), "interval": 0.05, "dt": DT_A})
    t, x, y = (np.asarray(tr[k]) for k in ("t", "x", "y"))
    t_f = tr["duration"]
    y_f, lam_y = fit_y(t, y, t_f)
    _, lam_x = fit_x(t, x, t_f)
    m = np.array([t_f, y[-1], lam_y, x[-1], lam_x])
    return m, tr


def stage_a(eng: Engine) -> dict:
    target = np.array([JENSEN_DRAW[k].value for k in A_MOMENTS])
    sd = np.array([JENSEN_DRAW[k].sd for k in A_MOMENTS])

    def resid(theta: np.ndarray) -> np.ndarray:
        return (a_moments(eng, theta)[0] - target) / sd

    theta0 = np.array([2.0, np.log(0.0085), -0.12, np.log(0.005), 0.65])
    lo = [1.5, np.log(0.003), -1.0, np.log(1e-4), 0.0]
    hi = [2.6, np.log(0.03), 0.5, np.log(0.1), 1.8]
    fit = least_squares(resid, theta0, bounds=(lo, hi), diff_step=1e-3, x_scale=[0.05, 0.05, 0.05, 0.1, 0.05])
    cov = np.linalg.inv(fit.jac.T @ fit.jac)
    moments, tr = a_moments(eng, fit.x)
    return {"theta": fit.x, "cov": cov, "moments": moments, "target": target, "sd": sd, "traj": tr, "cost": float(fit.cost), "nfev": fit.nfev}


# ---------------------------------------------------------------- Stage B
def b_params(log_mu: float, log_k: float, phi: float, beta: float) -> dict:
    return {
        "mu": float(np.exp(log_mu)),
        "curlK": float(np.exp(log_k)),
        "frictionExponent": float(phi),
        "curlExponent": float(beta),
        "restitution": float(RESTITUTION),
    }


def tee_draw(eng: Engine, params: dict, dt: float = DT_B) -> tuple[float, dict]:
    v = eng.call({"op": "speedToStop", "targetY": 0.0, "params": params, "dt": dt})["speed"]
    s = eng.call({"op": "stats", "shot": {"speed": v, "angle": 0, "turn": "cw"}, "params": params, "dt": dt})
    return v, s


def stage_b(eng: Engine, phi: float, beta: float, start: tuple[float, float]) -> dict:
    target = np.array([CHAMPIONSHIP["draw_hog_to_hog"].value, CHAMPIONSHIP["draw_curl"].value])
    sd = np.array([CHAMPIONSHIP["draw_hog_to_hog"].sd, CHAMPIONSHIP["draw_curl"].sd])

    def resid(z: np.ndarray) -> np.ndarray:
        _, s = tee_draw(eng, b_params(z[0], z[1], phi, beta))
        return (np.array([s["hogToHog"], s["curl"]]) - target) / sd

    fit = least_squares(resid, np.asarray(start), diff_step=1e-3, x_scale=[0.05, 0.1])
    cov = np.linalg.inv(fit.jac.T @ fit.jac)
    return {"z": fit.x, "cov": cov, "resid": fit.fun}


# ---------------------------------------------------------------- helpers
def se_table(names: list[str], theta: np.ndarray, cov: np.ndarray) -> dict:
    """Reports parameters on their natural scale (log params exponentiated, delta method)."""
    out = {}
    for i, n in enumerate(names):
        val, se = float(theta[i]), float(np.sqrt(cov[i, i]))
        if n.startswith("log_"):
            out[n[4:]] = {"value": float(np.exp(val)), "se": float(np.exp(val) * se)}
        else:
            out[n] = {"value": val, "se": se}
    return out


def corr(cov: np.ndarray) -> np.ndarray:
    d = np.sqrt(np.diag(cov))
    return cov / np.outer(d, d)


def mu_at(p: dict, v: np.ndarray) -> np.ndarray:
    return p["mu"] * np.maximum(v, 0.05) ** p["frictionExponent"]


def curl_at(p: dict, v: np.ndarray, eps: float = 0.1) -> np.ndarray:
    return p["curlK"] / (v + eps) ** p["curlExponent"]


# ---------------------------------------------------------------- validation
def validate(eng: Engine, p: dict) -> dict:
    v_draw, s_draw = tee_draw(eng, p, dt=0.002)
    out: dict = {"tee_draw": {"hog_speed": v_draw, **s_draw}}

    # Mean deceleration of the tee draw, as a constant-deceleration model would report it.
    out["mean_deceleration"] = v_draw / s_draw["duration"]

    # Interval-time chart: hog-to-hog time vs where the stone ends up.
    speeds = np.round(np.arange(1.55, 4.01, 0.01), 3)
    stats = eng.batch([{"op": "stats", "shot": {"speed": float(v), "angle": 0, "turn": "cw"}, "params": p, "dt": DT_B} for v in speeds])
    chart = [{"speed": float(v), **s} for v, s in zip(speeds, stats)]
    out["chart"] = chart

    # Slowest speed whose stone leaves play past the back line: the lightest takeout weight.
    backline = next(c for c in chart if c["removed"] == "back")
    out["back_line_weight"] = {"speed": backline["speed"], "hogToHog": backline["hogToHog"]}
    in_band = [c for c in chart if c["hogToHog"] and 6.5 <= c["hogToHog"] <= 12.0]
    out["takeout_band"] = {
        "speeds": [in_band[0]["speed"], in_band[-1]["speed"]] if in_band else None,
        "all_leave_play": all(c["removed"] == "back" for c in in_band),
        "fastest_hog_to_hog": min(c["hogToHog"] for c in chart if c["hogToHog"]),
    }

    # Split-time sensitivity: a split is ~ the time from back line to hog line during
    # the delivery (27 ft = 8.23 m), approximately distance / release speed.
    d_split = 27 * 0.3048
    split = d_split / v_draw
    v_slow = d_split / (split + 0.1)
    s_slow = eng.stats({"speed": float(v_slow), "angle": 0, "turn": "cw"}, params=p)
    out["split_sensitivity_ft"] = (0.0 - s_slow["restY"]) / 0.3048 if s_slow["restY"] is not None else None
    out["split_time_for_tee_draw"] = split

    # The measured head-on collision (Leung et al. 2026): shooter 2.74 m/s into a stationary stone.
    e = p["restitution"]
    v_in = VALIDATION["collision_v_in"].value
    shooter, target = v_in * (1 - e) / 2, v_in * (1 + e) / 2
    out["collision"] = {"shooter_after": shooter, "target_after": target, "energy_loss": 1 - (shooter**2 + target**2) / v_in**2}

    # Rotations for the default delivered spin.
    out["rotations_default_spin"] = s_draw["rotations"]

    # Friction law vs. direct measurements.
    out["mu_at_2ms"] = float(mu_at(p, np.array([2.0]))[0])
    out["mu_at_05ms"] = float(mu_at(p, np.array([0.5]))[0])
    return out


# ---------------------------------------------------------------- figures
def fig_stage_a(a: dict, phase2: dict) -> None:
    t_f = JENSEN_DRAW["t_F"].value
    t = np.linspace(0, t_f, 200)
    fig, ax = plt.subplots(1, 2, figsize=(7.2, 2.8))
    tr = a["traj"]
    ax[0].plot(t, y_curve(t, 25.5, 1.897, t_f), color=INK, lw=2.5, alpha=0.25, label="Jensen & Shegelski (2004), Eq. 7 fit")
    ax[0].plot(tr["t"], tr["y"], color=BLUE, lw=1.2, label="Calibrated model")
    ax[0].plot(phase2["t"], phase2["y"], color=GREY, lw=1, ls="--", label="Constant friction (Phase 2)")
    ax[0].set(xlabel="Time since release (s)", ylabel="Distance down the sheet (m)")
    ax[0].legend(frameon=False, fontsize=7, loc="lower right")

    ax[1].fill_between(t, x_curve(t, 5.5e-3, 1.897, t_f), x_curve(t, 4.6e-3, 1.43, t_f), color=INK, alpha=0.15, lw=0, label="Jensen & Shegelski fits (λ = 1.43–1.90)")
    ax[1].plot(tr["t"], tr["x"], color=BLUE, lw=1.2, label="Calibrated model")
    ax[1].plot(phase2["t"], phase2["x"], color=GREY, lw=1, ls="--", label="Curl ∝ 1/v (Phase 2)")
    ax[1].set(xlabel="Time since release (s)", ylabel="Curl (m)")
    ax[1].legend(frameon=False, fontsize=7, loc="upper left")
    fig.suptitle("Stage A: reproducing a tracked draw on pebbled ice", fontsize=10)
    fig.tight_layout()
    fig.savefig(FIG / "calibration_stage_a.png")
    plt.close(fig)


def fig_laws(club: dict, champ: dict) -> None:
    v = np.linspace(0.05, 3.5, 300)
    fig, ax = plt.subplots(1, 2, figsize=(7.2, 2.8))
    ax[0].plot(v, mu_at(champ, v), color=BLUE, lw=1.5, label="Calibrated, championship ice")
    ax[0].plot(v, mu_at(club, v), color=BLUE, lw=1, ls=":", label="Calibrated, club ice (Jensen)")
    ax[0].plot(v, 0.008 / np.sqrt(np.maximum(v, 0.05)), color=GREY, lw=1, ls="--", label="Penner (2001): 0.008 v^-1/2")
    ax[0].errorbar([2.0, 0.5], [0.010, 0.020], yerr=[0.001, 0.003], fmt="o", color=RED, ms=4, capsize=2, label="Nyberg et al. (2013), measured")
    ax[0].set(xlabel="Sliding speed (m/s)", ylabel="Friction coefficient μ", ylim=(0, 0.04))
    ax[0].legend(frameon=False, fontsize=7)

    ax[1].plot(v, curl_at(champ, v), color=BLUE, lw=1.5, label="Calibrated, championship ice")
    ax[1].plot(v, curl_at(club, v), color=BLUE, lw=1, ls=":", label="Calibrated, club ice")
    ax[1].axhspan(4.6e-3, 5.5e-3, color=INK, alpha=0.12, lw=0, label="Jensen & Shegelski a_T (draw)")
    ax[1].set(xlabel="Sliding speed (m/s)", ylabel="Sideways acceleration (m/s²)", ylim=(0, None))
    ax[1].legend(frameon=False, fontsize=7)
    fig.suptitle("Calibrated friction and curl laws", fontsize=10)
    fig.tight_layout()
    fig.savefig(FIG / "calibration_laws.png")
    plt.close(fig)


def fig_interval_chart(val: dict) -> None:
    chart = [c for c in val["chart"] if c["hogToHog"] is not None]
    h2h = np.array([c["hogToHog"] for c in chart])
    rest = np.array([c["restY"] if c["restY"] is not None else np.nan for c in chart])
    through = val["back_line_weight"]["hogToHog"]
    fig, ax = plt.subplots(figsize=(6.0, 3.2))
    ax.axvspan(h2h.min() - 0.3, through, color=GREY, alpha=0.12, lw=0)
    ax.text((h2h.min() + through) / 2, -6.2, "stone leaves play\n(past the back line)", ha="center", color=INK, fontsize=7)
    ax.axvspan(6.5, 12, ymin=0.93, ymax=1.0, color=RED, alpha=0.5, lw=0, label="Typical takeouts, 6.5–12 s (Leung et al. 2026)")
    ax.axvspan(14.5, 15.5, color=BLUE, alpha=0.12, lw=0, label="Draw weight, ~15 s (Beijing 2022)")
    ax.plot(h2h, rest, color=INK, lw=1.5)
    for y, label in [(1.829, "back line"), (0, "tee line"), (-1.829, "top of house"), (-6.401, "hog line")]:
        ax.axhline(y, color=GREY, lw=0.6, ls=":")
        ax.text(h2h.max() + 0.1, y, label, color=GREY, fontsize=7, va="center")
    ax.set(xlabel="Hog-to-hog time (s)", ylabel="Where the stone stops (m from tee)", ylim=(-7, 2.6),
           xlim=(h2h.min() - 0.3, h2h.max() + 1.8))
    ax.legend(frameon=False, fontsize=7, loc="upper left", bbox_to_anchor=(0, 0.92))
    ax.set_title("Model interval chart, championship ice", fontsize=9)
    fig.tight_layout()
    fig.savefig(FIG / "calibration_interval_chart.png")
    plt.close(fig)


# ---------------------------------------------------------------- main
def main() -> None:
    with Engine() as eng:
        print("Stage A: fitting the Jensen & Shegelski draw ...")
        a = stage_a(eng)
        a_tab = se_table(A_NAMES, a["theta"], a["cov"])
        for n, r in a_tab.items():
            print(f"  {n:>6} = {r['value']:.5g} ± {r['se']:.2g}")
        print("  moments (model / target):", np.round(a["moments"], 3), np.round(a["target"], 3))

        # The Phase 2 placeholder model (constant friction, curl ∝ 1/v), at a speed that travels about as far.
        phase2_params = {"mu": 0.0087, "frictionExponent": 0, "curlK": 0.009, "curlExponent": 1}
        phase2 = eng.call({"op": "trajectory", "shot": {"speed": 2.04, "angle": 0, "turn": "cw", "spinRate": SPIN_A}, "params": phase2_params, "interval": 0.05})

        phi, beta = a["theta"][2], a["theta"][4]
        club = {**a_params(a["theta"]), "restitution": RESTITUTION}

        print("Stage B: championship ice ...")
        b = stage_b(eng, phi, beta, (a["theta"][1] - 0.15, a["theta"][3]))
        print("  z =", np.exp(b["z"]), "residuals (sd units):", np.round(b["resid"], 4))

        # Propagate Stage A uncertainty in (φ, β) into Stage B.
        idx = [2, 4]
        cov_pb = a["cov"][np.ix_(idx, idx)]
        draws = RNG.multivariate_normal([phi, beta], cov_pb, size=N_PROPAGATE)
        zs = []
        for i, (ph, be) in enumerate(draws):
            zs.append(stage_b(eng, ph, be, tuple(b["z"]))["z"])
            print(f"  propagation {i + 1}/{N_PROPAGATE}", end="\r")
        print()
        zs = np.array(zs)
        cov_b_total = b["cov"] + np.cov(zs.T)  # E[Var] (approx. by the point fit) + Var[E]
        champ = b_params(b["z"][0], b["z"][1], phi, beta)

        print("Validation ...")
        val = validate(eng, champ)
        print(f"  tee draw: hog speed {val['tee_draw']['hog_speed']:.3f} m/s, hog-to-hog {val['tee_draw']['hogToHog']:.2f} s, "
              f"curl {val['tee_draw']['curl']:.2f} m, {val['tee_draw']['duration']:.1f} s, {val['tee_draw']['rotations']:.2f} turns")
        print(f"  mean deceleration {val['mean_deceleration']:.4f} m/s² (ref 0.057–0.076)")
        print(f"  back-line weight: {val['back_line_weight']}  takeout band: {val['takeout_band']}")
        print(f"  μ(2 m/s) = {val['mu_at_2ms']:.4f} (Nyberg 0.010), μ(0.5 m/s) = {val['mu_at_05ms']:.4f} (Nyberg ~0.020)")
        print(f"  split +0.1 s -> {val['split_sensitivity_ft']:.1f} ft short (Paulley: ~6 ft on keen ice); split {val['split_time_for_tee_draw']:.2f} s")
        print(f"  collision: {val['collision']}")

        b_tab = se_table(["log_mu", "log_k"], b["z"], cov_b_total)
        results = {
            "stage_a": {
                "description": "Club (pebbled) ice; one tracked draw from Jensen & Shegelski (2004)",
                "params": a_tab,
                "correlation": {"names": A_NAMES, "matrix": corr(a["cov"]).round(3).tolist()},
                "moments": dict(zip(A_MOMENTS, a["moments"].round(4).tolist())),
                "targets": {k: {"value": JENSEN_DRAW[k].value, "sd": JENSEN_DRAW[k].sd} for k in A_MOMENTS},
                "rotations": abs(a["traj"]["theta"][-1]) / (2 * np.pi),
                "engine_params": club,
            },
            "stage_b": {
                "description": "Championship ice; draw hog-to-hog ~15 s (Beijing 2022), curl ~1.2 m (Nyberg 2013)",
                "params": {"mu": b_tab["mu"], "curlK": b_tab["k"], "frictionExponent": a_tab["phi"], "curlExponent": a_tab["beta"]},
                "se_includes_stage_a_uncertainty": True,
                "propagation_draws": N_PROPAGATE,
                "engine_params": champ,
                # For uncertainty propagation (sensitivity.py). Order: log_mu, log_k.
                "cov_log_mu_log_k": cov_b_total.tolist(),
                # Order: phi, beta (from Stage A).
                "cov_phi_beta": cov_pb.tolist(),
            },
            "restitution": {"value": RESTITUTION, "source": "leung2026", "method": "one head-on collision, (2.66 - 0.09) / 2.74"},
            "validation": {k: v for k, v in val.items() if k != "chart"},
            "sources": SOURCES,
        }
        (OUT / "calibration.json").write_text(json.dumps(results, indent=2, default=float))
        (OUT / "interval_chart.json").write_text(json.dumps(val["chart"], indent=1, default=float))

        fig_stage_a(a, phase2)
        fig_laws(club, champ)
        fig_interval_chart(val)
        print(f"Wrote {OUT / 'calibration.json'} and figures in {FIG}")


if __name__ == "__main__":
    main()
