export const API_BASE = 'https://femh-course-api.femhpwise.com';

const NAV_ITEMS = [
  { key: 'home', label: '🏠 歡迎首頁', href: 'index.html', role: 'all' },
  { key: 'courses', label: '📅 課程與行事曆', href: 'courses.html', role: 'all' },
  { key: 'checkin', label: '✅ 課程簽到', href: 'checkin.html', role: 'all' },
  { key: 'stats', label: '📊 達成率統計', href: 'stats.html', role: 'all' },
  { key: 'admin', label: '🛠️ 教育組維護', href: 'admin-qr.html', role: 'edu' },
  { key: 'sysadmin', label: '⚙️ 系統維護', href: 'system-admin.html', role: 'sys' }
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

// 教育組左下角切換的「檢視人員視角」（未切換時等於登入者本人）
export function getViewUser() {
  const realUser = getUser();
  if (!realUser) return null;
  if (!realUser.is_edu_admin) return realUser;
  try {
    const v = JSON.parse(sessionStorage.getItem('femh_view_as_user') || 'null');
    return v && v.user_id ? v : realUser;
  } catch {
    return realUser;
  }
}

export function setViewUser(targetUser) {
  const realUser = getUser();
  if (!realUser || !realUser.is_edu_admin) return;
  if (!targetUser || targetUser.user_id === realUser.user_id) {
    sessionStorage.removeItem('femh_view_as_user');
  } else {
    sessionStorage.setItem('femh_view_as_user', JSON.stringify(targetUser));
  }
}

export function saveAuth(token, user) {
  localStorage.setItem('femh_course_token', token);
  localStorage.setItem('femh_course_user', JSON.stringify(user));
  sessionStorage.removeItem('femh_view_as_user');
}

export function clearAuth() {
  localStorage.removeItem('femh_course_token');
  localStorage.removeItem('femh_course_user');
  sessionStorage.removeItem('femh_view_as_user');
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {})
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) clearAuth();
  return { ok: res.ok && data.ok !== false, status: res.status, data };
}

export function fileUrl(r2Key) {
  if (!r2Key) return '';
  return `${API_BASE}/api/files/${encodeURIComponent(r2Key)}`;
}

export async function renderLayout(activePage) {
  const realUser = getUser();
  const activeViewUser = getViewUser();
  const isHome = activePage === 'home';

  if (!document.getElementById('rwd-layout-style')) {
    const style = document.createElement('style');
    style.id = 'rwd-layout-style';
    style.textContent = `
      :root {
        --primary: #0f6cbd; --primary-dark: #0a4f8c; --bg: #f4f7fb; --card: #ffffff;
        --text: #1f2937; --muted: #6b7280; --border: #e5e7eb; --success: #16a34a; --danger: #dc2626;
        --sidebar-w: 236px;
      }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif; background: var(--bg); color: var(--text); }
      .app-shell { display: flex; min-height: 100vh; }
      .sidebar {
        width: var(--sidebar-w); flex-shrink: 0; background: #0b3d6b; color: #fff;
        display: flex; flex-direction: column; justify-content: space-between;
        padding: 16px 12px; position: sticky; top: 0; height: 100vh;
      }
      .sidebar-brand { font-size: 0.98rem; font-weight: 700; padding: 6px 10px 14px; border-bottom: 1px solid rgba(255,255,255,0.15); margin-bottom: 10px; line-height: 1.4; }
      .sidebar-nav { display: flex; flex-direction: column; gap: 6px; }
      .sidebar-link { display: block; color: rgba(255,255,255,0.85); text-decoration: none; padding: 9px 12px; border-radius: 8px; font-size: 0.93rem; }
      .sidebar-link:hover, .sidebar-link.active { background: var(--primary); color: #fff; font-weight: 600; }
      .sidebar-footer { border-top: 1px solid rgba(255,255,255,0.15); padding-top: 10px; font-size: 0.84rem; display: flex; flex-direction: column; gap: 6px; }
      .persona-box { background: rgba(255,255,255,0.1); padding: 8px; border-radius: 8px; }
      .persona-select { width: 100%; padding: 5px 6px; border-radius: 6px; border: none; font-size: 0.82rem; color: #111827; margin-top: 4px; }
      .btn-logout { width: 100%; padding: 6px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.5); background: transparent; color: #fff; cursor: pointer; font-size: 0.82rem; }
      .mobile-topbar { display: none; }
      .main-area { flex: 1; min-width: 0; padding: 20px 24px; }
      .subpage-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
      .nav-action-btn { background: #fff; color: var(--text); border: 1px solid var(--border); padding: 6px 12px; border-radius: 8px; font-size: 0.88rem; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; }
      @media (max-width: 768px) {
        .app-shell { flex-direction: column; }
        .sidebar { display: none; }
        .mobile-topbar { display: flex; flex-direction: column; gap: 8px; background: #0b3d6b; color: #fff; padding: 12px 14px; position: sticky; top: 0; z-index: 30; }
        .mobile-header-row { display: flex; justify-content: space-between; align-items: center; font-size: 0.9rem; font-weight: 700; }
        .mobile-page-select { width: 100%; padding: 9px 12px; border-radius: 8px; border: none; font-size: 0.95rem; font-weight: 600; background: #fff; color: var(--text); }
        .main-area { padding: 14px 12px; }
      }
    `;
    document.head.appendChild(style);
  }

  const allowedItems = NAV_ITEMS.filter((item) => !item.adminOnly || (realUser && realUser.is_edu_admin));

  if (!document.getElementById('app-shell')) {
    const existingChildren = Array.from(document.body.childNodes);
    const shell = document.createElement('div');
    shell.id = 'app-shell';
    shell.className = 'app-shell';

    const personaHtml = realUser?.is_edu_admin ? `
      <div class="persona-box">
        <div style="font-size:0.78rem; opacity:0.85;">切換檢視人員視角：</div>
        <select id="sidebar-persona-select" class="persona-select">
          <option value="${realUser.user_id}">${realUser.user_id}｜${realUser.name}（本人）</option>
        </select>
      </div>
    ` : '';

    const sidebarHtml = realUser ? `
      <aside class="sidebar">
        <div>
          <div class="sidebar-brand">💊 亞東醫院藥學部<br><span style="font-size:0.78rem; opacity:0.8;">課程簽到與學習歷程</span></div>
          <nav class="sidebar-nav">
            ${allowedItems.map((it) => `<a href="${it.href}" class="sidebar-link ${it.key === activePage ? 'active' : ''}">${it.label}</a>`).join('')}
          </nav>
        </div>
        <div class="sidebar-footer">
          ${personaHtml}
          <div><strong>${activeViewUser.name}</strong>（${activeViewUser.user_id}）</div>
          <div style="opacity:0.75;">${activeViewUser.department || '藥學部'}</div>
          <button type="button" class="btn-logout" data-action="logout">登出</button>
        </div>
      </aside>
    ` : '';

    const mobileTopHtml = realUser ? `
      <div class="mobile-topbar">
        <div class="mobile-header-row">
          <span>💊 ${activeViewUser.name}（${activeViewUser.user_id}）</span>
          <button type="button" class="nav-action-btn" data-action="logout" style="padding:4px 8px; font-size:0.78rem;">登出</button>
        </div>
        <select id="mobile-page-select" class="mobile-page-select">
          ${allowedItems.map((it) => `<option value="${it.href}" ${it.key === activePage ? 'selected' : ''}>${it.label}</option>`).join('')}
        </select>
      </div>
    ` : '';

    const subpageBarHtml = (!isHome && realUser) ? `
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

    if (mobileTopHtml) {
      const mWrap = document.createElement('div');
      mWrap.innerHTML = mobileTopHtml;
      shell.appendChild(mWrap.firstElementChild);
    }
    if (sidebarHtml) {
      const sWrap = document.createElement('div');
      sWrap.innerHTML = sidebarHtml;
      shell.appendChild(sWrap.firstElementChild);
    }
    shell.appendChild(mainArea);
    document.body.innerHTML = '';
    document.body.appendChild(shell);
  }

  // 載入教育組左下角人員視角清單
  if (realUser?.is_edu_admin) {
    const pSel = document.getElementById('sidebar-persona-select');
    if (pSel) {
      const uRes = await apiFetch('/api/admin/users');
      if (uRes.ok && Array.isArray(uRes.data.users)) {
        const users = uRes.data.users;
        pSel.innerHTML = users.map((u) =>
          `<option value="${u.user_id}" ${u.user_id === activeViewUser.user_id ? 'selected' : ''}>${u.user_id}｜${u.name}</option>`
        ).join('');
        pSel.addEventListener('change', () => {
          const picked = users.find((u) => u.user_id === pSel.value);
          setViewUser(picked || null);
          location.reload();
        });
      }
    }
  }

  document.getElementById('mobile-page-select')?.addEventListener('change', (e) => {
    if (e.target.value) location.href = e.target.value;
  });

  document.getElementById('btn-go-back')?.addEventListener('click', () => {
    if (history.length > 1) history.back();
    else location.href = 'index.html';
  });

  document.querySelectorAll('[data-action="logout"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearAuth();
      location.href = 'index.html';
    });
  });

  const canAccessSysAdmin = Boolean(
    realUser && (realUser.is_sys_admin || realUser.is_edu_admin || realUser.department === '藥學教育組')
  );
  
  const allowedItems = NAV_ITEMS.filter((item) => {
    if (item.role === 'edu') return Boolean(realUser && realUser.is_edu_admin);
    if (item.role === 'sys') return canAccessSysAdmin;
    return true;
  });
  
}
