"""Shared helpers: read the seed files and evaluate rule expressions."""
import ast
import json
import operator
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

COLUMNS = {
    "sources": "source_id title publisher canonical_url source_type publication_date revision license robots_review content_hash permitted_usage_notes",
    "components": "component_id canonical_name aliases* category manufacturer manufacturer_part_number model board_revision description use_cases* pin_source_id pin_source_location known_limitations",
    "specifications": "component_id spec_key min# typical# max# unit rating_type original_value conditions source_id source_location",
    "pins": "component_id physical_pin pin_name direction voltage_domain alternate_functions* capabilities* restrictions*",
    "rules": "rule_id title rule_type severity scope expression failure_message remediation source_ids* rule_origin test_cases@",
    "protocols": "protocol_id name purpose topology node_roles* addressing speed_and_range security constraints source_ids* source_location",
    "circuits": "circuit_id name description use_cases* power_configuration test_procedure; known_limitations; safety_notes; source_ids*",
    "circuit_components": "circuit_id reference component_id value",
    "circuit_connections": "circuit_id net_name signal_type from to nominal_voltage#",
    "circuit_rule_checks": "circuit_id rule_id inputs@",
    "libraries": "library_id name version license repository_url platforms* notes source_id",
    "firmware": "circuit_id platform language entry_file library_ids* validation_level description source_ids*",
    "unresolved_items": "item_id kind component_id field detail source_ids*",
    "resolutions": "item_id resolution source_ids*",
}

ENUMS = {
    ("sources", "source_type"): "manufacturer official_standard distributor repository community other",
    ("sources", "robots_review"): "not_checked allowed restricted unknown",
    ("components", "category"): "microcontroller sensor actuator communication power passive display other",
    ("specifications", "rating_type"): "recommended typical absolute_maximum characteristic measured unknown",
    ("specifications", "unit"): "V mV A mA uA kohm ohm degC degC/W mV/degC bit count hex Hz kHz %RH hPa lx cm us ms s mH W nF MHz mAh m MPa",
    ("pins", "direction"): "input output bidirectional power ground unknown",
    ("rules", "rule_type"): "voltage current gpio power signal protection safety other",
    ("rules", "severity"): "info warning error critical",
    ("rules", "rule_origin"): "datasheet project_policy",
    ("circuit_connections", "signal_type"): "power ground digital analog i2c spi uart",
    ("firmware", "platform"): "esp32 rp2 arduino-avr",
    ("firmware", "language"): "micropython arduino-cpp",
    ("firmware", "validation_level"): "static_checked host_tested compiled hardware_tested",
    ("unresolved_items", "kind"): "missing conflict blocked_source license_review",
}


def seed_files():
    """Seed files in load order: pins.psv, pins.2.psv, pins.3.psv. The number only sets the order."""
    for name in COLUMNS:
        yield from ((name, path) for path in sorted((ROOT / "seed").glob(f"{name}*.psv")) if path.name.split(".")[0] == name)


def read(path):
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def rows(name):
    """Suffixes in COLUMNS: * comma list, ; semicolon list, # number, @ JSON."""
    columns = COLUMNS[name].split()
    lines = [(path.name, number, line) for file_name, path in seed_files() if file_name == name
             for number, line in enumerate(read(path).split("\n"), 1)]
    for file, number, line in lines:
        if not line:
            continue
        cells = line.split("|")
        if len(cells) != len(columns):
            raise ValueError(f"{file}:{number}: {len(cells)} columns, expected {len(columns)}")
        record = {}
        for column, cell in zip(columns, cells):
            if column[-1] == "*":
                record[column[:-1]] = cell.split(",") if cell else []
            elif column[-1] == ";":
                record[column[:-1]] = cell.split(";") if cell else []
            elif column[-1] == "#":
                record[column[:-1]] = float(cell) if cell else None
            elif column[-1] == "@":
                record[column[:-1]] = json.loads(cell)
            else:
                record[column] = cell or None
        yield record


OPERATORS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
    ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt, ast.LtE: operator.le,
    ast.Gt: operator.gt, ast.GtE: operator.ge,
    ast.In: lambda a, b: a in b, ast.NotIn: lambda a, b: a not in b,
}


def evaluate(expression, inputs):
    """Evaluate a rule expression. Only arithmetic, comparison and boolean logic are allowed."""
    def visit(node):
        if isinstance(node, ast.Expression):
            return visit(node.body)
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.Name):
            return inputs[node.id]
        if isinstance(node, ast.List):
            return [visit(item) for item in node.elts]
        if isinstance(node, ast.BoolOp):
            values = (bool(visit(value)) for value in node.values)
            return all(values) if isinstance(node.op, ast.And) else any(values)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            return not visit(node.operand)
        if isinstance(node, ast.BinOp):
            return OPERATORS[type(node.op)](visit(node.left), visit(node.right))
        if isinstance(node, ast.Compare) and len(node.ops) == 1:
            return OPERATORS[type(node.ops[0])](visit(node.left), visit(node.comparators[0]))
        raise ValueError(f"not allowed in a rule expression: {ast.dump(node)}")
    return bool(visit(ast.parse(expression, mode="eval")))
