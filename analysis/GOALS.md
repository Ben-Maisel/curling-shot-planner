# Goals as loss functions

This note is written as a draft of the paper's section on stating what a shot should do. The code is [engine/src/goals.ts](../engine/src/goals.ts). The numbers come from [results/landscape.json](results/landscape.json), produced by [landscape.py](landscape.py).

## 1. Formulation

A shot is a hog-line speed v, an aim angle θ and a turn (clockwise or counter-clockwise). Given the stones already in play, the simulator maps a shot to the position after everything stops. A **goal** turns that position into two things:

- a **loss** L(v, θ) ≥ 0, in meters, which the optimizer minimizes (Phase 5);
- a **pass/fail** judgment, which Phase 5 counts under execution noise to estimate a success probability.

A goal is a weighted sum of terms, L = Σ wᵢ·ℓᵢ. It succeeds only when every term is satisfied. Every goal also includes the hog-line rule.

| Term        | Loss ℓ (0 when fully met)                                                                                                                    | Satisfied when                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `drawTo`    | Distance from the thrown stone to the target                                                                                                 | Within 0.30 m (about one stone width)   |
| `inRegion`  | Distance to the region, plus 0.1 × distance to its center                                                                                    | The stone's center is inside the region |
| `remove`    | 0 if the stone is out of play. If hit but still in play: the distance it still had to go to leave play. If missed: 2.5 m + the miss distance | The stone is out of play                |
| `moveTo`    | Distance from the moved stone to its target. If missed: its starting distance + 0.5 m + the miss distance                                    | Within 0.30 m                           |
| `keep`      | How far the stone moved beyond 0.10 m                                                                                                        | It moved at most 0.10 m                 |
| `thrownOut` | The distance the thrown stone still had to go to leave play                                                                                  | The thrown stone is out of play         |
| `score`     | Stones short + opponent stones in the way + 0.5 × a continuous gap (see the code)                                                            | The team scores at least n              |
| hog rule    | 10 if the thrown stone is hogged                                                                                                             | Not hogged                              |

If the thrown stone leaves play when it shouldn't, the loss is 2 m plus how far from the target it left play.

Situations are built from these terms:

- draw to a spot (`drawTo`);
- center or corner guard (`inRegion`);
- takeout (`remove`): either alone or with the shooter's outcome added at weight 0.3. That outcome is hit-and-stay (`drawTo` the target's spot), hit-and-roll (`drawTo` a chosen spot) or peel (`thrownOut`);
- raise or tap-back (`moveTo`);
- lie shot or lie n (`score`);
- any of these combined with "don't disturb these stones" (`keep`).

### Shaping the loss

When a shot misses its stone entirely, the miss changes nothing about that stone, so a loss based only on where the stone ends up would be flat. An optimizer would get no direction from it. Instead, the simulator records how close the thrown stone came to every other stone. The loss for a miss is a fixed penalty plus that miss distance.

The penalty for missing (2.5 m) is chosen to be larger than the worst loss of a hit that leaves the stone in play. That worst case is the distance to the nearer side line, at most 2.23 m. So the losses fall into three tiers: removed < touched < missed. Within a tier, the loss still decreases toward the goal.

The tests in [engine/src/goals.test.ts](../engine/src/goals.test.ts) check this ordering and the other properties a search relies on.

## 2. What the landscapes look like

We evaluated four situations on a grid of 61 speeds × 81 aims (−4° to +4° in steps of 0.1°), for both turns, on championship ice:

- a draw to the button;
- a takeout of an open stone in the 4-foot;
- a center guard;
- a raise of a center guard to the button.

We measure the size of the success region in units where 1% of speed and 0.1° of aim both count as 1. The **margin** of a shot is how far its release can be off, in those units, before the shot fails.

| Situation (clockwise) | Success region | Most robust shot | Its margin | Separate basins |
| --------------------- | -------------- | ---------------- | ---------- | --------------- |
| Draw to the button    | 9.8            | 1.944 m/s, −2.6° | 0.6        | 1               |
| Takeout, open 4-foot  | 611            | 2.75 m/s, −1.3°  | 6.0        | 1 (plateau)     |
| Center guard          | 133            | 1.81 m/s, −3.2°  | 3.1        | 1               |
| Raise to the button   | 1.3            | 1.93 m/s, −0.9°  | 0.65       | 1               |

The counter-clockwise turn mirrors these. For the takeout, which isn't symmetric, the counts happen to be nearly the same: the hit window is about 1.1° wide for either turn, which is the angle two stone radii cover from 28 m away.

![Landscapes](figures/landscape.png)

### Findings

1. **One basin per turn in every case.**
   - Below 1 m of loss, each goal has a single local minimum or a single zero-loss plateau for each turn.
   - So a coarse grid followed by a local search, run once per turn, is enough for these situations. That is the plan for Phase 5.
   - Positions crowded with stones will be less tidy: hitting different stones first opens separate basins. Phase 5 should test those positions specifically.
2. **The loss is smooth at the scale a local search works on.**
   - Steps of 0.0005 m/s in speed and 0.01° in aim change the draw loss smoothly.
   - A step 5× finer than the default 10 ms changes it by less than 1 mm.
   - The only roughness is in the penalty zones, where the point at which a removed stone left play is resolved only to the time step.
3. **Shots differ in how forgiving they are, by orders of magnitude.**
   - An open takeout succeeds over a region about 60× larger than a draw to within one stone width of the button. Its most central version tolerates ±0.6° of aim or ±6% of speed.
   - A draw tolerates about 0.6% of speed before it ends up more than 0.3 m away.
   - A raise to the button is the least forgiving shot here. It has to get both the hit and the weight right, and on this grid only one or two cells succeed. Locating it needs the local refinement stage.
4. **Minimizing the loss alone doesn't pick a good takeout.**
   - Every shot in the takeout band has loss 0. The grid's first zero is at the band's edge (2.03 m/s, −2.8°), where a small error fails.
   - The most robust takeout, at 2.75 m/s in the middle of the band, is a much better choice.
   - This is the case for Phase 5's robust mode: minimize the _expected_ loss, or maximize the success probability, under execution noise instead of the loss of a perfect throw.

## 3. Limitations

- The tolerances (0.30 m for a draw, 0.10 m for a stone that must stay put) and the term weights are choices, not estimates. Success rates depend on them directly, so the paper should state them alongside any success probability.
- `score` counts stones but doesn't value them: being second shot is worth nothing extra. Strategy beyond the current shot is out of scope (see the stretch goals in the roadmap).
- The landscapes use four situations. Phase 7 runs the same kind of analysis over randomized positions.
