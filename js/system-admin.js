import { apiFetch } from './api.js';

const USER_COLUMNS = [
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

const LOCKED_AFTER_CREATE_FIELDS = new Set(['user_id', 'email']);
const READONLY_SYSTEM_FIELDS = new Set(['last_seen_in_group', 'last_sync_at', 'updated_at']);
const STORAGE_KEY_FIELD_META = 'femh_user_sheet_field_meta_v1';

function defaultFieldMeta() {
  const meta = {};
  for (const col of USER_COLUMNS) {
    meta[col] = { label: col, useDropdown: false, options: [] };
  }
  return meta;
}

function loadFieldMeta() {
  const base = defaultFieldMeta();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY_FIELD_META) || '{}');
    for (const col of USER_COLUMNS) {
      if (raw[col]) {
        base[col] = {
          label: String(raw[col].label || col).trim() || col,
          useDropdown: FORBIDDEN_DROPDOWN_FIELDS.has(col) ? false : Boolean(raw[col].useDropdown),
          options: FORBIDDEN_DROPDOWN_FIELDS.has(col)
            ? []
            : (Array.isArray(raw[col].options) ? raw[col].options.map(String) : [])
        };
      }
    }
  } catch {}
  return base;
}

function saveFieldMeta(meta) {
  localStorage.setItem(STORAGE_KEY_FIELD_META, JSON.stringify(meta));
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function cellKey(rIdx, col) {
  return `${rIdx}::${col}`;
}

export async function renderUserListAdminPane(container, { canMaintain, user, realUser, refreshAll }) {
  const res = await apiFetch('/api/admin/users');
  const rawUsers = res.ok && Array.isArray(res.data?.users) ? res.data.users : [];

  // 若能成功取得 /api/admin/users 且有 canMaintain（或後端已放行管理者），允許維護
  const currentU = realUser || user || {};
  const allowEdit = Boolean(
    canMaintain ||
    String(currentU.is_admin || '').trim() === '是' ||
    String(currentU.department || '').trim() === '藥學教育組' ||
    currentU.is_edu_admin ||
    currentU.is_sys_admin
  );

  const rows = rawUsers.map((u) => {
    const item = { _isNew: false, _deleted: false };
    for (const col of USER_COLUMNS) item[col] = u[col] ?? '';
    return item;
  });

  const persistedIds = new Set(
    rows.map((r) => String(r.user_id || '').trim().toUpperCase()).filter(Boolean)
  );

  let fieldMeta = loadFieldMeta();
  const dirtyCells = new Set();
  const invalidCells = new Set();
  const selectedCells = new Set();
  let noticeText = '';
  let saving = false;

  function hasDropdown(col) {
    if (FORBIDDEN_DROPDOWN_FIELDS.has(col)) return false;
    const m = fieldMeta[col];
    return Boolean(m && m.useDropdown && Array.isArray(m.options) && m.options.length > 0);
  }

  function isLocked(row, col) {
    if (!allowEdit || !row || row._deleted) return true;
    if (READONLY_SYSTEM_FIELDS.has(col)) return true;
    if (LOCKED_AFTER_CREATE_FIELDS.has(col)) {
      const uid = String(row.user_id || '').trim().toUpperCase();
      if (!row._isNew && uid && persistedIds.has(uid)) return true;
    }
    return false;
  }

  function checkCellValid(rIdx, col, val) {
    const k = cellKey(rIdx, col);
    if (!hasDropdown(col)) {
      invalidCells.delete(k);
      return true;
    }
    const s = String(val ?? '').trim();
    if (s === '') {
      invalidCells.delete(k);
      return true;
    }
    const ok = fieldMeta[col].options.includes(s);
    if (!ok) invalidCells.add(k);
    else invalidCells.delete(k);
    return ok;
  }

  function checkAllCells() {
    invalidCells.clear();
    rows.forEach((r, rIdx) => {
      if (r._deleted) return;
      USER_COLUMNS.forEach((col) => checkCellValid(rIdx, col, r[col]));
    });
  }

  function updateCellValue(rIdx, col, nextVal) {
    const row = rows[rIdx];
    if (!row || row._deleted || isLocked(row, col)) return;
    if (String(row[col] ?? '') !== String(nextVal ?? '')) {
      row[col] = nextVal;
      dirtyCells.add(cellKey(rIdx, col));
    }
    checkCellValid(rIdx, col, nextVal);
    noticeText = invalidCells.size > 0
      ? '警示：有儲存格的值不在下拉式選單選項內（紅框標示），請修改至符合選項後再存檔'
      : '';
    draw();
  }

  async function applyPasteMatrix(text) {
    if (!allowEdit || !text) return;
    const targetList = selectedCells.size > 0 ? [...selectedCells] : [cellKey(0, 'name')];
    const parsed = targetList[0].split('::');
    const startR = Number(parsed[0]);
    const startC = Math.max(0, USER_COLUMNS.indexOf(parsed[1]));

    const matrix = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((line, idx, arr) => !(idx === arr.length - 1 && line === ''))
      .map((line) => line.split('\t'));

    if (!matrix.length) return;

    if (matrix.length === 1 && matrix[0].length === 1 && selectedCells.size > 1) {
      const val = matrix[0][0];
      for (const k of selectedCells) {
        const [rStr, col] = k.split('::');
        const rIdx = Number(rStr);
        if (rows[rIdx] && !rows[rIdx]._deleted && !isLocked(rows[rIdx], col)) {
          rows[rIdx][col] = val;
          dirtyCells.add(k);
          checkCellValid(rIdx, col, val);
        }
      }
    } else {
      for (let dr = 0; dr < matrix.length; dr++) {
        const rIdx = startR + dr;
        if (!rows[rIdx]) {
          const newR = { _isNew: true, _deleted: false };
          USER_COLUMNS.forEach((c) => { newR[c] = ''; });
          rows.push(newR);
        }
        for (let dc = 0; dc < matrix[dr].length; dc++) {
          const cIdx = startC + dc;
          if (cIdx >= USER_COLUMNS.length) break;
          const col = USER_COLUMNS[cIdx];
          if (!isLocked(rows[rIdx], col)) {
            rows[rIdx][col] = matrix[dr][dc];
            dirtyCells.add(cellKey(rIdx, col));
            checkCellValid(rIdx, col, matrix[dr][dc]);
          }
        }
      }
    }

    noticeText = invalidCells.size > 0
      ? '警示：貼上內容有不符合下拉式選單選項的值（紅框標示），請修改至符合選項後再存檔'
      : '';
    draw();
  }

  async function saveBatch() {
    if (!allowEdit || saving) return;
    checkAllCells();
    if (invalidCells.size > 0) {
      noticeText = '警示：有欄位的值不在下拉式選單選項內（紅框標示），請修改至符合選項後才能存檔';
      draw();
      alert(noticeText);
      return;
    }

    const dirtyRowSet = new Set();
    dirtyCells.forEach((k) => dirtyRowSet.add(Number(k.split('::')[0])));

    const targets = [...dirtyRowSet]
      .map((idx) => rows[idx])
      .filter((r) => r && !r._deleted && String(r.user_id || '').trim());

    if (targets.length === 0) {
      alert('沒有需要存檔的修改資料（請確認已填寫 user_id）');
      return;
    }

    for (const r of targets) {
      if (!String(r.name || '').trim()) {
        alert(`員工編號 ${String(r.user_id).trim()} 尚未填寫 name，請補齊後再存檔`);
        return;
      }
    }

    saving = true;
    draw();
    let okCount = 0;
    try {
      for (const r of targets) {
        const uid = String(r.user_id).trim().toUpperCase();
        const body = {
          is_new: Boolean(r._isNew && !persistedIds.has(uid)),
          user_id: uid,
          name: String(r.name || '').trim(),
          email: String(r.email || '').trim(),
          status: String(r.status || '').trim(),
          department: String(r.department || '').trim(),
          prof_level: String(r.prof_level || '').trim(),
          info_level: String(r.info_level || '').trim(),
          mgmt_role: String(r.mgmt_role || '').trim(),
          student_role: String(r.student_role || '').trim(),
          teacher_role: String(r.teacher_role || '').trim(),
          is_admin: String(r.is_admin || '否').trim(),
          join_date: String(r.join_date || '').trim(),
          leave_date: String(r.leave_date || '').trim(),
          password: uid
        };
        const resp = await apiFetch('/api/admin/users/save', {
          method: 'POST',
          body: JSON.stringify(body)
        });
        if (!resp.ok) {
          alert(`儲存 ${uid} 失敗（已完成 ${okCount} 筆）：${resp.data?.error || '未知錯誤'}`);
          return;
        }
        persistedIds.add(uid);
        r._isNew = false;
        okCount += 1;
      }

      dirtyCells.clear();
      invalidCells.clear();
      noticeText = '';
      alert(`批次存檔完成（共 ${okCount} 筆）`);
      if (typeof refreshAll === 'function') await refreshAll();
    } finally {
      saving = false;
      draw();
    }
  }

  function draw() {
    fieldMeta = loadFieldMeta();
    checkAllCells();

    container.innerHTML = `
      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;">員工清單維護</h2>
            <div style="font-size:0.8rem; color:var(--muted); margin-top:2px;">
              黃底為已修改；紅框為不在下拉選項內；user_id 與 email 建立後不可修改；按 Delete 可清除勾選/選取儲存格。
            </div>
          </div>
          ${allowEdit ? `
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" id="btn-add-row" class="btn btn-sm btn-secondary" ${saving ? 'disabled' : ''}>＋ 新增列</button>
              <button type="button" id="btn-clear-selected" class="btn btn-sm btn-secondary" ${saving ? 'disabled' : ''}>刪除選取內容</button>
              <button type="button" id="btn-save-batch" class="btn btn-sm btn-success" ${saving ? 'disabled' : ''}>${saving ? '存檔中...' : '存檔'}</button>
              <button type="button" id="btn-open-dd-modal" class="btn btn-sm" ${saving ? 'disabled' : ''}>下拉式清單維護</button>
            </div>
          ` : ''}
        </div>

        ${noticeText ? `<div class="msg err" style="margin-bottom:10px;">${esc(noticeText)}</div>` : ''}

        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                ${allowEdit ? '<th>選取</th>' : ''}
                ${USER_COLUMNS.map((col) => `<th>${esc(fieldMeta[col]?.label || col)}</th>`).join('')}
                ${allowEdit ? '<th>操作</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${rows.map((row, rIdx) => {
                if (row._deleted) return '';
                return `
                  <tr>
                    ${allowEdit ? `
                      <td><input type="checkbox" class="row-pick-all" data-r="${rIdx}" style="width:auto;" /></td>
                    ` : ''}
                    ${USER_COLUMNS.map((col) => {
                      const k = cellKey(rIdx, col);
                      const isDirty = dirtyCells.has(k);
                      const isInvalid = invalidCells.has(k);
                      const isSel = selectedCells.has(k);
                      const locked = isLocked(row, col);
                      const val = String(row[col] ?? '');
                      const bg = isInvalid ? '#fee2e2' : (isDirty ? '#fef08a' : (locked ? '#f8fafc' : '#ffffff'));
                      const border = isInvalid ? '2px solid #dc2626' : (isSel ? '2px solid #0284c7' : '1px solid var(--border)');

                      if (locked) {
                        return `<td style="background:${bg}; border:${border}; color:var(--muted);">${val === '' ? '-' : esc(val)}</td>`;
                      }

                      if (hasDropdown(col)) {
                        const opts = fieldMeta[col].options;
                        const inOpts = opts.includes(val);
                        return `
                          <td style="background:${bg}; border:${border}; padding:2px;">
                            <select class="sheet-cell" data-r="${rIdx}" data-col="${col}" style="padding:4px 6px; font-size:0.83rem; min-width:110px;">
                              <option value="">-- 請選擇 --</option>
                              ${!inOpts && val !== '' ? `<option value="${esc(val)}" selected>${esc(val)}（不符選項）</option>` : ''}
                              ${opts.map((o) => `<option value="${esc(o)}" ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}
                            </select>
                          </td>
                        `;
                      }

                      return `
                        <td style="background:${bg}; border:${border}; padding:2px;">
                          <input type="text" class="sheet-cell" data-r="${rIdx}" data-col="${col}" value="${esc(val)}" style="padding:4px 6px; font-size:0.83rem; min-width:110px;" />
                        </td>
                      `;
                    }).join('')}
                    ${allowEdit ? `
                      <td style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-sm btn-secondary btn-reset-pwd" data-uid="${esc(row.user_id || '')}">重置密碼</button>
                        ${row._isNew ? `<button type="button" class="btn btn-sm btn-danger btn-rm-row" data-r="${rIdx}">移除列</button>` : ''}
                      </td>
                    ` : ''}
                  </tr>
                `;
              }).join('') || `<tr><td colspan="${USER_COLUMNS.length + (allowEdit ? 2 : 0)}">無人員資料</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    if (!allowEdit) return;

    document.getElementById('btn-add-row')?.addEventListener('click', () => {
      const nr = { _isNew: true, _deleted: false };
      USER_COLUMNS.forEach((c) => { nr[c] = ''; });
      rows.push(nr);
      draw();
    });

    document.getElementById('btn-clear-selected')?.addEventListener('click', () => {
      if (!selectedCells.size) return alert('請先點選或勾選要清除內容的儲存格');
      selectedCells.forEach((k) => {
        const [rStr, col] = k.split('::');
        const rIdx = Number(rStr);
        if (rows[rIdx] && !rows[rIdx]._deleted && !isLocked(rows[rIdx], col)) {
          rows[rIdx][col] = '';
          dirtyCells.add(k);
          checkCellValid(rIdx, col, '');
        }
      });
      draw();
    });

    document.getElementById('btn-save-batch')?.addEventListener('click', saveBatch);

    document.getElementById('btn-open-dd-modal')?.addEventListener('click', () => {
      openDropdownConfigModal(fieldMeta, (nextMeta) => {
        fieldMeta = nextMeta;
        saveFieldMeta(fieldMeta);
        draw();
      });
    });

    container.querySelectorAll('.row-pick-all').forEach((chk) => {
      chk.addEventListener('change', () => {
        const rIdx = Number(chk.dataset.r);
        USER_COLUMNS.forEach((col) => {
          const k = cellKey(rIdx, col);
          if (chk.checked) selectedCells.add(k);
          else selectedCells.delete(k);
        });
        draw();
      });
    });

    container.querySelectorAll('.sheet-cell').forEach((el) => {
      const rIdx = Number(el.dataset.r);
      const col = el.dataset.col;
      const k = cellKey(rIdx, col);

      el.addEventListener('focus', () => {
        selectedCells.add(k);
      });

      el.addEventListener('change', () => {
        updateCellValue(rIdx, col, el.value);
      });

      if (el.tagName === 'INPUT') {
        el.addEventListener('blur', () => {
          updateCellValue(rIdx, col, el.value);
        });
        el.addEventListener('paste', (e) => {
          const txt = e.clipboardData?.getData('text/plain');
          if (txt && (txt.includes('\t') || txt.includes('\n'))) {
            e.preventDefault();
            selectedCells.clear();
            selectedCells.add(k);
            applyPasteMatrix(txt);
          }
        });
      }
    });

    container.querySelectorAll('.btn-reset-pwd').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = String(btn.dataset.uid || '').trim().toUpperCase();
        if (!uid) return alert('請先填寫並存檔該員的 user_id');
        if (!confirm(`確定將 ${uid} 的密碼重設為預設值（${uid}）嗎？`)) return;
        const r = await apiFetch('/api/admin/users/reset-password', {
          method: 'POST',
          body: JSON.stringify({ user_id: uid })
        });
        alert(r.ok ? `已將 ${uid} 密碼重設為預設值` : (r.data?.error || '重設失敗'));
      });
    });

    container.querySelectorAll('.btn-rm-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rIdx = Number(btn.dataset.r);
        if (rows[rIdx]?._isNew) {
          rows[rIdx]._deleted = true;
          draw();
        }
      });
    });
  }

  draw();
}

function openDropdownConfigModal(initialMeta, onApplied) {
  document.getElementById('dropdown-config-modal')?.remove();
  const meta = JSON.parse(JSON.stringify(initialMeta || defaultFieldMeta()));
  let currentCol = USER_COLUMNS.find((c) => !FORBIDDEN_DROPDOWN_FIELDS.has(c)) || 'department';

  const modal = document.createElement('div');
  modal.id = 'dropdown-config-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
  document.body.appendChild(modal);

  function syncDraft() {
    const labelEl = modal.querySelector('#cfg-col-label');
    const ddEl = modal.querySelector('#cfg-use-dropdown');
    const forbidden = FORBIDDEN_DROPDOWN_FIELDS.has(currentCol);
    if (!meta[currentCol]) meta[currentCol] = { label: currentCol, useDropdown: false, options: [] };
    meta[currentCol].label = String(labelEl?.value || currentCol).trim() || currentCol;
    meta[currentCol].useDropdown = forbidden ? false : Boolean(ddEl?.checked);
  }

  function renderModal() {
    const colMeta = meta[currentCol] || { label: currentCol, useDropdown: false, options: [] };
    const forbidden = FORBIDDEN_DROPDOWN_FIELDS.has(currentCol);

    modal.innerHTML = `
      <div class="card" style="max-width:600px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
          <h3 style="margin:0;">下拉式清單維護（員工清單）</h3>
          <button type="button" id="dd-close-x" class="btn btn-sm btn-secondary">關閉</button>
        </div>

        <p style="color:var(--muted); font-size:0.82rem; margin-top:0;">
          限制 <code>user_id</code>、<code>password</code>、<code>is_admin</code>、<code>email</code>、<code>last_seen_in_group</code>、<code>last_sync_at</code>、<code>updated_at</code> 不可設為下拉式選單。
        </p>

        <div class="form-group">
          <label for="cfg-col-select">選擇欄位</label>
          <select id="cfg-col-select">
            ${USER_COLUMNS.map((c) => `<option value="${c}" ${c === currentCol ? 'selected' : ''}>${c}（顯示：${esc(meta[c]?.label || c)}）</option>`).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="cfg-col-label">欄位顯示名稱</label>
          <input id="cfg-col-label" type="text" value="${esc(colMeta.label || currentCol)}" />
        </div>

        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; margin:0;">
            <input id="cfg-use-dropdown" type="checkbox" style="width:auto;" ${colMeta.useDropdown ? 'checked' : ''} ${forbidden ? 'disabled' : ''} />
            使用下拉式選單寫入（未勾選則以一般輸入值寫入）
          </label>
        </div>

        <div id="cfg-opts-area" class="${forbidden || !colMeta.useDropdown ? 'hidden' : ''}">
          <div style="display:flex; gap:8px; margin-bottom:10px;">
            <input id="cfg-new-opt" type="text" placeholder="新增下拉選項" />
            <button type="button" id="cfg-add-opt-btn" class="btn btn-sm">新增選項</button>
          </div>
          <div class="table-scroll">
            <table>
              <thead><tr><th>排序</th><th>選項</th><th>移除</th></tr></thead>
              <tbody>
                ${(colMeta.options || []).map((opt, idx) => `
                  <tr>
                    <td>
                      <button type="button" class="btn btn-sm btn-secondary opt-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                      <button type="button" class="btn btn-sm btn-secondary opt-dn" data-idx="${idx}" ${idx === (colMeta.options || []).length - 1 ? 'disabled' : ''}>↓</button>
                    </td>
                    <td>${esc(opt)}</td>
                    <td><button type="button" class="btn btn-sm btn-danger opt-rm" data-idx="${idx}">移除</button></td>
                  </tr>
                `).join('') || '<tr><td colspan="3">尚無選項</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div style="margin-top:14px; display:flex; gap:8px; justify-content:flex-end;">
          <button type="button" id="dd-cancel-btn" class="btn btn-sm btn-secondary">取消</button>
          <button type="button" id="dd-apply-btn" class="btn btn-sm btn-success">套用設定</button>
        </div>
      </div>
    `;

    const close = () => modal.remove();
    modal.querySelector('#dd-close-x').addEventListener('click', close);
    modal.querySelector('#dd-cancel-btn').addEventListener('click', close);

    modal.querySelector('#cfg-col-select').addEventListener('change', (e) => {
      syncDraft();
      currentCol = e.target.value;
      renderModal();
    });

    modal.querySelector('#cfg-use-dropdown').addEventListener('change', (e) => {
      if (forbidden) return;
      syncDraft();
      modal.querySelector('#cfg-opts-area')?.classList.toggle('hidden', !e.target.checked);
    });

    modal.querySelector('#cfg-add-opt-btn')?.addEventListener('click', () => {
      syncDraft();
      const v = (modal.querySelector('#cfg-new-opt')?.value || '').trim();
      if (!v) return;
      if (!Array.isArray(meta[currentCol].options)) meta[currentCol].options = [];
      if (!meta[currentCol].options.includes(v)) meta[currentCol].options.push(v);
      renderModal();
    });

    modal.querySelectorAll('.opt-up').forEach((b) => {
      b.addEventListener('click', () => {
        syncDraft();
        const i = Number(b.dataset.idx);
        const list = meta[currentCol].options;
        [list[i - 1], list[i]] = [list[i], list[i - 1]];
        renderModal();
      });
    });

    modal.querySelectorAll('.opt-dn').forEach((b) => {
      b.addEventListener('click', () => {
        syncDraft();
        const i = Number(b.dataset.idx);
        const list = meta[currentCol].options;
        [list[i], list[i + 1]] = [list[i + 1], list[i]];
        renderModal();
      });
    });

    modal.querySelectorAll('.opt-rm').forEach((b) => {
      b.addEventListener('click', () => {
        syncDraft();
        meta[currentCol].options.splice(Number(b.dataset.idx), 1);
        renderModal();
      });
    });

    modal.querySelector('#dd-apply-btn').addEventListener('click', () => {
      syncDraft();
      if (typeof onApplied === 'function') onApplied(meta);
      close();
    });
  }

  renderModal();
}

export async function renderSystemAdminPage(adminContainer, { payload, closeAdmin }) {
  const initialMeta = payload?.fieldMeta ? JSON.parse(JSON.stringify(payload.fieldMeta)) : loadFieldMeta();
  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
        <h3 style="margin:0;">員工清單下拉式清單維護</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>
      <p style="color:var(--muted); font-size:0.86rem; margin:0 0 12px;">
        可設定欄位顯示名稱、是否使用下拉式選單寫入與選項排序。
      </p>
      <button type="button" id="btn-reopen-dd-modal" class="btn btn-sm">開啟下拉式清單維護彈窗</button>
    </section>
  `;

  const openIt = () => {
    openDropdownConfigModal(initialMeta, (nextMeta) => {
      saveFieldMeta(nextMeta);
      if (typeof payload?.onMetaUpdated === 'function') payload.onMetaUpdated(nextMeta);
    });
  };

  adminContainer.querySelector('#adm-close-panel')?.addEventListener('click', () => closeAdmin?.());
  adminContainer.querySelector('#btn-reopen-dd-modal')?.addEventListener('click', openIt);
  openIt();
}
