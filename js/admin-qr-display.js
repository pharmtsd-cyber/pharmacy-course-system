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
  let secondsLeft = 60;
  let timerId = null;
  let disposed = false;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  async function refreshQr(manual = false) {
    if (disposed || !selectedCourseId) return;
    const r = await apiFetch('/api/admin/qr/generate', {
      method: 'POST',
      body: JSON.stringify({
        course_id: selectedCourseId,
        ttl_seconds: 60,
        manual
      })
    });
    if (disposed) return;

    if (r.ok && r.data?.qr?.token_id) {
      currentToken = r.data.qr.token_id;
      secondsLeft = 60;
      renderQrImage();
    } else {
      const box = container.querySelector('#qr-img-wrap');
      if (box) box.innerHTML = `<div class="msg err">${esc(r.data?.error || '產生 QR Code 失敗')}</div>`;
    }
  }

  function renderQrImage() {
    if (disposed) return;
    const imgWrap = container.querySelector('#qr-img-wrap');
    const tokenEl = container.querySelector('#qr-token-text');
    const secEl = container.querySelector('#qr-countdown');
    if (!imgWrap || !currentToken) return;

    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const checkinUrl = `${baseUrl}?qr_token=${encodeURIComponent(currentToken)}`;
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(checkinUrl)}`;

    imgWrap.innerHTML = `<img src="${qrSrc}" alt="簽到 QR Code" style="width:280px; height:280px; border:1px solid var(--border); border-radius:12px; padding:10px; background:#fff;" />`;
    if (tokenEl) tokenEl.textContent = currentToken;
    if (secEl) secEl.textContent = `${secondsLeft} 秒`;
  }

  function startCountdown() {
    stopTimer();
    timerId = setInterval(async () => {
      if (disposed) {
        stopTimer();
        return;
      }
      secondsLeft -= 1;
      const secEl = container.querySelector('#qr-countdown');
      if (secEl) secEl.textContent = `${Math.max(0, secondsLeft)} 秒`;
      if (secondsLeft <= 0) {
        await refreshQr(false);
      }
    }, 1000);
  }

  function draw() {
    container.innerHTML = `
      <section class="card" style="max-width:560px; margin:0 auto; text-align:center;">
        <h2 style="margin:0 0 12px;">顯示現場簽到 QR Code</h2>

        <div style="display:flex; gap:8px; justify-content:center; align-items:center; flex-wrap:wrap; margin-bottom:14px;">
          <select id="qr-course-select" style="min-width:260px; padding:6px 10px;">
            ${courses.map((c) => `
              <option value="${esc(c.course_id)}" ${c.course_id === selectedCourseId ? 'selected' : ''}>
                ${esc(c.course_date)} ${esc(c.start_time || '')}｜${esc(c.course_name)}
              </option>
            `).join('') || '<option value="">目前無課程</option>'}
          </select>
          <button type="button" id="btn-qr-manual-refresh" class="btn btn-sm">立即刷新（作廢舊碼）</button>
        </div>

        <div id="qr-img-wrap" style="min-height:300px; display:flex; align-items:center; justify-content:center; margin-bottom:10px;">
          產生中...
        </div>

        <div style="font-size:0.95rem; margin-bottom:6px;">
          自動更新倒數：<strong id="qr-countdown" style="color:var(--primary, #0284c7);">60 秒</strong>
        </div>
        <div style="font-size:0.8rem; color:var(--muted);">
          代碼：<code id="qr-token-text">-</code>（自動刷新保留 10 秒緩衝，手動刷新立刻作廢舊碼）
        </div>
      </section>
    `;

    container.querySelector('#qr-course-select')?.addEventListener('change', async (e) => {
      selectedCourseId = e.target.value;
      await refreshQr(true);
      startCountdown();
    });

    container.querySelector('#btn-qr-manual-refresh')?.addEventListener('click', async () => {
      await refreshQr(true);
      startCountdown();
    });
  }

  draw();
  if (selectedCourseId) {
    await refreshQr(true);
    startCountdown();
  }

  return () => {
    disposed = true;
    stopTimer();
  };
}
