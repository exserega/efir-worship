"""Ровные часы показа. Поправка времени Windows не сдвигает таймеры и ролики."""

import time

_WALL = time.time_ns()
_STEADY = time.monotonic_ns()


def time_ns() -> int:
    """Время запуска сервера плюс прошедшее время без скачков системных часов."""
    return _WALL + time.monotonic_ns() - _STEADY


def now_ms() -> int:
    return time_ns() // 1_000_000


def wall_shift_ms() -> int:
    """На сколько часы Windows ушли от часов показа. Нужно отсчёту до времени суток."""
    shift = time.time_ns() // 1_000_000 - now_ms()
    # Доли секунды — погрешность двух замеров, а не поправка часов.
    return shift if abs(shift) > 100 else 0
