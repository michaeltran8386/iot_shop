"""Check the seed files. Exits 1 and lists every problem if anything is wrong."""
import re
import sys
from collections import Counter

from kb import COLUMNS, ENUMS, ROOT, evaluate, rows

sys.stdout.reconfigure(encoding="utf-8")
data = {name: list(rows(name)) for name in COLUMNS}
problems = []


def check(condition, message):
    if not condition:
        problems.append(message)


def unique(name, *keys):
    for key, count in Counter(tuple(r[k] for k in keys) for r in data[name]).items():
        check(count == 1, f"{name}: duplicate {key}")
    return {r[keys[0]] if len(keys) == 1 else tuple(r[k] for k in keys) for r in data[name]}


sources = unique("sources", "source_id")
components = unique("components", "component_id")
pins = unique("pins", "component_id", "physical_pin")
rules = {r["rule_id"]: r for r in data["rules"]}
circuits = unique("circuits", "circuit_id")
unique("specifications", "component_id", "spec_key")
unique("rules", "rule_id")
unique("protocols", "protocol_id")
items = unique("unresolved_items", "item_id")
unique("resolutions", "item_id")
for r in data["resolutions"]:
    check(r["item_id"] in items, f"resolutions: unknown item {r['item_id']}")
libraries = unique("libraries", "library_id")
unique("firmware", "circuit_id")
for r in data["firmware"]:
    for library_id in r["library_ids"]:
        check(library_id in libraries, f"firmware: unknown library {library_id}")
    check((ROOT / "firmware" / r["circuit_id"] / r["entry_file"]).exists(), f"{r['circuit_id']}: firmware file is missing")
unique("circuit_components", "circuit_id", "reference")
unique("circuit_connections", "circuit_id", "from", "to")
unique("circuit_rule_checks", "circuit_id", "rule_id")

for (name, field), allowed in ENUMS.items():
    for r in data[name]:
        check(r[field] in allowed.split(), f"{name}: {field} = {r[field]!r}")

for name, records in data.items():
    for r in records:
        ids = r.get("source_ids", []) + [r[k] for k in ("source_id", "pin_source_id") if r.get(k)]
        for source_id in ids if name != "sources" else []:
            check(source_id in sources, f"{name}: unknown source {source_id}")
        if r.get("component_id"):
            check(r["component_id"] in components, f"{name}: unknown component {r['component_id']}")
        if r.get("circuit_id"):
            check(r["circuit_id"] in circuits, f"{name}: unknown circuit {r['circuit_id']}")

for r in data["sources"]:
    check(re.fullmatch(r"[0-9a-f]{64}", r["content_hash"] or ""), f"sources: bad hash for {r['source_id']}")
    check(r["canonical_url"].startswith("https://"), f"sources: bad URL for {r['source_id']}")

specs = {}
for r in data["specifications"]:
    label = f"{r['component_id']}:{r['spec_key']}"
    specs[label] = r
    values = [v for v in (r["min"], r["typical"], r["max"]) if v is not None]
    check(values or r["original_value"], f"{label}: no value")
    check(values == sorted(values), f"{label}: min, typical and max are out of order")
    check(r["source_id"] and r["source_location"], f"{label}: no source location")
    check(r["spec_key"].endswith("_abs") == (r["rating_type"] == "absolute_maximum"), f"{label}: name and rating type disagree")
for label, r in specs.items():
    limit = specs.get(label + "_abs")
    if limit and r["max"] is not None and limit["max"] is not None:
        check(r["max"] <= limit["max"], f"{label}: operating maximum is above the absolute maximum")
for component_id in components:
    check(any(s["component_id"] == component_id for s in data["specifications"]), f"{component_id}: no specifications")
    check(any(p["component_id"] == component_id for p in data["pins"]), f"{component_id}: no pins")

tests = 0
for rule_id, r in rules.items():
    check(r["source_ids"] or r["rule_origin"] == "project_policy", f"{rule_id}: no source")
    outcomes = set()
    for inputs, expected in r["test_cases"]:
        tests += 1
        outcomes.add(expected)
        check(evaluate(r["expression"], inputs) == expected, f"{rule_id}: test {inputs} should be {expected}")
    check(outcomes == {True, False}, f"{rule_id}: needs a passing and a failing test")

parts = {(r["circuit_id"], r["reference"]): r["component_id"] for r in data["circuit_components"]}
wired = set()
nets = {}
for r in data["circuit_connections"]:
    for end in (r["from"], r["to"]):
        reference, pin = end.split(".", 1)
        key = (r["circuit_id"], reference)
        check(key in parts, f"{r['circuit_id']}: {reference} is not in the BOM")
        if parts.get(key):
            check((parts[key], pin) in pins, f"{r['circuit_id']}: {parts[key]} has no pin {pin}")
        wired.add(key)
        previous = nets.setdefault((r["circuit_id"], end), r["net_name"])
        check(previous == r["net_name"], f"{r['circuit_id']}: {end} is on both {previous} and {r['net_name']}")
for key in parts:
    check(key in wired, f"{key[0]}: {key[1]} is not connected")

for r in data["circuit_rule_checks"]:
    rule = rules.get(r["rule_id"])
    check(rule, f"{r['circuit_id']}: unknown rule {r['rule_id']}")
    if rule:
        check(evaluate(rule["expression"], r["inputs"]), f"{r['circuit_id']}: fails rule {r['rule_id']}")
for circuit_id in circuits:
    check(any(r["circuit_id"] == circuit_id for r in data["circuit_rule_checks"]), f"{circuit_id}: no rule checks")

for name, records in data.items():
    print(f"{name:22}{len(records):5}")
print(f"{'rule tests':22}{tests:5}")
for problem in problems:
    print("PROBLEM", problem)
print("FAILED" if problems else "OK")
sys.exit(bool(problems))
