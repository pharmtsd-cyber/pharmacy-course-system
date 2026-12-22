import { apiFetch, getUser, renderLayout, downloadExcelCsv } from './api.js';

let qrObj = null;

async function loadCoursesForQr() {
  const res = await apiFetch('/api/courses');
  if (!res.ok) return;
  const sel = document.getElementById('qr-course-select');
  sel.innerHTML = (res.data.courses || [])
    .map((c) => `<option value="${c.course_id}">${c.course_date} ${c.start_time}｜${c.course_name}</option>`)
    .join('');
}

document.getElementById('create-course-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('create-msg');
  const res = await apiFetch('/api/admin/courses', {
    method: 'POST',
    body: JSON.stringify({
      course_name: document.getElementById('c-name').value.trim(),
      instructor: document.getElementById('c-instructor').value.trim(),
      course_date: document.getElementById('c-date').value,
      start_time: document.getElementById('c-start').value,
      end_time: document.getElementById('c-end').value,
      expected_count: Number(document.getElementById('c-expected').value) || 0
    })
  });
  msg.className = res.ok ? 'msg ok' : 'msg err';
  msg.textContent = res.ok ? `已建立課程（${res.data.course_id}）` : (res.data.error || '建立失敗');
  if (res.ok) {
    e.target.reset();
    document.getElementById('c-start').value = '08:00';
    document.getElementById('c-end').value = '09:00';
    document.getElementById('c-expected').value = '30';
    await loadCoursesForQr();
  }
});

document.getElementById('btn-gen-qr')?.addEventListener('click', async () => {
  const course_id = document.getElementById('qr-course-select').value;
  const ttl_minutes = Number(document.getElementById('qr-ttl').value) || 20;
  if (!course_id) return;
  const res = await apiFetch('/api/admin/qr/generate', {
    method: 'POST',
    body: JSON.stringify({ course_id, ttl_minutes })
  });
  if (!res.ok) return alert(res.data.error || '產生失敗');
  document.getElementById('qr-result').textContent = `驗證碼：${res.data.qr.token_id}（有效 ${ttl_minutes} 分鐘）`;
  const box = document.getElementById('qr-canvas');
  box.innerHTML = '';
  if (typeof QRCode !== 'undefined') {
    qrObj = new QRCode(box, {
      text: `${location.origin}/checkin.html?qr_token=${encodeURIComponent(res.data.qr.token_id)}`,
      width: 180,
      height: 180
    });
  }
});

document.getElementById('btn-export-courses')?.addEventListener('click', async () => {
  const res = await apiFetch('/api/admin/export-data');
  if (res.ok) downloadExcelCsv(`femh_courses_${new Date().toISOString().slice(0, 10)}.csv`, res.data.courses || [], ['created_at', 'updated_at']);
});

async function init() {
  const user = getUser();
  renderLayout('admin');
  if (!user || !(user.is_edu_admin || user.is_sys_admin)) {
    document.getElementById('no-auth').classList.remove('hidden');
    return;
  }
  document.getElementById('admin-wrap').classList.remove('hidden');
  await loadCoursesForQr();
}

init();
