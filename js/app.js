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

function renderNav(activeKey, user) {
  const isAdmin = Boolean(user && (user.is_edu_admin || user.is_sys_admin));
  const linksHtml = Object.entries(PAGES)
    .filter(([, cfg]) => !cfg.adminOnly || isAdmin)
    .map(([key, cfg]) => `
      <a href="#${key}" class="app-nav-link ${key === activeKey ? 'active' : ''}" data-page="${key}">
        ${cfg.label}
      </a>
    `)
    .join('');

  document.getElementById('app-nav').innerHTML = `
    <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
      <a href="#home" class="app-nav-brand">亞東醫院藥學部｜課程簽到</a>
      <div class="app-nav-links">${linksHtml}</div>
    </div>
    <div style="display:flex; align-items:center; gap:10px;">
      <span style="font-size:0.86rem; color:var(--muted);">${user.name}（${user.user_id}）</span>
      <button type="button" id="btn-logout" class="btn btn-sm btn-secondary">登出</button>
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

  renderNav(targetKey, user);
  const container = document.getElementById('page-container');
  container.innerHTML = '<div class="card">載入中...</div>';

  await PAGES[targetKey].render(container, { user, navigate });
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

  // 若網址帶有 ?qr_token=xxx，自動切到簽到頁
  const params = new URLSearchParams(location.search);
  const initialPage = params.get('qr_token')
    ? 'checkin'
    : (location.hash.replace('#', '').split('?')[0] || 'home');
  navigate(initialPage);
}

init();
