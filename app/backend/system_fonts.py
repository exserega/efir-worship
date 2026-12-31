"""Имена доступных на пульте шрифтов. Файлы шрифтов остаются в Windows."""

import sys


def system_fonts() -> list[str]:
    if sys.platform != "win32":
        return []

    import ctypes as ct
    from ctypes import wintypes as win

    class LogFont(ct.Structure):
        _fields_ = [
            ("metrics", win.LONG * 5),
            ("italic", win.BYTE), ("underline", win.BYTE), ("strikeout", win.BYTE),
            ("charset", win.BYTE), ("precision", win.BYTE * 4),
            ("face", win.WCHAR * 32),
        ]

    names = set()
    callback = ct.WINFUNCTYPE(ct.c_int, ct.POINTER(LogFont), ct.c_void_p, win.DWORD, win.LPARAM)

    @callback
    def collect(font, _metrics, _kind, _data):
        # ENUMLOGFONTEXW начинается с LOGFONTW. Имена с @ — вертикальные варианты.
        family = font.contents.face
        if family and not family.startswith("@"):
            names.add(family)
        return 1

    gdi = ct.WinDLL("gdi32")
    gdi.CreateCompatibleDC.argtypes = [win.HDC]
    gdi.CreateCompatibleDC.restype = win.HDC
    gdi.DeleteDC.argtypes = [win.HDC]
    gdi.EnumFontFamiliesExW.argtypes = [win.HDC, ct.POINTER(LogFont), callback, win.LPARAM, win.DWORD]
    dc = gdi.CreateCompatibleDC(None)
    if not dc:
        return []
    try:
        query = LogFont(charset=1)  # DEFAULT_CHARSET
        gdi.EnumFontFamiliesExW(dc, ct.byref(query), collect, 0, 0)
    finally:
        gdi.DeleteDC(dc)
    return sorted(names, key=str.casefold)
