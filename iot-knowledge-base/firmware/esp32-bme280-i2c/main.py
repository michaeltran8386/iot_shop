# Circuit: esp32-bme280-i2c. MicroPython on ESP32-DevKitC V4.
# Prints temperature, humidity and pressure every 5 seconds.
import struct
import time
from machine import I2C, Pin

SDA = 21
SCL = 22
ADDRESS = 0x76


def signed8(value):
    return value - 256 if value > 127 else value


class BME280:
    """Register map and integer formulas: BME280 datasheet sections 4.2 and 5."""

    def __init__(self, i2c):
        self.i2c = i2c
        if self.read(0xD0, 1)[0] != 0x60:
            raise OSError("BME280 not found")
        a = self.read(0x88, 24)
        b = self.read(0xE1, 7)
        self.t = struct.unpack("<Hhh", a[:6])
        self.p = struct.unpack("<Hhhhhhhhh", a[6:])
        h2, h3 = struct.unpack("<hB", b[:3])
        h4 = signed8(b[3]) * 16 + (b[4] & 15)
        h5 = signed8(b[5]) * 16 + (b[4] >> 4)
        self.h = (self.read(0xA1, 1)[0], h2, h3, h4, h5, signed8(b[6]))

    def read(self, register, count):
        return self.i2c.readfrom_mem(ADDRESS, register, count)

    def measure(self):
        """Return degrees C, %RH and hPa."""
        self.i2c.writeto_mem(ADDRESS, 0xF2, b"\x01")  # humidity oversampling x1
        self.i2c.writeto_mem(ADDRESS, 0xF4, b"\x25")  # temperature and pressure x1, forced mode
        time.sleep_ms(20)
        d = self.read(0xF7, 8)
        raw_p = d[0] << 12 | d[1] << 4 | d[2] >> 4
        raw_t = d[3] << 12 | d[4] << 4 | d[5] >> 4
        return self.compensate(raw_t, raw_p, d[6] << 8 | d[7])

    def compensate(self, raw_t, raw_p, raw_h):
        t1, t2, t3 = self.t
        x = raw_t // 16 - t1
        fine = ((((raw_t >> 3) - (t1 << 1)) * t2) >> 11) + (((x * x >> 12) * t3) >> 14)
        temperature = ((fine * 5 + 128) >> 8) / 100

        p1, p2, p3, p4, p5, p6, p7, p8, p9 = self.p
        a = fine - 128000
        b = a * a * p6 + (a * p5 << 17) + (p4 << 35)
        a = (a * a * p3 >> 8) + (a * p2 << 12)
        a = ((1 << 47) + a) * p1 >> 33
        pressure = 0
        if a:
            p = (((1048576 - raw_p) << 31) - b) * 3125 // a
            p = ((p + (p9 * (p >> 13) * (p >> 13) >> 25) + (p8 * p >> 19)) >> 8) + (p7 << 4)
            pressure = p / 25600

        h1, h2, h3, h4, h5, h6 = self.h
        x = fine - 76800
        scale = ((((x * h6 >> 10) * ((x * h3 >> 11) + 32768)) >> 10) + 2097152) * h2 + 8192 >> 14
        x = (((raw_h << 14) - (h4 << 20) - h5 * x + 16384) >> 15) * scale
        x -= ((x >> 15) * (x >> 15) >> 7) * h1 >> 4
        humidity = (max(0, min(x, 419430400)) >> 12) / 1024
        return temperature, humidity, pressure


def main():
    sensor = BME280(I2C(0, scl=Pin(SCL), sda=Pin(SDA), freq=100_000))
    while True:
        print("%.2f C  %.1f %%RH  %.1f hPa" % sensor.measure())
        time.sleep(5)


if __name__ == "__main__":
    main()
