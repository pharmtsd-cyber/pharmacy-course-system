import { apiFetch } from './api.js';
import { API_BASE } from './config.js';

function resolveFileUrl(key) {
  if (!key) return '';
  if (/^https?:\/\//i.test(key)) return key;
  return `${API_BASE}/api/files/${encodeURIComponent(key)}`;
}

export async function renderHomePage(container, { user }) {
  const isAdmin = Boolean(user && (user.is_edu_admin || user.is_sys_admin));

  const [wRes, aRes] = await Promise.all([
    apiFetch('/api/welcome'),
    apiFetch('/api/announcements')
  ]);

  const w = wRes.ok && wRes.data.welcome ? wRes.data.welcome : {};
  const list = aRes.ok ? (aRes.data.announcements || []) : [];

  container.innerHTML = `
    <section class="card">
      ${w.banner_r2_key ? `<img src="${resolveFileUrl(w.banner_r2_key)}" alt="橫幅" style="width:100%; max-height:240px; object-fit:cover; border-radius:10px; margin-bottom:12px;" />` : ''}
      <h2 style="margin-top:0;">${w.hero_title || '亞東醫院藥學部｜課程簽到與學習歷程系統'}</h2>
      <div style="color:var(--muted); margin-bottom:12px;">${w.hero_subtitle || ''}</div>
      <div style="background:#f8fafc; padding:12px; border-radius:8px; white-space:pre-line;">${w.announcement_text || '目前無公告'}</div>
    </section>

    ${isAdmin ? `
    <section class="card">
      <h3 style="margin-top:0;">發布新公告（教育組）</h3>
      <form id="ann-form">
        <div class="form-group">
          <label for="ann-title">公告標題 *</label>
          <input id="ann-title" type="text" required placeholder="輸入公告標題" />
        </div>
        <div class="form-group">
          <label for="ann-content">公告內容 *</label>
          <textarea id="ann-content" rows="3" required placeholder="輸入公告內容"></textarea>
        </div>
        <div class="form-group">
          <label for="ann-image">附圖（選填，將上傳至 R2）</label>
          <input id="ann-image" type="file" accept="image/*" />
        </div>
        <button type="submit" class="btn btn-sm">發布公告</button>
        <div id="ann-msg" class="msg"></div>
      </form>
    </section>
    ` : ''}

    <section class="card">
      <h3 style="margin-top:0;">最新公告</h3>
      <div id="ann-list">
        ${list.length
          ? list.map((a) => `
              <div style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                  <div style="font-size:0.8rem; color:var(--muted);">${a.created_at || ''}｜${a.created_by_name || '藥學教育組'}</div>
                  ${isAdmin ? `<button type="button" class="btn btn-sm btn-danger" data-del-ann="${a.announcement_id}">刪除</button>` : ''}
                </div>
                <div style="font-weight:700; font-size:1.02rem; margin:6px 0;">${a.title}</div>
                <div style="white-space:pre-line; font-size:0.9rem;">${a.content}</div>
                ${a.image_r2_key ? `<img src="${resolveFileUrl(a.image_r2_key)}" alt="公告附圖" style="max-width:100%; max-height:320px; border-radius:8px; margin-top:8px;" />` : ''}
              </div>
            `).join('')
          : '<p style="color:var(--muted);">目前尚無公告</p>'}
      </div>
    </section>
  `;

  if (isAdmin) {
    document.getElementById('ann-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('ann-msg');
      msg.className = 'msg';
      msg.textContent = '處理中...';

      let image_r2_key = '';
      const fileInput = document.getElementById('ann-image');
      if (fileInput?.files?.length) {
        const fd = new FormData();
        fd.append('file', fileInput.files[0]);
        const upRes = await apiFetch('/api/admin/upload-image', { method: 'POST', body: fd });
        if (!upRes.ok) {
          msg.className = 'msg err';
          msg.textContent = upRes.data.error || '圖片上傳失敗';
          return;
        }
        image_r2_key = upRes.data.key || '';
      }

      const res = await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('ann-title').value.trim(),
          content: document.getElementById('ann-content').value.trim(),
          image_r2_key
        })
      });

      if (!res.ok) {
        msg.className = 'msg err';
        msg.textContent = res.data.error || '發布失敗';
        return;
      }
      renderHomePage(container, { user });
    });

    container.querySelectorAll('[data-del-ann]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('確定要刪除此公告嗎？')) return;
        const res = await apiFetch(`/api/admin/announcements/${encodeURIComponent(btn.dataset.delAnn)}`, {
          method: 'DELETE'
        });
        if (res.ok) renderHomePage(container, { user });
      });
    });
  }
}
