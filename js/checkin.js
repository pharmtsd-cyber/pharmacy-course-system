import { apiFetch } from './api.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function extractTokenFromScanText(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  try {
    const u = new URL(txt);
    return (u.searchParams.get('qr_token') || u.searchParams.get('token') || txt).trim();
  } catch {
    const m = txt.match(/(?:qr_token|token)=([^&\s]+)/i);
    return m ? decodeURIComponent(m[1]).trim() : txt;
  }
}

export async function renderCheckinPage(container, { user, refreshDisplay }) {
  let courses = [];
  let stream = null;
  let scanRafId = null;
  let submitting = false;

  const q = (sel) => container.querySelector(sel);

  function stopCamera() {
    if (scanRafId) {
      cancelAnimationFrame(scanRafId);
      scanRafId = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  }

  container.innerHTML = `
    <section class="card" style="max-width:640px; margin:0 auto;">
      <h2 style="margin-top:0;">課程簽到</h2>

      <div class="form-group">
        <label for="ck-course-select">選擇課程</label>
        <select id="ck-course-select"><option value="">載入中...</option></select>
      </div>

      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <button type="button" id="ck-scan-btn" class="btn btn-sm" style="flex:1 1 120px;">掃描 QR Code</button>
        <button type="button" id="ck-duty-btn" class="btn btn-sm btn-secondary" style="flex:1 1 100px;">值班打卡</button>
        <button type="button" id="ck-remote-btn" class="btn btn-sm btn-secondary" style="flex:1 1 100px;">遠端打卡</button>
      </div>

      <div id="ck-scanner-box" class="hidden" style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:10px;">
        <div id="ck-scan-status" style="font-size:0.82rem; color:var(--muted); margin-bottom:8px;"></div>
        <video id="ck-video" playsinline muted style="width:100%; max-height:220px; border-radius:8px; background:#000; margin-bottom:8px;"></video>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input id="ck-manual-token" type="text" placeholder="貼上或輸入 QR 驗證碼或網址" style="flex:1; min-width:170px;" />
          <button type="button" id="ck-submit-token" class="btn btn-sm btn-success">確認簽到</button>
          <button type="button" id="ck-stop-cam" class="btn btn-sm btn-secondary">關閉鏡頭</button>
        </div>
      </div>

      <div id="ck-msg" class="msg hidden"></div>
    </section>
  `;

  function showMsg(type, text) {
    const el = q('#ck-msg');
    if (!el) return;
    el.className = `msg ${type}`;
    el.textContent = text;
    el.classList.remove('hidden');
  }

  async function submitCheckin(payload) {
    if (submitting) return;
    submitting = true;
    showMsg('', '打卡處理中...');
    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        showMsg('err', res.data?.error || '打卡失敗');
        return;
      }
      alert(res.data?.message || '打卡完成');
      if (typeof refreshDisplay === 'function') await refreshDisplay();
    } finally {
      submitting = false;
    }
  }

  async function startCameraScanner(courseId) {
    const scannerBox = q('#ck-scanner-box');
    const videoEl = q('#ck-video');
    const statusEl = q('#ck-scan-status');
    if (!scannerBox || !videoEl) return;

    scannerBox.classList.remove('hidden');
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      if (statusEl) statusEl.textContent = '請直接輸入或貼上 QR 驗證碼';
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      videoEl.srcObject = stream;
      await videoEl.play();

      const hasDetector = typeof window.BarcodeDetector === 'function';
      const detector = hasDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

      if (!detector) {
        if (statusEl) statusEl.textContent = '請掃描後貼上驗證碼或網址';
        return;
      }
      if (statusEl) statusEl.textContent = '掃描中...';

      const tick = async () => {
        if (!stream || videoEl.readyState < 2) {
          scanRafId = requestAnimationFrame(tick);
          return;
        }
        try {
          const codes = await detector.detect(videoEl);
          if (codes && codes.length > 0) {
            const token = extractTokenFromScanText(codes[0].rawValue || '');
            if (token) {
              stopCamera();
              await submitCheckin({ course_id: courseId, checkin_type: 'onsite', qr_token: token });
              return;
            }
          }
        } catch {}
        scanRafId = requestAnimationFrame(tick);
      };
      scanRafId = requestAnimationFrame(tick);
    } catch {
      if (statusEl) statusEl.textContent = '無法啟動相機，請改用輸入或貼上 QR 驗證碼';
    }
  }

  q('#ck-scan-btn')?.addEventListener('click', () => {
    const cid = q('#ck-course-select')?.value || '';
    startCameraScanner(cid);
  });

  q('#ck-stop-cam')?.addEventListener('click', () => {
    stopCamera();
    q('#ck-scanner-box')?.classList.add('hidden');
  });

  q('#ck-submit-token')?.addEventListener('click', async () => {
    const cid = q('#ck-course-select')?.value || '';
    const token = extractTokenFromScanText(q('#ck-manual-token')?.value || '');
    if (!token) return showMsg('err', '請先掃描或輸入 QR 驗證碼');
    await submitCheckin({ course_id: cid, checkin_type: 'onsite', qr_token: token });
  });

  q('#ck-duty-btn')?.addEventListener('click', async () => {
    const cid = q('#ck-course-select')?.value || '';
    if (!cid) return showMsg('err', '請先選擇課程');
    const c = courses.find((x) => x.course_id === cid);
    if (!confirm(`確定送出「${c?.course_name || cid}」值班打卡？`)) return;
    await submitCheckin({ course_id: cid, checkin_type: 'duty_remote' });
  });

  q('#ck-remote-btn')?.addEventListener('click', async () => {
    const cid = q('#ck-course-select')?.value || '';
    if (!cid) return showMsg('err', '請先選擇課程');
    const c = courses.find((x) => x.course_id === cid);
    if (!confirm(`確定送出「${c?.course_name || cid}」遠端打卡？`)) return;
    await submitCheckin({ course_id: cid, checkin_type: 'remote' });
  });

  const cRes = await apiFetch(`/api/courses?_t=${Date.now()}`);
  courses = cRes.ok ? (cRes.data?.courses || []) : [];
  const sel = q('#ck-course-select');
  if (sel) {
    sel.innerHTML = courses.length
      ? courses.map((c) => `<option value="${esc(c.course_id)}">${esc(c.course_date || '')} ${esc(c.start_time || '')}｜${esc(c.course_name)}</option>`).join('')
      : '<option value="">目前無可簽到課程</option>';
  }

  return () => {
    stopCamera();
  };
}
