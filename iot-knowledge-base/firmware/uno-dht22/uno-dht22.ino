// Circuit: uno-dht22. Arduino UNO R3.
// Prints temperature and humidity every 5 seconds.
// Needs "DHT sensor library" 1.4.7 and "Adafruit Unified Sensor" from the Library Manager.

#include <DHT.h>

const int SENSOR_PIN = 2;

DHT dht(SENSOR_PIN, DHT22);

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  delay(5000);
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();
  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("read error");
    return;
  }
  Serial.print(temperature, 1);
  Serial.print(" C  ");
  Serial.print(humidity, 1);
  Serial.println(" %RH");
}
