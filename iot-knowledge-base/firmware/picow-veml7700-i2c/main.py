# Circuit: picow-veml7700-i2c. MicroPython on Raspberry Pi Pico W.
# Prints the ambient light level every second. Readings saturate at about 2200 lx.
import struct
import time
from machine import I2C, Pin

SDA = 4
SCL = 5
ADDRESS = 0x10
LUX_PER_COUNT = 0.0336  # gain x2, integration time 100 ms


def start(i2c):
    i2c.writeto_mem(ADDRESS, 0x00, struct.pack("<H", 0x0800))  # gain x2, 100 ms, power on
    time.sleep_ms(200)


def read_lux(i2c):
    return struct.unpack("<H", i2c.readfrom_mem(ADDRESS, 0x04, 2))[0] * LUX_PER_COUNT


def main():
    i2c = I2C(0, scl=Pin(SCL), sda=Pin(SDA), freq=100_000)
    start(i2c)
    while True:
        print("%.1f lx" % read_lux(i2c))
        time.sleep(1)


if __name__ == "__main__":
    main()
