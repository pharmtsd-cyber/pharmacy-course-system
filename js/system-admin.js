import { apiFetch } from './api.js';

export async function renderSystemAdminPage(container) {
  let allOptions = [];
  let allLocations = [];
  let currentOptCat = 'course_category';

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
        <button type="button" class="btn btn-sm" data-sys-tab="users">人員與 P0-P4 維護</button>
        <button type="button" class="btn btn-sm btn-secondary" data-sys-tab="options">下拉選單參數維護</button>
        <button type="button" class="btn btn-sm btn-secondary" data-sys-tab="locations">上課地點維護</button>
      </div>

      <!-- Tab: 人員 -->
      <div id="sys-panel-users">
        <h3 style="margin-top:0;">藥師人員與權限維護</h3>
        <form id="sys-user-form" class="grid-2">
          <input id="su-is-new" type="hidden" value="1" />
          <div class="form-group"><label>員工編號 *</label><input id="su-id" type="text" required /></div>
          <div class="form-group"><label>姓名 *</label><input id="su-name" type="text" required /></div>
          <div class="form-group"><label>所屬單位</label><input id="su-dept" type="text" value="藥學部" /></div>
          <div class="form-group"><label>在職狀態</label>
            <select id="su-status"><option value="在職">在職</option><option value="離職">離職</option></select>
          </div>
          <div class="form-group"><label>專業能力等級</label>
            <select id="su-prof">
              <option value="P0">P0</option><option value="P1">P1</option>
              <option value="P2">P2</option><option value="P3">P3</option><option value="P4">P4</option>
            </select>
          </div>
          <div class="form-group"><label>學員身分</label>
            <select id="su-student"><option value="不適用">不適用</option><option value="PGY">PGY</option><option value="一般藥師">一般藥師</option></select>
          </div>
          <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px;">
            <button type="submit" class="btn btn-sm">儲存人員</button>
            <button type="button" id="su-reset" class="btn btn-sm btn-secondary">清空為新增</button>
            <span id="su-msg" class="msg" style="margin:0; align-self:center;"></span>
          </div>
        </form>
        <div id="sys-users-wrap" class="table-scroll" style="margin-top:12px;">載入中...</div>
      </div>

      <!-- Tab: 下拉參數 -->
      <div id="sys-panel-options" class="hidden">
        <h3 style="margin-top:0;">下拉選單參數維護（可排序）</h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <select id="opt-cat" style="width:auto;">
            <option value="course_category">課程類別 (course_category)</option>
            <option value="credit_code">積點代碼 (credit_code)</option>
            <option value="train_code">訓練代碼 (train_code)</option>
          </select>
          <input id="opt-code" type="text" placeholder="代碼（不可重複）" style="width:150px;" />
          <input id="opt-name" type="text" placeholder="顯示名稱" style="width:200px;" />
          <button type="button" id="opt-save" class="btn btn-sm">新增 / 儲存</button>
          <span id="opt-msg" class="msg" style="margin:0; align-self:center;"></span>
        </div>
        <div id="opt-list" class="table-scroll">載入中...</div>
      </div>

      <!-- Tab: 地點 -->
      <div id="sys-panel-locations" class="hidden">
        <h3 style="margin-top:0;">上課地點維護</h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <input id="loc-code" type="text" placeholder="地點代碼" style="width:130px;" />
          <input id="loc-name" type="text" placeholder="地點名稱" style="width:200px;" />
          <input id="loc-addr" type="text" placeholder="備註／位置說明" style="width:200px;" />
          <button type="button" id="loc-save" class="btn btn-sm">新增 / 儲存</button>
        </div>
        <div id="loc-list" class="table-scroll">載入中...</div>
      </div>
    </section>
  `;

  function switchTab(tab) {
    ['users', 'options', 'locations'].forEach((t) => {
      document.getElementById(`sys-panel-${t}`).classList.toggle('hidden', t !== tab);
      const b = container.querySelector(`[data-sys-tab="${t}"]`);
      if (b) b.className = t === tab ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
    });
    if (tab === 'options' || tab === 'locations') loadMeta();
  }

  container.querySelectorAll('[data-sys-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.sysTab));
  });

  async function loadUsers() {
    const res = await apiFetch('/api/admin/users');
    if (!res.ok) return;
    const users = res.data.users || [];
    document.getElementById('sys-users-wrap').innerHTML = `
      <table>
        <thead><tr><th>員工編號</th><th>姓名</th><th>單位</th><th>能力</th><th>學員</th><th>狀態</th><th>操作</th></tr></thead>
        <tbody>
          ${users.map((u) => `
            <tr>
              <td><strong>${u.user_id}</strong></td>
              <td>${u.name}</td>
              <td>${u.department || '-'}</td>
              <td>${u.prof_level || 'P0'}</td>
              <td>${u.student_role || '不適用'}</td>
              <td>${u.status || '在職'}</td>
              <td>
                <button type="button" class="btn btn-sm btn-secondary" data-edit-u="${u.user_id}">編輯</button>
                <button type="button" class="btn btn-sm btn-secondary" data-reset="${u.user_id}">重設密碼</button>
                <button type="button" class="btn btn-sm btn-danger" data-del-u="${u.user_id}">刪除</button>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="7">無資料</td></tr>'}
        </tbody>
      </table>
    `;

    container.querySelectorAll('[data-edit-u]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = users.find((x) => x.user_id === btn.dataset.editU);
        if (!u) return;
        document.getElementById('su-is-new').value = '0';
        document.getElementById('su-id').value = u.user_id;
        document.getElementById('su-name').value = u.name;
        document.getElementById('su-dept').value = u.department || '';
        document.getElementById('su-status').value = u.status || '在職';
        document.getElementById('su-prof').value = u.prof_level || 'P0';
        document.getElementById('su-student').value = u.student_role || '不適用';
      });
    });

    container.querySelectorAll('[data-reset]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.dataset.reset;
        const r = await apiFetch('/api/admin/users/reset-password', { method: 'POST', body: JSON.stringify({ user_id: uid }) });
        alert(r.ok ? `已重設 ${uid} 密碼為 ${r.data.default_password}` : (r.data.error || '重設失敗'));
      });
    });

    container.querySelectorAll('[data-del-u]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.dataset.delU;
        if (!confirm(`確定刪除 ${uid} 嗎？`)) return;
        const r = await apiFetch(`/api/admin/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
        if (r.ok) loadUsers();
      });
    });
  }

  async function loadMeta() {
    const res = await apiFetch('/api/meta');
    if (!res.ok) return;
    allOptions = res.data.options || [];
    allLocations = res.data.locations || [];
    drawOptions();
    drawLocations();
  }

  function drawOptions() {
    const list = allOptions.filter((o) => o.category === currentOptCat);
    const wrap = document.getElementById('opt-list');
    wrap.innerHTML = `
      <table>
        <thead><tr><th>順序</th><th>代碼</th><th>名稱</th><th>操作</th></tr></thead>
        <tbody>
          ${list.map((o, idx) => `
            <tr>
              <td>
                <button type="button" class="btn btn-sm btn-secondary" data-move="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-sm btn-secondary" data-move="down" data-idx="${idx}" ${idx === list.length - 1 ? 'disabled' : ''}>↓</button>
              </td>
              <td><strong>${o.code}</strong></td>
              <td>${o.name}</td>
              <td><button type="button" class="btn btn-sm btn-danger" data-del-opt="${o.code}">刪除</button></td>
            </tr>
          `).join('') || '<tr><td colspan="4">尚無選項</td></tr>'}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.idx);
        const dir = btn.dataset.move === 'up' ? -1 : 1;
        const copy = [...list];
        const tmp = copy[idx];
        copy[idx] = copy[idx + dir];
        copy[idx + dir] = tmp;
        const r = await apiFetch('/api/admin/options/reorder', {
          method: 'POST',
          body: JSON.stringify({ category: currentOptCat, ordered_codes: copy.map((x) => x.code) })
        });
        if (r.ok) loadMeta();
      });
    });

    wrap.querySelectorAll('[data-del-opt]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`確定刪除代碼 ${btn.dataset.delOpt}？`)) return;
        const r = await apiFetch(`/api/admin/options?category=${encodeURIComponent(currentOptCat)}&code=${encodeURIComponent(btn.dataset.delOpt)}`, { method: 'DELETE' });
        if (r.ok) loadMeta();
      });
    });
  }

  function drawLocations() {
    const wrap = document.getElementById('loc-list');
    wrap.innerHTML = `
      <table>
        <thead><tr><th>地點代碼</th><th>地點名稱</th><th>備註</th><th>操作</th></tr></thead>
        <tbody>
          ${allLocations.map((l) => `
            <tr>
              <td><strong>${l.location_code}</strong></td>
              <td>${l.location_name}</td>
              <td>${l.address_info || '-'}</td>
              <td><button type="button" class="btn btn-sm btn-danger" data-del-loc="${l.location_code}">刪除</button></td>
            </tr>
          `).join('') || '<tr><td colspan="4">尚無地點</td></tr>'}
        </tbody>
      </table>
    `;
    wrap.querySelectorAll('[data-del-loc]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`確定刪除地點 ${btn.dataset.delLoc}？`)) return;
        const r = await apiFetch(`/api/admin/locations?location_code=${encodeURIComponent(btn.dataset.delLoc)}`, { method: 'DELETE' });
        if (r.ok) loadMeta();
      });
    });
  }

  document.getElementById('su-reset').addEventListener('click', () => {
    document.getElementById('sys-user-form').reset();
    document.getElementById('su-is-new').value = '1';
  });

  document.getElementById('sys-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/users/save', {
      method: 'POST',
      body: JSON.stringify({
        is_new: document.getElementById('su-is-new').value === '1',
        user_id: document.getElementById('su-id').value.trim().toUpperCase(),
        name: document.getElementById('su-name').value.trim(),
        department: document.getElementById('su-dept').value.trim(),
        status: document.getElementById('su-status').value,
        prof_level: document.getElementById('su-prof').value,
        student_role: document.getElementById('su-student').value
      })
    });
    const msg = document.getElementById('su-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? (res.data.message || '已儲存') : (res.data.error || '儲存失敗');
    if (res.ok) {
      document.getElementById('sys-user-form').reset();
      document.getElementById('su-is-new').value = '1';
      loadUsers();
    }
  });

  document.getElementById('opt-cat').addEventListener('change', (e) => {
    currentOptCat = e.target.value;
    drawOptions();
  });

  document.getElementById('opt-save').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/options', {
      method: 'POST',
      body: JSON.stringify({
        category: currentOptCat,
        code: document.getElementById('opt-code').value.trim(),
        name: document.getElementById('opt-name').value.trim(),
        is_new: true
      })
    });
    const msg = document.getElementById('opt-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? '已儲存' : (res.data.error || '失敗');
    if (res.ok) {
      document.getElementById('opt-code').value = '';
      document.getElementById('opt-name').value = '';
      loadMeta();
    }
  });

  document.getElementById('loc-save').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/locations', {
      method: 'POST',
      body: JSON.stringify({
        location_code: document.getElementById('loc-code').value.trim(),
        location_name: document.getElementById('loc-name').value.trim(),
        address_info: document.getElementById('loc-addr').value.trim()
      })
    });
    if (res.ok) {
      document.getElementById('loc-code').value = '';
      document.getElementById('loc-name').value = '';
      document.getElementById('loc-addr').value = '';
      loadMeta();
    }
  });

  await loadUsers();
}
