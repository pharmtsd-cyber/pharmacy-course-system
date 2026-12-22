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
    meta[col] = {
      label: col,
      useDropdown: false,
      options: []
    };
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

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function cellKey(rowIdx, col) {
  return `${rowIdx}::${col}`;
}

function parseCellKey(key) {
  const [r, col] = key.split('::');
  return { rowIdx: Number(r), col };
}

export async function renderUserListAdminPane(container, { canMaintain, refreshAll }) {
  const res = await apiFetch('/api/admin/users');
  const rawUsers = res.ok && Array.isArray(res.data?.users) ? res.data.users : [];

  const rows = rawUsers.map((u) => {
    const item = {};
    for (const col of USER_COLUMNS) {
      item[col] = u[col] ?? '';
    }
    item._isNew = false;
    item._deleted = false;
    return item;
  });

  const persistedIds = new Set(
    rows.map((r) => String(r.user_id || '').trim().toUpperCase()).filter(Boolean)
  );

  let fieldMeta = loadFieldMeta();
  const dirtyCells = new Set();
  const invalidDropdownCells = new Set();
  const selectedCells = new Set();
  let anchorCell = null;
  let isDragging = false;
  let editingCell = null;
  let statusNotice = '';
  let isSaving = false;

  // 若權限欄位沒寫死「是」或「藥學教育組」，但能成功打通 /api/admin/users，也可視情況開放；此處維持原有判斷並加防呆
  const allowEdit = Boolean(canMaintain);

  function isDropdownField(col) {
    if (FORBIDDEN_DROPDOWN_FIELDS.has(col)) return false;
    const cfg = fieldMeta[col];
    return Boolean(cfg && cfg.useDropdown && Array.isArray(cfg.options) && cfg.options.length > 0);
  }

  function validateDropdownCell(rowIdx, col, val) {
    const k = cellKey(rowIdx, col);
    if (!isDropdownField(col)) {
      invalidDropdownCells.delete(k);
      return true;
    }
    const strVal = String(val ?? '').trim();
    if (strVal === '') {
      invalidDropdownCells.delete(k);
      return true;
    }
    const ok = fieldMeta[col].options.includes(strVal);
    if (!ok) invalidDropdownCells.add(k);
    else invalidDropdownCells.delete(k);
    return ok;
  }

  function revalidateAllDropdownCells() {
    invalidDropdownCells.clear();
    for (let r = 0; r < rows.length; r++) {
      if (rows[r]._deleted) continue;
      for (const col of USER_COLUMNS) {
        validateDropdownCell(r, col, rows[r][col]);
      }
    }
  }

  function isCellLocked(row, col) {
    if (!allowEdit || !row || row._deleted) return true;
    if (READONLY_SYSTEM_FIELDS.has(col)) return true;
    if (LOCKED_AFTER_CREATE_FIELDS.has(col)) {
      const uid = String(row.user_id || '').trim().toUpperCase();
      if (!row._isNew && uid && persistedIds.has(uid)) {
        return true;
      }
    }
    return false;
  }

  function markDirty(rowIdx, col, isDirty = true) {
    const k = cellKey(rowIdx, col);
    if (isDirty) dirtyCells.add(k);
    else dirtyCells.delete(k);
  }

  function selectSingleCell(rowIdx, colIdx) {
    const col = USER_COLUMNS[colIdx];
    if (!col || !rows[rowIdx] || rows[rowIdx]._deleted) return;
    selectedCells.clear();
    selectedCells.add(cellKey(rowIdx, col));
    anchorCell = { rowIdx, colIdx };
  }

  function selectRange(r1, c1, r2, c2) {
    const minR = Math.max(0, Math.min(r1, r2));
    const maxR = Math.min(rows.length - 1, Math.max(r1, r2));
    const minC = Math.max(0, Math.min(c1, c2));
    const maxC = Math.min(USER_COLUMNS.length - 1, Math.max(c1, c2));
    selectedCells.clear();
    for (let r = minR; r <= maxR; r++) {
      if (rows[r]?._deleted) continue;
      for (let c = minC; c <= maxC; c++) {
        selectedCells.add(cellKey(r, USER_COLUMNS[c]));
      }
    }
  }

  function addNewRow() {
    if (!allowEdit) return;
    const newRow = { _isNew: true, _deleted: false };
    for (const col of USER_COLUMNS) {
      newRow[col] = '';
    }
    rows.push(newRow);
    const newIdx = rows.length - 1;
    selectSingleCell(newIdx, 0);
    statusNotice = '';
    draw();
  }

  function removeNewRow(rowIdx) {
    const target = rows[rowIdx];
    if (!target || !target._isNew) return;
    target._deleted = true;
    [...dirtyCells].forEach((k) => {
      if (parseCellKey(k).rowIdx === rowIdx) dirtyCells.delete(k);
    });
    [...invalidDropdownCells].forEach((k) => {
      if (parseCellKey(k).rowIdx === rowIdx) invalidDropdownCells.delete(k);
    });
    [...selectedCells].forEach((k) => {
      if (parseCellKey(k).rowIdx === rowIdx) selectedCells.delete(k);
    });
    if (editingCell && editingCell.rowIdx === rowIdx) editingCell = null;
    draw();
  }

  function deleteSelectedCellsValue() {
    if (!allowEdit || selectedCells.size === 0) return;
    let changed = false;
    for (const k of selectedCells) {
      const { rowIdx, col } = parseCellKey(k);
      const row = rows[rowIdx];
      if (!row || row._deleted || isCellLocked(row, col)) continue;
      if (String(row[col] ?? '') !== '') {
        row[col] = '';
        markDirty(rowIdx, col, !row._isNew);
        validateDropdownCell(rowIdx, col, '');
        changed = true;
      }
    }
    if (changed) {
      statusNotice = '';
      draw();
    }
  }

  function copySelectedCells() {
    if (selectedCells.size === 0) return;
    const coords = [...selectedCells]
      .map((k) => {
        const { rowIdx, col } = parseCellKey(k);
        return { rowIdx, colIdx: USER_COLUMNS.indexOf(col), col };
      })
      .filter((x) => x.colIdx >= 0 && rows[x.rowIdx] && !rows[x.rowIdx]._deleted);

    if (!coords.length) return;
    const minR = Math.min(...coords.map((x) => x.rowIdx));
    const maxR = Math.max(...coords.map((x) => x.rowIdx));
    const minC = Math.min(...coords.map((x) => x.colIdx));
    const maxC = Math.max(...coords.map((x) => x.colIdx));

    const lines = [];
    for (let r = minR; r <= maxR; r++) {
      if (rows[r]?._deleted) continue;
      const vals = [];
      for (let c = minC; c <= maxC; c++) {
        const key = cellKey(r, USER_COLUMNS[c]);
        vals.push(selectedCells.has(key) ? String(rows[r]?.[USER_COLUMNS[c]] ?? '') : '');
      }
      lines.push(vals.join('\t'));
    }
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
  }

  async function pasteToSelection(clipboardText) {
    if (!allowEdit || selectedCells.size === 0) return;
    let text = clipboardText;
    if (typeof text !== 'string') {
      try {
        text = await navigator.clipboard.readText();
      } catch {
        return;
      }
    }
    if (!text) return;

    const matrix = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((line, idx, arr) => !(idx === arr.length - 1 && line === ''))
      .map((line) => line.split('\t'));

    if (!matrix.length) return;

    const coords = [...selectedCells]
      .map((k) => {
        const { rowIdx, col } = parseCellKey(k);
        return { rowIdx, colIdx: USER_COLUMNS.indexOf(col) };
      })
      .filter((x) => x.colIdx >= 0);

    if (!coords.length) return;
    const startR = Math.min(...coords.map((x) => x.rowIdx));
    const startC = Math.min(...coords.map((x) => x.colIdx));

    const isSingleValue = matrix.length === 1 && matrix[0].length === 1;
    if (isSingleValue && selectedCells.size > 1) {
      const val = matrix[0][0];
      for (const k of selectedCells) {
        const { rowIdx, col } = parseCellKey(k);
        const row = rows[rowIdx];
        if (!row || row._deleted || isCellLocked(row, col)) continue;
        row[col] = val;
        markDirty(rowIdx, col, true);
        validateDropdownCell(rowIdx, col, val);
      }
    } else {
      for (let dr = 0; dr < matrix.length; dr++) {
        const targetR = startR + dr;
        if (!rows[targetR]) {
          const rObj = { _isNew: true, _deleted: false };
          for (const col of USER_COLUMNS) rObj[col] = '';
          rows.push(rObj);
        }
        for (let dc = 0; dc < matrix[dr].length; dc++) {
          const targetC = startC + dc;
          if (targetC >= USER_COLUMNS.length) break;
          const col = USER_COLUMNS[targetC];
          if (isCellLocked(rows[targetR], col)) continue;
          rows[targetR][col] = matrix[dr][dc];
          markDirty(targetR, col, true);
          validateDropdownCell(targetR, col, matrix[dr][dc]);
        }
      }
    }

    editingCell = null;
    statusNotice = invalidDropdownCells.size > 0
      ? '警示：部分貼上內容不在下拉式選單選項內（紅框標示），請修改至符合選項後再存檔'
      : '';
    draw();
  }

  async function saveAllBatch() {
    if (!allowEdit || isSaving) return;
    revalidateAllDropdownCells();

    if (invalidDropdownCells.size > 0) {
      statusNotice = '警示：有欄位的值不在下拉式選單選項內（紅框標示），請修改至符合選項後才能存檔';
      draw();
      alert(statusNotice);
      return;
    }

    const dirtyRowIndices = new Set();
    for (const k of dirtyCells) {
      const { rowIdx } = parseCellKey(k);
      dirtyRowIndices.add(rowIdx);
    }

    const batchItems = [...dirtyRowIndices]
      .map((idx) => ({ idx, row: rows[idx] }))
      .filter(({ row }) => row && !row._deleted && String(row.user_id || '').trim());

    if (batchItems.length === 0) {
      alert('沒有需要存檔的修改資料（請確認已填寫 user_id）');
      return;
    }

    for (const { row } of batchItems) {
      const uid = String(row.user_id || '').trim().toUpperCase();
      const name = String(row.name || '').trim();
      if (!name) {
        alert(`員工編號 ${uid} 尚未填寫姓名（name），請補齊後再存檔`);
        return;
      }
    }

    isSaving = true;
    draw();

    let savedCount = 0;
    try {
      for (const { row } of batchItems) {
        const uid = String(row.user_id || '').trim().toUpperCase();
        const payload = {
          is_new: Boolean(row._isNew && !persistedIds.has(uid)),
          user_id: uid,
          name: String(row.name || '').trim(),
          email: String(row.email || '').trim(),
          status: String(row.status || '').trim(),
          department: String(row.department || '').trim(),
          prof_level: String(row.prof_level || '').trim(),
          info_level: String(row.info_level || '').trim(),
          mgmt_role: String(row.mgmt_role || '').trim(),
          student_role: String(row.student_role || '').trim(),
          teacher_role: String(row.teacher_role || '').trim(),
          is_admin: String(row.is_admin || '否').trim(),
          join_date: String(row.join_date || '').trim(),
          leave_date: String(row.leave_date || '').trim(),
          password: uid
        };

        const res = await apiFetch('/api/admin/users/save', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          alert(`儲存 ${uid} 失敗（已完成 ${savedCount} 筆）：${res.data?.error || '未知錯誤'}`);
          return;
        }
        persistedIds.add(uid);
        row._isNew = false;
        savedCount += 1;
      }

      dirtyCells.clear();
      invalidDropdownCells.clear();
      statusNotice = '';
      alert(`批次存檔完成（共 ${savedCount} 筆）`);
      if (typeof refreshAll === 'function') await refreshAll();
    } finally {
      isSaving = false;
      draw();
    }
  }

  function commitActiveEditor(editorEl, restoreFocus = false) {
    if (!editorEl) return;
    const rIdx = Number(editorEl.dataset.r);
    const col = editorEl.dataset.col;
    const nextVal = editorEl.value;
    if (rows[rIdx] && String(rows[rIdx][col] ?? '') !== nextVal) {
      rows[rIdx][col] = nextVal;
      markDirty(rIdx, col, true);
    }
    validateDropdownCell(rIdx, col, nextVal);
    editingCell = null;
    statusNotice = invalidDropdownCells.size > 0
      ? '警示：有欄位的值不在下拉式選單選項內（紅框標示），請修改至符合選項後再存檔'
      : '';
    draw();
    if (restoreFocus) {
      container.querySelector('#excel-grid-wrap')?.focus();
    }
  }

  function draw() {
    fieldMeta = loadFieldMeta();
    revalidateAllDropdownCells();

    container.innerHTML = `
      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;">員工清單維護</h2>
            <div style="font-size:0.8rem; color:var(--muted); margin-top:2px;">
              雙擊儲存格依欄位設定進行下拉選擇或直接輸入；黃底為已修改；紅框為不在下拉選項內；user_id 與 email 建立後不可再修改。
            </div>
          </div>
          ${allowEdit ? `
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" data-action="add-row" class="btn btn-sm btn-secondary" ${isSaving ? 'disabled' : ''}>＋ 新增列</button>
              <button type="button" data-action="batch-save" class="btn btn-sm btn-success" ${isSaving ? 'disabled' : ''}>${isSaving ? '存檔中...' : '存檔'}</button>
              <button type="button" data-action="open-dropdown-modal" class="btn btn-sm" ${isSaving ? 'disabled' : ''}>下拉式清單維護</button>
            </div>
          ` : ''}
        </div>

        ${statusNotice ? `<div class="msg err" style="margin-bottom:10px;">${escapeAttr(statusNotice)}</div>` : ''}

        <div id="excel-grid-wrap" class="table-scroll" tabindex="0">
          <table style="user-select:none;">
            <thead>
              <tr>
                ${USER_COLUMNS.map((col) => `<th>${escapeAttr(fieldMeta[col]?.label || col)}</th>`).join('')}
                ${allowEdit ? '<th>操作</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${rows.map((row, rIdx) => {
                if (row._deleted) return '';
                return `
                  <tr>
                    ${USER_COLUMNS.map((col, cIdx) => {
                      const k = cellKey(rIdx, col);
                      const isDirty = dirtyCells.has(k);
                      const isInvalid = invalidDropdownCells.has(k);
                      const isSelected = selectedCells.has(k);
                      const locked = isCellLocked(row, col);
                      const isEditing = editingCell && editingCell.rowIdx === rIdx && editingCell.col === col;
                      const val = row[col] ?? '';
                      const isDD = isDropdownField(col);

                      const bg = isInvalid
                        ? '#fee2e2'
                        : (isDirty ? '#fef08a' : (isSelected ? '#dbeafe' : (locked ? '#f8fafc' : '#ffffff')));
                      const borderStyle = isInvalid
                        ? '2px solid #dc2626'
                        : (isSelected ? '2px solid #0284c7' : '1px solid var(--border)');

                      if (isEditing && !locked) {
                        if (isDD) {
                          const opts = fieldMeta[col].options;
                          const hasCurrentInOpts = opts.includes(String(val));
                          return `
                            <td data-r="${rIdx}" data-c="${cIdx}" style="background:${bg}; border:${borderStyle}; padding:2px;">
                              <select class="cell-editor" data-r="${rIdx}" data-col="${col}" style="padding:4px 6px; font-size:0.84rem;">
                                <option value="">-- 請選擇 --</option>
                                ${!hasCurrentInOpts && String(val) !== '' ? `<option value="${escapeAttr(val)}" selected>${escapeAttr(val)}（不在選項內，請改選）</option>` : ''}
                                ${opts.map((o) => `<option value="${escapeAttr(o)}" ${o === String(val) ? 'selected' : ''}>${escapeAttr(o)}</option>`).join('')}
                              </select>
                            </td>
                          `;
                        }
                        return `
                          <td data-r="${rIdx}" data-c="${cIdx}" style="background:${bg}; border:${borderStyle}; padding:2px;">
                            <input class="cell-editor" type="text" data-r="${rIdx}" data-col="${col}" value="${escapeAttr(val)}" style="padding:4px 6px; font-size:0.84rem;" />
                          </td>
                        `;
                      }

                      const tip = isInvalid
                        ? '值不在下拉式選單選項內，請修改至符合選項'
                        : (locked ? '此欄位已鎖定不可修改' : (isDD ? '雙擊以使用下拉式選單選擇' : '雙擊可直接編輯此格'));

                      return `
                        <td
                          data-r="${rIdx}"
                          data-c="${cIdx}"
                          title="${escapeAttr(tip)}"
                          style="background:${bg}; border:${borderStyle}; cursor:${locked ? 'not-allowed' : 'cell'}; color:${locked ? 'var(--muted)' : 'var(--text)'};"
                        >${val === '' ? '-' : escapeAttr(val)}</td>
                      `;
                    }).join('')}
                    ${allowEdit ? `
                      <td style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-sm btn-secondary" data-action="reset-pwd" data-uid="${escapeAttr(row.user_id || '')}">重置密碼</button>
                        ${row._isNew ? `<button type="button" class="btn btn-sm btn-danger" data-action="rm-new-row" data-r="${rIdx}">移除列</button>` : ''}
                      </td>
                    ` : ''}
                  </tr>
                `;
              }).join('') || `<tr><td colspan="${USER_COLUMNS.length + (allowEdit ? 1 : 0)}">無人員資料</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    if (editingCell) {
      const ed = container.querySelector('.cell-editor');
      ed?.focus();
    }
  }

  // 事件委派：只綁定一次，不怕重繪
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'add-row') {
      addNewRow();
    } else if (action === 'batch-save') {
      await saveAllBatch();
    } else if (action === 'open-dropdown-modal') {
      openDropdownConfigModal(fieldMeta, (nextMeta) => {
        fieldMeta = nextMeta;
        saveFieldMeta(fieldMeta);
        revalidateAllDropdownCells();
        statusNotice = invalidDropdownCells.size > 0
          ? '警示：有欄位的值不在下拉式選單選項內（紅框標示），請修改至符合選項後再存檔'
          : '';
        draw();
      });
    } else if (action === 'reset-pwd') {
      const uid = String(btn.dataset.uid || '').trim().toUpperCase();
      if (!uid) return alert('請先填寫並存檔該員的 user_id');
      if (!confirm(`確定將 ${uid} 的密碼重設為預設值（${uid}）嗎？`)) return;
      const r = await apiFetch('/api/admin/users/reset-password', {
        method: 'POST',
        body: JSON.stringify({ user_id: uid })
      });
      alert(r.ok ? `已將 ${uid} 密碼重設為預設值` : (r.data?.error || '重設失敗'));
    } else if (action === 'rm-new-row') {
      removeNewRow(Number(btn.dataset.r));
    }
  });

  container.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.cell-editor')) return;
    const td = e.target.closest('tbody td[data-r][data-c]');
    if (!td) return;

    const rIdx = Number(td.dataset.r);
    const cIdx = Number(td.dataset.c);
    const col = USER_COLUMNS[cIdx];

    if (editingCell && (editingCell.rowIdx !== rIdx || editingCell.col !== col)) {
      const activeEd = container.querySelector('.cell-editor');
      if (activeEd) {
        commitActiveEditor(activeEd, false);
        return;
      }
      editingCell = null;
    }

    isDragging = true;
    if (e.shiftKey && anchorCell) {
      selectRange(anchorCell.rowIdx, anchorCell.colIdx, rIdx, cIdx);
    } else {
      selectSingleCell(rIdx, cIdx);
    }
    draw();
    container.querySelector('#excel-grid-wrap')?.focus();
  });

  container.addEventListener('mouseover', (e) => {
    if (!isDragging || !anchorCell) return;
    const td = e.target.closest('tbody td[data-r][data-c]');
    if (!td) return;
    selectRange(anchorCell.rowIdx, anchorCell.colIdx, Number(td.dataset.r), Number(td.dataset.c));
    draw();
  });

  container.addEventListener('dblclick', (e) => {
    const td = e.target.closest('tbody td[data-r][data-c]');
    if (!td) return;
    isDragging = false;
    const rIdx = Number(td.dataset.r);
    const cIdx = Number(td.dataset.c);
    const col = USER_COLUMNS[cIdx];
    if (isCellLocked(rows[rIdx], col)) return;
    editingCell = { rowIdx: rIdx, col };
    draw();
  });

  container.addEventListener('change', (e) => {
    const ed = e.target.closest('select.cell-editor');
    if (ed) {
      commitActiveEditor(ed, true);
    }
  });

  container.addEventListener('keydown', (e) => {
    const ed = e.target.closest('.cell-editor');
    if (ed) {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitActiveEditor(ed, true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        editingCell = null;
        draw();
        container.querySelector('#excel-grid-wrap')?.focus();
      }
      return;
    }

    if (editingCell) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      copySelectedCells();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      pasteToSelection();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelectedCellsValue();
    } else if (e.key === 'Enter' && selectedCells.size > 0) {
      const first = parseCellKey([...selectedCells][0]);
      if (!isCellLocked(rows[first.rowIdx], first.col)) {
        e.preventDefault();
        editingCell = { rowIdx: first.rowIdx, col: first.col };
        draw();
      }
    }
  });

  container.addEventListener('paste', (e) => {
    if (e.target.closest('.cell-editor') || editingCell) return;
    const text = e.clipboardData?.getData('text/plain');
    if (text) {
      e.preventDefault();
      pasteToSelection(text);
    }
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  draw();
}

function openDropdownConfigModal(initialMeta, onApplied) {
  const existing = document.getElementById('dropdown-config-modal');
  if (existing) existing.remove();

  const meta = JSON.parse(JSON.stringify(initialMeta || defaultFieldMeta()));
  let currentCol = USER_COLUMNS.find((c) => !FORBIDDEN_DROPDOWN_FIELDS.has(c)) || 'department';

  const modal = document.createElement('div');
  modal.id = 'dropdown-config-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
  document.body.appendChild(modal);

  function closeModal() {
    modal.remove();
  }

  function syncDraft() {
    const labelInput = modal.querySelector('#cfg-col-label');
    const ddCheckbox = modal.querySelector('#cfg-use-dropdown');
    const isForbidden = FORBIDDEN_DROPDOWN_FIELDS.has(currentCol);
    if (!meta[currentCol]) meta[currentCol] = { label: currentCol, useDropdown: false, options: [] };
    meta[currentCol].label = String(labelInput?.value || currentCol).trim() || currentCol;
    meta[currentCol].useDropdown = isForbidden ? false : Boolean(ddCheckbox?.checked);
  }

  function drawModal() {
    const colMeta = meta[currentCol] || { label: currentCol, useDropdown: false, options: [] };
    const isForbidden = FORBIDDEN_DROPDOWN_FIELDS.has(currentCol);

    modal.innerHTML = `
      <div class="card" style="max-width:600px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
          <h3 style="margin:0;">下拉式清單維護（員工清單）</h3>
          <button type="button" data-dd-action="close" class="btn btn-sm btn-secondary">關閉</button>
        </div>

        <p style="color:var(--muted); font-size:0.82rem; margin-top:0;">
          限制 <code>user_id</code>、<code>password</code>、<code>is_admin</code>、<code>email</code>、<code>last_seen_in_group</code>、<code>last_sync_at</code>、<code>updated_at</code> 不可設為下拉式選單。
        </p>

        <div class="form-group">
          <label for="cfg-col-select">選擇欄位</label>
          <select id="cfg-col-select">
            ${USER_COLUMNS.map((c) => `<option value="${c}" ${c === currentCol ? 'selected' : ''}>${c}（目前顯示：${escapeAttr(meta[c]?.label || c)}）</option>`).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="cfg-col-label">欄位顯示名稱</label>
          <input id="cfg-col-label" type="text" value="${escapeAttr(colMeta.label || currentCol)}" />
        </div>

        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; margin:0;">
            <input id="cfg-use-dropdown" type="checkbox" style="width:auto;" ${colMeta.useDropdown ? 'checked' : ''} ${isForbidden ? 'disabled' : ''} />
            使用下拉式選單寫入（未勾選則以一般輸入值寫入）
          </label>
        </div>

        <div id="cfg-options-box" class="${isForbidden || !colMeta.useDropdown ? 'hidden' : ''}">
          <div style="display:flex; gap:8px; margin-bottom:10px;">
            <input id="cfg-new-opt" type="text" placeholder="新增下拉選項" />
            <button type="button" data-dd-action="add-opt" class="btn btn-sm">新增選項</button>
          </div>
          <div class="table-scroll">
            <table>
              <thead><tr><th>排序</th><th>選項</th><th>移除</th></tr></thead>
              <tbody>
                ${(colMeta.options || []).map((opt, idx) => `
                  <tr>
                    <td>
                      <button type="button" class="btn btn-sm btn-secondary" data-dd-action="move" data-dir="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                      <button type="button" class="btn btn-sm btn-secondary" data-dd-action="move" data-dir="down" data-idx="${idx}" ${idx === (colMeta.options || []).length - 1 ? 'disabled' : ''}>↓</button>
                    </td>
                    <td>${escapeAttr(opt)}</td>
                    <td><button type="button" class="btn btn-sm btn-danger" data-dd-action="rm-opt" data-idx="${idx}">移除</button></td>
                  </tr>
                `).join('') || '<tr><td colspan="3">尚無選項</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div style="margin-top:14px; display:flex; gap:8px; justify-content:flex-end; align-items:center;">
          <button type="button" data-dd-action="close" class="btn btn-sm btn-secondary">取消</button>
          <button type="button" data-dd-action="apply" class="btn btn-sm btn-success">套用設定</button>
        </div>
      </div>
    `;
  }

  modal.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-dd-action]');
    if (!btn) return;
    const act = btn.dataset.ddAction;

    if (act === 'close') {
      closeModal();
    } else if (act === 'add-opt') {
      syncDraft();
      const input = modal.querySelector('#cfg-new-opt');
      const val = (input?.value || '').trim();
      if (!val) return;
      if (!Array.isArray(meta[currentCol].options)) meta[currentCol].options = [];
      if (!meta[currentCol].options.includes(val)) meta[currentCol].options.push(val);
      drawModal();
    } else if (act === 'move') {
      syncDraft();
      const idx = Number(btn.dataset.idx);
      const step = btn.dataset.dir === 'up' ? -1 : 1;
      const list = meta[currentCol].options || [];
      const tmp = list[idx];
      list[idx] = list[idx + step];
      list[idx + step] = tmp;
      drawModal();
    } else if (act === 'rm-opt') {
      syncDraft();
      (meta[currentCol].options || []).splice(Number(btn.dataset.idx), 1);
      drawModal();
    } else if (act === 'apply') {
      syncDraft();
      if (typeof onApplied === 'function') onApplied(meta);
      closeModal();
    }
  });

  modal.addEventListener('change', (e) => {
    if (e.target.id === 'cfg-col-select') {
      syncDraft();
      currentCol = e.target.value;
      drawModal();
    } else if (e.target.id === 'cfg-use-dropdown') {
      if (FORBIDDEN_DROPDOWN_FIELDS.has(currentCol)) return;
      syncDraft();
      modal.querySelector('#cfg-options-box')?.classList.toggle('hidden', !e.target.checked);
    }
  });

  drawModal();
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
        下拉式清單維護已改為彈窗操作，可設定欄位顯示名稱、是否使用下拉式選單寫入與選項排序。
      </p>
      <button type="button" id="btn-reopen-dd-modal" class="btn btn-sm">開啟下拉式清單維護彈窗</button>
    </section>
  `;

  const triggerModal = () => {
    openDropdownConfigModal(initialMeta, (nextMeta) => {
      saveFieldMeta(nextMeta);
      if (typeof payload?.onMetaUpdated === 'function') {
        payload.onMetaUpdated(nextMeta);
      }
    });
  };

  adminContainer.addEventListener('click', (e) => {
    if (e.target.closest('#adm-close-panel') && typeof closeAdmin === 'function') closeAdmin();
    if (e.target.closest('#btn-reopen-dd-modal')) triggerModal();
  });

  triggerModal();
}
