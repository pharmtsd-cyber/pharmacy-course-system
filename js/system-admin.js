import { apiFetch } from './api.js';

const FORBIDDEN_USER_FIELDS = new Set([
  'user_id',
  'password',
  'is_admin',
  'email',
  'last_seen_in_group',
  'last_sync_at',
  'updated_at'
]);

const ELIGIBLE_USER_FIELDS = [
  { key: 'department', label: '所屬單位 (department)' },
  { key: 'status', label: '在職狀態 (status)' },
  { key: 'prof_level', label: '專業能力等級 (prof_level)' },
  { key: 'info_level', label: '資訊等級 (info_level)' },
  { key: 'mgmt_role', label: '管理職角色 (mgmt_role)' },
  { key: 'student_role', label: '學員角色 (student_role)' },
  { key: 'teacher_role', label: '教師角色 (teacher_role)' }
];

function getFieldDropdownConfigs() {
  try {
    return JSON.parse(localStorage.getItem('femh_user_field_dropdown_cfg') || '{}');
  } catch {
    return {};
  }
}

function saveFieldDropdownConfigs(cfg) {
  localStorage.setItem('femh_user_field_dropdown_cfg', JSON.stringify(cfg || {}));
}

export async function renderUserListAdminPane(container) {
  const res = await apiFetch('/api/admin/users');
  const users = res.ok ? (res.data.users || []) : [];

  container.innerHTML = `
    <section class="card">
      <h2 style="margin-top:0;">員工清單（顯示畫面）</h2>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>員編</th>
              <th>姓名</th>
              <th>單位</th>
              <th>狀態</th>
              <th>能力</th>
              <th>管理權限</th>
            </tr>
          </thead>
          <tbody>
            ${users.map((u) => `
              <tr>
                <td><strong>${u.user_id}</strong></td>
                <td>${u.name}</td>
                <td>${u.department || '-'}</td>
                <td>${u.status || '-'}</td>
                <td>${u.prof_level || '-'}</td>
                <td>${u.is_admin === '是' ? '是' : '否'}</td>
              </tr>
            `).join('') || '<tr><td colspan="6">無人員資料</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export async function renderSystemAdminPage(container, { refreshDisplay }) {
  let users = [];
  let dropdownCfg = getFieldDropdownConfigs();
  let selectedFieldKey = ELIGIBLE_USER_FIELDS[0].key;

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
        <button type="button" class="btn btn-sm" data-sys-tab="users">人員清單維護</button>
        <button type="button" class="btn btn-sm btn-secondary" data-sys-tab="dropdowns">下拉式清單維護（員工清單）</button>
      </div>

      <!-- 分頁 1：人員清單維護（無密碼欄位、無刪除按鈕） -->
      <div id="sys-tab-users">
        <h3 style="margin-top:0;">新增 / 編輯人員</h3>
        <form id="sys-user-form" class="grid-2">
          <input id="su-is-new" type="hidden" value="1" />
          <div class="form-group">
            <label>員工編號 *</label>
            <input id="su-id" type="text" required placeholder="例如：93397" />
          </div>
          <div class="form-group">
            <label>姓名 *</label>
            <input id="su-name" type="text" required />
          </div>
          <div class="form-group">
            <label>預設密碼（留空則以員工編號為預設密碼；不顯示現有密碼）</label>
            <input id="su-init-pwd" type="password" placeholder="留空預設同員工編號" />
          </div>
          <div class="form-group">
            <label>所屬單位 (department)</label>
            <div id="su-dept-wrap"></div>
          </div>
          <div class="form-group">
            <label>在職狀態 (status)</label>
            <div id="su-status-wrap"></div>
          </div>
          <div class="form-group">
            <label>能力等級 (prof_level)</label>
            <div id="su-prof-wrap"></div>
          </div>
          <div class="form-group">
            <label>學員角色 (student_role)</label>
            <div id="su-student-wrap"></div>
          </div>
          <div class="form-group">
            <label>教師角色 (teacher_role)</label>
            <div id="su-teacher-wrap"></div>
          </div>
          <div class="form-group">
            <label>管理職角色 (mgmt_role)</label>
            <div id="su-mgmt-wrap"></div>
          </div>
          <div class="form-group">
            <label>資訊等級 (info_level)</label>
            <div id="su-info-wrap"></div>
          </div>
          <div class="form-group">
            <label>到職日 (join_date)</label>
            <input id="su-join" type="date" />
          </div>
          <div class="form-group">
            <label>離職日 (leave_date)</label>
            <input id="su-leave" type="date" />
          </div>
          <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" class="btn btn-sm">儲存人員</button>
            <button type="button" id="su-clear" class="btn btn-sm btn-secondary">清空為新增</button>
            <span id="su-msg" class="msg" style="margin:0; align-self:center;"></span>
          </div>
        </form>

        <h3 style="margin:18px 0 6px;">人員清單（不可刪除，重設密碼一鍵回到員工編號）</h3>
        <div id="sys-user-table" class="table-scroll">載入中...</div>
      </div>

      <!-- 分頁 2：下拉式清單維護 -> 員工清單分類 -->
      <div id="sys-tab-dropdowns" class="hidden">
        <h3 style="margin-top:0;">下拉式清單維護 — 員工清單</h3>
        <p style="color:var(--muted); font-size:0.85rem; margin-top:0;">
          已限制 <code>user_id</code>、<code>password</code>、<code>is_admin</code>、<code>email</code>、<code>last_seen_in_group</code>、<code>last_sync_at</code>、<code>updated_at</code> 不可設為下拉選單。
        </p>

        <div class="form-group">
          <label for="dd-field-select">選擇員工資料表欄位</label>
          <select id="dd-field-select">
            ${ELIGIBLE_USER_FIELDS.map((f) => `<option value="${f.key}">${f.label}</option>`).join('')}
          </select>
        </div>

        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; margin:0;">
            <input id="dd-enabled" type="checkbox" style="width:auto;" />
            啟用此欄位成為前端下拉式選單
          </label>
        </div>

        <div style="display:flex; gap:8px; margin-bottom:10px;">
          <input id="dd-new-opt" type="text" placeholder="新增選項值（例如：急診藥局、在職、P2）" />
          <button type="button" id="dd-add-opt" class="btn btn-sm">新增選項</button>
        </div>

        <div id="dd-opt-list" class="table-scroll"></div>
        <div style="margin-top:12px; display:flex; align-items:center; gap:10px;">
          <button type="button" id="dd-save-cfg" class="btn btn-sm btn-success">儲存欄位下拉設定</button>
          <span id="dd-msg" class="msg" style="margin:0;"></span>
        </div>
      </div>
    </section>
  `;

  function renderFieldControl(wrapId, fieldKey, defaultValue = '') {
    const wrap = document.getElementById(wrapId);
    const cfg = dropdownCfg[fieldKey];
    if (cfg && cfg.enabled && Array.isArray(cfg.options) && cfg.options.length > 0) {
      const opts = cfg.options.includes(defaultValue) || !defaultValue
        ? cfg.options
        : [defaultValue, ...cfg.options];
      wrap.innerHTML = `<select data-field="${fieldKey}">${opts.map((o) => `<option value="${o}" ${o === defaultValue ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    } else {
      wrap.innerHTML = `<input type="text" data-field="${fieldKey}" value="${defaultValue || ''}" />`;
    }
  }

  function refreshUserFormInputs(values = {}) {
    renderFieldControl('su-dept-wrap', 'department', values.department ?? '藥學部');
    renderFieldControl('su-status-wrap', 'status', values.status ?? '在職');
    renderFieldControl('su-prof-wrap', 'prof_level', values.prof_level ?? 'P0');
    renderFieldControl('su-student-wrap', 'student_role', values.student_role ?? '不適用');
    renderFieldControl('su-teacher-wrap', 'teacher_role', values.teacher_role ?? '非教師');
    renderFieldControl('su-mgmt-wrap', 'mgmt_role', values.mgmt_role ?? '一般藥師');
    renderFieldControl('su-info-wrap', 'info_level', values.info_level ?? 'C');
  }

  function getFieldVal(fieldKey) {
    const el = container.querySelector(`[data-field="${fieldKey}"]`);
    return el ? String(el.value || '').trim() : '';
  }

  async function loadUsers() {
    const res = await apiFetch('/api/admin/users');
    if (!res.ok) return;
    users = res.data.users || [];

    document.getElementById('sys-user-table').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>員編</th>
            <th>姓名</th>
            <th>單位</th>
            <th>狀態</th>
            <th>能力</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          ${users.map((u) => `
            <tr>
              <td><strong>${u.user_id}</strong></td>
              <td>${u.name}</td>
              <td>${u.department || '-'}</td>
              <td>${u.status || '-'}</td>
              <td>${u.prof_level || '-'}</td>
              <td style="display:flex; gap:6px;">
                <button type="button" class="btn btn-sm btn-secondary" data-edit-u="${u.user_id}">編輯</button>
                <button type="button" class="btn btn-sm btn-secondary" data-reset-pwd="${u.user_id}">重設密碼</button>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="6">無人員資料</td></tr>'}
        </tbody>
      </table>
    `;

    container.querySelectorAll('[data-edit-u]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = users.find((x) => x.user_id === btn.dataset.editU);
        if (!u) return;
        document.getElementById('su-is-new').value = '0';
        document.getElementById('su-id').value = u.user_id;
        document.getElementById('su-id').readOnly = true;
        document.getElementById('su-name').value = u.name || '';
        document.getElementById('su-init-pwd').value = '';
        document.getElementById('su-join').value = u.join_date || '';
        document.getElementById('su-leave').value = u.leave_date || '';
        refreshUserFormInputs(u);
      });
    });

    container.querySelectorAll('[data-reset-pwd]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.dataset.resetPwd;
        if (!confirm(`確定將 ${uid} 的密碼重設為預設值（${uid}）嗎？`)) return;
        const r = await apiFetch('/api/admin/users/reset-password', {
          method: 'POST',
          body: JSON.stringify({ user_id: uid })
        });
        alert(r.ok ? `已將 ${uid} 密碼重設為預設值` : (r.data?.error || '重設失敗'));
      });
    });
  }

  // 下拉清單維護邏輯
  let draftOptions = [];

  function loadDraftForField(fieldKey) {
    if (FORBIDDEN_USER_FIELDS.has(fieldKey)) return;
    selectedFieldKey = fieldKey;
    const cfg = dropdownCfg[fieldKey] || { enabled: false, options: [] };
    document.getElementById('dd-enabled').checked = Boolean(cfg.enabled);
    draftOptions = Array.isArray(cfg.options) ? [...cfg.options] : [];
    drawDraftOptions();
  }

  function drawDraftOptions() {
    const wrap = document.getElementById('dd-opt-list');
    wrap.innerHTML = `
      <table>
        <thead><tr><th>排序</th><th>選項值</th><th>移除</th></tr></thead>
        <tbody>
          ${draftOptions.map((opt, idx) => `
            <tr>
              <td>
                <button type="button" class="btn btn-sm btn-secondary" data-opt-dir="up" data-opt-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-sm btn-secondary" data-opt-dir="down" data-opt-idx="${idx}" ${idx === draftOptions.length - 1 ? 'disabled' : ''}>↓</button>
              </td>
              <td>${opt}</td>
              <td><button type="button" class="btn btn-sm btn-danger" data-opt-rm="${idx}">移除</button></td>
            </tr>
          `).join('') || '<tr><td colspan="3">尚無選項</td></tr>'}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-opt-dir]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.optIdx);
        const step = b.dataset.optDir === 'up' ? -1 : 1;
        const tmp = draftOptions[idx];
        draftOptions[idx] = draftOptions[idx + step];
        draftOptions[idx + step] = tmp;
        drawDraftOptions();
      });
    });

    wrap.querySelectorAll('[data-opt-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        draftOptions.splice(Number(b.dataset.optIdx), 1);
        drawDraftOptions();
      });
    });
  }

  container.querySelectorAll('[data-sys-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.sysTab;
      document.getElementById('sys-tab-users').classList.toggle('hidden', tab !== 'users');
      document.getElementById('sys-tab-dropdowns').classList.toggle('hidden', tab !== 'dropdowns');
      container.querySelector('[data-sys-tab="users"]').className = tab === 'users' ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
      container.querySelector('[data-sys-tab="dropdowns"]').className = tab === 'dropdowns' ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
      if (tab === 'dropdowns') loadDraftForField(selectedFieldKey);
    });
  });

  document.getElementById('dd-field-select').addEventListener('change', (e) => {
    loadDraftForField(e.target.value);
  });

  document.getElementById('dd-add-opt').addEventListener('click', () => {
    const val = document.getElementById('dd-new-opt').value.trim();
    if (!val || draftOptions.includes(val)) return;
    draftOptions.push(val);
    document.getElementById('dd-new-opt').value = '';
    drawDraftOptions();
  });

  document.getElementById('dd-save-cfg').addEventListener('click', () => {
    if (FORBIDDEN_USER_FIELDS.has(selectedFieldKey)) return;
    dropdownCfg[selectedFieldKey] = {
      enabled: document.getElementById('dd-enabled').checked,
      options: [...draftOptions]
    };
    saveFieldDropdownConfigs(dropdownCfg);
    refreshUserFormInputs({
      department: getFieldVal('department'),
      status: getFieldVal('status'),
      prof_level: getFieldVal('prof_level'),
      student_role: getFieldVal('student_role'),
      teacher_role: getFieldVal('teacher_role'),
      mgmt_role: getFieldVal('mgmt_role'),
      info_level: getFieldVal('info_level')
    });
    const msg = document.getElementById('dd-msg');
    msg.className = 'msg ok';
    msg.textContent = '已儲存員工清單下拉選單設定';
  });

  document.getElementById('su-clear').addEventListener('click', () => {
    document.getElementById('sys-user-form').reset();
    document.getElementById('su-is-new').value = '1';
    document.getElementById('su-id').readOnly = false;
    refreshUserFormInputs();
  });

  document.getElementById('sys-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const uid = document.getElementById('su-id').value.trim().toUpperCase();
    const initPwd = document.getElementById('su-init-pwd').value;
    const payload = {
      is_new: document.getElementById('su-is-new').value === '1',
      user_id: uid,
      name: document.getElementById('su-name').value.trim(),
      password: initPwd ? initPwd : uid,
      department: getFieldVal('department'),
      status: getFieldVal('status'),
      prof_level: getFieldVal('prof_level'),
      student_role: getFieldVal('student_role'),
      teacher_role: getFieldVal('teacher_role'),
      mgmt_role: getFieldVal('mgmt_role'),
      info_level: getFieldVal('info_level'),
      join_date: document.getElementById('su-join').value || '',
      leave_date: document.getElementById('su-leave').value || ''
    };

    const res = await apiFetch('/api/admin/users/save', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    const msg = document.getElementById('su-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? (res.data?.message || '已儲存人員') : (res.data?.error || '儲存失敗');
    if (res.ok) {
      document.getElementById('sys-user-form').reset();
      document.getElementById('su-is-new').value = '1';
      document.getElementById('su-id').readOnly = false;
      refreshUserFormInputs();
      await loadUsers();
      if (typeof refreshDisplay === 'function') await refreshDisplay();
    }
  });

  refreshUserFormInputs();
  await loadUsers();
}
