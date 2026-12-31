import { apiFetch } from './api.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function renderAdminQrPage(adminContainer, { payload, closeAdmin, refreshDisplay }) {
  const editingCourse = payload?.mode === 'edit' ? (payload?.course || null) : null;

  let templates = [];
  let defaultExpected = 0;

  const [tplRes, expRes] = await Promise.all([
    apiFetch('/api/admin/templates'),
    apiFetch('/api/admin/default-expected-count')
  ]);

  if (tplRes.ok && Array.isArray(tplRes.data?.templates)) {
    templates = tplRes.data.templates;
  }
  if (expRes.ok && typeof expRes.data?.default_expected_count === 'number') {
    defaultExpected = expRes.data.default_expected_count;
  }

  const initialExpected = editingCourse ? (editingCourse.expected_count ?? 0) : defaultExpected;

  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="margin:0;">維護面板：${editingCourse ? `編輯課程（${esc(editingCourse.course_id)}）` : '新增課程'}</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      <div style="background:var(--surface-2, #f8fafc); border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:12px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <span style="font-size:0.84rem; font-weight:700;">課程模板：</span>
        <select id="ac-tpl-select" style="width:auto; min-width:190px; padding:5px 8px; font-size:0.84rem;">
          <option value="">-- 選擇套用模板 --</option>
          ${templates.map((t) => `<option value="${esc(t.template_id)}">${esc(t.template_name)}</option>`).join('')}
        </select>
        <button type="button" id="ac-apply-tpl" class="btn btn-sm btn-secondary">套用模板</button>
        <input id="ac-new-tpl-name" type="text" placeholder="新模板名稱" style="width:auto; min-width:150px; padding:5px 8px; font-size:0.84rem;" />
        <button type="button" id="ac-save-tpl" class="btn btn-sm">存為新模板</button>
      </div>

      <form id="adm-course-form" class="grid-2">
        <input id="ac-id" type="hidden" value="${esc(editingCourse?.course_id || '')}" />
        <div class="form-group">
          <label>課程名稱 *</label>
          <input id="ac-name" type="text" required value="${esc(editingCourse?.course_name || '')}" />
        </div>
        <div class="form-group">
          <label>授課講師</label>
          <input id="ac-inst" type="text" value="${esc(editingCourse?.instructor || '')}" />
        </div>
        <div class="form-group">
          <label>上課日期 *</label>
          <input id="ac-date" type="date" required value="${esc(editingCourse?.course_date || '')}" />
        </div>
        <div class="form-group">
          <label>應到人數（預設：學生身分≠不適用 或 教師身分≠非教師）</label>
          <input id="ac-exp" type="number" min="0" value="${esc(initialExpected)}" />
        </div>
        <div class="form-group">
          <label>上課開始時間 *</label>
          <input id="ac-start" type="time" required value="${esc(editingCourse?.start_time || '08:00')}" />
        </div>
        <div class="form-group">
          <label>上課結束時間 *</label>
          <input id="ac-end" type="time" required value="${esc(editingCourse?.end_time || '09:00')}" />
        </div>
        <div class="form-group">
          <label>開放簽到開始時間</label>
          <input id="ac-chk-start" type="time" value="${esc(editingCourse?.checkin_start || '')}" />
        </div>
        <div class="form-group">
          <label>開放簽到結束時間</label>
          <input id="ac-chk-end" type="time" value="${esc(editingCourse?.checkin_end || '')}" />
        </div>
        <div class="form-group">
          <label>上課地點</label>
          <input id="ac-loc" type="text" placeholder="地點代碼或名稱" value="${esc(editingCourse?.location_code || editingCourse?.location_name || '')}" />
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
          <textarea id="ac-desc" rows="3">${esc(editingCourse?.description || '')}</textarea>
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

  const q = (sel) => adminContainer.querySelector(sel);

  q('#adm-close-panel')?.addEventListener('click', closeAdmin);

  q('#ac-new-mode')?.addEventListener('click', () => {
    renderAdminQrPage(adminContainer, { payload: { mode: 'new', course: null }, closeAdmin, refreshDisplay });
  });

  q('#ac-apply-tpl')?.addEventListener('click', () => {
    const tplId = q('#ac-tpl-select')?.value || '';
    const tpl = templates.find((t) => String(t.template_id) === tplId);
    if (!tpl) return alert('請先選擇要套用的模板');

    if (q('#ac-name')) q('#ac-name').value = tpl.course_name_default || tpl.template_name || '';
    if (q('#ac-inst')) q('#ac-inst').value = tpl.instructor_default || '';
    if (q('#ac-start')) q('#ac-start').value = tpl.start_time_default || '08:00';
    if (q('#ac-end')) q('#ac-end').value = tpl.end_time_default || '09:00';
    if (q('#ac-chk-start')) q('#ac-chk-start').value = tpl.start_time_default || '';
    if (q('#ac-chk-end')) q('#ac-chk-end').value = tpl.end_time_default || '';
    if (q('#ac-loc')) q('#ac-loc').value = tpl.location_code || '';
    if (q('#ac-exp')) q('#ac-exp').value = tpl.expected_count ?? defaultExpected;
    if (q('#ac-remote')) q('#ac-remote').checked = Boolean(tpl.allow_remote);
    if (q('#ac-checkout')) q('#ac-checkout').checked = Boolean(tpl.need_checkout);
    if (q('#ac-desc')) q('#ac-desc').value = tpl.description || '';
  });

  q('#ac-save-tpl')?.addEventListener('click', async () => {
    const tplName = (q('#ac-new-tpl-name')?.value || q('#ac-name')?.value || '').trim();
    if (!tplName) return alert('請輸入新模板名稱');

    const res = await apiFetch('/api/admin/templates', {
      method: 'POST',
      body: JSON.stringify({
        template_name: tplName,
        course_name_default: q('#ac-name')?.value.trim() || tplName,
        instructor_default: q('#ac-inst')?.value.trim() || '',
        start_time_default: q('#ac-start')?.value || '08:00',
        end_time_default: q('#ac-end')?.value || '09:00',
        location_code: q('#ac-loc')?.value.trim() || null,
        expected_count: Number(q('#ac-exp')?.value) || defaultExpected,
        allow_remote: Boolean(q('#ac-remote')?.checked),
        need_checkout: Boolean(q('#ac-checkout')?.checked),
        description: q('#ac-desc')?.value.trim() || ''
      })
    });

    const msg = q('#ac-msg');
    if (!res.ok) {
      if (msg) {
        msg.className = 'msg err';
        msg.textContent = res.data?.error || '儲存模板失敗';
      }
      return;
    }

    if (q('#ac-new-tpl-name')) q('#ac-new-tpl-name').value = '';
    if (msg) {
      msg.className = 'msg ok';
      msg.textContent = `已建立模板「${tplName}」`;
    }
    const refreshTpl = await apiFetch('/api/admin/templates');
    if (refreshTpl.ok && Array.isArray(refreshTpl.data?.templates)) {
      templates = refreshTpl.data.templates;
      const sel = q('#ac-tpl-select');
      if (sel) {
        sel.innerHTML = `<option value="">-- 選擇套用模板 --</option>` +
          templates.map((t) => `<option value="${esc(t.template_id)}">${esc(t.template_name)}</option>`).join('');
      }
    }
  });

  q('#ac-delete-btn')?.addEventListener('click', async () => {
    if (!editingCourse?.course_id) return;
    if (!confirm('確定刪除此課程？（將同步刪除該課程相關簽到紀錄）')) return;
    const r = await apiFetch(`/api/admin/courses/${encodeURIComponent(editingCourse.course_id)}`, { method: 'DELETE' });
    const msg = q('#ac-msg');
    if (!r.ok) {
      if (msg) {
        msg.className = 'msg err';
        msg.textContent = r.data?.error || '刪除失敗';
      }
      return;
    }
    if (typeof refreshDisplay === 'function') await refreshDisplay();
    closeAdmin();
  });

  q('#adm-course-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = q('#ac-id')?.value.trim();
    const body = {
      course_name: q('#ac-name')?.value.trim(),
      instructor: q('#ac-inst')?.value.trim() || '',
      course_date: q('#ac-date')?.value,
      start_time: q('#ac-start')?.value,
      end_time: q('#ac-end')?.value,
      checkin_start: q('#ac-chk-start')?.value || null,
      checkin_end: q('#ac-chk-end')?.value || null,
      expected_count: Number(q('#ac-exp')?.value) || 0,
      location_code: q('#ac-loc')?.value.trim() || null,
      allow_remote: Boolean(q('#ac-remote')?.checked),
      need_checkout: Boolean(q('#ac-checkout')?.checked),
      description: q('#ac-desc')?.value.trim() || ''
    };

    const res = id
      ? await apiFetch(`/api/admin/courses/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) })
      : await apiFetch('/api/admin/courses', { method: 'POST', body: JSON.stringify(body) });

    const msg = q('#ac-msg');
    if (msg) {
      msg.className = res.ok ? 'msg ok' : 'msg err';
      msg.textContent = res.ok ? (id ? '已更新課程' : '已新增課程') : (res.data?.error || '儲存失敗');
    }

    if (res.ok && typeof refreshDisplay === 'function') {
      await refreshDisplay();
    }
  });
}
