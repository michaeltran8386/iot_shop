# Circuit: esp32-uln2003-relay-12v. MicroPython on ESP32-DevKitC V4.
# Switches the relay coil on for 2 seconds and off for 8 seconds.
import time
from machine import Pin

RELAY = 26


def main():
    relay = Pin(RELAY, Pin.OUT, value=0)
    try:
        while True:
            relay.value(1)
            time.sleep(2)
            relay.value(0)
            time.sleep(8)
    finally:
        relay.value(0)


if __name__ == "__main__":
    main()
