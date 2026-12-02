"""Published reference values used to calibrate and validate the physics model.

Every number here comes from a cited source. `sd` is the uncertainty we
assign for weighting; how it was chosen is noted next to it.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Ref:
    value: float
    sd: float
    source: str
    note: str = ""


SOURCES = {
    "jensen2004": (
        "Jensen, E. T., & Shegelski, M. R. A. (2004). The motion of curling rocks: "
        "experimental investigation and semi-phenomenological description. "
        "Canadian Journal of Physics, 82(10), 791-809. arXiv:2112.09835."
    ),
    "nyberg2013": (
        "Nyberg, H., Alfredson, S., Hogmark, S., & Jacobson, S. (2013). The asymmetrical "
        "friction mechanism that puts the curl in the curling stone. Wear, 301, 583-589. "
        "https://doi.org/10.1016/j.wear.2013.01.051"
    ),
    "penner2001": (
        "Penner, A. R. (2001). The physics of sliding cylinders and curling rocks. "
        "American Journal of Physics, 69(3), 332-339."
    ),
    "leung2026": (
        "Leung, D. D. V., Fusseis, F., & Butler, I. B. (2026). Where curling stones collide "
        "with rock mechanics: cyclical damage accumulation and fatigue in granitoids. "
        "Solid Earth, 17, 429-452. https://doi.org/10.5194/se-17-429-2026"
    ),
    "paulley2026": (
        "Paulley, G. (2026, July 6). Mapping delivery split times to hog-to-hog times. "
        "Throwing Rocks. https://glennpaulley.ca/curling/2026/07/06/"
        "mapping-delivery-split-times-to-hog-to-hog-times/ "
        "(summarizing Yang et al., 2023, Lubricants 11(9), 370, Beijing 2022 tracking data; "
        "and Sonobe et al., 2024, Sports Engineering 27, 31)"
    ),
    "paulley2024": (
        "Paulley, G., & Newhook, J. (2024, September 17). Ten reasons why an interval time "
        "might be inaccurate. Throwing Rocks. https://glennpaulley.ca/curling/2024/09/17/"
        "ten-reasons-why-an-interval-time-might-be-inaccurate/"
    ),
    "wcf_rules": "World Curling (2026). The Rules of Curling and Rules of Competition.",
    "csas2026": (
        "CSAS 2026 Data Challenge: curling shot-by-shot data from CurlIT "
        "(Beijing 2022; World Mixed Doubles 2023-2025). https://statds.org/events/csas2026/"
        "challenge.html; data at https://github.com/CSAS-Data-Challenge/2026"
    ),
}

# --- Stage A: one measured draw on pebbled club ice (Jensen & Shegelski 2004, Fig. 5) ---
# They fit y(t) = yF [1 - (1 - t/tF)^λy] (their Eq. 7) and x(t) with their Eq. 13.
JENSEN_DRAW = {
    # Read from Fig. 5 / Fig. 6 caption ("travelled for 24.1 s and rotated 2.7 times").
    "t_F": Ref(24.1, 0.2, "jensen2004", "stop time; sd ~ their ±0.03 s frame resolution plus stop-frame ambiguity"),
    "y_F": Ref(25.5, 0.3, "jensen2004", "distance travelled, read from Fig. 5 (y axis)"),
    # λy for this shot is 1.897 ± 0.004; across draws it ranged 1.77-1.90 (mean 1.84 ± 0.04).
    # We weight with the across-shot spread, since one shot stands in for 'a draw'.
    "lambda_y": Ref(1.897, 0.04, "jensen2004", "shape of y(t); sd = across-draw spread"),
    # Their best x(t) fit for this shot: λ = 1.43, a_T = 4.6e-3 m/s² -> x(tF) = 0.93 m; the last
    # plotted data point is ~0.8 m near t = 23 s. Fixed-λ fit gives 0.84 m.
    "x_F": Ref(0.86, 0.08, "jensen2004", "total curl; sd spans their two fits and the data"),
    # λ for x fits ranged 1.33 (RRSS) to 1.57 (spinner); 1.43 for this draw.
    "lambda_x": Ref(1.43, 0.10, "jensen2004", "shape of x(t) (Eq. 13)"),
    "rotations": Ref(2.7, 0.3, "jensen2004", "full turns; validation only"),
}

# --- Stage B: championship ice ---
CHAMPIONSHIP = {
    # "many (draw weight) shots occur with a hog-to-hog time of around 15 seconds" (Beijing 2022).
    "draw_hog_to_hog": Ref(15.0, 0.5, "paulley2026", "draw to the tee line; sd: 'around 15 s'"),
    # "typical curl distance of 1.2 m"; "typically slightly more than a metre".
    "draw_curl": Ref(1.2, 0.2, "nyberg2013", "over ~28 m from release"),
}

# --- Validation only (never fitted) ---
VALIDATION = {
    "takeout_hog_to_hog_min": Ref(6.5, 0.0, "leung2026", "'typical takeouts are 6.5-12 s'"),
    "takeout_hog_to_hog_max": Ref(12.0, 0.0, "leung2026", ""),
    "draw_release_speed_min": Ref(2.0, 0.0, "paulley2026", "release speed of a draw, 'decent ice' (Yang et al.)"),
    "draw_release_speed_max": Ref(2.1, 0.0, "paulley2026", ""),
    "mean_deceleration_min": Ref(0.057, 0.0, "paulley2026", "constant-deceleration fits (Sonobe et al.)"),
    "mean_deceleration_max": Ref(0.076, 0.0, "paulley2026", ""),
    "nyberg_mu_2ms": Ref(0.010, 0.001, "nyberg2013", "friction at 2 m/s, Fig. 7"),
    "nyberg_mu_05ms": Ref(0.020, 0.003, "nyberg2013", "friction at 0.5 m/s, scratched stone, Fig. 7"),
    "penner_alpha": Ref(0.0080, 0.0, "penner2001", "μ = α v^(-1/2), α in (m/s)^(1/2); via jensen2004"),
    # One head-on hit at 2.74 m/s: shooter 0.09 m/s and target 2.66 m/s after; ~6% energy lost.
    "collision_v_in": Ref(2.74, 0.0, "leung2026", "Exp. 2.13"),
    "collision_shooter_after": Ref(0.09, 0.0, "leung2026", ""),
    "collision_target_after": Ref(2.66, 0.0, "leung2026", ""),
    "collision_energy_loss": Ref(0.06, 0.0, "leung2026", "fraction, incl. ~1.5% to ice friction"),
    "draw_rotations_min": Ref(1.0, 0.0, "nyberg2013", "'1-3 rotations' release to house"),
    "draw_rotations_max": Ref(3.0, 0.0, "nyberg2013", ""),
    "split_sensitivity_ft": Ref(6.0, 0.0, "paulley2024", "0.1 s of split time ~ 6 ft at draw weight on keen ice"),
}

# Restitution set directly from the one measured head-on collision (no fit):
# e = (v_target - v_shooter) / v_in = (2.66 - 0.09) / 2.74.
RESTITUTION = (2.66 - 0.09) / 2.74
