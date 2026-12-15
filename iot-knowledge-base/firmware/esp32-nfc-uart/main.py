# Circuit: esp32-nfc-uart. MicroPython on ESP32-DevKitC V4.
# Prints the UID when a tag comes near. A UID can be copied: never use it alone for access control.
import time
from machine import UART, Pin

RX = 16
TX = 17
WAKE = b"\x55\x55" + bytes(14) + b"\xff\x03\xfd\xd4\x14\x01\x17\x00"
FIND_TAG = b"\x4a\x01\x00"  # one tag, 106 kbps type A


def frame(command):
    """Wrap a command in a PN532 frame: preamble, length, length check, data, data check."""
    data = b"\xd4" + command
    return b"\x00\x00\xff" + bytes([len(data), -len(data) & 0xFF]) + data + bytes([-sum(data) & 0xFF, 0])


def parse_uid(reply):
    """Return the tag UID from a reply, or None when there is no valid tag frame."""
    start = reply.find(b"\xd5\x4b\x01")
    if start < 2:
        return None
    length = reply[start - 2]
    data = reply[start:start + length]
    end = start + length
    if len(data) != length or len(reply) <= end or (sum(data) + reply[end]) & 0xFF:
        return None
    uid = data[8:8 + data[7]]
    return uid if uid and len(uid) == data[7] else None


def main():
    uart = UART(1, baudrate=115200, rx=Pin(RX), tx=Pin(TX))
    uart.write(WAKE)
    time.sleep_ms(100)
    uart.read()
    last = None
    while True:
        uart.write(frame(FIND_TAG))
        time.sleep_ms(200)
        uid = parse_uid(uart.read() or b"")
        if uid and uid != last:
            print("tag", uid.hex())
        last = uid
        time.sleep_ms(300)


if __name__ == "__main__":
    main()
