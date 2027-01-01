```javascript
import { API_BASE, STORAGE_KEYS } from './config.js';

export function saveAuth(token, user) {
  localStorage.setItem(STORAGE_KEYS.token, token || '');
  localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user || null));
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEYS.token);
  localStorage.removeItem(STORAGE_KEYS.user);
  localStorage.removeItem(STORAGE_KEYS.impersonateUser);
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

export function canMaintainSystem(user) {
  if (!user) return false;
  return (
    String(user.is_admin || '').trim() === '是' ||
    String(user.department || '').trim() === '藥學教育組' ||
    Boolean(user.is_edu_admin) ||
    Boolean(user.is_sys_admin)
  );
}

export function getImpersonatedUser() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.impersonateUser) || 'null');
  } catch {
    return null;
  }
}

export function setImpersonatedUser(targetUser) {
  if (!targetUser) {
    localStorage.removeItem(STORAGE_KEYS.impersonateUser);
  } else {
    localStorage.setItem(STORAGE_KEYS.impersonateUser, JSON.stringify(targetUser));
  }
}

export function getEffectiveViewUser() {
  const realUser = getUser();
  if (!realUser) return null;
  if (!canMaintainSystem(realUser)) return realUser;
  const imp = getImpersonatedUser();
  return imp && imp.user_id ? imp : realUser;
}

export function isSidebarCollapsed() {
  return localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === '1';
}

export function setSidebarCollapsed(collapsed) {
  localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, collapsed ? '1' : '0');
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
  const resp = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers
  });
  let data = {};
  try {
    data = await resp.json();
  } catch {
    data = { ok: false, error: `HTTP ${resp.status}` };
  }
  if (resp.status === 401) clearAuth();
  return { ok: resp.ok && data.ok !== false, status: resp.status, data };
}

export function downloadExcelCsv(filename, rows = [], dateColumns = []) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(','),
    ...rows.map((r) => headers.map((h) => esc(dateColumns.includes(h) ? String(r[h] ?? '') : r[h])).join(','))
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}
