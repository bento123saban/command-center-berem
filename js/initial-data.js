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
  "users": [
    {
      "id": "USR-001",
      "username": "superadmin",
      "name": "Super Administrator (Pusat Kendali)",
      "role": "super_admin",
      "roleLabel": "Super Admin",
      "tier": "ROOT",
      "avatar": "👑",
      "department": "Bidang Tata Lingkungan DLHP Kota Ambon",
      "scope": "all",
      "portalAccess": "admin",
      "portalUrl": "/admin",
      "permissions": {
        "canManageUsers": true,
        "canManageSettings": true,
        "canViewAuditTrail": true,
        "canManageGeodatabase": true,
        "canDeletePermanently": true,
        "canVerifyQAQC": true,
        "canDispatchTasks": true,
        "canInputFieldLogs": true,
        "canAccessExecutiveBI": true,
        "canAccessPortalPengawas": false
      },
      "roleMetadata": {
        "securityTier": 1,
        "isRoot": true,
        "immutable": true,
        "auditLoggingLevel": "DETAILED"
      },
      "email": "superadmin@berem.ambon.go.id",
      "phone": "0811-4400-0001",
      "status": "active",
      "createdAt": "2026-08-01 08:00:00",
      "lastLogin": "2026-09-02 15:45:00",
      "passwordHash": "c005b6b19a1656eb3a778007a4a8dbdb01b1bbf86eefbd7ba36e1c4558e80718"
    },
    {
      "id": "USR-002",
      "username": "benhard",
      "name": "Benhard (Super Admin)",
      "role": "super_admin",
      "roleLabel": "Super Admin",
      "tier": "ROOT",
      "avatar": "👑",
      "department": "Bidang Tata Lingkungan DLHP Kota Ambon",
      "scope": "all",
      "portalAccess": "admin",
      "portalUrl": "/admin",
      "permissions": {
        "canManageUsers": true,
        "canManageSettings": true,
        "canViewAuditTrail": true,
        "canManageGeodatabase": true,
        "canDeletePermanently": true,
        "canVerifyQAQC": true,
        "canDispatchTasks": true,
        "canInputFieldLogs": true,
        "canAccessExecutiveBI": true,
        "canAccessPortalPengawas": false
      },
      "roleMetadata": {
        "securityTier": 1,
        "isRoot": true,
        "immutable": true,
        "auditLoggingLevel": "DETAILED"
      },
      "email": "bendhard16@gmail.com",
      "phone": "-",
      "status": "active",
      "createdAt": "2026-09-04 13:00:00",
      "lastLogin": "",
      "passwordHash": "c73bcc686d18999c8ab403081b93f02dd63d0a55b78b754e3f3227d50d687785"
    },
    {
      "id": "USR-003",
      "username": "winchez",
      "name": "winchez",
      "role": "pengawas",
      "roleLabel": "Pengawas Lapangan",
      "tier": "FIELD",
      "avatar": "👷",
      "department": "Seksi Pengawasan Preservasi Jalan DLHP",
      "scope": "field",
      "portalAccess": "pengawas",
      "portalUrl": "/pengawas",
      "permissions": {
        "canManageUsers": false,
        "canManageSettings": false,
        "canViewAuditTrail": false,
        "canManageGeodatabase": false,
        "canDeletePermanently": false,
        "canVerifyQAQC": false,
        "canDispatchTasks": false,
        "canInputFieldLogs": true,
        "canAccessExecutiveBI": false,
        "canAccessPortalPengawas": true
      },
      "roleMetadata": {
        "securityTier": 4,
        "assignedTeams": [],
        "fieldUnit": "Wilayah Kerja Kota Ambon",
        "mobileOptimized": true,
        "auditLoggingLevel": "ACTIVITY"
      },
      "email": "wiwinailiaparwak@gmail.com",
      "phone": "0812-4411-0003",
      "status": "active",
      "createdAt": "2026-08-10 08:00:00",
      "lastLogin": "2026-09-08 08:00:00",
      "passwordHash": "c73bcc686d18999c8ab403081b93f02dd63d0a55b78b754e3f3227d50d687785"
    },
    {
      "id": "USR-004",
      "username": "pimpinan",
      "name": "Kepala Dinas DLHP",
      "role": "pimpinan",
      "roleLabel": "Kepala Dinas (Pimpinan)",
      "tier": "EXEC",
      "avatar": "🏛️",
      "department": "Dinas Lingkungan Hidup dan Persampahan (DLHP)",
      "scope": "executive_read_only",
      "portalAccess": "executive",
      "portalUrl": "/admin",
      "permissions": {
        "canManageUsers": false,
        "canManageSettings": false,
        "canViewAuditTrail": false,
        "canManageGeodatabase": false,
        "canDeletePermanently": false,
        "canVerifyQAQC": false,
        "canDispatchTasks": false,
        "canInputFieldLogs": false,
        "canAccessExecutiveBI": true,
        "canAccessPortalPengawas": false
      },
      "roleMetadata": {
        "securityTier": 3,
        "readOnlyMode": true,
        "executiveDashboardAccess": true,
        "auditLoggingLevel": "STANDARD"
      },
      "email": "pimpinan@berem.ambon.go.id",
      "phone": "0811-4400-0004",
      "status": "active",
      "createdAt": "2026-08-01 08:00:00",
      "lastLogin": "",
      "passwordHash": "c73bcc686d18999c8ab403081b93f02dd63d0a55b78b754e3f3227d50d687785"
    }
  ]
};
