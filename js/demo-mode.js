/**
 * 🛠️ BEREM COMMAND CENTER — LOCAL DEV & DEMO MODE HELPER
 * 
 * Hanya aktif jika dijalankan di lingkungan lokal (localhost / 127.0.0.1 / file://)
 * atau jika query parameter ?demo=true disertakan.
 * Otomatis NONAKTIF di lingkungan hosting / produksi publik.
 */
(function () {
  const isDemoEnv = window.location.hostname === 'localhost' ||
                    window.location.hostname === '127.0.0.1' ||
                    window.location.protocol === 'file:' ||
                    window.location.hostname.endsWith('.pages.dev') ||
                    new URLSearchParams(window.location.search).has('demo');

  if (!isDemoEnv) return; // Nonaktif di private custom domains

  const DEMO_USERS = {
    admin: {
      id: 'USR-001',
      username: 'superadmin',
      name: 'Super Administrator',
      role: 'super_admin',
      roleLabel: 'Super Admin',
      avatar: '👑',
      email: 'superadmin@berem.ambon.go.id',
      token: 'demo-local-token-superadmin',
      department: 'Bidang Tata Lingkungan DLHP'
    },
    dashboard: {
      id: 'USR-004',
      username: 'pimpinan',
      name: 'Kepala Dinas DLHP',
      role: 'pimpinan',
      roleLabel: 'Pimpinan Eksekutif',
      avatar: '🏛️',
      email: 'pimpinan@berem.ambon.go.id',
      token: 'demo-local-token-pimpinan',
      department: 'Dinas Lingkungan Hidup dan Persampahan (DLHP)'
    },
    pengawas: {
      id: 'USR-003',
      name: 'winchez',
      username: 'winchez',
      role: 'pengawas',
      roleLabel: 'Pengawas Lapangan',
      avatar: '👷',
      email: 'pengawas@berem.ambon.go.id',
      token: 'demo-local-token-pengawas'
    }
  };

  window.beremDemo = {
    active: true,
    users: DEMO_USERS,
    switchTo(target) {
      if (DEMO_USERS[target]) {
        const userJson = JSON.stringify(DEMO_USERS[target]);
        sessionStorage.setItem('berem_gis_user', userJson);
        localStorage.setItem('berem_gis_session_sync', userJson);
        const isFile = window.location.protocol === 'file:';
        const pages = {
          admin: isFile ? 'admin.html' : '/admin',
          dashboard: isFile ? 'dashboard.html' : '/dashboard',
          pengawas: isFile ? 'pengawas.html' : '/pengawas'
        };
        window.location.href = pages[target] || (isFile ? 'index.html' : '/');
      }
    }
  };

  // Render floating switcher on DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('berem-demo-switcher')) return;

    const currentPath = window.location.pathname.toLowerCase();
    const currentPage = currentPath.includes('admin') ? 'admin' :
                        (currentPath.includes('dashboard') ? 'dashboard' :
                        (currentPath.includes('pengawas') ? 'pengawas' : 'index'));

    const isCollapsed = localStorage.getItem('berem_demo_collapsed') === '1';

    const container = document.createElement('div');
    container.id = 'berem-demo-switcher';
    container.style.cssText = `
      position: fixed;
      bottom: 74px;
      left: 12px;
      z-index: 999999;
      font-family: 'Inter', -apple-system, sans-serif;
      font-size: 0.72rem;
      user-select: none;
      transition: all 0.25s ease;
    `;

    container.innerHTML = `
      <div id="berem-demo-bar" style="
        background: rgba(15, 23, 42, 0.92);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 24px;
        padding: 4px 10px 4px 12px;
        display: ${isCollapsed ? 'none' : 'flex'};
        align-items: center;
        gap: 8px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5), 0 0 16px rgba(56, 189, 248, 0.2);
        color: #f8fafc;">
        <span style="font-weight: 800; color: #38bdf8; display: flex; align-items: center; gap: 4px;">
          <span>🛠️</span> <span style="letter-spacing: 0.04em;">DEMO</span>
        </span>
        <span style="width: 1px; height: 14px; background: rgba(255, 255, 255, 0.15);"></span>
        <button type="button" onclick="window.beremDemo.switchTo('admin')" style="
          background: ${currentPage === 'admin' ? 'rgba(56, 189, 248, 0.22)' : 'transparent'};
          border: ${currentPage === 'admin' ? '1px solid rgba(56, 189, 248, 0.5)' : 'none'};
          color: ${currentPage === 'admin' ? '#38bdf8' : '#cbd5e1'};
          padding: 3px 8px; border-radius: 12px; font-weight: ${currentPage === 'admin' ? '700' : '500'};
          cursor: pointer; font-size: 0.70rem; display: flex; align-items: center; gap: 4px;">
          👑 Admin
        </button>
        <button type="button" onclick="window.beremDemo.switchTo('dashboard')" style="
          background: ${currentPage === 'dashboard' ? 'rgba(56, 189, 248, 0.22)' : 'transparent'};
          border: ${currentPage === 'dashboard' ? '1px solid rgba(56, 189, 248, 0.5)' : 'none'};
          color: ${currentPage === 'dashboard' ? '#38bdf8' : '#cbd5e1'};
          padding: 3px 8px; border-radius: 12px; font-weight: ${currentPage === 'dashboard' ? '700' : '500'};
          cursor: pointer; font-size: 0.70rem; display: flex; align-items: center; gap: 4px;">
          📊 Dashboard
        </button>
        <button type="button" onclick="window.beremDemo.switchTo('pengawas')" style="
          background: ${currentPage === 'pengawas' ? 'rgba(16, 185, 129, 0.22)' : 'transparent'};
          border: ${currentPage === 'pengawas' ? '1px solid rgba(16, 185, 129, 0.5)' : 'none'};
          color: ${currentPage === 'pengawas' ? '#34d399' : '#cbd5e1'};
          padding: 3px 8px; border-radius: 12px; font-weight: ${currentPage === 'pengawas' ? '700' : '500'};
          cursor: pointer; font-size: 0.70rem; display: flex; align-items: center; gap: 4px;">
          👷 Pengawas
        </button>
        <a href="./index.html" style="
          color: #94a3b8; text-decoration: none; padding: 3px 6px; font-size: 0.70rem;">
          🏠 Landing
        </a>
        <button type="button" id="btn-collapse-demo" title="Ciutkan Menu Demo" style="
          background: rgba(255, 255, 255, 0.08); border: none; color: #94a3b8; width: 20px; height: 20px;
          border-radius: 50%; display: flex; align-items: center; justify-content: center;
          cursor: pointer; font-size: 0.75rem; margin-left: 2px;">
          ✕
        </button>
      </div>

      <button type="button" id="btn-expand-demo" title="Buka Menu Mode Demo" style="
        background: rgba(15, 23, 42, 0.90);
        backdrop-filter: blur(10px);
        border: 1px solid rgba(56, 189, 248, 0.4);
        width: 32px; height: 32px; border-radius: 10px;
        display: ${isCollapsed ? 'flex' : 'none'};
        align-items: center; justify-content: center;
        cursor: pointer; font-size: 0.95rem; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5); color: #fff;">
        🛠️
      </button>
    `;

    document.body.appendChild(container);

    const bar = document.getElementById('berem-demo-bar');
    const expandBtn = document.getElementById('btn-expand-demo');
    const collapseBtn = document.getElementById('btn-collapse-demo');

    if (collapseBtn && expandBtn && bar) {
      collapseBtn.addEventListener('click', () => {
        bar.style.display = 'none';
        expandBtn.style.display = 'flex';
        localStorage.setItem('berem_demo_collapsed', '1');
      });

      expandBtn.addEventListener('click', () => {
        expandBtn.style.display = 'none';
        bar.style.display = 'flex';
        localStorage.setItem('berem_demo_collapsed', '0');
      });
    }
  });
})();
