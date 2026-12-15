# Circuit: pico-sht31-i2c. MicroPython on Raspberry Pi Pico.
# Prints temperature and humidity every 5 seconds.
import time
from machine import I2C, Pin

SDA = 4
SCL = 5
ADDRESS = 0x44


def crc8(data):
    """CRC-8 from the SHT3x datasheet: polynomial 0x31, start value 0xFF."""
    crc = 0xFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc << 1 ^ 0x31 if crc & 0x80 else crc << 1) & 0xFF
    return crc


def measure(i2c):
    """Return degrees C and %RH."""
    i2c.writeto(ADDRESS, b"\x24\x00")  # single shot, high repeatability, no clock stretching
    time.sleep_ms(20)
    data = i2c.readfrom(ADDRESS, 6)
    if crc8(data[0:2]) != data[2] or crc8(data[3:5]) != data[5]:
        raise OSError("SHT31 checksum error")
    raw_t = data[0] << 8 | data[1]
    raw_h = data[3] << 8 | data[4]
    return -45 + 175 * raw_t / 65535, 100 * raw_h / 65535


def main():
    i2c = I2C(0, scl=Pin(SCL), sda=Pin(SDA), freq=100_000)
    while True:
        print("%.2f C  %.1f %%RH" % measure(i2c))
        time.sleep(5)


if __name__ == "__main__":
    main()
