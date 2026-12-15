"""Run the MicroPython firmware against fake hardware and compare every pin with the netlist.

This runs on a PC. It does not replace a compile or a test on a real board.
"""
import contextlib
import importlib.util
import io
import re
import struct
import sys
import time as real_time
import types

from kb import ROOT, rows

sys.stdout.reconfigure(encoding="utf-8")
problems = []
passed = 0


def check(condition, message):
    global passed
    if condition:
        passed += 1
    else:
        problems.append(message)


class Finished(Exception):
    """Raised by the fake clock to leave an endless loop."""


# --- fake board -------------------------------------------------------------

class Board:
    def __init__(self):
        self.now_us = 0
        self.limit_us = 0
        self.pins = {}      # GPIO number -> Pin
        self.log = []       # (time in us, GPIO number, value)
        self.devices = {}   # I2C address -> device
        self.inputs = {}    # GPIO number -> function returning the level
        self.uart_reply = None
        self.pulse_us = -2

    def sleep(self, us):
        self.now_us += us
        if self.now_us > self.limit_us:
            raise Finished


board = None


class Pin:
    IN, OUT, PULL_UP, PULL_DOWN = "in", "out", "up", "down"

    def __init__(self, number, mode=None, pull=None, value=None):
        self.number, self.mode, self.pull, self.level, self.role = number, mode, pull, value or 0, None
        board.pins[number] = self
        if value is not None:
            board.log.append((board.now_us, number, value))

    def value(self, level=None):
        if level is None:
            return board.inputs.get(self.number, lambda: self.level)()
        assert self.mode == Pin.OUT, f"GPIO{self.number} is written but is not an output"
        self.level = level
        board.log.append((board.now_us, self.number, level))


class PWM:
    def __init__(self, pin, freq=0, duty_u16=0, duty_ns=0):
        pin.mode = Pin.OUT
        self.pin, self.freq = pin, freq
        self.duty_ns(duty_ns) if duty_ns else self.duty_u16(duty_u16)

    def duty_u16(self, duty):
        assert 0 <= duty <= 65535
        board.log.append((board.now_us, self.pin.number, duty))

    def duty_ns(self, duty):
        assert 0 <= duty <= 1_000_000_000 / self.freq
        board.log.append((board.now_us, self.pin.number, duty))

    def deinit(self):
        board.log.append((board.now_us, self.pin.number, 0))


class I2C:
    def __init__(self, bus, scl, sda, freq):
        scl.role, sda.role, self.freq = "SCL", "SDA", freq

    def readfrom_mem(self, address, register, count):
        return board.devices[address].read_register(register, count)

    def writeto_mem(self, address, register, data):
        board.devices[address].write_register(register, data)

    def writeto(self, address, data):
        board.devices[address].write(data)

    def readfrom(self, address, count):
        return board.devices[address].read(count)


class UART:
    def __init__(self, bus, baudrate, rx, tx):
        rx.role, tx.role = "RX", "TX"
        self.sent = []

    def write(self, data):
        self.sent.append(data)

    def read(self):
        return board.uart_reply(self.sent[-1]) if board.uart_reply and self.sent else None


class Display:
    shown = []

    def __init__(self, width, height, i2c, addr):
        self.address, self.lines = addr, []

    def fill(self, colour):
        self.lines = []

    def text(self, text, x, y):
        assert x + 8 * len(text) <= 128 and y + 8 <= 64, "text does not fit on the display"
        self.lines.append(text)

    def show(self):
        Display.shown.append((self.address, self.lines))


fake_time = types.ModuleType("time")
fake_time.sleep = lambda s: board.sleep(int(s * 1_000_000))
fake_time.sleep_ms = lambda ms: board.sleep(ms * 1000)
fake_time.sleep_us = lambda us: board.sleep(us)
fake_machine = types.ModuleType("machine")
fake_machine.Pin, fake_machine.PWM, fake_machine.I2C, fake_machine.UART = Pin, PWM, I2C, UART
fake_machine.time_pulse_us = lambda pin, level, timeout: board.pulse_us
fake_display = types.ModuleType("ssd1306")
fake_display.SSD1306_I2C = Display


def load(circuit_id):
    path = ROOT / "firmware" / circuit_id / "main.py"
    spec = importlib.util.spec_from_file_location("firmware_under_test", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules.update(time=fake_time, machine=fake_machine, ssd1306=fake_display)
    try:
        spec.loader.exec_module(module)
    finally:
        sys.modules["time"] = real_time
        del sys.modules["machine"], sys.modules["ssd1306"]
    return module


def run(circuit_id, seconds, **setup):
    """Run main() for a simulated time. Returns the module and the printed lines."""
    global board
    board = Board()
    board.limit_us = int(seconds * 1_000_000)
    for name, value in setup.items():
        setattr(board, name, value)
    module = load(circuit_id)
    output = io.StringIO()
    with contextlib.redirect_stdout(output), contextlib.suppress(Finished):
        module.main()
    compare_with_netlist(circuit_id, {number: (pin.mode, pin.role) for number, pin in board.pins.items()})
    return module, output.getvalue().splitlines()


# --- netlist comparison -----------------------------------------------------

pins = {(p["component_id"], p["physical_pin"]): p for p in rows("pins")}
parts = {(c["circuit_id"], c["reference"]): c["component_id"] for c in rows("circuit_components")}
connections = list(rows("circuit_connections"))
tested = set()


def gpio_number(pin):
    """GPIO number or Arduino pin name of a board pin, or None for power pins."""
    for name in [pin["pin_name"], *pin["alternate_functions"]]:
        match = re.fullmatch(r"(?:GPIO|GP)(\d+)|([AD]\d+)", name)
        if match:
            return int(match[1]) if match[1] else match[2]
    return None


def compare_with_netlist(circuit_id, used):
    tested.add(circuit_id)
    nets, far_ends = {}, {}
    for c in connections:
        if c["circuit_id"] != circuit_id:
            continue
        for own, other in ((c["from"], c["to"]), (c["to"], c["from"])):
            reference, pin = own.split(".", 1)
            far_reference, far_pin = other.split(".", 1)
            number = gpio_number(pins[parts[circuit_id, reference], pin]) if reference == "U1" else None
            if number is not None:
                nets[number] = c["net_name"]
                far = pins.get((parts[circuit_id, far_reference], far_pin))
                far_ends.setdefault(number, []).append(far["direction"] if far else None)
    check(set(used) == set(nets), f"{circuit_id}: firmware uses {sorted(map(str, used))}, netlist has {sorted(map(str, nets))}")
    for number, (mode, role) in used.items():
        if mode == Pin.OUT:
            check("output" not in far_ends.get(number, []), f"{circuit_id}: GPIO{number} drives another output")
        if role in ("SDA", "SCL"):
            check(nets.get(number) == role, f"{circuit_id}: GPIO{number} is {role} in firmware, {nets.get(number)} in netlist")
        if role in ("RX", "TX"):
            wanted = "output" if role == "RX" else "input"
            check(wanted in far_ends.get(number, []), f"{circuit_id}: {role} is connected to the wrong side")


def levels(number):
    return [value for _, n, value in board.log if n == number]


def longest_on(number):
    """Longest time in seconds that an output stayed on."""
    longest, since = 0, None
    for now, n, value in board.log + [(board.now_us, number, 0)]:
        if n == number and value and since is None:
            since = now
        elif n == number and not value and since is not None:
            longest, since = max(longest, now - since), None
    return longest / 1_000_000


# --- fake sensors -----------------------------------------------------------

def crc(data):
    """Independent bit-by-bit CRC-8, polynomial 0x131."""
    value = int.from_bytes(data, "big") ^ 0xFF00 if len(data) == 2 else None
    value <<= 8
    for bit in range(23, 7, -1):
        if value >> bit & 1:
            value ^= 0x131 << (bit - 8)
    return value


class Bme280:
    T = (27504, 26435, -1000)
    P = (36477, -10685, 3024, 2855, 140, -7, 15500, -14600, 6000)
    H = (75, 367, 0, 309, 50, 30)
    RAW_T, RAW_P, RAW_H = 519888, 415148, 30000

    def __init__(self):
        h1, h2, h3, h4, h5, h6 = self.H
        self.memory = {0xD0: b"\x60", 0xA1: bytes([h1])}
        self.memory[0x88] = struct.pack("<Hhh", *self.T) + struct.pack("<Hhhhhhhhh", *self.P)
        self.memory[0xE1] = struct.pack("<hB", h2, h3) + bytes([h4 >> 4 & 255, h4 & 15 | (h5 & 15) << 4, h5 >> 4 & 255, h6 & 255])
        self.memory[0xF7] = bytes([self.RAW_P >> 12, self.RAW_P >> 4 & 255, (self.RAW_P & 15) << 4,
                                   self.RAW_T >> 12, self.RAW_T >> 4 & 255, (self.RAW_T & 15) << 4,
                                   self.RAW_H >> 8, self.RAW_H & 255])
        self.writes = []

    def read_register(self, register, count):
        assert len(self.memory[register]) == count
        return self.memory[register]

    def write_register(self, register, data):
        self.writes.append((register, data))

    def reference(self):
        """Floating point formulas from BME280 datasheet section 8.1."""
        t1, t2, t3 = self.T
        a = (self.RAW_T / 16384 - t1 / 1024) * t2
        b = (self.RAW_T / 131072 - t1 / 8192) ** 2 * t3
        fine = a + b
        p1, p2, p3, p4, p5, p6, p7, p8, p9 = self.P
        v1 = fine / 2 - 64000
        v2 = v1 * v1 * p6 / 32768 + v1 * p5 * 2
        v2 = v2 / 4 + p4 * 65536
        v1 = (p3 * v1 * v1 / 524288 + p2 * v1) / 524288
        v1 = (1 + v1 / 32768) * p1
        p = (1048576 - self.RAW_P - v2 / 4096) * 6250 / v1
        p += (p9 * p * p / 2147483648 + p * p8 / 32768 + p7) / 16
        h1, h2, h3, h4, h5, h6 = self.H
        h = fine - 76800
        h = (self.RAW_H - (h4 * 64 + h5 / 16384 * h)) * (h2 / 65536 * (1 + h6 / 67108864 * h * (1 + h3 / 67108864 * h)))
        return fine / 5120, h * (1 - h1 * h / 524288), p / 100


class Words:
    """Sensirion sensor: answers each 16-bit command with words and checksums."""

    def __init__(self, replies, damage=False):
        self.replies, self.commands, self.damage = replies, [], damage

    def write(self, data):
        self.commands.append(data.hex())

    def read(self, count):
        data = b"".join(struct.pack(">H", w) + bytes([crc(struct.pack(">H", w)) ^ self.damage]) for w in self.replies[self.commands[-1]])
        assert len(data) == count
        return data


class Veml7700:
    def __init__(self, count):
        self.count, self.config = count, None

    def write_register(self, register, data):
        assert register == 0
        self.config = data

    def read_register(self, register, count):
        assert (register, count) == (4, 2)
        return struct.pack("<H", self.count)


# --- tests ------------------------------------------------------------------

check(crc(b"\xbe\xef") == 0x92, "test CRC disagrees with the datasheet example")

device = Bme280()
_, lines = run("esp32-bme280-i2c", 12, devices={0x76: device})
t, h, p = device.reference()
check(abs(t - 25.08) < 0.01 and abs(p - 1006.53) < 0.01, f"BME280 reference gives {t}, {p}")
got = [float(x) for x in re.findall(r"[\d.]+", lines[0])]
check(abs(got[0] - t) < 0.02 and abs(got[1] - h) < 0.15 and abs(got[2] - p) < 0.1, f"BME280: {got} instead of {t, h, p}")
check(device.writes[:2] == [(0xF2, b"\x01"), (0xF4, b"\x25")], "BME280: humidity must be configured before the measurement starts")

module, lines = run("pico-sht31-i2c", 6, devices={0x44: Words({"2400": (0x6667, 0x5EB9)})})
check(module.crc8(b"\xbe\xef") == 0x92, "SHT31: datasheet CRC example")
check(lines[0] == "25.00 C  37.0 %RH", f"SHT31: {lines[0]}")
try:
    board.devices = {0x44: Words({"2400": (1, 2)}, damage=True)}
    board.limit_us = 10**12
    module.measure(I2C(0, Pin(5), Pin(4), 1))
    check(False, "SHT31: a damaged reading was accepted")
except OSError:
    check(True, "")

sensor = Words({"3f86": (), "21b1": (), "e4b8": (0x8006,), "ec05": (0x01F4, 0x6667, 0x5EB9)})
module, lines = run("esp32-scd41-co2", 3, devices={0x62: sensor})
check(lines[0] == "500 ppm  25.0 C  37 %RH", f"SCD41 datasheet example: {lines[0]}")
check(sensor.commands[:2] == ["3f86", "21b1"], "SCD41: start sequence")
_, lines = run("esp32-scd41-co2", 3, devices={0x62: Words({"3f86": (), "21b1": (), "e4b8": (0x8000,)})})
check(lines == [], "SCD41: printed before data was ready")

device = Veml7700(1000)
_, lines = run("picow-veml7700-i2c", 2, devices={0x10: device})
check(lines[0] == "33.6 lx" and device.config == b"\x00\x08", f"VEML7700: {lines[0]}, {device.config}")

_, lines = run("picow-pir-motion", 40, inputs={22: lambda: int(board.now_us < 33e6)})
check(lines == ["motion", "clear"], f"PIR: {lines}")
_, lines = run("picow-pir-motion", 29, inputs={22: lambda: 1})
check(lines == [], "PIR: reacted during warm-up")
check(board.pins[22].pull is None, "PIR: internal pull must be off")

state = {}
_, lines = run("pico2-hall-door", 10, inputs={22: lambda: int(board.now_us > 5e6)})
check(lines == ["closed", "open"], f"Hall: {lines}")
check(board.pins[22].pull is None, "Hall: internal pull must be off")

_, lines = run("esp32-hcsr04-divider", 1, pulse_us=5800)
check(lines[0] == "100.0 cm", f"HC-SR04: {lines[0]}")
rising = [now for now, n, v in board.log if n == 25 and v == 1]
falling = [now for now, n, v in board.log if n == 25 and v == 0]
check(min(b - a for a, b in zip(rising, rising[1:])) > 60_000, "HC-SR04: measures too often")
check(all(min(f - r for f in falling if f > r) >= 10 for r in rising), "HC-SR04: trigger pulse is too short")
_, lines = run("esp32-hcsr04-divider", 1, pulse_us=-2)
check(lines[0] == "no echo", "HC-SR04: timeout is not handled")

run("esp32-uln2003-relay-12v", 25)
check(levels(26)[:3] == [0, 1, 0] and levels(26)[-1] == 0, f"relay: {levels(26)}")

module, _ = run("esp32-water-valve-12v", 4000)
check(levels(26)[0] == 0 and levels(26)[-1] == 0 and longest_on(26) <= 10, "valve: open too long")
board.limit_us = 10**12
module.open_for(Pin(26, Pin.OUT, value=0), 9999)
check(longest_on(26) <= module.MAX_OPEN_S, "valve: time limit does not work")

module, _ = run("picow-servo-buffered", 10)
check([module.pulse_ns(a) for a in (-5, 0, 90, 180, 999)] == [620000, 620000, 1520000, 2420000, 2420000], "servo: pulse widths")
check(levels(15)[-1] == 0, "servo: output not released")

_, _ = run("pico2-oled-status", 3)
check(Display.shown[0] == (0x3C, ["IoT Studio", "00:00:00"]) and Display.shown[2][1][1] == "00:00:02", f"OLED: {Display.shown[:3]}")

TAG = bytes.fromhex("0000ff00ff00" "0000ff0cf4d54b010100040804" "11223344") + bytes([-sum(bytes.fromhex("d54b01010004080411223344")) & 255, 0])
module, lines = run("esp32-nfc-uart", 3, uart_reply=lambda sent: TAG if b"\xd4\x4a" in sent else b"")
check(module.frame(b"\x02").hex() == "0000ff02fed4022a00", "PN532: firmware frame from the DFRobot example")
check(module.frame(module.FIND_TAG).hex() == "0000ff04fcd44a0100e100", "PN532: tag frame from the DFRobot example")
check(module.WAKE.hex() == "5555" + "00" * 14 + "ff03fdd414011700", "PN532: wake-up bytes from the DFRobot example")
check(lines == ["tag 11223344"], f"PN532: {lines}")
check(module.parse_uid(TAG[:-2] + b"\x00\x00") is None, "PN532: bad checksum was accepted")
check(all(module.parse_uid(TAG[:n]) is None for n in range(len(TAG) - 1)), "PN532: incomplete reply was accepted")

run("picow-drv8833-pump", 130)
check(longest_on(12) < 6 and levels(13)[-1] == 0 and levels(12)[-1] == 0, "pump: not switched off")
check(set(levels(14)) == {0}, "pump: runs backwards")

run("picow-gearmotor-drv8833", 20, inputs={15: lambda: 1})
check(levels(13)[-1] == levels(14)[-1] == levels(12)[-1] == 0, "motor: not stopped at the end")
state = {13: 0, 14: 0}
for _, n, v in board.log:
    if n in state:
        state[n] = v
        check(not (state[13] and state[14]), "motor: both inputs driven")
check(board.pins[15].pull == Pin.PULL_UP, "motor: nFAULT needs a pull-up")
_, lines = run("picow-gearmotor-drv8833", 20, inputs={15: lambda: int(board.now_us < 1e6)})
check(lines == ["driver fault, motor stopped"] and levels(12)[-1] == 0, f"motor fault: {lines}")

run("esp32-drv8825-stepper", 2.5)
steps = [now for now, n, v in board.log if n == 25 and v == 1]
check(len(steps) >= 200 and abs((steps[199] - steps[0]) / 1e6 - 0.995) < 0.01, "stepper: one turn should take one second at 60 rpm")
check(levels(27)[0] == 1 and levels(27)[-1] == 1, "stepper: motor not released")
enabled = next(now for now, n, v in board.log if n == 27 and v == 0)
check(steps[0] - enabled >= 1700, "stepper: first step before the driver is ready")

# --- Arduino sketches: static checks only -----------------------------------

for path in sorted((ROOT / "firmware").glob("*/*.ino")):
    text = re.sub(r"//.*", "", path.read_text(encoding="utf-8"))
    check(path.stem == path.parent.name, f"{path.name}: the Arduino IDE needs the folder to have the same name")
    check(all(text.count(a) == text.count(b) for a, b in ("()", "{}")), f"{path.name}: unbalanced brackets")
    check("void setup()" in text and "void loop()" in text, f"{path.name}: setup or loop is missing")
    used = {value if value[0] == "A" else "D" + value: (None, None) for value in re.findall(r"const int \w*PIN = (\w+);", text)}
    compare_with_netlist(path.stem, used)

# --- every circuit is covered -----------------------------------------------

examples = {f["circuit_id"]: f for f in rows("firmware")}
for circuit_id, example in examples.items():
    check((ROOT / "firmware" / circuit_id / example["entry_file"]).exists(), f"{circuit_id}: firmware file is missing")
    check(circuit_id in tested, f"{circuit_id}: firmware is not tested")
    wanted = "host_tested" if example["language"] == "micropython" else "static_checked"
    check(example["validation_level"] == wanted, f"{circuit_id}: validation level should be {wanted}")
without = {c["circuit_id"] for c in rows("circuits")} - set(examples)
check(without == {"picow-adapter-input"}, f"circuits without firmware: {sorted(without)}")

for problem in problems:
    print("PROBLEM", problem)
print(f"{len(tested)} firmware examples, {passed} checks passed, {len(problems)} failed")
sys.exit(bool(problems))
