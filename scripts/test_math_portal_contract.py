#!/usr/bin/env python3
"""Contract checks for the /math product namespace and public privacy boundary."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src/app/math"
REQUIRED = [
    "page.tsx", "layout.tsx", "curriculum/page.tsx", "training/page.tsx",
    "training/calculation/page.tsx", "training/guide/page.tsx",
    "questions/page.tsx", "questions/resources/page.tsx",
    "homework/page.tsx", "games/page.tsx", "competitions/page.tsx",
    "learning/page.tsx", "teacher/page.tsx",
]
missing = [name for name in REQUIRED if not (APP / name).is_file()]
assert not missing, f"missing math namespace routes: {missing}"

curriculum_page = (APP / "curriculum/page.tsx").read_text(encoding="utf-8")
# The machine-readable curriculum JSON also contains a private personalized pilot.
# Public curriculum must render generic level/unit blueprints only.
for private_marker in ("K-A01", "currentFocus", "teachingHypotheses", "profile.observations", "profile.interests", "pilot.units"):
    assert private_marker not in curriculum_page, f"private pilot data leaked into public curriculum page: {private_marker}"
assert "soc-think-global-math-curriculum-v1.json" in curriculum_page
assert "GRADE_PROFILES" in curriculum_page

home = (APP / "page.tsx").read_text(encoding="utf-8")
for route in ("/math/curriculum", "/math/training", "/math/questions", "/math/homework", "/math/games", "/math/competitions"):
    assert route in home, f"math hub missing module entry: {route}"

for page in ("homework/page.tsx", "games/page.tsx", "learning/page.tsx", "teacher/page.tsx"):
    text = (APP / page).read_text(encoding="utf-8")
    assert "index:false" in text.replace(" ", ""), f"private/unfinished route should remain noindex: {page}"

sitemap = (ROOT / "src/app/sitemap.ts").read_text(encoding="utf-8")
for route in ("/math", "/math/curriculum", "/math/training/guide", "/math/questions/resources", "/math/competitions"):
    assert f'"{route}"' in sitemap, f"public math route missing from sitemap: {route}"
for route in ("/math/homework", "/math/games", "/math/learning", "/math/teacher"):
    assert f'"{route}"' not in sitemap, f"unfinished/private math route must not be indexed: {route}"

# Product routes must not import other route entrypoints directly.
for page in APP.rglob("*.tsx"):
    assert '@/app/' not in page.read_text(encoding="utf-8"), f"cross-route import: {page}"

print(f"MATH_PORTAL_CONTRACT=PASS routes={len(REQUIRED)} public_privacy_boundary=PASS sitemap=PASS")
