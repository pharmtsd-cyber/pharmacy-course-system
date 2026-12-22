import { apiFetch, getUser, renderLayout } from './api.js';

let geofence = null;
let coords = null;
let scanner = null;

function showMsg(type, text) {
  const el = document.getElementById('checkin-msg');
  el.className = `msg ${type}`;
  el.textContent = text;
  el.classList.remove('hidden');
}

async function submitOnsite(token) {
  const qr_token = String(token || '').trim();
  if (!qr_token) return showMsg('err', '請輸入或掃描現場驗證碼');
  const res = await apiFetch('/api/checkin', {
    method: 'POST',
    body: JSON.stringify({ checkin_type: 'onsite', qr_token })
  });
  showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data.message || '簽到成功') : (res.data.error || '簽到失敗'));
}

function getGeo() {
  const statusEl = document.getElementById('geo-status');
  statusEl.textContent = '定位中...';
  if (!navigator.geolocation) {
    statusEl.textContent = '此裝置不支援定位';
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      statusEl.textContent = `已取得座標 (${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)})`;
    },
    (err) => {
      statusEl.textContent = `定位失敗：${err.message}`;
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

document.getElementById('tab-onsite')?.addEventListener('click', () => {
  document.getElementById('panel-onsite').classList.remove('hidden');
  document.getElementById('panel-remote').classList.add('hidden');
});

document.getElementById('tab-remote')?.addEventListener('click', () => {
  document.getElementById('panel-remote').classList.remove('hidden');
  document.getElementById('panel-onsite').classList.add('hidden');
  getGeo();
});

document.getElementById('btn-get-geo')?.addEventListener('click', getGeo);
document.getElementById('btn-submit-onsite')?.addEventListener('click', () => submitOnsite(document.getElementById('qr-token-input').value));

document.getElementById('btn-submit-remote')?.addEventListener('click', async () => {
  const course_id = document.getElementById('remote-course-select').value;
  if (!course_id) return showMsg('err', '目前無可遠距簽到課程');
  if (!coords) return showMsg('err', '請先取得 GPS 定位');
  const res = await apiFetch('/api/checkin', {
    method: 'POST',
    body: JSON.stringify({ course_id, checkin_type: 'remote', lat: coords.lat, lng: coords.lng })
  });
  showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data.message || '已送出') : (res.data.error || '簽到失敗'));
});

document.getElementById('btn-scan-camera')?.addEventListener('click', async () => {
  const box = document.getElementById('qr-reader');
  box.classList.remove('hidden');
  if (scanner || typeof Html5Qrcode === 'undefined') return;
  scanner = new Html5Qrcode('qr-reader');
  try {
    await scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (text) => {
        let tok = text;
        try { tok = new URL(text).searchParams.get('qr_token') || text; } catch {}
        document.getElementById('qr-token-input').value = tok;
        await scanner.stop().catch(() => {});
        scanner = null;
        box.classList.add('hidden');
        await submitOnsite(tok);
      },
      () => {}
    );
  } catch (err) {
    showMsg('err', `無法啟動相機：${err.message || err}`);
  }
});

async function init() {
  const user = getUser();
  renderLayout('checkin');
  if (!user) {
    document.getElementById('need-login').classList.remove('hidden');
    return;
  }
  document.getElementById('checkin-panel').classList.remove('hidden');

  const [mRes, cRes] = await Promise.all([apiFetch('/api/meta'), apiFetch('/api/courses')]);
  if (mRes.ok) geofence = mRes.data.geofence;

  const sel = document.getElementById('remote-course-select');
  const eligible = cRes.ok ? (cRes.data.courses || []).filter((c) => Boolean(c.remote_window_open)) : [];
  sel.innerHTML = eligible.length
    ? eligible.map((c) => `<option value="${c.course_id}">${c.course_date} ${c.start_time}-${c.end_time}｜${c.course_name}</option>`).join('')
    : '<option value="">目前無開放遠距簽到課程</option>';
  document.getElementById('btn-submit-remote').disabled = eligible.length === 0;

  const preset = new URLSearchParams(location.search).get('qr_token');
  if (preset) {
    document.getElementById('qr-token-input').value = preset;
    await submitOnsite(preset);
  }
}

init();
