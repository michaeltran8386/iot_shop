# Circuit: esp32-scd41-co2. MicroPython on ESP32-DevKitC V4.
# Prints CO2, temperature and humidity about every 5 seconds.
import time
from machine import I2C, Pin

SDA = 21
SCL = 22
ADDRESS = 0x62
START, STOP = 0x21B1, 0x3F86
DATA_READY, READ = 0xE4B8, 0xEC05


def crc8(data):
    """CRC-8 from the SCD4x datasheet: polynomial 0x31, start value 0xFF."""
    crc = 0xFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc << 1 ^ 0x31 if crc & 0x80 else crc << 1) & 0xFF
    return crc


def send(i2c, command):
    i2c.writeto(ADDRESS, bytes([command >> 8, command & 0xFF]))


def read_words(i2c, command, count):
    send(i2c, command)
    time.sleep_ms(1)
    data = i2c.readfrom(ADDRESS, count * 3)
    words = []
    for i in range(0, len(data), 3):
        if crc8(data[i:i + 2]) != data[i + 2]:
            raise OSError("SCD41 checksum error")
        words.append(data[i] << 8 | data[i + 1])
    return words


def measure(i2c):
    """Return ppm, degrees C and %RH, or None when no new reading is ready."""
    if not read_words(i2c, DATA_READY, 1)[0] & 0x07FF:
        return None
    co2, raw_t, raw_h = read_words(i2c, READ, 3)
    return co2, -45 + 175 * raw_t / 65535, 100 * raw_h / 65535


def main():
    i2c = I2C(0, scl=Pin(SCL), sda=Pin(SDA), freq=100_000)
    send(i2c, STOP)  # the sensor may still be running after a board reset
    time.sleep_ms(500)
    send(i2c, START)
    while True:
        result = measure(i2c)
        if result:
            print("%d ppm  %.1f C  %.0f %%RH" % result)
        time.sleep(1)


if __name__ == "__main__":
    main()
