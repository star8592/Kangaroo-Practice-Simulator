#!/usr/bin/env python3
"""
CompetitionBank Agent MVP

Scans local folders for math competition resources.
"""

import json
import os
import argparse
from pathlib import Path

KEYWORDS = [
    "kangaroo",
    "袋鼠",
    "amc",
    "aime",
    "ukmt",
    "数学竞赛",
    "真题",
    "exam",
    "paper",
]

DEFAULT_CONFIG = Path(__file__).with_name("config.json")


def configured_roots(config: Path, explicit: list[str] | None = None) -> list[Path]:
    if explicit:
        values = explicit
        base = Path.cwd()
    else:
        environment = os.environ.get("COMPETITION_SEARCH_ROOTS")
        if environment is not None:
            values = json.loads(environment)
            base = Path.cwd()
        else:
            values = json.loads(config.read_text(encoding="utf-8"))["search_roots"]
            base = config.resolve().parent
    if not isinstance(values, list) or not values or any(not isinstance(v, str) or not v.strip() for v in values):
        raise ValueError("Configure search_roots or provide --root; no machine-specific directories are assumed.")
    roots = []
    for value in values:
        path = Path(value).expanduser()
        path = (base / path).resolve(strict=True) if not path.is_absolute() else path.resolve(strict=True)
        if not path.is_dir():
            raise ValueError(f"Not a directory: {path}")
        if path not in roots:
            roots.append(path)
    return roots


def discover(roots: list[Path]):
    results = set()
    def unreadable(error):
        raise error
    for root in roots:
        for base, _, files in os.walk(root, onerror=unreadable, followlinks=False):
            for f in files:
                name = f.lower()
                if any(k.lower() in name for k in KEYWORDS):
                    path = Path(base) / f
                    if path.is_file() and not path.is_symlink():
                        results.add(str(path))
    return sorted(results)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["scan"], nargs="?", default="scan")
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    parser.add_argument("--root", action="append", help="Explicit directory; repeat for multiple roots")
    args = parser.parse_args()
    try:
        data = discover(configured_roots(args.config, args.root))
    except (OSError, KeyError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps({"files": len(data), "items": data}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
