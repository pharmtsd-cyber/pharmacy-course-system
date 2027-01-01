import { apiFetch } from './api.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const EDITABLE_COURSE_KEYS = [
  'course_name',
  'instructor',
  'course_date',
  'start_time',
  'end_time',
  'checkin_start',
  'checkin_end',
  'course_category',
  'credit_code',
  'train_code',
  'host_unit_code',
  'location_code',
  'expected_count',
  'report_code',
  'course_link',
  'attachment_url',
  'survey_url',
  'allow_remote',
  'need_checkout',
  'description',
  'note'
];

export async function renderAdminQrPage(adminContainer, { payload, closeAdmin, refreshDisplay }) {
  const editingCourse = payload?.mode === 'edit' ? (payload?.course || null) : null;

  let templates = [];
  let defaultExpected = 0;
  let refOptions = [];
  let refLocations = [];
  let fieldMeta = {};
  let showFieldMetaEditor = false;

  const [tplRes, expRes, metaRes, cMetaRes] = await Promise.all([
    apiFetch('/api/admin/templates'),
    apiFetch('/api/admin/default-expected-count'),
    apiFetch('/api/meta'),
    apiFetch('/api/admin/course-field-meta')
  ]);

  if (tplRes.ok && Array.isArray(tplRes.data?.templates)) templates = tplRes.data.templates;
  if (expRes.ok && typeof expRes.data?.default_expected_count === 'number') {
    defaultExpected = expRes.data.default_expected_count;
  }
  if (metaRes.ok) {
    refOptions = Array.isArray(metaRes.data?.options) ? metaRes.data.options : [];
    refLocations = Array.isArray(metaRes.data?.locations) ? metaRes.data.locations : [];
  }
  if (cMetaRes.ok && cMetaRes.data?.fields) {
    fieldMeta = cMetaRes.data.fields;
  }

  function getTemplatePurpose(tpl) {
    return String(tpl?.purpose ?? tpl?.note_default ?? '').trim();
  }

  function getOptionsForField(key) {
    const meta = fieldMeta[key];
    const customOpts = Array.isArray(meta?.options) ? meta.options : [];
    if (customOpts.length > 0) {
      return customOpts.map((x) => ({ value: String(x), label: String(x) }));
    }
    if (key === 'location_code') {
      return refLocations.map((l) => ({
        value: String(l.location_code),
        label: l.location_name ? `${l.location_name}（${l.location_code}）` : String(l.location_code)
      }));
    }
    const catMap = {
      course_category: 'course_category',
      credit_code: 'credit_code',
      train_code: 'train_code',
      host_unit_code: 'host_unit_code'
    };
    const cat = catMap[key];
    if (cat) {
      return refOptions
        .filter((o) => o.category === cat)
        .map((o) => ({ value: String(o.code), label: o.name ? `${o.code} ${o.name}` : String(o.code) }));
    }
    return [];
  }

  function getInitialValue(key) {
    if (editingCourse && editingCourse[key] !== undefined && editingCourse[key] !== null) {
      return editingCourse[key];
    }
    if (key === 'expected_count') return defaultExpected;
    if (key === 'start_time') return '08:00';
    if (key === 'end_time') return '09:00';
    if (key === 'host_unit_code') return '12700';
    return '';
  }

  function renderFieldInput(key) {
    const meta = fieldMeta[key] || { label: key, inputType: 'text', required: false, options: [] };
    const label = esc(meta.label || key);
    const reqAttr = meta.required ? 'required' : '';
    const val = getInitialValue(key);

    if (meta.inputType === 'checkbox') {
      return `
        <div class="form-group" style="display:flex; align-items:center;">
          <label style="display:flex; align-items:center; gap:6px; margin:0;">
            <input id="cf-${key}" type="checkbox" style="width:18px; height:18px;" ${val ? 'checked' : ''} />
            <span>${label}</span>
          </label>
        </div>
      `;
    }

    if (meta.inputType === 'textarea') {
      return `
        <div class="form-group" style="grid-column:1 / -1;">
          <label for="cf-${key}">${label}${meta.required ? ' *' : ''}</label>
          <textarea id="cf-${key}" rows="3" ${reqAttr}>${esc(val)}</textarea>
        </div>
      `;
    }

    if (meta.inputType === 'select') {
      const opts = getOptionsForField(key);
      const currentStr = String(val ?? '');
      const hasCurrent = opts.some((o) => o.value === currentStr);
      const extraOption = currentStr && !hasCurrent
        ? `<option value="${esc(currentStr)}" selected>${esc(currentStr)}</option>`
        : '';

      return `
        <div class="form-group">
          <label for="cf-${key}">${label}${meta.required ? ' *' : ''}</label>
          <select id="cf-${key}" ${reqAttr}>
            <option value="">-- 請選擇 --</option>
            ${extraOption}
            ${opts.map((o) => `<option value="${esc(o.value)}" ${o.value === currentStr ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>
        </div>
      `;
    }

    const typeMap = { number: 'number', date: 'date', time: 'time', text: 'text' };
    const inputType = typeMap[meta.inputType] || 'text';
    const extraAttrs = inputType === 'number' ? 'min="0"' : '';

    return `
      <div class="form-group">
        <label for="cf-${key}">${label}${meta.required ? ' *' : ''}</label>
        <input id="cf-${key}" type="${inputType}" value="${esc(val)}" ${extraAttrs} ${reqAttr} />
      </div>
    `;
  }

  function renderFieldMetaEditorHtml() {
    if (!showFieldMetaEditor) return '';
    return `
      <div style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
          <strong style="font-size:0.88rem;">課程欄位與下拉式清單維護（排除系統／自動計算欄位）</strong>
          <button type="button" id="cf-save-meta-btn" class="btn btn-sm btn-success">儲存欄位設定</button>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; max-height:320px; overflow-y:auto;">
          ${EDITABLE_COURSE_KEYS.map((key) => {
            const m = fieldMeta[key] || { label: key, inputType: 'text', required: false, options: [] };
            const optsText = Array.isArray(m.options) ? m.options.join('、') : '';
            return `
              <div data-meta-row="${key}" style="border:1px solid var(--border); background:#fff; border-radius:6px; padding:8px; display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:6px; align-items:center;">
                <div style="font-size:0.78rem; font-weight:700;"><code>${esc(key)}</code></div>
                <input type="text" class="cfm-label" value="${esc(m.label || key)}" placeholder="顯示名稱" style="padding:4px 6px; font-size:0.8rem;" />
                <select class="cfm-type" style="padding:4px 6px; font-size:0.8rem;">
                  ${['text', 'select', 'number', 'date', 'time', 'checkbox', 'textarea'].map((t) =>
                    `<option value="${t}" ${m.inputType === t ? 'selected' : ''}>${t}</option>`
                  ).join('')}
                </select>
                <input type="text" class="cfm-opts" value="${esc(optsText)}" placeholder="下拉選項（頓號/逗號分隔，可留空沿用代碼表）" style="padding:4px 6px; font-size:0.8rem;" />
                <label style="display:flex; align-items:center; gap:4px; margin:0; font-size:0.78rem;">
                  <input type="checkbox" class="cfm-req" style="width:auto;" ${m.required ? 'checked' : ''} /> 必填
                </label>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function refreshTemplateSelect(q) {
    const sel = q('#ac-tpl-select');
    if (sel) {
      sel.innerHTML = `<option value="">-- 選擇套用模板 --</option>` +
        templates.map((t) => `<option value="${esc(t.template_id)}">${esc(t.template_name)}</option>`).join('');
    }
  }

  function applyTemplateToCourseForm(q, tpl) {
    if (!tpl) return;
    const setVal = (key, v) => {
      const el = q(`#cf-${key}`);
      if (!el || v === undefined || v === null) return;
      if (el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = String(v);
    };

    setVal('course_name', tpl.course_name_default || tpl.template_name || '');
    setVal('instructor', tpl.instructor_default || '');
    setVal('start_time', tpl.start_time_default || '08:00');
    setVal('end_time', tpl.end_time_default || '09:00');
    setVal('checkin_start', tpl.start_time_default || '');
    setVal('checkin_end', tpl.end_time_default || '');
    setVal('course_category', tpl.course_category || '');
    setVal('credit_code', tpl.credit_code || '');
    setVal('train_code', tpl.train_code || '');
    setVal('host_unit_code', tpl.host_unit_code || '12700');
    setVal('location_code', tpl.location_code || '');
    setVal('expected_count', tpl.expected_count ?? defaultExpected);
    setVal('attachment_url', tpl.attachment_url || '');
    setVal('survey_url', tpl.survey_url || '');
    setVal('allow_remote', tpl.allow_remote);
    setVal('need_checkout', tpl.need_checkout);
    setVal('description', tpl.description || '');
    setVal('note', tpl.note_default || getTemplatePurpose(tpl));
  }

  function openTemplateFormModal(q, initialId = '') {
    document.getElementById('tpl-form-modal')?.remove();
    if (!templates.length) {
      return alert('目前尚未建立任何模板，請先填寫模板名稱與用途後按「存為新模板」。');
    }

    let activeTplId = initialId || (q('#ac-tpl-select')?.value || '') || String(templates[0].template_id);

    const modal = document.createElement('div');
    modal.id = 'tpl-form-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1001; display:flex; align-items:center; justify-content:center; padding:14px;';

    const drawModal = () => {
      const tpl = templates.find((x) => String(x.template_id) === activeTplId) || templates[0];
      activeTplId = String(tpl.template_id);
      const purposeVal = getTemplatePurpose(tpl);

      modal.innerHTML = `
        <div class="card" style="max-width:560px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
            <h3 style="margin:0;">編輯模板</h3>
            <button type="button" id="tfm-close" class="btn btn-sm btn-secondary">關閉</button>
          </div>

          <div class="form-group">
            <label for="tfm-picker">選擇模板</label>
            <select id="tfm-picker">
              ${templates.map((t) => `<option value="${esc(t.template_id)}" ${String(t.template_id) === activeTplId ? 'selected' : ''}>${esc(t.template_name)}</option>`).join('')}
            </select>
          </div>

          <form id="tfm-form" class="grid-2">
            <div class="form-group" style="grid-column:1 / -1;">
              <label for="tfm-name">模板名稱 *</label>
              <input id="tfm-name" type="text" required value="${esc(tpl.template_name || '')}" />
            </div>

            <div class="form-group" style="grid-column:1 / -1;">
              <label for="tfm-purpose">模板用途</label>
              <textarea id="tfm-purpose" rows="2" placeholder="說明此模板適用的課程類型或情境...">${esc(purposeVal)}</textarea>
            </div>

            <div class="form-group">
              <label for="tfm-cname">預設課程名稱</label>
              <input id="tfm-cname" type="text" value="${esc(tpl.course_name_default || '')}" />
            </div>

            <div class="form-group">
              <label for="tfm-inst">預設講師</label>
              <input id="tfm-inst" type="text" value="${esc(tpl.instructor_default || '')}" />
            </div>

            <div class="form-group">
              <label for="tfm-start">預設開始時間</label>
              <input id="tfm-start" type="time" value="${esc(tpl.start_time_default || '08:00')}" />
            </div>

            <div class="form-group">
              <label for="tfm-end">預設結束時間</label>
              <input id="tfm-end" type="time" value="${esc(tpl.end_time_default || '09:00')}" />
            </div>

            <div class="form-group">
              <label for="tfm-credit">預設積點代碼</label>
              <input id="tfm-credit" type="text" value="${esc(tpl.credit_code || '')}" />
            </div>

            <div class="form-group">
              <label for="tfm-exp">預設應到人數</label>
              <input id="tfm-exp" type="number" min="0" value="${esc(tpl.expected_count ?? defaultExpected)}" />
            </div>

            <div class="form-group" style="grid-column:1 / -1; display:flex; gap:14px; flex-wrap:wrap; align-items:center;">
              <label style="display:flex; align-items:center; gap:5px; margin:0;">
                <input id="tfm-remote" type="checkbox" style="width:auto;" ${tpl.allow_remote ? 'checked' : ''} /> 開放遠端打卡
              </label>
              <label style="display:flex; align-items:center; gap:5px; margin:0;">
                <input id="tfm-checkout" type="checkbox" style="width:auto;" ${tpl.need_checkout ? 'checked' : ''} /> 需簽退
              </label>
            </div>

            <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; flex-wrap:wrap; justify-content:space-between;">
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="submit" class="btn btn-sm btn-success">儲存模板修改</button>
                <button type="button" id="tfm-apply" class="btn btn-sm">套用至課程表單</button>
              </div>
              <button type="button" id="tfm-delete" class="btn btn-sm btn-danger">刪除模板</button>
            </div>
            <div id="tfm-msg" class="msg" style="grid-column:1 / -1; margin:0;"></div>
          </form>
        </div>
      `;

      modal.querySelector('#tfm-close')?.addEventListener('click', () => modal.remove());
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
      });

      modal.querySelector('#tfm-picker')?.addEventListener('change', (e) => {
        activeTplId = e.target.value;
        drawModal();
      });

      modal.querySelector('#tfm-apply')?.addEventListener('click', () => {
        const current = templates.find((x) => String(x.template_id) === activeTplId) || tpl;
        const sel = q('#ac-tpl-select');
        if (sel) sel.value = String(current.template_id);
        applyTemplateToCourseForm(q, current);
        modal.remove();
      });

      modal.querySelector('#tfm-delete')?.addEventListener('click', async () => {
        if (!confirm(`確定刪除模板「${tpl.template_name}」？`)) return;
        const r = await apiFetch(`/api/admin/templates/${encodeURIComponent(tpl.template_id)}`, { method: 'DELETE' });
        if (!r.ok) {
          const msg = modal.querySelector('#tfm-msg');
          if (msg) {
            msg.className = 'msg err';
            msg.textContent = r.data?.error || '刪除模板失敗';
          }
          return;
        }
        templates = templates.filter((x) => String(x.template_id) !== String(tpl.template_id));
        refreshTemplateSelect(q);
        if (!templates.length) {
          modal.remove();
          return;
        }
        activeTplId = String(templates[0].template_id);
        drawModal();
      });

      modal.querySelector('#tfm-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameVal = (modal.querySelector('#tfm-name')?.value || '').trim();
        if (!nameVal) return;
        const purposeStr = (modal.querySelector('#tfm-purpose')?.value || '').trim();

        const payloadBody = {
          template_name: nameVal,
          purpose: purposeStr,
          note_default: purposeStr,
          course_name_default: (modal.querySelector('#tfm-cname')?.value || '').trim(),
          instructor_default: (modal.querySelector('#tfm-inst')?.value || '').trim(),
          start_time_default: modal.querySelector('#tfm-start')?.value || '08:00',
          end_time_default: modal.querySelector('#tfm-end')?.value || '09:00',
          credit_code: (modal.querySelector('#tfm-credit')?.value || '').trim() || null,
          expected_count: Number(modal.querySelector('#tfm-exp')?.value) || defaultExpected,
          allow_remote: Boolean(modal.querySelector('#tfm-remote')?.checked),
          need_checkout: Boolean(modal.querySelector('#tfm-checkout')?.checked),
          course_category: tpl.course_category || '一般課程',
          train_code: tpl.train_code || null,
          host_unit_code: tpl.host_unit_code || '12700',
          location_code: tpl.location_code || null,
          attachment_url: tpl.attachment_url || '',
          survey_url: tpl.survey_url || '',
          description: tpl.description || ''
        };

        const r = await apiFetch(`/api/admin/templates/${encodeURIComponent(tpl.template_id)}`, {
          method: 'PUT',
          body: JSON.stringify(payloadBody)
        });

        const msg = modal.querySelector('#tfm-msg');
        if (!r.ok) {
          if (msg) {
            msg.className = 'msg err';
            msg.textContent = r.data?.error || '儲存模板失敗';
          }
          return;
        }

        const ref = await apiFetch('/api/admin/templates');
        if (ref.ok && Array.isArray(ref.data?.templates)) {
          templates = ref.data.templates;
          refreshTemplateSelect(q);
        }
        drawModal();
        const afterMsg = modal.querySelector('#tfm-msg');
        if (afterMsg) {
          afterMsg.className = 'msg ok';
          afterMsg.textContent = '已儲存模板名稱與用途';
        }
      });
    };

    drawModal();
    document.body.appendChild(modal);
  }

  function drawPanel() {
    adminContainer.innerHTML = `
      <section class="card desktop-only">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
          <h3 style="margin:0;">維護面板：${editingCourse ? `編輯課程（${esc(editingCourse.course_id)}）` : '新增課程'}</h3>
          <div style="display:flex; gap:6px;">
            <button type="button" id="cf-toggle-meta" class="btn btn-sm btn-secondary">下拉式清單維護</button>
            <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
          </div>
        </div>

        ${renderFieldMetaEditorHtml()}

        <div style="background:var(--surface-2, #f8fafc); border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:12px; display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <span style="font-size:0.84rem; font-weight:700;">課程模板：</span>
            <select id="ac-tpl-select" style="width:auto; min-width:160px; padding:5px 8px; font-size:0.84rem;">
              <option value="">-- 選擇套用模板 --</option>
              ${templates.map((t) => `<option value="${esc(t.template_id)}">${esc(t.template_name)}</option>`).join('')}
            </select>
            <button type="button" id="ac-apply-tpl" class="btn btn-sm btn-secondary">套用模板</button>
            <button type="button" id="ac-open-tpl-modal" class="btn btn-sm btn-secondary">開啟模板</button>
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <input id="ac-new-tpl-name" type="text" placeholder="新模板名稱" style="width:auto; min-width:140px; padding:5px 8px; font-size:0.84rem;" />
            <input id="ac-new-tpl-purpose" type="text" placeholder="模板用途（例如：每月院內藥事研討會）" style="flex:1; min-width:180px; padding:5px 8px; font-size:0.84rem;" />
            <button type="button" id="ac-save-tpl" class="btn btn-sm">存為新模板</button>
          </div>
        </div>

        <form id="adm-course-form" class="grid-2">
          <input id="ac-id" type="hidden" value="${esc(editingCourse?.course_id || '')}" />
          ${EDITABLE_COURSE_KEYS.map((k) => renderFieldInput(k)).join('')}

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

    const readFormValues = () => {
      const readVal = (key) => {
        const el = q(`#cf-${key}`);
        if (!el) return '';
        return el.type === 'checkbox' ? el.checked : el.value;
      };
      return {
        course_name: String(readVal('course_name') || '').trim(),
        instructor: String(readVal('instructor') || '').trim(),
        course_date: String(readVal('course_date') || ''),
        start_time: String(readVal('start_time') || ''),
        end_time: String(readVal('end_time') || ''),
        checkin_start: String(readVal('checkin_start') || '').trim() || null,
        checkin_end: String(readVal('checkin_end') || '').trim() || null,
        course_category: String(readVal('course_category') || '一般課程').trim(),
        credit_code: String(readVal('credit_code') || '').trim() || null,
        train_code: String(readVal('train_code') || '').trim() || null,
        host_unit_code: String(readVal('host_unit_code') || '12700').trim(),
        location_code: String(readVal('location_code') || '').trim() || null,
        expected_count: Number(readVal('expected_count')) || 0,
        report_code: String(readVal('report_code') || '').trim(),
        course_link: String(readVal('course_link') || '').trim(),
        attachment_url: String(readVal('attachment_url') || '').trim(),
        survey_url: String(readVal('survey_url') || '').trim(),
        allow_remote: Boolean(readVal('allow_remote')),
        need_checkout: Boolean(readVal('need_checkout')),
        description: String(readVal('description') || '').trim(),
        note: String(readVal('note') || '').trim()
      };
    };

    q('#adm-close-panel')?.addEventListener('click', closeAdmin);

    q('#cf-toggle-meta')?.addEventListener('click', () => {
      showFieldMetaEditor = !showFieldMetaEditor;
      drawPanel();
    });

    q('#cf-save-meta-btn')?.addEventListener('click', async () => {
      const nextFields = {};
      adminContainer.querySelectorAll('[data-meta-row]').forEach((row) => {
        const key = row.dataset.metaRow;
        const label = (row.querySelector('.cfm-label')?.value || key).trim();
        const inputType = row.querySelector('.cfm-type')?.value || 'text';
        const required = Boolean(row.querySelector('.cfm-req')?.checked);
        const rawOpts = row.querySelector('.cfm-opts')?.value || '';
        const options = rawOpts.split(/[、,，\n]/).map((s) => s.trim()).filter(Boolean);
        nextFields[key] = { label, inputType, required, options };
      });

      const res = await apiFetch('/api/admin/course-field-meta', {
        method: 'POST',
        body: JSON.stringify({ fields: nextFields })
      });
      const msg = q('#ac-msg');
      if (res.ok) {
        fieldMeta = { ...fieldMeta, ...nextFields };
        showFieldMetaEditor = false;
        drawPanel();
        const afterMsg = q('#ac-msg');
        if (afterMsg) {
          afterMsg.className = 'msg ok';
          afterMsg.textContent = res.data?.message || '已儲存欄位設定';
        }
      } else if (msg) {
        msg.className = 'msg err';
        msg.textContent = res.data?.error || '儲存欄位設定失敗';
      }
    });

    q('#ac-new-mode')?.addEventListener('click', () => {
      renderAdminQrPage(adminContainer, { payload: { mode: 'new', course: null }, closeAdmin, refreshDisplay });
    });

    q('#ac-apply-tpl')?.addEventListener('click', () => {
      const tplId = q('#ac-tpl-select')?.value || '';
      const tpl = templates.find((t) => String(t.template_id) === tplId);
      if (!tpl) return alert('請先選擇要套用的模板');
      applyTemplateToCourseForm(q, tpl);
    });

    q('#ac-open-tpl-modal')?.addEventListener('click', () => {
      openTemplateFormModal(q, q('#ac-tpl-select')?.value || '');
    });

    q('#ac-save-tpl')?.addEventListener('click', async () => {
      const f = readFormValues();
      const tplName = (q('#ac-new-tpl-name')?.value || f.course_name || '').trim();
      const tplPurpose = (q('#ac-new-tpl-purpose')?.value || '').trim();
      if (!tplName) return alert('請輸入新模板名稱');

      const res = await apiFetch('/api/admin/templates', {
        method: 'POST',
        body: JSON.stringify({
          template_name: tplName,
          purpose: tplPurpose,
          note_default: tplPurpose || f.note,
          course_name_default: f.course_name || tplName,
          instructor_default: f.instructor,
          start_time_default: f.start_time || '08:00',
          end_time_default: f.end_time || '09:00',
          course_category: f.course_category || '一般課程',
          credit_code: f.credit_code,
          train_code: f.train_code,
          host_unit_code: f.host_unit_code || '12700',
          location_code: f.location_code,
          expected_count: f.expected_count || defaultExpected,
          attachment_url: f.attachment_url,
          survey_url: f.survey_url,
          allow_remote: f.allow_remote,
          need_checkout: f.need_checkout,
          description: f.description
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
      if (q('#ac-new-tpl-purpose')) q('#ac-new-tpl-purpose').value = '';
      if (msg) {
        msg.className = 'msg ok';
        msg.textContent = `已建立模板「${tplName}」`;
      }
      const refreshTpl = await apiFetch('/api/admin/templates');
      if (refreshTpl.ok && Array.isArray(refreshTpl.data?.templates)) {
        templates = refreshTpl.data.templates;
        refreshTemplateSelect(q);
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
      const body = readFormValues();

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

  drawPanel();
}
