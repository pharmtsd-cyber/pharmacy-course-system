import { apiFetch } from './api.js';

export async function renderCheckinPage(container) {
  let coords = null;
  let scanner = null;

  container.innerHTML = `
    <section class="card" style="max-width:740px; margin:0 auto;">
      <h2 style="margin-top:0;">課程簽到</h2>
      <div style="display:flex; gap:8px; margin-bottom:14px;">
        <button type="button" id="ck-tab-onsite" class="btn btn-sm">現場簽到（掃碼）</button>
        <button type="button" id="ck-tab-remote" class="btn btn-sm btn-secondary">遠距簽到（亞東定位）</button>
      </div>

      <div id="ck-panel-onsite">
        <div class="form-group">
          <label for="ck-qr-input">現場隨機驗證碼</label>
          <input id="ck-qr-input" type="text" placeholder="掃描 QR Code 或輸入驗證碼" />
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="ck-scan-btn" class="btn btn-sm btn-secondary">開啟鏡頭掃碼</button>
          <button type="button" id="ck-onsite-submit" class="btn btn-sm">送出現場簽到</button>
        </div>
        <div id="ck-qr-reader" class="hidden" style="margin-top:10px;"></div>
      </div>

      <div id="ck-panel-remote" class="hidden">
        <div class="form-group">
          <label for="ck-remote-select">可遠距簽到課程</label>
          <select id="ck-remote-select"></select>
        </div>
        <div id="ck-geo-status" style="font-size:0.9rem; margin-bottom:10px; color:var(--muted);">尚未取得定位</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="ck-geo-btn" class="btn btn-sm btn-secondary">取得 GPS 定位</button>
          <button type="button" id="ck-remote-submit" class="btn btn-sm">送出遠距簽到</button>
        </div>
      </div>

      <div id="ck-msg" class="msg hidden"></div>
    </section>
  `;

  function showMsg(type, text) {
    const el = document.getElementById('ck-msg');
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
    const el = document.getElementById('ck-geo-status');
    el.textContent = '定位中...';
    if (!navigator.geolocation) return (el.textContent = '此裝置不支援定位');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        el.textContent = `已取得座標 (${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)})`;
      },
      (err) => (el.textContent = `定位失敗：${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  document.getElementById('ck-tab-onsite').addEventListener('click', () => {
    document.getElementById('ck-panel-onsite').classList.remove('hidden');
    document.getElementById('ck-panel-remote').classList.add('hidden');
  });
  document.getElementById('ck-tab-remote').addEventListener('click', () => {
    document.getElementById('ck-panel-remote').classList.remove('hidden');
    document.getElementById('ck-panel-onsite').classList.add('hidden');
    getGeo();
  });
  document.getElementById('ck-geo-btn').addEventListener('click', getGeo);
  document.getElementById('ck-onsite-submit').addEventListener('click', () => {
    submitOnsite(document.getElementById('ck-qr-input').value);
  });
  document.getElementById('ck-remote-submit').addEventListener('click', async () => {
    const course_id = document.getElementById('ck-remote-select').value;
    if (!course_id) return showMsg('err', '目前無可遠距簽到課程');
    if (!coords) return showMsg('err', '請先取得 GPS 定位');
    const res = await apiFetch('/api/checkin', {
      method: 'POST',
      body: JSON.stringify({ course_id, checkin_type: 'remote', lat: coords.lat, lng: coords.lng })
    });
    showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data.message || '已送出') : (res.data.error || '簽到失敗'));
  });
  document.getElementById('ck-scan-btn').addEventListener('click', async () => {
    const box = document.getElementById('ck-qr-reader');
    box.classList.remove('hidden');
    if (scanner || typeof Html5Qrcode === 'undefined') return;
    scanner = new Html5Qrcode('ck-qr-reader');
    try {
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (text) => {
          let tok = text;
          try { tok = new URL(text).searchParams.get('qr_token') || text; } catch {}
          document.getElementById('ck-qr-input').value = tok;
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

  const cRes = await apiFetch('/api/courses');
  const sel = document.getElementById('ck-remote-select');
  const eligible = cRes.ok ? (cRes.data.courses || []).filter((c) => Boolean(c.remote_window_open)) : [];
  sel.innerHTML = eligible.length
    ? eligible.map((c) => `<option value="${c.course_id}">${c.course_date} ${c.start_time}-${c.end_time}｜${c.course_name}</option>`).join('')
    : '<option value="">目前無開放遠距簽到課程</option>';
  document.getElementById('ck-remote-submit').disabled = eligible.length === 0;

  const preset = new URLSearchParams(location.search).get('qr_token');
  if (preset) {
    document.getElementById('ck-qr-input').value = preset;
    await submitOnsite(preset);
  }
}
