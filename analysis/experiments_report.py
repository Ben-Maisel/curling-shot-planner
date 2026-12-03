"""Summarizes the batch experiments (experiments.py) into tables and figures.

Everything here is aggregate: means by shot type with bootstrap 95% confidence
intervals (resampling scenarios), paired differences for best vs. robust, and a
rank correlation with real-world execution rates.

Run from the repo root after experiments.py:
    analysis/.venv/Scripts/python analysis/experiments_report.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy import stats

HERE = Path(__file__).parent
RAW = HERE / "data" / "experiments"
FIG, OUT = HERE / "figures", HERE / "results"
plt.rcParams.update({"figure.dpi": 150, "font.size": 8, "axes.spines.top": False, "axes.spines.right": False})
BLUE, GREY, ORANGE, INK = "#2f6fb3", "#94a3b8", "#d97706", "#1e293b"
RNG = np.random.default_rng(3)
N_BOOT = 4000

REMOVAL = ["Take-out", "Hit and roll", "Clearing", "Double take-out", "Promotion take-out"]
PLACEMENT = ["Draw", "Guard", "Freeze", "Raise / tap-back"]

ORDER = ["Draw", "Guard", "Freeze", "Raise / tap-back", "Take-out", "Hit and roll", "Clearing",
         "Double take-out", "Promotion take-out"]


def boot_ci(x: np.ndarray) -> tuple[float, float]:
    x = np.asarray(x, dtype=float)
    idx = RNG.integers(0, len(x), size=(N_BOOT, len(x)))
    means = x[idx].mean(axis=1)
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def load() -> tuple[pd.DataFrame, dict, int]:
    rows = [json.loads(l) for l in (RAW / "scenarios.jsonl").read_text().splitlines() if l.strip()]
    errors = sum("error" in r for r in rows)
    ok = [r for r in rows if "error" not in r]
    df = pd.DataFrame([{
        "key": r["key"], "shot_type": r["shot_type"], "n_stones": r["n_stones"], "guarded": r["guarded"],
        "best_success": r["best"]["success"], "robust_success": r["robust"]["success"],
        "best_loss": r["best"]["loss"], "robust_loss": r["robust"]["loss"], "same_turn": r["same_turn"],
        "lattice_p": r["robust"]["lattice_p"],
        **{f"p_{k}": v["p"] for k, v in r["mc"].items()},
        "brute_loss": r.get("brute", {}).get("loss"), "brute_success": r.get("brute", {}).get("success"),
        "brute_successes": r.get("brute", {}).get("successes"),
        "sims": r["sims"], "seconds": r["seconds"],
    } for r in ok])
    real = json.loads((RAW / "real_rates.json").read_text())
    return df, real, errors


def by_type(df: pd.DataFrame, real: dict) -> pd.DataFrame:
    out = []
    for t in ORDER:
        g = df[df.shot_type == t]
        if g.empty:
            continue
        gain = g.p_robust - g.p_best
        row = {"shot_type": t, "n": len(g),
               "reproduced_pct": 100 * g.best_success.mean(),
               "p_best": 100 * g.p_best.mean(), "p_robust": 100 * g.p_robust.mean(),
               "p_robust_ci": [100 * v for v in boot_ci(g.p_robust)],
               "gain": 100 * gain.mean(), "gain_ci": [100 * v for v in boot_ci(gain)],
               "pct_improved": 100 * (gain > 0.02).mean(),
               "p_speed_only": 100 * g.p_robust_speed_only.mean(), "p_aim_only": 100 * g.p_robust_aim_only.mean(),
               "p_half": 100 * g.p_robust_half.mean(), "p_double": 100 * g.p_robust_double.mean(),
               "robust_perfect_still_succeeds_pct": 100 * g.robust_success.mean(),
               "real_pct_3_or_4": real[t]["pct_3_or_4"], "real_pct_4": real[t]["pct_4"], "real_n": real[t]["n"]}
        out.append(row)
    return pd.DataFrame(out)


def strata(df: pd.DataFrame) -> dict:
    """Success of the robust shot by house configuration, for draw-type and removal-type shots."""
    groups = {"draw-type (Draw, Guard, Freeze)": ["Draw", "Guard", "Freeze"],
              "removal-type (Take-out, Clearing, Double, Promotion, Hit and roll)":
                  ["Take-out", "Clearing", "Double take-out", "Promotion take-out", "Hit and roll"]}
    res = {}
    for name, types in groups.items():
        g = df[df.shot_type.isin(types)]
        res[name] = {}
        for label, mask in {"open": g.guarded == False, "guarded": g.guarded == True}.items():  # noqa: E712
            x = g[mask].p_robust
            res[name][label] = {"n": int(len(x)), "p": 100 * float(x.mean()), "ci": [100 * v for v in boot_ci(x)]}
        bins = pd.cut(g.n_stones, [-1, 3, 6, 9, 13], labels=["0-3", "4-6", "7-9", "10-12"])
        res[name]["by_stones"] = {str(b): {"n": int(len(x)), "p": 100 * float(x.mean())}
                                  for b, x in g.groupby(bins, observed=True).p_robust}
        # Within single shot types, so the comparison isn't a mix of different shots.
        res[name]["within_type"] = {}
        for t in types:
            gt = g[g.shot_type == t]
            a, b = gt[gt.guarded == True].p_robust, gt[gt.guarded == False].p_robust  # noqa: E712
            if len(a) >= 10 and len(b) >= 10:
                res[name]["within_type"][t] = {"n_guarded": int(len(a)), "n_open": int(len(b)),
                                               "guarded": 100 * float(a.mean()), "open": 100 * float(b.mean()),
                                               "mann_whitney_p": float(stats.mannwhitneyu(a, b).pvalue)}
        diff = g[g.guarded == True].p_robust.mean() - g[g.guarded == False].p_robust.mean()  # noqa: E712
        u = stats.mannwhitneyu(g[g.guarded == True].p_robust, g[g.guarded == False].p_robust)  # noqa: E712
        res[name]["guarded_minus_open"] = 100 * float(diff)
        res[name]["mann_whitney_p"] = float(u.pvalue)
    return res


def reliability(df: pd.DataFrame) -> dict:
    b = df.dropna(subset=["brute_loss"])
    tol = 0.01
    return {
        "n": int(len(b)),
        "optimizer_at_least_as_good_pct": 100 * float((b.best_loss <= b.brute_loss + tol).mean()),
        "optimizer_strictly_better_pct": 100 * float((b.best_loss < b.brute_loss - tol).mean()),
        "grid_found_success_optimizer_did_not": int(((b.brute_success == True) & (b.best_success == False)).sum()),  # noqa: E712
        "optimizer_found_success_grid_did_not": int(((b.brute_success == False) & (b.best_success == True)).sum()),  # noqa: E712
        "median_loss_gap_m": float(np.median(b.best_loss - b.brute_loss)),
        "lattice_vs_mc_mean_abs_diff_pct": 100 * float((df.lattice_p - df.p_robust).abs().mean()),
        "median_seconds_per_scenario": float(df.seconds.median()),
        "mean_simulations_per_scenario": float(df.sims.mean()),
    }


def figures(t: pd.DataFrame, st: dict, rho: float, pval: float, rho_rem: float, p_rem: float) -> None:
    # 1. Model difficulty vs real execution rates; removal shots in blue, placement shots in orange.
    fig, ax = plt.subplots(figsize=(4.8, 3.8))
    for types, color, label in ((REMOVAL, BLUE, f"removal shots (ρ = {rho_rem:.2f})"), (PLACEMENT, ORANGE, "placement shots")):
        g = t[t.shot_type.isin(types)]
        err = np.array([[r.p_robust - r.p_robust_ci[0], r.p_robust_ci[1] - r.p_robust] for r in g.itertuples()]).T
        ax.errorbar(g.real_pct_3_or_4, g.p_robust, yerr=err, fmt="o", color=color, ms=4, lw=0.8, capsize=2, label=label)
    ax.legend(fontsize=7, frameon=False, loc="upper left")
    # Label offsets (points) for the few labels that would collide.
    nudge = {"Draw": (5, -9), "Hit and roll": (-46, 4), "Guard": (-24, 6)}
    for r in t.itertuples():
        ax.annotate(r.shot_type, (r.real_pct_3_or_4, r.p_robust), xytext=nudge.get(r.shot_type, (4, 3)),
                    textcoords="offset points", fontsize=6.5)
    ax.set(xlabel="Real games: % of attempts rated 3 or 4 (CurlIT)", ylabel="Model: success of robust shot (%)",
           title=f"Shot difficulty, model vs. real (all types: ρ = {rho:.2f}, p = {pval:.2f})")
    ax.title.set_fontsize(8)
    fig.tight_layout()
    fig.savefig(FIG / "experiments_model_vs_real.png")
    plt.close(fig)

    # 2. Best vs robust, by shot type.
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    y = np.arange(len(t))
    ax.barh(y - 0.2, t.p_best, height=0.38, color=GREY, label="best shot for a perfect throw")
    ax.barh(y + 0.2, t.p_robust, height=0.38, color=BLUE, label="robust shot")
    for i, r in enumerate(t.itertuples()):
        ax.text(max(r.p_best, r.p_robust) + 1.5, i, f"+{r.gain:.0f} [{r.gain_ci[0]:.0f}, {r.gain_ci[1]:.0f}]", va="center", fontsize=6.5)
    ax.set_yticks(y, t.shot_type)
    ax.invert_yaxis()
    ax.set(xlim=(0, 115), xlabel="Success under release error (1%, 0.1°), % of 200 throws, mean over scenarios")
    fig.legend(*ax.get_legend_handles_labels(), loc="lower center", ncol=2, fontsize=7, frameon=False)
    ax.set_title("What planning for error buys, by shot type (gain in points, 95% CI)", fontsize=8)
    fig.tight_layout(rect=(0, 0.07, 1, 1))
    fig.savefig(FIG / "experiments_best_vs_robust.png")
    plt.close(fig)

    # 3. Weight vs line, and how success falls with error size.
    fig, ax = plt.subplots(1, 2, figsize=(8.4, 3.2), gridspec_kw={"width_ratios": [1.1, 1]})
    ax[0].barh(y - 0.2, 100 - t.p_speed_only, height=0.38, color=ORANGE, label="speed error only (1%)")
    ax[0].barh(y + 0.2, 100 - t.p_aim_only, height=0.38, color=BLUE, label="aim error only (0.1°)")
    ax[0].set_yticks(y, t.shot_type)
    ax[0].invert_yaxis()
    ax[0].set(xlabel="Failure rate (%)", title="Weight or line: which error fails the shot")
    ax[0].legend(fontsize=6.5, frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=2)
    scale = [0.5, 1, 2]
    for r in t.itertuples():
        ax[1].plot(scale, [r.p_half, r.p_robust, r.p_double], marker="o", ms=3, lw=1, label=r.shot_type)
    ax[1].set(xticks=scale, xticklabels=["½×", "1×", "2×"], xlabel="Release error (× 1%, 0.1°)", ylabel="Success (%)",
              ylim=(0, 100), title="Success vs. size of release error")
    ax[1].legend(fontsize=6, frameon=False, loc="center left", bbox_to_anchor=(1.0, 0.5))
    for a in ax:
        a.title.set_fontsize(8)
    fig.tight_layout()
    fig.savefig(FIG / "experiments_sensitivity.png")
    plt.close(fig)

    # 4. Guards in the way, within each shot type (pooling across types mixes different shots).
    rows = [(tt, v) for g in st.values() for tt, v in g["within_type"].items()]
    rows.sort(key=lambda r: ORDER.index(r[0]))
    fig, ax = plt.subplots(figsize=(5.2, 0.42 * len(rows) + 1.0))
    for i, (tt, v) in enumerate(rows):
        ax.barh(i - 0.18, v["open"], height=0.34, color=GREY, label="target open" if i == 0 else None)
        ax.barh(i + 0.18, v["guarded"], height=0.34, color=BLUE, label="target guarded" if i == 0 else None)
        star = "*" if v["mann_whitney_p"] < 0.01 else ""
        ax.text(max(v["open"], v["guarded"]) + 1.5, i, f"{v['guarded'] - v['open']:+.0f}{star}  (n={v['n_open']}/{v['n_guarded']})",
                va="center", fontsize=6.5)
    ax.set_yticks(range(len(rows)), [r[0] for r in rows])
    ax.invert_yaxis()
    ax.set(xlim=(0, 125), xlabel="Success of robust shot (%)")
    fig.legend(*ax.get_legend_handles_labels(), loc="lower center", ncol=2, fontsize=7, frameon=False)
    ax.set_title("A stone in front of the target, by shot type (* Mann-Whitney p < 0.01)", fontsize=8)
    fig.tight_layout(rect=(0, 0.08, 1, 1))
    fig.savefig(FIG / "experiments_guarded.png")
    plt.close(fig)


def main() -> None:
    df, real, errors = load()
    t = by_type(df, real)
    rho, pval = stats.spearmanr(t.p_robust, t.real_pct_3_or_4)
    rho4, pval4 = stats.spearmanr(t.p_robust, t.real_pct_4)
    rem = t[t.shot_type.isin(REMOVAL)]
    rho_rem, p_rem = stats.spearmanr(rem.p_robust, rem.real_pct_3_or_4)
    pla = t[t.shot_type.isin(PLACEMENT)]
    rho_pla, p_pla = stats.spearmanr(pla.p_robust, pla.real_pct_3_or_4)
    st = strata(df)
    rel = reliability(df)
    gain_all = df.p_robust - df.p_best
    summary = {
        "scenarios": int(len(df)), "errors": errors,
        "overall": {"p_best": 100 * float(df.p_best.mean()), "p_robust": 100 * float(df.p_robust.mean()),
                    "gain": 100 * float(gain_all.mean()), "gain_ci": [100 * v for v in boot_ci(gain_all)],
                    "wilcoxon_p": float(stats.wilcoxon(df.p_robust, df.p_best).pvalue),
                    "robust_switches_turn_pct": 100 * float((~df.same_turn).mean()),
                    "robust_worse_by_more_than_5pts_pct": 100 * float((gain_all < -0.05).mean())},
        "spearman_model_vs_real_3_or_4": {"rho": float(rho), "p": float(pval)},
        "spearman_model_vs_real_4": {"rho": float(rho4), "p": float(pval4)},
        "spearman_removal_shots_only": {"rho": float(rho_rem), "p": float(p_rem), "types": REMOVAL},
        "spearman_placement_shots_only": {"rho": float(rho_pla), "p": float(p_pla), "types": PLACEMENT},
        "by_shot_type": t.to_dict("records"),
        "configuration": st,
        "optimizer_reliability": rel,
    }
    OUT.mkdir(exist_ok=True)
    (OUT / "experiments.json").write_text(json.dumps(summary, indent=2))
    cols = ["shot_type", "n", "reproduced_pct", "p_best", "p_robust", "gain", "p_speed_only", "p_aim_only",
            "p_half", "p_double", "real_pct_3_or_4", "real_pct_4"]
    t[cols].round(1).to_csv(OUT / "experiments_by_shot_type.csv", index=False)
    figures(t, st, rho, pval, rho_rem, p_rem)

    print(t[cols].round(1).to_string(index=False))
    print(json.dumps({k: v for k, v in summary.items() if k not in ("by_shot_type",)}, indent=1))


if __name__ == "__main__":
    sys.exit(main())
