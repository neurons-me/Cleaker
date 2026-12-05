# Builds the 1200x630 share image for The Algebra of .me from the same three-set
# cover used on the docs index (algebra() in build-covers.py), plus the page title
# and motto, in the neurons.me dark palette.
#
# Run from the repo root:
#   python3 docs/covers/build-og.py
#
# Writes docs/assets/algebra-of-me-og.png. Needs Google Chrome (headless) and Pillow.
# Intersection marks are drawn as paths in algebra-of-me-og.html: Menlo has no usable U+2229.
import os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = Path(__file__).with_name("algebra-of-me-og.html")
OUT = ROOT / "docs" / "assets" / "algebra-of-me-og.png"
CHROME = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

def main():
    if not HTML.is_file():
        sys.exit(f"missing source: {HTML}")
    if not CHROME.is_file():
        sys.exit(f"Google Chrome not found at {CHROME}")
    try:
        from PIL import Image
    except ImportError:
        sys.exit("Pillow is required (python3 -c 'import PIL')")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="algebra-og-"))
    try:
        shot = work / "og-2x.png"
        cmd = [
            str(CHROME),
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=2",
            "--window-size=1200,630",
            f"--screenshot={shot}",
            f"--user-data-dir={work / 'chrome-profile'}",
            HTML.resolve().as_uri(),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        im = Image.open(shot).convert("RGB")
        if im.size != (2400, 1260):
            sys.exit(f"unexpected screenshot size {im.size}, expected 2400x1260")
        im = im.resize((1200, 630), Image.Resampling.LANCZOS)
        im.save(OUT, "PNG", optimize=True)
        print(f"wrote {OUT} ({OUT.stat().st_size} bytes, 1200x630)")
    finally:
        shutil.rmtree(work, ignore_errors=True)

if __name__ == "__main__":
    os.chdir(ROOT)
    main()
