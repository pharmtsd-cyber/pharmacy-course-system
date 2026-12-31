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

export function openCourseDetailModal(course, { onSuccess } = {}) {
  document.getElementById('course-detail-modal')?.remove();
  if (!course) return;

  let stream = null;
  let scanRafId = null;
  let submitting = false;

  const stopCamera = () => {
    if (scanRafId) {
      cancelAnimationFrame(scanRafId);
      scanRafId = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };

  const closeModal = () => {
    stopCamera();
    document.getElementById('course-detail-modal')?.remove();
  };

  const submitCheckin = async (payload) => {
    if (submitting) return;
    submitting = true;
    const msgEl = document.getElementById('ccm-msg');
    if (msgEl) {
      msgEl.className = 'msg';
      msgEl.textContent = '打卡處理中...';
    }

    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        if (msgEl) {
          msgEl.className = 'msg err';
          msgEl.textContent = res.data?.error || '打卡失敗';
        }
        return;
      }
      alert(res.data?.message || '打卡完成');
      closeModal();
      if (typeof onSuccess === 'function') await onSuccess();
    } finally {
      submitting = false;
    }
  };

  const startCameraScanner = async () => {
    const scannerBox = document.getElementById('ccm-scanner-box');
    const videoEl = document.getElementById('ccm-video');
    const statusEl = document.getElementById('ccm-scan-status');
    if (!scannerBox || !videoEl) return;

    scannerBox.classList.remove('hidden');
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      if (statusEl) statusEl.textContent = '此裝置不支援相機，請直接於下方輸入或貼上 QR 驗證碼';
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      videoEl.srcObject = stream;
      await videoEl.play();

      const hasDetector = typeof window.BarcodeDetector === 'function';
      const detector = hasDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

      if (!detector) {
        if (statusEl) statusEl.textContent = '相機已開啟（若無法自動辨識，請掃描後貼上驗證碼或網址）';
        return;
      }

      if (statusEl) statusEl.textContent = '請將鏡頭對準現場 QR Code...';

      const tick = async () => {
        if (!stream || videoEl.readyState < 2) {
          scanRafId = requestAnimationFrame(tick);
          return;
        }
        try {
          const codes = await detector.detect(videoEl);
          if (codes && codes.length > 0) {
            const rawVal = codes[0].rawValue || '';
            const token = extractTokenFromScanText(rawVal);
            if (token) {
              stopCamera();
              await submitCheckin({
                course_id: course.course_id,
                checkin_type: 'onsite',
                qr_token: token
              });
              return;
            }
          }
        } catch {}
        scanRafId = requestAnimationFrame(tick);
      };

      scanRafId = requestAnimationFrame(tick);
    } catch {
      if (statusEl) statusEl.textContent = '無法啟動相機權限，請改用下方輸入／貼上 QR 驗證碼';
    }
  };

  const modal = document.createElement('div');
  modal.id = 'course-detail-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';

  modal.innerHTML = `
    <div class="card" style="max-width:540px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:10px;">
        <div>
          <h3 style="margin:0 0 4px;">${esc(course.course_name)}</h3>
          <div style="font-size:0.84rem; color:var(--muted);">
            ${esc(course.course_date || '')} ${esc(course.start_time || '')} - ${esc(course.end_time || '')}
            ${course.location_name || course.location_code ? `｜${esc(course.location_name || course.location_code)}` : ''}
          </div>
        </div>
        <button type="button" id="ccm-close" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      ${course.instructor ? `<div style="font-size:0.85rem; margin-bottom:6px;"><strong>講師：</strong>${esc(course.instructor)}</div>` : ''}
      ${course.description ? `<div style="font-size:0.85rem; color:var(--text); background:var(--surface-2, #f8fafc); border:1px solid var(--border); border-radius:8px; padding:8px 10px; margin-bottom:12px; white-space:pre-wrap;">${esc(course.description)}</div>` : ''}

      <div style="border-top:1px solid var(--border); padding-top:12px; display:flex; flex-direction:column; gap:10px;">
        <div style="font-size:0.86rem; font-weight:700;">課程打卡</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="ccm-btn-scan" class="btn btn-sm">掃描 QR Code</button>
          <button type="button" id="ccm-btn-duty" class="btn btn-sm btn-secondary">值班打卡</button>
          ${course.allow_remote ? `<button type="button" id="ccm-btn-remote" class="btn btn-sm btn-secondary">遠端打卡</button>` : ''}
        </div>

        <div id="ccm-scanner-box" class="hidden" style="background:var(--surface-2, #f8fafc); border:1px solid var(--border); border-radius:8px; padding:10px;">
          <div id="ccm-scan-status" style="font-size:0.8rem; color:var(--muted); margin-bottom:8px;"></div>
          <video id="ccm-video" playsinline muted style="width:100%; max-height:220px; border-radius:8px; background:#000; margin-bottom:8px;"></video>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <input id="ccm-manual-token" type="text" placeholder="或貼上 / 輸入 QR 驗證碼或網址" style="flex:1; min-width:180px; padding:6px 9px; font-size:0.84rem;" />
            <button type="button" id="ccm-submit-token" class="btn btn-sm btn-success">確認簽到</button>
            <button type="button" id="ccm-stop-cam" class="btn btn-sm btn-secondary">關閉鏡頭</button>
          </div>
        </div>

        <div id="ccm-msg" class="msg" style="margin:0;"></div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#ccm-close')?.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  modal.querySelector('#ccm-btn-scan')?.addEventListener('click', startCameraScanner);
  modal.querySelector('#ccm-stop-cam')?.addEventListener('click', () => {
    stopCamera();
    modal.querySelector('#ccm-scanner-box')?.classList.add('hidden');
  });

  modal.querySelector('#ccm-submit-token')?.addEventListener('click', async () => {
    const raw = modal.querySelector('#ccm-manual-token')?.value || '';
    const token = extractTokenFromScanText(raw);
    if (!token) {
      const msgEl = document.getElementById('ccm-msg');
      if (msgEl) {
        msgEl.className = 'msg err';
        msgEl.textContent = '請先掃描或輸入 QR 驗證碼';
      }
      return;
    }
    await submitCheckin({
      course_id: course.course_id,
      checkin_type: 'onsite',
      qr_token: token
    });
  });

  modal.querySelector('#ccm-btn-duty')?.addEventListener('click', async () => {
    if (!confirm(`確定要送出「${course.course_name}」的值班打卡嗎？送出後將由教育組人工審核。`)) return;
    await submitCheckin({
      course_id: course.course_id,
      checkin_type: 'duty_remote'
    });
  });

  modal.querySelector('#ccm-btn-remote')?.addEventListener('click', async () => {
    if (!confirm(`確定要送出「${course.course_name}」的遠端打卡嗎？送出後將由教育組人工審核。`)) return;
    await submitCheckin({
      course_id: course.course_id,
      checkin_type: 'remote'
    });
  });
}
