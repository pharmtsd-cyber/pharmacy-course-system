import { apiFetch, getUser, saveAuth, renderLayout } from './api.js';

async function loadHomeData() {
  const [wRes, aRes] = await Promise.all([apiFetch('/api/welcome'), apiFetch('/api/announcements')]);
  if (wRes.ok && wRes.data.welcome) {
    const w = wRes.data.welcome;
    document.getElementById('hero-title').textContent = w.hero_title || '亞東醫院藥學部｜課程簽到與學習歷程系統';
    document.getElementById('hero-subtitle').textContent = w.hero_subtitle || '';
    document.getElementById('announcement-text').textContent = w.announcement_text || '目前無公告';
  }

  const list = aRes.ok ? (aRes.data.announcements || []) : [];
  document.getElementById('public-announcement-list').innerHTML = list.length
    ? list.map((a) => `
        <div style="border:1px solid var(--border); border-radius:8px; padding:10px 12px; margin-bottom:8px;">
          <div style="font-size:0.8rem; color:var(--muted);">${a.created_at || ''}｜${a.created_by_name || '藥學教育組'}</div>
          <div style="font-weight:700; margin:4px 0;">${a.title}</div>
          <div style="white-space:pre-line; font-size:0.9rem;">${a.content}</div>
        </div>
      `).join('')
    : '<p style="color:var(--muted);">目前尚無公告</p>';
}

document.getElementById('login-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      user_id: document.getElementById('user_id').value.trim(),
      password: document.getElementById('password').value
    })
  });

  if (!res.ok) {
    errEl.textContent = res.data.error || '登入失敗';
    return;
  }

  saveAuth(res.data.token, res.data.user);
  location.reload();
});

async function init() {
  const user = getUser();
  renderLayout('home');
  if (!user) {
    document.getElementById('login-section').classList.remove('hidden');
    return;
  }
  document.getElementById('home-section').classList.remove('hidden');
  await loadHomeData();
}

init();
