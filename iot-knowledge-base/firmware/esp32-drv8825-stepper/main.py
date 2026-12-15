# Circuit: esp32-drv8825-stepper. MicroPython on ESP32-DevKitC V4.
# Turns the motor one revolution each way, then releases it.
import time
from machine import Pin

STEP = 25
DIR = 26
NENBL = 27  # low = motor powered
STEPS_PER_TURN = 200  # full step


class Stepper:
    def __init__(self):
        self.disable = Pin(NENBL, Pin.OUT, value=1)
        self.step = Pin(STEP, Pin.OUT, value=0)
        self.direction = Pin(DIR, Pin.OUT, value=0)

    def turn(self, steps, rpm=60):
        """Positive steps turn one way, negative steps the other."""
        half_us = 60_000_000 // (rpm * STEPS_PER_TURN * 2)
        self.direction.value(1 if steps > 0 else 0)
        self.disable.value(0)
        time.sleep_ms(2)
        try:
            for _ in range(abs(steps)):
                self.step.value(1)
                time.sleep_us(half_us)
                self.step.value(0)
                time.sleep_us(half_us)
        finally:
            self.disable.value(1)


def main():
    motor = Stepper()
    while True:
        motor.turn(STEPS_PER_TURN)
        time.sleep(1)
        motor.turn(-STEPS_PER_TURN)
        time.sleep(5)


if __name__ == "__main__":
    main()
