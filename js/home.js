import { apiFetch } from './api.js';

export async function renderHomePage(container) {
  const [wRes, aRes] = await Promise.all([
    apiFetch('/api/welcome'),
    apiFetch('/api/announcements')
  ]);

  const w = wRes.ok && wRes.data.welcome ? wRes.data.welcome : {};
  const list = aRes.ok ? (aRes.data.announcements || []) : [];

  container.innerHTML = `
    <section class="card">
      <h2 style="margin-top:0;">${w.hero_title || '亞東醫院藥學部｜課程簽到與學習歷程系統'}</h2>
      <div style="color:var(--muted); margin-bottom:12px;">${w.hero_subtitle || ''}</div>
      <div style="background:#f8fafc; padding:12px; border-radius:8px; white-space:pre-line;">${w.announcement_text || '目前無公告'}</div>
      <h3 style="margin:18px 0 8px;">最新公告</h3>
      <div>
        ${list.length
          ? list.map((a) => `
              <div style="border:1px solid var(--border); border-radius:8px; padding:10px 12px; margin-bottom:8px;">
                <div style="font-size:0.8rem; color:var(--muted);">${a.created_at || ''}｜${a.created_by_name || '藥學教育組'}</div>
                <div style="font-weight:700; margin:4px 0;">${a.title}</div>
                <div style="white-space:pre-line; font-size:0.9rem;">${a.content}</div>
              </div>
            `).join('')
          : '<p style="color:var(--muted);">目前尚無公告</p>'}
      </div>
    </section>
  `;
}
