
const express = require("express");
const Telemetry = require("../models/Telemetry");
const Device = require("../models/Device");

const createTelemetryRoutes = (io) => {
  const router = express.Router();

  // ==========================================
  // 1. ADD NEW TELEMETRY READING
  // ==========================================
  router.post("/", async (req, res) => {
    try {
      const { deviceId, sensorType, value, unit } = req.body;

      if (
        !deviceId ||
        !sensorType ||
        value === undefined ||
        value === null ||
        !unit
      ) {
        return res.status(400).json({
          success: false,
          message:
            "deviceId, sensorType, value and unit are required",
        });
      }

      if (
        typeof value !== "number" ||
        !Number.isFinite(value)
      ) {
        return res.status(400).json({
          success: false,
          message: "Telemetry value must be a valid number",
        });
      }

      const device = await Device.findOne({ deviceId });

      if (!device) {
        return res.status(404).json({
          success: false,
          message: "Device not found",
        });
      }

      const telemetry = await Telemetry.create({
        deviceId,
        sensorType,
        value,
        unit,
      });

      // Preserve existing real-time functionality
      io.emit("new-telemetry", telemetry);

      return res.status(201).json({
        success: true,
        message: "Telemetry saved successfully",
        telemetry,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  });

  // ==========================================
  // 2. ADVANCED ANALYTICS API
  // GET /api/telemetry/analytics
  // ==========================================
  router.get("/analytics", async (req, res) => {
    try {
      const {
        from,
        to,
        sensorType,
        deviceId,
        limit = "5000",
      } = req.query;

      const filter = {};

      // Date range filtering
      if (from || to) {
        filter.recordedAt = {};

        if (from) {
          const startDate = new Date(from);

          if (Number.isNaN(startDate.getTime())) {
            return res.status(400).json({
              success: false,
              message: "Invalid 'from' date",
            });
          }

          filter.recordedAt.$gte = startDate;
        }

        if (to) {
          const endDate = new Date(to);

          if (Number.isNaN(endDate.getTime())) {
            return res.status(400).json({
              success: false,
              message: "Invalid 'to' date",
            });
          }

          // Include the complete day for YYYY-MM-DD input
          if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
            endDate.setUTCDate(endDate.getUTCDate() + 1);
            filter.recordedAt.$lt = endDate;
          } else {
            filter.recordedAt.$lte = endDate;
          }
        }

        if (
          filter.recordedAt.$gte &&
          filter.recordedAt.$lt &&
          filter.recordedAt.$gte >= filter.recordedAt.$lt
        ) {
          return res.status(400).json({
            success: false,
            message: "'from' date must be earlier than 'to' date",
          });
        }
      }

      // Sensor type filtering
      if (sensorType) {
        filter.sensorType = {
          $regex: `^${sensorType.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
          )}$`,
          $options: "i",
        };
      }

      // Device filtering
      if (deviceId) {
        filter.deviceId = deviceId;
      }

      // Limit validation
      const parsedLimit = Number.parseInt(limit, 10);

      if (
        !Number.isInteger(parsedLimit) ||
        parsedLimit < 1 ||
        parsedLimit > 10000
      ) {
        return res.status(400).json({
          success: false,
          message: "Limit must be between 1 and 10000",
        });
      }

      // Fetch matching readings
      const readings = await Telemetry.find(filter)
        .sort({ recordedAt: -1 })
        .limit(parsedLimit)
        .lean();

      // Calculate statistics for each sensor
      const sensorStatistics = await Telemetry.aggregate([
        { $match: filter },
        {
          $group: {
            _id: {
              $toLower: "$sensorType",
            },
            sensorType: { $first: "$sensorType" },
            unit: { $first: "$unit" },
            totalReadings: { $sum: 1 },
            average: { $avg: "$value" },
            minimum: { $min: "$value" },
            maximum: { $max: "$value" },
          },
        },
        { $sort: { sensorType: 1 } },
        {
          $project: {
            _id: 0,
            sensorType: 1,
            unit: 1,
            totalReadings: 1,
            average: { $round: ["$average", 2] },
            minimum: 1,
            maximum: 1,
          },
        },
      ]);

      // Calculate device-wise statistics
      const deviceStatistics = await Telemetry.aggregate([
        { $match: filter },
        {
          $group: {
            _id: "$deviceId",
            totalReadings: { $sum: 1 },
            average: { $avg: "$value" },
            minimum: { $min: "$value" },
            maximum: { $max: "$value" },
          },
        },
        { $sort: { totalReadings: -1 } },
        {
          $project: {
            _id: 0,
            deviceId: "$_id",
            totalReadings: 1,
            average: { $round: ["$average", 2] },
            minimum: 1,
            maximum: 1,
          },
        },
      ]);

      // Overall statistics
      const overallStatistics = await Telemetry.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalReadings: { $sum: 1 },
            average: { $avg: "$value" },
            minimum: { $min: "$value" },
            maximum: { $max: "$value" },
          },
        },
        {
          $project: {
            _id: 0,
            totalReadings: 1,
            average: { $round: ["$average", 2] },
            minimum: 1,
            maximum: 1,
          },
        },
      ]);

      return res.json({
        success: true,
        filters: {
          from: from || null,
          to: to || null,
          sensorType: sensorType || "All",
          deviceId: deviceId || "All",
        },
        summary: overallStatistics[0] || {
          totalReadings: 0,
          average: 0,
          minimum: null,
          maximum: null,
        },
        sensorStatistics,
        deviceStatistics,
        readings,
        returnedReadings: readings.length,
        limit: parsedLimit,
      });
    } catch (error) {
      console.error("Analytics API error:", error);

      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  });

  // ==========================================
  // 3. GET ALL TELEMETRY READINGS
  // ==========================================
  router.get("/", async (req, res) => {
    try {
      const telemetry = await Telemetry.find()
        .sort({ recordedAt: -1 })
        .limit(100);

      return res.json({
        success: true,
        count: telemetry.length,
        telemetry,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  });

  // ==========================================
  // 4. GET TELEMETRY FOR A SPECIFIC DEVICE
  // ==========================================
  router.get("/:deviceId", async (req, res) => {
    try {
      const telemetry = await Telemetry.find({
        deviceId: req.params.deviceId,
      })
        .sort({ recordedAt: -1 })
        .limit(100);

      return res.json({
        success: true,
        deviceId: req.params.deviceId,
        count: telemetry.length,
        telemetry,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  });

  return router;
};

module.exports = createTelemetryRoutes;
