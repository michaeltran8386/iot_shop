"""Write JSONL datasets, JSON Schemas and the quality report from the seed files."""
import json
from collections import Counter

from kb import COLUMNS, ENUMS, ROOT, rows

OUTPUT = {
    "sources": "sources/source_registry.jsonl",
    "components": "normalized/components.jsonl",
    "specifications": "normalized/specifications.jsonl",
    "pins": "normalized/pins.jsonl",
    "protocols": "normalized/protocols.jsonl",
    "rules": "engineering-rules/rules.jsonl",
    "circuits": "circuits/templates.jsonl",
    "circuit_components": "circuits/bom.jsonl",
    "circuit_connections": "circuits/netlist.jsonl",
    "circuit_rule_checks": "circuits/rule_checks.jsonl",
    "libraries": "firmware/libraries.jsonl",
    "firmware": "firmware/examples.jsonl",
    "unresolved_items": "reports/unresolved_items.jsonl",
    "resolutions": "reports/resolutions.jsonl",
}
TYPES = {"*": {"type": "array", "items": {"type": "string"}}, ";": {"type": "array", "items": {"type": "string"}},
         "#": {"type": ["number", "null"]}, "@": {}}


def write(path, text):
    target = ROOT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8", newline="\n")


data = {name: list(rows(name)) for name in COLUMNS}
pin_sources = {c["component_id"]: c for c in data["components"]}
for pin in data["pins"]:
    component = pin_sources[pin["component_id"]]
    pin.update(source_id=component["pin_source_id"], source_location=component["pin_source_location"])
for name in ("components", "specifications", "pins", "protocols", "rules", "circuits"):
    for record in data[name]:
        record["verification_status"] = "needs_review"

for name, path in OUTPUT.items():
    write(path, "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in data[name]))
    properties = {}
    for column in COLUMNS[name].split():
        key = column.rstrip("*;#@")
        properties[key] = dict(TYPES.get(column[-1], {"type": ["string", "null"]}))
        if (name, key) in ENUMS:
            properties[key] = {"enum": ENUMS[name, key].split()}
    required = list(properties)
    for extra in sorted(set(data[name][0]) - set(properties)):
        properties[extra] = {"type": "string"}
    schema = {"$schema": "https://json-schema.org/draft/2020-12/schema", "title": name, "type": "object",
              "required": required, "properties": properties}
    write(f"data-dictionary/{name}.schema.json", json.dumps(schema, ensure_ascii=False, indent=2) + "\n")


def table(title, counts):
    lines = "".join(f"| {key} | {count} |\n" for key, count in sorted(counts.items()))
    return f"## {title}\n\n| Giá trị | Số bản ghi |\n|---|---|\n{lines}\n"


specs = data["specifications"]
resolved = {r["item_id"] for r in data["resolutions"]}
report = "# Báo cáo chất lượng\n\nSinh tự động bởi `scripts/build.py`.\n\n"
report += table("Số bản ghi theo tập dữ liệu", {name: len(records) for name, records in data.items()})
report += table("Linh kiện theo nhóm", Counter(c["category"] for c in data["components"]))
report += table("Thông số theo loại giới hạn", Counter(s["rating_type"] for s in specs))
report += table("Thông số theo nguồn", Counter(s["source_id"] for s in specs))
report += table("Giấy phép của nguồn", Counter(s["license"] for s in data["sources"]))
report += table("Việc chưa xử lý", Counter(u["kind"] for u in data["unresolved_items"] if u["item_id"] not in resolved))
report += """## Mức kiểm chứng

- **Dữ kiện đã thu thập:** thông số và chân, lấy từ tài liệu hãng, có vị trí trang. Tất cả ở trạng thái `needs_review`, chưa có bản ghi nào `verified`.
- **Giá trị đã chuẩn hóa:** khi tài liệu ghi theo VDD, giá trị được tính tại 3.3 V và biểu thức gốc nằm trong `original_value`.
- **Nội dung do AI soạn:** rule, thông báo lỗi, mô tả và các mạch mẫu. Các mạch chỉ qua kiểm tra rule, chưa mô phỏng và chưa lắp thật.
- **Firmware:** file MicroPython chạy đạt với phần cứng giả lập trên máy tính; file Arduino mới kiểm tra tĩnh. Chưa biên dịch và chưa chạy trên board thật.
- **Mô phỏng:** 0. **Kiểm thử phần cứng:** 0.
"""
write("reports/quality_report.md", report)
print("built", len(OUTPUT), "datasets")
