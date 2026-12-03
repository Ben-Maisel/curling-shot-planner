"""Python bridge to the TypeScript engine.

Starts `node cli/src/serve.ts` once and talks to it over JSON lines, so the
physics lives in exactly one place (engine/). Requires Node 22.6+ (native
TypeScript type stripping) and `npm install` at the repo root.

    with Engine() as eng:
        eng.stats({"speed": 2.1, "angle": 0, "turn": "cw"})
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "cli" / "src" / "serve.ts"

Shot = dict[str, Any]
Params = dict[str, float]


class EngineError(RuntimeError):
    pass


class Engine:
    def __init__(self) -> None:
        self._proc = subprocess.Popen(
            ["node", str(SERVER)],
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )

    # --- plumbing ---------------------------------------------------------
    def call(self, request: dict[str, Any]) -> Any:
        assert self._proc.stdin and self._proc.stdout
        self._proc.stdin.write(json.dumps(request) + "\n")
        self._proc.stdin.flush()
        line = self._proc.stdout.readline()
        if not line:
            raise EngineError("engine process exited")
        out = json.loads(line)
        if isinstance(out, dict) and "error" in out:
            raise EngineError(out["error"])
        return out

    def batch(self, requests: list[dict[str, Any]]) -> list[Any]:
        """Runs many requests in one round trip. Failed items raise."""
        results = self.call({"op": "batch", "requests": requests})
        for r in results:
            if isinstance(r, dict) and "error" in r:
                raise EngineError(r["error"])
        return results

    def close(self) -> None:
        if self._proc.poll() is None:
            assert self._proc.stdin
            self._proc.stdin.close()
            self._proc.wait(timeout=10)

    def __enter__(self) -> Engine:
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    # --- operations ---------------------------------------------------------
    def defaults(self) -> Params:
        return self.call({"op": "defaults"})

    def trajectory(self, shot: Shot, params: Params | None = None, interval: float = 0.1) -> dict:
        return self.call({"op": "trajectory", "shot": shot, "params": params or {}, "interval": interval})

    def stats(self, shot: Shot, params: Params | None = None) -> dict:
        return self.call({"op": "stats", "shot": shot, "params": params or {}})

    def speed_to_stop(self, target_y: float, params: Params | None = None, turn: str = "cw") -> float:
        return self.call({"op": "speedToStop", "targetY": target_y, "turn": turn, "params": params or {}})["speed"]

    def simulate(self, state: dict, shot: Shot, team: str = "red", params: Params | None = None) -> dict:
        return self.call({"op": "simulate", "state": state, "shot": shot, "team": team, "params": params or {}})

    def optimize(self, goal: dict, state: dict, team: str = "red", options: dict | None = None, params: Params | None = None) -> dict:
        return self.call({"op": "optimize", "goal": goal, "state": state, "team": team, "options": options or {}, "params": params or {}})

    def monte_carlo(self, goal: dict, state: dict, shot: Shot, noise: tuple[float, float], n: int,
                    seed: int = 1, team: str = "red", params: Params | None = None) -> dict:
        """noise = (relative speed s.d., aim s.d. in degrees)."""
        import math
        return self.call({"op": "monteCarlo", "goal": goal, "state": state, "team": team, "shot": shot,
                          "noise": {"speed": noise[0], "aim": math.radians(noise[1])}, "n": n, "seed": seed,
                          "params": params or {}})

    def brute_force(self, goal: dict, state: dict, team: str = "red", options: dict | None = None,
                    params: Params | None = None) -> dict:
        return self.call({"op": "bruteForce", "goal": goal, "state": state, "team": team,
                          "options": options or {}, "params": params or {}})

    def evaluate(self, goal: dict, state: dict, shot: Shot, team: str = "red", params: Params | None = None) -> dict:
        return self.call({"op": "evaluate", "goal": goal, "state": state, "shot": shot, "team": team, "params": params or {}})


class EnginePool:
    """Several engine processes, for running independent jobs in parallel.

        with EnginePool(8) as pool:
            results = pool.map(lambda eng, item: eng.stats(item), shots)

    Each job gets an engine to itself; threads only wait on the processes.
    """

    def __init__(self, n: int) -> None:
        import queue
        self._engines = [Engine() for _ in range(n)]
        self._free: "queue.Queue[Engine]" = queue.Queue()
        for e in self._engines:
            self._free.put(e)

    def map(self, fn, items, on_done=None) -> list:
        from concurrent.futures import ThreadPoolExecutor

        def run(item):
            eng = self._free.get()
            try:
                out = fn(eng, item)
            finally:
                self._free.put(eng)
            if on_done:
                on_done(item, out)
            return out

        with ThreadPoolExecutor(max_workers=len(self._engines)) as ex:
            return list(ex.map(run, items))

    def close(self) -> None:
        for e in self._engines:
            e.close()

    def __enter__(self) -> "EnginePool":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()
