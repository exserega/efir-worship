"""Разовый перенос только параметров текущего профиля Vertex с этого ПК."""

from argparse import ArgumentParser
import os
from pathlib import Path
import tempfile

from .profile import DEFAULT_ENV, Profile


def install(source: Path, destination: Path = DEFAULT_ENV):
    profile = Profile.load(source)
    if profile.issue:
        raise ValueError(profile.issue)
    fields = {
        "GEMINI_PROVIDER": "vertex",
        "GOOGLE_CLOUD_PROJECT": profile.project,
        "GOOGLE_CLOUD_LOCATION": profile.location,
        "GEMINI_LIVE_MODEL": profile.model,
        "API_BASE_URL": profile.api,
        "PUBLIC_BASE_URL": profile.url,
        "SOURCE_LANG_MODE": profile.source,
        "TARGET_LANGS": ",".join(profile.langs),
        **profile.credentials,
    }
    if profile.admin_key:
        fields["ADMIN_KEY"] = profile.admin_key
    if source.resolve() == destination.resolve():
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp = tempfile.NamedTemporaryFile(dir=destination.parent, delete=False, mode="w", encoding="utf8")
    try:
        with temp:
            for key, value in fields.items():
                if any(c in value for c in "\n\r\0"):
                    raise ValueError("Проверьте параметры профиля.")
                escaped = value.replace("\\", "\\\\").replace("'", "\\'")
                temp.write(f"{key}='{escaped}'\n")
        os.replace(temp.name, destination)
    finally:
        Path(temp.name).unlink(missing_ok=True)


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    try:
        install(args.source.resolve())
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    except OSError:
        raise SystemExit("Не удалось прочитать профиль Agape или записать локальную настройку.") from None
    print("Профиль Vertex подготовлен для следующего запуска «Эфира». Доступ к облаку не проверялся.")
