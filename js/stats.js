import { apiFetch, downloadExcelCsv } from './api.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function renderStatsPage(container, { user, isMobile }) {
  const mobile = Boolean(isMobile ?? window.matchMedia('(max-width: 768px)').matches);
  let renderSeq = 0;
  const q = (sel) => container.querySelector(sel);

  const safeName = esc(user?.name || '');
  const safeUserId = esc(user?.user_id || '');

  container.innerHTML = `
    <section class="card no-print">
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <input id="st-year" type="text" value="2026" style="width:86px;" />
        <select id="st-sm" style="width:auto;">
          ${Array.from({ length: 12 }, (_, i) => {
            const v = String(i + 1).padStart(2, '0');
            return `<option value="${v}" ${v === '01' ? 'selected' : ''}>${i + 1}月</option>`;
          }).join('')}
        </select>
        <span>～</span>
        <select id="st-em" style="width:auto;">
          ${Array.from({ length: 12 }, (_, i) => {
            const v = String(i + 1).padStart(2, '0');
            return `<option value="${v}" ${v === '12' ? 'selected' : ''}>${i + 1}月</option>`;
          }).join('')}
        </select>
        <button type="button" id="st-query" class="btn btn-sm">查詢</button>
        ${!mobile ? `
          <button type="button" id="st-csv" class="btn btn-sm btn-success desktop-only">匯出學習紀錄 CSV</button>
          <button type="button" id="st-print" class="btn btn-sm btn-secondary desktop-only">列印學習護照</button>
        ` : ''}
      </div>
    </section>

    <section class="card">
      ${!mobile ? `<h2 style="margin-top:0;">個人學習護照與達成率 — ${safeName}（${safeUserId}）</h2>` : ''}
      <div id="st-kpi" class="grid-2">載入中...</div>
      <h3 style="margin:16px 0 8px;">積點分類統計</h3>
      <div id="st-credit" class="table-scroll"></div>
      <h3 style="margin:16px 0 8px;">課程明細</h3>
      <div id="st-table" class="table-scroll"></div>
    </section>
  `;

  async function load() {
    const mySeq = ++renderSeq;
    const y = (q('#st-year')?.value || '').trim() || '2026';
    const sm = q('#st-sm')?.value || '01';
    const em = q('#st-em')?.value || '12';

    const kpiEl = q('#st-kpi');
    if (kpiEl) kpiEl.innerHTML = '<div style="color:var(--muted);">載入中...</div>';

    const res = await apiFetch(
      `/api/stats/me?user_id=${encodeURIComponent(user?.user_id || '')}&year=${encodeURIComponent(y)}&start_month=${encodeURIComponent(sm)}&end_month=${encodeURIComponent(em)}&_t=${Date.now()}`
    );

    if (mySeq !== renderSeq) return;

    const latestKpi = q('#st-kpi');
    const latestCredit = q('#st-credit');
    const latestTable = q('#st-table');
    if (!latestKpi || !latestCredit || !latestTable) return;

    if (!res.ok || !res.data?.stats?.summary) {
      latestKpi.innerHTML =
        `<div class="msg err">${esc(res.data?.error || '無法取得統計資料')}</div>`;
      return;
    }

    const s = res.data.stats.summary;
    const credits = res.data.stats.credit_summary || [];
    const rows = res.data.stats.courses || [];

    latestKpi.innerHTML = `
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">完成課程數達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${esc(s.course_achievement_pct ?? 0)}%</div>
        <div style="font-size:0.85rem;">已上 ${esc(s.attended_courses ?? 0)} / 共 ${esc(s.total_annual_courses ?? 0)} 堂（待覆核 ${esc(s.pending_courses ?? 0)}）</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">累計上課時數達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${esc(s.hour_achievement_pct ?? 0)}%</div>
        <div style="font-size:0.85rem;">已上 ${esc(s.earned_hours ?? 0)} / 共 ${esc(s.total_annual_hours ?? 0)} 小時</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">追蹤課程達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${esc(s.bookmark_achievement_pct ?? 0)}%</div>
        <div style="font-size:0.85rem;">已完成 ${esc(s.bookmarked_attended ?? 0)} / 追蹤 ${esc(s.bookmarked_total ?? 0)} 堂</div>
      </div>
    `;

    latestCredit.innerHTML = `
      <table>
        <thead><tr><th>積點類別</th><th>總堂數</th><th>已上</th><th>未上</th><th>取得時數</th></tr></thead>
        <tbody>
          ${credits.map((c) => `
            <tr>
              <td>${esc(c.credit_name)}</td>
              <td>${esc(c.total_courses)}</td>
              <td>${esc(c.attended_courses)}</td>
              <td>${esc(c.unattended_courses)}</td>
              <td>${esc(c.earned_hours)}</td>
            </tr>
          `).join('') || '<tr><td colspan="5">無資料</td></tr>'}
        </tbody>
      </table>
    `;

    latestTable.innerHTML = `
      <table>
        <thead><tr><th>狀態</th><th>日期</th><th>課程名稱</th><th>積點類別</th><th>時數</th><th>講師</th></tr></thead>
        <tbody>
          ${rows.map((c) => {
            const stText = c.attended_status === 'attended'
              ? '已上'
              : (c.attended_status === 'pending' ? '待覆核' : '未上');
            return `
              <tr>
                <td>${esc(stText)}</td>
                <td>${esc(c.course_date)} ${esc(c.start_time)}</td>
                <td>${esc(c.course_name)}</td>
                <td>${esc(c.credit_name || '-')}</td>
                <td>${esc(c.duration_minutes)} 分</td>
                <td>${esc(c.instructor || '-')}</td>
              </tr>
            `;
          }).join('') || '<tr><td colspan="6">無資料</td></tr>'}
        </tbody>
      </table>
    `;
  }

  q('#st-query')?.addEventListener('click', load);
  q('#st-print')?.addEventListener('click', () => window.print());
  q('#st-csv')?.addEventListener('click', async () => {
    const y = (q('#st-year')?.value || '').trim() || '2026';
    const sm = q('#st-sm')?.value || '01';
    const em = q('#st-em')?.value || '12';
    const res = await apiFetch(
      `/api/me/passport?year=${encodeURIComponent(y)}&start_month=${encodeURIComponent(sm)}&end_month=${encodeURIComponent(em)}`
    );
    if (res.ok) {
      downloadExcelCsv(
        `my_records_${user?.user_id || 'me'}.csv`,
        res.data?.records || [],
        ['checkin_time', 'checkout_time', 'reviewed_at']
      );
    }
  });

  await load();

  return () => {
    renderSeq += 1;
  };
}
```[cite: 11]

---

### 2. `js/admin-qr.js`

```javascript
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
    apiFetch(`/api/admin/templates?_t=${Date.now()}`),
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

  function templateToCourseValueMap(tpl) {
    if (!tpl) return {};
    return {
      course_name: tpl.course_name_default ?? tpl.template_name ?? '',
      instructor: tpl.instructor_default ?? '',
      course_date: '',
      start_time: tpl.start_time_default ?? '08:00',
      end_time: tpl.end_time_default ?? '09:00',
      checkin_start: tpl.checkin_start ?? tpl.start_time_default ?? '',
      checkin_end: tpl.checkin_end ?? tpl.end_time_default ?? '',
      course_category: tpl.course_category ?? '一般課程',
      credit_code: tpl.credit_code ?? '',
      train_code: tpl.train_code ?? '',
      host_unit_code: tpl.host_unit_code ?? '12700',
      location_code: tpl.location_code ?? '',
      expected_count: tpl.expected_count ?? defaultExpected,
      report_code: tpl.report_code ?? '',
      course_link: tpl.course_link ?? '',
      attachment_url: tpl.attachment_url ?? '',
      survey_url: tpl.survey_url ?? '',
      allow_remote: tpl.allow_remote ? 1 : 0,
      need_checkout: tpl.need_checkout ? 1 : 0,
      description: tpl.description ?? '',
      note: tpl.note_default ?? getTemplatePurpose(tpl)
    };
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

  function getInitialValue(key, sourceObj) {
    if (sourceObj && sourceObj[key] !== undefined && sourceObj[key] !== null) {
      return sourceObj[key];
    }
    if (key === 'expected_count') return defaultExpected;
    if (key === 'start_time') return '08:00';
    if (key === 'end_time') return '09:00';
    if (key === 'host_unit_code') return '12700';
    return '';
  }

  function renderFieldInput(key, idPrefix, sourceObj, isTemplateMode = false) {
    const meta = fieldMeta[key] || { label: key, inputType: 'text', required: false, options: [] };
    const label = esc(meta.label || key);
    const isRequired = isTemplateMode && (key === 'course_date' || key === 'course_name')
      ? false
      : Boolean(meta.required);
    const reqAttr = isRequired ? 'required' : '';
    const val = getInitialValue(key, sourceObj);
    const fieldId = `${idPrefix}-${key}`;

    if (meta.inputType === 'checkbox') {
      return `
        <div class="form-group" style="display:flex; align-items:center;">
          <label style="display:flex; align-items:center; gap:6px; margin:0;">
            <input id="${fieldId}" type="checkbox" style="width:18px; height:18px;" ${val ? 'checked' : ''} />
            <span>${label}</span>
          </label>
        </div>
      `;
    }

    if (meta.inputType === 'textarea') {
      return `
        <div class="form-group" style="grid-column:1 / -1;">
          <label for="${fieldId}">${label}${isRequired ? ' *' : ''}</label>
          <textarea id="${fieldId}" rows="3" ${reqAttr}>${esc(val)}</textarea>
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
          <label for="${fieldId}">${label}${isRequired ? ' *' : ''}</label>
          <select id="${fieldId}" ${reqAttr}>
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
        <label for="${fieldId}">${label}${isRequired ? ' *' : ''}</label>
        <input id="${fieldId}" type="${inputType}" value="${esc(val)}" ${extraAttrs} ${reqAttr} />
      </div>
    `;
  }

  function readFormValuesFromScope(scopeEl, idPrefix) {
    const readVal = (key) => {
      const el = scopeEl.querySelector(`#${idPrefix}-${key}`);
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
  }

  function renderFieldMetaEditorHtml() {
    if (!showFieldMetaEditor) return '';
    return `
      <div style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
          <strong style="font-size:0.88rem;">課程欄位與下拉清單維護</strong>
          <button type="button" id="cf-save-meta-btn" class="btn btn-sm btn-success">儲存設定</button>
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
                <input type="text" class="cfm-opts" value="${esc(optsText)}" placeholder="下拉選項" style="padding:4px 6px; font-size:0.8rem;" />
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
    const map = templateToCourseValueMap(tpl);
    const setVal = (key, v) => {
      const el = q(`#cf-${key}`);
      if (!el || v === undefined || v === null) return;
      if (el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = String(v);
    };
    EDITABLE_COURSE_KEYS.forEach((k) => {
      if (k === 'course_date') return;
      setVal(k, map[k]);
    });
  }

  function openTemplateFormModal(q, initialId = '') {
    document.getElementById('tpl-form-modal')?.remove();
    if (!templates.length) {
      return alert('目前尚未建立任何模板');
    }

    let activeTplId = initialId || (q('#ac-tpl-select')?.value || '') || String(templates[0].template_id);

    const modal = document.createElement('div');
    modal.id = 'tpl-form-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1001; display:flex; align-items:center; justify-content:center; padding:14px;';

    const drawModal = () => {
      const tpl = templates.find((x) => String(x.template_id) === activeTplId) || templates[0];
      activeTplId = String(tpl.template_id);
      const purposeVal = getTemplatePurpose(tpl);
      const tplValues = templateToCourseValueMap(tpl);

      modal.innerHTML = `
        <div class="card" style="max-width:760px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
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
              <label for="tfm-tpl-name">模板名稱 *</label>
              <input id="tfm-tpl-name" type="text" required value="${esc(tpl.template_name || '')}" />
            </div>

            <div class="form-group" style="grid-column:1 / -1;">
              <label for="tfm-tpl-purpose">模板用途</label>
              <textarea id="tfm-tpl-purpose" rows="2">${esc(purposeVal)}</textarea>
            </div>

            ${EDITABLE_COURSE_KEYS.map((k) => renderFieldInput(k, 'tfm', tplValues, true)).join('')}

            <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; flex-wrap:wrap; justify-content:space-between; margin-top:6px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="submit" class="btn btn-sm btn-success">儲存模板</button>
                <button type="button" id="tfm-apply" class="btn btn-sm">套用至表單</button>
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
        const nameVal = (modal.querySelector('#tfm-tpl-name')?.value || '').trim();
        if (!nameVal) return;
        const purposeStr = (modal.querySelector('#tfm-tpl-purpose')?.value || '').trim();
        const f = readFormValuesFromScope(modal, 'tfm');

        const payloadBody = {
          template_name: nameVal,
          purpose: purposeStr,
          note_default: f.note || purposeStr,
          course_name_default: f.course_name,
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

        const ref = await apiFetch(`/api/admin/templates?_t=${Date.now()}`);
        if (ref.ok && Array.isArray(ref.data?.templates)) {
          templates = ref.data.templates;
          refreshTemplateSelect(q);
        }
        drawModal();
        const afterMsg = modal.querySelector('#tfm-msg');
        if (afterMsg) {
          afterMsg.className = 'msg ok';
          afterMsg.textContent = '已儲存';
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
          <h3 style="margin:0;">${editingCourse ? `編輯課程（${esc(editingCourse.course_id)}）` : '新增課程'}</h3>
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
            <input id="ac-new-tpl-purpose" type="text" placeholder="模板用途" style="flex:1; min-width:180px; padding:5px 8px; font-size:0.84rem;" />
            <button type="button" id="ac-save-tpl" class="btn btn-sm">存為新模板</button>
          </div>
        </div>

        <form id="adm-course-form" class="grid-2">
          <input id="ac-id" type="hidden" value="${esc(editingCourse?.course_id || '')}" />
          ${EDITABLE_COURSE_KEYS.map((k) => renderFieldInput(k, 'cf', editingCourse, false)).join('')}

          <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" class="btn btn-sm btn-success">儲存課程</button>
            <button type="button" id="ac-new-mode" class="btn btn-sm btn-secondary">新增模式</button>
            ${editingCourse ? `<button type="button" id="ac-delete-btn" class="btn btn-sm btn-danger">刪除課程</button>` : ''}
            <span id="ac-msg" class="msg" style="margin:0; align-self:center;"></span>
          </div>
        </form>
      </section>
    `;

    const q = (sel) => adminContainer.querySelector(sel);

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
          afterMsg.textContent = res.data?.message || '已儲存';
        }
        if (typeof refreshDisplay === 'function') await refreshDisplay();
      } else if (msg) {
        msg.className = 'msg err';
        msg.textContent = res.data?.error || '儲存失敗';
      }
    });

    q('#ac-new-mode')?.addEventListener('click', () => {
      renderAdminQrPage(adminContainer, { payload: { mode: 'new', course: null }, closeAdmin, refreshDisplay });
    });

    q('#ac-apply-tpl')?.addEventListener('click', () => {
      const tplId = q('#ac-tpl-select')?.value || '';
      const tpl = templates.find((t) => String(t.template_id) === tplId);
      if (!tpl) return alert('請先選擇模板');
      applyTemplateToCourseForm(q, tpl);
    });

    q('#ac-open-tpl-modal')?.addEventListener('click', () => {
      openTemplateFormModal(q, q('#ac-tpl-select')?.value || '');
    });

    q('#ac-save-tpl')?.addEventListener('click', async () => {
      const f = readFormValuesFromScope(adminContainer, 'cf');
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
        msg.textContent = `已建立「${tplName}」`;
      }
      const refreshTpl = await apiFetch(`/api/admin/templates?_t=${Date.now()}`);
      if (refreshTpl.ok && Array.isArray(refreshTpl.data?.templates)) {
        templates = refreshTpl.data.templates;
        refreshTemplateSelect(q);
      }
    });

    q('#ac-delete-btn')?.addEventListener('click', async () => {
      if (!editingCourse?.course_id) return;
      if (!confirm('確定刪除此課程？')) return;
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
      const body = readFormValuesFromScope(adminContainer, 'cf');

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
```[cite: 5, 11]

---

### 3. `js/admin-qr-display.js`

```javascript
import { apiFetch } from './api.js';

function getTodayStrTw() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function getNowHmTw() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date());
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function renderQrDisplayPane(container) {
  const todayStr = getTodayStrTw();
  const res = await apiFetch(`/api/courses?date=${encodeURIComponent(todayStr)}&_t=${Date.now()}`);
  let courses = res.ok && Array.isArray(res.data?.courses) ? res.data.courses : [];
  let showAllMode = false;

  if (courses.length === 0) {
    const allRes = await apiFetch(`/api/courses?_t=${Date.now()}`);
    courses = allRes.ok && Array.isArray(allRes.data?.courses) ? allRes.data.courses : [];
    showAllMode = true;
  }

  const nowHm = getNowHmTw();
  let selectedCourseId = courses[0]?.course_id || '';
  if (!showAllMode && courses.length > 0) {
    const ongoing = courses.find((c) => nowHm >= (c.start_time || '00:00') && nowHm <= (c.end_time || '23:59'));
    selectedCourseId = ongoing ? ongoing.course_id : courses[0].course_id;
  }

  let currentToken = '';
  let lastRefreshedAt = '';

  async function refreshQr(manual = true) {
    if (!selectedCourseId) return;
    const imgWrap = container.querySelector('#qr-img-wrap');
    if (imgWrap) imgWrap.innerHTML = '產生中...';

    const r = await apiFetch('/api/admin/qr/generate', {
      method: 'POST',
      body: JSON.stringify({
        course_id: selectedCourseId,
        manual
      })
    });

    if (r.ok && r.data?.qr?.token_id) {
      currentToken = r.data.qr.token_id;
      lastRefreshedAt = new Date().toLocaleTimeString('zh-TW', { hour12: false });
      renderQrImage();
    } else if (imgWrap) {
      imgWrap.innerHTML = `<div class="msg err">${esc(r.data?.error || '產生 QR Code 失敗')}</div>`;
    }
  }

  function renderQrImage() {
    const imgWrap = container.querySelector('#qr-img-wrap');
    const tokenEl = container.querySelector('#qr-token-text');
    const timeEl = container.querySelector('#qr-last-time');
    if (!imgWrap || !currentToken) return;

    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const checkinUrl = `${baseUrl}?qr_token=${encodeURIComponent(currentToken)}`;
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(checkinUrl)}`;

    imgWrap.innerHTML = `<img src="${qrSrc}" alt="簽到 QR Code" style="width:300px; height:300px; border:1px solid var(--border); border-radius:12px; padding:10px; background:#fff;" />`;
    if (tokenEl) tokenEl.textContent = currentToken;
    if (timeEl) timeEl.textContent = lastRefreshedAt || '-';
  }

  container.innerHTML = `
    <section class="card desktop-only" style="max-width:600px; margin:0 auto; text-align:center;">
      <h2 style="margin:0 0 12px;">顯示現場簽到 QR Code</h2>

      <div style="display:flex; gap:8px; justify-content:center; align-items:center; flex-wrap:wrap; margin-bottom:14px;">
        <select id="qr-course-select" style="min-width:260px; padding:6px 10px;">
          ${courses.map((c) => `
            <option value="${esc(c.course_id)}" ${c.course_id === selectedCourseId ? 'selected' : ''}>
              ${esc(c.course_date)} ${esc(c.start_time || '')}｜${esc(c.course_name)}
            </option>
          `).join('') || '<option value="">目前無課程</option>'}
        </select>
        <button type="button" id="btn-qr-manual-refresh" class="btn btn-sm">刷新 QR Code</button>
      </div>

      <div id="qr-img-wrap" style="min-height:320px; display:flex; align-items:center; justify-content:center; margin-bottom:10px;">
        產生中...
      </div>

      <div style="font-size:0.8rem; color:var(--muted);">
        更新時間：<strong id="qr-last-time">-</strong>｜代碼：<code id="qr-token-text">-</code>
      </div>
    </section>
  `;

  container.querySelector('#qr-course-select')?.addEventListener('change', async (e) => {
    selectedCourseId = e.target.value;
    await refreshQr(true);
  });

  container.querySelector('#btn-qr-manual-refresh')?.addEventListener('click', async () => {
    await refreshQr(true);
  });

  if (selectedCourseId) {
    await refreshQr(true);
  }
}
```[cite: 4]

---

這 3 個檔案已寫好，完成後告訴我，我再輸出最後一批（`js/system-admin.js`、`js/api.js`、`js/config.js`、`worker.js`）。
