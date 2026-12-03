# Curling Shot Planner — Roadmap

An interactive web app: set up stones in the house, describe the outcome you want, and the app searches for the shot (speed, aim, spin) that produces it, then animates it. Paired with a 5–10 page paper.

---

## 1. Architecture decisions

| Layer                    | Choice                                                                                      | Why                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI                       | **Vite + React + TypeScript**, Canvas 2D rendering, Zustand for state, Tailwind for styling | Fast dev loop, simple state, canvas is plenty for ≤16 circles at 60 fps                                                                                                       |
| Physics + optimizer      | **TypeScript**, as a pure package with no DOM, run in a **Web Worker**                      | One language end to end, runs in the browser, so no server is needed and hosting is free. The worker keeps the UI responsive during search.                                   |
| Escape hatch             | Rust → WASM for the inner sim loop                                                          | Only if profiling shows TypeScript is too slow. It probably won't be: one shot takes about 15 s of sim time, and at a 1–2 ms step that's about 10k cheap steps.               |
| Analysis / paper figures | **Python** (Jupyter, numpy/scipy/pandas/matplotlib)                                         | Calibration fits, Monte Carlo stats and plots for the paper. Python reads JSON/CSV produced by running the TS engine from a Node CLI, so the physics lives in one place only. |
| Hosting                  | **Netlify** (static site), GitHub repo, deploy previews on PRs                              | Free; the Vite build output is just static files                                                                                                                              |
| Tests                    | **Vitest** (engine + UI logic), GitHub Actions CI                                           | Physics regressions are easy to introduce silently                                                                                                                            |

### Repo layout (monorepo, npm workspaces)

```
/engine      TS package: sheet geometry, stone model, simulator, collisions, optimizer
/app         Vite + React UI; imports /engine, runs it in a Web Worker
/cli         Node scripts that run the engine in batch and write JSON/CSV for analysis
/analysis    Python notebooks: calibration, Monte Carlo, figures
/paper       Write-up (LaTeX or Markdown → PDF), figures exported from /analysis
```

---

## 2. Phases

### Phase 0: Setup (≈ 0.5 day)

- [x] Init git repo + GitHub, npm workspaces, TS config, oxlint/Prettier
- [x] Scaffold `/app` with Vite React-TS; scaffold `/engine` with Vitest
- [x] Netlify site connected to the repo: https://curling-shot-planner-app.netlify.app
- [x] GitHub Actions: typecheck + test on PR

### Phase 1: Sheet & stone model (≈ 1 day)

- [x] Coordinate system: x = across the sheet, y = down the sheet, origin at the button (tee center); meters, seconds, kg
- [x] Sheet geometry from WCF rules: house rings (12 ft / 8 ft / 4 ft / button radii), tee line, hog line, back line, side lines, release point
- [x] Stone constants: radius ≈ 0.145 m, mass ≈ 19 kg (look up the exact WCF numbers and cite them)
- [x] Game-state types: `Stone {id, team, pos, vel, omega}`, `GameState`, `Shot {speed, angle, turn, spinRate}`; scoring, in-house and in-play rules
- [x] App renders the house end of the sheet to scale on a canvas, with a demo position and live score

### Phase 2: Physics engine (≈ 3–4 days; the core of the project)

- [x] **Translational friction:** constant deceleration μg (μ = 0.0082 default: a draw goes hog-to-hog in ~14 s; to be calibrated)
- [x] **Curl model:** lateral acceleration perpendicular to velocity, sign from spin direction, growing as the stone slows. Empirical model a_lat = k·f(ω)/(|v|+ε) implemented (draw curls ~1.2 m). Optional later: implement a published one (e.g. the pivot-slide model of Nyberg et al., or the asymmetric-friction models) and compare them in the paper
- [x] **Spin decay:** ω decays with friction; a stone stops rotating roughly when it stops translating
- [x] **Integrator:** fixed 10 ms step with exact stopping; results within ~2 mm of a 0.5 ms step
- [x] **Collisions:** exact time of impact within each step (handles fast hits and freeze chains), impulse response with e = 0.85, Coulomb friction between stones transfers spin
- [x] **Boundaries:** stones that touch the side boards or pass the back line are removed; hog-line rule
- [x] **Output:** full trajectory frames (for animation) and final state only (fast mode, for the optimizer)
- [x] **Tests:** determinism, momentum conserved in collisions, energy never increases, a straight no-spin shot travels in a straight line, mirror symmetry for opposite spin
- [x] **App (milestone M2):** manual throw with speed/aim/turn controls, live dashed path preview, animated playback with trail, whole-sheet overview, undo

### Phase 3: Calibration & validation (≈ 2 days; the main statistics content)

- [x] Gather reference numbers with citations (see `analysis/references.py`): a tracked draw trajectory (Jensen & Shegelski 2004), draw hog-to-hog ≈ 15 s on Beijing 2022 ice, curl ≈ 1.2 m (Nyberg et al. 2013), takeouts 6.5–12 s and a measured head-on collision (Leung et al. 2026)
- [x] Fit the model: speed-dependent friction and a curl exponent added; shape fitted to the tracked draw by indirect inference, level fitted to championship ice, standard errors by the delta method with Stage A uncertainty propagated (`analysis/calibrate.py`)
- [x] Validate on held-out quantities: mean deceleration, takeout interval times, release speed, rotations, split sensitivity, collision energy loss; friction law disagrees with Nyberg's tow test (documented)
- [x] Shot-level dataset found: CurlIT positions from the CSAS 2026 Data Challenge (mixed doubles, 26k throws). Loader with a verified coordinate conversion and execution ratings by shot type (`analysis/curlit.py`)
- [x] Sensitivity: weight matters ~12× more than line; execution-noise scenarios; parameter uncertainty is mostly ice speed, and adjusting weight to the ice leaves ~0.23 m of curl uncertainty (`analysis/sensitivity.py`)
- [x] Write-up: `analysis/CALIBRATION.md`
- [x] App shows the hog-to-hog time and where the stone would stop for the chosen weight

### Phase 4: Target specification + objective functions (≈ 2 days)

Users need to state what they want. A goal is a weighted list of terms, each giving a loss in meters and a pass/fail test (`engine/src/goals.ts`, write-up in `analysis/GOALS.md`):

- [x] **Draw to a spot:** distance from the thrown stone's final position to the target
- [x] **Take out stone X:** X must end out of play; optional shooter outcome (hit-and-stay, hit-and-roll to a spot, peel)
- [x] **Guard:** stop in a region in front of the house (center / left / right presets)
- [x] **Raise / tap back stone X to a spot**
- [x] **Composite "house state":** lie shot / lie n, keep stone Y in place, combined with weights
- [x] Constraint penalties: hog-line rule on every goal; protected stones
- [x] Loss shaping so a search can follow a miss: the simulator records the closest approach to every stone; tiers removed < touched < missed
- [x] Loss landscapes over speed × aim (`analysis/landscape.py`): one basin per turn in all four test situations; takeouts are a zero-loss plateau, so Phase 5 needs the robust objective to pick a good one

### Phase 5: Optimizer (≈ 2–3 days)

Search space: v0 (continuous), aim angle (continuous), spin ∈ {in-turn, out-turn} (discrete), plus spin rate if we want a third continuous variable.

Implemented in `engine/src/optimize.ts`; write-up in `analysis/OPTIMIZER.md`.

- [x] Run separately for each spin direction (in parallel, one Web Worker per turn)
- [x] Stage 1, global: 18 × 33 grid over (v², angle) with a coarse step
- [x] Stage 2, local: Nelder–Mead from the best few well-separated grid points
- [x] **Robust mode:** Nelder–Mead on _expected_ loss under release error (1% speed, 0.1° aim) using common random numbers from a symmetric Fibonacci lattice; success probability per shot. Best vs. safest (`analysis/optimizer.py`): e.g. "lie two" goes from a 54% draw to a 100% takeout
- [x] Return the top K distinct shots with success %, always including each turn's best
- [x] Web Worker with progress and cancellation; adaptive long steps for isolated stones (4–6× faster); ~1.2–2 s per search once warm
- [x] Minimal "Plan a shot" panel (goal list, stone picker, results that load into the throw controls); full goal mode is Phase 6

### Phase 6: UI / UX (≈ 4–5 days, overlaps with phases 2–5)

- [x] **Layout:** house view + whole-sheet strip, side panel with Setup / Plan / Throw tabs; stacks on tablets and phones
- [x] **Setup mode:** click to place, drag to move, right-click / Delete to remove, team toggle with stone counts, "Randomize" drawn from where stones lie in real games (aggregate CurlIT counts), 7 preset situations with fitting goals, clear
- [x] **Goal mode:** 8 goal types; click a stone to target it, click the ice to set a spot, shift-click to protect; overlay of target ring, spot with tolerance, guard area and protected stones
- [x] **Solve:** progress and cancel; suggested shots with turn, weight name, hog-to-hog time and success %; hover previews a suggestion's path, click loads it
- [x] **Playback:** 0.25×–8×, play / pause / replay, scrubber, trails for every stone that moved; score and goal show the pre-throw position until the replay ends
- [x] **Manual mode:** speed / aim / turn sliders with arrow-key nudges, dashed path and ghost stones where everything would stop
- [x] **Explainability:** "how forgiving" map of success over speed ±5% × aim ±0.6° around the chosen shot, with 1σ / 2σ release-error ellipses
- [x] Shareable state in the URL hash (stones in cm, team, goal); Share copies the link
- [x] Keyboard shortcuts (`?` lists them); undo/redo of every edit and throw

### Phase 7: Batch experiments for the paper (≈ 2 days)

Write-up in `analysis/EXPERIMENTS.md`.

- [x] Batch runner: 937 real game situations from CurlIT (perfect-rated throws, observed outcome = intent) on 12 parallel engine processes; engine `monteCarlo` and `bruteForce`; 6.6 M simulations, resumable (`analysis/experiments.py`)
- [x] Success by shot type and by house configuration (guards in front, stones in play), bootstrap CIs; best vs. robust shot (+14 points, CI 13–15); speed-only vs. aim-only error (placement shots fail on weight, hits on line); half / double error
- [x] Compared with real execution ratings: removal shots rank like real games (ρ = 0.90), placement shots don't (no sweeping, strict tolerance)
- [x] Optimizer vs. exhaustive grid on 234 scenarios: as good or better in 97%
- [x] Figures and tables (`analysis/experiments_report.py` → `results/experiments*.{json,csv}`, `figures/experiments_*.png`)

### Phase 8: Polish, deploy, docs (≈ 1–2 days)

- [x] Performance pass, measured in the browser: load 0.35–0.43 s, 90 kB gzipped; replays at ~80 fps; aim changes repaint in ~24 ms; the solver never blocks the main thread. Stone bodies are cached as sprites, and the main-thread engine warms up in idle time after load (first Throw tab ~0.2 s of work instead of a cold start). No WASM needed
- [x] Onboarding: first-visit card with the three steps; Help has "About the model" with sources
- [x] Phase 6 leftovers: the house view follows the stone during replays; the forgiveness map sits beside the sheet on wide screens
- [x] Error boundary with "Start over"; page description and social metadata
- [x] README with the demo, screenshots, model summary and how to run
- [ ] Production deploy is live at https://curling-shot-planner-app.netlify.app but **private** (Netlify login): publish it in the Netlify UI before sharing
- [x] Demo GIF and MP4 (`docs/demo.gif`, `docs/demo.mp4`) and screenshots (`docs/screenshots/`)

### Phase 9: Paper (≈ 3–4 days, start the outline early)

1. Introduction: curling strategy & shot selection; motivation
2. Background: physics of curling stones (why stones curl, existing models), prior analytics work
3. Physics model: equations, assumptions, parameters
4. Calibration & validation: fitted parameters, comparison to reference numbers, sensitivity plots
5. Shot optimization: problem formulation, objectives, search method, robust (noise-aware) optimization
6. Results: case studies (draw, takeout, guard, double), success-probability analysis, best vs. safest shot
7. The application: architecture, UI screenshots, link
8. Limitations & future work: ice variability, sweeping (not modeled), 3D effects, human-error estimates
9. References

---

## 3. Milestones

| Milestone | Contents                                                     | Target                            |
| --------- | ------------------------------------------------------------ | --------------------------------- |
| M1        | Repo + CI + Netlify "hello world"; sheet renders             | End of phase 0–1                  |
| M2        | Manual throw works with friction, curl, collisions; animated | **Before the check-in with Evan** |
| M3        | Calibrated engine + draw/takeout optimizer working           | Check-in or shortly after         |
| M4        | Full goal types, robust mode, polished UI, deployed          | ~1 week before paper due          |
| M5        | Batch experiments done, paper submitted                      | Paper deadline                    |

## 4. Risks & mitigations

- **Curl model realism.** Physicists still debate the mechanism. Mitigation: use an empirical model calibrated to observed behavior, and say so explicitly in the paper.
- **Optimizer stuck in local minima** (e.g. missing a double takeout). Mitigation: global seeding stage + multiple restarts + top-K diverse results.
- **Not enough "statistics" for the rubric.** Mitigation: Phases 3 and 7 (calibration fits, Monte Carlo success probabilities, sensitivity analysis) are first-class deliverables, not extras.
- **No real shot-level data.** Mitigation: check data availability in week 1. If none, cite reference values from the literature and broadcast timing.
- **Scope creep (sweeping, ice maps, multi-shot strategy).** Treat these as stretch goals only.

## 5. Stretch goals

- Sweeping model (reduces friction/curl over a segment; the optimizer can plan "throw + sweep")
- Variable ice (per-sheet μ/curl map)
- Two-shot lookahead / simple end-strategy search
- Mobile-friendly layout, PWA
