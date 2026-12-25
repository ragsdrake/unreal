#!/usr/bin/env python3
"""Packs the browser game into a ZIP that itch.io can play.

Run tools/build_prototype_data.py first. The ZIP has index.html at its root, loads nothing from
other servers and leaves out what only testers need. Output: dist/itch/space-idle-botanist-itch.zip
"""
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / "prototype"
OUT = ROOT / "dist" / "itch" / "space-idle-botanist-itch.zip"
FOLDERS = ["css", "js", "fonts"]

# Lines of index.html that the release leaves out. Each must be found exactly once.
TEST_ONLY = [
    r'\n<meta name="claude:search"[^>]*>',
    r'\n    <button type="button" class="link" id="skip">[^<]*</button>',
]

CREDITS = """Space Idle Botanist

Sounds: a set made by the game itself, and a set generated with ElevenLabs on a paid plan.
Fonts: Chakra Petch and Nunito Sans, SIL Open Font License 1.1 (see the fonts folder).
AI disclosure: code, texts, translations and visuals were made with the help of generative AI.
The science entries in the game name their sources.
"""

# The most itch.io accepts in one HTML game (files, total bytes, bytes per file, path length).
LIMITS = (1000, 500 * 1024 * 1024, 200 * 1024 * 1024, 240)


def page():
    html = (GAME / "index.html").read_text(encoding="utf-8")
    for pattern in TEST_ONLY:
        html, found = re.subn(pattern, "", html)
        if found != 1:
            sys.exit(f"expected one match for {pattern!r}, found {found}")
    return html


def files():
    yield "index.html", page().encode("utf-8")
    yield "CREDITS.txt", CREDITS.encode("utf-8")
    for folder in FOLDERS:
        for path in sorted((GAME / folder).rglob("*")):
            if path.is_file():
                yield path.relative_to(GAME).as_posix(), path.read_bytes()


def check(entries):
    most, total, single, length = LIMITS
    names = [name for name, _ in entries]
    assert len(entries) <= most and sum(len(body) for _, body in entries) <= total
    assert all(len(body) <= single for _, body in entries)
    assert all(len(name) <= length and not name.startswith("/") for name in names)
    assert len({name.lower() for name in names}) == len(names), "names differ only in case"
    # Every file the page or a style sheet asks for is in the ZIP, spelled the same way.
    for name, body in entries:
        if name.endswith((".html", ".css")):
            base = Path(name).parent
            for asked in re.findall(r'(?:src|href)="([^"#]+)"|url\(\'?([^)\']+)\'?\)', body.decode("utf-8")):
                target = (asked[0] or asked[1])
                assert not re.match(r"(https?:)?//|/", target), f"{name} loads {target}"
                parts = []
                for part in (base / target).as_posix().split("/"):
                    parts.pop() if part == ".." else parts.append(part)
                assert "/".join(parts) in names, f"{name} asks for a missing {target}"


if __name__ == "__main__":
    entries = list(files())
    check(entries)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, body in entries:
            # A fixed date, so the same game always gives the same ZIP.
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, body)
    print(f"wrote {OUT.relative_to(ROOT)}: {len(entries)} files, {OUT.stat().st_size / 1024:.0f} KiB")
