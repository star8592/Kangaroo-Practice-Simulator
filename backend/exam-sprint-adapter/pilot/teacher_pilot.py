#!/usr/bin/env python3
"""Teacher-controlled offline bridge. Never upload real learner files to Git."""
import argparse
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def require(condition, message):
    if not condition:
        raise ValueError(message)

def prepare(record):
    require(set(record) == {"schemaVersion", "mode", "planRequest", "reviewedTasks"},
            "unexpected pilot fields; do not enter personal identifiers")
    require(record["schemaVersion"] == 1 and record["mode"] in {"synthetic", "teacher_reviewed"},
            "invalid pilot version or mode")
    request = record["planRequest"]
    require(isinstance(request, dict), "planRequest must be an object")
    require(set(request) == {"schemaVersion", "today", "examDate", "dailyMinutes",
                             "profile", "candidates", "verifiedCompletedTaskIds",
                             "subjectFloors", "groupCaps"}, "invalid request keys")
    tasks = request["candidates"]
    require(isinstance(tasks, list) and len(tasks) <= 18, "at most 18 teacher-curated candidates")
    require(isinstance(record["reviewedTasks"], list), "reviewedTasks must be an array")
    reviews = {}
    for row in record["reviewedTasks"]:
        require(set(row) == {"taskId", "sourceRef", "evidenceRef", "reviewStatus", "reason", "activity"},
                "invalid review keys")
        require(all(isinstance(v, str) and v.strip() for v in row.values()), "empty review field")
        require(row["reviewStatus"] == "approved", "all candidates require teacher approval")
        require(row["taskId"] not in reviews, "duplicate review")
        if record["mode"] == "teacher_reviewed":
            require(not any(row[k].lower().startswith(("synthetic", "fixture", "placeholder"))
                            for k in ("sourceRef", "evidenceRef")), "synthetic reference in real pilot")
        reviews[row["taskId"]] = row
    ids = [t["id"] for t in tasks]
    require(len(ids) == len(set(ids)) and set(ids) == set(reviews), "candidate/review mismatch")
    if record["mode"] == "teacher_reviewed":
        require(not request["profile"]["sourceRef"].lower().startswith(("synthetic", "fixture", "placeholder")),
                "teacher-reviewed profile source required")
    # This does not validate whether a reference actually exists. Teacher must verify it.
    return request, reviews

def run(record, binary=None):
    request, reviews = prepare(record)
    command = [str(binary)] if binary else ["cargo", "run", "--locked", "--offline", "--quiet", "--manifest-path", str(ROOT / "Cargo.toml")]
    proc = subprocess.run(command, input=json.dumps(request, ensure_ascii=False),
                          text=True, capture_output=True, timeout=90, check=True)
    result = json.loads(proc.stdout)
    return {
        "mode": record["mode"],
        "plan": result,
        "teacherTasks": [reviews[t] for t in result["orderedTaskIds"]],
        "interpretation": "收益是教师估计的优先级，不是预测分数；独立作答与延迟复测须教师核实。",
    }

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("record", type=Path)
    p.add_argument("--binary", type=Path)
    args = p.parse_args()
    if args.record.stat().st_size > 128 * 1024:
        p.error("pilot file too large")
    try:
        result = run(json.loads(args.record.read_text(encoding="utf-8")), args.binary)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.SubprocessError) as e:
        p.exit(1, f"pilot rejected: {type(e).__name__}\n")
if __name__ == "__main__":
    main()
