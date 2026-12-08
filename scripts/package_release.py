"""Create the installable ZIP and the rebuildable source ZIP."""
import sys
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

project = Path(__file__).resolve().parents[1]
output_dir = Path(sys.argv[1]).resolve()
build = project / ".output" / "chrome-mv3"
if not (build / "manifest.json").is_file():
    raise SystemExit("Run npm run build first.")
output_dir.mkdir(parents=True, exist_ok=True)
excluded = {"node_modules", ".output", ".wxt", ".git", "__pycache__"}
version=json.loads((build / "manifest.json").read_text(encoding="utf-8"))["version"]
with ZipFile(output_dir / f"WordDot-{version}-Chromium.zip", "w", ZIP_DEFLATED, compresslevel=8) as archive:
    for file in sorted(build.rglob("*")):
        if file.is_file():
            archive.write(file, file.relative_to(build).as_posix())
with ZipFile(output_dir / f"WordDot-{version}-Source.zip", "w", ZIP_DEFLATED, compresslevel=8) as archive:
    for file in sorted(project.iterdir()):
        if file.name in excluded:
            continue
        candidates = (file,) if file.is_file() else file.rglob("*")
        for candidate in sorted(candidates):
            if candidate.is_file() and not excluded.intersection(candidate.relative_to(project).parts):
                archive.write(candidate, "WordDot/" + candidate.relative_to(project).as_posix())

