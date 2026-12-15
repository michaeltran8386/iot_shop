# Circuit: esp32-water-valve-12v. MicroPython on ESP32-DevKitC V4.
# Opens the valve for 10 seconds every hour. The valve closes when power is lost.
import time
from machine import Pin

VALVE = 26
MAX_OPEN_S = 60


def open_for(valve, seconds):
    """Open the valve for a limited time, then always close it."""
    try:
        valve.value(1)
        time.sleep(min(seconds, MAX_OPEN_S))
    finally:
        valve.value(0)


def main():
    valve = Pin(VALVE, Pin.OUT, value=0)
    while True:
        open_for(valve, 10)
        time.sleep(3590)


if __name__ == "__main__":
    main()
