"""Jensen & Shegelski (2004) trajectory forms, used as summary-statistic estimators.

Their Eq. 7 for the distance travelled and Eq. 13 for the sideways curl:

    y(t) = yF [1 - (1 - t/tF)^λy]
    x(t) = ½ aT tF² ( u² - (1-λ)/(2-λ) [ u² + 2/(1-λ) ( u - (1 - (1-u)^λ)/λ ) ] ),  u = t/tF

Fitting these to a trajectory gives (yF, λy) and (aT, λx). Applying the same fits
to simulated and measured shots lets us compare like with like (indirect inference).
"""

from __future__ import annotations

import numpy as np
from scipy.optimize import curve_fit


def y_curve(t: np.ndarray, y_f: float, lam: float, t_f: float) -> np.ndarray:
    u = np.clip(t / t_f, 0.0, 1.0)
    return y_f * (1.0 - (1.0 - u) ** lam)


def x_curve(t: np.ndarray, a_t: float, lam: float, t_f: float) -> np.ndarray:
    u = np.clip(t / t_f, 0.0, 1.0)
    inner = u**2 + 2.0 / (1.0 - lam) * (u - (1.0 - (1.0 - u) ** lam) / lam)
    return 0.5 * a_t * t_f**2 * (u**2 - (1.0 - lam) / (2.0 - lam) * inner)


def fit_y(t: np.ndarray, y: np.ndarray, t_f: float) -> tuple[float, float]:
    """Returns (yF, λy) for a trajectory that stopped at t_f."""
    (y_f, lam), _ = curve_fit(lambda tt, a, b: y_curve(tt, a, b, t_f), t, y, p0=(y[-1], 1.9))
    return float(y_f), float(lam)


def fit_x(t: np.ndarray, x: np.ndarray, t_f: float) -> tuple[float, float]:
    """Returns (aT, λx). λ near 1 is a removable singularity; keep the start away from it."""
    sign = 1.0 if x[-1] >= 0 else -1.0
    (a_t, lam), _ = curve_fit(
        lambda tt, a, b: x_curve(tt, a, b, t_f),
        t,
        sign * x,
        p0=(5e-3, 1.5),
        bounds=([0.0, 1.01], [1.0, 1.99]),
    )
    return float(a_t), float(lam)
