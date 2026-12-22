import { API_BASE, STORAGE_KEYS } from './config.js';

export function saveAuth(token, user) {
  localStorage.setItem(STORAGE_KEYS.token, token || '');
  localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user || null));
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEYS.token);
  localStorage.removeItem(STORAGE_KEYS.user);
}

export function getToken() {
  return localStorage.getItem(STORAGE_KEYS.token) || '';
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.user) || 'null');
  } catch {
    return null;
  }
}

export function getViewUser() {
  return getUser();
}

export function fileUrl(r2Key) {
  if (!r2Key) return '';
  if (/^https?:\/\//i.test(r2Key)) return r2Key;
  return `${API_BASE}/api/files/${encodeURIComponent(r2Key)}`;
}

export async function apiFetch(path, options = {}) {
  const url = /^https?:\/\//i.test(path) ? path : `${API_BASE}${path}`;
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json; charset=utf-8');
  }

  const token = getToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const resp = await fetch(url, { ...options, headers });
  let data = {};
  try {
    data = await resp.json();
  } catch {
    data = { ok: false, error: `HTTP ${resp.status}` };
  }

  if (resp.status === 401) {
    clearAuth();
  }

  return { ok: resp.ok && data.ok !== false, status: resp.status, data };
}

export function renderLayout(activeKey = '') {
  const user = getUser();
  const isAdmin = Boolean(user && (user.is_edu_admin || user.is_sys_admin));

  const navItems = [
    { key: 'home', label: '首頁公告', href: 'index.html', show: true },
    { key: 'courses', label: '課程行事曆', href: 'courses.html', show: Boolean(user) },
    { key: 'checkin', label: '課程簽到', href: 'checkin.html', show: Boolean(user) },
    { key: 'stats', label: '達成率統計', href: 'stats.html', show: Boolean(user) },
    { key: 'admin', label: '教育組維護', href: 'admin-qr.html', show: isAdmin },
    { key: 'sysadmin', label: '系統維護', href: 'system-admin.html', show: isAdmin }
  ];

  let navEl = document.getElementById('shared-app-nav');
  if (!navEl) {
    navEl = document.createElement('nav');
    navEl.id = 'shared-app-nav';
    navEl.className = 'app-nav';
    document.body.prepend(navEl);
  }

  const linksHtml = navItems
    .filter((item) => item.show)
    .map((item) => `<a class="app-nav-link ${item.key === activeKey ? 'active' : ''}" href="${item.href}">${item.label}</a>`)
    .join('');

  const rightHtml = user
    ? `<span style="font-size:0.86rem; color:var(--muted);">${user.name}（${user.user_id}）</span>
       <button type="button" id="btn-nav-logout" class="btn btn-sm btn-secondary">登出</button>`
    : '';

  navEl.innerHTML = `
    <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
      <a class="app-nav-brand" href="index.html">亞東醫院藥學部｜課程簽到</a>
      <div class="app-nav-links">${linksHtml}</div>
    </div>
    <div style="display:flex; align-items:center; gap:10px;">${rightHtml}</div>
  `;

  document.getElementById('btn-nav-logout')?.addEventListener('click', () => {
    clearAuth();
    location.href = 'index.html';
  });
}

export function downloadExcelCsv(filename, rows = [], dateColumns = []) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(','),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = dateColumns.includes(h) ? String(r[h] ?? '') : r[h];
          return esc(val);
        })
        .join(',')
    )
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}
