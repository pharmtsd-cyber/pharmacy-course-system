import { apiFetch, fileUrl } from './api.js';

let allCourses = [];
let selectedCourseId = null;
let selectedCourseThumbKey = '';
let templates = [];
let qrTimer = null;

function getCurrentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

async function uploadImageFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await apiFetch('/api/admin/upload-image', { method: 'POST', body: fd });
  if (!res.ok) throw new Error(res.data.error || '圖片上傳失敗');
  return res.data.key;
}

export async function syncExpectedHeadcount() {
  const res = await apiFetch('/api/admin/active-headcount');
  if (!res.ok) return;
  const expEl = document.getElementById('c-expected');
  if (expEl) expEl.value = Number(res.data.active_headcount) || 0;
}

export function populateCourseMetaSelects(metaData) {
  const locHtml = (metaData.locations || [])
    .map((l) => `<option value="${l.location_code}">${l.location_name}</option>`).join('');
  document.getElementById('c-location').innerHTML = locHtml;
  document.getElementById('e-location').innerHTML = locHtml;

  const opts = metaData.options || [];
  const cats = opts.filter((o) => o.category === 'course_category');
  const trains = opts.filter((o) => o.category === 'train_code');
  const credits = opts.filter((o) => o.category === 'credit_code');

  const catHtml = cats.map((o) => `<option value="${o.code}">${o.name}</option>`).join('');
  const trainHtml = trains.map((o) => `<option value="${o.code}">${o.code} ${o.name}</option>`).join('');
  const creditHtml = credits.map((o) => `<option value="${o.code}">${o.code} ${o.name}</option>`).join('');

  ['c-location', 'c-category', 'c-train', 'c-credit'].forEach((id, idx) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = [locHtml, catHtml, trainHtml, creditHtml][idx];
    if (el.options.length > 0) el.selectedIndex = 0;
  });

  ['e-location', 'e-category', 'e-train', 'e-credit'].forEach((id, idx) => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = [locHtml, catHtml, trainHtml, creditHtml][idx];
    if (prev && Array.from(el.options).some((o) => o.value === prev)) {
      el.value = prev;
    } else if (el.options.length > 0) {
      el.selectedIndex = 0;
    }
  });
}

async function loadTemplates() {
  const res = await apiFetch('/api/admin/templates');
  if (!res.ok) return;
  templates = res.data.templates || [];
  const sel = document.getElementById('template-select');
  sel.innerHTML =
    `<option value="">-- 不套用範本（預設） --</option>` +
    templates.map((t) => `<option value="${t.template_id}">${t.template_name}</option>`).join('');
  sel.selectedIndex = 0;
}

async function loadCourses(month = '') {
  const q = month ? `?month=${encodeURIComponent(month)}` : '';
  const res = await apiFetch(`/api/courses${q}`);
  if (!res.ok) return;
  allCourses = res.data.courses || [];
  renderLeftCourseList();
}

function renderLeftCourseList() {
  const kw = document.getElementById('filter-keyword').value.trim().toLowerCase();
  const filtered = allCourses.filter((c) => {
    if (!kw) return true;
    return `${c.course_name || ''} ${c.instructor || ''} ${c.credit_code || ''} ${c.course_date || ''}`.toLowerCase().includes(kw);
  });

  const listEl = document.getElementById('left-course-list');
  if (!filtered.length) {
    listEl.innerHTML = `<p style="color:var(--muted); font-size:0.9rem;">查無符合條件的課程</p>`;
    return;
  }

  listEl.innerHTML = filtered.map((c) => `
    <button type="button" class="course-pick-item ${c.course_id === selectedCourseId ? 'selected' : ''}" data-pick="${c.course_id}">
      <div style="font-size:0.8rem; color:var(--muted);">${c.course_date} ${c.start_time}-${c.end_time}（${c.duration_minutes}分）</div>
      <div style="font-weight:700; margin-top:2px;">${c.course_name}</div>
      <div style="font-size:0.82rem; color:var(--muted); margin-top:2px;">${c.instructor || '未定'} ｜ ${c.credit_code || '無積點'}</div>
    </button>
  `).join('');

  listEl.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => selectCourse(btn.dataset.pick));
  });
}

async function selectCourse(courseId) {
  selectedCourseId = courseId;
  renderLeftCourseList();
  const c = allCourses.find((item) => item.course_id === courseId);
  if (!c) return;

  document.getElementById('right-empty').classList.add('hidden');
  document.getElementById('right-active').classList.remove('hidden');
  document.getElementById('edit-course-msg').textContent = '';

  selectedCourseThumbKey = c.thumb_r2_key || '';
  const previewEl = document.getElementById('e-thumb-preview');
  if (selectedCourseThumbKey) {
    previewEl.src = fileUrl(selectedCourseThumbKey);
    previewEl.classList.remove('hidden');
  } else {
    previewEl.classList.add('hidden');
  }

  document.getElementById('e-id').value = c.course_id;
  document.getElementById('e-name').value = c.course_name || '';
  document.getElementById('e-instructor').value = c.instructor || '';
  document.getElementById('e-date').value = c.course_date || '';
  if (c.location_code) document.getElementById('e-location').value = c.location_code;
  document.getElementById('e-start').value = c.start_time || '08:00';
  document.getElementById('e-end').value = c.end_time || '09:00';
  document.getElementById('e-duration').value = c.duration_minutes || 60;
  document.getElementById('e-expected').value = c.expected_count ?? 0;
  if (c.course_category) document.getElementById('e-category').value = c.course_category;
  if (c.train_code) document.getElementById('e-train').value = c.train_code;
  if (c.credit_code) document.getElementById('e-credit').value = c.credit_code;
  document.getElementById('e-attachment').value = c.attachment_url || '';
  document.getElementById('e-survey').value = c.survey_url || '';
  document.getElementById('e-thumb').value = '';
  document.getElementById('e-remote').checked = Boolean(c.allow_remote);
  document.getElementById('e-checkout').checked = Boolean(c.need_checkout);
  document.getElementById('e-desc').value = c.description || '';
  document.getElementById('e-note').value = c.note || '';

  await loadCourseReviews(courseId);
}

async function loadCourseReviews(courseId) {
  const box = document.getElementById('course-review-list');
  const res = await apiFetch(`/api/admin/remote-reviews?course_id=${encodeURIComponent(courseId)}`);
  if (!res.ok) {
    box.innerHTML = `<span style="color:var(--danger);">載入失敗</span>`;
    return;
  }
  const list = res.data.pending || [];
  if (!list.length) {
    box.innerHTML = `<p style="color:var(--muted); font-size:0.88rem; margin:0;">此課程目前無待覆核的遠距簽到</p>`;
    return;
  }
  box.innerHTML = list.map((r) => `
    <div class="review-item">
      <div>
        <strong>${r.user_name}</strong>（${r.user_id}）<br>
        <span style="font-size:0.82rem; color:var(--muted);">距亞東 ${r.distance_meters ?? '-'}m ｜ <a href="https://www.google.com/maps?q=${r.lat},${r.lng}" target="_blank">地圖</a></span>
      </div>
      <div style="display:flex; gap:6px;">
        <button type="button" class="btn btn-sm btn-success" data-rv="approved||${r.record_id}">核准</button>
        <button type="button" class="btn btn-sm btn-danger" data-rv="rejected||${r.record_id}">駁回</button>
      </div>
    </div>
  `).join('');

  box.querySelectorAll('[data-rv]').forEach((b) => {
    b.addEventListener('click', async () => {
      const [decision, record_id] = b.dataset.rv.split('||');
      const r = await apiFetch('/api/admin/remote-reviews/decide', {
        method: 'POST',
        body: JSON.stringify({ record_id, decision })
      });
      if (r.ok) await loadCourseReviews(courseId);
    });
  });
}

async function loadTeamsStatus() {
  const box = document.getElementById('teams-status-box');
  const res = await apiFetch('/api/admin/teams/status');
  if (!res.ok) return;
  const d = res.data;
  const log = d.tomorrow_log;
  box.innerHTML = `<div>${log
    ? `明日（${d.tomorrow_date}）狀態：<strong>${log.status}</strong>（課程數：${log.course_count}，最近更新：${log.sent_at}）`
    : `明日（${d.tomorrow_date}）尚未產生推播紀錄（每日 09:00 自動執行）`}</div>`;
}

export async function initCourseAdmin() {
  const monthStr = getCurrentMonthStr();
  document.getElementById('filter-month').value = monthStr;
  document.getElementById('c-date').value = new Date().toISOString().slice(0, 10);

  document.getElementById('template-select').addEventListener('change', (e) => {
    const tpl = templates.find((t) => t.template_id === e.target.value);
    if (!tpl) return;
    if (tpl.course_name_default) document.getElementById('c-name').value = tpl.course_name_default;
    if (tpl.instructor_default) document.getElementById('c-instructor').value = tpl.instructor_default;
    if (tpl.start_time_default) document.getElementById('c-start').value = tpl.start_time_default;
    if (tpl.end_time_default) document.getElementById('c-end').value = tpl.end_time_default;
    document.getElementById('c-duration').value = tpl.duration_minutes_default || 60;
    if (tpl.location_code) document.getElementById('c-location').value = tpl.location_code;
    if (tpl.course_category) document.getElementById('c-category').value = tpl.course_category;
    if (tpl.train_code) document.getElementById('c-train').value = tpl.train_code;
    if (tpl.credit_code) document.getElementById('c-credit').value = tpl.credit_code;
    document.getElementById('c-remote').checked = Boolean(tpl.allow_remote);
    document.getElementById('c-checkout').checked = Boolean(tpl.need_checkout);
    if (tpl.attachment_url) document.getElementById('c-attachment').value = tpl.attachment_url;
    if (tpl.survey_url) document.getElementById('c-survey').value = tpl.survey_url;
    if (tpl.description) document.getElementById('c-desc').value = tpl.description;
    if (tpl.note_default) document.getElementById('c-note').value = tpl.note_default;
  });

  document.getElementById('btn-save-template').addEventListener('click', async () => {
    const name = document.getElementById('new-template-name').value.trim();
    if (!name) return alert('請先輸入範本名稱');
    const res = await apiFetch('/api/admin/templates', {
      method: 'POST',
      body: JSON.stringify({
        template_name: name,
        course_name_default: document.getElementById('c-name').value.trim(),
        instructor_default: document.getElementById('c-instructor').value.trim(),
        start_time_default: document.getElementById('c-start').value,
        end_time_default: document.getElementById('c-end').value,
        duration_minutes_default: Number(document.getElementById('c-duration').value),
        expected_count: Number(document.getElementById('c-expected').value),
        location_code: document.getElementById('c-location').value,
        course_category: document.getElementById('c-category').value,
        train_code: document.getElementById('c-train').value,
        credit_code: document.getElementById('c-credit').value,
        allow_remote: document.getElementById('c-remote').checked,
        need_checkout: document.getElementById('c-checkout').checked,
        attachment_url: document.getElementById('c-attachment').value.trim(),
        survey_url: document.getElementById('c-survey').value.trim(),
        description: document.getElementById('c-desc').value.trim(),
        note_default: document.getElementById('c-note').value.trim()
      })
    });
    if (res.ok) {
      document.getElementById('new-template-name').value = '';
      await loadTemplates();
      alert('已儲存為課程範本！');
    }
  });

  document.getElementById('edit-course-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('e-id').value;
    const msgEl = document.getElementById('edit-course-msg');
    msgEl.className = 'msg';
    msgEl.textContent = '儲存中...';

    try {
      let thumbKey = selectedCourseThumbKey;
      const file = document.getElementById('e-thumb').files?.[0];
      if (file) thumbKey = await uploadImageFile(file);

      const res = await apiFetch(`/api/admin/courses/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          course_name: document.getElementById('e-name').value.trim(),
          instructor: document.getElementById('e-instructor').value.trim(),
          course_date: document.getElementById('e-date').value,
          location_code: document.getElementById('e-location').value,
          start_time: document.getElementById('e-start').value,
          end_time: document.getElementById('e-end').value,
          duration_minutes: Number(document.getElementById('e-duration').value),
          expected_count: Number(document.getElementById('e-expected').value),
          course_category: document.getElementById('e-category').value,
          train_code: document.getElementById('e-train').value,
          credit_code: document.getElementById('e-credit').value,
          attachment_url: document.getElementById('e-attachment').value.trim(),
          survey_url: document.getElementById('e-survey').value.trim(),
          thumb_r2_key: thumbKey,
          allow_remote: document.getElementById('e-remote').checked,
          need_checkout: document.getElementById('e-checkout').checked,
          description: document.getElementById('e-desc').value.trim(),
          note: document.getElementById('e-note').value.trim()
        })
      });

      if (!res.ok) {
        msgEl.className = 'msg err';
        msgEl.textContent = res.data.error || '更新失敗';
        return;
      }
      msgEl.className = 'msg ok';
      msgEl.textContent = '課程設定已更新！';
      await loadCourses(document.getElementById('filter-month').value);
      await selectCourse(id);
    } catch (err) {
      msgEl.className = 'msg err';
      msgEl.textContent = err.message || '更新失敗';
    }
  });

  document.getElementById('btn-delete-course').addEventListener('click', async () => {
    if (!selectedCourseId) return;
  
    const targetCourse = allCourses.find((item) => item.course_id === selectedCourseId);
    const cName = targetCourse?.course_name || selectedCourseId;
    const cDate = targetCourse?.course_date || '';
  
    const warnMsg = [
      `⚠️ 嚴重警告：即將永久刪除課程！`,
      `課程名稱：${cName}${cDate ? `（${cDate}）` : ''}`,
      ``,
      `此操作將會「連同本課程的所有簽到紀錄、現場 QR 驗證碼與人員追蹤紀錄」一併刪除，且刪除後無法復原！`,
      ``,
      `請再次確認是否要繼續刪除？`
    ].join('\n');
  
    if (!confirm(warnMsg)) return;
  
    const msgEl = document.getElementById('edit-course-msg');
    msgEl.className = 'msg';
    msgEl.textContent = '正在刪除課程與相關簽到紀錄...';
  
    const res = await apiFetch(`/api/admin/courses/${encodeURIComponent(selectedCourseId)}`, {
      method: 'DELETE'
    });
  
    if (!res.ok) {
      msgEl.className = 'msg err';
      msgEl.textContent = res.data.error || '刪除失敗';
      return;
    }
  
    const delCount = res.data.deleted_records_count ?? 0;
    selectedCourseId = null;
    document.getElementById('right-active').classList.add('hidden');
    document.getElementById('right-empty').classList.remove('hidden');
  
    await loadCourses(document.getElementById('filter-month').value);
    alert(`已刪除課程「${res.data.course_name || cName}」，並連同移除 ${delCount} 筆簽到紀錄。`);
  });

  document.getElementById('btn-gen-qr').addEventListener('click', async () => {
    if (!selectedCourseId) return;
    const ttl = Number(document.getElementById('qr-ttl').value) || 20;
    const res = await apiFetch('/api/admin/qr/generate', {
      method: 'POST',
      body: JSON.stringify({ course_id: selectedCourseId, ttl_minutes: ttl })
    });
    if (!res.ok) return alert(res.data.error || '產生失敗');

    const { token_id, expires_at } = res.data.qr;
    const qrUrl = `${location.origin}/checkin.html?qr_token=${encodeURIComponent(token_id)}`;
    document.getElementById('qr-box').classList.remove('hidden');
    document.getElementById('qr-token-text').textContent = token_id;

    const canvasEl = document.getElementById('qr-canvas');
    canvasEl.innerHTML = '';
    if (typeof window.QRCode !== 'undefined') new window.QRCode(canvasEl, { text: qrUrl, width: 180, height: 180 });

    if (qrTimer) clearInterval(qrTimer);
    const expMs = new Date(expires_at).getTime();
    const tick = () => {
      const left = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
      const m = String(Math.floor(left / 60)).padStart(2, '0');
      const s = String(left % 60).padStart(2, '0');
      document.getElementById('qr-countdown').textContent = left > 0 ? `剩餘有效：${m}:${s}` : '已逾時，請刷新';
    };
    tick();
    qrTimer = setInterval(tick, 1000);
  });

  document.getElementById('btn-manual-teams').addEventListener('click', async () => {
    const msgEl = document.getElementById('teams-action-msg');
    msgEl.className = 'msg';
    msgEl.textContent = '推播執行中...';
    const res = await apiFetch('/api/admin/teams/test-notify', { method: 'POST' });
    msgEl.className = res.ok ? 'msg ok' : 'msg err';
    msgEl.textContent = res.ok ? `推播結果：${JSON.stringify(res.data.result)}` : (res.data.error || '推播失敗');
    if (res.ok) await loadTeamsStatus();
  });

  const calcCreateDur = () => {
    const s = document.getElementById('c-start').value;
    const e = document.getElementById('c-end').value;
    if (!s || !e) return;
    const [sh, sm] = s.split(':').map(Number);
    const [eh, em] = e.split(':').map(Number);
    const diff = (eh * 60 + em) - (sh * 60 + sm);
    document.getElementById('c-duration').value = diff > 0 ? diff : 0;
  };
  document.getElementById('c-start').addEventListener('change', calcCreateDur);
  document.getElementById('c-end').addEventListener('change', calcCreateDur);

  document.getElementById('create-course-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('create-course-msg');
    msgEl.className = 'msg';
    msgEl.textContent = '建立中...';
    try {
      let thumbKey = '';
      const thumbFile = document.getElementById('c-thumb').files?.[0];
      if (thumbFile) thumbKey = await uploadImageFile(thumbFile);

      const res = await apiFetch('/api/admin/courses', {
        method: 'POST',
        body: JSON.stringify({
          course_name: document.getElementById('c-name').value.trim(),
          instructor: document.getElementById('c-instructor').value.trim(),
          course_date: document.getElementById('c-date').value,
          location_code: document.getElementById('c-location').value,
          start_time: document.getElementById('c-start').value,
          end_time: document.getElementById('c-end').value,
          duration_minutes: Number(document.getElementById('c-duration').value),
          expected_count: Number(document.getElementById('c-expected').value),
          course_category: document.getElementById('c-category').value,
          train_code: document.getElementById('c-train').value,
          credit_code: document.getElementById('c-credit').value,
          attachment_url: document.getElementById('c-attachment').value.trim(),
          survey_url: document.getElementById('c-survey').value.trim(),
          thumb_r2_key: thumbKey,
          allow_remote: document.getElementById('c-remote').checked,
          need_checkout: document.getElementById('c-checkout').checked,
          description: document.getElementById('c-desc').value.trim(),
          note: document.getElementById('c-note').value.trim()
        })
      });
      if (!res.ok) {
        msgEl.className = 'msg err';
        msgEl.textContent = res.data.error || '建立失敗';
        return;
      }
      msgEl.className = 'msg ok';
      msgEl.textContent = `課程已建立（時數 ${res.data.duration_minutes} 分鐘）`;
      document.getElementById('c-name').value = '';
      document.getElementById('c-attachment').value = '';
      document.getElementById('c-survey').value = '';
      document.getElementById('c-thumb').value = '';
      document.getElementById('c-desc').value = '';
      await Promise.all([loadCourses(document.getElementById('filter-month').value), syncExpectedHeadcount()]);
    } catch (err) {
      msgEl.className = 'msg err';
      msgEl.textContent = err.message || '建立失敗';
    }
  });

  document.getElementById('filter-month').addEventListener('change', (e) => loadCourses(e.target.value));
  document.getElementById('btn-show-all-months').addEventListener('click', () => {
    document.getElementById('filter-month').value = '';
    loadCourses('');
  });
  document.getElementById('filter-keyword').addEventListener('input', renderLeftCourseList);

  await Promise.all([loadTemplates(), loadCourses(monthStr), loadTeamsStatus(), syncExpectedHeadcount()]);
}
