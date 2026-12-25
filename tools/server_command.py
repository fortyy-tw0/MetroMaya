"""How the tests start the site: the production build, made first if it's missing or older than the source."""

import os
import shlex
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENTRY = ROOT / "dist/server/entry.mjs"


def server_command():
    """The command to run. APP_COMMAND overrides it, to run the same tests against another server."""
    if os.environ.get("APP_COMMAND"):
        return shlex.split(os.environ["APP_COMMAND"])
    sources = [path for folder in ("src", "public") for path in (ROOT / folder).rglob("*") if path.is_file()]
    sources += [ROOT / "astro.config.mjs", ROOT / "package.json"]
    if not ENTRY.exists() or ENTRY.stat().st_mtime < max(path.stat().st_mtime for path in sources):
        env = {key: value for key, value in os.environ.items() if key != "VERCEL"}
        subprocess.run(["npm", "run", "build"], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL)
    return ["node", str(ENTRY)]
