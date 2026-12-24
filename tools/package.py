"""Build a Chrome-ready ZIP and unpacked directory from runtime files only."""
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "manifest.json").read_text())
version = manifest["version"]
if version != json.loads((root / "package.json").read_text())["version"]:
    raise ValueError("Version mismatch between package.json and manifest.json")
name = "TabFlip-" + version
dist = root / "dist"
dist.mkdir(exist_ok=True)
files = {"manifest.json", "assets/fonts/LICENSE.txt"}
for folder, pattern in [("content", "*.js"), ("background", "*.js"),
                        ("assets/options", "*.png"), ("assets/options", "*.svg"),
                        ("assets/fonts", "*.woff2")]:
    files.update(p.relative_to(root).as_posix() for p in (root / folder).glob(pattern))
files.update(["options/options.html", "options/options.js", "assets/icons/icon-256.png"])
files.update(manifest["icons"].values())
files.update(manifest["action"]["default_icon"].values())
for group in manifest["web_accessible_resources"]:
    files.update(group["resources"])
required = {manifest["options_page"], manifest["background"]["service_worker"]}
for scripts in manifest["content_scripts"]:
    required.update(scripts["js"])
for ref in re.findall(r'(?:src="|url\(")([^"]+)', (root / manifest["options_page"]).read_text()):
    required.add((root / "options" / ref).resolve().relative_to(root).as_posix())
if required - files:
    raise ValueError(f"Missing release files: {required - files}")

with TemporaryDirectory(dir=dist) as temp:
    archive = Path(temp) / (name + ".zip")
    with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=9) as z:
        for path in sorted(files):
            z.writestr(path, (root / path).read_bytes())
    with ZipFile(archive) as z:
        if z.testzip() or set(z.namelist()) != files:
            raise ValueError("Archive verification failed")
        target = dist / name
        if target.exists():
            extra = [p for p in target.rglob("*") if p.is_file() and p.relative_to(target).as_posix() not in files]
            if extra:
                raise ValueError(f"Move unexpected files out of {target} before rebuilding: {extra}")
        z.extractall(target)
    for path in files:
        if (target / path).read_bytes() != (root / path).read_bytes():
            raise ValueError(f"Content mismatch: {path}")
    print(f"{name}: {len(files)} files, {archive.stat().st_size:,} bytes")
    archive.replace(dist / archive.name)
