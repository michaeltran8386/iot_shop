# Circuit: picow-servo-buffered. MicroPython on Raspberry Pi Pico W.
# Moves the servo between 0, 90 and 180 degrees.
import time
from machine import PWM, Pin

SERVO = 15


def pulse_ns(angle):
    """620 us is 0 degrees and 2420 us is 180 degrees for the Parallax 900-00005."""
    return (620 + 10 * max(0, min(180, angle))) * 1000


def main():
    servo = PWM(Pin(SERVO), freq=50, duty_ns=pulse_ns(90))
    try:
        while True:
            for angle in (0, 90, 180, 90):
                servo.duty_ns(pulse_ns(angle))
                time.sleep(1)
    finally:
        servo.deinit()


if __name__ == "__main__":
    main()
