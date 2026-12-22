import { apiFetch, getUser, renderLayout } from './api.js';

async function loadUsers() {
  const res = await apiFetch('/api/admin/users');
  if (!res.ok) return;
  const users = res.data.users || [];
  document.getElementById('users-table-wrap').innerHTML = `
    <table>
      <thead><tr><th>員工編號</th><th>姓名</th><th>單位</th><th>狀態</th><th>Email</th><th>操作</th></tr></thead>
      <tbody>
        ${users.map((u) => `
          <tr>
            <td><strong>${u.user_id}</strong></td>
            <td>${u.name}</td>
            <td>${u.department || '-'}</td>
            <td>${u.status || '在職'}</td>
            <td>${u.email || '-'}</td>
            <td><button type="button" class="btn btn-sm btn-secondary" data-reset="${u.user_id}">重設密碼</button></td>
          </tr>
        `).join('') || '<tr><td colspan="6">無人員資料</td></tr>'}
      </tbody>
    </table>
  `;

  document.querySelectorAll('[data-reset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const uid = btn.dataset.reset;
      const r = await apiFetch('/api/admin/users/reset-password', {
        method: 'POST',
        body: JSON.stringify({ user_id: uid })
      });
      alert(r.ok ? `已重設 ${uid} 密碼為預設值（${r.data.default_password}）` : (r.data.error || '重設失敗'));
    });
  });
}

document.getElementById('user-save-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('uf-msg');
  const res = await apiFetch('/api/admin/users/save', {
    method: 'POST',
    body: JSON.stringify({
      is_new: true,
      user_id: document.getElementById('uf-id').value.trim().toUpperCase(),
      name: document.getElementById('uf-name').value.trim(),
      department: document.getElementById('uf-dept').value.trim(),
      status: document.getElementById('uf-status').value
    })
  });
  msg.className = res.ok ? 'msg ok' : 'msg err';
  msg.textContent = res.ok ? (res.data.message || '已儲存') : (res.data.error || '儲存失敗');
  if (res.ok) {
    e.target.reset();
    await loadUsers();
  }
});

async function init() {
  const user = getUser();
  renderLayout('sysadmin');
  if (!user || !(user.is_edu_admin || user.is_sys_admin)) {
    document.getElementById('no-auth').classList.remove('hidden');
    return;
  }
  document.getElementById('sys-wrap').classList.remove('hidden');
  await loadUsers();
}

init();
