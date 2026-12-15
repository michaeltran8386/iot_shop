// Circuit: uno-soil-moisture. Arduino UNO R3.
// Prints the raw reading and a relative moisture level every second.
// Measure your own sensor in dry air and in water, then replace the two values.

const int SENSOR_PIN = A0;
const int DRY = 520;  // example value, calibrate
const int WET = 260;  // example value, calibrate

void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(SENSOR_PIN);
  int level = constrain(map(raw, DRY, WET, 0, 100), 0, 100);
  Serial.print(raw);
  Serial.print("  ");
  Serial.print(level);
  Serial.println(" %");
  delay(1000);
}
