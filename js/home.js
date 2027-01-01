import { apiFetch } from './api.js';
import { API_BASE } from './config.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveFileUrl(key) {
  if (!key) return '';
  if (/^https?:\/\//i.test(key)) return key;
  return `${API_BASE}/api/files/${encodeURIComponent(key)}`;
}

async function uploadImageIfSelected(fileInput) {
  if (!fileInput || !fileInput.files || !fileInput.files.length) return null;
  const fd = new FormData();
  fd.append('file', fileInput.files[0]);
  const upRes = await apiFetch('/api/admin/upload-image', { method: 'POST', body: fd });
  if (!upRes.ok) {
    throw new Error(upRes.data?.error || '圖片上傳失敗');
  }
  return upRes.data?.key || '';
}

export async function renderHomePage(container, { realUser, canMaintain, isMobile, openAdmin, refreshDisplay }) {
  const allowEdit = Boolean(canMaintain && !isMobile);

  const [wRes, aRes] = await Promise.all([
    apiFetch('/api/welcome'),
    apiFetch('/api/announcements')
  ]);

  const w = wRes.ok && wRes.data?.welcome ? wRes.data.welcome : {};
  const list = aRes.ok ? (aRes.data?.announcements || []) : [];

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
        <div>
          <h2 style="margin:0;">${esc(w.hero_title || '亞東醫院藥學部｜課程簽到與學習歷程系統')}</h2>
          ${w.hero_subtitle ? `<div style="color:var(--muted); margin-top:4px;">${esc(w.hero_subtitle)}</div>` : ''}
        </div>
        ${allowEdit ? `<button type="button" id="btn-edit-bulletin" class="btn btn-sm btn-secondary desktop-only">編輯此區塊</button>` : ''}
      </div>

      ${w.banner_r2_key ? `<img src="${resolveFileUrl(w.banner_r2_key)}" alt="公布欄橫幅" style="width:100%; max-height:240px; object-fit:cover; border-radius:10px; margin-top:12px;" />` : ''}

      <div style="background:#f8fafc; padding:12px; border-radius:8px; white-space:pre-line; margin-top:12px;">${esc(w.announcement_text || '目前無公布欄內容')}</div>
    </section>

    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
        <h3 style="margin:0;">最新公告</h3>
        ${allowEdit ? `<button type="button" id="btn-edit-announcements" class="btn btn-sm btn-secondary desktop-only">編輯此區塊</button>` : ''}
      </div>

      <div>
        ${list.length
          ? list.map((a) => `
              <div style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px;">
                <div style="font-size:0.8rem; color:var(--muted);">${esc(a.created_at || '')}｜${esc(a.created_by_name || '藥學教育組')}</div>
                <div style="font-weight:700; font-size:1.02rem; margin:6px 0;">${esc(a.title)}</div>
                <div style="white-space:pre-line; font-size:0.9rem;">${esc(a.content)}</div>
                ${a.image_r2_key ? `<img src="${resolveFileUrl(a.image_r2_key)}" alt="公告附圖" style="max-width:100%; max-height:320px; border-radius:8px; margin-top:8px;" />` : ''}
              </div>
            `).join('')
          : '<p style="color:var(--muted);">目前尚無公告</p>'}
      </div>
    </section>
  `;

  if (allowEdit) {
    container.querySelector('#btn-edit-bulletin')?.addEventListener('click', () => {
      openAdmin(renderBulletinEditorPane, { welcome: w, realUser, refreshDisplay });
    });

    container.querySelector('#btn-edit-announcements')?.addEventListener('click', () => {
      openAdmin(renderAnnouncementsEditorPane, { realUser, refreshDisplay });
    });
  }
}

async function renderBulletinEditorPane(adminContainer, { payload, closeAdmin, refreshDisplay }) {
  const w = payload?.welcome || {};

  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="margin:0;">編輯公布欄</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      <form id="bulletin-edit-form">
        <div class="form-group">
          <label for="bf-title">主標題</label>
          <input id="bf-title" type="text" value="${esc(w.hero_title || '')}" />
        </div>
        <div class="form-group">
          <label for="bf-sub">副標題</label>
          <input id="bf-sub" type="text" value="${esc(w.hero_subtitle || '')}" />
        </div>
        <div class="form-group">
          <label for="bf-text">公布欄內容</label>
          <textarea id="bf-text" rows="5">${esc(w.announcement_text || '')}</textarea>
        </div>
        <div class="form-group">
          <label for="bf-banner">橫幅圖片</label>
          <input id="bf-banner" type="file" accept="image/*" />
        </div>
        <div style="display:flex; gap:8px;">
          <button type="submit" class="btn btn-sm btn-success">儲存</button>
          <button type="button" id="bf-cancel" class="btn btn-sm btn-secondary">取消</button>
        </div>
        <div id="bf-msg" class="msg"></div>
      </form>
    </section>
  `;

  adminContainer.querySelector('#adm-close-panel')?.addEventListener('click', closeAdmin);
  adminContainer.querySelector('#bf-cancel')?.addEventListener('click', closeAdmin);

  adminContainer.querySelector('#bulletin-edit-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = adminContainer.querySelector('#bf-msg');
    if (msg) {
      msg.className = 'msg';
      msg.textContent = '儲存中...';
    }

    try {
      let banner_r2_key = w.banner_r2_key || '';
      const uploaded = await uploadImageIfSelected(adminContainer.querySelector('#bf-banner'));
      if (uploaded !== null) banner_r2_key = uploaded;

      const res = await apiFetch('/api/admin/welcome', {
        method: 'POST',
        body: JSON.stringify({
          hero_title: (adminContainer.querySelector('#bf-title')?.value || '').trim(),
          hero_subtitle: (adminContainer.querySelector('#bf-sub')?.value || '').trim(),
          announcement_text: adminContainer.querySelector('#bf-text')?.value || '',
          banner_r2_key
        })
      });

      if (!res.ok) {
        if (msg) {
          msg.className = 'msg err';
          msg.textContent = res.data?.error || '儲存失敗';
        }
        return;
      }

      if (msg) {
        msg.className = 'msg ok';
        msg.textContent = '已儲存';
      }
      if (typeof refreshDisplay === 'function') await refreshDisplay();
    } catch (err) {
      if (msg) {
        msg.className = 'msg err';
        msg.textContent = err.message || '儲存失敗';
      }
    }
  });
}

async function renderAnnouncementsEditorPane(adminContainer, { closeAdmin, refreshDisplay }) {
  let items = [];
  let editingId = '';
  let existingImageKey = '';

  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="margin:0;">最新公告維護</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      <form id="ann-edit-form" style="border-bottom:1px solid var(--border); padding-bottom:14px; margin-bottom:14px;">
        <div style="font-weight:700; margin-bottom:8px;" id="ann-form-mode">新增公告</div>
        <div class="form-group">
          <label for="af-title">公告標題 *</label>
          <input id="af-title" type="text" required placeholder="輸入公告標題" />
        </div>
        <div class="form-group">
          <label for="af-content">公告內容 *</label>
          <textarea id="af-content" rows="4" required placeholder="輸入公告內容"></textarea>
        </div>
        <div class="form-group">
          <label for="af-image">附圖</label>
          <input id="af-image" type="file" accept="image/*" />
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="submit" class="btn btn-sm btn-success">儲存公告</button>
          <button type="button" id="af-reset" class="btn btn-sm btn-secondary">新增模式</button>
        </div>
        <div id="af-msg" class="msg"></div>
      </form>

      <h4 style="margin:0 0 8px;">公告清單</h4>
      <div id="af-list">載入中...</div>
    </section>
  `;

  adminContainer.querySelector('#adm-close-panel')?.addEventListener('click', closeAdmin);

  function resetForm() {
    editingId = '';
    existingImageKey = '';
    const modeEl = adminContainer.querySelector('#ann-form-mode');
    if (modeEl) modeEl.textContent = '新增公告';
    adminContainer.querySelector('#ann-edit-form')?.reset();
  }

  function drawList() {
    const listEl = adminContainer.querySelector('#af-list');
    if (!listEl) return;
    listEl.innerHTML = items.length
      ? items.map((a) => `
          <div style="border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:8px; display:flex; justify-content:space-between; gap:8px; align-items:center;">
            <div style="min-width:0;">
              <div style="font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(a.title)}</div>
              <div style="font-size:0.78rem; color:var(--muted);">${esc(a.created_at || '')}</div>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              <button type="button" class="btn btn-sm btn-secondary" data-edit-a="${esc(a.announcement_id)}">編輯</button>
              <button type="button" class="btn btn-sm btn-danger" data-del-a="${esc(a.announcement_id)}">刪除</button>
            </div>
          </div>
        `).join('')
      : '<p style="color:var(--muted);">尚無公告</p>';

    listEl.querySelectorAll('[data-edit-a]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = items.find((x) => x.announcement_id === btn.dataset.editA);
        if (!target) return;
        editingId = target.announcement_id;
        existingImageKey = target.image_r2_key || '';
        const modeEl = adminContainer.querySelector('#ann-form-mode');
        if (modeEl) modeEl.textContent = `編輯公告（${editingId}）`;
        const titleEl = adminContainer.querySelector('#af-title');
        const contentEl = adminContainer.querySelector('#af-content');
        const imgEl = adminContainer.querySelector('#af-image');
        if (titleEl) titleEl.value = target.title || '';
        if (contentEl) contentEl.value = target.content || '';
        if (imgEl) imgEl.value = '';
      });
    });

    listEl.querySelectorAll('[data-del-a]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delA;
        if (!confirm('確定要刪除此則公告嗎？')) return;
        const r = await apiFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (r.ok) {
          if (editingId === id) resetForm();
          await reloadListAndDisplay();
        }
      });
    });
  }

  async function reloadListAndDisplay() {
    items = [];
    const res = await apiFetch('/api/announcements');
    items = res.ok ? (res.data?.announcements || []) : [];
    drawList();
    if (typeof refreshDisplay === 'function') await refreshDisplay();
  }

  adminContainer.querySelector('#af-reset')?.addEventListener('click', resetForm);

  adminContainer.querySelector('#ann-edit-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = adminContainer.querySelector('#af-msg');
    if (msg) {
      msg.className = 'msg';
      msg.textContent = '儲存中...';
    }

    try {
      let image_r2_key = existingImageKey;
      const uploaded = await uploadImageIfSelected(adminContainer.querySelector('#af-image'));
      if (uploaded !== null) image_r2_key = uploaded;

      const payloadBody = {
        title: (adminContainer.querySelector('#af-title')?.value || '').trim(),
        content: (adminContainer.querySelector('#af-content')?.value || '').trim(),
        image_r2_key
      };

      const res = editingId
        ? await apiFetch(`/api/admin/announcements/${encodeURIComponent(editingId)}`, {
            method: 'PUT',
            body: JSON.stringify(payloadBody)
          })
        : await apiFetch('/api/admin/announcements', {
            method: 'POST',
            body: JSON.stringify(payloadBody)
          });

      if (!res.ok) {
        if (msg) {
          msg.className = 'msg err';
          msg.textContent = res.data?.error || '儲存失敗';
        }
        return;
      }

      if (msg) {
        msg.className = 'msg ok';
        msg.textContent = editingId ? '已更新公告' : '已新增公告';
      }
      resetForm();
      await reloadListAndDisplay();
    } catch (err) {
      if (msg) {
        msg.className = 'msg err';
        msg.textContent = err.message || '儲存失敗';
      }
    }
  });

  await reloadListAndDisplay();
}
