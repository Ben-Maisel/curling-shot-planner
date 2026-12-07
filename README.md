# Curling Shot Planner

Set up a curling position and say what you want the next stone to do. The planner searches every speed, aim and turn with a physics model calibrated to championship ice, ranks the shots by how often they still work when the release is slightly off, and plays the chosen one out.

**Live:** https://curling-shot-planner-app.netlify.app

![Demo: plan a takeout, compare the suggestions, throw it](docs/demo.gif)

This is a class project for MLDS, Fall 2026, at Northwestern: an app plus a paper. [ROADMAP.md](ROADMAP.md) has the plan, and [analysis/](analysis/) has the statistics.

## Using it

New here? Click **DEMO** at the top for a one-minute guided tour that sets up a position, finds the shot and throws it.

1. **Setup.** Click the ice to place a stone, drag it to move it, and right-click to remove it. You can also load a preset situation or **Randomize**, which draws a position from where stones lie in real elite games.
2. **Plan.** Pick a goal: draw, guard, take-out, hit and stay, hit and roll, peel, raise, or lie n. Click its target on the sheet, then **Find the shot**. Shift-click any stones that must not move.
3. **Throw.** Hover a suggestion to preview its path, and click it to load it. Each suggestion comes with a map of how forgiving it is. Then throw it (Space) and scrub through the replay.

**Share** copies a link to the position and goal. Press `?` for keyboard shortcuts.

![Plan view with suggestions and the forgiveness map](docs/screenshots/plan.png)

## How it works

- **Physics** ([engine/](engine/)): a 2D model of each stone.
  - Friction rises slightly as the stone slows.
  - A curl force grows toward the end of the path.
  - Spin decays as the stone travels.
  - Collisions are resolved at the exact moment of impact.
  - The model is written in TypeScript with no DOM, so it runs in the browser and in Node.
- **Calibration** ([analysis/CALIBRATION.md](analysis/CALIBRATION.md)):
  - The shape of the friction and curl laws is fitted to a video-tracked draw (Jensen & Shegelski 2004) by indirect inference.
  - Their level is fitted to championship ice: a draw takes about 15 s hog-to-hog and curls about 1.2 m.
  - Restitution comes from high-speed-camera collisions (Leung et al. 2026).
  - Standard errors are carried through every stage.
- **Goals** ([analysis/GOALS.md](analysis/GOALS.md)): every goal is a loss in meters plus a pass/fail test. Misses are scored by how close the stone came, so a search can follow them toward the target.
- **Optimizer** ([analysis/OPTIMIZER.md](analysis/OPTIMIZER.md)):
  - Each turn is searched with a coarse grid, then Nelder–Mead.
  - A robust refinement then minimizes expected loss under release error (1% speed, 0.1° aim), using a symmetric Fibonacci lattice as common random numbers.
  - Two Web Workers run one turn each. A search takes about 1–2 s.
- **Experiments** ([analysis/EXPERIMENTS.md](analysis/EXPERIMENTS.md)): 937 real situations from the CurlIT data (CSAS 2026 Data Challenge).
  - Planning for error raises success by 14 points (95% CI 13–15).
  - Shots that place a stone fail mainly on weight; hits fail mainly on line.
  - The model ranks the difficulty of hits the same way real execution ratings do (ρ = 0.90).

## Repository

| Path        | What                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------- |
| `engine/`   | Physics, goals, optimizer, Monte Carlo (TypeScript, Vitest)                                       |
| `app/`      | Vite + React + Tailwind + Zustand UI; the solver runs in Web Workers                              |
| `cli/`      | JSON-lines server so other languages can run the engine                                           |
| `analysis/` | Python: calibration, sensitivity, landscapes, experiments, figures ([README](analysis/README.md)) |
| `docs/`     | Screenshots and the demo                                                                          |

## Running it

Requires Node 22+.

```sh
npm install        # all workspaces
npm run dev        # the app at http://localhost:5173
npm test           # engine and app tests
npm run ci         # format check, lint, typecheck, test, build (same as GitHub Actions)
```

For the analysis setup (Python 3.11+), see [analysis/README.md](analysis/README.md).

Netlify builds `main` from the repo root using [netlify.toml](netlify.toml), and pull requests get deploy previews. For debugging, `?debug` in the URL exposes the store and engine as `window.app` and `window.engine`.

## Limitations

- **No sweeping.** Success rates are pessimistic for draws, which sweepers rescue.
- **Assumed release error.** The 1% speed / 0.1° aim error is a scenario, not a measurement of real throwers.
- **Uniform ice.** The ice is the same across the sheet, and very high spin ("spinners") isn't modeled.
- **Data.** The real-game data is mixed doubles, while the model is calibrated to four-player championship ice.
