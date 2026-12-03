# Batch experiments on real game situations

This note is written as a draft of the paper's results section. The code is [experiments.py](experiments.py), which runs the scenarios, and [experiments_report.py](experiments_report.py), which produces the tables and figures. The numbers come from [results/experiments.json](results/experiments.json) and [results/experiments_by_shot_type.csv](results/experiments_by_shot_type.csv).

## 1. Design

**Scenarios from real games.** The CurlIT data ([curlit.py](curlit.py)) records the position after every throw at the Beijing 2022 Olympics and the 2023–2025 World Mixed Doubles Championships. So the position before throw k is the record after throw k−1. Each throw also records:

- the shot type the thrower attempted;
- an execution rating from 0 to 4.

**Reading intent from perfect shots.** A miss doesn't reveal what was intended. But for throws rated 4/4, we take the observed outcome as the intent:

| Shot type                                               | Goal                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------- |
| Draw, Guard, Freeze                                     | Stop within 0.30 m of where the thrown stone actually stopped             |
| Take-out, Clearing, Double take-out, Promotion take-out | Remove every stone that actually left play                                |
| Hit and roll                                            | The same, and roll to within 0.60 m of where the shooter actually stopped |
| Raise / tap-back                                        | Move the stone that moved most to within 0.30 m of where it went          |

**Sample.** We sampled 110 perfect-rated throws per shot type, or all 57 freezes, for **937 scenarios**.

- The thrower's stones are "red".
- Recorded stones that overlap (measurement error, about 1–3 cm) were pushed apart.
- The 0.3% of positions that overlap by more than 5 cm were dropped.
- All runs use the calibrated championship-ice model.

**Per scenario:**

1. Run the optimizer twice: once for the **best** shot (a perfect throw) and once for the **robust** shot (release error of 1% speed and 0.1° aim, 1 s.d.).
2. Throw each shot 200 times with independent Gaussian release errors. The two shots share random draws, so the comparison is paired.
3. Throw the robust shot 200 times more under each of four noise settings:
   - speed error only;
   - aim error only;
   - half the release error;
   - double the release error.
4. For one scenario in four (234 in all), also run an exhaustive grid search: 2 turns × 41 speeds × 81 aims.

**Scale.** That is about 7,000 simulations per scenario and 6.6 million in total. The run took 31 minutes on 12 engine processes.

**Statistics.** Means are over scenarios. 95% confidence intervals come from a bootstrap over scenarios (4,000 resamples). Group differences use Wilcoxon (paired) and Mann–Whitney tests. Real-world rates use every attempt of each shot type, at any rating (about 23,600 throws).

## 2. Results

| Shot type          | Reproduced | Best | Robust (95% CI) | Gain (95% CI) | Speed error only | Aim error only | ½× error | 2× error | Real: rated ≥ 3 | Real: rated 4 |
| ------------------ | ---------: | ---: | --------------- | ------------- | ---------------: | -------------: | -------: | -------: | --------------: | ------------: |
| Draw               |        99% |  46% | 58% (53–63)     | +12 (9–16)    |              62% |            79% |      75% |      32% |             75% |           55% |
| Guard              |        82% |  29% | 34% (30–37)     | +5 (3–7)      |              37% |            59% |      49% |      19% |             88% |           75% |
| Freeze             |       100% |  51% | 72% (67–76)     | +21 (18–25)   |              83% |            86% |      91% |      41% |             66% |           52% |
| Raise / tap-back   |        96% |  31% | 38% (33–44)     | +8 (4–12)     |              49% |            39% |      46% |      22% |             69% |           52% |
| Take-out           |        98% |  62% | 82% (76–87)     | +20 (15–24)   |              93% |            82% |      89% |      65% |             71% |           64% |
| Hit and roll       |        96% |  49% | 58% (53–63)     | +9 (6–12)     |              73% |            60% |      71% |      38% |             73% |           40% |
| Clearing           |        99% |  59% | 85% (81–90)     | +27 (23–30)   |              95% |            86% |      92% |      64% |             85% |           79% |
| Double take-out    |        95% |  37% | 52% (46–58)     | +15 (12–18)   |              73% |            53% |      64% |      35% |             50% |           44% |
| Promotion take-out |        94% |  34% | 47% (41–54)     | +14 (11–17)   |              72% |            48% |      59% |      32% |             43% |           35% |

Notes on the columns:

- **Reproduced:** the optimizer finds a perfect throw that achieves the intent.
- **Best, Robust and the four noise columns:** success rates under release error.
- **Gain:** robust minus best, in percentage points.

### 2.1 The model reproduces what elite players did

In 95% of scenarios, the optimizer finds a perfect throw that recreates the outcome a real player achieved. For most shot types the rate is 93–100%.

Guards are the exception, at 82%. Some recorded guards stopped where a straight-sliding stone can't get to, behind other guards, or got there after touching another stone. The model doesn't do either.

### 2.2 Planning for error is worth about 14 points

Across all scenarios, the robust shot succeeds **57.6%** of the time against **43.5%** for the best perfect-throw shot.

- That is a gain of **+14.1 points** (95% CI 12.9–15.3; Wilcoxon p < 10⁻⁸⁰).
- The gain is positive for every shot type. It is largest where a safer version of the shot exists:
  - clearing: +27;
  - freeze: +21;
  - take-out: +20, by hitting the middle of the target instead of its edge.
- It is smallest where the target is a single small spot:
  - guard: +5;
  - raise: +8.
- In 30% of scenarios, the robust shot is thrown with the opposite turn from the perfect-throw shot.

**The cost.** The robust shot's perfect throw still achieves the goal in 47–96% of scenarios, depending on shot type. The rest of the time, the robust optimum gives up a perfect throw's result to raise the average.

![Best vs robust](figures/experiments_best_vs_robust.png)

### 2.3 Weight or line: which error fails which shot

We threw the robust shot with only one kind of error.

- **Shots that place a stone fail mainly on weight.** With speed error only, versus aim error only:
  - a draw fails 38% of the time against 21%;
  - a guard fails 63% against 41%.
- **Shots that hit a stone fail mainly on line:**
  - take-out: 8% against 18%;
  - clearing: 6% against 14%;
  - double take-out: 27% against 47%;
  - promotion take-out: 28% against 52%.
- **Raises need both,** failing 51% on weight and 61% on line.

This agrees with how curlers describe these shots: draws are about weight and hits are about line. It is also why sweeping, which corrects weight but hardly affects line, matters most for draws.

Doubling the release error roughly halves the success of placement shots and of double and promotion take-outs. Take-outs and clearings hold up best, keeping 65% and 64% at double the error.

![Sensitivity](figures/experiments_sensitivity.png)

### 2.4 Guards in the way

We compared targets with another stone within a stone's width of the straight path from the hog line against targets with a clear path, within each shot type.

- A guard costs a **take-out** 39 points (96% → 57%, Mann–Whitney p < 10⁻¹⁴).
- It costs a **clearing** 33 points and a **hit and roll** 29 points (both p < 10⁻⁵).
- It makes no significant difference to draws, freezes or guards (p > 0.1). Draws are aimed to curl around guards; hits mostly can't avoid them.

Pooling all draw-type shots together suggested that guarded draws are _easier_ (+18 points). That was a mix effect: guards themselves are rarely guarded and are the hardest draw-type shot. Within each shot type the effect disappears. Success also falls steadily as the house fills: for removal shots, from 84% with 0–3 stones in play to 51% with 10–12.

![Guards](figures/experiments_guarded.png)

### 2.5 Model difficulty vs. real execution

Across all nine shot types, the model's success rate doesn't track how often real attempts are rated 3 or 4 (Spearman ρ = 0.12, p = 0.77). The picture splits cleanly by kind of shot:

- **Removal shots** (take-out, hit and roll, clearing, double, promotion) rank the same way in the model and in real games: **ρ = 0.90, p = 0.04** (n = 5). From most to least reliable, both put clearing first and double and promotion take-outs last.
- **Placement shots** (draw, guard, freeze, raise) rank in the opposite order: ρ = −0.80 (n = 4, not significant). Real players rate 88% of guards 3 or better; the model makes 34% of them.

Two things in the model explain this, and section 2.3 supports both:

1. **No sweeping.** Placement shots fail mostly on weight, and weight is what sweepers fix after release. Hits fail on line, which sweeping hardly changes.
2. **A strict, fixed definition of success.** We require a draw to stop within 0.30 m of one exact spot. Observers rating a guard 3 or 4 accept a much wider area.

So the model's success rates are comparable to real ones for hits, and pessimistic for placement shots by a margin that is roughly the value of sweeping.

![Model vs real](figures/experiments_model_vs_real.png)

### 2.6 Is the optimizer reliable?

We ran an exhaustive grid of 6,642 shots on 234 scenarios.

- The optimizer's perfect-throw loss was at least as good as the grid's best, to within 1 cm, in **97.4%** of them. It was strictly better in 35%, because it can search between grid points.
- It found a successful shot the grid missed in 16 scenarios. The grid found one the optimizer missed in 4 (1.7%).
- The optimizer's 64-point success estimates differ from the independent 200-throw Monte Carlo by 2.7 points on average.
- A scenario takes about 7,000 simulations, of which about 4,100 are the optimizer's.

## 3. Limitations

- **Intent is inferred only from perfect shots.** Positions where players chose a shot and executed it perfectly may be easier than average, so these success rates describe "shots that can be made" rather than all shots attempted.
- **Mixed doubles, not four-player play.** The data has fewer stones, pre-placed stones and different strategy. The model is calibrated to four-player championship ice.
- **The release error is assumed, not measured.** Comparisons between shots and with real rates are more robust to that assumption than absolute success rates are.
- **The model has no sweeping and no "spinner" shots.**
- **Ratings and success criteria differ.** The observers' 0–4 ratings are judgments, and our pass/fail tolerances are choices. The comparison in 2.5 is therefore about ranking, not levels.
