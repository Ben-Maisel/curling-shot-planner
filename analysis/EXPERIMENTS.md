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

**Scale.** That is about 7,900 simulations per scenario and 7.4 million in total. The run took 41 minutes on 12 engine processes.

**A note on the optimizer.** These results use the optimizer after a fix to its coarse grid, which now spaces speeds by where the stone would stop (see [OPTIMIZER.md](OPTIMIZER.md)). The first run of these experiments used speeds spaced evenly in v². That left about one grid row stopping anywhere in the house, so the search could miss draws when other stones offered competing outcomes. The fix mainly changed the guard results: 82% → 100% reproduced and 34% → 45% robust success. Every conclusion below held up under both versions; the numbers are from the corrected run.

**Statistics.** Means are over scenarios. 95% confidence intervals come from a bootstrap over scenarios (4,000 resamples). Group differences use Wilcoxon (paired) and Mann–Whitney tests. Real-world rates use every attempt of each shot type, at any rating (about 23,600 throws).

## 2. Results

| Shot type          | Reproduced | Best | Robust (95% CI) | Gain (95% CI) | Speed error only | Aim error only | ½× error | 2× error | Real: rated ≥ 3 | Real: rated 4 |
| ------------------ | ---------: | ---: | --------------- | ------------- | ---------------: | -------------: | -------: | -------: | --------------: | ------------: |
| Draw               |       100% |  48% | 60% (56–65)     | +12 (9–16)    |              65% |            86% |      80% |      33% |             75% |           55% |
| Guard              |       100% |  41% | 45% (43–47)     | +4 (2–6)      |              46% |            90% |      71% |      24% |             88% |           75% |
| Freeze             |       100% |  52% | 69% (64–74)     | +17 (14–22)   |              81% |            84% |      89% |      40% |             66% |           52% |
| Raise / tap-back   |        96% |  30% | 40% (35–45)     | +10 (6–15)    |              49% |            42% |      48% |      23% |             69% |           52% |
| Take-out           |        98% |  52% | 82% (76–87)     | +29 (25–34)   |              91% |            83% |      89% |      64% |             71% |           64% |
| Hit and roll       |        99% |  50% | 59% (53–64)     | +9 (6–12)     |              77% |            61% |      73% |      38% |             73% |           40% |
| Clearing           |        98% |  70% | 87% (83–91)     | +17 (13–22)   |              95% |            88% |      93% |      69% |             85% |           79% |
| Double take-out    |        94% |  41% | 54% (48–60)     | +13 (10–16)   |              75% |            55% |      65% |      37% |             50% |           44% |
| Promotion take-out |        94% |  34% | 48% (42–54)     | +14 (10–17)   |              72% |            48% |      60% |      33% |             43% |           35% |

Notes on the columns:

- **Reproduced:** the optimizer finds a perfect throw that achieves the intent.
- **Best, Robust and the four noise columns:** success rates under release error.
- **Gain:** robust minus best, in percentage points.

### 2.1 The model reproduces what elite players did

In 97.5% of scenarios, the optimizer finds a perfect throw that recreates the outcome a real player achieved. Every draw, guard and freeze is reproduced, and every other shot type is at 94% or higher. The misses are mostly doubles and promotions that depend on stone-to-stone contact the model doesn't reproduce exactly.

### 2.2 Planning for error is worth about 14 points

Across all scenarios, the robust shot succeeds **59.9%** of the time against **46.2%** for the best perfect-throw shot.

- That is a gain of **+13.7 points** (95% CI 12.5–15.1; Wilcoxon p < 10⁻⁷⁵).
- The gain is positive for every shot type. It is largest where a safer version of the shot exists:
  - take-out: +29, by hitting the middle of the target instead of its edge;
  - clearing and freeze: +17 each.
- It is smallest where the target is a single small spot:
  - guard: +4;
  - hit and roll: +9.
- In 29% of scenarios, the robust shot is thrown with the opposite turn from the perfect-throw shot.

**The cost.** The robust shot's perfect throw still achieves the goal in 73–97% of scenarios for most shot types, but only 45% for raises. The rest of the time, the robust optimum gives up a perfect throw's result to raise the average.

![Best vs robust](figures/experiments_best_vs_robust.png)

### 2.3 Weight or line: which error fails which shot

We threw the robust shot with only one kind of error.

- **Shots that place a stone fail mainly on weight.** With speed error only, versus aim error only:
  - a draw fails 35% of the time against 14%;
  - a guard fails 54% against 10%.
- **Shots that hit a stone fail mainly on line:**
  - take-out: 9% against 17%;
  - clearing: 5% against 12%;
  - hit and roll: 23% against 39%;
  - double take-out: 25% against 45%;
  - promotion take-out: 28% against 52%.
- **Raises and freezes need both:** raises fail 51% on weight and 58% on line, freezes 19% and 16%.

This agrees with how curlers describe these shots: draws are about weight and hits are about line. It is also why sweeping, which corrects weight but hardly affects line, matters most for draws.

Doubling the release error roughly halves the success of placement shots and of double and promotion take-outs. Take-outs and clearings hold up best, keeping 64% and 69% at double the error.

![Sensitivity](figures/experiments_sensitivity.png)

### 2.4 Guards in the way

We compared targets with another stone within a stone's width of the straight path from the hog line against targets with a clear path, within each shot type.

- A guard costs a **take-out** 39 points (96% → 57%, Mann–Whitney p < 10⁻¹⁴).
- It costs a **clearing** 33 points (92% → 59%, p < 10⁻⁵) and a **hit and roll** 24 points (66% → 42%, p < 10⁻⁴).
- It makes no significant difference to draws, freezes or guards (p > 0.1). Draws are aimed to curl around guards; hits mostly can't avoid them.

Pooling all draw-type shots together suggested that guarded draws are _easier_ (+18 points). That was a mix effect: guards themselves are rarely guarded and are the hardest draw-type shot. Within each shot type the effect disappears. Success also falls steadily as the house fills: for removal shots, from 85% with 0–3 stones in play to 50% with 10–12.

![Guards](figures/experiments_guarded.png)

### 2.5 Model difficulty vs. real execution

Across all nine shot types, the model's success rate doesn't track how often real attempts are rated 3 or 4 (Spearman ρ = 0.22, p = 0.58). The picture splits by kind of shot:

- **Removal shots** (take-out, hit and roll, clearing, double, promotion) rank the same way in the model and in real games: **ρ = 0.90, p = 0.04** (n = 5). From most to least reliable, both put clearing first and double and promotion take-outs last.
- **Placement shots** (draw, guard, freeze, raise) don't: ρ = −0.40 (n = 4, not significant). Real players rate 88% of guards 3 or better; the model makes 45% of them.

Two things in the model explain this, and section 2.3 supports both:

1. **No sweeping.** Placement shots fail mostly on weight, and weight is what sweepers fix after release. Hits fail on line, which sweeping hardly changes.
2. **A strict, fixed definition of success.** We require a draw to stop within 0.30 m of one exact spot. Observers rating a guard 3 or 4 accept a much wider area.

So the model's success rates are comparable to real ones for hits, and pessimistic for placement shots by a margin that is roughly the value of sweeping.

![Model vs real](figures/experiments_model_vs_real.png)

### 2.6 Is the optimizer reliable?

We ran an exhaustive grid of 6,642 shots on 234 scenarios, with the same stop-spaced speeds as the optimizer at finer resolution.

- The optimizer's perfect-throw loss was at least as good as the grid's best, to within 1 cm, in **98.7%** of them. It was strictly better in 36%, because it can search between grid points.
- The grid never found a successful shot the optimizer missed. The optimizer found one the grid missed in 3 scenarios.
- The optimizer's 64-point success estimates differ from the independent 200-throw Monte Carlo by 2.8 points on average.
- A scenario takes about 7,900 simulations, of which about 5,000 are the optimizer's.

## 3. Limitations

- **Intent is inferred only from perfect shots.** Positions where players chose a shot and executed it perfectly may be easier than average, so these success rates describe "shots that can be made" rather than all shots attempted.
- **Mixed doubles, not four-player play.** The data has fewer stones, pre-placed stones and different strategy. The model is calibrated to four-player championship ice.
- **The release error is assumed, not measured.** Comparisons between shots and with real rates are more robust to that assumption than absolute success rates are.
- **The model has no sweeping and no "spinner" shots.**
- **Ratings and success criteria differ.** The observers' 0–4 ratings are judgments, and our pass/fail tolerances are choices. The comparison in 2.5 is therefore about ranking, not levels.
