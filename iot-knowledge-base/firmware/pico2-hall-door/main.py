# Circuit: pico2-hall-door. MicroPython on Raspberry Pi Pico 2.
# Prints a line when the door opens or closes. The magnet pulls the output low.
import time
from machine import Pin

SENSOR = 22


def main():
    sensor = Pin(SENSOR, Pin.IN, None)  # the circuit has its own 10 kohm pull-up
    last = None
    while True:
        now = sensor.value()
        time.sleep_ms(20)
        if now == sensor.value() and now != last:
            print("open" if now else "closed")
            last = now


if __name__ == "__main__":
    main()
