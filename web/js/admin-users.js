import { apiFetch } from './api.js';
import { downloadExcelCsv } from './export-utils.js';
import { renderLearningPassportHtml, renderSingleCertHtml } from './doc-renderer.js';

let metaData = { options: [], locations: [] };
let allUsers = [];
let currentPassportPayload = null;
let activeMetaTab = 'locations';
let userFormMode = 'create';

function getTodayStr() {
  const tw = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return tw.toISOString().slice(0, 10);
}

function syncEmailFromUserId() {
  const uid = document.getElementById('uf-id').value.trim().toLowerCase();
  const emailEl = document.getElementById('uf-email');
  if (emailEl) {
    emailEl.value = uid ? `femh${uid}@femh.org.tw` : '';
  }
}

export async function loadAndSyncMeta(onMetaLoaded) {
  const res = await apiFetch('/api/meta');
  if (!res.ok) return;
  metaData = res.data;
  if (typeof onMetaLoaded === 'function') onMetaLoaded(metaData);
  renderMetaMaintenanceArea();
  populateUserDropdowns(true);
}

function populateUserDropdowns(defaultFirst = false) {
  const opts = metaData.options || [];
  const fillSelect = (elId, cat, defaults) => {
    const sel = document.getElementById(elId);
    if (!sel) return;
    const list = opts.filter((o) => o.category === cat);
    const items = list.length ? list.map((o) => o.name) : defaults;
    const prev = defaultFirst ? '' : sel.value;
    sel.innerHTML = items.map((v) => `<option value="${v}">${v}</option>`).join('');
    if (prev && items.includes(prev)) sel.value = prev;
    else if (sel.options.length > 0) sel.selectedIndex = 0;
  };

  fillSelect('uf-status', 'staff_status', ['在職', '離職']);
  fillSelect('uf-dept', 'staff_dept', ['藥學教育組', '門診藥局', '住院藥局', '急診藥局', '調劑組', '臨床藥學組']);
  fillSelect('uf-mgmt', 'mgmt_role', ['一般藥師', '組長', '總藥師', '主任']);
  fillSelect('uf-level', 'info_level', ['A', 'B', 'C']);
  fillSelect('uf-student', 'student_role', ['不適用', 'PGY', '實習生']);
  fillSelect('uf-teacher', 'teacher_role', ['非教師', '臨床教師', '指導藥師']);
}

function renderMetaMaintenanceArea() {
  const area = document.getElementById('meta-list-area');
  if (!area) return;

  if (activeMetaTab === 'locations') {
    const locs = metaData.locations || [];
    area.innerHTML = `
      <table>
        <thead><tr><th>地點代碼</th><th>地點名稱</th></tr></thead>
        <tbody>${locs.map((l) => `<tr><td><strong>${l.location_code}</strong></td><td>${l.location_name}</td></tr>`).join('') || '<tr><td colspan="2">尚無地點</td></tr>'}</tbody>
      </table>
    `;
    return;
  }

  const filteredOpts = (metaData.options || []).filter((o) => o.category === activeMetaTab);
  area.innerHTML = `
    <div style="font-size:0.84rem; color:var(--muted); margin-bottom:6px;">💡 拖拉列可調整下拉式清單順序，放開後自動儲存順序</div>
    <table>
      <thead><tr><th style="width:44px;">排序</th><th>代碼</th><th>顯示名稱</th><th>操作</th></tr></thead>
      <tbody id="sortable-opt-tbody">
        ${filteredOpts.map((o) => `
          <tr draggable="true" data-code="${o.code}" style="cursor:grab;">
            <td>☰</td>
            <td><strong>${o.code}</strong></td>
            <td>${o.name}</td>
            <td><button type="button" class="btn btn-sm btn-danger" data-del-opt="${o.category}||${o.code}">刪除</button></td>
          </tr>
        `).join('') || '<tr><td colspan="4">此分類尚無項目</td></tr>'}
      </tbody>
    </table>
  `;

  const tbody = document.getElementById('sortable-opt-tbody');
  let draggedRow = null;

  tbody?.querySelectorAll('tr[draggable="true"]').forEach((row) => {
    row.addEventListener('dragstart', () => {
      draggedRow = row;
      row.style.opacity = '0.5';
    });
    row.addEventListener('dragend', () => {
      row.style.opacity = '1';
      draggedRow = null;
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!draggedRow || draggedRow === row) return;
      const rect = row.getBoundingClientRect();
      const after = (e.clientY - rect.top) > rect.height / 2;
      tbody.insertBefore(draggedRow, after ? row.nextSibling : row);
    });
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      const orderedCodes = Array.from(tbody.querySelectorAll('tr[data-code]')).map((tr) => tr.dataset.code);
      const r = await apiFetch('/api/admin/options/reorder', {
        method: 'POST',
        body: JSON.stringify({ category: activeMetaTab, ordered_codes: orderedCodes })
      });
      if (r.ok) await loadAndSyncMeta(window.__onMetaReloaded);
    });
  });

  area.querySelectorAll('[data-del-opt]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [category, code] = btn.dataset.delOpt.split('||');
      const r = await apiFetch(`/api/admin/options?category=${encodeURIComponent(category)}&code=${encodeURIComponent(code)}`, { method: 'DELETE' });
      if (r.ok) await loadAndSyncMeta(window.__onMetaReloaded);
    });
  });
}

async function loadUsersList() {
  const res = await apiFetch('/api/admin/users');
  if (!res.ok) return;
  allUsers = res.data.users || [];

  const ppSel = document.getElementById('pp-user');
  if (ppSel) {
    ppSel.innerHTML = allUsers.map((u) => `<option value="${u.user_id}">${u.user_id}｜${u.name}（${u.department || ''}）</option>`).join('');
    if (ppSel.options.length > 0) ppSel.selectedIndex = 0;
  }
  renderUsersTable();
}

function setCreateMode() {
  userFormMode = 'create';
  document.getElementById('user-edit-form').reset();
  const idEl = document.getElementById('uf-id');
  idEl.readOnly = false;
  populateUserDropdowns(true);
  document.getElementById('uf-status').value = '在職';
  document.getElementById('uf-join').value = getTodayStr();
  document.getElementById('uf-leave').value = '';
  document.getElementById('uf-mode-badge').textContent = '模式：新增人員';
  syncEmailFromUserId();
}

function renderUsersTable() {
  const kw = (document.getElementById('u-search')?.value || '').trim().toLowerCase();
  const st = document.getElementById('u-status-filter')?.value || 'ALL';
  const list = allUsers.filter((u) => {
    if (st !== 'ALL' && u.status !== st) return false;
    if (!kw) return true;
    return `${u.user_id || ''} ${u.name || ''} ${u.department || ''} ${u.mgmt_role || ''} ${u.email || ''}`.toLowerCase().includes(kw);
  });

  const cntEl = document.getElementById('u-count-display');
  if (cntEl) cntEl.textContent = String(list.length);

  document.getElementById('users-table-wrap').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>員工編號</th><th>姓名</th><th>狀態</th><th>單位</th><th>藥師職稱</th>
          <th>資訊層級</th><th>學員 / 教師</th><th>到職/離職</th>
          <th>Email</th><th>更新時間</th><th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${list.map((u) => `
          <tr>
            <td><strong>${u.user_id}</strong></td>
            <td>${u.name}</td>
            <td>${u.status || '在職'}</td>
            <td>${u.department || '-'}</td>
            <td>${u.mgmt_role || '-'}</td>
            <td>${u.info_level || 'C'}</td>
            <td>${u.student_role || '不適用'} / ${u.teacher_role || '非教師'}</td>
            <td>${u.join_date || '-'} / ${u.leave_date || '-'}</td>
            <td>${u.email || `femh${String(u.user_id || '').toLowerCase()}@femh.org.tw`}</td>
            <td>${u.updated_at || '-'}</td>
            <td>
              <button type="button" class="btn btn-sm" data-edit-u="${u.user_id}">編輯</button>
              <button type="button" class="btn btn-sm btn-secondary" data-reset-pwd="${u.user_id}">重設</button>
            </td>
          </tr>
        `).join('') || '<tr><td colspan="11">查無符合條件的人員資料</td></tr>'}
      </tbody>
    </table>
  `;

  document.querySelectorAll('[data-edit-u]').forEach((b) => {
    b.addEventListener('click', () => {
      const u = allUsers.find((x) => x.user_id === b.dataset.editU);
      if (!u) return;
      userFormMode = 'edit';
      const idEl = document.getElementById('uf-id');
      idEl.value = u.user_id || '';
      idEl.readOnly = true;
      document.getElementById('uf-mode-badge').textContent = `模式：編輯人員（${u.user_id}）`;
      document.getElementById('uf-name').value = u.name || '';
      if (u.status) document.getElementById('uf-status').value = u.status;
      if (u.department) document.getElementById('uf-dept').value = u.department;
      if (u.mgmt_role) document.getElementById('uf-mgmt').value = u.mgmt_role;
      if (u.info_level) document.getElementById('uf-level').value = u.info_level;
      if (u.student_role) document.getElementById('uf-student').value = u.student_role;
      if (u.teacher_role) document.getElementById('uf-teacher').value = u.teacher_role;
      document.getElementById('uf-join').value = u.join_date || '';
      document.getElementById('uf-leave').value = u.leave_date || '';
      syncEmailFromUserId();
      document.getElementById('uf-msg').textContent = '';
    });
  });

  document.querySelectorAll('[data-reset-pwd]').forEach((b) => {
    b.addEventListener('click', async () => {
      const uid = b.dataset.resetPwd;
      if (!confirm(`確定要將「${uid}」的密碼重設為預設值（${uid}）嗎？`)) return;
      const r = await apiFetch('/api/admin/users/reset-password', {
        method: 'POST',
        body: JSON.stringify({ user_id: uid })
      });
      if (r.ok) alert(`已將 ${uid} 密碼重設為預設值（${r.data.default_password}）`);
      else alert(r.data.error || '重設失敗');
    });
  });
}

async function loadCertTemplate() {
  const tRes = await apiFetch('/api/admin/cert-template');
  if (tRes.ok && tRes.data.template) {
    const t = tRes.data.template;
    document.getElementById('tpl-org').value = t.org_title || '';
    document.getElementById('tpl-title').value = t.cert_title || '';
    document.getElementById('tpl-body').value = t.body_template || '';
    document.getElementById('tpl-footer').value = t.footer_note || '';
  }
}

export async function initUsersAndMetaAdmin(onMetaLoaded) {
  window.__onMetaReloaded = onMetaLoaded;

  document.querySelectorAll('[data-meta-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-meta-tab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeMetaTab = btn.dataset.metaTab;
      document.getElementById('meta-location-box').classList.toggle('hidden', activeMetaTab !== 'locations');
      document.getElementById('meta-option-box').classList.toggle('hidden', activeMetaTab === 'locations');
      if (activeMetaTab !== 'locations') {
        document.getElementById('opt-category-label').textContent = btn.textContent;
      }
      renderMetaMaintenanceArea();
    });
  });

  document.getElementById('option-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('opt-msg');
    const codeVal = document.getElementById('opt-code').value.trim();
    const dupExists = (metaData.options || []).some(
      (o) => o.category === activeMetaTab && String(o.code || '').toUpperCase() === codeVal.toUpperCase()
    );
    if (dupExists) {
      msgEl.className = 'msg err';
      msgEl.textContent = `代碼「${codeVal}」在此清單已存在，代碼不可重複`;
      return;
    }

    const res = await apiFetch('/api/admin/options', {
      method: 'POST',
      body: JSON.stringify({
        category: activeMetaTab,
        code: codeVal,
        name: document.getElementById('opt-name').value.trim(),
        is_new: true
      })
    });
    msgEl.className = res.ok ? 'msg ok' : 'msg err';
    msgEl.textContent = res.ok ? '選項已新增' : (res.data.error || '儲存失敗');
    if (res.ok) {
      document.getElementById('opt-code').value = '';
      document.getElementById('opt-name').value = '';
      await loadAndSyncMeta(onMetaLoaded);
    }
  });

  document.getElementById('location-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('loc-msg');
    const res = await apiFetch('/api/admin/locations', {
      method: 'POST',
      body: JSON.stringify({
        location_code: document.getElementById('loc-code').value.trim(),
        location_name: document.getElementById('loc-name').value.trim()
      })
    });
    msgEl.className = res.ok ? 'msg ok' : 'msg err';
    msgEl.textContent = res.ok ? '地點已儲存' : (res.data.error || '儲存失敗');
    if (res.ok) {
      document.getElementById('loc-code').value = '';
      document.getElementById('loc-name').value = '';
      await loadAndSyncMeta(onMetaLoaded);
    }
  });

  document.getElementById('btn-new-user')?.addEventListener('click', () => {
    setCreateMode();
    document.getElementById('uf-id').focus();
  });

  document.getElementById('uf-id')?.addEventListener('input', syncEmailFromUserId);

  document.getElementById('uf-status')?.addEventListener('change', (e) => {
    if (e.target.value === '離職') {
      document.getElementById('uf-leave').value = getTodayStr();
    }
  });

  document.getElementById('user-edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('uf-msg');
    const uid = document.getElementById('uf-id').value.trim().toUpperCase();

    if (userFormMode === 'create' && allUsers.some((x) => String(x.user_id || '').toUpperCase() === uid)) {
      msg.className = 'msg err';
      msg.textContent = `員工編號「${uid}」已存在，請改用下方清單的「編輯」按鈕修改，避免誤覆蓋`;
      return;
    }

    syncEmailFromUserId();
    const boundEmail = `femh${uid.toLowerCase()}@femh.org.tw`;

    const res = await apiFetch('/api/admin/users/save', {
      method: 'POST',
      body: JSON.stringify({
        is_new: userFormMode === 'create',
        user_id: uid,
        name: document.getElementById('uf-name').value.trim(),
        status: document.getElementById('uf-status').value,
        department: document.getElementById('uf-dept').value,
        mgmt_role: document.getElementById('uf-mgmt').value,
        info_level: document.getElementById('uf-level').value,
        student_role: document.getElementById('uf-student').value,
        teacher_role: document.getElementById('uf-teacher').value,
        is_admin: '否',
        email: boundEmail,
        join_date: document.getElementById('uf-join').value,
        leave_date: document.getElementById('uf-leave').value
      })
    });

    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? (res.data.message || '人員資料已儲存！') : (res.data.error || '儲存失敗');
    if (res.ok) {
      await loadUsersList();
      if (userFormMode === 'create') setCreateMode();
    }
  });

  document.getElementById('btn-refresh-users')?.addEventListener('click', loadUsersList);
  document.getElementById('u-search')?.addEventListener('input', renderUsersTable);
  document.getElementById('u-status-filter')?.addEventListener('change', renderUsersTable);

  document.getElementById('btn-export-courses').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/export-data');
    if (res.ok) downloadExcelCsv(`femh_courses_${new Date().toISOString().slice(0, 10)}.csv`, res.data.courses || [], ['created_at', 'updated_at']);
  });

  document.getElementById('btn-export-records').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/export-data');
    if (res.ok) downloadExcelCsv(`femh_attendance_${new Date().toISOString().slice(0, 10)}.csv`, res.data.records || [], ['checkin_time', 'checkout_time', 'reviewed_at']);
  });

  document.getElementById('btn-gen-passport').addEventListener('click', async () => {
    const userId = document.getElementById('pp-user').value;
    const year = document.getElementById('pp-year').value.trim() || '2026';
    const sm = document.getElementById('pp-start-m').value;
    const em = document.getElementById('pp-end-m').value;
    const res = await apiFetch(`/api/admin/passport?user_id=${encodeURIComponent(userId)}&year=${encodeURIComponent(year)}&start_month=${sm}&end_month=${em}`);
    if (!res.ok) return alert(res.data.error || '載入失敗');

    currentPassportPayload = res.data;
    const { user, stats, attended_courses } = res.data;
    document.getElementById('single-cert-course').innerHTML = attended_courses.length
      ? attended_courses.map((c) => `<option value="${c.course_id}">${c.course_date}｜${c.course_name}（${c.duration_minutes}分）</option>`).join('')
      : `<option value="">此期間尚無已上課程</option>`;
    if (document.getElementById('single-cert-course').options.length > 0) {
      document.getElementById('single-cert-course').selectedIndex = 0;
    }

    document.getElementById('passport-output').innerHTML = renderLearningPassportHtml({ user, stats });
  });

  document.getElementById('btn-gen-single-cert').addEventListener('click', () => {
    if (!currentPassportPayload) return alert('請先按「產生學習護照」載入人員與課程');
    const cid = document.getElementById('single-cert-course').value;
    const course = (currentPassportPayload.attended_courses || []).find((c) => c.course_id === cid);
    if (!course) return alert('請先選擇已上課程');

    document.getElementById('passport-output').innerHTML = renderSingleCertHtml({
      user: currentPassportPayload.user,
      course,
      template: {
        org_title: document.getElementById('tpl-org').value,
        cert_title: document.getElementById('tpl-title').value,
        body_template: document.getElementById('tpl-body').value,
        footer_note: document.getElementById('tpl-footer').value
      }
    });
  });

  document.getElementById('cert-tpl-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('cert-tpl-msg');
    const res = await apiFetch('/api/admin/cert-template', {
      method: 'POST',
      body: JSON.stringify({
        org_title: document.getElementById('tpl-org').value.trim(),
        cert_title: document.getElementById('tpl-title').value.trim(),
        body_template: document.getElementById('tpl-body').value,
        footer_note: document.getElementById('tpl-footer').value.trim()
      })
    });
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? '單堂上課證明範本已儲存！' : (res.data.error || '儲存失敗');
  });

  document.getElementById('btn-print-doc').addEventListener('click', () => window.print());

  await Promise.all([loadAndSyncMeta(onMetaLoaded), loadUsersList(), loadCertTemplate()]);
  setCreateMode();
}
