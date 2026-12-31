"""Локальный профиль Agape. Загрузка переменных из старого проекта без выполнения его кода."""

from dataclasses import dataclass, field
from pathlib import Path
import os
from urllib.parse import urlsplit
from uuid import uuid4

from dotenv import dotenv_values

APP = Path(__file__).resolve().parents[2]
DEFAULT_ENV = APP.parent / ".local" / "translation.env"
LANGUAGES = ("kk", "ru", "en", "pt")
MODEL = "gemini-3.5-live-translate-preview"


def address(value: str) -> str:
    value = value.strip().rstrip("/")
    parts = urlsplit(value)
    if (parts.scheme not in ("http", "https") or not parts.hostname or parts.username is not None
            or any(c in value for c in "?#\\") or not value.isprintable() or any(c.isspace() for c in value)
            or parts.port == 0 or any(p in (".", "..") for p in parts.path.split("/"))):
        raise ValueError("Некорректный адрес Agape")
    return value


@dataclass(frozen=True)
class Profile:
    api: str = ""
    url: str = ""
    project: str = ""
    location: str = "global"
    model: str = MODEL
    admin_key: str = field(default="", repr=False)
    source: str = "auto"
    langs: tuple[str, ...] = LANGUAGES
    problem: str = ""
    python: Path = APP / "translator" / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    # Меняется с каждым чтением профиля, согласие нельзя перенести на другой сервер.
    id: str = field(default_factory=lambda: str(uuid4()))

    credentials: dict[str, str] = field(default_factory=dict, repr=False)

    @property
    def insecure(self):
        return self.api.startswith("http://") or self.url.startswith("http://")

    @property
    def issue(self):
        if self.problem:
            return self.problem
        if not self.api or not self.project:
            return "Устный перевод требует отдельного сервиса. В открытую сборку он не входит."
        if self.api.startswith("http://") and self.admin_key:
            return "Для передачи ключа управления Agape требуется HTTPS."
        if not self.python.is_file():
            return "Агент устного перевода доступен отдельно."
        return ""

    @classmethod
    def load(cls, path: Path | None = None):
        path = path or Path(os.environ.get("EFIR_TRANSLATION_ENV") or DEFAULT_ENV)
        try:
            if not path.is_file():
                return cls()
            data = dotenv_values(path, encoding="utf-8-sig", interpolate=False)
            def get(key, default=""):
                return (data.get(key) or default).strip()

            api = address(get("API_BASE_URL", get("PUBLIC_BASE_URL")))
            public = address(get("PUBLIC_BASE_URL", api)) + "/"
            if get("GEMINI_PROVIDER", "vertex").lower() != "vertex":
                return cls(url=public, problem="В профиле Agape выберите Vertex AI.")
            source = get("SOURCE_LANG_MODE", "auto")
            langs = tuple(dict.fromkeys(get("TARGET_LANGS", ",".join(LANGUAGES))
                                        .lower().replace("pt-br", "pt").replace(" ", "").split(",")))
            if source not in ("en", "ru", "auto") or not set(langs) <= set(LANGUAGES):
                return cls(url=public, problem="Проверьте исходный язык и языки слушателей в профиле.")
            credentials = {}
            for key in ("GOOGLE_APPLICATION_CREDENTIALS", "CLOUDSDK_CONFIG"):
                if get(key):
                    credentials[key] = str((path.parent / get(key)).resolve())
            return cls(
                api=api, url=public, project=get("GOOGLE_CLOUD_PROJECT"),
                location=get("GOOGLE_CLOUD_LOCATION", "global"), model=get("GEMINI_LIVE_MODEL", MODEL),
                admin_key=get("ADMIN_KEY"), source=source, langs=langs, credentials=credentials,
            )
        except (ValueError, OSError):
            return cls(problem="Проверьте файл профиля перевода и адреса Agape.")
