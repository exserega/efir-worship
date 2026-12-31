"""Служебные знаки из Word и PDF, которые экран показывает квадратом."""

from pydantic import BeforeValidator

BREAKS = dict.fromkeys(map(ord, "\v\f\x85\u2028\u2029"), "\n")
CONTROLS = {code: " " for code in (*range(9), *range(14, 32), 127)}


def visible(value):
    """Меняет знаки один к одному: оформление фрагментов хранит номера букв."""
    return value.translate(BREAKS | CONTROLS) if isinstance(value, str) else value


Visible = BeforeValidator(visible)
