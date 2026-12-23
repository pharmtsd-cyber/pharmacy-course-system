import { apiFetch } from './api.js';

const USER_COLUMNS = [
  'user_id',
  'name',
  'email',
  'status',
  'join_date',
  'leave_date',
  'department',
  'mgmt_role',
  'student_role',
  'teacher_role',
  'info_level',
  'is_admin',
  'updated_at',
  'prof_level',
  'last_seen_in_group',
  'last_sync_at'
];

const DEFAULT_FIELD_LABELS = {
  user_id: '員工編號',
  name: '姓名',
  email: 'FEMH_ID',
  status: '狀態',
  join_date: '到職日期',
  leave_date: '離職日期',
  department: '所屬單位',
  mgmt_role: '身分',
  student_role: '學生身分',
  teacher_role: '教師身分',
  info_level: '資訊權限',
  is_admin: '系統管理員',
  updated_at: '更新時間',
  prof_level: '進階',
  last_seen_in_group: '最近單位',
  last_sync_at: '最近登入時間'
};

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
const STORAGE_KEY_FIELD_META = 'femh_user_sheet_field_meta_v2';

const USER_DEFAULTS = {
  status: '在職',
  department: '藥學部',
  prof_level: 'P0',
  info_level: 'C',
  mgmt_role: '一般藥師',
  student_role: '不適用',
  teacher_role: '非教師',
  is_admin: '否',
  joinDateUseTodayOnCreate: true,
  defaultPasswordEqualsUserId: true
};

function getTodayDateString() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function getNowDateTimeString() {
  const now = new Date();
  const datePart = getTodayDateString();
  const timePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(now);
  return `${datePart} ${timePart}`;
}

function normalizeDateInputValue(val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  const match = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!match) return '';
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

function defaultFieldMeta() {
  const meta = {};
  for (const col of USER_COLUMNS) {
    meta[col] = {
      label: DEFAULT_FIELD_LABELS[col] || col,
      useDropdown: false,
      options: []
    };
  }
  return meta;
}

function normalizeFieldMetaObject(raw) {
  const base = defaultFieldMeta();
  if (!raw || typeof raw !== 'object') return base;
  for (const col of USER_COLUMNS) {
    if (raw[col]) {
      const isForbidden = FORBIDDEN_DROPDOWN_FIELDS.has(col);
      base[col] = {
        label: String(raw[col].label || DEFAULT_FIELD_LABELS[col] || col).trim() || (DEFAULT_FIELD_LABELS[col] || col),
        useDropdown: isForbidden ? false : Boolean(raw[col].useDropdown),
        options: isForbidden
          ? []
          : (Array.isArray(raw[col].options) ? raw[col].options.map(String) : [])
      };
    }
  }
  return base;
}

function loadLocalFieldMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY_FIELD_META) || 'null');
    if (raw && typeof raw === 'object') {
      return { hasLocal: true, meta: normalizeFieldMetaObject(raw) };
    }
  } catch {}
  return { hasLocal: false, meta: defaultFieldMeta() };
}

function saveLocalFieldMeta(meta) {
  localStorage.setItem(STORAGE_KEY_FIELD_META, JSON.stringify(meta));
}

async function fetchFieldMetaFromD1() {
  const res = await apiFetch('/api/admin/user-field-meta');
  if (!res.ok || !res.data?.fields || typeof res.data.fields !== 'object') {
    return { ok: false, hasDbRows: false, meta: defaultFieldMeta() };
  }
  const dbFields = res.data.fields;
  const hasDbRows = Object.keys(dbFields).length > 0;
  return {
    ok: true,
    hasDbRows,
    meta: normalizeFieldMetaObject(dbFields)
  };
}

async function persistFieldMetaToD1(meta) {
  const normalized = normalizeFieldMetaObject(meta);
  saveLocalFieldMeta(normalized);
  return await apiFetch('/api/admin/user-field-meta', {
    method: 'POST',
    body: JSON.stringify({ fields: normalized })
  });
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
  const [usersRes, dbMetaRes] = await Promise.all([
    apiFetch('/api/admin/users'),
    fetchFieldMetaFromD1()
  ]);

  const rawUsers = usersRes.ok && Array.isArray(usersRes.data?.users) ? usersRes.data.users : [];
  const localInfo = loadLocalFieldMeta();

  let fieldMeta = defaultFieldMeta();
  if (dbMetaRes.ok && dbMetaRes.hasDbRows) {
    fieldMeta = dbMetaRes.meta;
    saveLocalFieldMeta(fieldMeta);
  } else if (localInfo.hasLocal) {
    fieldMeta = localInfo.meta;
    await persistFieldMetaToD1(fieldMeta);
  }

  const currentU = realUser || user || {};
  const allowEdit = Boolean(
    canMaintain ||
    String(currentU.is_admin || '').trim() === '是' ||
    String(currentU.department || '').trim() === '藥學教育組' ||
    currentU.is_edu_admin ||
    currentU.is_sys_admin
  );

  const rows = rawUsers.map((u) => {
    const item = { _isNew: false };
    for (const col of USER_COLUMNS) {
      item[col] = u[col] ?? '';
    }
    return item;
  });

  const persistedIds = new Set(
    rows.map((r) => String(r.user_id || '').trim().toUpperCase()).filter(Boolean)
  );

  const checkedRowIndices = new Set();
  const dirtyCells = new Set();
  const invalidCells = new Set();
  const selectedFilterSets = {}; // { [col]: Set<string> }
  let keywordFilter = '';
  let batchTargetCol = '';
  let batchFillValue = '';
  let noticeText = '';
  let saving = false;

  function hasDropdown(col) {
    if (FORBIDDEN_DROPDOWN_FIELDS.has(col)) return false;
    const m = fieldMeta[col];
    return Boolean(m && m.useDropdown && Array.isArray(m.options) && m.options.length > 0);
  }

  function getDropdownColumns() {
    return USER_COLUMNS.filter((col) => hasDropdown(col));
  }

  function syncDropdownFiltersWithMeta() {
    const ddCols = new Set(getDropdownColumns());
    Object.keys(selectedFilterSets).forEach((col) => {
      if (!ddCols.has(col)) delete selectedFilterSets[col];
    });
    ddCols.forEach((col) => {
      if (!(col in selectedFilterSets)) {
        selectedFilterSets[col] = new Set();
      } else {
        const validOpts = new Set((fieldMeta[col]?.options || []).map(String));
        for (const v of [...selectedFilterSets[col]]) {
          if (!validOpts.has(v)) selectedFilterSets[col].delete(v);
        }
      }
    });
    const editableCols = USER_COLUMNS.filter(
      (c) => !READONLY_SYSTEM_FIELDS.has(c) && !LOCKED_AFTER_CREATE_FIELDS.has(c)
    );
    if (!batchTargetCol || !editableCols.includes(batchTargetCol)) {
      batchTargetCol = editableCols[0] || 'status';
    }
  }

  function isLocked(row, col) {
    if (!allowEdit || !row) return true;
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
      USER_COLUMNS.forEach((col) => checkCellValid(rIdx, col, r[col]));
    });
  }

  function hasAnyActiveFilter() {
    if (keywordFilter.trim() !== '') return true;
    return Object.values(selectedFilterSets).some((set) => set && set.size > 0);
  }

  function getFilteredRowEntries() {
    const kw = keywordFilter.trim().toLowerCase();
    const ddCols = getDropdownColumns();

    return rows
      .map((row, rIdx) => ({ row, rIdx }))
      .filter(({ row }) => {
        for (const col of ddCols) {
          const pickedSet = selectedFilterSets[col];
          if (pickedSet && pickedSet.size > 0) {
            if (!pickedSet.has(String(row[col] ?? ''))) {
              return false;
            }
          }
        }
        if (kw) {
          const hay = USER_COLUMNS.map((c) => String(row[c] ?? '')).join(' ').toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });
  }

  function countOptionAcrossAllUsers(col, optVal) {
    return rows.reduce((cnt, r) => (String(r[col] ?? '') === String(optVal) ? cnt + 1 : cnt), 0);
  }

  function calcSelectedSumForColumn(col) {
    const pickedSet = selectedFilterSets[col];
    if (!pickedSet || pickedSet.size === 0) return 0;
    return [...pickedSet].reduce((sum, val) => sum + countOptionAcrossAllUsers(col, val), 0);
  }

  function toggleRowSelection(rIdx) {
    if (!allowEdit || !rows[rIdx]) return;
    if (checkedRowIndices.has(rIdx)) {
      checkedRowIndices.delete(rIdx);
    } else {
      checkedRowIndices.add(rIdx);
    }
    draw();
  }

  function applyBulkValueToCheckedRows() {
    if (!allowEdit) return;
    if (checkedRowIndices.size === 0) {
      alert('請先勾選至少一筆人員資料');
      return;
    }
    if (!batchTargetCol || READONLY_SYSTEM_FIELDS.has(batchTargetCol)) {
      alert('請選擇可修改的目標欄位');
      return;
    }

    const val = String(batchFillValue ?? '').trim();
    let changedCount = 0;

    for (const rIdx of checkedRowIndices) {
      const row = rows[rIdx];
      if (!row || isLocked(row, batchTargetCol)) continue;
      if (String(row[batchTargetCol] ?? '') !== val) {
        row[batchTargetCol] = val;
        dirtyCells.add(cellKey(rIdx, batchTargetCol));
        changedCount += 1;
      }
      checkCellValid(rIdx, batchTargetCol, val);
    }

    noticeText = invalidCells.size > 0
      ? '警示：有欄位的值不在下拉式選單選項內（紅框標示），請修改至符合選項後再存檔'
      : (changedCount > 0
        ? `已將 ${changedCount} 筆的 ${fieldMeta[batchTargetCol]?.label || batchTargetCol} 更新為「${val || '（空白）'}」（黃底標示，按存檔後寫入）`
        : '');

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
      .filter((r) => r && String(r.user_id || '').trim());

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
        const isNewItem = Boolean(r._isNew && !persistedIds.has(uid));
        const body = {
          is_new: isNewItem,
          user_id: uid,
          name: String(r.name || '').trim(),
          email: isNewItem ? '' : String(r.email || '').trim(),
          status: String(r.status || USER_DEFAULTS.status).trim(),
          department: String(r.department || USER_DEFAULTS.department).trim(),
          prof_level: String(r.prof_level || USER_DEFAULTS.prof_level).trim(),
          info_level: String(r.info_level || USER_DEFAULTS.info_level).trim(),
          mgmt_role: String(r.mgmt_role || USER_DEFAULTS.mgmt_role).trim(),
          student_role: String(r.student_role || USER_DEFAULTS.student_role).trim(),
          teacher_role: String(r.teacher_role || USER_DEFAULTS.teacher_role).trim(),
          is_admin: String(r.is_admin || USER_DEFAULTS.is_admin).trim(),
          join_date: normalizeDateInputValue(r.join_date) || (isNewItem && USER_DEFAULTS.joinDateUseTodayOnCreate ? getTodayDateString() : ''),
          leave_date: isNewItem ? '' : normalizeDateInputValue(r.leave_date),
          updated_at: getNowDateTimeString(),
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

  function openRowEditModal(existingRowIdx = null) {
    document.getElementById('user-row-modal')?.remove();
    const isNew = existingRowIdx === null || existingRowIdx === undefined;
    const baseRow = isNew ? {} : { ...rows[existingRowIdx] };

    const newEditableCols = [
      'user_id',
      'name',
      'status',
      'join_date',
      'department',
      'mgmt_role',
      'student_role',
      'teacher_role',
      'info_level',
      'is_admin',
      'prof_level'
    ];

    const editEditableCols = USER_COLUMNS.filter(
      (col) => !READONLY_SYSTEM_FIELDS.has(col) && !LOCKED_AFTER_CREATE_FIELDS.has(col)
    );

    const colsToRender = isNew ? newEditableCols : editEditableCols;

    const modal = document.createElement('div');
    modal.id = 'user-row-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
    document.body.appendChild(modal);

    const renderFieldInput = (col) => {
      const label = esc(fieldMeta[col]?.label || col);
      let val = String(baseRow[col] ?? '');

      if (isNew) {
        if (col === 'join_date' && USER_DEFAULTS.joinDateUseTodayOnCreate) val = getTodayDateString();
        else if (col in USER_DEFAULTS && !val) val = USER_DEFAULTS[col];
        if (col === 'prof_level') val = USER_DEFAULTS.prof_level;
      }

      if (col === 'join_date' || col === 'leave_date') {
        const dateVal = normalizeDateInputValue(val);
        return `
          <div class="form-group">
            <label>${label}</label>
            <input type="date" id="rmf-${col}" value="${esc(dateVal)}" />
          </div>
        `;
      }

      if (col === 'is_admin') {
        return `
          <div class="form-group">
            <label>${label}</label>
            <select id="rmf-${col}">
              <option value="否" ${val === '是' ? '' : 'selected'}>否</option>
              <option value="是" ${val === '是' ? 'selected' : ''}>是</option>
            </select>
          </div>
        `;
      }

      if (hasDropdown(col)) {
        const opts = fieldMeta[col].options;
        const inOpts = opts.includes(val);
        return `
          <div class="form-group">
            <label>${label}</label>
            <select id="rmf-${col}">
              <option value="">-- 請選擇 --</option>
              ${!inOpts && val !== '' ? `<option value="${esc(val)}" selected>${esc(val)}（目前值不在選項內）</option>` : ''}
              ${opts.map((o) => `<option value="${esc(o)}" ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}
            </select>
          </div>
        `;
      }

      return `
        <div class="form-group">
          <label>${label}${col === 'user_id' || col === 'name' ? ' *' : ''}</label>
          <input type="text" id="rmf-${col}" value="${esc(val)}" ${col === 'user_id' || col === 'name' ? 'required' : ''} />
        </div>
      `;
    };

    modal.innerHTML = `
      <div class="card" style="max-width:720px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
          <h3 style="margin:0;">${isNew ? '新增人員' : `編輯人員（${esc(baseRow.user_id || '')}）`}</h3>
          <button type="button" id="rm-close-x" class="btn btn-sm btn-secondary">關閉</button>
        </div>

        <form id="rm-form" class="grid-2">
          ${colsToRender.map((col) => renderFieldInput(col)).join('')}
          <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px; justify-content:flex-end; align-items:center;">
            <span id="rm-msg" class="msg" style="margin:0;"></span>
            <button type="button" id="rm-cancel-btn" class="btn btn-sm btn-secondary">取消</button>
            <button type="submit" class="btn btn-sm btn-success">儲存</button>
          </div>
        </form>
      </div>
    `;

    const closeModal = () => modal.remove();
    modal.querySelector('#rm-close-x').addEventListener('click', closeModal);
    modal.querySelector('#rm-cancel-btn').addEventListener('click', closeModal);

    modal.querySelector('#rm-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const uid = isNew
        ? String(modal.querySelector('#rmf-user_id')?.value || '').trim().toUpperCase()
        : String(baseRow.user_id || '').trim().toUpperCase();
      const name = String(modal.querySelector('#rmf-name')?.value || '').trim();
      const msgEl = modal.querySelector('#rm-msg');
      if (!uid || !name) {
        msgEl.className = 'msg err';
        msgEl.textContent = '員工編號與姓名為必填';
        return;
      }

      const nowStr = getNowDateTimeString();
      const joinVal = isNew
        ? (normalizeDateInputValue(modal.querySelector('#rmf-join_date')?.value) || (USER_DEFAULTS.joinDateUseTodayOnCreate ? getTodayDateString() : ''))
        : normalizeDateInputValue(modal.querySelector('#rmf-join_date')?.value ?? baseRow.join_date);

      const leaveVal = isNew
        ? ''
        : normalizeDateInputValue(modal.querySelector('#rmf-leave_date')?.value ?? baseRow.leave_date);

      const emailVal = isNew
        ? ''
        : String(baseRow.email || '').trim();

      const profVal = isNew
        ? (String(modal.querySelector('#rmf-prof_level')?.value || '').trim() || USER_DEFAULTS.prof_level)
        : String(modal.querySelector('#rmf-prof_level')?.value ?? baseRow.prof_level ?? '').trim();

      const payload = {
        is_new: isNew,
        user_id: uid,
        name,
        email: emailVal,
        status: String(modal.querySelector('#rmf-status')?.value ?? baseRow.status ?? USER_DEFAULTS.status).trim(),
        department: String(modal.querySelector('#rmf-department')?.value ?? baseRow.department ?? USER_DEFAULTS.department).trim(),
        prof_level: profVal,
        info_level: String(modal.querySelector('#rmf-info_level')?.value ?? baseRow.info_level ?? USER_DEFAULTS.info_level).trim(),
        mgmt_role: String(modal.querySelector('#rmf-mgmt_role')?.value ?? baseRow.mgmt_role ?? USER_DEFAULTS.mgmt_role).trim(),
        student_role: String(modal.querySelector('#rmf-student_role')?.value ?? baseRow.student_role ?? USER_DEFAULTS.student_role).trim(),
        teacher_role: String(modal.querySelector('#rmf-teacher_role')?.value ?? baseRow.teacher_role ?? USER_DEFAULTS.teacher_role).trim(),
        is_admin: String(modal.querySelector('#rmf-is_admin')?.value ?? baseRow.is_admin ?? USER_DEFAULTS.is_admin).trim(),
        join_date: joinVal,
        leave_date: leaveVal,
        last_seen_in_group: isNew ? '' : String(baseRow.last_seen_in_group || ''),
        last_sync_at: isNew ? '' : String(baseRow.last_sync_at || ''),
        updated_at: nowStr,
        password: uid
      };

      const resp = await apiFetch('/api/admin/users/save', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        msgEl.className = 'msg err';
        msgEl.textContent = resp.data?.error || '儲存失敗';
        return;
      }

      persistedIds.add(uid);
      closeModal();
      alert('已儲存人員資料');
      if (typeof refreshAll === 'function') await refreshAll();
    });
  }

  function renderTagFiltersAndStats(filteredCount) {
    const ddCols = getDropdownColumns();

    const makeFieldCard = (col, extraStyle = '') => {
      const label = esc(fieldMeta[col]?.label || col);
      const pickedSet = selectedFilterSets[col] || new Set();
      const hasPicked = pickedSet.size > 0;
      const sumCnt = calcSelectedSumForColumn(col);
      const opts = fieldMeta[col].options || [];

      const chipsHtml = opts.map((o) => {
        const strOpt = String(o);
        const cnt = countOptionAcrossAllUsers(col, strOpt);
        const isSelected = pickedSet.has(strOpt);
        const isZero = cnt === 0;

        const chipBg = isSelected ? 'var(--primary, #0284c7)' : (isZero ? '#f8fafc' : '#ffffff');
        const chipColor = isSelected ? '#ffffff' : (isZero ? '#94a3b8' : 'var(--text, #1e293b)');
        const chipBorder = isSelected ? 'var(--primary, #0284c7)' : 'var(--border, #cbd5e1)';
        const badgeBg = isSelected ? 'rgba(255,255,255,0.24)' : '#f1f5f9';

        return `
          <button
            type="button"
            class="stat-opt-chip"
            data-col="${col}"
            data-val="${esc(strOpt)}"
            aria-pressed="${isSelected ? 'true' : 'false'}"
            style="display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:999px; border:1px solid ${chipBorder}; background:${chipBg}; color:${chipColor}; font-size:0.78rem; line-height:1.35; cursor:pointer; white-space:nowrap; width:auto;"
          >
            <span>${esc(strOpt)}</span>
            <span style="background:${badgeBg}; padding:0 6px; border-radius:999px; font-weight:700; font-size:0.73rem;">${cnt}</span>
          </button>
        `;
      }).join('');

      const sumBadge = hasPicked
        ? `<span style="background:#e0f2fe; color:var(--primary-dark, #0369a1); border-radius:999px; padding:1px 8px; font-size:0.73rem; font-weight:700; white-space:nowrap;">已選 ${pickedSet.size}・合計 ${sumCnt}</span>`
        : '';

      return `
        <div style="${extraStyle} background:var(--surface-2, #f8fafc); border:1px solid var(--border, #e2e8f0); border-radius:8px; padding:8px 11px; display:flex; flex-direction:column; gap:6px; box-sizing:border-box;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <span style="font-size:0.8rem; font-weight:700; color:var(--text, #334155); white-space:nowrap;">${label}</span>
            ${sumBadge}
          </div>
          <div style="display:flex; flex-direction:row; flex-wrap:wrap; gap:6px; align-items:center;">
            ${chipsHtml || '<span style="font-size:0.76rem; color:var(--muted, #94a3b8);">無選項</span>'}
          </div>
        </div>
      `;
    };

    const totalCardHtml = `
      <div style="background:var(--surface-2, #f8fafc); border:1px solid var(--border, #e2e8f0); border-radius:8px; padding:8px 14px; display:flex; flex-direction:column; justify-content:center; gap:4px; box-sizing:border-box; white-space:nowrap;">
        <span style="font-size:0.8rem; font-weight:700; color:var(--muted, #475569);">全部員工數</span>
        <div style="display:flex; align-items:baseline; gap:8px;">
          <span style="font-size:1.05rem; font-weight:800; color:var(--primary, #0284c7);">${rows.length} 人</span>
          <span style="font-size:0.75rem; color:var(--muted, #64748b);">篩選：${filteredCount} 人</span>
        </div>
      </div>
    `;

    const statusCol = ddCols.includes('status') ? 'status' : null;
    const deptCol = ddCols.includes('department') ? 'department' : null;
    const otherCols = ddCols.filter((c) => c !== 'status' && c !== 'department');

    return `
      <!-- 第一排：全部員工數 + 狀態 -->
      <div style="display:flex; flex-wrap:wrap; align-items:stretch; gap:8px; margin-bottom:8px;">
        ${totalCardHtml}
        ${statusCol ? makeFieldCard(statusCol, 'flex: 1 1 260px;') : ''}
      </div>

      <!-- 第二排：其他欄位小卡（依內容自動寬高，標籤橫向排列） -->
      <div style="display:flex; flex-wrap:wrap; align-items:flex-start; gap:8px; margin-bottom:8px;">
        ${otherCols.map((col) => makeFieldCard(col, 'flex: 0 1 auto; max-width:100%;')).join('')}
      </div>

      <!-- 第三排：所屬單位整排橫向佔滿 -->
      ${deptCol ? `
        <div style="margin-bottom:8px;">
          ${makeFieldCard(deptCol, 'width:100%;')}
        </div>
      ` : ''}
    `;
  }

  function renderBatchSetterControl() {
    const editableCols = USER_COLUMNS.filter(
      (c) => !READONLY_SYSTEM_FIELDS.has(c) && !LOCKED_AFTER_CREATE_FIELDS.has(c)
    );
    const colOpts = editableCols
      .map((c) => `<option value="${c}" ${c === batchTargetCol ? 'selected' : ''}>${esc(fieldMeta[c]?.label || c)}（${c}）</option>`)
      .join('');

    let valueInputHtml = '';
    if (hasDropdown(batchTargetCol)) {
      const opts = fieldMeta[batchTargetCol].options;
      valueInputHtml = `
        <select id="bulk-val-input" style="width:auto; min-width:150px; padding:5px 8px; font-size:0.83rem;">
          <option value="">-- 選擇下拉選項 --</option>
          ${opts.map((o) => `<option value="${esc(o)}" ${o === batchFillValue ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        </select>
      `;
    } else {
      valueInputHtml = `
        <input type="text" id="bulk-val-input" value="${esc(batchFillValue)}" placeholder="輸入要批次填入的值" style="width:auto; min-width:150px; padding:5px 8px; font-size:0.83rem;" />
      `;
    }

    return `
      <div style="background:var(--surface-2, #f8fafc); border:1px solid var(--border, #e2e8f0); border-radius:8px; padding:8px 12px; display:flex; gap:12px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <span style="font-size:0.82rem; font-weight:700; color:var(--text, #1e293b); white-space:nowrap;">批次改值（已勾選 ${checkedRowIndices.size} 列）：</span>
          <select id="bulk-col-select" style="width:auto; min-width:150px; padding:5px 8px; font-size:0.83rem;">${colOpts}</select>
          ${valueInputHtml}
          <button type="button" id="btn-apply-bulk" class="btn btn-sm" style="width:auto; white-space:nowrap;">套用至勾選列</button>
        </div>

        <div style="display:flex; gap:8px; align-items:center; flex:1; min-width:240px; max-width:400px;">
          <input
            type="text"
            id="user-kw-filter"
            value="${esc(keywordFilter)}"
            placeholder="模糊搜尋（員編、姓名、單位、身分...）"
            style="flex:1; min-width:150px; padding:5px 10px; font-size:0.83rem; border-radius:6px; border:1px solid var(--border); background:#fff;"
          />
          <button type="button" id="btn-clear-filters" class="btn btn-sm btn-secondary" style="width:auto; white-space:nowrap;" ${hasAnyActiveFilter() ? '' : 'disabled'}>清除篩選</button>
        </div>
      </div>
    `;
  }

  function draw() {
    syncDropdownFiltersWithMeta();
    checkAllCells();
    const filtered = getFilteredRowEntries();
    const allFilteredChecked = filtered.length > 0 && filtered.every(({ rIdx }) => checkedRowIndices.has(rIdx));

    container.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <section class="card" style="position:sticky; top:0; z-index:10; margin:0; padding:12px 14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px; flex-wrap:wrap;">
            <h2 style="margin:0; font-size:1.15rem;">員工清單維護</h2>
            ${allowEdit ? `
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" id="btn-open-new-modal" class="btn btn-sm">＋ 新增</button>
                <button type="button" id="btn-save-batch" class="btn btn-sm btn-success" ${saving ? 'disabled' : ''}>${saving ? '存檔中...' : '存檔'}</button>
                <button type="button" id="btn-open-dd-modal" class="btn btn-sm btn-secondary" ${saving ? 'disabled' : ''}>下拉式清單維護</button>
              </div>
            ` : ''}
          </div>

          ${noticeText ? `<div class="msg err" style="margin-bottom:8px;">${esc(noticeText)}</div>` : ''}
          ${renderTagFiltersAndStats(filtered.length)}
          ${allowEdit ? renderBatchSetterControl() : ''}
        </section>

        <section class="card" style="margin:0; padding:10px 12px;">
          <div class="table-scroll" style="max-height:62vh; overflow:auto;">
            <table style="border-collapse:separate; border-spacing:0;">
              <thead>
                <tr>
                  ${allowEdit ? `
                    <th style="position:sticky; top:0; z-index:2; background:var(--surface-2, #f8fafc);">
                      <label style="display:inline-flex; align-items:center; gap:4px; margin:0; cursor:pointer;">
                        <input type="checkbox" id="chk-select-all" ${allFilteredChecked ? 'checked' : ''} style="width:auto;" />
                        <span>全選</span>
                      </label>
                    </th>
                  ` : ''}
                  ${USER_COLUMNS.map((col) => `<th style="position:sticky; top:0; z-index:2; background:var(--surface-2, #f8fafc);">${esc(fieldMeta[col]?.label || col)}</th>`).join('')}
                  ${allowEdit ? '<th style="position:sticky; top:0; z-index:2; background:var(--surface-2, #f8fafc);">操作</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered.map(({ row, rIdx }) => {
                  const isChecked = checkedRowIndices.has(rIdx);
                  const rowBg = isChecked ? '#e0f2fe' : '#ffffff';

                  return `
                    <tr data-row-idx="${rIdx}" style="background:${rowBg}; cursor:pointer;">
                      ${allowEdit ? `
                        <td style="background:${rowBg};">
                          <input type="checkbox" class="row-bulk-chk" data-r="${rIdx}" ${isChecked ? 'checked' : ''} style="width:auto;" />
                        </td>
                      ` : ''}
                      ${USER_COLUMNS.map((col) => {
                        const k = cellKey(rIdx, col);
                        const isDirty = dirtyCells.has(k);
                        const isInvalid = invalidCells.has(k);
                        const val = String(row[col] ?? '');
                        const cellBg = isInvalid ? '#fee2e2' : (isDirty ? '#fef08a' : rowBg);
                        const border = isInvalid ? '2px solid #dc2626' : '1px solid var(--border)';
                        return `
                          <td style="background:${cellBg}; border:${border};">
                            ${val === '' ? '-' : esc(val)}
                          </td>
                        `;
                      }).join('')}
                      ${allowEdit ? `
                        <td style="background:${rowBg}; display:flex; gap:6px;">
                          <button type="button" class="btn btn-sm btn-secondary btn-edit-row" data-r="${rIdx}">編輯</button>
                          <button type="button" class="btn btn-sm btn-secondary btn-reset-pwd" data-uid="${esc(row.user_id || '')}">重置密碼</button>
                        </td>
                      ` : ''}
                    </tr>
                  `;
                }).join('') || `<tr><td colspan="${USER_COLUMNS.length + (allowEdit ? 2 : 0)}">無符合條件的人員資料</td></tr>`}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    document.getElementById('user-kw-filter')?.addEventListener('input', (e) => {
      keywordFilter = e.target.value;
      draw();
    });

    container.querySelectorAll('.stat-opt-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const col = chip.dataset.col;
        const val = String(chip.dataset.val ?? '');
        if (!selectedFilterSets[col]) selectedFilterSets[col] = new Set();
        if (selectedFilterSets[col].has(val)) {
          selectedFilterSets[col].delete(val);
        } else {
          selectedFilterSets[col].add(val);
        }
        draw();
      });
    });

    document.getElementById('btn-clear-filters')?.addEventListener('click', () => {
      keywordFilter = '';
      Object.keys(selectedFilterSets).forEach((k) => {
        selectedFilterSets[k]?.clear();
      });
      draw();
    });

    if (!allowEdit) return;

    document.getElementById('chk-select-all')?.addEventListener('change', (e) => {
      const checked = e.target.checked;
      filtered.forEach(({ rIdx }) => {
        if (checked) checkedRowIndices.add(rIdx);
        else checkedRowIndices.delete(rIdx);
      });
      draw();
    });

    document.getElementById('btn-open-new-modal')?.addEventListener('click', () => openRowEditModal(null));
    document.getElementById('btn-save-batch')?.addEventListener('click', saveBatch);
    document.getElementById('btn-open-dd-modal')?.addEventListener('click', () => {
      openDropdownConfigModal(fieldMeta, async (nextMeta) => {
        const saveRes = await persistFieldMetaToD1(nextMeta);
        fieldMeta = normalizeFieldMetaObject(nextMeta);
        if (!saveRes.ok) {
          alert(`儲存至 D1 失敗：${saveRes.data?.error || '未知錯誤'}`);
        }
        syncDropdownFiltersWithMeta();
        checkAllCells();
        noticeText = invalidCells.size > 0
          ? '警示：有欄位的值不在下拉式選單選項內（紅框標示），請修改至符合選項後再存檔'
          : '';
        draw();
      });
    });

    document.getElementById('bulk-col-select')?.addEventListener('change', (e) => {
      batchTargetCol = e.target.value;
      batchFillValue = '';
      draw();
    });

    const bulkValEl = document.getElementById('bulk-val-input');
    bulkValEl?.addEventListener('change', (e) => { batchFillValue = e.target.value; });
    bulkValEl?.addEventListener('input', (e) => { batchFillValue = e.target.value; });

    document.getElementById('btn-apply-bulk')?.addEventListener('click', () => {
      const currentInput = document.getElementById('bulk-val-input');
      if (currentInput) batchFillValue = currentInput.value;
      applyBulkValueToCheckedRows();
    });

    container.querySelectorAll('.row-bulk-chk').forEach((chk) => {
      chk.addEventListener('click', (e) => e.stopPropagation());
      chk.addEventListener('change', () => {
        const rIdx = Number(chk.dataset.r);
        if (chk.checked) checkedRowIndices.add(rIdx);
        else checkedRowIndices.delete(rIdx);
        draw();
      });
    });

    container.querySelectorAll('tbody tr[data-row-idx]').forEach((tr) => {
      tr.addEventListener('click', () => {
        toggleRowSelection(Number(tr.dataset.rowIdx));
      });
    });

    container.querySelectorAll('.btn-edit-row').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openRowEditModal(Number(btn.dataset.r));
      });
    });

    container.querySelectorAll('.btn-reset-pwd').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const uid = String(btn.dataset.uid || '').trim().toUpperCase();
        if (!uid) return alert('找不到員工編號');
        if (!confirm(`確定將 ${uid} 的密碼重設為預設值（${uid}）嗎？`)) return;
        const r = await apiFetch('/api/admin/users/reset-password', {
          method: 'POST',
          body: JSON.stringify({ user_id: uid })
        });
        alert(r.ok ? `已將 ${uid} 密碼重設為預設值` : (r.data?.error || '重設失敗'));
      });
    });
  }

  draw();
}

function openDropdownConfigModal(initialMeta, onApplied) {
  document.getElementById('dropdown-config-modal')?.remove();
  const meta = normalizeFieldMetaObject(initialMeta);
  let currentCol = USER_COLUMNS.find((c) => !FORBIDDEN_DROPDOWN_FIELDS.has(c)) || 'status';

  const modal = document.createElement('div');
  modal.id = 'dropdown-config-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
  document.body.appendChild(modal);

  function syncDraft() {
    const labelEl = modal.querySelector('#cfg-col-label');
    const ddEl = modal.querySelector('#cfg-use-dropdown');
    const forbidden = FORBIDDEN_DROPDOWN_FIELDS.has(currentCol);
    if (!meta[currentCol]) {
      meta[currentCol] = { label: DEFAULT_FIELD_LABELS[currentCol] || currentCol, useDropdown: false, options: [] };
    }
    meta[currentCol].label = String(labelEl?.value || DEFAULT_FIELD_LABELS[currentCol] || currentCol).trim()
      || (DEFAULT_FIELD_LABELS[currentCol] || currentCol);
    meta[currentCol].useDropdown = forbidden ? false : Boolean(ddEl?.checked);
  }

  function renderModal() {
    const colMeta = meta[currentCol] || { label: DEFAULT_FIELD_LABELS[currentCol] || currentCol, useDropdown: false, options: [] };
    const forbidden = FORBIDDEN_DROPDOWN_FIELDS.has(currentCol);

    modal.innerHTML = `
      <div class="card" style="max-width:600px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
          <h3 style="margin:0;">下拉式清單維護（員工清單・同步 D1）</h3>
          <button type="button" id="dd-close-x" class="btn btn-sm btn-secondary">關閉</button>
        </div>

        <p style="color:var(--muted); font-size:0.82rem; margin-top:0;">
          限制 <code>user_id</code>、<code>password</code>、<code>is_admin</code>、<code>email</code>、<code>last_seen_in_group</code>、<code>last_sync_at</code>、<code>updated_at</code> 不可設為下拉式選單。
        </p>

        <div class="form-group">
          <label for="cfg-col-select">選擇欄位</label>
          <select id="cfg-col-select">
            ${USER_COLUMNS.map((c) => `<option value="${c}" ${c === currentCol ? 'selected' : ''}>${c}（顯示：${esc(meta[c]?.label || DEFAULT_FIELD_LABELS[c] || c)}）</option>`).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="cfg-col-label">欄位顯示名稱</label>
          <input id="cfg-col-label" type="text" value="${esc(colMeta.label || DEFAULT_FIELD_LABELS[currentCol] || currentCol)}" />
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
          <button type="button" id="dd-apply-btn" class="btn btn-sm btn-success">套用並存至 D1</button>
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

    modal.querySelector('#dd-apply-btn').addEventListener('click', async () => {
      syncDraft();
      close();
      if (typeof onApplied === 'function') await onApplied(meta);
    });
  }

  renderModal();
}

export async function renderSystemAdminPage(adminContainer, { payload, closeAdmin }) {
  const initialMeta = normalizeFieldMetaObject(payload?.fieldMeta);
  adminContainer.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
        <h3 style="margin:0;">員工清單下拉式清單維護</h3>
        <button type="button" id="adm-close-panel" class="btn btn-sm btn-secondary">關閉</button>
      </div>
      <p style="color:var(--muted); font-size:0.86rem; margin:0 0 12px;">
        可設定欄位顯示名稱、是否使用下拉式選單寫入與選項排序，並同步儲存至 D1。
      </p>
      <button type="button" id="btn-reopen-dd-modal" class="btn btn-sm">開啟下拉式清單維護彈窗</button>
    </section>
  `;

  const openIt = () => {
    openDropdownConfigModal(initialMeta, async (nextMeta) => {
      await persistFieldMetaToD1(nextMeta);
      if (typeof payload?.onMetaUpdated === 'function') payload.onMetaUpdated(nextMeta);
    });
  };

  adminContainer.querySelector('#adm-close-panel')?.addEventListener('click', () => closeAdmin?.());
  adminContainer.querySelector('#btn-reopen-dd-modal')?.addEventListener('click', openIt);
  openIt();
}
