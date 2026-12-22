import { apiFetch } from './api.js';

export async function renderCheckinPage(container, { user }) {
  let coords = null;
  let mode = 'gps'; // 'gps' | 'remote'
  let courses = [];

  container.innerHTML = `
    <section class="card" style="max-width:740px; margin:0 auto;">
      <h2 style="margin-top:0;">課程簽到（${user.name}）</h2>

      <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap;">
        <button type="button" id="ck-mode-gps" class="btn btn-sm">📍 定位打卡</button>
        <button type="button" id="ck-mode-remote" class="btn btn-sm btn-secondary">🌐 遠端打卡</button>
      </div>

      <div class="form-group">
        <label for="ck-course-select">選擇課程</label>
        <select id="ck-course-select"><option value="">載入課程中...</option></select>
      </div>

      <!-- 定位打卡 -->
      <div id="ck-panel-gps">
        <div id="ck-gps-status" style="font-size:0.9rem; margin-bottom:10px; color:var(--muted);">尚未取得 GPS 定位</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="ck-get-gps" class="btn btn-sm btn-secondary">取得目前位置</button>
          <button type="button" id="ck-submit-gps" class="btn btn-sm btn-success">送出定位打卡</button>
        </div>
      </div>

      <!-- 遠端打卡 -->
      <div id="ck-panel-remote" class="hidden">
        <div class="form-group">
          <label for="ck-remote-reason">遠端打卡說明 / 事由（選填）</label>
          <input id="ck-remote-reason" type="text" placeholder="例如：支援院外／居家／會議" />
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="ck-submit-remote" class="btn btn-sm">送出遠端打卡</button>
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

  function fetchLocation() {
    const statusEl = document.getElementById('ck-gps-status');
    statusEl.textContent = '正在取得 GPS 定位，請允許位置權限...';
    if (!navigator.geolocation) {
      statusEl.textContent = '此裝置或瀏覽器不支援定位功能';
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy || 0
        };
        statusEl.textContent = `已取得座標 (${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)})，精度約 ${Math.round(coords.accuracy)} 公尺`;
      },
      (err) => {
        coords = null;
        statusEl.textContent = `定位失敗：${err.message || '請確認已開啟定位權限'}`;
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function setMode(nextMode) {
    mode = nextMode;
    document.getElementById('ck-mode-gps').className = nextMode === 'gps' ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
    document.getElementById('ck-mode-remote').className = nextMode === 'remote' ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
    document.getElementById('ck-panel-gps').classList.toggle('hidden', nextMode !== 'gps');
    document.getElementById('ck-panel-remote').classList.toggle('hidden', nextMode !== 'remote');
    if (nextMode === 'gps' && !coords) fetchLocation();
  }

  document.getElementById('ck-mode-gps').addEventListener('click', () => setMode('gps'));
  document.getElementById('ck-mode-remote').addEventListener('click', () => setMode('remote'));
  document.getElementById('ck-get-gps').addEventListener('click', fetchLocation);

  document.getElementById('ck-submit-gps').addEventListener('click', async () => {
    const course_id = document.getElementById('ck-course-select').value;
    if (!course_id) return showMsg('err', '請先選擇課程');
    if (!coords) return showMsg('err', '請先取得 GPS 定位');

    const btn = document.getElementById('ck-submit-gps');
    btn.disabled = true;
    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify({
          course_id,
          checkin_type: 'onsite',
          lat: coords.lat,
          lng: coords.lng,
          target_user_id: user.user_id
        })
      });
      showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data?.message || '定位打卡成功') : (res.data?.error || '打卡失敗'));
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('ck-submit-remote').addEventListener('click', async () => {
    const course_id = document.getElementById('ck-course-select').value;
    if (!course_id) return showMsg('err', '請先選擇課程');

    const btn = document.getElementById('ck-submit-remote');
    btn.disabled = true;
    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify({
          course_id,
          checkin_type: 'remote',
          note: document.getElementById('ck-remote-reason').value.trim(),
          target_user_id: user.user_id
        })
      });
      showMsg(res.ok ? 'ok' : 'err', res.ok ? (res.data?.message || '遠端打卡已送出') : (res.data?.error || '打卡失敗'));
    } finally {
      btn.disabled = false;
    }
  });

  const cRes = await apiFetch('/api/courses');
  courses = cRes.ok ? (cRes.data?.courses || []) : [];
  const sel = document.getElementById('ck-course-select');
  sel.innerHTML = courses.length
    ? courses.map((c) => `<option value="${c.course_id}">${c.course_date || ''} ${c.start_time || ''}｜${c.course_name}</option>`).join('')
    : '<option value="">目前無可簽到課程</option>';

  fetchLocation();
}
