from pathlib import Path


DECODER = Path(__file__).resolve().parents[1] / 'frontend/node_modules/jsqr/dist/jsQR.js'


def close_feeds(tab):
    # При уходе со страницы Chrome на Windows может сбросить TCP раньше
    # ответа сервера на закрытие WebSocket. Дожидаемся завершения обмена.
    tab.evaluate("() => window.feeds.forEach(socket => socket.close(1000))")
    tab.wait_for_function("window.feeds.size === 0", polling=25)
