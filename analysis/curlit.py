"""Real shot-by-shot data: CurlIT positions from the CSAS 2026 Data Challenge.

Beijing 2022 Olympics (mixed doubles) and World Mixed Doubles Championships
2023-2025: 26,370 throws with the position of every stone after each throw, the
shot type the thrower attempted (Task), the turn (Handle) and an execution
score from 0 to 4 (Points).

The data has no redistribution license, so it is downloaded to analysis/data/
(gitignored) rather than committed. Only aggregate summaries are written to results/.

Coordinates. CurlIT positions are in hundredths of a foot on a 1500 x 3000 grid:
the button is at (750, 800), the back line at y = 200, the hog line at y = 2900.
We verified the scale from the pre-placed mixed-doubles stone (back edge on the
back of the 4-foot: center 1.52 ft behind the tee, observed at y = 650) and the
orientation from power-play ends (stones moved to the "right" side have x > 750).
Stones 1-6 belong to the game's TeamID1 and 7-12 to its TeamID2.
So, in the engine's frame (meters, origin at the button, +y toward the back line,
+x to the thrower's right):  x_m = (x - 750) * 0.003048,  y_m = (800 - y) * 0.003048.
"""

from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.patches import Circle

HERE = Path(__file__).parent
DATA = HERE / "data" / "csas2026"
FIG, OUT = HERE / "figures", HERE / "results"
BASE = "https://raw.githubusercontent.com/CSAS-Data-Challenge/2026/main/"
FILES = ["Competition", "Competitors", "Ends", "Games", "Stones", "Teams"]

UNIT = 0.01 * 0.3048  # metres per CurlIT unit
OUT_OF_PLAY, NOT_THROWN = 4095, 0
FT = 0.3048
STONE_R = 0.914 / (2 * np.pi)

TASKS = {
    0: "Draw", 1: "Front", 2: "Guard", 3: "Raise / tap-back", 4: "Wick / soft peel", 5: "Freeze",
    6: "Take-out", 7: "Hit and roll", 8: "Clearing", 9: "Double take-out", 10: "Promotion take-out",
    11: "Through", 13: "No statistics",
}
HANDLES = {0: "cw", 1: "ccw"}

# Aggregate position density for the app's "Randomize" (app/src/data/). Only binned
# counts are exported, never individual throws.
APP_DATA = HERE.parent / "app" / "src" / "data" / "position-density.json"
CELL = 0.25  # m
X_RANGE = (-2.375, 2.375)
Y_RANGE = (-6.25, 2.0)  # just past the far hog line to just past the back line


def download(force: bool = False) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    for f in FILES:
        path = DATA / f"{f}.csv"
        if force or not path.exists():
            print(f"downloading {f}.csv")
            urllib.request.urlretrieve(BASE + f"{f}.csv", path)


def load() -> dict[str, pd.DataFrame]:
    download()
    return {f.lower(): pd.read_csv(DATA / f"{f}.csv") for f in FILES}


def stones_long(stones: pd.DataFrame) -> pd.DataFrame:
    """One row per (throw, stone) for stones in play, in engine coordinates (m)."""
    keys = ["CompetitionID", "SessionID", "GameID", "EndID", "ShotID", "TeamID", "Task", "Handle", "Points"]
    rows = []
    for i in range(1, 13):
        part = stones[keys + [f"stone_{i}_x", f"stone_{i}_y"]].rename(columns={f"stone_{i}_x": "cx", f"stone_{i}_y": "cy"})
        part = part.assign(stone=i)
        rows.append(part)
    df = pd.concat(rows, ignore_index=True)
    # 0 marks a stone not yet thrown. 20 rows have only one coordinate 0 (with the other at a
    # sheet edge): data-entry glitches, also dropped.
    in_play = (df.cx != OUT_OF_PLAY) & (df.cy != OUT_OF_PLAY) & (df.cx != NOT_THROWN) & (df.cy != NOT_THROWN)
    df = df[in_play].copy()
    df["x"] = (df.cx - 750) * UNIT
    df["y"] = (800 - df.cy) * UNIT
    return df


def _status(x: float, y: float) -> str:
    if x == NOT_THROWN and y == NOT_THROWN:
        return "unthrown"
    if x in (NOT_THROWN, OUT_OF_PLAY) or y in (NOT_THROWN, OUT_OF_PLAY):
        return "out"
    return "in"


def _pos(x: float, y: float) -> dict:
    return {"x": round((x - 750) * UNIT, 4), "y": round((800 - y) * UNIT, 4)}


def throw_scenarios(d: dict[str, pd.DataFrame]) -> list[dict]:
    """Every throw with the position before it, in the engine's terms.

    Each row of Stones.csv is the position *after* a throw, so the position before
    throw k is row k-1 of the same end (the first throw of each end is skipped).
    The thrower's stones become "red" and the opponent's "yellow"; ids keep the
    CurlIT slot number (red-3 is slot 3 of the thrower's half). The thrown stone is
    the thrower's slot that goes from unthrown to anything else.
    """
    stones = d["stones"].merge(d["games"][["CompetitionID", "SessionID", "GameID", "TeamID1"]],
                               on=["CompetitionID", "SessionID", "GameID"])
    stones = stones.sort_values(["CompetitionID", "SessionID", "GameID", "EndID", "ShotID"])
    out = []
    for key, end in stones.groupby(["CompetitionID", "SessionID", "GameID", "EndID"], sort=False):
        rows = end.to_dict("records")
        for prev, row in zip(rows, rows[1:]):
            mine = range(1, 7) if row["TeamID"] == row["TeamID1"] else range(7, 13)
            team_of = lambda i: "red" if i in mine else "yellow"  # noqa: E731
            sid = lambda i: f"{team_of(i)}-{i if i <= 6 else i - 6}"  # noqa: E731
            before, after = {}, {}
            thrown = []
            for i in range(1, 13):
                b = _status(prev[f"stone_{i}_x"], prev[f"stone_{i}_y"])
                a = _status(row[f"stone_{i}_x"], row[f"stone_{i}_y"])
                if b == "in":
                    before[i] = _pos(prev[f"stone_{i}_x"], prev[f"stone_{i}_y"])
                if a == "in":
                    after[i] = _pos(row[f"stone_{i}_x"], row[f"stone_{i}_y"])
                if b == "unthrown" and a != "unthrown" and i in mine:
                    thrown.append(i)
            if len(thrown) != 1:
                continue
            t = thrown[0]
            out.append({
                "key": "-".join(str(int(k)) for k in (*key, row["ShotID"])),
                "task": int(row["Task"]),
                "points": int(row["Points"]) if not pd.isna(row["Points"]) else None,
                "state": {"stones": [{"id": sid(i), "team": team_of(i), "pos": p, "vel": {"x": 0, "y": 0}, "omega": 0}
                                     for i, p in before.items()]},
                "thrown_after": after.get(t),
                "removed": [sid(i) for i in before if i not in after],
                "moved": {sid(i): {"from": before[i], "to": after[i]} for i in before if i in after},
            })
    return out


def task_summary(stones: pd.DataFrame) -> pd.DataFrame:
    s = stones[stones.Points.between(0, 4) & stones.Task.isin(TASKS)].copy()
    g = s.groupby("Task")
    out = pd.DataFrame({
        "shot_type": [TASKS[t] for t in g.groups],
        "n": g.size().values,
        "mean_points": g.Points.mean().round(2).values,
        "pct_perfect_4": (g.Points.apply(lambda p: (p == 4).mean()) * 100).round(1).values,
        "pct_3_or_4": (g.Points.apply(lambda p: (p >= 3).mean()) * 100).round(1).values,
        "pct_cw": (g.Handle.apply(lambda h: (h == 0).mean()) * 100).round(1).values,
    }, index=list(g.groups))
    return out.sort_values("n", ascending=False)


def export_density(stones: pd.DataFrame, games: pd.DataFrame, long: pd.DataFrame) -> dict:
    """Where stones lie, and how many each team has in play, over every snapshot after a throw."""
    xe = np.arange(X_RANGE[0], X_RANGE[1] + 1e-9, CELL)
    ye = np.arange(Y_RANGE[0], Y_RANGE[1] + 1e-9, CELL)
    xe[-1], ye[-1] = X_RANGE[1], Y_RANGE[1]
    counts, _, _ = np.histogram2d(long.x, long.y, bins=[xe, ye])
    # Stones 1-6 belong to the game's TeamID1 and 7-12 to TeamID2 (checked: after 99.7% of
    # throws, the thrower's half gains a stone). Count each side per snapshot.
    snap = ["CompetitionID", "SessionID", "GameID", "EndID", "ShotID"]
    long = long.assign(first_half=long.stone <= 6)
    halves = long.groupby(snap).first_half.agg(a="sum", n="size")
    rows = stones[snap + ["TeamID"]].merge(games[["CompetitionID", "SessionID", "GameID", "TeamID1"]], on=snap[:3])
    rows = rows.merge(halves, left_on=snap, right_index=True, how="left").fillna({"a": 0, "n": 0})
    first = (rows.TeamID == rows.TeamID1).to_numpy()
    a = rows.a.to_numpy(dtype=int)
    b = rows.n.to_numpy(dtype=int) - a
    mine = np.where(first, a, b)
    theirs = np.where(first, b, a)
    joint = pd.crosstab(mine, theirs)
    return {
        "source": "CurlIT shot data, CSAS 2026 Data Challenge (mixed doubles 2022-2025): aggregate counts only",
        "cell": CELL,
        "x0": X_RANGE[0],
        "y0": Y_RANGE[0],
        "nx": len(xe) - 1,
        "ny": len(ye) - 1,
        # counts[i][j]: stones with x in cell i and y in cell j, over all snapshots
        "counts": counts.astype(int).tolist(),
        # stonesInPlay[a][b]: snapshots where the team that just threw had a stones and the other b
        "stonesInPlay": [[int(joint.at[a, b]) if a in joint.index and b in joint.columns else 0
                          for b in range(int(theirs.max()) + 1)] for a in range(int(mine.max()) + 1)],
    }


def draw_house(ax) -> None:
    for r, c in [(6 * FT, "#2f6fb3"), (4 * FT, "#64748b"), (2 * FT, "#c8414a"), (0.5 * FT, "#64748b")]:
        ax.add_patch(Circle((0, 0), r, facecolor="none", edgecolor=c, lw=0.9, zorder=3))
    for y in (0, 6 * FT, -21 * FT):
        ax.axhline(y, color="#94a3b8", lw=0.5, zorder=0)
    ax.axvline(0, color="#94a3b8", lw=0.5, zorder=0)
    ax.set_aspect("equal")


def main() -> None:
    d = load()
    stones = d["stones"]
    long = stones_long(stones)

    # Sanity check of the coordinate conversion: nothing in play beyond the back line or sides.
    print(f"{len(stones):,} throws; {len(long):,} stone positions in play")
    print(f"  y range {long.y.min():.2f} to {long.y.max():.2f} m (back line edge at {6 * FT + STONE_R:.2f})")
    print(f"  x range {long.x.min():.2f} to {long.x.max():.2f} m (side lines at ±2.375)")

    summary = task_summary(stones)
    OUT.mkdir(exist_ok=True)
    summary.to_csv(OUT / "curlit_shot_types.csv", index=False)
    print(summary.to_string(index=False))

    density = export_density(stones, d["games"], long)
    APP_DATA.parent.mkdir(parents=True, exist_ok=True)
    APP_DATA.write_text(json.dumps(density, separators=(",", ":")))
    print(f"Wrote {APP_DATA.relative_to(HERE.parent)} ({density['nx']} x {density['ny']} cells)")

    # Where stones are after the last throw of each end.
    last = long.groupby(["CompetitionID", "SessionID", "GameID", "EndID"]).ShotID.transform("max")
    end_state = long[long.ShotID == last]

    fig, ax = plt.subplots(1, 2, figsize=(7.4, 4.2), gridspec_kw={"width_ratios": [1, 1]})
    ax[0].hexbin(end_state.x, end_state.y, gridsize=45, extent=(-2.4, 2.4, -7, 2.0), cmap="Blues", mincnt=1, bins="log", linewidths=0)
    draw_house(ax[0])
    ax[0].set(xlim=(-2.4, 2.4), ylim=(-7, 2.2), xlabel="m across (thrower's right +)", ylabel="m from tee (+ toward back line)")
    ax[0].set_title(f"Stones in play at the end of {end_state.groupby(['CompetitionID','SessionID','GameID','EndID']).ngroups:,} ends", fontsize=9)

    s = summary[summary.n >= 100].sort_values("pct_3_or_4")
    ax[1].barh(s.shot_type, s.pct_3_or_4, color="#2f6fb3", alpha=0.8)
    for i, (p, n) in enumerate(zip(s.pct_3_or_4, s.n)):
        ax[1].text(p + 1, i, f"{p:.0f}%  (n={n:,})", va="center", fontsize=7)
    ax[1].set(xlabel="Rated 3 or 4 out of 4 (%)", xlim=(0, 110))
    ax[1].set_title("Execution ratings by shot type", fontsize=9)
    fig.suptitle("CurlIT shot data, mixed doubles 2022–2025 (CSAS 2026 Data Challenge)", fontsize=10)
    fig.tight_layout()
    fig.savefig(FIG / "curlit_overview.png")
    plt.close(fig)
    print("Wrote results/curlit_shot_types.csv and figures/curlit_overview.png")


if __name__ == "__main__":
    sys.exit(main())
