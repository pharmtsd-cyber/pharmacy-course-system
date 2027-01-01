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
  const res = await apiFetch(`/api/courses?date=${encodeURIComponent(todayStr)}`);
  let courses = res.ok && Array.isArray(res.data?.courses) ? res.data.courses : [];
  let showAllMode = false;

  if (courses.length === 0) {
    const allRes = await apiFetch('/api/courses');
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

      <div style="font-size:0.88rem; margin-bottom:6px; color:var(--muted);">
        刷新模式：<strong>手動刷新</strong>（僅於進入畫面、切換課程或點擊「刷新 QR Code」時更新，舊條碼立即作廢）
      </div>
      <div style="font-size:0.8rem; color:var(--muted);">
        最後產生時間：<strong id="qr-last-time">-</strong>｜代碼：<code id="qr-token-text">-</code>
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
