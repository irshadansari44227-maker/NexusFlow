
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
  Eye,
  ArrowLeft,
  Bell,
  AlertTriangle,
  CheckCircle2,
  Download,
  BarChart3,
  CalendarDays,
  Filter,
} from "lucide-react";

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
} from "chart.js";

import { Line, Bar } from "react-chartjs-2";
import "./App.css";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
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

const chartColors = [
  "#8b5cf6",
  "#22d3ee",
  "#fb923c",
  "#34d399",
  "#f472b6",
];

const ALERT_THRESHOLDS = {
  temperature: 30,
  humidity: 70,
};

function applyReadingToAlerts(currentAlerts, reading) {
  const sensorType = reading.sensorType?.toLowerCase();
  const threshold = ALERT_THRESHOLDS[sensorType];

  if (threshold === undefined || !reading.deviceId) {
    return currentAlerts;
  }

  const alertKey = `${reading.deviceId}::${sensorType}`;
  const isAboveLimit = Number(reading.value) > threshold;

  const activeAlertIndex = currentAlerts.findIndex(
    (alert) =>
      alert.alertKey === alertKey &&
      alert.status === "active"
  );

  if (isAboveLimit) {
    if (activeAlertIndex !== -1) {
      return currentAlerts.map((alert, index) =>
        index === activeAlertIndex
          ? {
              ...alert,
              value: reading.value,
              unit: reading.unit,
              updatedAt:
                reading.recordedAt || new Date().toISOString(),
            }
          : alert
      );
    }

    return [
      {
        id: reading._id || `${alertKey}-${Date.now()}`,
        alertKey,
        deviceId: reading.deviceId,
        sensorType: reading.sensorType,
        value: reading.value,
        unit: reading.unit,
        threshold,
        status: "active",
        createdAt:
          reading.recordedAt || new Date().toISOString(),
        resolvedAt: null,
      },
      ...currentAlerts,
    ].slice(0, 100);
  }

  if (activeAlertIndex !== -1) {
    return currentAlerts.map((alert, index) =>
      index === activeAlertIndex
        ? {
            ...alert,
            status: "resolved",
            resolvedAt:
              reading.recordedAt || new Date().toISOString(),
          }
        : alert
    );
  }

  return currentAlerts;
}

function buildAlertsFromReadings(readings) {
  return [...readings]
    .sort(
      (a, b) =>
        new Date(a.recordedAt).getTime() -
        new Date(b.recordedAt).getTime()
    )
    .reduce(
      (alerts, reading) =>
        applyReadingToAlerts(alerts, reading),
      []
    );
}

function App() {
  const [devices, setDevices] = useState([]);
  const [telemetry, setTelemetry] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showAddDevice, setShowAddDevice] = useState(false);
  const [formData, setFormData] = useState(initialForm);
  const [savingDevice, setSavingDevice] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Individual device monitoring
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [deviceTelemetry, setDeviceTelemetry] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  // Smart sensor alerts
  const [alerts, setAlerts] = useState(() => {
    try {
      return JSON.parse(
        window.localStorage.getItem("nexusflow-alerts") || "[]"
      );
    } catch {
      return [];
    }
  });

  const [alertFilter, setAlertFilter] = useState("all");

  // Advanced Analytics
  const [analyticsRange, setAnalyticsRange] = useState("7");
  const [analyticsSensor, setAnalyticsSensor] = useState("All");
  const [analyticsDevice, setAnalyticsDevice] = useState("All");
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");

  // Save alerts
  useEffect(() => {
    window.localStorage.setItem(
      "nexusflow-alerts",
      JSON.stringify(alerts)
    );
  }, [alerts]);

  // Fetch dashboard data
  const fetchDashboardData = async () => {
    try {
      setError("");

      const [deviceResponse, telemetryResponse] =
        await Promise.all([
          axios.get(`${API_URL}/devices`),
          axios.get(`${API_URL}/telemetry`),
        ]);

      const deviceData = deviceResponse.data;

      const fetchedDevices = Array.isArray(deviceData)
        ? deviceData
        : deviceData.devices || deviceData.data || [];

      setDevices(fetchedDevices);

      const telemetryData = telemetryResponse.data;

      const fetchedReadings = Array.isArray(telemetryData)
        ? telemetryData
        : telemetryData.telemetry ||
          telemetryData.readings ||
          telemetryData.data ||
          [];

      setTelemetry(fetchedReadings);

      setAlerts((current) =>
        current.length > 0
          ? current
          : buildAlertsFromReadings(fetchedReadings)
      );
    } catch (err) {
      console.error(
        "Dashboard API Error:",
        err.response?.data || err
      );

      setError(
        err.response?.data?.message ||
          "Unable to connect to the server. Make sure the NexusFlow backend is running."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  // Socket.IO real-time connection
  useEffect(() => {
    const socket = io(SOCKET_URL);

    socket.on("connect", () => {
      console.log(
        "NexusFlow live connection established:",
        socket.id
      );
    });

    socket.on("new-telemetry", (newReading) => {
      setAlerts((current) =>
        applyReadingToAlerts(current, newReading)
      );

      setTelemetry((current) => {
        const updated = [
          newReading,
          ...current.filter(
            (item) => item._id !== newReading._id
          ),
        ];

        return updated.slice(0, 100);
      });

      setDeviceTelemetry((current) => {
        if (
          !selectedDevice ||
          newReading.deviceId !== selectedDevice.deviceId
        ) {
          return current;
        }

        if (
          current.some(
            (item) => item._id === newReading._id
          )
        ) {
          return current;
        }

        return [newReading, ...current].slice(0, 100);
      });
    });

    socket.on("device-added", (newDevice) => {
      setDevices((current) => {
        const exists = current.some(
          (device) =>
            device.deviceId === newDevice.deviceId
        );

        return exists ? current : [newDevice, ...current];
      });
    });

    socket.on("device-status-updated", (updatedDevice) => {
      setDevices((current) => {
        const exists = current.some(
          (device) =>
            device.deviceId === updatedDevice.deviceId
        );

        if (!exists) return [updatedDevice, ...current];

        return current.map((device) =>
          device.deviceId === updatedDevice.deviceId
            ? updatedDevice
            : device
        );
      });

      setSelectedDevice((current) =>
        current?.deviceId === updatedDevice.deviceId
          ? updatedDevice
          : current
      );
    });

    socket.on("connect_error", (err) => {
      console.error(
        "Socket connection error:",
        err.message
      );
    });

    return () => socket.disconnect();
  }, [selectedDevice]);

  // Load individual device telemetry
  const handleViewDevice = async (device) => {
    setSelectedDevice(device);
    setDeviceTelemetry([]);
    setDetailError("");
    setDetailLoading(true);

    try {
      const response = await axios.get(
        `${API_URL}/telemetry/${encodeURIComponent(
          device.deviceId
        )}`
      );

      setDeviceTelemetry(response.data.telemetry || []);
    } catch (err) {
      setDetailError(
        err.response?.data?.message ||
          "Unable to load this device's telemetry history."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDeviceDetails = () => {
    setSelectedDevice(null);
    setDeviceTelemetry([]);
    setDetailError("");
  };

  // Add device form
  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));

    setFormError("");
    setSuccessMessage("");
  };

  const openAddDeviceForm = () => {
    setFormData(initialForm);
    setFormError("");
    setSuccessMessage("");
    setShowAddDevice(true);
  };

  const closeAddDeviceForm = () => {
    if (savingDevice) return;

    setShowAddDevice(false);
    setFormData(initialForm);
    setFormError("");
    setSuccessMessage("");
  };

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
        setDevices((current) => {
          const exists = current.some(
            (device) =>
              device.deviceId === createdDevice.deviceId
          );

          return exists
            ? current
            : [createdDevice, ...current];
        });
      }

      setSuccessMessage("Device added successfully!");
      setFormData(initialForm);

      window.setTimeout(() => {
        setShowAddDevice(false);
        setSuccessMessage("");
      }, 1200);
    } catch (err) {
      setFormError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Unable to add device. Please try again."
      );
    } finally {
      setSavingDevice(false);
    }
  };

  // Advanced Analytics API
  useEffect(() => {
    let cancelled = false;

    const loadAnalytics = async () => {
      setAnalyticsLoading(true);
      setAnalyticsError("");

      try {
        const params = {
          limit: 5000,
        };

        if (analyticsSensor !== "All") {
          params.sensorType = analyticsSensor;
        }

        if (analyticsDevice !== "All") {
          params.deviceId = analyticsDevice;
        }

        if (analyticsRange !== "all") {
          const end = new Date();
          const start = new Date();

          start.setDate(
            start.getDate() - Number(analyticsRange)
          );

          params.from = start.toISOString().slice(0, 10);
          params.to = end.toISOString().slice(0, 10);
        }

        const response = await axios.get(
          `${API_URL}/telemetry/analytics`,
          { params }
        );

        if (!cancelled) {
          setAnalyticsData(response.data);
        }
      } catch (err) {
        if (!cancelled) {
          setAnalyticsError(
            err.response?.data?.message ||
              "Unable to load analytics. Check the backend server."
          );
        }
      } finally {
        if (!cancelled) {
          setAnalyticsLoading(false);
        }
      }
    };

    loadAnalytics();

    return () => {
      cancelled = true;
    };
  }, [analyticsRange, analyticsSensor, analyticsDevice]);

  // Export analytics to CSV
  const exportAnalyticsCSV = () => {
    const readings = analyticsData?.readings || [];

    if (!readings.length) return;

    const headers = [
      "Device ID",
      "Sensor Type",
      "Value",
      "Unit",
      "Recorded At",
    ];

    const rows = readings.map((item) => [
      item.deviceId,
      item.sensorType,
      item.value,
      item.unit,
      item.recordedAt,
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map(
            (value) =>
              '"' +
              String(value ?? "").replace(/"/g, '""') +
              '"'
          )
          .join(",")
      )
      .join("\r\n");

    const blob = new Blob(
      ["\uFEFF" + csv],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      "nexusflow-analytics-" +
      new Date().toISOString().slice(0, 10) +
      ".csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  };

  // Analytics summary
  const analyticsSummary = analyticsData?.summary || {};
  const analyticsStats = analyticsData?.sensorStatistics || [];

  const analyticsSensorOptions = [
    ...new Set([
      ...devices.map((device) => device.type),
      ...analyticsStats.map((item) => item.sensorType),
    ]),
  ].filter(Boolean);

  // Analytics chart options
  const analyticsChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      intersect: false,
      mode: "index",
    },
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        enabled: true,
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          color: "#8b91a7",
          maxTicksLimit: 8,
          maxRotation: 35,
          minRotation: 0,
        },
      },
      y: {
        grid: {
          color: "rgba(148, 163, 184, 0.1)",
        },
        ticks: {
          color: "#8b91a7",
        },
      },
    },
  };

  // Prepare separate sensor trend charts
  const analyticsSensorCharts = useMemo(() => {
    const readings = [
      ...(analyticsData?.readings || []),
    ]
      .filter(
        (item) =>
          item.sensorType &&
          Number.isFinite(Number(item.value)) &&
          item.recordedAt
      )
      .sort(
        (a, b) =>
          new Date(a.recordedAt).getTime() -
          new Date(b.recordedAt).getTime()
      );

    const bucketType =
      analyticsRange === "1" ? "hour" : "day";

    const sensorGroups = new Map();

    readings.forEach((reading) => {
      const date = new Date(reading.recordedAt);

      if (Number.isNaN(date.getTime())) return;

      const bucketKey =
        bucketType === "hour"
          ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`
          : `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

      const bucketLabel =
        bucketType === "hour"
          ? date.toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "2-digit",
            })
          : date.toLocaleDateString([], {
              month: "short",
              day: "numeric",
            });

      const sensorType = reading.sensorType;

      if (!sensorGroups.has(sensorType)) {
        sensorGroups.set(sensorType, new Map());
      }

      const buckets = sensorGroups.get(sensorType);

      if (!buckets.has(bucketKey)) {
        buckets.set(bucketKey, {
          label: bucketLabel,
          timestamp: date.getTime(),
          sum: 0,
          count: 0,
        });
      }

      const bucket = buckets.get(bucketKey);

      bucket.sum += Number(reading.value);
      bucket.count += 1;
    });

    return Array.from(sensorGroups.entries()).map(
      ([sensorType, buckets]) => {
        const points = Array.from(buckets.values()).sort(
          (a, b) => a.timestamp - b.timestamp
        );

        const color =
          sensorType.toLowerCase() === "temperature"
            ? "#fb923c"
            : sensorType.toLowerCase() === "humidity"
            ? "#22d3ee"
            : "#8b5cf6";

        return {
          sensorType,
          count: points.reduce(
            (total, point) => total + point.count,
            0
          ),
          data: {
            labels: points.map((point) => point.label),
            datasets: [
              {
                label: `${sensorType} Average`,
                data: points.map(
                  (point) => point.sum / point.count
                ),
                borderColor: color,
                backgroundColor: color + "22",
                tension: 0.35,
                fill: true,
                pointRadius: 3,
                pointHoverRadius: 6,
                spanGaps: true,
              },
            ],
          },
        };
      }
    );
  }, [analyticsData, analyticsRange]);

  // Device-wise comparison chart
  const analyticsDeviceChartData = useMemo(() => {
    const statistics = [
      ...(analyticsData?.deviceStatistics || []),
    ].sort(
      (a, b) => b.totalReadings - a.totalReadings
    );

    return {
      labels: statistics.map((item) => item.deviceId),
      datasets: [
        {
          label: "Total Readings",
          data: statistics.map(
            (item) => item.totalReadings
          ),
          backgroundColor: [
            "#8b5cf6",
            "#22d3ee",
            "#fb923c",
            "#34d399",
            "#f472b6",
          ],
          borderRadius: 6,
        },
      ],
    };
  }, [analyticsData]);

  // Main dashboard statistics
  const onlineDevices = devices.filter(
    (device) => device.status === "online"
  ).length;

  const offlineDevices = devices.filter(
    (device) => device.status === "offline"
  ).length;

  const latestTemperature = telemetry.find(
    (item) =>
      item.sensorType?.toLowerCase() === "temperature"
  );

  const latestHumidity = telemetry.find(
    (item) =>
      item.sensorType?.toLowerCase() === "humidity"
  );

  const temperatureReadings = useMemo(
    () =>
      [...telemetry]
        .filter(
          (item) =>
            item.sensorType?.toLowerCase() === "temperature"
        )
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
        data: temperatureReadings.map(
          (item) => item.value
        ),
        borderColor: "#8b5cf6",
        backgroundColor: "rgba(139, 92, 246, 0.15)",
        tension: 0.4,
        fill: true,
        pointRadius: 3,
        pointHoverRadius: 6,
      },
    ],
  };

  // Individual device chart
  const sortedDeviceReadings = useMemo(
    () =>
      [...deviceTelemetry].sort(
        (a, b) =>
          new Date(a.recordedAt).getTime() -
          new Date(b.recordedAt).getTime()
      ),
    [deviceTelemetry]
  );

  const deviceSensorTypes = [
    ...new Set(
      sortedDeviceReadings.map(
        (item) => item.sensorType
      )
    ),
  ];

  const deviceChartData = {
    labels: sortedDeviceReadings.map((item) =>
      new Date(item.recordedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    ),
    datasets: deviceSensorTypes.map(
      (sensorType, index) => {
        const unit =
          sortedDeviceReadings.find(
            (item) => item.sensorType === sensorType
          )?.unit || "";

        return {
          label: `${sensorType} (${unit})`,
          data: sortedDeviceReadings.map((item) =>
            item.sensorType === sensorType
              ? item.value
              : null
          ),
          borderColor:
            chartColors[index % chartColors.length],
          backgroundColor:
            chartColors[index % chartColors.length] + "22",
          tension: 0.35,
          spanGaps: false,
          pointRadius: 3,
          pointHoverRadius: 6,
        };
      }
    ),
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          color: "#8b91a7",
        },
      },
      y: {
        grid: {
          color: "rgba(148, 163, 184, 0.1)",
        },
        ticks: {
          color: "#8b91a7",
        },
      },
    },
  };

  const deviceChartOptions = {
    ...chartOptions,
    plugins: {
      legend: {
        display: true,
        labels: {
          color: "#aab1c5",
        },
      },
    },
  };

  // Latest reading for selected device
  const latestDeviceReadings = deviceSensorTypes.map(
    (sensorType) => {
      const reading = [...deviceTelemetry]
        .filter(
          (item) => item.sensorType === sensorType
        )
        .sort(
          (a, b) =>
            new Date(b.recordedAt).getTime() -
            new Date(a.recordedAt).getTime()
        )[0];

      return reading;
    }
  );

  // Alert statistics
  const activeAlertCount = alerts.filter(
    (alert) => alert.status === "active"
  ).length;

  const resolvedAlertCount = alerts.filter(
    (alert) => alert.status === "resolved"
  ).length;

  const visibleAlerts = alerts.filter((alert) =>
    alertFilter === "all"
      ? true
      : alert.status === alertFilter
  );

  const formatTime = (date) => {
    if (!date) return "Never";

    return new Date(date).toLocaleString();
  };

  const currentSelectedDevice = selectedDevice
    ? devices.find(
        (device) =>
          device.deviceId === selectedDevice.deviceId
      ) || selectedDevice
    : null;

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
            <p className="breadcrumb">
              Workspace /{" "}
              {selectedDevice
                ? "Device Details"
                : "Overview"}
            </p>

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
              <RefreshCw
                size={16}
                className={loading ? "spin" : ""}
              />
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
                  <h2 id="add-device-title">
                    Add New Device
                  </h2>
                  <p>
                    Register a new IoT device in NexusFlow.
                  </p>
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
                  <label htmlFor="deviceId">
                    Device ID *
                  </label>

                  <input
                    id="deviceId"
                    name="deviceId"
                    type="text"
                    placeholder="Example: NFX-003"
                    value={formData.deviceId}
                    onChange={handleInputChange}
                    required
                    disabled={savingDevice}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="deviceName">
                    Device Name *
                  </label>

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
                  <label htmlFor="deviceType">
                    Device Type *
                  </label>

                  <select
                    id="deviceType"
                    name="type"
                    value={formData.type}
                    onChange={handleInputChange}
                    required
                    disabled={savingDevice}
                  >
                    <option value="">
                      Select device type
                    </option>
                    <option value="Temperature">
                      Temperature
                    </option>
                    <option value="Humidity">
                      Humidity
                    </option>
                    <option value="Pressure">
                      Pressure
                    </option>
                    <option value="Motion">Motion</option>
                    <option value="Light">Light</option>
                    <option value="Air Quality">
                      Air Quality
                    </option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="deviceLocation">
                    Location
                  </label>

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
                        <LoaderCircle
                          size={16}
                          className="spin"
                        />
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

        {/* Dashboard Overview */}
        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-top">
              <span>Total Devices</span>
              <div className="stat-icon purple">
                <Cpu size={20} />
              </div>
            </div>

            <h2>{loading ? "—" : devices.length}</h2>
            <p className="stat-caption">
              Registered devices
            </p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Online Devices</span>
              <div className="stat-icon green">
                <Wifi size={20} />
              </div>
            </div>

            <h2>{loading ? "—" : onlineDevices}</h2>
            <p className="stat-caption green-text">
              Active connections
            </p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Offline Devices</span>
              <div className="stat-icon red">
                <WifiOff size={20} />
              </div>
            </div>

            <h2>{loading ? "—" : offlineDevices}</h2>
            <p className="stat-caption">
              Disconnected devices
            </p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Data Readings</span>
              <div className="stat-icon blue">
                <Activity size={20} />
              </div>
            </div>

            <h2>{loading ? "—" : telemetry.length}</h2>
            <p className="stat-caption">
              Stored telemetry records
            </p>
          </div>
        </section>

        {/* Sensor Cards */}
        <section className="sensor-grid">
          <div className="sensor-card temperature-card">
            <div className="sensor-heading">
              <div className="stat-icon orange">
                <Thermometer size={20} />
              </div>
              <span>Temperature</span>
            </div>

            <div className="sensor-value">
              {latestTemperature
                ? latestTemperature.value
                : "--"}
              <small>
                {latestTemperature?.unit || "°C"}
              </small>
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
              {latestHumidity
                ? latestHumidity.value
                : "--"}
              <small>
                {latestHumidity?.unit || "%"}
              </small>
            </div>

            <p>Latest recorded reading</p>
          </div>
        </section>

        {/* Smart Sensor Alerts */}
        <section className="panel alerts-panel">
          <div className="panel-header alerts-panel-header">
            <div>
              <div className="alerts-title">
                <span className="alerts-title-icon">
                  <Bell size={17} />
                </span>
                <h3>Smart Sensor Alerts</h3>
              </div>

              <p>
                Automatic warnings when sensor readings cross
                safe limits.
              </p>
            </div>

            <div className="alert-counts">
              <span className="alert-active-count">
                {activeAlertCount} Active
              </span>

              <span className="alert-resolved-count">
                {resolvedAlertCount} Resolved
              </span>
            </div>
          </div>

          <div className="alert-thresholds">
            <span>
              Temperature limit: <strong>30°C</strong>
            </span>

            <span>
              Humidity limit: <strong>70%</strong>
            </span>
          </div>

          <div
            className="alert-filters"
            role="group"
            aria-label="Filter alerts"
          >
            {[
              {
                value: "all",
                label: `All (${alerts.length})`,
              },
              {
                value: "active",
                label: `Active (${activeAlertCount})`,
              },
              {
                value: "resolved",
                label: `Resolved (${resolvedAlertCount})`,
              },
            ].map((filter) => (
              <button
                key={filter.value}
                type="button"
                className={`alert-filter-button ${
                  alertFilter === filter.value
                    ? "selected"
                    : ""
                }`}
                onClick={() =>
                  setAlertFilter(filter.value)
                }
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="alerts-list">
            {visibleAlerts.slice(0, 8).map((alert) => (
              <article
                className={`alert-item ${alert.status}`}
                key={alert.id}
              >
                <div
                  className={`alert-item-icon ${alert.status}`}
                >
                  {alert.status === "active" ? (
                    <AlertTriangle size={17} />
                  ) : (
                    <CheckCircle2 size={17} />
                  )}
                </div>

                <div className="alert-item-content">
                  <strong>
                    {alert.sensorType}{" "}
                    {alert.status === "active"
                      ? "Limit Exceeded"
                      : "Alert Resolved"}
                  </strong>

                  <span>
                    Device {alert.deviceId} · Reading{" "}
                    {alert.value} {alert.unit} · Limit{" "}
                    {alert.threshold}
                    {alert.unit}
                  </span>

                  <small>
                    {alert.status === "active"
                      ? `Detected: ${formatTime(alert.createdAt)}`
                      : `Resolved: ${formatTime(alert.resolvedAt)}`}
                  </small>
                </div>

                <span
                  className={`alert-status ${alert.status}`}
                >
                  {alert.status}
                </span>
              </article>
            ))}

            {visibleAlerts.length === 0 && (
              <div className="empty-alerts">
                <CheckCircle2 size={24} />

                <p>
                  {alertFilter === "active"
                    ? "No active alerts. All monitored readings are within limits."
                    : alertFilter === "resolved"
                    ? "No resolved alerts yet."
                    : "No alerts yet. Sensor readings are being monitored."}
                </p>
              </div>
            )}
          </div>

          {visibleAlerts.length > 8 && (
            <p className="alerts-more-note">
              Showing the latest 8 alerts.
            </p>
          )}
        </section>

        {/* Main Dashboard Charts */}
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
                <Line
                  data={chartData}
                  options={chartOptions}
                />
              ) : (
                <div className="empty-chart">
                  <Activity size={28} />
                  <p>
                    No temperature readings available yet.
                  </p>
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
                <div
                  className="activity-item"
                  key={item._id || index}
                >
                  <div className="activity-icon">
                    {item.sensorType?.toLowerCase() ===
                    "temperature" ? (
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

        {/* Advanced Analytics & Reports */}
        <section
          className="panel"
          style={{ marginBottom: 24, padding: 22 }}
        >
          <div
            className="panel-header"
            style={{
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                }}
              >
                <BarChart3 size={20} />
                <h3>Advanced Analytics &amp; Reports</h3>
              </div>

              <p>
                Historical sensor insights, statistics and CSV reports.
              </p>
            </div>

            <button
              type="button"
              className="refresh-button"
              onClick={exportAnalyticsCSV}
              disabled={
                !analyticsData?.readings?.length ||
                analyticsLoading
              }
            >
              <Download size={16} />
              Export CSV
            </button>
          </div>

          {/* Analytics Filters */}
          <div
            style={{
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
              alignItems: "center",
              margin: "18px 0",
            }}
          >
            <div
              style={{
                display: "flex",
                gap: 6,
                alignItems: "center",
              }}
            >
              <CalendarDays size={17} />
              <strong style={{ fontSize: 13 }}>
                Date Range
              </strong>
            </div>

            {[
              { value: "1", label: "24 Hours" },
              { value: "7", label: "7 Days" },
              { value: "30", label: "30 Days" },
              { value: "all", label: "All Time" },
            ].map((range) => (
              <button
                key={range.value}
                type="button"
                className={
                  "alert-filter-button " +
                  (analyticsRange === range.value
                    ? "selected"
                    : "")
                }
                onClick={() =>
                  setAnalyticsRange(range.value)
                }
              >
                {range.label}
              </button>
            ))}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                flexWrap: "wrap",
              }}
            >
              <Filter size={16} />

              <select
                value={analyticsSensor}
                onChange={(event) =>
                  setAnalyticsSensor(event.target.value)
                }
                aria-label="Filter by sensor"
                style={{
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: "#111827",
                  color: "inherit",
                  border: "1px solid rgba(148,163,184,.25)",
                }}
              >
                <option value="All">All Sensors</option>

                {analyticsSensorOptions.map((sensor) => (
                  <option key={sensor} value={sensor}>
                    {sensor}
                  </option>
                ))}
              </select>

              <select
                value={analyticsDevice}
                onChange={(event) =>
                  setAnalyticsDevice(event.target.value)
                }
                aria-label="Filter by device"
                style={{
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: "#111827",
                  color: "inherit",
                  border: "1px solid rgba(148,163,184,.25)",
                }}
              >
                <option value="All">All Devices</option>

                {devices.map((device) => (
                  <option
                    key={device.deviceId}
                    value={device.deviceId}
                  >
                    {device.deviceId}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {analyticsError && (
            <div className="error-banner">
              <AlertCircle size={17} />
              {analyticsError}
            </div>
          )}

          {/* Analytics Summary Cards */}
          <div
            className="stats-grid"
            style={{ marginBottom: 18 }}
          >
            <div className="stat-card">
              <div className="stat-top">
                <span>Total Readings</span>
                <div className="stat-icon blue">
                  <Activity size={19} />
                </div>
              </div>

              <h2>
                {analyticsLoading
                  ? "—"
                  : (
                      analyticsSummary.totalReadings ?? 0
                    ).toLocaleString()}
              </h2>

              <p className="stat-caption">
                Matching records
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span>Average</span>
                <div className="stat-icon purple">
                  <BarChart3 size={19} />
                </div>
              </div>

              <h2>
                {analyticsLoading
                  ? "—"
                  : Number(
                      analyticsSummary.average || 0
                    ).toFixed(2)}
              </h2>

              <p className="stat-caption">
                Across selected readings
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span>Minimum</span>
                <div className="stat-icon green">
                  <Wifi size={19} />
                </div>
              </div>

              <h2>
                {analyticsLoading
                  ? "—"
                  : analyticsSummary.minimum ?? "—"}
              </h2>

              <p className="stat-caption">
                Lowest recorded value
              </p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span>Maximum</span>
                <div className="stat-icon orange">
                  <Activity size={19} />
                </div>
              </div>

              <h2>
                {analyticsLoading
                  ? "—"
                  : analyticsSummary.maximum ?? "—"}
              </h2>

              <p className="stat-caption">
                Highest recorded value
              </p>
            </div>
          </div>

          {/* Sensor Trend Charts and Device Comparison */}
          <div
            className="content-grid"
            style={{ marginBottom: 18 }}
          >
            <div className="panel chart-panel">
              <div className="panel-header">
                <div>
                  <h3>Sensor Performance Trends</h3>
                  <p>
                    {analyticsRange === "1"
                      ? "Hourly average readings"
                      : "Daily average readings"}
                  </p>
                </div>
              </div>

              {analyticsLoading ? (
                <div className="empty-chart">
                  <LoaderCircle
                    className="spin"
                    size={26}
                  />
                  <p>Loading sensor charts...</p>
                </div>
              ) : analyticsSensorCharts.length > 0 ? (
                <div style={{ display: "grid", gap: 24 }}>
                  {analyticsSensorCharts.map((sensor) => (
                    <div key={sensor.sensorType}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 12,
                          gap: 10,
                        }}
                      >
                        <strong>{sensor.sensorType}</strong>

                        <span className="device-count">
                          {sensor.count.toLocaleString()} readings
                        </span>
                      </div>

                      <div
                        className="chart-container"
                        style={{ height: 230 }}
                      >
                        <Line
                          data={sensor.data}
                          options={analyticsChartOptions}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-chart">
                  <Activity size={26} />
                  <p>No sensor readings available.</p>
                </div>
              )}
            </div>

            <div className="panel activity-panel">
              <div className="panel-header">
                <div>
                  <h3>Sensor-wise Statistics</h3>
                  <p>Average, minimum and maximum</p>
                </div>
              </div>

              <div className="activity-list">
                {analyticsStats.map((stat) => (
                  <div
                    className="activity-item"
                    key={stat.sensorType}
                    style={{ alignItems: "flex-start" }}
                  >
                    <div className="activity-icon">
                      <Activity size={16} />
                    </div>

                    <div className="activity-info">
                      <strong>{stat.sensorType}</strong>
                      <span>
                        {stat.totalReadings.toLocaleString()} readings
                      </span>
                      <span>
                        Avg{" "}
                        {Number(stat.average || 0).toFixed(2)}{" "}
                        {stat.unit || ""}
                      </span>
                    </div>

                    <div
                      className="activity-value"
                      style={{
                        fontSize: 12,
                        textAlign: "right",
                      }}
                    >
                      Min {stat.minimum}
                      <br />
                      Max {stat.maximum}
                    </div>
                  </div>
                ))}

                {!analyticsStats.length &&
                  !analyticsLoading && (
                    <div className="empty-activity">
                      No sensor statistics available.
                    </div>
                  )}
              </div>

              <div style={{ marginTop: 28 }}>
                <div style={{ marginBottom: 14 }}>
                  <h3>Device-wise Comparison</h3>
                  <p>
                    Total readings generated by each device
                  </p>
                </div>

                <div style={{ height: 260 }}>
                  {analyticsLoading ? (
                    <div className="empty-chart">
                      <LoaderCircle
                        className="spin"
                        size={24}
                      />
                      <p>Loading device comparison...</p>
                    </div>
                  ) : analyticsDeviceChartData.labels.length > 0 ? (
                    <Bar
                      data={analyticsDeviceChartData}
                      options={{
                        ...analyticsChartOptions,
                        indexAxis: "y",
                        plugins: {
                          legend: { display: false },
                        },
                        scales: {
                          x: {
                            beginAtZero: true,
                            grid: {
                              color:
                                "rgba(148, 163, 184, 0.1)",
                            },
                            ticks: {
                              color: "#8b91a7",
                            },
                          },
                          y: {
                            grid: { display: false },
                            ticks: {
                              color: "#aab1c5",
                            },
                          },
                        },
                      }}
                    />
                  ) : (
                    <div className="empty-chart">
                      <Activity size={24} />
                      <p>No device statistics available.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Historical Data Table */}
          <div
            className="panel device-history-panel"
            style={{ padding: 16 }}
          >
            <div className="panel-header">
              <div>
                <h3>Historical Data</h3>
                <p>
                  Latest matching telemetry records
                </p>
              </div>

              <span className="device-count">
                {analyticsData?.returnedReadings ?? 0} records
              </span>
            </div>

            <div className="table-wrapper">
              <table className="device-table">
                <thead>
                  <tr>
                    <th>DEVICE</th>
                    <th>SENSOR</th>
                    <th>VALUE</th>
                    <th>UNIT</th>
                    <th>RECORDED AT</th>
                  </tr>
                </thead>

                <tbody>
                  {(analyticsData?.readings || [])
                    .slice(0, 12)
                    .map((reading, index) => (
                      <tr key={reading._id || index}>
                        <td>{reading.deviceId}</td>
                        <td>{reading.sensorType}</td>
                        <td>{reading.value}</td>
                        <td>{reading.unit}</td>
                        <td>
                          {formatTime(reading.recordedAt)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>

              {!analyticsLoading &&
                !analyticsData?.readings?.length && (
                  <div className="empty-table">
                    No historical records available for this selection.
                  </div>
                )}
            </div>
          </div>
        </section>

        {/* Registered Devices */}
        <section className="panel devices-panel">
          <div className="panel-header">
            <div>
              <h3>Registered Devices</h3>
              <p>Device inventory and connection status</p>
            </div>

            <span className="device-count">
              {devices.length} devices
            </span>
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
                  <th>ACTION</th>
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

                    <td>
                      {device.location || "Not specified"}
                    </td>

                    <td>
                      <span
                        className={`status-badge ${
                          device.status === "online"
                            ? "online"
                            : "offline"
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

                    <td>
                      <button
                        type="button"
                        className="view-device-button"
                        onClick={() =>
                          handleViewDevice(device)
                        }
                      >
                        <Eye size={14} />
                        View Details
                      </button>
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

        {/* Individual Device Monitoring */}
        {selectedDevice && (
          <section className="device-details-section">
            <div className="device-details-heading">
              <div>
                <p className="breadcrumb">
                  Device Monitoring / Details
                </p>

                <h2>{currentSelectedDevice.name}</h2>

                <p>
                  {currentSelectedDevice.deviceId} ·{" "}
                  {currentSelectedDevice.location ||
                    "Not specified"}
                </p>
              </div>

              <button
                className="back-button"
                type="button"
                onClick={closeDeviceDetails}
              >
                <ArrowLeft size={16} />
                Back to Dashboard
              </button>
            </div>

            <div className="device-summary-grid">
              <div className="device-summary-card">
                <span>Device Status</span>

                <strong
                  className={
                    currentSelectedDevice.status === "online"
                      ? "summary-online"
                      : "summary-offline"
                  }
                >
                  {currentSelectedDevice.status}
                </strong>
              </div>

              <div className="device-summary-card">
                <span>Device Type</span>
                <strong>{currentSelectedDevice.type}</strong>
              </div>

              <div className="device-summary-card">
                <span>Total Readings Loaded</span>
                <strong>{deviceTelemetry.length}</strong>
              </div>

              <div className="device-summary-card">
                <span>Last Seen</span>

                <strong className="summary-time">
                  {formatTime(currentSelectedDevice.lastSeen)}
                </strong>
              </div>
            </div>

            {detailError && (
              <div className="error-banner">
                <AlertCircle size={18} />
                {detailError}
              </div>
            )}

            {detailLoading ? (
              <div className="panel detail-loading">
                <LoaderCircle
                  size={25}
                  className="spin"
                />
                <p>Loading device telemetry...</p>
              </div>
            ) : (
              <>
                <div className="device-reading-grid">
                  {latestDeviceReadings.map((reading) => (
                    <div
                      className="device-reading-card"
                      key={reading.sensorType}
                    >
                      <div className="sensor-heading">
                        <div className="stat-icon purple">
                          <Activity size={19} />
                        </div>

                        <span>{reading.sensorType}</span>
                      </div>

                      <div className="sensor-value">
                        {reading.value}
                        <small>{reading.unit}</small>
                      </div>

                      <p>Latest device reading</p>
                    </div>
                  ))}

                  {deviceTelemetry.length === 0 &&
                    !detailError && (
                      <div className="panel no-device-data">
                        <Activity size={25} />
                        <p>
                          No readings found for this device yet.
                        </p>
                      </div>
                    )}
                </div>

                <div className="panel individual-chart-panel">
                  <div className="panel-header">
                    <div>
                      <h3>Device Sensor Analytics</h3>
                      <p>
                        Live telemetry history for{" "}
                        {currentSelectedDevice.deviceId}
                      </p>
                    </div>

                    <span className="live-tag">
                      <span className="pulse-dot" />
                      LIVE DATA
                    </span>
                  </div>

                  <div className="chart-container individual-chart">
                    {sortedDeviceReadings.length > 0 ? (
                      <Line
                        data={deviceChartData}
                        options={deviceChartOptions}
                      />
                    ) : (
                      <div className="empty-chart">
                        <Activity size={28} />
                        <p>
                          No sensor readings available for this device.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="panel device-history-panel">
                  <div className="panel-header">
                    <div>
                      <h3>Device Telemetry History</h3>
                      <p>
                        Latest 10 readings for this device
                      </p>
                    </div>

                    <span className="device-count">
                      {deviceTelemetry.length} records
                    </span>
                  </div>

                  <div className="table-wrapper">
                    <table className="device-table">
                      <thead>
                        <tr>
                          <th>SENSOR</th>
                          <th>VALUE</th>
                          <th>UNIT</th>
                          <th>RECORDED AT</th>
                        </tr>
                      </thead>

                      <tbody>
                        {[...deviceTelemetry]
                          .sort(
                            (a, b) =>
                              new Date(
                                b.recordedAt
                              ).getTime() -
                              new Date(
                                a.recordedAt
                              ).getTime()
                          )
                          .slice(0, 10)
                          .map((reading, index) => (
                            <tr
                              key={reading._id || index}
                            >
                              <td>{reading.sensorType}</td>
                              <td>{reading.value}</td>
                              <td>{reading.unit}</td>
                              <td>
                                {formatTime(
                                  reading.recordedAt
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        <footer className="dashboard-footer">
          NexusFlow IoT Monitoring Platform
          <span>Powered by MongoDB &amp; Node.js</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
