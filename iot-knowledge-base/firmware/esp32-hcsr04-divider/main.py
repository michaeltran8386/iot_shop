# Circuit: esp32-hcsr04-divider. MicroPython on ESP32-DevKitC V4.
# Prints the distance ten times per second.
import time
from machine import Pin, time_pulse_us

TRIG = 25
ECHO = 34  # through the 1 kohm / 2 kohm divider, never directly


def measure_cm(trig, echo):
    """Return the distance in cm, or None when there is no echo."""
    trig.value(0)
    time.sleep_us(5)
    trig.value(1)
    time.sleep_us(10)
    trig.value(0)
    pulse = time_pulse_us(echo, 1, 30_000)
    return pulse / 58 if pulse > 0 else None


def main():
    trig = Pin(TRIG, Pin.OUT, value=0)
    echo = Pin(ECHO, Pin.IN)
    while True:
        distance = measure_cm(trig, echo)
        print("no echo" if distance is None else "%.1f cm" % distance)
        time.sleep_ms(100)  # the sensor needs more than 60 ms between readings


if __name__ == "__main__":
    main()
