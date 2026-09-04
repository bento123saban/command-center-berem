/**
 * api.js - Enterprise IndexedDB Data Layer & State Store for Command Center Berem
 * Handles Ruas Jalan (segments), Tim Lapangan (teams), Penugasan (tasks),
 * Riwayat Log Pengerjaan (workLogs), Audit Ledger, Users & RBAC, and Map Tiles (with 300MB LRU limit)
 * all backed by native browser IndexedDB.
 */

const DB_NAME = 'BEREM_ENTERPRISE_GIS_DB';
const DB_VERSION = 5;
const MAX_TILE_CACHE_BYTES = 300 * 1024 * 1024; // 300 MB

const DEFAULT_INITIAL_DATA = {
  "settings": {
    "id": "system_settings",
    "degradationCycles": {
      "freshDays": 5,
      "growthDays": 9,
      "warningDays": 14,
      "cycleDays": 15
    },
    "colors": {
      "fresh": "#10b981",
      "growth": "#eab308",
      "warning": "#f97316",
      "overdue": "#ef4444",
      "hotspot": "#ec4899",
      "customSpatial": "#a855f7"
    },
    "gis": {
      "lineWeight": 6,
      "hotspotWeight": 6,
      "defaultZoom": 13,
      "defaultBasemap": "dark"
    },
    "operational": {
      "geofenceRadiusMeter": 200,
      "dailyProductivityMeter": 100,
      "shiftHours": "08:00 - 16:00",
      "approvalMode": "manual"
    },
    "sync": {
      "pollingIntervalSec": 15
    }
  },
  "segments": [
    {
      "id": "SEG-001",
      "name": "Ruas Jembatan Merah Putih (Koridor Bahu Jalan)",
      "roadName": "Koridor Utama Jembatan Merah Putih",
      "staStart": "STA 00+000",
      "staEnd": "STA 00+097",
      "lengthMeter": 97,
      "lengthKm": 0.097,
      "status": "approved",
      "category": "Potong Rumput",
      "roadType": "routine",
      "teamId": "TEAM-001",
      "assignedTo": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "lastUpdate": "2026-08-25 11:00:00",
      "cycleConfig": {
        "isCustom": true,
        "freshDays": 3,
        "growthDays": 6,
        "warningDays": 8,
        "cycleDays": 10
      },
      "coordinates": [
        [
          -3.659896,
          128.189226
        ],
        [
          -3.659718,
          128.188805
        ],
        [
          -3.659715,
          128.188799
        ],
        [
          -3.659592,
          128.188843
        ],
        [
          -3.659497,
          128.188896
        ],
        [
          -3.659371,
          128.188987
        ],
        [
          -3.659359,
          128.188999
        ]
      ],
      "waypoints": [
        [
          -3.659896,
          128.189226
        ],
        [
          -3.659592,
          128.188843
        ],
        [
          -3.659359,
          128.188999
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.659896,
          "lng": 128.189226,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.659592,
          "lng": 128.188843,
          "label": "Titik Penanda 2"
        },
        {
          "no": 3,
          "lat": -3.659359,
          "lng": 128.188999,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Liar 40cm</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Bersih Tuntas</text></svg>"
    },
    {
      "id": "SEG-002",
      "name": "Ruas Jalan Protokol 2 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 2",
      "staStart": "STA 02+000",
      "staEnd": "STA 02+199",
      "lengthMeter": 199,
      "lengthKm": 0.199,
      "status": "pending",
      "category": "Bersihkan Lumut",
      "roadType": "routine",
      "teamId": "TEAM-003",
      "assignedTo": "Regu TEAM-003",
      "supervisor": "Ahmad Hehanussa",
      "lastUpdate": "2026-08-22 10:00:00",
      "coordinates": [
        [
          -3.658862987285287,
          128.1891339342557
        ],
        [
          -3.658662987285287,
          128.1893339342557
        ],
        [
          -3.658462987285287,
          128.1895339342557
        ],
        [
          -3.658262987285287,
          128.18973393425568
        ],
        [
          -3.658062987285287,
          128.1899339342557
        ]
      ],
      "waypoints": [
        [
          -3.658862987285287,
          128.1891339342557
        ],
        [
          -3.658462987285287,
          128.1895339342557
        ],
        [
          -3.658062987285287,
          128.1899339342557
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.658862987285287,
          "lng": 128.1891339342557,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.658462987285287,
          "lng": 128.1895339342557,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.658062987285287,
          "lng": 128.1899339342557,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-002</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-002</text></svg>"
    },
    {
      "id": "SEG-003",
      "name": "Ruas Jalan Protokol 3 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 3",
      "staStart": "STA 03+000",
      "staEnd": "STA 03+625",
      "lengthMeter": 625,
      "lengthKm": 0.625,
      "status": "approved",
      "category": "Cabut Rumput",
      "roadType": "routine",
      "teamId": "TEAM-004",
      "assignedTo": "Regu TEAM-004",
      "supervisor": "Willem Titaley",
      "lastUpdate": "2026-08-23 10:00:00",
      "coordinates": [
        [
          -3.6531153795147278,
          128.18430386324047
        ],
        [
          -3.652915379514728,
          128.18450386324048
        ],
        [
          -3.652715379514728,
          128.1847038632405
        ],
        [
          -3.652515379514728,
          128.18490386324046
        ],
        [
          -3.652315379514728,
          128.18510386324047
        ]
      ],
      "waypoints": [
        [
          -3.6531153795147278,
          128.18430386324047
        ],
        [
          -3.652715379514728,
          128.1847038632405
        ],
        [
          -3.652315379514728,
          128.18510386324047
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.6531153795147278,
          "lng": 128.18430386324047,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.652715379514728,
          "lng": 128.1847038632405,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.652315379514728,
          "lng": 128.18510386324047,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-003</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-003</text></svg>"
    },
    {
      "id": "SEG-004",
      "name": "Ruas Jalan Protokol 4 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 4",
      "staStart": "STA 04+000",
      "staEnd": "STA 04+156",
      "lengthMeter": 156,
      "lengthKm": 0.156,
      "status": "in_progress",
      "category": "Cabut Rumput",
      "roadType": "non_routine",
      "teamId": "TEAM-001",
      "assignedTo": "Regu TEAM-001",
      "supervisor": "Ir. Hendra",
      "lastUpdate": "2026-08-24 10:00:00",
      "coordinates": [
        [
          -3.6599482212075474,
          128.1922334228754
        ],
        [
          -3.6597482212075474,
          128.1924334228754
        ],
        [
          -3.6595482212075474,
          128.19263342287542
        ],
        [
          -3.6593482212075474,
          128.1928334228754
        ],
        [
          -3.6591482212075475,
          128.1930334228754
        ]
      ],
      "waypoints": [
        [
          -3.6599482212075474,
          128.1922334228754
        ],
        [
          -3.6595482212075474,
          128.19263342287542
        ],
        [
          -3.6591482212075475,
          128.1930334228754
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.6599482212075474,
          "lng": 128.1922334228754,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.6595482212075474,
          "lng": 128.19263342287542,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.6591482212075475,
          "lng": 128.1930334228754,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-004</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-004</text></svg>"
    },
    {
      "id": "SEG-005",
      "name": "Ruas Jalan Protokol 5 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 5",
      "staStart": "STA 05+000",
      "staEnd": "STA 05+288",
      "lengthMeter": 288,
      "lengthKm": 0.288,
      "status": "pending",
      "category": "Bersihkan Lumut",
      "roadType": "routine",
      "teamId": "TEAM-002",
      "assignedTo": "Regu TEAM-002",
      "supervisor": "Jacob Latuconsina",
      "lastUpdate": "2026-08-25 10:00:00",
      "coordinates": [
        [
          -3.649592942015277,
          128.18448506968363
        ],
        [
          -3.649392942015277,
          128.18468506968364
        ],
        [
          -3.649192942015277,
          128.18488506968365
        ],
        [
          -3.648992942015277,
          128.18508506968362
        ],
        [
          -3.648792942015277,
          128.18528506968363
        ]
      ],
      "waypoints": [
        [
          -3.649592942015277,
          128.18448506968363
        ],
        [
          -3.649192942015277,
          128.18488506968365
        ],
        [
          -3.648792942015277,
          128.18528506968363
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.649592942015277,
          "lng": 128.18448506968363,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.649192942015277,
          "lng": 128.18488506968365,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.648792942015277,
          "lng": 128.18528506968363,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-005</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-005</text></svg>"
    },
    {
      "id": "SEG-006",
      "name": "Ruas Jalan Protokol 6 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 6",
      "staStart": "STA 06+000",
      "staEnd": "STA 06+156",
      "lengthMeter": 156,
      "lengthKm": 0.156,
      "status": "approved",
      "category": "Bersihkan Lumut",
      "roadType": "non_routine",
      "teamId": "TEAM-003",
      "assignedTo": "Regu TEAM-003",
      "supervisor": "Ahmad Hehanussa",
      "lastUpdate": "2026-08-26 10:00:00",
      "coordinates": [
        [
          -3.6502897427894236,
          128.1893683767558
        ],
        [
          -3.6500897427894237,
          128.1895683767558
        ],
        [
          -3.6498897427894237,
          128.1897683767558
        ],
        [
          -3.6496897427894237,
          128.1899683767558
        ],
        [
          -3.6494897427894237,
          128.1901683767558
        ]
      ],
      "waypoints": [
        [
          -3.6502897427894236,
          128.1893683767558
        ],
        [
          -3.6498897427894237,
          128.1897683767558
        ],
        [
          -3.6494897427894237,
          128.1901683767558
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.6502897427894236,
          "lng": 128.1893683767558,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.6498897427894237,
          "lng": 128.1897683767558,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.6494897427894237,
          "lng": 128.1901683767558,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-006</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-006</text></svg>"
    },
    {
      "id": "SEG-007",
      "name": "Ruas Jalan Protokol 7 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 7",
      "staStart": "STA 07+000",
      "staEnd": "STA 07+248",
      "lengthMeter": 248,
      "lengthKm": 0.248,
      "status": "in_progress",
      "category": "Cabut Rumput",
      "roadType": "routine",
      "teamId": "TEAM-004",
      "assignedTo": "Regu TEAM-004",
      "supervisor": "Willem Titaley",
      "lastUpdate": "2026-08-27 10:00:00",
      "coordinates": [
        [
          -3.6595971174047612,
          128.1804333470929
        ],
        [
          -3.6593971174047613,
          128.1806333470929
        ],
        [
          -3.6591971174047613,
          128.1808333470929
        ],
        [
          -3.6589971174047613,
          128.1810333470929
        ],
        [
          -3.6587971174047613,
          128.1812333470929
        ]
      ],
      "waypoints": [
        [
          -3.6595971174047612,
          128.1804333470929
        ],
        [
          -3.6591971174047613,
          128.1808333470929
        ],
        [
          -3.6587971174047613,
          128.1812333470929
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.6595971174047612,
          "lng": 128.1804333470929,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.6591971174047613,
          "lng": 128.1808333470929,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.6587971174047613,
          "lng": 128.1812333470929,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-007</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-007</text></svg>"
    },
    {
      "id": "SEG-008",
      "name": "Ruas Jalan Protokol 8 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 8",
      "staStart": "STA 08+000",
      "staEnd": "STA 08+534",
      "lengthMeter": 534,
      "lengthKm": 0.534,
      "status": "pending",
      "category": "Bersihkan Lumut",
      "roadType": "routine",
      "teamId": "TEAM-001",
      "assignedTo": "Regu TEAM-001",
      "supervisor": "Ir. Hendra",
      "lastUpdate": "2026-08-28 10:00:00",
      "coordinates": [
        [
          -3.6628306222075997,
          128.18033307601473
        ],
        [
          -3.6626306222075997,
          128.18053307601474
        ],
        [
          -3.6624306222075997,
          128.18073307601475
        ],
        [
          -3.6622306222075998,
          128.18093307601472
        ],
        [
          -3.6620306222076,
          128.18113307601473
        ]
      ],
      "waypoints": [
        [
          -3.6628306222075997,
          128.18033307601473
        ],
        [
          -3.6624306222075997,
          128.18073307601475
        ],
        [
          -3.6620306222076,
          128.18113307601473
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.6628306222075997,
          "lng": 128.18033307601473,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.6624306222075997,
          "lng": 128.18073307601475,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.6620306222076,
          "lng": 128.18113307601473,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-008</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-008</text></svg>"
    },
    {
      "id": "SEG-009",
      "name": "Ruas Jalan Protokol 9 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 9",
      "staStart": "STA 09+000",
      "staEnd": "STA 09+609",
      "lengthMeter": 609,
      "lengthKm": 0.609,
      "status": "approved",
      "category": "Bersihkan Lumut",
      "roadType": "non_routine",
      "teamId": "TEAM-002",
      "assignedTo": "Regu TEAM-002",
      "supervisor": "Jacob Latuconsina",
      "lastUpdate": "2026-08-29 10:00:00",
      "coordinates": [
        [
          -3.656814191862323,
          128.18755381039696
        ],
        [
          -3.656614191862323,
          128.18775381039697
        ],
        [
          -3.656414191862323,
          128.18795381039698
        ],
        [
          -3.656214191862323,
          128.18815381039695
        ],
        [
          -3.6560141918623232,
          128.18835381039696
        ]
      ],
      "waypoints": [
        [
          -3.656814191862323,
          128.18755381039696
        ],
        [
          -3.656414191862323,
          128.18795381039698
        ],
        [
          -3.6560141918623232,
          128.18835381039696
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.656814191862323,
          "lng": 128.18755381039696,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.656414191862323,
          "lng": 128.18795381039698,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.6560141918623232,
          "lng": 128.18835381039696,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-009</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-009</text></svg>"
    },
    {
      "id": "SEG-010",
      "name": "Ruas Jalan Protokol 10 (Ambon Kota)",
      "roadName": "Jl. Y. Syaranamual Poka 10",
      "staStart": "STA 010+000",
      "staEnd": "STA 010+191",
      "lengthMeter": 191,
      "lengthKm": 0.191,
      "status": "in_progress",
      "category": "Cabut Rumput",
      "roadType": "routine",
      "teamId": "TEAM-003",
      "assignedTo": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa",
      "lastUpdate": "2026-08-30 10:00:00",
      "coordinates": [
        [
          -3.6537351533631997,
          128.18896626058572
        ],
        [
          -3.6535351533631997,
          128.18916626058572
        ],
        [
          -3.6533351533631997,
          128.18936626058573
        ],
        [
          -3.6531351533631997,
          128.1895662605857
        ],
        [
          -3.6529351533631997,
          128.1897662605857
        ]
      ],
      "waypoints": [
        [
          -3.6537351533631997,
          128.18896626058572
        ],
        [
          -3.6533351533631997,
          128.18936626058573
        ],
        [
          -3.6529351533631997,
          128.1897662605857
        ]
      ],
      "waypointNodes": [
        {
          "no": 1,
          "lat": -3.6537351533631997,
          "lng": 128.18896626058572,
          "label": "Titik Awal",
          "isStart": true
        },
        {
          "no": 2,
          "lat": -3.6533351533631997,
          "lng": 128.18936626058573,
          "label": "Titik Tengah"
        },
        {
          "no": 3,
          "lat": -3.6529351533631997,
          "lng": 128.1897662605857,
          "label": "Titik Akhir",
          "isEnd": true
        }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal SEG-010</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai SEG-010</text></svg>"
    }
  ],
  "waypoints": [],
  "teams": [
    {
      "id": "TEAM-001",
      "name": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "contact": "0812-4411-0001",
      "membersCount": 8,
      "equipment": "3x Mesin Rumput, 1x Water Jet Lumut, Rambu K3",
      "specialization": "Potong Rumput",
      "status": "active",
      "assignedSegment": "SEG-001",
      "completedKm": 0.097
    },
    {
      "id": "TEAM-002",
      "name": "Regu Pattimura",
      "supervisor": "Jacob Latuconsina, MT",
      "contact": "0812-4411-0002",
      "membersCount": 7,
      "equipment": "2x Mesin Water Jet, 4x Sikat Baja Kerb, Rambu K3",
      "specialization": "Bersihkan Lumut",
      "status": "active",
      "assignedSegment": "SEG-002",
      "completedKm": 0.5
    },
    {
      "id": "TEAM-003",
      "name": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "contact": "0812-4411-0003",
      "membersCount": 6,
      "equipment": "2x Mesin Pemotong, 1x Chain Saw Mini, APD",
      "specialization": "Cabut Rumput",
      "status": "active",
      "assignedSegment": "SEG-005",
      "completedKm": 1.2
    },
    {
      "id": "TEAM-004",
      "name": "Regu Martha Christina",
      "supervisor": "Willem Titaley, S.Tr",
      "contact": "0812-4411-0004",
      "membersCount": 8,
      "equipment": "2x Mesin Rumput, 1x Water Jet, Rambu K3",
      "specialization": "Potong & Cabut Rumput",
      "status": "active",
      "assignedSegment": "SEG-007",
      "completedKm": 0.8
    }
  ],
  "tasks": [
    {
      "id": "TSK-101",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-001",
      "segmentName": "Ruas Jembatan Merah Putih (Segmen 1)",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "staRange": "STA 00+000 - STA 00+097",
      "targetLengthMeter": 97,
      "progressLengthMeter": 97,
      "category": "Potong Rumput",
      "status": "completed",
      "priority": "Normal",
      "assignedDate": "2026-08-25",
      "dueDate": "2026-08-26",
      "completedDate": "2026-08-25",
      "duration": "1 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-25 10:30:00",
          "startMeter": 0,
          "endMeter": 97,
          "distanceMeters": 97,
          "staClaim": "STA 00+000 - STA 00+097",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6596,
          "gpsLng": 128.1888,
          "startTime": "2026-08-25 08:00:00",
          "endTime": "2026-08-25 10:30:00",
          "remarks": "Tuntas bersih, rumput dipotong rata.",
          "status": "approved",
          "verifiedBy": "Ir. Hendra",
          "verifiedAt": "2026-08-25 11:00:00",
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Liar Tebal STA 00+000</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Pemotongan Rata Selesai</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-102",
      "taskType": "LEADERSHIP_URGENT",
      "segmentId": "SEG-002",
      "segmentName": "Ruas Jl. Pattimura (Segmen 2)",
      "teamId": "TEAM-003",
      "teamName": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "staRange": "STA 02+000 - STA 02+199",
      "targetLengthMeter": 199,
      "progressLengthMeter": 120,
      "category": "Potong Rumput",
      "status": "in_progress",
      "priority": "Tinggi",
      "assignedDate": "2026-08-28",
      "dueDate": "2026-08-30",
      "completedDate": null,
      "duration": "Est. 2 Hari",
      "executiveDirectives": {
        "hasDirective": true,
        "issuedBy": "Kadis PUPR",
        "instructionNote": "Prioritaskan pembersihan semak rambu tikungan pada STA 02+060 - 02+180.",
        "hotspotSTARange": "STA 02+060 - STA 02+180",
        "targetDate": "2026-08-29"
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-28 07:30:00",
          "startMeter": 0,
          "endMeter": 120,
          "distanceMeters": 120,
          "staClaim": "STA 02+000 - STA 02+120",
          "logType": "DIRECTIVE_FULFILLMENT",
          "gpsLat": -3.6580,
          "gpsLng": 128.1892,
          "startTime": "2026-08-28 07:30:00",
          "endTime": null,
          "remarks": "Fokus pada hotspot arahan pimpinan di area rambu.",
          "status": "in_progress",
          "verifiedBy": null,
          "verifiedAt": null,
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Rumput Awal SEG-002</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[PROGRESS] Pengerjaan 120 Meter</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-103",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-003",
      "segmentName": "Ruas Jl. Slamet Riyadi (Segmen 3)",
      "teamId": "TEAM-004",
      "teamName": "Regu Martha Christina",
      "supervisor": "Willem Titaley, S.Tr",
      "staRange": "STA 03+000 - STA 03+625",
      "targetLengthMeter": 625,
      "progressLengthMeter": 625,
      "category": "Cabut Rumput",
      "status": "completed",
      "priority": "Tinggi",
      "assignedDate": "2026-08-23",
      "dueDate": "2026-08-24",
      "completedDate": "2026-08-23",
      "duration": "1 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-23 16:00:00",
          "startMeter": 0,
          "endMeter": 625,
          "distanceMeters": 625,
          "staClaim": "STA 03+000 - STA 03+625",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6575,
          "gpsLng": 128.1900,
          "startTime": "2026-08-23 08:00:00",
          "endTime": "2026-08-23 16:00:00",
          "remarks": "Bahu jalan tuntas dibersihkan dari sedimen dan sampah.",
          "status": "approved",
          "verifiedBy": "Ir. Hendra",
          "verifiedAt": "2026-08-24 09:00:00",
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Sedimen Bahu Jalan</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Bahu Jalan Bersih Rapi</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-104",
      "taskType": "EMERGENCY_BKO",
      "segmentId": "SEG-004",
      "segmentName": "Ruas Jl. Diponegoro (Segmen 4)",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "staRange": "STA 04+000 - STA 04+156",
      "targetLengthMeter": 156,
      "progressLengthMeter": 80,
      "category": "Potong Rumput",
      "status": "in_progress",
      "priority": "Normal",
      "assignedDate": "2026-08-28",
      "dueDate": "2026-08-29",
      "completedDate": null,
      "duration": "Est. 1 Hari",
      "executiveDirectives": {
        "hasDirective": true,
        "issuedBy": "Kabid Bina Marga",
        "instructionNote": "Penugasan BKO untuk membantu percepatan segmen 4.",
        "hotspotSTARange": "STA 04+000 - STA 04+156",
        "targetDate": "2026-08-29"
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-28 08:30:00",
          "startMeter": 0,
          "endMeter": 80,
          "distanceMeters": 80,
          "staClaim": "STA 04+000 - STA 04+080",
          "logType": "BKO_DISPATCH",
          "gpsLat": -3.6570,
          "gpsLng": 128.1905,
          "startTime": "2026-08-28 08:30:00",
          "endTime": null,
          "remarks": "Sedang mengerjakan sisi kiri jalan.",
          "status": "in_progress",
          "verifiedBy": null,
          "verifiedAt": null,
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput STA 04+000</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[PROGRESS] Tahap 80 Meter</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-105",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-005",
      "segmentName": "Ruas Jl. Sultan Hasanuddin (Segmen 5)",
      "teamId": "TEAM-002",
      "teamName": "Regu Pattimura",
      "supervisor": "Jacob Latuconsina, MT",
      "staRange": "STA 05+000 - STA 05+288",
      "targetLengthMeter": 288,
      "progressLengthMeter": 150,
      "category": "Bersihkan Lumut",
      "status": "waiting_approval",
      "priority": "Normal",
      "assignedDate": "2026-08-28",
      "dueDate": "2026-08-30",
      "completedDate": null,
      "duration": "Est. 2 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-28 07:00:00",
          "startMeter": 0,
          "endMeter": 150,
          "distanceMeters": 150,
          "staClaim": "STA 05+000 - STA 05+150",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6563,
          "gpsLng": 128.1898,
          "startTime": "2026-08-28 07:00:00",
          "endTime": null,
          "remarks": "Pembersihan dan kikis lumut sisi timur.",
          "status": "in_progress",
          "verifiedBy": null,
          "verifiedAt": null,
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Saluran Tersumbat</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[PROGRESS] 150 Meter Selesai</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-106",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-006",
      "segmentName": "Ruas Jl. Dr. Leimena (Segmen 6)",
      "teamId": "TEAM-003",
      "teamName": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "staRange": "STA 06+000 - STA 06+156",
      "targetLengthMeter": 156,
      "progressLengthMeter": 156,
      "category": "Potong Rumput",
      "status": "completed",
      "priority": "Tinggi",
      "assignedDate": "2026-08-26",
      "dueDate": "2026-08-27",
      "completedDate": "2026-08-26",
      "duration": "1 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-26 12:30:00",
          "startMeter": 0,
          "endMeter": 156,
          "distanceMeters": 156,
          "staClaim": "STA 06+000 - STA 06+156",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6555,
          "gpsLng": 128.1893,
          "startTime": "2026-08-26 08:00:00",
          "endTime": "2026-08-26 12:30:00",
          "remarks": "Potong rumput selesai, hasil rapi.",
          "status": "approved",
          "verifiedBy": "Ir. Hendra",
          "verifiedAt": "2026-08-26 14:00:00",
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Tinggi Rindang</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Rata & Bersih Total</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-107",
      "taskType": "EMERGENCY_BKO",
      "segmentId": "SEG-007",
      "segmentName": "Ruas Jl. Wolter Monginsidi (Segmen 7)",
      "teamId": "TEAM-004",
      "teamName": "Regu Martha Christina",
      "supervisor": "Willem Titaley, S.Tr",
      "staRange": "STA 07+000 - STA 07+248",
      "targetLengthMeter": 248,
      "progressLengthMeter": 100,
      "category": "Cabut Rumput",
      "status": "in_progress",
      "priority": "Normal",
      "assignedDate": "2026-08-28",
      "dueDate": "2026-08-30",
      "completedDate": null,
      "duration": "Est. 2 Hari",
      "executiveDirectives": {
        "hasDirective": true,
        "issuedBy": "Kadis PUPR",
        "instructionNote": "Pembersihan endapan dan perataan bahu jalan.",
        "hotspotSTARange": "STA 07+000 - STA 07+248",
        "targetDate": "2026-08-30"
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-28 09:00:00",
          "startMeter": 0,
          "endMeter": 100,
          "distanceMeters": 100,
          "staClaim": "STA 07+000 - STA 07+100",
          "logType": "BKO_DISPATCH",
          "gpsLat": -3.6548,
          "gpsLng": 128.1890,
          "startTime": "2026-08-28 09:00:00",
          "endTime": null,
          "remarks": "Pembersihan bahu jalan sedang berlangsung.",
          "status": "in_progress",
          "verifiedBy": null,
          "verifiedAt": null,
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Bahu Penuh Gulma</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[PROGRESS] 100m Bersih</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-108",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-008",
      "segmentName": "Ruas Jl. Anthony Rebok (Segmen 8)",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "staRange": "STA 08+000 - STA 08+534",
      "targetLengthMeter": 534,
      "progressLengthMeter": 200,
      "category": "Potong Rumput",
      "status": "scheduled",
      "priority": "Tinggi",
      "assignedDate": "2026-08-28",
      "dueDate": "2026-08-30",
      "completedDate": null,
      "duration": "Est. 2 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-28 13:00:00",
          "startMeter": 0,
          "endMeter": 200,
          "distanceMeters": 200,
          "staClaim": "STA 08+000 - STA 08+200",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6540,
          "gpsLng": 128.1888,
          "startTime": "2026-08-28 13:00:00",
          "endTime": null,
          "remarks": "Tim siang mulai mengerjakan area baru.",
          "status": "in_progress",
          "verifiedBy": null,
          "verifiedAt": null,
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Menjalar ke Aspal</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[PROGRESS] 200 Meter Telah Terpotong</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-109",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-009",
      "segmentName": "Ruas Jl. Kakialy (Segmen 9)",
      "teamId": "TEAM-002",
      "teamName": "Regu Pattimura",
      "supervisor": "Jacob Latuconsina, MT",
      "staRange": "STA 09+000 - STA 09+609",
      "targetLengthMeter": 609,
      "progressLengthMeter": 609,
      "category": "Bersihkan Lumut",
      "status": "completed",
      "priority": "Tinggi",
      "assignedDate": "2026-08-27",
      "dueDate": "2026-08-28",
      "completedDate": "2026-08-27",
      "duration": "1 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-27 16:30:00",
          "startMeter": 0,
          "endMeter": 609,
          "distanceMeters": 609,
          "staClaim": "STA 09+000 - STA 09+609",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6535,
          "gpsLng": 128.1885,
          "startTime": "2026-08-27 07:00:00",
          "endTime": "2026-08-27 16:30:00",
          "remarks": "Lumut dan kerak bahu jalan bersih total sepanjang 609m.",
          "status": "approved",
          "verifiedBy": "Ir. Hendra",
          "verifiedAt": "2026-08-28 08:00:00",
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Lumut Tebal Licin</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Bersih Total Waterjet</text></svg>"
        }
      ]
    },
    {
      "id": "TSK-1010",
      "taskType": "ROUTINE_CORRIDOR",
      "segmentId": "SEG-010",
      "segmentName": "Ruas Jl. Tulukabessy (Segmen 10)",
      "teamId": "TEAM-003",
      "teamName": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "staRange": "STA 010+000 - STA 010+191",
      "targetLengthMeter": 191,
      "progressLengthMeter": 90,
      "category": "Potong Rumput",
      "status": "scheduled",
      "priority": "Normal",
      "assignedDate": "2026-08-28",
      "dueDate": "2026-08-29",
      "completedDate": null,
      "duration": "Est. 1 Hari",
      "executiveDirectives": {
        "hasDirective": false
      },
      "logs": [
        {
          "logNo": 1,
          "timestamp": "2026-08-28 10:00:00",
          "startMeter": 0,
          "endMeter": 90,
          "distanceMeters": 90,
          "staClaim": "STA 010+000 - STA 010+090",
          "logType": "ROUTINE_AUTO",
          "gpsLat": -3.6530,
          "gpsLng": 128.1895,
          "startTime": "2026-08-28 10:00:00",
          "endTime": null,
          "remarks": "Baru mulai, estimasi selesai besok pagi.",
          "status": "in_progress",
          "verifiedBy": null,
          "verifiedAt": null,
          "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Awal SEG-010</text></svg>",
          "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[PROGRESS] 90m Selesai</text></svg>"
        }
      ]
    }
  ],
  "workLogs": [
    {
      "id": "LOG-901",
      "taskId": "TSK-101",
      "segmentId": "SEG-001",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 00+000 - STA 00+097",
      "distanceMeters": 97,
      "status": "approved",
      "gpsLat": -3.6596,
      "gpsLng": 128.1888,
      "startTime": "2026-08-25 08:00:00",
      "endTime": "2026-08-25 10:30:00",
      "timestamp": "2026-08-25 10:30:00",
      "verifiedBy": "Ir. Hendra",
      "verifiedAt": "2026-08-25 11:00:00",
      "remarks": "Tuntas bersih, rumput dipotong rata.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-902",
      "taskId": "TSK-102",
      "segmentId": "SEG-002",
      "teamId": "TEAM-003",
      "teamName": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 02+000 - STA 02+120",
      "distanceMeters": 120,
      "status": "in_progress",
      "gpsLat": -3.6580,
      "gpsLng": 128.1892,
      "startTime": "2026-08-28 07:30:00",
      "endTime": null,
      "timestamp": "2026-08-28 07:30:00",
      "verifiedBy": null,
      "verifiedAt": null,
      "remarks": "Masih berjalan, target selesai sore ini.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-903",
      "taskId": "TSK-103",
      "segmentId": "SEG-003",
      "teamId": "TEAM-004",
      "teamName": "Regu Martha Christina",
      "supervisor": "Willem Titaley, S.Tr",
      "category": "Cabut Rumput",
      "staClaim": "STA 03+000 - STA 03+625",
      "distanceMeters": 625,
      "status": "approved",
      "gpsLat": -3.6575,
      "gpsLng": 128.1900,
      "startTime": "2026-08-23 08:00:00",
      "endTime": "2026-08-23 16:00:00",
      "timestamp": "2026-08-23 16:00:00",
      "verifiedBy": "Ir. Hendra",
      "verifiedAt": "2026-08-24 09:00:00",
      "remarks": "Bahu jalan tuntas dibersihkan dari sedimen dan sampah.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-904",
      "taskId": "TSK-104",
      "segmentId": "SEG-004",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 04+000 - STA 04+080",
      "distanceMeters": 80,
      "status": "in_progress",
      "gpsLat": -3.6570,
      "gpsLng": 128.1905,
      "startTime": "2026-08-28 08:30:00",
      "endTime": null,
      "timestamp": "2026-08-28 08:30:00",
      "verifiedBy": null,
      "verifiedAt": null,
      "remarks": "Sedang mengerjakan sisi kiri jalan.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-905",
      "taskId": "TSK-105",
      "segmentId": "SEG-005",
      "teamId": "TEAM-002",
      "teamName": "Regu Pattimura",
      "supervisor": "Jacob Latuconsina, MT",
      "category": "Bersihkan Lumut",
      "staClaim": "STA 05+000 - STA 05+150",
      "distanceMeters": 150,
      "status": "in_progress",
      "gpsLat": -3.6563,
      "gpsLng": 128.1898,
      "startTime": "2026-08-28 07:00:00",
      "endTime": null,
      "timestamp": "2026-08-28 07:00:00",
      "verifiedBy": null,
      "verifiedAt": null,
      "remarks": "Pembersihan dan kikis lumut sisi timur.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-906",
      "taskId": "TSK-106",
      "segmentId": "SEG-006",
      "teamId": "TEAM-003",
      "teamName": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 06+000 - STA 06+156",
      "distanceMeters": 156,
      "status": "approved",
      "gpsLat": -3.6555,
      "gpsLng": 128.1893,
      "startTime": "2026-08-26 08:00:00",
      "endTime": "2026-08-26 12:30:00",
      "timestamp": "2026-08-26 12:30:00",
      "verifiedBy": "Ir. Hendra",
      "verifiedAt": "2026-08-26 14:00:00",
      "remarks": "Potong rumput selesai, hasil rapi.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-907",
      "taskId": "TSK-107",
      "segmentId": "SEG-007",
      "teamId": "TEAM-004",
      "teamName": "Regu Martha Christina",
      "supervisor": "Willem Titaley, S.Tr",
      "category": "Cabut Rumput",
      "staClaim": "STA 07+000 - STA 07+100",
      "distanceMeters": 100,
      "status": "in_progress",
      "gpsLat": -3.6548,
      "gpsLng": 128.1890,
      "startTime": "2026-08-28 09:00:00",
      "endTime": null,
      "timestamp": "2026-08-28 09:00:00",
      "verifiedBy": null,
      "verifiedAt": null,
      "remarks": "Pembersihan bahu jalan sedang berlangsung.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-908",
      "taskId": "TSK-108",
      "segmentId": "SEG-008",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 08+000 - STA 08+200",
      "distanceMeters": 200,
      "status": "in_progress",
      "gpsLat": -3.6540,
      "gpsLng": 128.1888,
      "startTime": "2026-08-28 13:00:00",
      "endTime": null,
      "timestamp": "2026-08-28 13:00:00",
      "verifiedBy": null,
      "verifiedAt": null,
      "remarks": "Tim siang mulai mengerjakan area baru.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-909",
      "taskId": "TSK-109",
      "segmentId": "SEG-009",
      "teamId": "TEAM-002",
      "teamName": "Regu Pattimura",
      "supervisor": "Jacob Latuconsina, MT",
      "category": "Bersihkan Lumut",
      "staClaim": "STA 09+000 - STA 09+609",
      "distanceMeters": 609,
      "status": "approved",
      "gpsLat": -3.6535,
      "gpsLng": 128.1885,
      "startTime": "2026-08-27 07:00:00",
      "endTime": "2026-08-27 16:30:00",
      "timestamp": "2026-08-27 16:30:00",
      "verifiedBy": "Ir. Hendra",
      "verifiedAt": "2026-08-28 08:00:00",
      "remarks": "Lumut dan kerak bahu jalan bersih total sepanjang 609m.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    },
    {
      "id": "LOG-910",
      "taskId": "TSK-1010",
      "segmentId": "SEG-010",
      "teamId": "TEAM-003",
      "teamName": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 010+000 - STA 010+090",
      "distanceMeters": 90,
      "status": "in_progress",
      "gpsLat": -3.6530,
      "gpsLng": 128.1895,
      "startTime": "2026-08-28 10:00:00",
      "endTime": null,
      "timestamp": "2026-08-28 10:00:00",
      "verifiedBy": null,
      "verifiedAt": null,
      "remarks": "Baru mulai, estimasi selesai besok pagi.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg></svg>"
    }
  ],
  "auditLogs": [
    {
      "id": "AUD-001",
      "action": "Inisialisasi Sistem",
      "operator": "System Super Admin",
      "details": "Database siap.",
      "timestamp": "2026-08-25 08:00:00"
    }
  ]
,
  "users": [
    {
      "id": "USR-001",
      "username": "superadmin",
      "name": "Super Administrator (Pusat Kendali)",
      "role": "super_admin",
      "roleLabel": "Super Admin",
      "email": "superadmin@berem.ambon.go.id",
      "phone": "0811-4400-0001",
      "status": "active",
      "avatar": "👑",
      "department": "Pusat Kendali PUPR",
      "createdAt": "2026-08-01 08:00:00",
      "lastLogin": "2026-09-02 15:45:00"
    },
    {
      "id": "USR-002",
      "username": "dispatcher",
      "name": "Ir. Hendra Saputra, ST",
      "role": "admin",
      "roleLabel": "Admin Operasional",
      "email": "dispatcher.pupr@ambon.go.id",
      "phone": "0812-4411-0001",
      "status": "active",
      "avatar": "🛡️",
      "department": "Bidang Bina Marga & Preservasi Jalan",
      "createdAt": "2026-08-01 08:30:00",
      "lastLogin": "2026-09-02 14:15:00"
    },
    {
      "id": "USR-003",
      "username": "pengawas1",
      "name": "Bpk. Dominggus Tahitu",
      "role": "pengawas",
      "roleLabel": "Pengawas Lapangan",
      "email": "dominggus.pengawas@berem.ambon.go.id",
      "phone": "0813-4422-0002",
      "status": "active",
      "avatar": "👷",
      "department": "Seksi Pengawasan Lapangan Koridor Sirimau",
      "createdAt": "2026-08-05 09:00:00",
      "lastLogin": "2026-09-02 11:30:00"
    },
    {
      "id": "USR-004",
      "username": "pimpinan",
      "name": "Dr. Ir. Pieter Siahaya, M.Si",
      "role": "pimpinan",
      "roleLabel": "Kepala Dinas (Pimpinan)",
      "email": "kadis.pupr@ambon.go.id",
      "phone": "0811-4433-0003",
      "status": "active",
      "avatar": "🏛️",
      "department": "Pimpinan Dinas PUPR Kota Ambon",
      "createdAt": "2026-08-01 07:00:00",
      "lastLogin": "2026-09-02 15:00:00"
    }
  ]
};


import { BeremSyncStream } from './sync-stream.js';

class BeremEnterpriseAPI {
  constructor() {
    this.dbPromise = this.initDB();
    this.syncStream = new BeremSyncStream();
    this.syncStream.connect();
  }

  /**
   * Initialize IndexedDB with object stores for all entities
   * v2 migration: mapTiles store removed (moved to dedicated BEREM_TILE_CACHE_DB in sw.js)
   * v4 migration: added settings store for enterprise configuration
   */
  async initDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // v1→v2 migration: remove mapTiles store (tile cache moved to BEREM_TILE_CACHE_DB)
        if (db.objectStoreNames.contains('mapTiles')) {
          db.deleteObjectStore('mapTiles');
        }

        // Ensure all app stores exist (idempotent — safe to call on fresh install too)

        // 1. Segments Store (Ruas Jalan)
        if (!db.objectStoreNames.contains('segments')) {
          const segStore = db.createObjectStore('segments', { keyPath: 'id' });
          segStore.createIndex('status', 'status', { unique: false });
          segStore.createIndex('teamId', 'teamId', { unique: false });
        }

        // 2. Teams Store (Pengawas & Tim Lapangan)
        if (!db.objectStoreNames.contains('teams')) {
          const teamStore = db.createObjectStore('teams', { keyPath: 'id' });
          teamStore.createIndex('status', 'status', { unique: false });
        }

        // 3. Tasks Store (Penugasan)
        if (!db.objectStoreNames.contains('tasks')) {
          const taskStore = db.createObjectStore('tasks', { keyPath: 'id' });
          taskStore.createIndex('segmentId', 'segmentId', { unique: false });
          taskStore.createIndex('teamId', 'teamId', { unique: false });
        }

        // 4. WorkLogs Store (Riwayat Pengerjaan & Log History)
        if (!db.objectStoreNames.contains('workLogs')) {
          const logStore = db.createObjectStore('workLogs', { keyPath: 'id' });
          logStore.createIndex('segmentId', 'segmentId', { unique: false });
          logStore.createIndex('teamId', 'teamId', { unique: false });
          logStore.createIndex('status', 'status', { unique: false });
        }

        // 5. AuditLogs Store (Buku Audit Aktivitas)
        if (!db.objectStoreNames.contains('auditLogs')) {
          db.createObjectStore('auditLogs', { keyPath: 'id' });
        }

                // 6. Settings Store (Konfigurasi Global Enterprise)
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }

        // 7. Users Store (Manajemen Akun & Hak Akses RBAC)
        if (!db.objectStoreNames.contains('users')) {
          const userStore = db.createObjectStore('users', { keyPath: 'id' });
          userStore.createIndex('username', 'username', { unique: true });
          userStore.createIndex('role', 'role', { unique: false });
        }
      };

      request.onsuccess = async (event) => {
        const db = event.target.result;
        await this.syncFromCloudflare(db);
        await this.seedInitialDataIfEmpty(db);
        resolve(db);
      };

      request.onerror = (event) => {
        console.error('IndexedDB Error:', event.target.error);
        reject(event.target.error);
      };
    });
  }

  async getDB() {
    return this.dbPromise;
  }

  // ==========================================
  // CLOUDFLARE KV & R2 INTEGRATION
  // ==========================================

  async syncFromCloudflare(db) {
    if (window.location.hostname === 'localhost' || window.location.protocol === 'file:') return;
    
    console.log('☁️ [CloudSync] Memeriksa data dari Cloudflare KV...');
    const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings', 'users'];
    
    try {
      let dataFound = false;
      for (const storeName of stores) {
        const res = await fetch(`/api/data/${storeName}`);
        if (res.ok) {
          const cloudData = await res.json();
          if (cloudData && Array.isArray(cloudData) && cloudData.length > 0) {
            dataFound = true;
            // Timpa/Update data lokal dengan data cloud
            const tx = db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            await store.clear();
            for (const item of cloudData) {
              store.put(item);
            }
            console.log(`☁️ [CloudSync] Sinkronisasi ${storeName} berhasil (PULL: ${cloudData.length} items)`);
          } else if (cloudData && typeof cloudData === 'object' && storeName === 'settings') {
            dataFound = true;
            const tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).put(cloudData);
            console.log(`☁️ [CloudSync] Sinkronisasi settings berhasil`);
          }
        }
      }
      if (dataFound) {
        this.notifyChange();
      }
    } catch (err) {
      console.warn('⚠️ [CloudSync] Gagal menarik data dari Cloudflare (Mode Offline Aktif):', err);
    }
  }

  async pushToCloudflare(storeName) {
    if (window.location.hostname === 'localhost' || window.location.protocol === 'file:') return;
    
    try {
      const db = await this.getDB();
      let data = await this.getAllFromStore(db, storeName);
      if (storeName === 'settings') {
        data = await this.getSettings();
      }
      
      const res = await fetch(`/api/data/${storeName}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      
      if (res.ok) {
        console.log(`☁️ [CloudSync] Push ${storeName} ke Cloudflare berhasil.`);
      }
    } catch (err) {
      console.warn(`⚠️ [CloudSync] Gagal push ${storeName} ke Cloudflare:`, err);
    }
  }

  /**
   * Upload gambar ke Cloudflare R2 via Worker Presigned URL
   * @param {File|Blob|String} image - File obyek atau DataURL Base64
   * @param {String} filename - Nama file
   * @returns {Promise<String>} URL publik gambar di R2
   */
  async uploadToR2(image, filename = 'photo.jpg') {
    if (window.location.hostname === 'localhost' || window.location.protocol === 'file:') {
       return typeof image === 'string' ? image : URL.createObjectURL(image);
    }

    try {
      // 1. Dapatkan presigned/upload URL dari Cloudflare Worker
      const urlRes = await fetch('/api/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, contentType: 'image/jpeg' })
      });
      const urlData = await urlRes.json();
      
      if (urlData.uploadUrl) {
         // 2. Upload biner ke URL tersebut (Placeholder logic)
         // Jika image berupa base64, ubah ke blob dulu
         let blob = image;
         if (typeof image === 'string' && image.startsWith('data:')) {
           const res = await fetch(image);
           blob = await res.blob();
         }
         
         await fetch(urlData.uploadUrl, {
           method: 'PUT',
           body: blob
         });
         
         return urlData.publicUrl || urlData.mockUrl;
      }
      return urlData.mockUrl || image;
    } catch (err) {
      console.warn('⚠️ [R2] Gagal upload ke R2, menggunakan fallback Base64.', err);
      return typeof image === 'string' ? image : URL.createObjectURL(image);
    }
  }


  /**
   * Seed default 3-tier data if stores are empty or incomplete
   */
  async seedInitialDataIfEmpty(db) {
    const segments = await this.getAllFromStore(db, 'segments');
    if (segments.length < 10) {
      console.log('🌱 Melakukan inisialisasi dataset 10 Dummy ke IndexedDB...');
      const tx = db.transaction(['segments', 'teams', 'tasks', 'workLogs', 'auditLogs', 'settings', 'users'], 'readwrite');
      
      tx.objectStore('segments').clear();
      tx.objectStore('teams').clear();
      tx.objectStore('tasks').clear();
      tx.objectStore('workLogs').clear();
      tx.objectStore('auditLogs').clear();
      tx.objectStore('settings').clear();

      DEFAULT_INITIAL_DATA.segments.forEach(item => tx.objectStore('segments').put(item));
      DEFAULT_INITIAL_DATA.teams.forEach(item => tx.objectStore('teams').put(item));
      DEFAULT_INITIAL_DATA.tasks.forEach(item => tx.objectStore('tasks').put(item));
      DEFAULT_INITIAL_DATA.workLogs.forEach(item => tx.objectStore('workLogs').put(item));
      DEFAULT_INITIAL_DATA.auditLogs.forEach(item => tx.objectStore('auditLogs').put(item));
      tx.objectStore('settings').put(DEFAULT_INITIAL_DATA.settings);
    DEFAULT_INITIAL_DATA.users.forEach(item => tx.objectStore('users').put(item));

      return new Promise((resolve) => {
        tx.oncomplete = () => {
          console.log('✅ Inisialisasi 10 Dummy & Settings IndexedDB Berhasil!');
          resolve();
        };
      });
    }
  }

  // =========================================================================
  // ENTERPRISE SYSTEM SETTINGS CONFIGURATION CRUD (DUAL-LAYER STORAGE RESILIENCE)
  // =========================================================================

  async getSettings() {
    try {
      const db = await this.getDB();
      let settings = await this.getFromStore(db, 'settings', 'system_settings');
      if (settings && settings.degradationCycles) {
        // Cache to localStorage for instantaneous synchronous access & cross-session safety
        try {
          localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(settings));
        } catch (e) { /* ignore storage quota */ }
        return settings;
      }
    } catch (err) {
      console.warn('⚠️ IndexedDB settings fetch fallback to localStorage cache:', err);
    }

    // 2. Fallback to LocalStorage Cache
    try {
      const cached = localStorage.getItem('BEREM_ENTERPRISE_SETTINGS_CACHE');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.degradationCycles) return parsed;
      }
    } catch (e) { /* ignore parse error */ }

    // 3. Fallback to Default Built-in Seed Data
    const defaultSettings = DEFAULT_INITIAL_DATA.settings;
    try {
      const db = await this.getDB();
      await this.putToStore(db, 'settings', defaultSettings);
      localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(defaultSettings));
    } catch (e) { /* ignore */ }

    return defaultSettings;
  }

  async updateSettings(settingsData) {
    const db = await this.getDB();
    const current = await this.getSettings();

    // Deep merge for nested config branches (degradationCycles, colors, gis, operational, sync)
    const merged = {
      ...current,
      ...settingsData,
      degradationCycles: {
        ...(current.degradationCycles || {}),
        ...(settingsData.degradationCycles || {})
      },
      colors: {
        ...(current.colors || {}),
        ...(settingsData.colors || {})
      },
      gis: {
        ...(current.gis || {}),
        ...(settingsData.gis || {})
      },
      operational: {
        ...(current.operational || {}),
        ...(settingsData.operational || {})
      },
      id: 'system_settings',
      lastUpdated: this.getTimestamp(),
      updatedAt: this.getTimestamp()
    };

    // 1. Persist to IndexedDB
    await this.putToStore(db, 'settings', merged);

    // 2. Persist to LocalStorage Cache (Immediate availability)
    try {
      localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(merged));
    } catch (e) { /* ignore quota */ }

    // 3. Record in Immutable Audit Ledger
    const dc = merged.degradationCycles;
    const auditDetail = `Siklus: Bersih (0-${dc.freshDays}h) → Menurun (${dc.freshDays + 1}-${dc.growthDays}h) → Atensi (${dc.growthDays + 1}-${dc.warningDays}h) → Kritis (≥${dc.cycleDays}h) | Garis GIS: ${merged.gis?.lineWeight || 6}px`;
    await this.addAuditLog("Update Pengaturan Sistem", auditDetail, "Admin Root Enterprise");

    // 4. Real-Time Multi-Tab Broadcast Synchronization
    if (this.syncStream) {
      this.syncStream.broadcast('SETTINGS_UPDATED', merged);
    }

    // 5. Reactive DOM Custom Events for Instant View Engine Refresh
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:settings-updated', { detail: merged }));
      window.dispatchEvent(new CustomEvent('berem:settings-changed', { detail: merged }));
    }

    return merged;
  }

  // =========================================================================
  // GENERIC INDEXEDDB HELPER METHODS
  // =========================================================================

  async getAllFromStore(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async getFromStore(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async putToStore(db, storeName, item) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => {
        this.notifyChange();
        this.pushToCloudflare(storeName);
        resolve(item);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async deleteFromStore(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => {
        this.notifyChange();
        this.pushToCloudflare(storeName);
        resolve(true);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async clearStore(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => {
        this.notifyChange();
        this.pushToCloudflare(storeName);
        resolve(true);
      };
      req.onerror = () => reject(req.error);
    });
  }

  notifyChange() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:data-changed', { detail: { timestamp: new Date().toISOString() } }));
    }
  }

  getTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  // =========================================================================
  // AUDIT LOGS
  // =========================================================================

  async addAuditLog(action, details, operator = "Admin Command Center") {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'auditLogs');
    const logItem = {
      id: `AUD-${String(logs.length + 1).padStart(3, '0')}`,
      action,
      operator,
      details,
      timestamp: this.getTimestamp()
    };
    await this.putToStore(db, 'auditLogs', logItem);
    return logItem;
  }

  async getAuditLogs() {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'auditLogs');
    return logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }

  async getWaypoints() {
    return [];
  }

  // =========================================================================
  // RESET DATASET
  // =========================================================================

  async resetData() {
    const db = await this.getDB();
    await this.clearStore(db, 'segments');
    await this.clearStore(db, 'teams');
    await this.clearStore(db, 'tasks');
    await this.clearStore(db, 'workLogs');
    await this.clearStore(db, 'auditLogs');
    await this.clearStore(db, 'settings');
    await this.clearStore(db, 'users');

    const tx = db.transaction(['segments', 'teams', 'tasks', 'workLogs', 'auditLogs', 'settings'], 'readwrite');
    DEFAULT_INITIAL_DATA.segments.forEach(item => tx.objectStore('segments').put(item));
    DEFAULT_INITIAL_DATA.teams.forEach(item => tx.objectStore('teams').put(item));
    DEFAULT_INITIAL_DATA.tasks.forEach(item => tx.objectStore('tasks').put(item));
    DEFAULT_INITIAL_DATA.workLogs.forEach(item => tx.objectStore('workLogs').put(item));
    DEFAULT_INITIAL_DATA.auditLogs.forEach(item => tx.objectStore('auditLogs').put(item));
    tx.objectStore('settings').put(DEFAULT_INITIAL_DATA.settings);

    await new Promise((resolve) => { tx.oncomplete = resolve; });

    try {
      localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(DEFAULT_INITIAL_DATA.settings));
    } catch (e) { /* ignore */ }

    await this.addAuditLog("Reset Database IndexedDB", "Seluruh dataset dikembalikan ke kondisi default rute OSRM Kota Ambon", "Admin Root");
    this.notifyChange();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:settings-updated', { detail: DEFAULT_INITIAL_DATA.settings }));
      window.dispatchEvent(new CustomEvent('berem:settings-changed', { detail: DEFAULT_INITIAL_DATA.settings }));
    }
  }



  // =========================================================================
  // ENTITY 1: RUAS JALAN (SEGMENTS) CRUD
  // =========================================================================

  async getSegments() {
    const db = await this.getDB();
    const segments = await this.getAllFromStore(db, 'segments');
    // Self-healing migration for legacy SEG-0010 id typo
    for (let i = 0; i < segments.length; i++) {
      if (segments[i] && segments[i].id === 'SEG-0010') {
        const seg = segments[i];
        await this.deleteFromStore(db, 'segments', 'SEG-0010');
        seg.id = 'SEG-010';
        await this.putToStore(db, 'segments', seg);
        segments[i] = seg;
      }
    }
    return segments;
  }

  async getSegmentById(id) {
    const db = await this.getDB();
    const targetId = id === 'SEG-0010' ? 'SEG-010' : id;
    return await this.getFromStore(db, 'segments', targetId);
  }

  async createSegment(segmentData) {
    const db = await this.getDB();
    const segments = await this.getAllFromStore(db, 'segments');
    const newId = `SEG-${String(segments.length + 1).padStart(3, '0')}`;

    let teamName = segmentData.assignedTo || 'Belum Ditugaskan';
    let supervisorName = segmentData.supervisor || 'Pengawas Lapangan';

    if (segmentData.teamId) {
      const team = await this.getTeamById(segmentData.teamId);
      if (team) {
        teamName = team.name;
        supervisorName = team.supervisor || supervisorName;
      }
    }

    const newSegment = {
      id: newId,
      name: segmentData.name || `Ruas Koridor ${newId}`,
      roadName: segmentData.roadName || segmentData.name || 'Koridor Baru',
      roadType: segmentData.roadType || 'routine',
      staStart: segmentData.staStart || 'STA 00+000',
      staEnd: segmentData.staEnd || 'STA 00+100',
      lengthMeter: Number(segmentData.lengthMeter) || 100,
      lengthKm: Number(segmentData.lengthKm) || ((Number(segmentData.lengthMeter) || 100) / 1000),
      status: segmentData.status || 'in_progress',
      category: segmentData.category || 'Potong Rumput',
      activities: Array.isArray(segmentData.activities) ? segmentData.activities : [],
      teamId: segmentData.teamId || null,
      assignedTo: teamName,
      supervisor: supervisorName,
      lastUpdate: this.getTimestamp(),
      // Geographic / location metadata
      location: segmentData.location || '-',
      district: segmentData.district || '-',
      subDistrict: segmentData.subDistrict || '-',
      cycleConfig: segmentData.cycleConfig || {
        isCustom: false,
        freshDays: 5,
        growthDays: 9,
        warningDays: 14,
        cycleDays: 15
      },
      coordinates: segmentData.coordinates || [],
      waypoints: segmentData.waypoints || [],
      waypointNodes: segmentData.waypointNodes || [],
      clickedPointsCount: segmentData.clickedPointsCount || 0,
      geojson: segmentData.geojson || null,
      geometryType: segmentData.geometryType || 'LineString',
      isOfflineGeometrySaved: segmentData.isOfflineGeometrySaved || false,
      beforePhoto: segmentData.beforePhoto ? await this.uploadToR2(segmentData.beforePhoto, 'before-seg.jpg') : null,
      afterPhoto: segmentData.afterPhoto ? await this.uploadToR2(segmentData.afterPhoto, 'after-seg.jpg') : null,
      remarks: segmentData.remarks || 'Ruas baru terdaftar melalui Enterprise GIS Route Generator.'
    };

    await this.putToStore(db, 'segments', newSegment);
    await this.addAuditLog("Tambah Ruas Jalan", `Menambahkan ruas baru [${newId}] ${newSegment.name}`, "Operator GIS");
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_CREATED', newSegment);
    }
    return newSegment;
  }

  async updateSegment(id, updateFields) {
    const db = await this.getDB();
    const seg = await this.getFromStore(db, 'segments', id);
    if (!seg) return null;

    if (updateFields.teamId) {
      const team = await this.getTeamById(updateFields.teamId);
      if (team) {
        updateFields.assignedTo = team.name;
        updateFields.supervisor = team.supervisor || seg.supervisor;
      }
    }

    const updated = { ...seg, ...updateFields, lastUpdate: this.getTimestamp() };
    await this.putToStore(db, 'segments', updated);
    await this.addAuditLog("Update Ruas", `Memperbarui ruas [${id}] ${updated.name}`, "Operator GIS");
    return updated;
  }

  async deleteSegment(id) {
    const db = await this.getDB();
    const seg = await this.getFromStore(db, 'segments', id);
    if (!seg) return false;
    await this.deleteFromStore(db, 'segments', id);
    await this.addAuditLog("Hapus Ruas", `Menghapus ruas [${id}] ${seg.name}`, "Administrator");
    return true;
  }

  // =========================================================================
  // ENTITY 2: PENGAWAS & TIM LAPANGAN (TEAMS) CRUD
  // =========================================================================

  async getTeams() {
    const db = await this.getDB();
    return await this.getAllFromStore(db, 'teams');
  }

  async getTeamById(id) {
    const db = await this.getDB();
    return await this.getFromStore(db, 'teams', id);
  }

  async getTeamBySegmentId(segmentId) {
    const db = await this.getDB();
    const teams = await this.getAllFromStore(db, 'teams');
    return teams.find(t => t.assignedSegment === segmentId) || null;
  }

  async createTeam(teamData) {
    const db = await this.getDB();
    const teams = await this.getAllFromStore(db, 'teams');
    
    // Generate next available ID or use provided custom ID
    let newId = teamData.id ? teamData.id.trim().toUpperCase() : '';
    if (!newId || teams.some(t => t.id === newId)) {
      const maxNum = teams.reduce((max, t) => {
        const num = parseInt((t.id || '').replace(/\D/g, ''), 10);
        return !isNaN(num) && num > max ? num : max;
      }, 0);
      newId = `TEAM-${String(maxNum + 1).padStart(3, '0')}`;
    }
    
    const assignedSegments = Array.isArray(teamData.assignedSegments)
      ? teamData.assignedSegments
      : (teamData.assignedSegment && teamData.assignedSegment !== '-' ? [teamData.assignedSegment] : []);

    const newTeam = {
      id: newId,
      name: teamData.name ? teamData.name.trim() : `Regu ${newId}`,
      supervisor: teamData.supervisor ? teamData.supervisor.trim() : 'Pengawas Lapangan',
      contact: teamData.contact ? teamData.contact.trim() : '-',
      membersCount: Number(teamData.membersCount) || 6,
      memberRoster: teamData.memberRoster || '',
      vehicle: teamData.vehicle || 'Truk Operasional',
      equipment: teamData.equipment ? teamData.equipment.trim() : 'Mesin Potong Rumput, APD',
      specialization: teamData.specialization || 'Potong Rumput',
      baseLocation: teamData.baseLocation || 'Posko Pusat Ambon',
      status: teamData.status || 'active',
      assignedSegments: assignedSegments,
      assignedSegment: assignedSegments.length > 0 ? assignedSegments.join(', ') : '-',
      completedKm: Number(teamData.completedKm) || 0.0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await this.putToStore(db, 'teams', newTeam);

    // Sync assigned segments
    if (assignedSegments.length > 0) {
      const segments = await this.getAllFromStore(db, 'segments');
      for (const seg of segments) {
        if (assignedSegments.includes(seg.id)) {
          seg.teamId = newTeam.id;
          seg.assignedTo = newTeam.name;
          seg.supervisor = newTeam.supervisor;
          await this.putToStore(db, 'segments', seg);
        }
      }
    }

    await this.addAuditLog("Tambah Tim Lapangan", `Menambahkan regu baru [${newId}] ${newTeam.name} (${newTeam.supervisor})`, "Admin Operasional");
    return newTeam;
  }

  async updateTeam(id, updateData) {
    const db = await this.getDB();
    const existing = await this.getFromStore(db, 'teams', id);
    if (!existing) {
      throw new Error(`Regu dengan ID [${id}] tidak ditemukan di database!`);
    }

    const assignedSegments = updateData.assignedSegments !== undefined
      ? (Array.isArray(updateData.assignedSegments) ? updateData.assignedSegments : [])
      : (existing.assignedSegments || (existing.assignedSegment && existing.assignedSegment !== '-' ? [existing.assignedSegment] : []));

    const updatedTeam = {
      ...existing,
      ...updateData,
      id: existing.id, // Preserve ID
      membersCount: updateData.membersCount !== undefined ? Number(updateData.membersCount) : existing.membersCount,
      completedKm: updateData.completedKm !== undefined ? Number(updateData.completedKm) : existing.completedKm,
      assignedSegments: assignedSegments,
      assignedSegment: assignedSegments.length > 0 ? assignedSegments.join(', ') : '-',
      updatedAt: new Date().toISOString()
    };

    await this.putToStore(db, 'teams', updatedTeam);

    // Sync team name, supervisor & assigned segments
    const segments = await this.getAllFromStore(db, 'segments');
    for (const seg of segments) {
      if (assignedSegments.includes(seg.id)) {
        seg.teamId = id;
        seg.assignedTo = updatedTeam.name;
        seg.supervisor = updatedTeam.supervisor;
        await this.putToStore(db, 'segments', seg);
      } else if (seg.teamId === id && !assignedSegments.includes(seg.id)) {
        // Unassign segment if removed from this team
        seg.teamId = '';
        seg.assignedTo = 'Belum Ditugaskan';
        await this.putToStore(db, 'segments', seg);
      }
    }

    await this.addAuditLog("Update Tim Lapangan", `Memperbarui data regu [${id}] ${updatedTeam.name}`, "Admin Operasional");
    return updatedTeam;
  }

  async deleteTeam(id) {
    const db = await this.getDB();
    const existing = await this.getFromStore(db, 'teams', id);
    if (!existing) {
      throw new Error(`Regu dengan ID [${id}] tidak ditemukan!`);
    }

    // Check if team currently has active tasks
    const tasks = await this.getAllFromStore(db, 'tasks');
    const activeTasks = tasks.filter(t => t.teamId === id && (t.status === 'in_progress' || t.status === 'ready' || t.status === 'scheduled'));
    if (activeTasks.length > 0) {
      console.warn(`[API] Menghapus regu [${id}] yang memiliki ${activeTasks.length} tugas aktif.`);
    }

    // Reset references in segments
    const segments = await this.getAllFromStore(db, 'segments');
    for (const seg of segments) {
      if (seg.teamId === id) {
        seg.teamId = '';
        seg.assignedTo = 'Belum Ditugaskan';
        await this.putToStore(db, 'segments', seg);
      }
    }

    await this.deleteFromStore(db, 'teams', id);
    await this.addAuditLog("Hapus Tim Lapangan", `Menghapus regu [${id}] ${existing.name}`, "Admin Operasional");
    return true;
  }

  // =========================================================================
  // ENTITY 3: PENUGASAN & RIWAYAT PENGERJAAN (TASKS & WORKLOGS)
  // =========================================================================

  async getTasks() {
    const db = await this.getDB();
    return await this.getAllFromStore(db, 'tasks');
  }

  async getTasksBySegmentId(segmentId) {
    const db = await this.getDB();
    const tasks = await this.getAllFromStore(db, 'tasks');
    return tasks.filter(t => t.segmentId === segmentId);
  }

  async getTaskById(taskId) {
    const db = await this.getDB();
    return await this.getFromStore(db, 'tasks', taskId);
  }

  async createTask(taskData) {
    const db = await this.getDB();
    const tasks = await this.getAllFromStore(db, 'tasks');
    const newId = `TSK-${String(tasks.length + 1).padStart(3, '0')}`;

    let teamName = taskData.teamName || 'Regu Terpilih';
    let supervisor = taskData.supervisor || 'Pengawas Lapangan';

    if (taskData.teamId) {
      const team = await this.getTeamById(taskData.teamId);
      if (team) {
        teamName = team.name;
        supervisor = team.supervisor || supervisor;
      }
    }

    const newTask = {
      id: newId,
      taskType: taskData.taskType || 'ROUTINE_CORRIDOR',
      segmentId: taskData.segmentId,
      segmentName: taskData.segmentName || `Ruas ${taskData.segmentId}`,
      teamId: taskData.teamId || 'TEAM-001',
      teamName: teamName,
      supervisor: supervisor,
      staRange: taskData.staRange || 'STA 00+000 - STA 00+100',
      targetLengthMeter: Number(taskData.targetLengthMeter) || 100,
      progressLengthMeter: 0,
      category: taskData.category || 'Potong Rumput',
      categories: Array.isArray(taskData.categories) ? taskData.categories : (taskData.category ? [taskData.category] : []),
      status: taskData.status || 'scheduled',
      priority: taskData.priority || 'Normal',
      assignedDate: taskData.assignedDate || this.getTimestamp().split(' ')[0],
      startTime: taskData.startTime || new Date().toISOString(),
      dueDate: taskData.dueDate || this.getTimestamp().split(' ')[0],
      completedDate: null,
      duration: taskData.duration || 'Est. 2 Hari',
      // Custom Spatial / Manual Corridor fields
      isCustomSpatial: taskData.isCustomSpatial === true,
      coordinates: taskData.isCustomSpatial === true ? (Array.isArray(taskData.coordinates) ? taskData.coordinates : []) : [],
      hotspotLocation: taskData.hotspotLocation || null,
      notes: taskData.notes || null,
      executiveDirectives: taskData.executiveDirectives || {
        hasDirective: taskData.taskType === 'LEADERSHIP_URGENT' || taskData.taskType === 'EMERGENCY_BKO',
        issuedBy: taskData.directiveIssuedBy || 'Pimpinan Bidang Bina Marga',
        instructionNote: taskData.directiveNote || 'Instruksi pimpinan segera ditindaklanjuti.',
        hotspotSTARange: taskData.hotspotSTARange || taskData.staRange || 'STA 00+000 - STA 00+100',
        targetDate: taskData.dueDate || this.getTimestamp().split(' ')[0]
      },
      logs: []
    };

    await this.putToStore(db, 'tasks', newTask);

    // Update segment assignment
    if (taskData.segmentId) {
      await this.updateSegment(taskData.segmentId, {
        teamId: newTask.teamId,
        assignedTo: newTask.teamName,
        supervisor: newTask.supervisor,
        status: newTask.status === 'scheduled' ? 'pending' : (newTask.status === 'in_progress' ? 'in_progress' : 'waiting_approval')
      });
    }

    await this.addAuditLog("Buat Penugasan", `Menerbitkan tugas [${newId}] (${newTask.taskType}) untuk ${teamName} pada ruas ${taskData.segmentId}`, "Dispatcher");
    if (this.syncStream) {
      this.syncStream.broadcast(newTask.taskType === 'LEADERSHIP_URGENT' ? 'URGENT_HOTSPOT' : 'TASK_ASSIGNED', newTask);
    }
    return newTask;
  }

  async updateTask(taskId, updates) {
    const db = await this.getDB();
    const task = await this.getFromStore(db, 'tasks', taskId);
    if (!task) return null;

    const updated = { ...task, ...updates, lastUpdated: this.getTimestamp() };
    if (updates.status === 'approved' || updates.status === 'completed') {
      updated.completedDate = updated.completedDate || this.getTimestamp().split(' ')[0];
    }
    await this.putToStore(db, 'tasks', updated);

    // Update associated segment status if relevant
    if (updated.segmentId) {
      if (updated.status === 'approved' || updated.status === 'completed') {
        await this.updateSegment(updated.segmentId, { status: 'approved' });
      } else if (updated.status === 'in_progress' || updated.status === 'progress') {
        await this.updateSegment(updated.segmentId, { status: 'in_progress', assignedTo: updated.teamName });
      } else if (updated.status === 'waiting_approval' || updated.status === 'submitted') {
        await this.updateSegment(updated.segmentId, { status: 'waiting_approval' });
      } else if (updated.status === 'scheduled' || updated.status === 'pending') {
        await this.updateSegment(updated.segmentId, { status: 'pending', assignedTo: updated.teamName });
      }
    }

    await this.addAuditLog("Update Tugas", `Status penugasan [${taskId}] ➔ ${updated.status}`, "Dispatcher");
    if (this.syncStream) {
      this.syncStream.broadcast('TASK_UPDATED', updated);
    }
    return updated;
  }

  getTaskTypeBadge(taskType) {
    switch (taskType) {
      case 'LEADERSHIP_URGENT':
        return '<span class="badge badge-red" style="font-size: 0.68rem; padding: 2px 6px; font-weight: 700;">🔥 Urgensi Pimpinan</span>';
      case 'EMERGENCY_BKO':
        return '<span class="badge badge-purple" style="font-size: 0.68rem; padding: 2px 6px; font-weight: 700;">⚡ BKO Darurat</span>';
      case 'ROUTINE_CORRIDOR':
      default:
        return '<span class="badge badge-cyan" style="font-size: 0.68rem; padding: 2px 6px; font-weight: 700;">🌱 Koridor Rutin</span>';
    }
  }

  async getWorkLogs() {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    return logs.sort((a, b) => new Date(b.timestamp || b.startTime) - new Date(a.timestamp || a.startTime));
  }

  async getWorkLogsBySegmentId(segmentId) {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    return logs
      .filter(l => l.segmentId === segmentId)
      .sort((a, b) => new Date(b.timestamp || b.startTime) - new Date(a.timestamp || a.startTime));
  }

  async getWorkLogsByTeamId(teamId) {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    const teams = await this.getAllFromStore(db, 'teams');
    const targetTeam = teams.find(t => t.id === teamId || t.name === teamId);
    const targetName = targetTeam ? targetTeam.name.toLowerCase() : (teamId || '').toLowerCase();

    return logs
      .filter(l => {
        if (!l) return false;
        if (l.teamId === teamId) return true;
        if (targetTeam && l.teamId === targetTeam.id) return true;
        if (l.teamName && (l.teamName.toLowerCase() === targetName || l.teamName.toLowerCase().includes(targetName) || targetName.includes(l.teamName.toLowerCase()))) return true;
        return false;
      })
      .sort((a, b) => new Date(b.timestamp || b.startTime || 0) - new Date(a.timestamp || a.startTime || 0));
  }

  async submitWorkLog(logData) {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    const newId = `LOG-${String(logs.length + 1).padStart(3, '0')}`;

    let teamName = logData.teamName || 'Regu Lapangan';
    let supervisor = logData.supervisor || 'Pengawas Lapangan';

    if (logData.teamId) {
      const team = await this.getTeamById(logData.teamId);
      if (team) {
        teamName = team.name;
        supervisor = team.supervisor || supervisor;
      }
    }

    const newLog = {
      id: newId,
      taskId: logData.taskId || `TSK-${newId.replace('LOG-', '')}`,
      segmentId: logData.segmentId,
      teamId: logData.teamId || 'TEAM-001',
      teamName: teamName,
      supervisor: supervisor,
      category: logData.category || 'Potong Rumput',
      staClaim: logData.staClaim || 'STA 00+000 - STA 00+100',
      distanceMeters: Number(logData.distanceMeters) || 100,
      status: logData.status || 'pending_approval',
      gpsLat: Number(logData.gpsLat) || -3.6596,
      gpsLng: Number(logData.gpsLng) || 128.1888,
      startTime: logData.startTime || this.getTimestamp(),
      endTime: logData.endTime || this.getTimestamp(),
      timestamp: this.getTimestamp(),
      verifiedBy: logData.verifiedBy || '-',
      verifiedAt: logData.verifiedAt || null,
      remarks: logData.remarks || 'Laporan hasil pengerjaan pemeliharaan rutin di lapangan.',
      beforePhoto: await this.uploadToR2(logData.beforePhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Rumput</text></svg>", 'before.jpg'),
      afterPhoto: await this.uploadToR2(logData.afterPhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai Dipotong</text></svg>", 'after.jpg')
    };

    await this.putToStore(db, 'workLogs', newLog);

    // 1. Update segment status to waiting_approval
    if (newLog.segmentId) {
      await this.updateSegment(newLog.segmentId, {
        status: 'waiting_approval',
        lastUpdate: this.getTimestamp()
      });
    }

    // 2. Update associated task status to waiting_approval
    if (newLog.taskId) {
      const task = await this.getFromStore(db, 'tasks', newLog.taskId);
      if (task) {
        task.status = 'waiting_approval';
        await this.putToStore(db, 'tasks', task);
      }
    }

    await this.addAuditLog("Submit Log Lapangan", `Laporan pengerjaan [${newId}] disubmit oleh ${teamName}`, "Mandor/Regu");
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_SUBMITTED', newLog);
    }
    return newLog;
  }

  async approveWorkLog(id, verifiedBy = "Ir. Hendra Saputra, ST (Pengawas Lapangan)") {
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);
    if (!log) return null;

    log.status = 'approved';
    log.verifiedBy = verifiedBy;
    log.verifiedAt = this.getTimestamp();

    await this.putToStore(db, 'workLogs', log);

    // 1. Update segment status and photos
    if (log.segmentId) {
      await this.updateSegment(log.segmentId, {
        status: 'approved',
        beforePhoto: log.beforePhoto,
        afterPhoto: log.afterPhoto,
        lastUpdate: this.getTimestamp()
      });
    }

    // 2. Update associated task status to approved
    if (log.taskId) {
      const task = await this.getFromStore(db, 'tasks', log.taskId);
      if (task) {
        task.status = 'approved';
        task.completedDate = this.getTimestamp().split(' ')[0];
        await this.putToStore(db, 'tasks', task);
      }
    }

    // 3. Update team's completedKm
    if (log.teamId) {
      const team = await this.getFromStore(db, 'teams', log.teamId);
      if (team) {
        const addedKm = (Number(log.distanceMeters) || 0) / 1000;
        team.completedKm = Number(((team.completedKm || 0) + addedKm).toFixed(3));
        await this.putToStore(db, 'teams', team);
      }
    }

    await this.addAuditLog("Validasi QA/QC", `Menyetujui log pekerjaan [${id}] - Tervalidasi QA/QC`, verifiedBy);
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_APPROVED', log);
    }
    return log;
  }

  async rejectWorkLog(id, reason = "Pekerjaan kurang rapi", verifier = "Pengawas Lapangan") {
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);
    if (!log) return null;

    log.status = 'rejected';
    log.verifiedBy = verifier;
    log.verifiedAt = this.getTimestamp();
    log.remarks = `${log.remarks || ''} [DITOLAK: ${reason}]`;

    await this.putToStore(db, 'workLogs', log);

    // 1. Return segment to in_progress so team can rework
    if (log.segmentId) {
      await this.updateSegment(log.segmentId, {
        status: 'in_progress',
        lastUpdate: this.getTimestamp()
      });
    }

    // 2. Return associated task to in_progress
    if (log.taskId) {
      const task = await this.getFromStore(db, 'tasks', log.taskId);
      if (task) {
        task.status = 'in_progress';
        await this.putToStore(db, 'tasks', task);
      }
    }

    await this.addAuditLog("Tolak Log Lapangan", `Menolak log [${id}]: ${reason}`, verifier);
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_REJECTED', log);
    }
    return log;
  }

  // =========================================================================
  // MAP TILES INDEXEDDB CACHE ENGINE (MAX 300 MB)
  // =========================================================================

  async getTileBlob(url) {
    const db = await this.getDB();
    const record = await this.getFromStore(db, 'mapTiles', url);
    if (record) {
      // Update access time for LRU
      record.accessedAt = Date.now();
      await this.putToStore(db, 'mapTiles', record);
      return record.blob;
    }
    return null;
  }

  async saveTileBlob(url, blob) {
    const db = await this.getDB();
    const record = {
      url,
      blob,
      size: blob.size,
      contentType: blob.type || 'image/png',
      timestamp: Date.now(),
      accessedAt: Date.now()
    };
    await this.putToStore(db, 'mapTiles', record);
    await this.pruneMapTilesIfExceeded(db);
    return record;
  }

  async pruneMapTilesIfExceeded(db, maxBytes = MAX_TILE_CACHE_BYTES) {
    try {
      const allTiles = await this.getAllFromStore(db, 'mapTiles');
      let totalSize = allTiles.reduce((acc, t) => acc + (t.size || 0), 0);

      if (totalSize > maxBytes) {
        console.log(`🧹 Cache Tile IndexedDB (${(totalSize / 1024 / 1024).toFixed(1)}MB) melebihi batas 300MB. Membersihkan tile terlama...`);
        // Sort by least recently accessed
        allTiles.sort((a, b) => (a.accessedAt || a.timestamp) - (b.accessedAt || b.timestamp));

        const targetSize = maxBytes * 0.85; // Prune to 255MB
        const tx = db.transaction('mapTiles', 'readwrite');
        const store = tx.objectStore('mapTiles');

        for (const tile of allTiles) {
          if (totalSize <= targetSize) break;
          store.delete(tile.url);
          totalSize -= (tile.size || 0);
        }
      }
    } catch (e) {
      console.warn('Prune tiles IndexedDB error:', e);
    }
  }

  async getMapTilesCacheStats() {
    const db = await this.getDB();
    const allTiles = await this.getAllFromStore(db, 'mapTiles');
    const totalBytes = allTiles.reduce((acc, t) => acc + (t.size || 0), 0);
    return {
      count: allTiles.length,
      totalBytes,
      totalMB: (totalBytes / (1024 * 1024)).toFixed(2),
      maxMB: 300
    };
  }

  // =========================================================================
  // ENTITY 6: MANAJEMEN AKUN & USER RBAC (USERS CRUD)
  // =========================================================================

  async getUsers() {
    const db = await this.getDB();
    const users = await this.getAllFromStore(db, 'users');
    if (users.length === 0 && DEFAULT_INITIAL_DATA.users) {
      for (const u of DEFAULT_INITIAL_DATA.users) {
        await this.putToStore(db, 'users', u);
      }
      return DEFAULT_INITIAL_DATA.users;
    }
    return users.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }

  async getUserById(id) {
    const db = await this.getDB();
    return await this.getFromStore(db, 'users', id);
  }

  async getUserByUsername(username) {
    const users = await this.getUsers();
    return users.find(u => u.username.toLowerCase() === (username || '').toLowerCase().trim()) || null;
  }

  async createUser(userData) {
    const db = await this.getDB();
    const users = await this.getUsers();

    // Check existing username
    const existing = users.find(u => u.username.toLowerCase() === (userData.username || '').toLowerCase().trim());
    if (existing) {
      throw new Error(`Username "${userData.username}" sudah digunakan oleh akun lain!`);
    }

    const nextId = `USR-${String(users.length + 1).padStart(3, '0')}`;
    const roleLabels = {
      super_admin: 'Super Admin',
      admin: 'Admin Operasional',
      pengawas: 'Pengawas Lapangan',
      pimpinan: 'Kepala Dinas (Pimpinan)'
    };
    const roleAvatars = {
      super_admin: '👑',
      admin: '🛡️',
      pengawas: '👷',
      pimpinan: '🏛️'
    };

    const newUser = {
      id: nextId,
      username: userData.username.trim().toLowerCase(),
      name: userData.name.trim(),
      role: userData.role || 'pengawas',
      roleLabel: roleLabels[userData.role] || 'Pengawas Lapangan',
      email: userData.email ? userData.email.trim() : `${userData.username}@berem.ambon.go.id`,
      phone: userData.phone ? userData.phone.trim() : '-',
      status: userData.status !== undefined ? userData.status : 'active',
      avatar: roleAvatars[userData.role] || '👤',
      department: userData.department ? userData.department.trim() : 'Dinas PUPR Kota Ambon',
      password: userData.password || 'berem123',
      createdAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
      lastLogin: '-'
    };

    await this.putToStore(db, 'users', newUser);
    await this.addAuditLog("Pendaftaran Pengguna Baru", `Akun ${newUser.name} (${newUser.username} - ${newUser.roleLabel}) berhasil dibuat`, this.getCurrentUser()?.name || "Super Admin");
    this.notifyChange();
    return newUser;
  }

  async updateUser(id, userData) {
    const db = await this.getDB();
    const existing = await this.getUserById(id);
    if (!existing) throw new Error(`Pengguna dengan ID ${id} tidak ditemukan!`);

    const roleLabels = {
      super_admin: 'Super Admin',
      admin: 'Admin Operasional',
      pengawas: 'Pengawas Lapangan',
      pimpinan: 'Kepala Dinas (Pimpinan)'
    };
    const roleAvatars = {
      super_admin: '👑',
      admin: '🛡️',
      pengawas: '👷',
      pimpinan: '🏛️'
    };

    const updated = {
      ...existing,
      ...userData,
      id,
      roleLabel: roleLabels[userData.role || existing.role] || existing.roleLabel,
      avatar: roleAvatars[userData.role || existing.role] || existing.avatar,
      updatedAt: new Date().toISOString().replace('T', ' ').substring(0, 19)
    };

    await this.putToStore(db, 'users', updated);
    await this.addAuditLog("Pembaruan Data Akun", `Data profil/peran akun ${updated.username} (${updated.roleLabel}) telah diperbarui`, this.getCurrentUser()?.name || "Super Admin");
    this.notifyChange();

    // If current logged in user is the one updated, sync session
    const current = this.getCurrentUser();
    if (current && (current.id === id || current.username === updated.username)) {
      this.setCurrentUser(updated);
    }

    return updated;
  }

  async deleteUser(id) {
    const db = await this.getDB();
    const existing = await this.getUserById(id);
    if (!existing) return false;

    // Prevent deleting the primary superadmin account
    if (existing.username === 'superadmin' || existing.id === 'USR-001') {
      throw new Error("Akun Super Administrator Utama (USR-001) tidak dapat dihapus!");
    }

    await this.deleteFromStore(db, 'users', id);
    await this.addAuditLog("Penghapusan Akun Pengguna", `Akun ${existing.name} (${existing.username}) telah dihapus dari sistem`, this.getCurrentUser()?.name || "Super Admin");
    this.notifyChange();
    return true;
  }

  async resetUserPassword(id, newPassword = 'password123') {
    return await this.updateUser(id, { password: newPassword });
  }

  getCurrentUser() {
    try {
      if (typeof window !== 'undefined') {
        const stored = sessionStorage.getItem('berem_gis_user');
        if (stored) return JSON.parse(stored);
      }
    } catch (e) { /* ignore */ }

    // Fallback default: Super Administrator
    return DEFAULT_INITIAL_DATA.users[0];
  }

  setCurrentUser(user) {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('berem_gis_user', JSON.stringify(user));
        window.dispatchEvent(new CustomEvent('berem:user-changed', { detail: user }));
      }
    } catch (e) { /* ignore */ }
  }

}

export const api = new BeremEnterpriseAPI();
