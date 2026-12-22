import { apiFetch } from './api.js';

export async function renderAdminQrPage(adminContainer, { payload, closeAdmin, refreshDisplay }) {
  const editingCourse = payload?.mode === 'edit' ? (payload?.course || null) : null;

  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="margin:0;">維護面板：${editingCourse ? `編輯課程（${editingCourse.course_id}）` : '新增課程'}</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      <form id="adm-course-form" class="grid-2">
        <input id="ac-id" type="hidden" value="${editingCourse?.course_id || ''}" />
        <div class="form-group">
          <label>課程名稱 *</label>
          <input id="ac-name" type="text" required value="${(editingCourse?.course_name || '').replace(/"/g, '&quot;')}" />
        </div>
        <div class="form-group">
          <label>授課講師</label>
          <input id="ac-inst" type="text" value="${(editingCourse?.instructor || '').replace(/"/g, '&quot;')}" />
        </div>
        <div class="form-group">
          <label>上課日期 *</label>
          <input id="ac-date" type="date" required value="${editingCourse?.course_date || ''}" />
        </div>
        <div class="form-group">
          <label>開始時間 *</label>
          <input id="ac-start" type="time" required value="${editingCourse?.start_time || '08:00'}" />
        </div>
        <div class="form-group">
          <label>結束時間 *</label>
          <input id="ac-end" type="time" required value="${editingCourse?.end_time || '09:00'}" />
        </div>
        <div class="form-group">
          <label>應到人數</label>
          <input id="ac-exp" type="number" min="0" value="${editingCourse?.expected_count ?? 30}" />
        </div>
        <div class="form-group">
          <label>上課地點</label>
          <input id="ac-loc" type="text" placeholder="地點代碼或名稱" value="${(editingCourse?.location_code || editingCourse?.location_name || '').replace(/"/g, '&quot;')}" />
        </div>
        <div class="form-group" style="display:flex; gap:14px; align-items:center;">
          <label style="display:flex; align-items:center; gap:5px; margin:0;">
            <input id="ac-remote" type="checkbox" style="width:auto;" ${editingCourse?.allow_remote ? 'checked' : ''} /> 開放遠端打卡
          </label>
          <label style="display:flex; align-items:center; gap:5px; margin:0;">
            <input id="ac-checkout" type="checkbox" style="width:auto;" ${editingCourse?.need_checkout ? 'checked' : ''} /> 需簽退
          </label>
        </div>
        <div class="form-group" style="grid-column:1 / -1;">
          <label>課程說明 / 備註</label>
          <textarea id="ac-desc" rows="3">${editingCourse?.description || ''}</textarea>
        </div>
        <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; flex-wrap:wrap;">
          <button type="submit" class="btn btn-sm btn-success">儲存課程</button>
          <button type="button" id="ac-new-mode" class="btn btn-sm btn-secondary">切回新增模式</button>
          ${editingCourse ? `<button type="button" id="ac-delete-btn" class="btn btn-sm btn-danger">刪除這門課</button>` : ''}
          <span id="ac-msg" class="msg" style="margin:0; align-self:center;"></span>
        </div>
      </form>
    </section>
  `;

  document.getElementById('adm-close-panel').addEventListener('click', closeAdmin);

  document.getElementById('ac-new-mode').addEventListener('click', () => {
    renderAdminQrPage(adminContainer, { payload: { mode: 'new', course: null }, closeAdmin, refreshDisplay });
  });

  document.getElementById('ac-delete-btn')?.addEventListener('click', async () => {
    if (!editingCourse?.course_id) return;
    if (!confirm('確定刪除此課程？（將同步刪除該課程相關簽到紀錄）')) return;
    const r = await apiFetch(`/api/admin/courses/${encodeURIComponent(editingCourse.course_id)}`, { method: 'DELETE' });
    const msg = document.getElementById('ac-msg');
    if (!r.ok) {
      msg.className = 'msg err';
      msg.textContent = r.data?.error || '刪除失敗';
      return;
    }
    if (typeof refreshDisplay === 'function') await refreshDisplay();
    closeAdmin();
  });

  document.getElementById('adm-course-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('ac-id').value.trim();
    const body = {
      course_name: document.getElementById('ac-name').value.trim(),
      instructor: document.getElementById('ac-inst').value.trim(),
      course_date: document.getElementById('ac-date').value,
      start_time: document.getElementById('ac-start').value,
      end_time: document.getElementById('ac-end').value,
      expected_count: Number(document.getElementById('ac-exp').value) || 0,
      location_code: document.getElementById('ac-loc').value.trim() || null,
      allow_remote: document.getElementById('ac-remote').checked,
      need_checkout: document.getElementById('ac-checkout').checked,
      description: document.getElementById('ac-desc').value.trim()
    };

    const res = id
      ? await apiFetch(`/api/admin/courses/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) })
      : await apiFetch('/api/admin/courses', { method: 'POST', body: JSON.stringify(body) });

    const msg = document.getElementById('ac-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? (id ? '已更新課程' : '已新增課程') : (res.data?.error || '儲存失敗');

    if (res.ok && typeof refreshDisplay === 'function') {
      await refreshDisplay();
    }
  });
}
