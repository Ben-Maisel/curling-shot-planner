# Calibration and validation of the stone model

This note is written as a draft of the paper's calibration section. Numbers come from [results/calibration.json](results/calibration.json) and [results/sensitivity.json](results/sensitivity.json), produced by [calibrate.py](calibrate.py) and [sensitivity.py](sensitivity.py).

## 1. Model

Each stone slides under three effects ([engine/src/physics.ts](../engine/src/physics.ts)):

- **Friction that depends on speed:** μ(v) = μ₁ · v^φ. This is the form Penner (2001) and Jensen & Shegelski (2004) use. φ = 0 is ordinary "dry" friction. φ < 0 means friction rises as the stone slows.
- **Curl:** a sideways acceleration perpendicular to the velocity, a = k · f(ω) / (v + ε)^β. The term f(ω) carries the sign of the rotation and saturates at small spin, because curl is nearly independent of rotation rate (Nyberg et al. 2013; Jensen & Shegelski 2004). β = 0 is the constant sideways force Jensen & Shegelski fit. Larger β pushes more of the curl to the end of the shot.
- **Spin decay:** friction on the running band keeps ω/v roughly constant while sliding, so rotation and translation stop together. Jensen & Shegelski observed this on pebbled ice.

Collisions use an impulse with restitution e and Coulomb friction between stones.

## 2. Calibration

| Parameter                               | Fitted to                                          | Estimate (± s.e.)                    |
| --------------------------------------- | -------------------------------------------------- | ------------------------------------ |
| φ, friction exponent                    | Shape of distance vs. time, tracked draw (Stage A) | −0.124 ± 0.093                       |
| β, curl exponent                        | Shape of curl vs. time, tracked draw (Stage A)     | 0.64 ± 0.14                          |
| μ₁, friction at 1 m/s, championship ice | Draw hog-to-hog ≈ 15 s (Stage B)                   | 0.00694 ± 0.00050                    |
| k, curl strength, championship ice      | Draw curl ≈ 1.2 m (Stage B)                        | 0.00709 ± 0.00137                    |
| e, restitution                          | One measured head-on collision                     | 0.938 (set directly)                 |
| μ₁ and k on club ice                    | Stage A                                            | 0.00825 ± 0.00028, 0.00679 ± 0.00070 |

Assumed, not fitted: friction floor 0.05 m/s, ε = 0.1 m/s, stone-stone friction 0.15, I = ½MR², running band radius 6.35 cm.

### Stage A: shape, from one tracked draw on club ice

Jensen & Shegelski (2004, Fig. 5) video-tracked a draw on pebbled ice. It travelled 25.5 m in 24.1 s with 2.7 turns. They summarized it by fitting two curves:

- **Distance:** y(t) = y_F [1 − (1 − t/t_F)^λy], with λy = 1.897 (their Eq. 7). λy = 2 would mean constant friction.
- **Curl:** their Eq. 13 gives λx = 1.43 and a total curl of about 0.86 m.

We use **indirect inference**:

1. Simulate a draw.
2. Apply the same two curve fits to the simulated trajectory ([jensen.py](jensen.py)).
3. Solve for the parameters (release speed, μ₁, φ, k, β) that reproduce their five summary statistics (t_F, y_F, λy, x_F, λx).

The system is exactly identified, five equations in five unknowns, and all five are matched to within numerical precision. Standard errors come from the delta method, Cov = (JᵀJ)⁻¹, where J is the Jacobian of the residuals scaled by our assigned uncertainties (see [references.py](references.py) for each and its rationale).

Release speed and μ₁ are strongly correlated (r = 0.97). A faster throw on slower ice gives almost the same shot. The shape parameters are only weakly correlated with each other (φ–β, r = −0.26).

![Stage A fit](figures/calibration_stage_a.png)

The data reject both Phase 2 placeholders:

- **Friction rises slightly as the stone slows.** φ < 0, though φ = 0 is within 1.3 s.e.
- **Curl is less concentrated at the end** than a 1/v law would make it. β ≈ 0.64, not 1.

### Stage B: level, on championship ice

Arena ice is faster than club ice. We keep the shape exponents (φ, β) and solve for μ₁ and k so that a draw to the tee:

- takes about **15 s hog-to-hog**, which is typical of draw-weight shots in Beijing 2022 tracking data (Yang et al. 2023, as summarized by Paulley 2026);
- **curls about 1.2 m** (Nyberg et al. 2013).

The uncertainty in φ and β from Stage A is carried into Stage B. We re-solve Stage B on 25 draws of (φ, β) from their sampling distribution and add the variance of those solutions to the point fit's covariance (law of total variance).

![Friction and curl laws](figures/calibration_laws.png)

### Restitution

Leung et al. (2026) filmed head-on collisions at 40,000 fps. In their Experiment 2.13 a 2.74 m/s stone stopped to 0.09 m/s and sent the target off at 2.66 m/s. That gives e = (2.66 − 0.09)/2.74 = 0.938, which we use directly. It is a single measurement, which is the weakest-supported parameter value in the model.

## 3. Validation (never used in fitting)

| Check                                               | Model                                        | Reference                                                                                                                                    |                                                  |
| --------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Mean deceleration of a tee draw                     | 0.070 m/s²                                   | 0.057–0.076 m/s² (Sonobe et al. 2024, via Paulley 2026)                                                                                      | ✓                                                |
| Hog-line speed of a tee draw                        | 1.95 m/s                                     | Release speed 2.0–2.1 m/s (Yang et al. 2023, via Paulley 2026). Release comes before the hog line, so a slightly lower hog speed is expected | ✓                                                |
| Takeouts with 6.5–12 s hog-to-hog                   | All carry past the back line (2.21–3.56 m/s) | "Typical takeouts are 6.5–12 s" (Leung et al. 2026)                                                                                          | ✓                                                |
| Lightest weight that leaves play                    | 14.1 s hog-to-hog                            | Between takeout and draw weights                                                                                                             | ✓                                                |
| Rotations of a draw at the default spin (1.0 rad/s) | 2.4 turns                                    | 1–3 (Nyberg et al. 2013); 2.7 (Jensen & Shegelski 2004)                                                                                      | ✓ (spin rate is an input)                        |
| Effect of 0.1 s on the delivery split               | 4.5 ft short                                 | About 6 ft at draw weight on keen ice (Paulley & Newhook 2024)                                                                               | ≈ (the split-to-speed conversion is approximate) |
| Head-on hit at 2.74 m/s                             | 0.085 / 2.655 m/s after, 6.0% energy lost    | 0.09 / 2.66 m/s, about 6% (Leung et al. 2026)                                                                                                | ✓ (e is set from this)                           |
| Friction at 2 m/s and 0.5 m/s                       | 0.0064, 0.0076                               | 0.010, about 0.020 (Nyberg et al. 2013, towed non-rotating stone)                                                                            | ✗                                                |

**The friction mismatch is a real tension between sources, not a fitting error.**

- Nyberg's tow test implies friction rising sharply at low speed (about v^−0.5, like Penner's model).
- Jensen & Shegelski's free-sliding trajectories imply a much weaker rise (λy ≈ 1.84–1.90, so φ ≈ −0.1 to −0.2).
- Nyberg's friction level would stop a draw well short of the 15 s hog-to-hog seen on championship ice.

We calibrate to the free-sliding data because that is the motion we simulate.

![Interval chart](figures/calibration_interval_chart.png)

## 4. Sensitivity: how forgiving is a draw?

For a draw to the button on championship ice:

- **Weight matters about 12× more than line.** A 1% speed error moves the stop 0.60 m along the sheet. A 0.1° aim error moves it 0.05 m across.
- **Execution noise.** We have no direct measurement of elite release variability, so these are stated scenarios. Each row is 600 simulated draws:

| Release error (1 s.d.) | In the house | In the 4-foot | Out of play | s.d. length | s.d. line |
| ---------------------- | ------------ | ------------- | ----------- | ----------- | --------- |
| ±0.5% speed, ±0.05°    | 100%         | 99%           | 0%          | 0.28 m      | 0.02 m    |
| ±1% speed, ±0.1°       | 100%         | 76%           | 0%          | 0.63 m      | 0.05 m    |
| ±2% speed, ±0.2°       | 90%          | 45%           | 6%          | 1.07 m      | 0.10 m    |

- **Model uncertainty.** Throwing the identical shot under parameters drawn from their calibrated uncertainty spreads the stop by 1.56 m in length (21% end out of play), more than any execution scenario. Almost all of that is uncertainty about **ice speed**. If the thrower adjusts weight to each sampled ice, as curlers do by timing stones, the length uncertainty falls to 1 cm. What remains is 0.23 m of uncertainty in the **curl**, the part a skip still has to read.

  This suggests the planner should take ice speed (a draw's hog-to-hog time) as an input, and treat curl as the main modeling uncertainty.

![Dispersion](figures/sensitivity_dispersion.png)
![Sweeps](figures/sensitivity_sweeps.png)

## 5. Real-game data

[curlit.py](curlit.py) loads the CurlIT shot-by-shot positions released for the CSAS 2026 Data Challenge: mixed doubles, Beijing 2022 and the World Mixed Doubles Championships 2023–2025, 26,370 throws. We derived the coordinate system from the data and checked it twice:

- **Scale:** the pre-placed mixed-doubles stone sits where the rules put it, about 1.52 ft behind the tee.
- **Orientation:** power-play stones lie on the documented side.
- **Cross-check:** after conversion, the farthest stone in play sits exactly at the back-line limit, 1.97 m from the tee.

The execution ratings give a baseline for Phase 7. For example, 76% of draws and 71% of take-outs are rated 3 or 4 out of 4, but only 50% of double take-outs.

![CurlIT overview](figures/curlit_overview.png)

## 6. Limitations

- Stage A uses a single tracked draw on one club's ice. The shape exponents carry its idiosyncrasies.
- Restitution comes from one collision, and stone-stone friction is assumed.
- No sweeping, no variation in the ice across the sheet, and no "spinner" behavior. Jensen & Shegelski saw curl roughly double at 50–80 turns, which our saturating f(ω) cannot produce.
- Calibration targets such as "around 15 s" and "1.2 m" are typical values, not distributions. The standard errors depend on the uncertainties we assigned to them (documented in [references.py](references.py)).

## References

See `SOURCES` in [references.py](references.py) for the full list: Jensen & Shegelski (2004); Nyberg et al. (2013); Penner (2001); Leung, Fusseis & Butler (2026); Paulley (2026), summarizing Yang et al. (2023) and Sonobe et al. (2024); Paulley & Newhook (2024); World Curling rules; CSAS 2026 Data Challenge.
