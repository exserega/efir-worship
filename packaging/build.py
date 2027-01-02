"""Builds the Windows release: one folder with the desk, the server and speech recognition.

Needs Windows x64, uv, Node.js 22.22+ and the .NET 10 SDK on PATH. Run from the repository root:

    uv run --no-project --python 3.12 packaging/build.py

The result in .local/release starts from its own folder. --zip packs a portable copy,
--installer packs the setup program and needs Inno Setup 6.
"""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tomllib
from urllib.request import urlretrieve
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
NAME = "Efir Worship"
PROGRAM = "EfirWorship.exe"
# File names without a version, so a link to the latest release never changes.
SETUP, PORTABLE = "Efir-Worship-Setup", "Efir-Worship-Portable"
PYTHON = ("https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip",
          "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3")
# sherpa-onnx brings this runtime without its notices. Keep the version equal to the one in onnxruntime.dll.
ONNX_RUNTIME = "https://raw.githubusercontent.com/microsoft/onnxruntime/v1.24.4/"
ONNX_NOTICES = {"LICENSE": "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c",
                "ThirdPartyNotices.txt": "0e07b95f3a8d6230037707c5c4a2b554d12c4cb67369669ac255635528ffcee2"}
# Optional groups from pyproject.toml that the release includes.
EXTRAS = ("speech",)
# Only tracked files are packed, so a local library or recording can never slip in.
SERVER_FOLDERS = ("backend", "scripture", "asr", "semantic", "translations", "starter")


def run(*command, cwd=ROOT, **options):
    print(">", *command, flush=True)
    program = shutil.which(str(command[0]))
    if program is None:
        raise SystemExit(f"{command[0]} is not on PATH")
    return subprocess.run([program, *map(str, command[1:])], cwd=cwd, check=True, **options)


def version():
    return tomllib.loads((APP / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]


def download(url, sha256, cache):
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / url.rsplit("/", 1)[1]
    if not target.is_file():
        urlretrieve(url, target)
    with target.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != sha256:
            raise SystemExit(f"SHA-256 mismatch: {target}")
    return target


def add_python(server, cache):
    python = server / "python"
    with ZipFile(download(*PYTHON, cache)) as archive:
        archive.extractall(python)
    # Isolated mode: a Python installed by the user never changes what Efir imports.
    (python / "python312._pth").write_text("python312.zip\n.\nLib\\site-packages\n..\\app\n", encoding="ascii")
    requirements = cache / "requirements.txt"
    run("uv", "export", "--locked", "--project", APP, "--no-dev", "--no-emit-project", "--format", "requirements-txt",
        *(f"--extra={name}" for name in EXTRAS), "--output-file", requirements, stdout=subprocess.DEVNULL)
    packages = python / "Lib" / "site-packages"
    run("uv", "pip", "install", "--python", "3.12", "--target", packages, "--require-hashes", "--no-deps",
        "--only-binary", ":all:", "--link-mode", "copy", "-r", requirements)
    # Command-line tools and numpy's own tests are not used at run time.
    for unused in [packages / "Scripts", *packages.glob("numpy/**/tests")]:
        if unused.is_dir():
            shutil.rmtree(unused)


def list_files(*options):
    found = subprocess.run(["git", "ls-files", "-z", *options, "--", *(f"app/{name}" for name in SERVER_FOLDERS)],
                           cwd=ROOT, check=True, capture_output=True, encoding="utf-8").stdout
    return [name for name in found.split("\0") if name]


def add_server(server):
    if unknown := list_files("--others", "--exclude-standard"):
        raise SystemExit("Add these files to Git or move them away: " + ", ".join(unknown))
    for name in list_files():
        source = ROOT / name
        if source.suffix == ".ps1" or source.name.startswith("test_"):
            continue
        target = server / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)


def add_interface(server):
    frontend = APP / "frontend"
    if not (frontend / "node_modules").is_dir():
        run("npm", "ci", "--no-audit", "--no-fund", cwd=frontend)
    run("npx", "tsc", "--noEmit", cwd=frontend)
    run("npx", "vite", "build", "--outDir", server / "app" / "frontend" / "dist", "--emptyOutDir", cwd=frontend)


def add_desk(stage, cache):
    published = cache / "desk"
    shutil.rmtree(published, ignore_errors=True)
    project = APP / "desktop" / "Efir.Desktop.csproj"
    run("dotnet", "restore", project, "--locked-mode")
    # The bundle keeps one program file next to the server folder. Analyzers would add an unlocked package.
    run("dotnet", "publish", project, "-c", "Release", "-r", "win-x64", "--self-contained", "--nologo",
        "-p:PublishSingleFile=true", "-p:EnableSingleFileAnalyzer=false", "-p:DebugType=none",
        "-p:SatelliteResourceLanguages=en%3Bru", "-o", published)
    shutil.copyfile(published / "Efir.Desktop.exe", stage / PROGRAM)
    shutil.copyfile(published / "WebView2Loader.dll", stage / "WebView2Loader.dll")


def add_speech(stage, cache):
    sys.path.insert(0, str(APP))
    from asr.models import MODELS, install

    for language in MODELS:
        shutil.copytree(install(language, cache / "models"), stage / "speech" / MODELS[language].folder)


def newest_package(name):
    """The build above has just restored it, so the newest copy is the one in the program."""
    packages = Path(os.environ.get("NUGET_PACKAGES") or Path.home() / ".nuget" / "packages")
    return max((packages / name).iterdir(), key=lambda path: path.stat().st_mtime)


def add_licenses(stage, cache):
    """Python packages, fonts and web libraries keep their texts next to the code. The rest is collected here."""
    shutil.copyfile(ROOT / "LICENSE", stage / "LICENSE.txt")
    shutil.copyfile(ROOT / "NOTICE.md", stage / "NOTICE.md")
    folder = stage / "licenses"
    folder.mkdir()
    shutil.copyfile(ROOT / "packaging" / "speech-models.txt", folder / "speech-models.txt")
    runtime = newest_package("microsoft.netcore.app.runtime.win-x64")
    desktop = newest_package("microsoft.windowsdesktop.app.runtime.win-x64")
    webview = newest_package("microsoft.web.webview2")
    for source, name in (
        (runtime / "LICENSE.TXT", "dotnet-LICENSE.txt"),
        (runtime / "THIRD-PARTY-NOTICES.TXT", "dotnet-THIRD-PARTY-NOTICES.txt"),
        (desktop / "LICENSE", "windows-desktop-LICENSE.txt"),
        (webview / "LICENSE.txt", "webview2-LICENSE.txt"),
        (webview / "NOTICE.txt", "webview2-NOTICE.txt"),
        *((download(ONNX_RUNTIME + name, digest, cache / "onnxruntime"), f"onnxruntime-{Path(name).stem}.txt")
          for name, digest in ONNX_NOTICES.items()),
    ):
        shutil.copyfile(source, folder / name)


def compile_python(server):
    # Unchecked bytecode survives ZIP timestamps and is never rewritten in the program folder.
    python = server / "python" / "python.exe"
    subprocess.run([python, "-X", "utf8", "-m", "compileall", "-q", "-j", "0", "--invalidation-mode", "unchecked-hash",
                    server / "app", server / "python" / "Lib" / "site-packages"], check=True)


def pack(stage, output):
    """The data folder marks a portable copy. It keeps the library next to the program."""
    archive = output / f"{PORTABLE}.zip"
    archive.unlink(missing_ok=True)
    with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=6) as bundle:
        for path in sorted(stage.rglob("*")):
            if path.is_file():
                bundle.write(path, Path(NAME, path.relative_to(stage)))
        bundle.writestr(f"{NAME}/data/README.txt", "Your library, settings and logs are stored here.\r\n"
                                                   "Здесь хранятся библиотека, настройки и журналы.\r\n")
    return archive


def find_inno():
    folders = [os.environ.get(name) for name in ("ProgramFiles(x86)", "ProgramFiles")]
    folders.append(str(Path(os.environ["LOCALAPPDATA"], "Programs")))
    found = [Path(folder, "Inno Setup 6", "ISCC.exe") for folder in folders if folder]
    compiler = shutil.which("ISCC") or next((path for path in found if path.is_file()), None)
    if compiler is None:
        raise SystemExit("Install Inno Setup 6 from https://jrsoftware.org/isdl.php to build the setup program")
    return compiler


def make_installer(stage, output):
    run(find_inno(), "/Qp", f"/O{output}", f"/F{SETUP}", f"/DVersion={version()}", f"/DSource={stage}",
        ROOT / "packaging" / "installer.iss")
    return output / f"{SETUP}.exe"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, default=ROOT / ".local" / "release")
    parser.add_argument("--zip", action="store_true", help="pack the portable ZIP")
    parser.add_argument("--installer", action="store_true", help="pack the setup program")
    args = parser.parse_args()
    output = args.output.resolve()
    cache, stage = output / "cache", output / NAME
    if stage.exists():
        shutil.rmtree(stage)
    server = stage / "server"
    server.mkdir(parents=True)
    add_python(server, cache)
    add_server(server)
    add_interface(server)
    add_desk(stage, cache)
    add_speech(stage, cache)
    add_licenses(stage, cache)
    compile_python(server)
    print(f"Ready: {stage}")
    if args.zip:
        print(f"Ready: {pack(stage, output)}")
    if args.installer:
        print(f"Ready: {make_installer(stage, output)}")


if __name__ == "__main__":
    main()
