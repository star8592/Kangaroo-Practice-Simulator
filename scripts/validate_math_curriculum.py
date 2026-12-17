#!/usr/bin/env python3
"""Validate the SOC THINK machine-readable mathematics curriculum."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / "data/curriculum/soc-think-global-math-curriculum-v1.json"


def main() -> None:
    data = json.loads(PATH.read_text(encoding="utf-8"))
    assert data["schemaVersion"] == "1.0.0"
    assert data["curriculumId"] == "socthink-global-math"
    strands = {item["id"] for item in data["strands"]}
    assert strands == {
        "number-and-algebra",
        "measurement-and-geometry",
        "statistics-and-data",
    }
    level_ids: set[str] = set()
    unit_ids: set[str] = set()
    unit_count = 0
    units: dict[str, dict] = {}
    for level in data["levels"]:
        assert level["id"] not in level_ids, f"duplicate level: {level['id']}"
        level_ids.add(level["id"])
        assert level.get("units"), f"empty level: {level['id']}"
        for unit in level["units"]:
            assert unit["id"] not in unit_ids, f"duplicate unit: {unit['id']}"
            unit_ids.add(unit["id"])
            units[unit["id"]] = unit
            assert unit["strand"] in strands, f"unknown strand: {unit['id']}"
            assert unit.get("title") and unit.get("learningObjectives"), f"incomplete unit: {unit['id']}"
            assert unit.get("bigIdea") in {x["id"] for x in data["bigIdeas"]}, f"unknown big idea: {unit['id']}"
            for field in (
                "prerequisites", "cpaRepresentations", "lessonPhases",
                "misconceptionTags", "hintLadder", "assessmentEvidence",
                "masteryCriteria", "transferTasks", "locale", "contentVersion",
                "reviewStatus", "curriculumMappings",
            ):
                assert field in unit, f"missing {field}: {unit['id']}"
            unit_count += 1

    assert level_ids == {"EY3", "EY4", "EY5", "P1"}, f"out-of-scope levels found: {sorted(level_ids)}"
    assert unit_count == 19, f"expected 19 current-scope units, got {unit_count}"

    # Validate prerequisite references and ensure the unit graph is acyclic.
    for unit in units.values():
        for prerequisite in unit["prerequisites"]:
            assert prerequisite in units, f"unknown prerequisite {prerequisite} for {unit['id']}"
            assert prerequisite != unit["id"], f"self prerequisite: {unit['id']}"

    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(unit_id: str) -> None:
        if unit_id in visiting:
            raise AssertionError(f"curriculum prerequisite cycle at {unit_id}")
        if unit_id in visited:
            return
        visiting.add(unit_id)
        for prerequisite in units[unit_id]["prerequisites"]:
            visit(prerequisite)
        visiting.remove(unit_id)
        visited.add(unit_id)

    for unit_id in units:
        visit(unit_id)

    pilot = data["pilot"]
    assert pilot["entryLevel"] == "EY4-U01"
    assert len(pilot["units"]) == 10
    assert len(pilot["entryAssessment"]) == 5
    assert len(pilot["teachingGuardrails"]) >= 4
    assert pilot["currentTechnicalGate"]["baselinePracticeDays"] >= 3
    assert pilot["currentTechnicalGate"]["minimumPracticeDays"] >= 3
    assert pilot["currentTechnicalGate"]["independentAccuracy"] >= 0.8
    assert pilot["currentTechnicalGate"]["countingDirectionOrder"] == "flexible-forward-before-backward"
    assert pilot["currentTechnicalGate"]["rangeExpansion"] == ["1-3 to 1-4", "1-4 to 1-5", "1-5 to 1-10"]
    assert "3-5 only after forward sequence" in pilot["currentTechnicalGate"]["backwardRange"]
    assert all(unit.get("stageLabel") and unit.get("games") for unit in pilot["units"])
    assert any("16、17、18遮盖猜数" in unit.get("games", []) for unit in pilot["units"])
    assert not any("multiplication" in str(unit).lower() or "division" in str(unit).lower() for unit in units.values())
    assert data["lessonPhases"] == [
        {"id": "readiness", "name": "准备", "purpose": "唤醒前置知识、了解起点、建立问题情境。"},
        {"id": "engagement", "name": "投入", "purpose": "通过操作、探究、讨论或直接教学建立新概念。"},
        {"id": "mastery", "name": "掌握", "purpose": "练习、解释、反思、迁移并形成下一课连接。"},
    ]
    print(
        "MATH_CURRICULUM_VALID=PASS "
        f"levels={len(level_ids)} units={unit_count} "
        f"strands={len(strands)} pilot_units={len(pilot['units'])} entry={pilot['entryLevel']} "
        f"prerequisite_graph=acyclic"
    )


if __name__ == "__main__":
    main()
