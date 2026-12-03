"""Batch experiments on real game situations (Phase 7).

Scenarios. Every throw in the CurlIT data (analysis/curlit.py) gives the position
before it, the shot type the thrower attempted, the observers' execution rating
(0-4) and what actually happened. For throws rated 4/4 ("perfect"), we take the
observed outcome as the thrower's intent and turn it into a goal:

  Draw, Guard, Freeze   stop within 0.30 m of where the thrown stone actually stopped
  Take-out, Clearing,   remove every stone that actually left play
  Double, Promotion
  Hit and roll          remove those stones and roll within 0.60 m of where it stopped
  Raise / tap-back      move the stone that moved most to within 0.30 m of where it went

That gives realistic positions with known intents, by shot type.

For each scenario we run the optimizer twice: the best shot for a perfect throw,
and the robust shot (release error 1% speed, 0.1 degree aim). Each shot is then
checked by independent Monte Carlo (200 i.i.d. throws). The robust shot is also
thrown with speed error only, aim error only, and half and double the error. A
subset is checked against exhaustive grid search.

Raw per-scenario results go to analysis/data/experiments/ (gitignored: they contain
positions from the CurlIT data). Only aggregates are written to results/.

Run from the repo root (about 15 minutes on 12 workers; resumable):
    analysis/.venv/Scripts/python analysis/experiments.py [--per-task N] [--workers W]
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
import time
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import curlit  # noqa: E402
from engine import EnginePool  # noqa: E402

HERE = Path(__file__).parent
RAW = HERE / "data" / "experiments" / "scenarios.jsonl"
STONE_R = 0.914 / (2 * math.pi)

NOISE = (0.01, 0.1)  # relative speed s.d., aim s.d. (degrees)
N_MC = 200
BRUTE_EVERY = 4  # exhaustive search on every 4th scenario

TASKS = {
    0: "Draw", 2: "Guard", 5: "Freeze", 3: "Raise / tap-back",
    6: "Take-out", 7: "Hit and roll", 8: "Clearing", 9: "Double take-out", 10: "Promotion take-out",
}
DRAW_TASKS, REMOVE_TASKS = {0, 2, 5}, {6, 8, 9, 10}


# --- scenarios ----------------------------------------------------------------

def separate(state: dict, max_overlap: float = 0.05) -> dict | None:
    """Pushes recorded stones that overlap (measurement error) apart; None if any overlap > max_overlap."""
    pts = [[s["pos"]["x"], s["pos"]["y"]] for s in state["stones"]]
    for _ in range(50):
        moved = False
        for i in range(len(pts)):
            for j in range(i + 1, len(pts)):
                dx, dy = pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]
                d = math.hypot(dx, dy)
                gap = d - 2 * STONE_R
                if gap < 0.001:
                    if gap < -max_overlap:
                        return None
                    ux, uy = (dx / d, dy / d) if d > 0 else (1.0, 0.0)
                    push = (0.001 - gap) / 2
                    pts[i][0] -= ux * push; pts[i][1] -= uy * push
                    pts[j][0] += ux * push; pts[j][1] += uy * push
                    moved = True
        if not moved:
            break
    return {"stones": [{**s, "pos": {"x": p[0], "y": p[1]}} for s, p in zip(state["stones"], pts)]}


def goal_for(sc: dict) -> dict | None:
    """The intent of a perfect-rated throw, as an engine goal; None if it can't be read."""
    task, after, removed = sc["task"], sc["thrown_after"], [r for r in sc["removed"]]
    if task in DRAW_TASKS:
        return {"terms": [{"kind": "drawTo", "target": after, "tolerance": 0.3}]} if after else None
    if task in REMOVE_TASKS:
        return {"terms": [{"kind": "remove", "id": r} for r in removed]} if removed else None
    if task == 7:
        if not removed or not after:
            return None
        return {"terms": [*({"kind": "remove", "id": r} for r in removed),
                          {"kind": "drawTo", "target": after, "tolerance": 0.6, "weight": 0.3}]}
    if task == 3:
        dist = {k: math.dist((m["from"]["x"], m["from"]["y"]), (m["to"]["x"], m["to"]["y"])) for k, m in sc["moved"].items()}
        if not dist:
            return None
        k = max(dist, key=dist.get)
        if dist[k] < 0.3:
            return None
        return {"terms": [{"kind": "moveTo", "id": k, "target": sc["moved"][k]["to"], "tolerance": 0.3}]}
    return None


def guarded(state: dict, target: dict) -> bool:
    """Is there a stone in front of `target`, within a stone's width of the straight line from the hog line?"""
    tx, ty = target["x"], target["y"]
    for s in state["stones"]:
        x, y = s["pos"]["x"], s["pos"]["y"]
        if y >= ty - 2 * STONE_R or y < -6.4:
            continue
        line_x = tx * (y + 28.346) / (ty + 28.346)
        if abs(x - line_x) < 2 * STONE_R + 0.05:
            return True
    return False


def build(per_task: int, seed: int = 2026) -> tuple[list[dict], dict]:
    all_sc = curlit.throw_scenarios(curlit.load())
    # Real-world execution by task, over every attempt (any rating).
    real: dict = {}
    for t in TASKS:
        pts = [s["points"] for s in all_sc if s["task"] == t and s["points"] is not None]
        real[TASKS[t]] = {"n": len(pts), "pct_3_or_4": 100 * sum(p >= 3 for p in pts) / len(pts),
                          "pct_4": 100 * sum(p == 4 for p in pts) / len(pts), "mean_points": sum(pts) / len(pts)}
    rng = random.Random(seed)
    chosen = []
    for t in TASKS:
        pool = [s for s in all_sc if s["task"] == t and s["points"] == 4]
        rng.shuffle(pool)
        for s in pool:
            if sum(c["task"] == t for c in chosen) >= per_task:
                break
            goal = goal_for(s)
            state = separate(s["state"])
            if goal is None or state is None:
                continue
            target = s["thrown_after"] if t in DRAW_TASKS else None
            if t in REMOVE_TASKS or t == 7:
                first = next(st for st in s["state"]["stones"] if st["id"] == s["removed"][0])
                target = first["pos"]
            if t == 3:
                target = s["moved"][goal["terms"][0]["id"]]["from"]
            chosen.append({"key": s["key"], "task": t, "shot_type": TASKS[t], "state": state, "goal": goal,
                           "n_stones": len(state["stones"]), "guarded": guarded(state, target) if target else None})
    return chosen, real


# --- one scenario -----------------------------------------------------------------

def run_one(eng, sc: dict) -> dict:
    t0 = time.time()
    seed = zlib.crc32(sc["key"].encode())
    out = {k: sc[k] for k in ("key", "task", "shot_type", "n_stones", "guarded")}
    robust = eng.optimize(sc["goal"], sc["state"])
    best = eng.optimize(sc["goal"], sc["state"], options={"noise": None})
    if not robust["candidates"] or not best["candidates"]:
        return {**out, "error": "no candidates"}
    r, b = robust["candidates"][0], best["candidates"][0]
    out["best"] = {"shot": b["shot"], "loss": b["loss"], "success": b["success"], "weight": b["weight"]}
    out["robust"] = {"shot": r["shot"], "loss": r["loss"], "success": r["success"], "weight": r["weight"],
                     "lattice_p": r["robust"]["successProbability"]}
    out["same_turn"] = r["shot"]["turn"] == b["shot"]["turn"]
    mc = lambda shot, noise, s: eng.monte_carlo(sc["goal"], sc["state"], shot, noise, N_MC, seed=seed + s)  # noqa: E731
    out["mc"] = {
        "best": mc(b["shot"], NOISE, 1),
        "robust": mc(r["shot"], NOISE, 1),  # same seed: paired comparison
        "robust_speed_only": mc(r["shot"], (NOISE[0], 0.0), 2),
        "robust_aim_only": mc(r["shot"], (0.0, NOISE[1]), 3),
        "robust_half": mc(r["shot"], (NOISE[0] / 2, NOISE[1] / 2), 4),
        "robust_double": mc(r["shot"], (NOISE[0] * 2, NOISE[1] * 2), 5),
    }
    out["sims"] = robust["simulations"] + best["simulations"] + 6 * N_MC
    if seed % BRUTE_EVERY == 0:
        bf = eng.brute_force(sc["goal"], sc["state"])
        out["brute"] = {"loss": bf["best"]["loss"], "success": bf["best"]["success"], "successes": bf["successes"],
                        "evaluated": bf["evaluated"]}
        out["sims"] += bf["evaluated"]
    out["seconds"] = time.time() - t0
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-task", type=int, default=110)
    ap.add_argument("--workers", type=int, default=12)
    args = ap.parse_args()

    scenarios, real = build(args.per_task)
    RAW.parent.mkdir(parents=True, exist_ok=True)
    (RAW.parent / "real_rates.json").write_text(json.dumps(real, indent=2))
    done = set()
    if RAW.exists():
        done = {json.loads(l)["key"] for l in RAW.read_text().splitlines() if l.strip()}
    todo = [s for s in scenarios if s["key"] not in done]
    print(f"{len(scenarios)} scenarios ({len(done)} already done), {len(todo)} to run on {args.workers} workers")

    t0 = time.time()
    count = [0]
    with open(RAW, "a", encoding="utf-8") as f, EnginePool(args.workers) as pool:
        def save(_, result):
            f.write(json.dumps(result) + "\n")
            f.flush()
            count[0] += 1
            if count[0] % 25 == 0 or count[0] == len(todo):
                el = time.time() - t0
                print(f"  {count[0]}/{len(todo)}  {el / 60:.1f} min elapsed, ~{el / count[0] * (len(todo) - count[0]) / 60:.1f} min left", flush=True)

        def safe(eng, sc):
            try:
                return run_one(eng, sc)
            except Exception as e:  # keep going; record the failure
                return {"key": sc["key"], "task": sc["task"], "shot_type": sc["shot_type"], "error": str(e)}

        pool.map(safe, todo, on_done=save)
    print(f"Done in {(time.time() - t0) / 60:.1f} min. Raw results: {RAW}")


if __name__ == "__main__":
    main()
