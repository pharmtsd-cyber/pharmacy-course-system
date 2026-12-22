import { apiFetch } from './api.js';

const ALL_NON_PASSWORD_USER_COLUMNS = [
  'user_id',
  'name',
  'email',
  'status',
  'join_date',
  'leave_date',
  'last_seen_in_group',
  'last_sync_at',
  'info_level',
  'mgmt_role',
  'student_role',
  'teacher_role',
  'is_admin',
  'department',
  'updated_at',
  'prof_level'
];

const FORBIDDEN_DROPDOWN_FIELDS = new Set([
  'user_id',
  'password',
  'is_admin',
  'email',
  'last_seen_in_group',
  'last_sync_at',
  'updated_at'
]);

const ELIGIBLE_DROPDOWN_FIELDS = ALL_NON_PASSWORD_USER_COLUMNS.filter((k) => !FORBIDDEN_DROPDOWN_FIELDS.has(k));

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

export async function renderUserListAdminPane(container, { canMaintain, openAdmin, refreshAll }) {
  const res = await apiFetch('/api/admin/users');
  const users = (res.ok ? (res.data?.users || []) : []).map((u) => {
    const copy = { ...u };
    delete copy.password;
    return copy;
  });
  const allowEdit = Boolean(canMaintain);

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
        <h2 style="margin:0;">員工清單</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;" class="desktop-only">
          ${allowEdit ? `<button type="button" id="btn-open-user-modal-new" class="btn btn-sm">＋ 新增人員</button>` : ''}
          ${allowEdit ? `<button type="button" id="btn-open-dropdown-pane" class="btn btn-sm btn-secondary">下拉式清單維護</button>` : ''}
        </div>
      </div>

      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              ${ALL_NON_PASSWORD_USER_COLUMNS.map((col) => `<th>${col}</th>`).join('')}
              ${allowEdit ? '<th class="desktop-only">操作</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${users.map((u) => `
              <tr>
                ${ALL_NON_PASSWORD_USER_COLUMNS.map((col) => `<td>${u[col] ?? '-'}</td>`).join('')}
                ${allowEdit ? `
                  <td class="desktop-only">
                    <button type="button" class="btn btn-sm btn-secondary" data-edit-user-modal="${u.user_id}">編輯</button>
                  </td>
                ` : ''}
              </tr>
            `).join('') || `<tr><td colspan="${ALL_NON_PASSWORD_USER_COLUMNS.length + (allowEdit ? 1 : 0)}">無人員資料</td></tr>`}
          </tbody>
        </table>
      </div>
    </section>
  `;

  if (allowEdit) {
    document.getElementById('btn-open-user-modal-new')?.addEventListener('click', () => {
      openUserEditorModal(null, async () => {
        if (typeof refreshAll === 'function') await refreshAll();
      });
    });

    container.querySelectorAll('[data-edit-user-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = users.find((x) => x.user_id === btn.dataset.editUserModal) || null;
        openUserEditorModal(picked, async () => {
          if (typeof refreshAll === 'function') await refreshAll();
        });
      });
    });

    document.getElementById('btn-open-dropdown-pane')?.addEventListener('click', () => {
      openAdmin(renderSystemAdminPage, { refreshAll });
    });
  }
}

function openUserEditorModal(userRecord, onSaved) {
  const existing = document.getElementById('user-editor-modal');
  if (existing) existing.remove();

  const isNew = !userRecord;
  const ddCfg = getFieldDropdownConfigs();

  const renderInputOrSelect = (fieldKey, value) => {
    const cfg = ddCfg[fieldKey];
    const valStr = String(value ?? '');
    if (cfg && cfg.enabled && Array.isArray(cfg.options) && cfg.options.length > 0) {
      const opts = !valStr || cfg.options.includes(valStr) ? cfg.options : [valStr, ...cfg.options];
      return `<select id="mf-${fieldKey}">${opts.map((o) => `<option value="${o}" ${o === valStr ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    }
    return `<input id="mf-${fieldKey}" type="text" value="${valStr.replace(/"/g, '&quot;')}" />`;
  };

  const modal = document.createElement('div');
  modal.id = 'user-editor-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
  modal.innerHTML = `
    <div class="card" style="max-width:760px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="margin:0;">${isNew ? '新增人員' : `編輯人員（${userRecord.user_id}）`}</h3>
        <button type="button" id="um-close" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      <form id="um-form" class="grid-2">
        <div class="form-group">
          <label>user_id *</label>
          <input id="mf-user_id" type="text" required ${!isNew ? 'readonly' : ''} value="${userRecord?.user_id || ''}" />
        </div>
        <div class="form-group">
          <label>name *</label>
          <input id="mf-name" type="text" required value="${(userRecord?.name || '').replace(/"/g, '&quot;')}" />
        </div>
        <div class="form-group">
          <label>email</label>
          <input id="mf-email" type="text" value="${(userRecord?.email || '').replace(/"/g, '&quot;')}" />
        </div>
        <div class="form-group">
          <label>status</label>
          ${renderInputOrSelect('status', userRecord?.status ?? '在職')}
        </div>
        <div class="form-group">
          <label>department</label>
          ${renderInputOrSelect('department', userRecord?.department ?? '藥學部')}
        </div>
        <div class="form-group">
          <label>prof_level</label>
          ${renderInputOrSelect('prof_level', userRecord?.prof_level ?? 'P0')}
        </div>
        <div class="form-group">
          <label>info_level</label>
          ${renderInputOrSelect('info_level', userRecord?.info_level ?? 'C')}
        </div>
        <div class="form-group">
          <label>mgmt_role</label>
          ${renderInputOrSelect('mgmt_role', userRecord?.mgmt_role ?? '')}
        </div>
        <div class="form-group">
          <label>student_role</label>
          ${renderInputOrSelect('student_role', userRecord?.student_role ?? '不適用')}
        </div>
        <div class="form-group">
          <label>teacher_role</label>
          ${renderInputOrSelect('teacher_role', userRecord?.teacher_role ?? '')}
        </div>
        <div class="form-group">
          <label>is_admin</label>
          <select id="mf-is_admin">
            <option value="否" ${userRecord?.is_admin === '是' ? '' : 'selected'}>否</option>
            <option value="是" ${userRecord?.is_admin === '是' ? 'selected' : ''}>是</option>
          </select>
        </div>
        <div class="form-group">
          <label>join_date</label>
          <input id="mf-join_date" type="text" value="${userRecord?.join_date || ''}" />
        </div>
        <div class="form-group">
          <label>leave_date</label>
          <input id="mf-leave_date" type="text" value="${userRecord?.leave_date || ''}" />
        </div>
        <div class="form-group">
          <label>預設密碼（留空預設同 user_id；不顯示密碼）</label>
          <input id="mf-init-password" type="password" placeholder="留空預設同 user_id" />
        </div>
        <div class="form-group">
          <label>last_seen_in_group（系統欄位）</label>
          <input type="text" readonly value="${userRecord?.last_seen_in_group || '-'}" />
        </div>
        <div class="form-group">
          <label>last_sync_at（系統欄位）</label>
          <input type="text" readonly value="${userRecord?.last_sync_at || '-'}" />
        </div>
        <div class="form-group">
          <label>updated_at（系統欄位）</label>
          <input type="text" readonly value="${userRecord?.updated_at || '-'}" />
        </div>

        <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <button type="submit" class="btn btn-sm btn-success">儲存</button>
          ${!isNew ? `<button type="button" id="um-reset-pwd" class="btn btn-sm btn-secondary">重設密碼為預設值</button>` : ''}
          <button type="button" id="um-cancel" class="btn btn-sm btn-secondary">取消</button>
          <span id="um-msg" class="msg" style="margin:0;"></span>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);
  const close = () => modal.remove();
  document.getElementById('um-close').addEventListener('click', close);
  document.getElementById('um-cancel').addEventListener('click', close);

  document.getElementById('um-reset-pwd')?.addEventListener('click', async () => {
    const uid = userRecord.user_id;
    if (!confirm(`確定將 ${uid} 的密碼重設為預設值（${uid}）嗎？`)) return;
    const r = await apiFetch('/api/admin/users/reset-password', {
      method: 'POST',
      body: JSON.stringify({ user_id: uid })
    });
    alert(r.ok ? `已將 ${uid} 密碼重設為預設值` : (r.data?.error || '重設失敗'));
  });

  document.getElementById('um-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const uid = document.getElementById('mf-user_id').value.trim().toUpperCase();
    const initPwd = document.getElementById('mf-init-password').value;

    const payloadBody = {
      is_new: isNew,
      user_id: uid,
      name: document.getElementById('mf-name').value.trim(),
      email: document.getElementById('mf-email').value.trim(),
      status: document.getElementById('mf-status').value.trim(),
      department: document.getElementById('mf-department').value.trim(),
      prof_level: document.getElementById('mf-prof_level').value.trim(),
      info_level: document.getElementById('mf-info_level').value.trim(),
      mgmt_role: document.getElementById('mf-mgmt_role').value.trim(),
      student_role: document.getElementById('mf-student_role').value.trim(),
      teacher_role: document.getElementById('mf-teacher_role').value.trim(),
      is_admin: document.getElementById('mf-is_admin').value,
      join_date: document.getElementById('mf-join_date').value.trim(),
      leave_date: document.getElementById('mf-leave_date').value.trim(),
      password: initPwd ? initPwd : uid
    };

    const res = await apiFetch('/api/admin/users/save', {
      method: 'POST',
      body: JSON.stringify(payloadBody)
    });

    const msg = document.getElementById('um-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? '已儲存人員資料' : (res.data?.error || '儲存失敗');
    if (res.ok) {
      if (typeof onSaved === 'function') await onSaved();
      setTimeout(close, 500);
    }
  });
}

// 右側面板：下拉式清單維護 -> 員工清單分類
export async function renderSystemAdminPage(adminContainer, { closeAdmin }) {
  let ddCfg = getFieldDropdownConfigs();
  let selectedField = ELIGIBLE_DROPDOWN_FIELDS[0];
  let draftOptions = [];

  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
        <h3 style="margin:0;">維護面板：下拉式清單（員工清單）</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>

      <p style="color:var(--muted); font-size:0.84rem; margin-top:0;">
        已限制 <code>user_id</code>、<code>password</code>、<code>is_admin</code>、<code>email</code>、<code>last_seen_in_group</code>、<code>last_sync_at</code>、<code>updated_at</code> 不可設為下拉選單。
      </p>

      <div class="form-group">
        <label for="dd-field">選擇欄位</label>
        <select id="dd-field">
          ${ELIGIBLE_DROPDOWN_FIELDS.map((f) => `<option value="${f}">${f}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label style="display:flex; align-items:center; gap:6px; margin:0;">
          <input id="dd-enabled" type="checkbox" style="width:auto;" />
          啟用此欄位成為前端下拉式選單
        </label>
      </div>

      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <input id="dd-new-val" type="text" placeholder="新增選項" />
        <button type="button" id="dd-add-btn" class="btn btn-sm">新增</button>
      </div>

      <div id="dd-opts-table" class="table-scroll"></div>
      <div style="margin-top:12px; display:flex; gap:10px; align-items:center;">
        <button type="button" id="dd-save-btn" class="btn btn-sm btn-success">儲存設定</button>
        <span id="dd-msg" class="msg" style="margin:0;"></span>
      </div>
    </section>
  `;

  document.getElementById('adm-close-panel').addEventListener('click', closeAdmin);

  function loadField(fieldKey) {
    if (FORBIDDEN_DROPDOWN_FIELDS.has(fieldKey)) return;
    selectedField = fieldKey;
    const item = ddCfg[fieldKey] || { enabled: false, options: [] };
    document.getElementById('dd-enabled').checked = Boolean(item.enabled);
    draftOptions = Array.isArray(item.options) ? [...item.options] : [];
    drawOptions();
  }

  function drawOptions() {
    const wrap = document.getElementById('dd-opts-table');
    wrap.innerHTML = `
      <table>
        <thead><tr><th>排序</th><th>選項</th><th>移除</th></tr></thead>
        <tbody>
          ${draftOptions.map((opt, i) => `
            <tr>
              <td>
                <button type="button" class="btn btn-sm btn-secondary" data-move="up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-sm btn-secondary" data-move="down" data-i="${i}" ${i === draftOptions.length - 1 ? 'disabled' : ''}>↓</button>
              </td>
              <td>${opt}</td>
              <td><button type="button" class="btn btn-sm btn-danger" data-rm="${i}">移除</button></td>
            </tr>
          `).join('') || '<tr><td colspan="3">尚無選項</td></tr>'}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = Number(b.dataset.i);
        const step = b.dataset.move === 'up' ? -1 : 1;
        const tmp = draftOptions[i];
        draftOptions[i] = draftOptions[i + step];
        draftOptions[i + step] = tmp;
        drawOptions();
      });
    });

    wrap.querySelectorAll('[data-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        draftOptions.splice(Number(b.dataset.rm), 1);
        drawOptions();
      });
    });
  }

  document.getElementById('dd-field').addEventListener('change', (e) => loadField(e.target.value));
  document.getElementById('dd-add-btn').addEventListener('click', () => {
    const v = document.getElementById('dd-new-val').value.trim();
    if (!v || draftOptions.includes(v)) return;
    draftOptions.push(v);
    document.getElementById('dd-new-val').value = '';
    drawOptions();
  });

  document.getElementById('dd-save-btn').addEventListener('click', () => {
    if (FORBIDDEN_DROPDOWN_FIELDS.has(selectedField)) return;
    ddCfg[selectedField] = {
      enabled: document.getElementById('dd-enabled').checked,
      options: [...draftOptions]
    };
    saveFieldDropdownConfigs(ddCfg);
    const msg = document.getElementById('dd-msg');
    msg.className = 'msg ok';
    msg.textContent = '已儲存設定';
  });

  loadField(selectedField);
}
