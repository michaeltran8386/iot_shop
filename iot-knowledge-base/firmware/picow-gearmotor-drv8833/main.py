# Circuit: picow-gearmotor-drv8833. MicroPython on Raspberry Pi Pico W.
# Runs the motor both ways and stops when the driver reports a fault.
import time
from machine import PWM, Pin

NSLEEP = 12
AIN1 = 13
AIN2 = 14
NFAULT = 15


class Motor:
    def __init__(self):
        self.enable = Pin(NSLEEP, Pin.OUT, value=0)
        self.fault = Pin(NFAULT, Pin.IN, Pin.PULL_UP)  # open drain, low = fault
        self.forward = PWM(Pin(AIN1), freq=20_000, duty_u16=0)
        self.reverse = PWM(Pin(AIN2), freq=20_000, duty_u16=0)

    def drive(self, speed):
        """Set the speed from -1.0 (full reverse) to 1.0 (full forward)."""
        duty = int(65535 * min(1.0, abs(speed)))
        self.forward.duty_u16(duty if speed > 0 else 0)
        self.reverse.duty_u16(duty if speed < 0 else 0)
        self.enable.value(1)

    def stop(self):
        self.forward.duty_u16(0)
        self.reverse.duty_u16(0)
        self.enable.value(0)


def main():
    motor = Motor()
    try:
        while True:
            for speed in (0.5, 0, -0.5, 0):
                motor.drive(speed)
                for _ in range(20):
                    time.sleep_ms(100)
                    if not motor.fault.value():
                        print("driver fault, motor stopped")
                        return
    finally:
        motor.stop()


if __name__ == "__main__":
    main()
