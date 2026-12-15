# Báo cáo chất lượng

Sinh tự động bởi `scripts/build.py`.

## Số bản ghi theo tập dữ liệu

| Giá trị | Số bản ghi |
|---|---|
| circuit_components | 91 |
| circuit_connections | 202 |
| circuit_rule_checks | 113 |
| circuits | 19 |
| components | 64 |
| firmware | 18 |
| libraries | 4 |
| pins | 482 |
| protocols | 2 |
| resolutions | 7 |
| rules | 45 |
| sources | 89 |
| specifications | 326 |
| unresolved_items | 46 |

## Linh kiện theo nhóm

| Giá trị | Số bản ghi |
|---|---|
| actuator | 12 |
| communication | 1 |
| display | 1 |
| microcontroller | 5 |
| other | 9 |
| passive | 6 |
| power | 6 |
| sensor | 24 |

## Thông số theo loại giới hạn

| Giá trị | Số bản ghi |
|---|---|
| absolute_maximum | 50 |
| characteristic | 152 |
| recommended | 83 |
| typical | 41 |

## Thông số theo nguồn

| Giá trị | Số bản ghi |
|---|---|
| adafruit-1201-page | 2 |
| adafruit-1578-page | 3 |
| adafruit-169-page | 2 |
| adafruit-276-page | 2 |
| adafruit-412-page | 3 |
| adafruit-4547-page | 2 |
| adafruit-997-page | 3 |
| arduino-uno-r3-ds | 6 |
| bosch-bme280-ds | 14 |
| bosch-bme680-ds | 9 |
| bosch-bmp390-ds | 6 |
| bourns-mfr-ds | 5 |
| busboard-bb830-page | 2 |
| dfrobot-dfr0034-wiki | 1 |
| dfrobot-dfr0076-wiki | 2 |
| dfrobot-dfr0198-wiki | 3 |
| dfrobot-dfr0231-schematic | 1 |
| dfrobot-dfr0231-wiki | 2 |
| dfrobot-dfr0473-wiki | 5 |
| dfrobot-dfr0486-schematic | 2 |
| dfrobot-dfr0486-wiki | 2 |
| dfrobot-fit0441-wiki | 2 |
| dfrobot-sen0127-wiki | 1 |
| dfrobot-sen0137-schematic | 1 |
| dfrobot-sen0137-wiki | 3 |
| dfrobot-sen0171-wiki | 4 |
| dfrobot-sen0193-wiki | 3 |
| dfrobot-sen0204-wiki | 3 |
| dfrobot-sen0388-wiki | 3 |
| elecfreaks-hcsr04-ds | 5 |
| energizer-a91-ds | 2 |
| espressif-esp32-ds | 1 |
| espressif-wroom32e-ds | 12 |
| jst-ph-ds | 2 |
| omron-g5le-ds | 6 |
| onsemi-1n4001-ds | 6 |
| onsemi-bss138-ds | 5 |
| panasonic-ekmc160911-ds | 6 |
| parallax-servo-guide | 6 |
| pololu-1200-page | 4 |
| pololu-2212-page | 3 |
| raspberrypi-pico-2-ds | 4 |
| raspberrypi-pico-ds | 6 |
| raspberrypi-pico-w-ds | 5 |
| raspberrypi-rp2040-ds | 13 |
| raspberrypi-rp2350-ds | 9 |
| samesky-cem1203-ds | 4 |
| samesky-pj002a-ds | 2 |
| sensirion-scd4x-ds | 7 |
| sensirion-sht3x-dis-ds | 10 |
| sensirion-sht4x-ds | 7 |
| soyo-sy42sth47-ds | 2 |
| ti-bq21040-ds | 5 |
| ti-drv5023-ds | 4 |
| ti-drv8825-ds | 7 |
| ti-drv8833-ds | 8 |
| ti-ina219-ds | 8 |
| ti-ina226-ds | 6 |
| ti-lm2596-ds | 4 |
| ti-lm35-ds | 5 |
| ti-opt3001-ds | 5 |
| ti-sn74ahct125-ds | 7 |
| ti-tlv1117-ds | 5 |
| ti-tmp117-ds | 5 |
| ti-uln2003a-ds | 9 |
| vishay-1n5817-ds | 4 |
| vishay-irlz44-ds | 6 |
| vishay-kseries-ds | 3 |
| vishay-mbb0207-ds | 2 |
| vishay-veml7700-ds | 9 |

## Giấy phép của nguồn

| Giá trị | Số bản ghi |
|---|---|
| Apache-2.0 | 1 |
| CC-BY-ND-4.0 | 5 |
| MIT | 3 |
| OASIS IPR policy | 1 |
| unknown | 79 |

## Việc chưa xử lý

| Giá trị | Số bản ghi |
|---|---|
| blocked_source | 11 |
| conflict | 10 |
| license_review | 4 |
| missing | 14 |

## Mức kiểm chứng

- **Dữ kiện đã thu thập:** thông số và chân, lấy từ tài liệu hãng, có vị trí trang. Tất cả ở trạng thái `needs_review`, chưa có bản ghi nào `verified`.
- **Giá trị đã chuẩn hóa:** khi tài liệu ghi theo VDD, giá trị được tính tại 3.3 V và biểu thức gốc nằm trong `original_value`.
- **Nội dung do AI soạn:** rule, thông báo lỗi, mô tả và các mạch mẫu. Các mạch chỉ qua kiểm tra rule, chưa mô phỏng và chưa lắp thật.
- **Firmware:** file MicroPython chạy đạt với phần cứng giả lập trên máy tính; file Arduino mới kiểm tra tĩnh. Chưa biên dịch và chưa chạy trên board thật.
- **Mô phỏng:** 0. **Kiểm thử phần cứng:** 0.
