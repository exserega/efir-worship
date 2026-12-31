from http.client import HTTPConnection, HTTPException
import json
import re
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field

from backend.domain import ScriptureText

MESSAGE = "Эфир — Писание"
TOKENS = ("Scripture", "Reference")
TOKEN_PAIR = re.compile(r"\s*\{(Scripture|Reference)\}(\s*)\{(Scripture|Reference)\}\s*")
Port = Annotated[int, Field(ge=1, le=65535)]


class Destination(BaseModel):
    port: Port = 50001


class ShowVerse(Destination):
    verse: ScriptureText


class BridgeError(Exception):
    pass


class ProPresenter:
    def __init__(self, port: int):
        self.port = port

    def request(self, method: str, path: str, data=None):
        connection = HTTPConnection("127.0.0.1", self.port, timeout=2)
        try:
            headers = {"Accept": "application/json"}
            body = None
            if data is not None:
                body = json.dumps(data, ensure_ascii=False).encode("utf-8")
                headers["Content-Type"] = "application/json"
            connection.request(method, path, body=body, headers=headers)
            response = connection.getresponse()
            if not 200 <= response.status < 300:
                raise BridgeError(f"ProPresenter вернул HTTP {response.status}. Проверьте порт и настройки API.")
            payload = response.read(2_000_001)
            if len(payload) > 2_000_000:
                raise BridgeError("Ответ ProPresenter слишком велик.")
            return json.loads(payload) if payload and "json" in response.getheader("Content-Type", "").lower() else None
        except (OSError, HTTPException):
            raise BridgeError(
                f"ProPresenter не ответил на порту {self.port}. Проверьте программу и порт API в настройках сети."
            ) from None
        except (ValueError, UnicodeError):
            raise BridgeError("ProPresenter вернул неожиданный ответ.") from None
        finally:
            connection.close()

    def template(self):
        messages = self.request("GET", "/v1/messages")
        if not isinstance(messages, list):
            raise BridgeError("По этому порту не удалось прочитать список сообщений ProPresenter.")
        matches = [
            message for message in messages if isinstance(message, dict)
            and isinstance(message.get("id"), dict) and message["id"].get("name") == MESSAGE
        ]
        if not matches:
            return None
        if len(matches) != 1:
            raise BridgeError(f"Оставьте одно сообщение «{MESSAGE}» в ProPresenter.")
        message = matches[0]
        try:
            uid = str(UUID(message["id"]["uuid"])).upper()
        except (ValueError, TypeError, KeyError, AttributeError):
            raise BridgeError("У сообщения «Эфир — Писание» отсутствует корректный идентификатор.") from None
        return message, uid

    @staticmethod
    def configured_tokens(message):
        pattern = message.get("message")
        match = TOKEN_PAIR.fullmatch(pattern) if isinstance(pattern, str) else None
        if not match or match[1] == match[3]:
            return None
        tokens = message.get("tokens")
        if tokens:
            if not isinstance(tokens, list):
                return None
            text_names = [token.get("name") for token in tokens
                          if isinstance(token, dict) and isinstance(token.get("text"), dict)]
            if any(name not in text_names for name in TOKENS):
                return None
        return match

    def status(self):
        version = self.request("GET", "/version")
        if not isinstance(version, dict) or version.get("api_version") != "v1":
            raise BridgeError("На этом порту не найден ProPresenter API v1.")
        template = self.template()
        return {
            "version": version.get("host_description") or "ProPresenter",
            "template": "missing" if template is None else "ready" if self.configured_tokens(template[0]) else "invalid",
            "active": bool(template and template[0].get("is_active")),
        }

    def show(self, verse: ScriptureText):
        template = self.template()
        match = self.configured_tokens(template[0]) if template else None
        if not template or not match:
            raise BridgeError(f"Подготовьте сообщение «{MESSAGE}» с текстовыми токенами Scripture и Reference.")
        values = {"Scripture": verse.text, "Reference": verse.reference}
        if not match[2]:
            values[match[3]] = "\n" + values[match[3]]
        self.request("POST", f"/v1/message/{template[1]}/trigger", [
            {"name": name, "text": {"text": values[name]}} for name in (match[1], match[3])
        ])
        return {"accepted": True}

    def hide(self):
        template = self.template()
        if not template:
            raise BridgeError(f"Сообщение «{MESSAGE}» не найдено.")
        self.request("GET", f"/v1/message/{template[1]}/clear")
        return {"accepted": True}
