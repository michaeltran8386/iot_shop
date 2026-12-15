// Circuit: uno-lm35-analog. Arduino UNO R3.
// Prints the LM35 temperature every second. The LM35 gives 10 mV per degree C.

const int SENSOR_PIN = A0;
const float SUPPLY_V = 5.0;  // measure the +5V pin and put the real value here

void setup() {
  Serial.begin(9600);
}

void loop() {
  long sum = 0;
  for (int i = 0; i < 16; i++) {
    sum += analogRead(SENSOR_PIN);
  }
  float volts = sum / 16.0 * SUPPLY_V / 1024.0;
  Serial.print(volts * 100.0, 1);
  Serial.println(" C");
  delay(1000);
}
