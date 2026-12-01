export const API_BASE = 'https://femh-course-api.femhpwise.com';

const NAV_ITEMS = [
  { key: 'home', label: '🏠 歡迎首頁', href: 'index.html', adminOnly: false },
  { key: 'courses', label: '📅 課程與行事曆', href: 'courses.html', adminOnly: false },
  { key: 'checkin', label: '✅ 課程簽到', href: 'checkin.html', adminOnly: false },
  { key: 'stats', label: '📊 達成率統計', href: 'stats.html', adminOnly: false },
  { key: 'admin', label: '🛠️ 教育組管理', href: 'admin-qr.html', adminOnly: true }
];

export function getToken() {
  return localStorage.getItem('femh_course_token') || '';
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem('femh_course_user') || 'null');
  } catch {
    return null;
  }
}

export function saveAuth(token, user) {
  localStorage.setItem('femh_course_token', token);
  localStorage.setItem('femh_course_user', JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem('femh_course_token');
  localStorage.removeItem('femh_course_user');
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {})
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    clearAuth();
  }
  return { ok: res.ok && data.ok !== false, status: res.status, data };
}

export function fileUrl(r2Key) {
  if (!r2Key) return '';
  return `${API_BASE}/api/files/${encodeURIComponent(r2Key)}`;
}

// 注入桌面左側欄 + 手機單欄分頁切換 + 非首頁「回上一層 / 回到首頁」
export function renderLayout(activePage) {
  const user = getUser();
  const isHome = activePage === 'home';

  if (!document.getElementById('rwd-layout-style')) {
    const style = document.createElement('style');
    style.id = 'rwd-layout-style';
    style.textContent = `
      :root {
        --primary: #0f6cbd;
        --primary-dark: #0a4f8c;
        --bg: #f4f7fb;
        --card: #ffffff;
        --text: #1f2937;
        --muted: #6b7280;
        --border: #e5e7eb;
        --success: #16a34a;
        --danger: #dc2626;
        --sidebar-w: 230px;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif;
        background: var(--bg);
        color: var(--text);
      }
      .app-shell {
        display: flex;
        min-height: 100vh;
      }
      /* 桌面版：左側固定選單欄 */
      .sidebar {
        width: var(--sidebar-w);
        flex-shrink: 0;
        background: #0b3d6b;
        color: #fff;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 18px 12px;
        position: sticky;
        top: 0;
        height: 100vh;
      }
      .sidebar-brand {
        font-size: 1rem;
        font-weight: 700;
        padding: 6px 10px 16px;
        border-bottom: 1px solid rgba(255,255,255,0.15);
        margin-bottom: 12px;
        line-height: 1.4;
      }
      .sidebar-nav {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .sidebar-link {
        display: block;
        color: rgba(255,255,255,0.85);
        text-decoration: none;
        padding: 10px 12px;
        border-radius: 8px;
        font-size: 0.95rem;
        transition: background 0.15s;
      }
      .sidebar-link:hover, .sidebar-link.active {
        background: var(--primary);
        color: #fff;
        font-weight: 600;
      }
      .sidebar-footer {
        border-top: 1px solid rgba(255,255,255,0.15);
        padding-top: 12px;
        font-size: 0.85rem;
      }
      .btn-logout {
        margin-top: 8px;
        width: 100%;
        padding: 7px 10px;
        border-radius: 6px;
        border: 1px solid rgba(255,255,255,0.5);
        background: transparent;
        color: #fff;
        cursor: pointer;
        font-size: 0.85rem;
      }
      .btn-logout:hover { background: rgba(255,255,255,0.15); }

      /* 手機版單欄選單列（預設桌面隱藏） */
      .mobile-topbar {
        display: none;
      }
      .main-area {
        flex: 1;
        min-width: 0;
        padding: 20px 24px;
      }
      .subpage-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 14px;
      }
      .nav-action-btn {
        background: #fff;
        color: var(--text);
        border: 1px solid var(--border);
        padding: 6px 12px;
        border-radius: 8px;
        font-size: 0.88rem;
        font-weight: 600;
        cursor: pointer;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .nav-action-btn:hover { background: #f1f5f9; }

      /* 手機版：改為單欄上方分頁選擇器，隱藏左側欄 */
      @media (max-width: 768px) {
        .app-shell { flex-direction: column; }
        .sidebar { display: none; }
        .mobile-topbar {
          display: flex;
          flex-direction: column;
          gap: 8px;
          background: #0b3d6b;
          color: #fff;
          padding: 12px 14px;
          position: sticky;
          top: 0;
          z-index: 30;
        }
        .mobile-header-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 0.92rem;
          font-weight: 700;
        }
        .mobile-page-select {
          width: 100%;
          padding: 9px 12px;
          border-radius: 8px;
          border: none;
          font-size: 0.95rem;
          font-weight: 600;
          background: #fff;
          color: var(--text);
        }
        .main-area { padding: 14px 12px; }
      }
    `;
    document.head.appendChild(style);
  }

  const allowedItems = NAV_ITEMS.filter((item) => !item.adminOnly || (user && user.is_edu_admin));

  // 包裝既有 body 內容進入 .main-area
  let shell = document.getElementById('app-shell');
  if (!shell) {
    const existingChildren = Array.from(document.body.childNodes);
    shell = document.createElement('div');
    shell.id = 'app-shell';
    shell.className = 'app-shell';

    const sidebarHtml = user ? `
      <aside class="sidebar">
        <div>
          <div class="sidebar-brand">💊 亞東醫院藥學部<br><span style="font-size:0.8rem; opacity:0.8;">課程簽到與學習歷程</span></div>
          <nav class="sidebar-nav">
            ${allowedItems.map((it) => `
              <a href="${it.href}" class="sidebar-link ${it.key === activePage ? 'active' : ''}">${it.label}</a>
            `).join('')}
          </nav>
        </div>
        <div class="sidebar-footer">
          <div><strong>${user.name}</strong>（${user.user_id}）</div>
          <div style="opacity:0.75; margin-top:2px;">${user.department || '藥學部'}</div>
          <button type="button" class="btn-logout" data-action="logout">登出</button>
        </div>
      </aside>
    ` : '';

    const mobileTopHtml = user ? `
      <div class="mobile-topbar">
        <div class="mobile-header-row">
          <span>💊 ${user.name}（${user.user_id}）</span>
          <button type="button" class="nav-action-btn" data-action="logout" style="padding:4px 8px; font-size:0.78rem;">登出</button>
        </div>
        <select id="mobile-page-select" class="mobile-page-select" aria-label="選擇分頁">
          ${allowedItems.map((it) => `
            <option value="${it.href}" ${it.key === activePage ? 'selected' : ''}>${it.label}</option>
          `).join('')}
        </select>
      </div>
    ` : '';

    const subpageBarHtml = (!isHome && user) ? `
      <div class="subpage-bar">
        <button type="button" id="btn-go-back" class="nav-action-btn">← 回上一層</button>
        <a href="index.html" class="nav-action-btn">🏠 回到首頁</a>
      </div>
    ` : '';

    const mainArea = document.createElement('div');
    mainArea.className = 'main-area';
    mainArea.innerHTML = subpageBarHtml;

    for (const node of existingChildren) {
      if (node.id === 'navbar') continue;
      mainArea.appendChild(node);
    }

    shell.innerHTML = sidebarHtml;
    if (mobileTopHtml) {
      const mWrap = document.createElement('div');
      mWrap.innerHTML = mobileTopHtml;
      shell.prepend(mWrap.firstElementChild);
    }
    shell.appendChild(mainArea);
    document.body.innerHTML = '';
    document.body.appendChild(shell);
  }

  // 綁定手機單欄下拉切換整頁
  document.getElementById('mobile-page-select')?.addEventListener('change', (e) => {
    if (e.target.value) location.href = e.target.value;
  });

  // 綁定回上一層
  document.getElementById('btn-go-back')?.addEventListener('click', () => {
    if (history.length > 1) {
      history.back();
    } else {
      location.href = 'index.html';
    }
  });

  // 綁定登出
  document.querySelectorAll('[data-action="logout"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearAuth();
      location.href = 'index.html';
    });
  });
}
