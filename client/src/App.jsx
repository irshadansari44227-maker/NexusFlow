
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import {
  Activity,
  Cpu,
  LayoutDashboard,
  Wifi,
  WifiOff,
  Thermometer,
  Droplets,
  RefreshCw,
  Radio,
  Clock,
  AlertCircle,
  Plus,
  X,
  LoaderCircle,
} from "lucide-react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";
import { Line } from "react-chartjs-2";
import "./App.css";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);

const API_URL = "http://localhost:5000/api";
const SOCKET_URL = "http://localhost:5000";

const initialForm = {
  deviceId: "",
  name: "",
  type: "",
  location: "",
};

function App() {
  const [devices, setDevices] = useState([]);
  const [telemetry, setTelemetry] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Add device form states
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [formData, setFormData] = useState(initialForm);
  const [savingDevice, setSavingDevice] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Fetch dashboard data
  const fetchDashboardData = async () => {
    try {
      setError("");

      const [deviceResponse, telemetryResponse] = await Promise.all([
        axios.get(`${API_URL}/devices`),
        axios.get(`${API_URL}/telemetry`),
      ]);

      setDevices(deviceResponse.data.devices || []);
      setTelemetry(telemetryResponse.data.telemetry || []);
    } catch (err) {
      setError(
        "Unable to connect to the server. Make sure the NexusFlow backend is running."
      );
    } finally {
      setLoading(false);
    }
  };

  // Initial dashboard data
  useEffect(() => {
    fetchDashboardData();
  }, []);

  // Real-time Socket.IO connection
  useEffect(() => {
    const socket = io(SOCKET_URL);

    socket.on("connect", () => {
      console.log("NexusFlow live connection established:", socket.id);
    });

    // Receive new telemetry
    socket.on("new-telemetry", (newReading) => {
      console.log("New telemetry received:", newReading);

      setTelemetry((currentTelemetry) => {
        const updatedTelemetry = [
          newReading,
          ...currentTelemetry.filter(
            (item) => item._id !== newReading._id
          ),
        ];

        return updatedTelemetry.slice(0, 100);
      });
    });

    // Receive newly added device
    socket.on("device-added", (newDevice) => {
      console.log("New device received:", newDevice);

      setDevices((currentDevices) => {
        const exists = currentDevices.some(
          (device) => device.deviceId === newDevice.deviceId
        );

        if (exists) return currentDevices;

        return [newDevice, ...currentDevices];
      });
    });

    // Receive device status updates
    socket.on("device-status-updated", (updatedDevice) => {
      console.log("Device status updated:", updatedDevice);

      setDevices((currentDevices) => {
        const exists = currentDevices.some(
          (device) => device.deviceId === updatedDevice.deviceId
        );

        if (!exists) {
          return [updatedDevice, ...currentDevices];
        }

        return currentDevices.map((device) =>
          device.deviceId === updatedDevice.deviceId
            ? updatedDevice
            : device
        );
      });
    });

    socket.on("connect_error", (err) => {
      console.error("Socket connection error:", err.message);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Handle form input changes
  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((currentData) => ({
      ...currentData,
      [name]: value,
    }));

    setFormError("");
    setSuccessMessage("");
  };

  // Open add device form
  const openAddDeviceForm = () => {
    setFormData(initialForm);
    setFormError("");
    setSuccessMessage("");
    setShowAddDevice(true);
  };

  // Close add device form
  const closeAddDeviceForm = () => {
    if (savingDevice) return;

    setShowAddDevice(false);
    setFormData(initialForm);
    setFormError("");
    setSuccessMessage("");
  };

  // Add new device to backend
  const handleAddDevice = async (event) => {
    event.preventDefault();

    setFormError("");
    setSuccessMessage("");

    const devicePayload = {
      deviceId: formData.deviceId.trim().toUpperCase(),
      name: formData.name.trim(),
      type: formData.type.trim(),
      location: formData.location.trim() || "Not specified",
    };

    if (
      !devicePayload.deviceId ||
      !devicePayload.name ||
      !devicePayload.type
    ) {
      setFormError("Please fill in all required fields.");
      return;
    }

    setSavingDevice(true);

    try {
      const response = await axios.post(
        `${API_URL}/devices`,
        devicePayload
      );

      const createdDevice = response.data.device;

      if (createdDevice) {
        setDevices((currentDevices) => {
          const exists = currentDevices.some(
            (device) => device.deviceId === createdDevice.deviceId
          );

          if (exists) return currentDevices;

          return [createdDevice, ...currentDevices];
        });
      }

      setSuccessMessage("Device added successfully!");
      setFormData(initialForm);

      window.setTimeout(() => {
        setShowAddDevice(false);
        setSuccessMessage("");
      }, 1200);
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.response?.data?.error ||
        "Unable to add device. Please try again.";

      setFormError(message);
    } finally {
      setSavingDevice(false);
    }
  };

  // Device statistics
  const onlineDevices = devices.filter(
    (device) => device.status === "online"
  ).length;

  const offlineDevices = devices.filter(
    (device) => device.status === "offline"
  ).length;

  // Latest sensor readings
  const latestTemperature = telemetry.find(
    (item) => item.sensorType.toLowerCase() === "temperature"
  );

  const latestHumidity = telemetry.find(
    (item) => item.sensorType.toLowerCase() === "humidity"
  );

  // Temperature chart data
  const temperatureReadings = useMemo(
    () =>
      [...telemetry]
        .filter((item) => item.sensorType.toLowerCase() === "temperature")
        .reverse()
        .slice(-10),
    [telemetry]
  );

  const chartData = {
    labels: temperatureReadings.map((item) =>
      new Date(item.recordedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    ),
    datasets: [
      {
        label: "Temperature (°C)",
        data: temperatureReadings.map((item) => item.value),
        borderColor: "#8b5cf6",
        backgroundColor: "rgba(139, 92, 246, 0.15)",
        tension: 0.4,
        fill: true,
        pointRadius: 3,
        pointHoverRadius: 6,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: "#8b91a7" },
      },
      y: {
        grid: { color: "rgba(148, 163, 184, 0.1)" },
        ticks: { color: "#8b91a7" },
      },
    },
  };

  const formatTime = (date) => {
    if (!date) return "Never";
    return new Date(date).toLocaleString();
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Radio size={23} />
          </div>
          <div>
            <h2>NexusFlow</h2>
            <span>IoT Intelligence</span>
          </div>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <div className="nav-item active">
          <LayoutDashboard size={18} />
          <span>Dashboard</span>
        </div>

        <div className="sidebar-bottom">
          <div className="connection-indicator">
            <span className="pulse-dot" />
            <div>
              <strong>System Status</strong>
              <p>Monitoring active</p>
            </div>
          </div>
          <p className="sidebar-footer">NexusFlow v1.0</p>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="breadcrumb">Workspace / Overview</p>
            <h1>IoT Dashboard</h1>
            <p className="page-subtitle">
              Monitor your devices and sensor data in real time.
            </p>
          </div>

          <div className="topbar-actions">
            <button
              className="refresh-button"
              onClick={fetchDashboardData}
              disabled={loading}
              type="button"
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} />
              Refresh
            </button>

            <button
              className="add-device-button"
              onClick={openAddDeviceForm}
              type="button"
            >
              <Plus size={17} />
              Add Device
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner">
            <AlertCircle size={18} />
            {error}
          </div>
        )}

        {/* Add Device Modal */}
        {showAddDevice && (
          <div
            className="modal-overlay"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeAddDeviceForm();
              }
            }}
          >
            <div
              className="device-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-device-title"
            >
              <div className="modal-header">
                <div>
                  <h2 id="add-device-title">Add New Device</h2>
                  <p>Register a new IoT device in NexusFlow.</p>
                </div>

                <button
                  className="modal-close"
                  onClick={closeAddDeviceForm}
                  disabled={savingDevice}
                  aria-label="Close form"
                  type="button"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleAddDevice}>
                <div className="form-group">
                  <label htmlFor="deviceId">Device ID *</label>
                  <input
                    id="deviceId"
                    name="deviceId"
                    type="text"
                    placeholder="Example: NFX-002"
                    value={formData.deviceId}
                    onChange={handleInputChange}
                    required
                    disabled={savingDevice}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="deviceName">Device Name *</label>
                  <input
                    id="deviceName"
                    name="name"
                    type="text"
                    placeholder="Example: Humidity Sensor"
                    value={formData.name}
                    onChange={handleInputChange}
                    required
                    disabled={savingDevice}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="deviceType">Device Type *</label>
                  <select
                    id="deviceType"
                    name="type"
                    value={formData.type}
                    onChange={handleInputChange}
                    required
                    disabled={savingDevice}
                  >
                    <option value="">Select device type</option>
                    <option value="Temperature">Temperature</option>
                    <option value="Humidity">Humidity</option>
                    <option value="Pressure">Pressure</option>
                    <option value="Motion">Motion</option>
                    <option value="Light">Light</option>
                    <option value="Air Quality">Air Quality</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="deviceLocation">Location</label>
                  <input
                    id="deviceLocation"
                    name="location"
                    type="text"
                    placeholder="Example: Lab 2"
                    value={formData.location}
                    onChange={handleInputChange}
                    disabled={savingDevice}
                  />
                </div>

                {formError && (
                  <div className="form-message form-error">
                    <AlertCircle size={16} />
                    {formError}
                  </div>
                )}

                {successMessage && (
                  <div className="form-message form-success">
                    {successMessage}
                  </div>
                )}

                <div className="modal-actions">
                  <button
                    type="button"
                    className="cancel-button"
                    onClick={closeAddDeviceForm}
                    disabled={savingDevice}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="submit-device-button"
                    disabled={savingDevice}
                  >
                    {savingDevice ? (
                      <>
                        <LoaderCircle size={16} className="spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Plus size={16} />
                        Add Device
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-top">
              <span>Total Devices</span>
              <div className="stat-icon purple">
                <Cpu size={20} />
              </div>
            </div>
            <h2>{loading ? "—" : devices.length}</h2>
            <p className="stat-caption">Registered devices</p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Online Devices</span>
              <div className="stat-icon green">
                <Wifi size={20} />
              </div>
            </div>
            <h2>{loading ? "—" : onlineDevices}</h2>
            <p className="stat-caption green-text">Active connections</p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Offline Devices</span>
              <div className="stat-icon red">
                <WifiOff size={20} />
              </div>
            </div>
            <h2>{loading ? "—" : offlineDevices}</h2>
            <p className="stat-caption">Disconnected devices</p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Data Readings</span>
              <div className="stat-icon blue">
                <Activity size={20} />
              </div>
            </div>
            <h2>{loading ? "—" : telemetry.length}</h2>
            <p className="stat-caption">Stored telemetry records</p>
          </div>
        </section>

        <section className="sensor-grid">
          <div className="sensor-card temperature-card">
            <div className="sensor-heading">
              <div className="stat-icon orange">
                <Thermometer size={20} />
              </div>
              <span>Temperature</span>
            </div>
            <div className="sensor-value">
              {latestTemperature ? latestTemperature.value : "--"}
              <small>{latestTemperature?.unit || "°C"}</small>
            </div>
            <p>Latest recorded reading</p>
          </div>

          <div className="sensor-card humidity-card">
            <div className="sensor-heading">
              <div className="stat-icon cyan">
                <Droplets size={20} />
              </div>
              <span>Humidity</span>
            </div>
            <div className="sensor-value">
              {latestHumidity ? latestHumidity.value : "--"}
              <small>{latestHumidity?.unit || "%"}</small>
            </div>
            <p>Latest recorded reading</p>
          </div>
        </section>

        <section className="content-grid">
          <div className="panel chart-panel">
            <div className="panel-header">
              <div>
                <h3>Temperature Analytics</h3>
                <p>Recent sensor readings</p>
              </div>
              <span className="live-tag">
                <span className="pulse-dot" />
                LIVE DATA
              </span>
            </div>

            <div className="chart-container">
              {temperatureReadings.length > 0 ? (
                <Line data={chartData} options={chartOptions} />
              ) : (
                <div className="empty-chart">
                  <Activity size={28} />
                  <p>No temperature readings available yet.</p>
                </div>
              )}
            </div>
          </div>

          <div className="panel activity-panel">
            <div className="panel-header">
              <div>
                <h3>Recent Telemetry</h3>
                <p>Latest sensor activity</p>
              </div>
            </div>

            <div className="activity-list">
              {telemetry.slice(0, 5).map((item, index) => (
                <div className="activity-item" key={item._id || index}>
                  <div className="activity-icon">
                    {item.sensorType.toLowerCase() === "temperature" ? (
                      <Thermometer size={16} />
                    ) : (
                      <Droplets size={16} />
                    )}
                  </div>
                  <div className="activity-info">
                    <strong>{item.sensorType}</strong>
                    <span>{item.deviceId}</span>
                  </div>
                  <div className="activity-value">
                    {item.value} {item.unit}
                  </div>
                </div>
              ))}

              {telemetry.length === 0 && (
                <div className="empty-activity">
                  No telemetry data available.
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="panel devices-panel">
          <div className="panel-header">
            <div>
              <h3>Registered Devices</h3>
              <p>Device inventory and connection status</p>
            </div>
            <span className="device-count">{devices.length} devices</span>
          </div>

          <div className="table-wrapper">
            <table className="device-table">
              <thead>
                <tr>
                  <th>DEVICE</th>
                  <th>TYPE</th>
                  <th>LOCATION</th>
                  <th>STATUS</th>
                  <th>LAST SEEN</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((device) => (
                  <tr key={device._id || device.deviceId}>
                    <td>
                      <div className="device-name">
                        <div className="device-avatar">
                          <Cpu size={17} />
                        </div>
                        <div>
                          <strong>{device.name}</strong>
                          <span>{device.deviceId}</span>
                        </div>
                      </div>
                    </td>
                    <td>{device.type}</td>
                    <td>{device.location || "Not specified"}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          device.status === "online" ? "online" : "offline"
                        }`}
                      >
                        <span className="status-dot" />
                        {device.status}
                      </span>
                    </td>
                    <td className="last-seen">
                      <Clock size={14} />
                      {formatTime(device.lastSeen)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {devices.length === 0 && !loading && (
              <div className="empty-table">
                No devices registered yet.
              </div>
            )}
          </div>
        </section>

        <footer className="dashboard-footer">
          NexusFlow IoT Monitoring Platform
          <span>Powered by MongoDB &amp; Node.js</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
