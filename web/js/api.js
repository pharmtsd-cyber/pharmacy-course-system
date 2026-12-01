// 請將下方網址替換為你的 Cloudflare Worker 網址（結尾不要加 /）
export const API_BASE = 'https://femh-course-api.pharm-tsd.workers.dev'; 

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
  const headers = {
    'Content-Type': 'application/json',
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

// 導覽列自動渲染（依是否為教育組顯示管理後台連結）
export function renderNavbar(activePage) {
  const user = getUser();
  const nav = document.getElementById('navbar');
  if (!nav) return;

  if (!user) {
    nav.innerHTML = `<div class="nav-brand">💊 亞東醫院藥學部｜課程簽到系統</div>`;
    return;
  }

  const adminLink = user.is_edu_admin
    ? `<a href="admin-qr.html" class="${activePage === 'admin' ? 'active' : ''}">教育組管理</a>`
    : '';

  nav.innerHTML = `
    <div class="nav-brand">💊 藥學部課程系統</div>
    <div class="nav-links">
      <a href="index.html" class="${activePage === 'home' ? 'active' : ''}">行事曆與課程</a>
      <a href="checkin.html" class="${activePage === 'checkin' ? 'active' : ''}">課程簽到</a>
      <a href="stats.html" class="${activePage === 'stats' ? 'active' : ''}">達成率統計</a>
      ${adminLink}
    </div>
    <div class="nav-user">
      <span>${user.name}（${user.user_id}）</span>
      <button id="btn-logout" class="btn-outline-sm">登出</button>
    </div>
  `;

  document.getElementById('btn-logout')?.addEventListener('click', () => {
    clearAuth();
    location.href = 'index.html';
  });
}
