
const API_URL = "http://localhost:5000/api";

const sensors = [
  {
    deviceId: "NFX-001",
    sensorType: "Temperature",
    unit: "°C",
    min: 24,
    max: 32,
  },
  {
    deviceId: "NFX-002",
    sensorType: "Humidity",
    unit: "%",
    min: 45,
    max: 75,
  },
];

function randomValue(min, max) {
  return Number((Math.random() * (max - min) + min).toFixed(1));
}

async function sendReading(sensor) {
  const value = randomValue(sensor.min, sensor.max);

  const response = await fetch(`${API_URL}/telemetry`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      deviceId: sensor.deviceId,
      sensorType: sensor.sensorType,
      value,
      unit: sensor.unit,
    }),
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || result.error || "API request failed");
  }

  console.log(
    `${new Date().toLocaleTimeString()} | ${sensor.sensorType}: ${value}${sensor.unit} | Saved successfully`
  );
}

async function generateReadings() {
  try {
    await Promise.all(sensors.map(sendReading));
  } catch (error) {
    console.error("Simulator error:", error.message);
  }
}

console.log("==================================");
console.log(" NexusFlow IoT Simulator Started");
console.log(" Generating readings every 3 sec");
console.log(" Press CTRL + C to stop");
console.log("==================================");

generateReadings();
setInterval(generateReadings, 3000);
