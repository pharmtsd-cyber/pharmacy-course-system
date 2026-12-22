import { apiFetch, getUser, saveAuth, clearAuth } from './api.js';
import { renderHomePage } from './home.js';
import { renderCoursesPage } from './courses.js';
import { renderCheckinPage } from './checkin.js';
import { renderStatsPage } from './stats.js';
import { renderAdminQrPage } from './admin-qr.js';
import { renderSystemAdminPage } from './system-admin.js';

const PAGES = {
  home: { label: '首頁公告', render: renderHomePage, adminOnly: false },
  courses: { label: '課程行事曆', render: renderCoursesPage, adminOnly: false },
  checkin: { label: '課程簽到', render: renderCheckinPage, adminOnly: false },
  stats: { label: '達成率統計', render: renderStatsPage, adminOnly: false },
  admin: { label: '教育組維護', render: renderAdminQrPage, adminOnly: true },
  sysadmin: { label: '系統維護', render: renderSystemAdminPage, adminOnly: true }
};

function renderSidebar(activeKey, user) {
  const isAdmin = Boolean(user && (user.is_edu_admin || user.is_sys_admin));
  const linksHtml = Object.entries(PAGES)
    .filter(([, cfg]) => !cfg.adminOnly || isAdmin)
    .map(([key, cfg]) => `
      <a href="#${key}" class="app-nav-link ${key === activeKey ? 'active' : ''}" data-page="${key}">
        ${cfg.label}
      </a>
    `)
    .join('');

  document.getElementById('app-sidebar').innerHTML = `
    <div>
      <a href="#home" class="app-brand">亞東醫院藥學部<br /><span style="font-size:0.82rem; font-weight:600; color:var(--muted);">課程簽到與學習歷程</span></a>
      <div class="app-nav-links">${linksHtml}</div>
    </div>
    <div class="app-user-box">
      <div style="font-weight:700; color:var(--text); margin-bottom:2px;">${user.name}</div>
      <div style="margin-bottom:8px;">員編：${user.user_id}</div>
      <button type="button" id="btn-logout" class="btn btn-sm btn-secondary" style="width:100%;">登出</button>
    </div>
  `;

  document.getElementById('btn-logout').addEventListener('click', () => {
    clearAuth();
    location.hash = '';
    location.reload();
  });
}

async function navigate(pageKey) {
  const user = getUser();
  if (!user) return;

  const isAdmin = Boolean(user.is_edu_admin || user.is_sys_admin);
  let targetKey = PAGES[pageKey] ? pageKey : 'home';
  if (PAGES[targetKey].adminOnly && !isAdmin) targetKey = 'home';

  renderSidebar(targetKey, user);
  const container = document.getElementById('page-container');
  container.innerHTML = '<div class="card">載入中...</div>';

  try {
    await PAGES[targetKey].render(container, { user, navigate });
  } catch (err) {
    container.innerHTML = `<div class="card"><p class="msg err">頁面載入發生錯誤：${err.message || err}</p></div>`;
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      user_id: document.getElementById('login-uid').value.trim(),
      password: document.getElementById('login-pwd').value
    })
  });

  if (!res.ok) {
    errEl.textContent = res.data.error || '登入失敗';
    return;
  }
  saveAuth(res.data.token, res.data.user);
  location.reload();
});

window.addEventListener('hashchange', () => {
  const key = location.hash.replace('#', '').split('?')[0];
  navigate(key);
});

function init() {
  const user = getUser();
  if (!user) {
    document.getElementById('login-view').classList.remove('hidden');
    document.getElementById('app-view').classList.add('hidden');
    return;
  }
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');

  const params = new URLSearchParams(location.search);
  const initialPage = params.get('qr_token')
    ? 'checkin'
    : (location.hash.replace('#', '').split('?')[0] || 'home');
  navigate(initialPage);
}

init();
