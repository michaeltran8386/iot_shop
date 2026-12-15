# Circuit: picow-drv8833-pump. MicroPython on Raspberry Pi Pico W.
# Runs the pump for 5 seconds every minute. Keep the pump under water.
import time
from machine import PWM, Pin

NSLEEP = 12
AIN1 = 13
AIN2 = 14
MAX_RUN_S = 10


class Pump:
    def __init__(self):
        self.enable = Pin(NSLEEP, Pin.OUT, value=0)
        self.reverse = Pin(AIN2, Pin.OUT, value=0)
        self.forward = PWM(Pin(AIN1), freq=20_000, duty_u16=0)

    def run(self, seconds, power=1.0):
        """Run for a limited time, then always switch off."""
        try:
            self.enable.value(1)
            time.sleep_ms(2)
            self.forward.duty_u16(int(65535 * max(0.0, min(1.0, power))))
            time.sleep(min(seconds, MAX_RUN_S))
        finally:
            self.stop()

    def stop(self):
        self.forward.duty_u16(0)
        self.enable.value(0)


def main():
    pump = Pump()
    while True:
        pump.run(5)
        time.sleep(55)


if __name__ == "__main__":
    main()
