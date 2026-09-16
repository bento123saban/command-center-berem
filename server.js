const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT || '5500', 10);
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.mjs': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm'
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let reqPath = decodeURI(req.url.split('?')[0]);

  // Local Dev Mock API Responder (eliminates 404 console errors in local testing)
  if (reqPath.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json; charset=UTF-8');
    if (reqPath === '/api/health') {
      res.writeHead(200);
      res.end(JSON.stringify({ status: 'ok', environment: 'local_development', version: '3.0.0', time: new Date().toISOString() }));
      return;
    }
    if (reqPath === '/api/events-poll') {
      res.writeHead(200);
      res.end(JSON.stringify([]));
      return;
    }
    if (reqPath === '/api/notify') {
      res.writeHead(200);
      res.end(JSON.stringify({ success: true, localDev: true, clientsNotified: 0 }));
      return;
    }
    if (reqPath === '/api/photos') {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.writeHead(200);
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#0f172a"/><text x="200" y="150" fill="#38bdf8" font-family="sans-serif" font-size="14" text-anchor="middle">BEREM LOCAL PHOTO ARCHIVE</text></svg>`);
      return;
    }
    if (reqPath.startsWith('/api/sync') || reqPath.startsWith('/api/data/')) {
      res.writeHead(200);
      res.end(JSON.stringify(req.method === 'GET' ? null : { success: true }));
      return;
    }
    res.writeHead(200);
    res.end(JSON.stringify({ success: true, localDev: true }));
    return;
  }

  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  let filePath = path.join(ROOT, reqPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
    filePath = filePath + '.html';
  }

  fs.stat(filePath, (err, stats) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found: ' + reqPath);
      return;
    }

    if (stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (readErr, fileContent) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Internal Server Error: ' + readErr.message);
        return;
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'max-age=3600'
      });
      res.end(fileContent);
    });
  });
});

function start(portToTry) {
  const srv = server.listen(portToTry, '0.0.0.0', () => {
    console.log('');
    console.log('========================================================');
    console.log('  Command Center Berem Server Running!');
    console.log('  -> Localhost:       http://localhost:' + portToTry);
    console.log('  -> Landing/Login:   http://127.0.0.1:' + portToTry + '/index.html');
    console.log('  -> Admin Dashboard: http://127.0.0.1:' + portToTry + '/admin.html');
    console.log('========================================================');
    console.log('');
  });

  srv.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log('[WARN] Port ' + portToTry + ' in use, trying ' + (portToTry + 1) + '...');
      start(portToTry + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

start(PORT);
