/**
 * initial-data.js - Master Geodatabase & System Settings Seed for Command Center Berem
 * Production Clean Dataset: Zero dummy data.
 * Contains system settings and official administrative accounts.
 */

export const DEFAULT_INITIAL_DATA = {
  "settings": {
    "id": "system_settings",
    "degradationCycles": {
      "freshDays": 15,
      "growthDays": 20,
      "warningDays": 25,
      "cycleDays": 30
    },
    "colors": {
      "fresh": "#10b981",
      "growth": "#eab308",
      "warning": "#f97316",
      "overdue": "#ef4444",
      "hotspot": "#ec4899"
    },
    "gis": {
      "lineWeight": 6,
      "hotspotWeight": 6,
      "defaultZoom": 12,
      "defaultLat": -3.65739,
      "defaultLng": 128.19191,
      "defaultBasemap": "satellite"
    },
    "operational": {
      "geofenceRadiusMeter": 200,
      "dailyProductivityMeter": 100,
      "shiftHours": "08:00 - 16:00",
      "approvalMode": "qa_qc"
    },
    "sync": {
      "pollingIntervalSec": 15
    }
  },
  "segments": [],
  "waypoints": [],
  "teams": [],
  "tasks": [],
  "workLogs": [],
  "auditLogs": [],
  "users": []
};
