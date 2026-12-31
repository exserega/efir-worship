"""F9 и F8 ведут показ, когда открыта другая программа. Настоящие нажатия на изолированном сервере Windows."""
import argparse
import os
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from run_editor_browser import preview, send
from run_quick_show import populate


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--native", type=Path, required=True, help="Каталог для сборки проверки")
    args = parser.parse_args()
    project = Path(__file__).resolve().parent / "windows"
    run(["dotnet", "build", str(project), "-c", "Release", "-v", "quiet", "-o", str(args.native.resolve())], check=True)
    with TemporaryDirectory(ignore_cleanup_errors=True) as profile, preview(args.dist.resolve()) as url:
        with sync_playwright() as pw:
            api = pw.request.new_context(base_url=url)
            populate(api)
            send(api, "arm", value=False)
            api.dispose()
        run([str(args.native.resolve() / "OutputCheck.exe"), url], check=True, timeout=90,
            env=dict(os.environ, EFIR_KEYS_CHECK="1", WEBVIEW2_USER_DATA_FOLDER=profile))
    print("Клавиши поверх других программ проверены.")
