# Circuit: pico2-oled-status. MicroPython on Raspberry Pi Pico 2.
# Shows the uptime on the OLED. Install the driver once: mpremote mip install ssd1306
import time
from machine import I2C, Pin
from ssd1306 import SSD1306_I2C

SDA = 4
SCL = 5
ADDRESS = 0x3C


def uptime_text(seconds):
    return "%02d:%02d:%02d" % (seconds // 3600, seconds // 60 % 60, seconds % 60)


def main():
    i2c = I2C(0, scl=Pin(SCL), sda=Pin(SDA), freq=100_000)
    display = SSD1306_I2C(128, 64, i2c, addr=ADDRESS)
    seconds = 0
    while True:
        display.fill(0)
        display.text("IoT Studio", 0, 0)
        display.text(uptime_text(seconds), 0, 24)
        display.show()
        time.sleep(1)
        seconds += 1


if __name__ == "__main__":
    main()
