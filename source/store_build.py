"""MGU repo build entry point for the diagnostic bench package."""
import json
import os
from pathlib import Path
import shutil
import build

def main():
    out = Path(os.environ["MGU_OUT"])
    if not out.is_dir() or any(out.iterdir()):
        raise RuntimeError("Expected empty MGU_OUT")
    app = json.loads((build.HERE / "app.json").read_text())
    if (app["id"], app["version"]) != (build.ID, build.VER):
        raise RuntimeError("Manifest and package disagree")
    build.build()
    shutil.copyfile(build.OUT / (build.ID + "@" + build.VER + ".tgz"),
                    out / (build.ID + "@" + build.VER + ".tgz"))

if __name__ == "__main__":
    main()
