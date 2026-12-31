"""Политики подсказок для стенда. Команд показа здесь нет."""

from math import isfinite


def fuse(lexical, semantic):
    """Объединяем позиции адресов, не складывая несопоставимые оценки."""
    scores = {}
    for ranking in (lexical, semantic):
        for rank, ref in enumerate(ranking, 1):
            scores[ref] = scores.get(ref, 0) + 1 / (60 + rank)
    return sorted(scores, key=scores.get, reverse=True)[:3]


def calibrate(negative_scores):
    # Строгий порог выше максимума на заранее выделенных отрицательных запросах.
    if not negative_scores or not all(map(isfinite, negative_scores)):
        raise ValueError("Нет корректных замеров для выбора порога")
    return max(negative_scores)


def accepted(hits, threshold):
    return [ref for ref, score in hits if isfinite(score) and score > threshold][:3]


def suggest(words, infer, threshold):
    """Резервный поиск только для пустой выдачи по словам."""
    if words:
        return words
    try:
        return accepted(infer(), threshold)
    except (OSError, ValueError, RuntimeError, ImportError):
        return []
