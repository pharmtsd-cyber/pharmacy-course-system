import { apiFetch, downloadExcelCsv } from './api.js';

export async function renderAdminQrPage(container) {
  container.innerHTML = `
    <section class="card">
      <h2 style="margin-top:0;">新增課程</h2>
      <form id="adm-create-form" class="grid-2">
        <div class="form-group"><label>課程名稱 *</label><input id="ac-name" type="text" required /></div>
        <div class="form-group"><label>授課講師</label><input id="ac-inst" type="text" /></div>
        <div class="form-group"><label>上課日期 *</label><input id="ac-date" type="date" required /></div>
        <div class="form-group"><label>開始時間 *</label><input id="ac-start" type="time" value="08:00" required /></div>
        <div class="form-group"><label>結束時間 *</label><input id="ac-end" type="time" value="09:00" required /></div>
        <div class="form-group"><label>應到人數</label><input id="ac-exp" type="number" value="30" min="0" /></div>
        <div class="form-group" style="grid-column:1 / -1;">
          <button type="submit" class="btn btn-sm">建立課程</button>
          <div id="ac-msg" class="msg"></div>
        </div>
      </form>
    </section>

    <section class="card">
      <h2 style="margin-top:0;">現場隨機 QR Code 產生</h2>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <select id="adm-qr-sel" style="max-width:420px;"></select>
        <input id="adm-qr-ttl" type="number" value="20" min="1" max="180" style="width:90px;" />
        <button type="button" id="adm-qr-btn" class="btn btn-sm">產生 QR Code</button>
        <button type="button" id="adm-csv-btn" class="btn btn-sm btn-success">匯出課程 CSV</button>
      </div>
      <div id="adm-qr-text" style="font-size:0.9rem; font-weight:700;"></div>
      <div id="adm-qr-box" style="margin-top:10px;"></div>
    </section>
  `;

  async function loadCourses() {
    const res = await apiFetch('/api/courses');
    if (!res.ok) return;
    document.getElementById('adm-qr-sel').innerHTML = (res.data.courses || [])
      .map((c) => `<option value="${c.course_id}">${c.course_date} ${c.start_time}｜${c.course_name}</option>`)
      .join('');
  }

  document.getElementById('adm-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('ac-msg');
    const res = await apiFetch('/api/admin/courses', {
      method: 'POST',
      body: JSON.stringify({
        course_name: document.getElementById('ac-name').value.trim(),
        instructor: document.getElementById('ac-inst').value.trim(),
        course_date: document.getElementById('ac-date').value,
        start_time: document.getElementById('ac-start').value,
        end_time: document.getElementById('ac-end').value,
        expected_count: Number(document.getElementById('ac-exp').value) || 0
      })
    });
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? `已建立課程（${res.data.course_id}）` : (res.data.error || '建立失敗');
    if (res.ok) {
      e.target.reset();
      document.getElementById('ac-start').value = '08:00';
      document.getElementById('ac-end').value = '09:00';
      document.getElementById('ac-exp').value = '30';
      await loadCourses();
    }
  });

  document.getElementById('adm-qr-btn').addEventListener('click', async () => {
    const course_id = document.getElementById('adm-qr-sel').value;
    const ttl_minutes = Number(document.getElementById('adm-qr-ttl').value) || 20;
    if (!course_id) return;
    const res = await apiFetch('/api/admin/qr/generate', {
      method: 'POST',
      body: JSON.stringify({ course_id, ttl_minutes })
    });
    if (!res.ok) return alert(res.data.error || '產生失敗');
    document.getElementById('adm-qr-text').textContent = `驗證碼：${res.data.qr.token_id}（有效 ${ttl_minutes} 分鐘）`;
    const box = document.getElementById('adm-qr-box');
    box.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      new QRCode(box, {
        text: `${location.origin}/?qr_token=${encodeURIComponent(res.data.qr.token_id)}#checkin`,
        width: 180,
        height: 180
      });
    }
  });

  document.getElementById('adm-csv-btn').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/export-data');
    if (res.ok) downloadExcelCsv(`femh_courses_${new Date().toISOString().slice(0, 10)}.csv`, res.data.courses || [], ['created_at', 'updated_at']);
  });

  await loadCourses();
}
