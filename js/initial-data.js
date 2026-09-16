/**
 * initial-data.js - Master Geodatabase & Offline Fallback Seed for Command Center Berem
 * Contains 10 road coordinate segments for Kota Ambon, teams, tasks, logs, settings, and users.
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
        "issuedBy": "Kadis DLHP",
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
          "gpsLat": -3.658,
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
          "gpsLng": 128.19,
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
          "gpsLat": -3.657,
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
        "issuedBy": "Kadis DLHP",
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
          "gpsLng": 128.189,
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
          "gpsLat": -3.654,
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
          "gpsLat": -3.653,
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
      "gpsLat": -3.658,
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
      "gpsLng": 128.19,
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
      "gpsLat": -3.657,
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
      "gpsLng": 128.189,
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
      "gpsLat": -3.654,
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
      "gpsLat": -3.653,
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
      "action": "Inisialisasi Sistem & Ledger",
      "category": "SISTEM",
      "operator": "Super Administrator (Pusat Kendali)",
      "userId": "USR-001",
      "username": "superadmin",
      "actorName": "Super Administrator (Pusat Kendali)",
      "userRole": "super_admin",
      "roleLabel": "Super Admin",
      "avatar": "👑",
      "details": "Basis data operasional geodatabase jalan Kota Ambon diinisialisasi dengan enkripsi ledger aktif.",
      "forensicHash": "0x7F89B201",
      "timestamp": "2026-08-25 08:00:00"
    },
    {
      "id": "AUD-002",
      "action": "Sinkronisasi Master Geodatabase",
      "category": "RUAS_JALAN",
      "operator": "Benhard (Super Admin)",
      "userId": "USR-002",
      "username": "benhard",
      "actorName": "Benhard (Super Admin)",
      "userRole": "super_admin",
      "roleLabel": "Super Admin",
      "avatar": "👑",
      "details": "Sinkronisasi 20 segmen jalan protokol & kolektor Kota Ambon dengan koordinat OSRM.",
      "forensicHash": "0x4C1A8E90",
      "timestamp": "2026-08-28 09:15:22"
    },
    {
      "id": "AUD-003",
      "action": "Penerbitan SPK Penugasan",
      "category": "PENUGASAN",
      "operator": "Ir. Hendra Saputra, ST (Dispatcher)",
      "userId": "USR-003",
      "username": "hendra_ops",
      "actorName": "Ir. Hendra Saputra, ST (Dispatcher)",
      "userRole": "admin",
      "roleLabel": "Admin Operasional",
      "avatar": "🛡️",
      "details": "Menerbitkan penugasan [TSK-001] (Pembersihan Drainase & Bahu Jalan) kepada Regu Pattimura.",
      "forensicHash": "0x2B93D405",
      "timestamp": "2026-09-02 08:30:10"
    },
    {
      "id": "AUD-004",
      "action": "Validasi QA/QC Lapangan",
      "category": "QA_QC",
      "operator": "Ir. Hendra Saputra, ST (Dispatcher)",
      "userId": "USR-003",
      "username": "hendra_ops",
      "actorName": "Ir. Hendra Saputra, ST (Dispatcher)",
      "userRole": "admin",
      "roleLabel": "Admin Operasional",
      "avatar": "🛡️",
      "details": "Menyetujui log pengerjaan [LOG-001] ruas Jl. Jenderal Sudirman (1,450 meter tuntas).",
      "forensicHash": "0x8E12F6C9",
      "timestamp": "2026-09-02 14:10:45"
    },
    {
      "id": "AUD-005",
      "action": "Alokasi Armada & Pembaruan Regu",
      "category": "TIM_LAPANGAN",
      "operator": "Ir. Hendra Saputra, ST (Dispatcher)",
      "userId": "USR-003",
      "username": "hendra_ops",
      "actorName": "Ir. Hendra Saputra, ST (Dispatcher)",
      "userRole": "admin",
      "roleLabel": "Admin Operasional",
      "avatar": "🛡️",
      "details": "Memperbarui regu [TM-001] Regu Pattimura: status operasional beralih ke Siaga Cepat.",
      "forensicHash": "0x3D7A19F4",
      "timestamp": "2026-09-03 11:20:00"
    }
  ],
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
      "department": "Bidang Tata Lingkungan DLHP",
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
      "email": "bendhard16@gmail.com",
      "phone": "-",
      "status": "active",
      "avatar": "👑",
      "department": "Bidang Tata Lingkungan DLHP",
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
      "email": "wiwinailiaparwak@gmail.com",
      "phone": "0812-4411-0003",
      "status": "active",
      "avatar": "👷",
      "department": "Bidang Tata Lingkungan DLHP",
      "createdAt": "2026-08-10 08:00:00",
      "lastLogin": "2026-09-08 08:00:00",
      "passwordHash": "c73bcc686d18999c8ab403081b93f02dd63d0a55b78b754e3f3227d50d687785"
    },
    {
      "id": "USR-004",
      "username": "pimpinan",
      "name": "Kepala Dinas DLHP",
      "role": "pimpinan",
      "roleLabel": "Pimpinan Eksekutif",
      "email": "pimpinan@berem.ambon.go.id",
      "phone": "0811-4400-0004",
      "status": "active",
      "avatar": "🏛️",
      "department": "Dinas Lingkungan Hidup dan Persampahan (DLHP)",
      "createdAt": "2026-08-01 08:00:00",
      "lastLogin": "",
      "passwordHash": "c73bcc686d18999c8ab403081b93f02dd63d0a55b78b754e3f3227d50d687785"
    }
  ]
};
