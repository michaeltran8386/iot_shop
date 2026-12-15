# Circuit: picow-pir-motion. MicroPython on Raspberry Pi Pico W.
# Prints a line when motion starts and when it stops.
import time
from machine import Pin

SENSOR = 22
WARM_UP_S = 30  # the sensor output is undefined until then


def main():
    sensor = Pin(SENSOR, Pin.IN, None)
    time.sleep(WARM_UP_S)
    last = 0
    while True:
        now = sensor.value()
        if now != last:
            print("motion" if now else "clear")
            last = now
        time.sleep_ms(50)


if __name__ == "__main__":
    main()
