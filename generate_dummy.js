const fs = require('fs');
let code = fs.readFileSync('js/api.js', 'utf8');

const newData = {
  segments: [
    {
      id: 'SEG-001',
      name: 'Ruas Jembatan Merah Putih (Koridor Bahu Jalan)',
      roadName: 'Koridor Utama Jembatan Merah Putih',
      staStart: 'STA 00+000',
      staEnd: 'STA 00+097',
      lengthMeter: 97,
      lengthKm: 0.097,
      status: 'approved',
      category: 'Potong Rumput',
      teamId: 'TEAM-001',
      assignedTo: 'Regu Merah Putih',
      supervisor: 'Ir. Hendra Saputra, ST',
      lastUpdate: '2026-08-25 11:00:00',
      coordinates: [[-3.659896, 128.189226], [-3.659718, 128.188805], [-3.659715, 128.188799], [-3.659592, 128.188843], [-3.659497, 128.188896], [-3.659371, 128.188987], [-3.659359, 128.188999]],
      waypoints: [[-3.659896, 128.189226], [-3.659592, 128.188843], [-3.659359, 128.188999]],
      waypointNodes: [
        { no: 1, lat: -3.659896, lng: 128.189226, label: 'Titik Awal', isStart: true },
        { no: 2, lat: -3.659592, lng: 128.188843, label: 'Titik Penanda 2' },
        { no: 3, lat: -3.659359, lng: 128.188999, label: 'Titik Akhir', isEnd: true }
      ],
      beforePhoto: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Liar 40cm</text></svg>",
      afterPhoto: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Bersih Tuntas</text></svg>"
    }
  ],
  waypoints: [],
  teams: [
    { id: 'TEAM-001', name: 'Regu Merah Putih', supervisor: 'Ir. Hendra Saputra, ST', contact: '0812-4411-0001', membersCount: 8, equipment: '3x Mesin Rumput Stihl', specialization: 'Koridor Utama', status: 'active', assignedSegment: 'SEG-001', completedKm: 0.097 },
    { id: 'TEAM-002', name: 'Regu Pattimura', supervisor: 'Jacob Latuconsina, MT', contact: '0812-4411-0002', membersCount: 7, equipment: '2x Mesin Rumput', specialization: 'Bahu Jalan', status: 'active', assignedSegment: 'SEG-002', completedKm: 0.5 },
    { id: 'TEAM-003', name: 'Regu Siwalima', supervisor: 'Ahmad Hehanussa, ST', contact: '0812-4411-0003', membersCount: 6, equipment: '2x Mesin Pemotong', specialization: 'Pemangkasan Ranting', status: 'active', assignedSegment: 'SEG-005', completedKm: 1.2 },
    { id: 'TEAM-004', name: 'Regu Martha Christina', supervisor: 'Willem Titaley, S.Tr', contact: '0812-4411-0004', membersCount: 8, equipment: '3x Mesin Rumput', specialization: 'Normalisasi Drainase', status: 'active', assignedSegment: 'SEG-007', completedKm: 0.8 }
  ],
  tasks: [
    { id: 'TSK-101', segmentId: 'SEG-001', teamId: 'TEAM-001', teamName: 'Regu Merah Putih', supervisor: 'Ir. Hendra Saputra, ST', staRange: 'STA 00+000 - STA 00+097', targetLengthMeter: 97, category: 'Potong Rumput', status: 'completed', priority: 'Tinggi', assignedDate: '2026-08-25' }
  ],
  workLogs: [
    { id: 'LOG-901', taskId: 'TSK-101', segmentId: 'SEG-001', teamId: 'TEAM-001', teamName: 'Regu Merah Putih', supervisor: 'Ir. Hendra Saputra, ST', category: 'Potong Rumput', staClaim: 'STA 00+000 - STA 00+097', distanceMeters: 97, status: 'approved', gpsLat: -3.6596, gpsLng: 128.1888, startTime: '2026-08-25 08:00:00', endTime: '2026-08-25 10:30:00', timestamp: '2026-08-25 10:30:00', verifiedBy: 'Ir. Hendra', verifiedAt: '2026-08-25 11:00:00', remarks: 'Tuntas bersih.', beforePhoto: 'data:image/svg+xml;utf8,<svg></svg>', afterPhoto: 'data:image/svg+xml;utf8,<svg></svg>' }
  ],
  auditLogs: [
    { id: 'AUD-001', action: 'Inisialisasi Sistem', operator: 'System Super Admin', details: 'Database siap.', timestamp: '2026-08-25 08:00:00' }
  ]
};

const statuses = ['approved', 'in_progress', 'pending'];
const teamsArr = ['TEAM-001', 'TEAM-002', 'TEAM-003', 'TEAM-004'];
const supervisors = ['Ir. Hendra', 'Jacob Latuconsina', 'Ahmad Hehanussa', 'Willem Titaley'];

for (let i = 2; i <= 10; i++) {
  const isApproved = i % 3 === 0;
  const status = statuses[i % 3];
  const teamIdx = i % 4;
  const teamId = teamsArr[teamIdx];
  const supervisor = supervisors[teamIdx];
  const lengthM = 150 + Math.floor(Math.random() * 500);
  
  const baseLat = -3.659 + (Math.random() * 0.02 - 0.01);
  const baseLng = 128.189 + (Math.random() * 0.02 - 0.01);
  
  const coords = [];
  for(let j=0; j<5; j++) {
     coords.push([baseLat + j*0.0002, baseLng + j*0.0002]);
  }

  const segId = `SEG-00${i < 10 ? i : 10}`;
  
  newData.segments.push({
    id: segId,
    name: `Ruas Jalan Protokol ${i} (Ambon Kota)`,
    roadName: `Jl. Y. Syaranamual Poka ${i}`,
    staStart: `STA 0${i}+000`,
    staEnd: `STA 0${i}+${lengthM}`,
    lengthMeter: lengthM,
    lengthKm: Number((lengthM / 1000).toFixed(3)),
    status: status,
    category: (i % 2 === 0) ? 'Potong Rumput' : 'Pembersihan Drainase',
    teamId: teamId,
    assignedTo: `Regu ${teamId}`,
    supervisor: supervisor,
    lastUpdate: `2026-08-${20+i} 10:00:00`,
    coordinates: coords,
    waypoints: [coords[0], coords[2], coords[4]],
    waypointNodes: [
      { no: 1, lat: coords[0][0], lng: coords[0][1], label: 'Titik Awal', isStart: true },
      { no: 2, lat: coords[2][0], lng: coords[2][1], label: 'Titik Tengah' },
      { no: 3, lat: coords[4][0], lng: coords[4][1], label: 'Titik Akhir', isEnd: true }
    ],
    beforePhoto: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal ${segId}</text></svg>`,
    afterPhoto: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai ${segId}</text></svg>`
  });
  
  newData.tasks.push({
    id: `TSK-10${i}`, segmentId: segId, teamId: teamId, teamName: `Regu ${teamId}`,
    supervisor: supervisor, staRange: `STA 0${i}+000 - STA 0${i}+${lengthM}`,
    targetLengthMeter: lengthM, category: (i % 2 === 0) ? 'Potong Rumput' : 'Drainase',
    status: (status === 'approved') ? 'completed' : 'in_progress',
    priority: (i % 3 === 0) ? 'Tinggi' : 'Normal', assignedDate: `2026-08-${20+i}`
  });
}

const replacementStr = 'const DEFAULT_INITIAL_DATA = ' + JSON.stringify(newData, null, 2) + ';';
const regex = /const DEFAULT_INITIAL_DATA = \{[\s\S]*?\n\};\n/m;
code = code.replace(regex, replacementStr + '\n\n');

code = code.replace(/const DB_VERSION = 2;/, 'const DB_VERSION = 3;');

fs.writeFileSync('js/api.js', code);
