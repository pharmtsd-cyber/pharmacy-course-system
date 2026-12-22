import { apiFetch } from './api.js';

export async function renderCheckinPage(container) {
  let coords = null;
  let scanner = null;
  let isScanning = false;

  container.innerHTML = `
    <section class="card" style="max-width:740px; margin:0 auto;">
      <h2 style="margin-top:0;">課程簽到</h2>
      <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap;">
        <button type="button" id="ck-tab-onsite" class="btn btn-sm">現場簽到（掃碼／驗證碼）</button>
        <button type="button" id="ck-tab-remote" class="btn btn-sm btn-secondary">遠距簽到（亞東定位）</button>
      </div>

      <div id="ck-panel-onsite">
        <div class="form-group">
          <label for="ck-qr-input">現場隨機驗證碼</label>
          <input id="ck-qr-input" type="text" placeholder="掃描 QR Code 或輸入驗證碼（例如 QR-...）" />
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="ck-scan-btn" class="btn btn-sm btn-secondary">開啟鏡頭掃碼</button>
          <button type="button" id="ck-stop-scan-btn" class="btn btn-sm btn-secondary hidden">關閉鏡頭</button>
          <button type="button" id="ck-onsite-submit" class="btn btn-sm">送出現場簽到</button>
        </div>
        <div id="ck-qr-reader" class="hidden" style="margin-top:12px;"></div>
      </div>

      <div id="ck-panel-remote" class="hidden">
        <div class="form-group">
          <label for="ck-remote-select">目前開放遠距簽到課程</label>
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

  async function stopScanner() {
    if (scanner && isScanning) {
      await scanner.stop().catch(() => {});
    }
    isScanning = false;
    document.getElementById('ck-qr-reader')?.classList.add('hidden');
    document.getElementById('ck-stop-scan-btn')?.classList.add('hidden');
    document.getElementById('ck-scan-btn')?.classList.remove('hidden');
  }

  async function submitOnsite(token) {
    const qr_token = String(token || '').trim();
    if (!qr_token) return showMsg('err', '請輸入或掃描現場驗證碼');

    const btn = document.getElementById('ck-onsite-submit');
    btn.disabled = true;
    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify({ checkin_type: 'onsite', qr_token })
      });
      showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data.message || '簽到成功') : (res.data.error || '簽到失敗'));
    } finally {
      btn.disabled = false;
    }
  }

  function getGeo() {
    const el = document.getElementById('ck-geo-status');
    el.textContent = '定位中，請允許瀏覽器位置權限...';
    if (!navigator.geolocation) {
      el.textContent = '此裝置或瀏覽器不支援定位功能';
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        el.textContent = `已取得座標 (${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)})，誤差約 ${Math.round(pos.coords.accuracy || 0)} 公尺`;
      },
      (err) => {
        coords = null;
        el.textContent = `定位失敗：${err.message || '請確認已開啟定位權限'}`;
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  document.getElementById('ck-tab-onsite').addEventListener('click', () => {
    document.getElementById('ck-tab-onsite').className = 'btn btn-sm';
    document.getElementById('ck-tab-remote').className = 'btn btn-sm btn-secondary';
    document.getElementById('ck-panel-onsite').classList.remove('hidden');
    document.getElementById('ck-panel-remote').classList.add('hidden');
  });

  document.getElementById('ck-tab-remote').addEventListener('click', () => {
    stopScanner();
    document.getElementById('ck-tab-remote').className = 'btn btn-sm';
    document.getElementById('ck-tab-onsite').className = 'btn btn-sm btn-secondary';
    document.getElementById('ck-panel-remote').classList.remove('hidden');
    document.getElementById('ck-panel-onsite').classList.add('hidden');
    if (!coords) getGeo();
  });

  document.getElementById('ck-geo-btn').addEventListener('click', getGeo);
  document.getElementById('ck-stop-scan-btn').addEventListener('click', stopScanner);

  document.getElementById('ck-onsite-submit').addEventListener('click', () => {
    submitOnsite(document.getElementById('ck-qr-input').value);
  });

  document.getElementById('ck-remote-submit').addEventListener('click', async () => {
    const course_id = document.getElementById('ck-remote-select').value;
    if (!course_id) return showMsg('err', '目前無可遠距簽到課程');
    if (!coords) return showMsg('err', '請先取得 GPS 定位');

    const btn = document.getElementById('ck-remote-submit');
    btn.disabled = true;
    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify({ course_id, checkin_type: 'remote', lat: coords.lat, lng: coords.lng })
      });
      showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data.message || '已送出遠距簽到') : (res.data.error || '簽到失敗'));
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('ck-scan-btn').addEventListener('click', async () => {
    const box = document.getElementById('ck-qr-reader');
    box.classList.remove('hidden');
    if (typeof Html5Qrcode === 'undefined') {
      return showMsg('err', '未載入掃碼元件，請改用直接輸入驗證碼');
    }
    if (!scanner) scanner = new Html5Qrcode('ck-qr-reader');
    if (isScanning) return;

    try {
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (text) => {
          let tok = text;
          try {
            tok = new URL(text).searchParams.get('qr_token') || text;
          } catch {}
          document.getElementById('ck-qr-input').value = tok;
          await stopScanner();
          await submitOnsite(tok);
        },
        () => {}
      );
      isScanning = true;
      document.getElementById('ck-scan-btn').classList.add('hidden');
      document.getElementById('ck-stop-scan-btn').classList.remove('hidden');
    } catch (err) {
      box.classList.add('hidden');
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
