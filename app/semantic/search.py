"""Три разных адреса с лучшим сходством в разрешённом переводе."""

import numpy as np


def top(matrix, refs, vector, allowed=None):
    scores = matrix @ vector
    if allowed is not None:
        scores[~allowed] = -np.inf
    # Сначала проверяем верхушку. При множестве переводов один адрес
    # может занять больше 12 позиций, тогда расширяем выборку.
    count = min(12, len(scores))
    while count:
        indices = np.argpartition(-scores, count - 1)[:count]
        best = {}
        for i in indices[np.argsort(-scores[indices])]:
            if not np.isfinite(scores[i]):
                break
            best.setdefault(refs[i], float(scores[i]))
            if len(best) == 3:
                break
        if len(best) == 3 or count == len(scores) or not np.isfinite(scores[indices]).all():
            return list(best.items())
        count = min(count * 2, len(scores))
    return []
