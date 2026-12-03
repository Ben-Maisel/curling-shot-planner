# Finding the shot: the optimizer

This note is written as a draft of the paper's section on shot optimization. The code is [engine/src/optimize.ts](../engine/src/optimize.ts). The numbers come from [results/optimizer.json](results/optimizer.json), produced by [optimizer.py](optimizer.py).

## 1. Problem

A shot is a hog-line speed v, an aim angle θ and a turn. Given a position and a goal (see [GOALS.md](GOALS.md)), we want

- **the best shot:** argmin over (v, θ) of L(v, θ), the loss of a perfect throw; and
- **the safest shot:** argmin over (v, θ) of E[L(v(1 + σᵥZ₁), θ + σ_θZ₂)], the expected loss when the release is off by Gaussian errors. We take σᵥ = 1% and σ_θ = 0.1°, the "moderate" scenario of the sensitivity analysis in [CALIBRATION.md](CALIBRATION.md).

For each candidate we also report its **success probability**: the share of noisy releases for which every term of the goal is satisfied.

## 2. Method

Each turn is searched separately, in three stages.

1. **Grid.**
   - 18 speeds × 33 aims over 1.5–4.0 m/s and −6° to +6°.
   - Speeds are spaced evenly in v², so they're roughly even in how far the stone travels.
   - The loss landscapes have one basin per turn ([GOALS.md](GOALS.md)), so the grid only has to land in it.
2. **Local search.**
   - Nelder–Mead from the three best grid points that are well separated.
   - Search units are 1% of a 2 m/s speed and 0.1° of aim.
   - Distinct optima become candidate shots.
3. **Robust refinement.**
   - For the best two candidates of each turn, Nelder–Mead again on the expected loss, estimated from 12 release errors.
   - The success probability is then estimated from 64 release errors.

**Release errors.** These are a deterministic sample, the same for every shot ("common random numbers"). They start from a Fibonacci lattice over the unit square, mapped through the normal quantile function. Each point is then reflected into all four sign combinations and rescaled, so the sample has exactly zero mean, unit variance and no speed–aim correlation. Two things follow:

- The expected loss is a smooth deterministic function that Nelder–Mead can minimize.
- Candidates are compared on the same errors, which removes most of the Monte Carlo noise from the comparison.

**Speed.** Most of a shot is the stone sliding down an empty sheet.

- While every moving stone is faster than 0.3 m/s and can't reach another stone within the step, the simulator takes 0.1 s steps with a second-order (midpoint) integrator.
- Near other stones and at low speed it uses the normal 10 ms step.
- Final positions land within 0.1 mm of a 2 ms fixed step on an open sheet, which is more accurate than the 10 ms fixed step (1 mm).
- Simulation is 4–6× faster: about 0.75 ms per shot with six stones in play.
- Animation still uses fixed steps.

In the app, the two turns run in parallel Web Workers. A warm search on the demo position takes about **1.2–2 s** (about 3,000 simulations). The first search after page load is slower, because the JavaScript engine has not yet optimized the code; the app runs a small warm-up search in the background to cover this.

## 3. Results

**The optimizer beats the dense grid.** On the four landscape situations, the best perfect-throw loss it finds is at least as good as the best point of the 61 × 81 grids from [landscape.py](landscape.py), with 25× fewer simulations:

- draw: 0.0003 m against the grid's 0.014 m;
- raise: 0.0003 m against 0.127 m;
- takeout and guard: 0 against ≤ 0.003 m.

**Best vs. safest.** We checked each shot independently against 1,000 fresh Gaussian release errors per noise level. These are not the optimizer's lattice. Standard errors are at most 1.6 percentage points.

| Situation                          | Best shot (perfect throw)           | Safest shot                      | Success: best → safest (1%, 0.1°) | (2%, 0.2°)    |
| ---------------------------------- | ----------------------------------- | -------------------------------- | --------------------------------- | ------------- |
| Draw to the button, open sheet     | 1.94 m/s, 2.43° right, ↺            | same                             | 38% → 40%                         | 18% → 18%     |
| Take out an open stone in the 4-ft | 2.16 m/s, 2.25° left (edge of band) | 2.34 m/s, 1.88° left             | 99% → 100%                        | 86% → 94%     |
| Center guard                       | 1.82 m/s, 2.50° left                | same                             | 100% → 100%                       | 88% → 89%     |
| Raise a guard to the button        | 1.94 m/s, 0.84° left                | 1.95 m/s, 0.79° left             | 18% → 18%                         | 5% → 4%       |
| Demo: take out the shot stone      | 2.16 m/s, 1.50° left                | 2.16 m/s, 1.30° left             | **80% → 98%**                     | 63% → 76%     |
| Demo: hit and stay                 | 3.97 m/s, 0.13° left                | 3.33 m/s, 0.14° left             | **65% → 89%**                     | 47% → 59%     |
| Demo: raise the red guard          | 1.94 m/s, 0.81° left                | 1.98 m/s, 0.59° left             | 13% → 13%                         | 6% → 6%       |
| Demo: lie two                      | 1.97 m/s, 4.12° left (a draw)       | 2.16 m/s, 1.30° left (a takeout) | **54% → 100%**                    | **23% → 87%** |

![Best vs safest](figures/optimizer_best_vs_safest.png)

### Findings

1. **When there is a safer way to do the same thing, robust optimization finds it, and the gains are large.**
   - The clearest case is "lie two" in the demo position. The perfect-throw optimum is a precise draw: Red's two shot stones would then be the thrown stone and one already there. It succeeds 54% of the time.
   - The robust optimum instead takes out the yellow shot stone, leaving Red's two stones in the house closest. It succeeds every time under the assumed error and 87% of the time at double it.
   - This is the "best vs. safest" distinction a skip makes, and the robust criterion produces it without being told which shot type to consider.
2. **For a takeout, robustness means hitting the middle of the target.**
   - Every clean hit has zero loss, so the perfect-throw optimum is wherever the search happens to stop, often near the edge of the band.
   - The robust optimum moves toward the middle. That raises success from 80% to 98% on the demo position and from 86% to 94% on an open takeout at double the error.
3. **For a draw or a raise there's nothing to trade.** The shot has a single target and the loss is a smooth bowl, so the best and safest shots coincide. Their success rates are set by how hard the shot is: 38–40% for a draw to within 0.3 m, 13–18% for a raise. Getting both the hit and the weight right compounds the errors.
4. **The optimizer's own success estimates hold up.** Its 64-point lattice estimates agree with the independent Monte Carlo to within 3 percentage points in every situation.

## 4. Limitations

- Success rates depend on the assumed release error, which is a scenario, not a measurement (see [CALIBRATION.md](CALIBRATION.md)), and on the tolerances in [GOALS.md](GOALS.md).
- The spin rate is fixed at its default. Searching over it is possible but adds little, because curl is nearly independent of rotation rate in this model.
- Positions crowded with stones may have more basins than the grid finds. Phase 7 will measure how often a much denser search finds a better shot on randomized positions.
- The model has no sweeping. Real curlers fix weight errors after release, so these success rates are pessimistic for draws in particular.
