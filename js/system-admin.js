import { apiFetch } from './api.js';

export async function renderSystemAdminPage(container) {
  container.innerHTML = `
    <section class="card">
      <h2 style="margin-top:0;">藥師人員與權限維護</h2>
      <form id="sys-user-form" class="grid-2">
        <div class="form-group"><label>員工編號 *</label><input id="su-id" type="text" required /></div>
        <div class="form-group"><label>姓名 *</label><input id="su-name" type="text" required /></div>
        <div class="form-group"><label>所屬單位</label><input id="su-dept" type="text" value="藥學部" /></div>
        <div class="form-group"><label>在職狀態</label>
          <select id="su-status"><option value="在職">在職</option><option value="離職">離職</option></select>
        </div>
        <div class="form-group" style="grid-column:1 / -1;">
          <button type="submit" class="btn btn-sm">儲存人員</button>
          <div id="su-msg" class="msg"></div>
        </div>
      </form>
      <div id="sys-users-wrap" class="table-scroll">載入中...</div>
    </section>
  `;

  async function loadUsers() {
    const res = await apiFetch('/api/admin/users');
    if (!res.ok) return;
    const users = res.data.users || [];
    document.getElementById('sys-users-wrap').innerHTML = `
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

  document.getElementById('sys-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('su-msg');
    const res = await apiFetch('/api/admin/users/save', {
      method: 'POST',
      body: JSON.stringify({
        is_new: true,
        user_id: document.getElementById('su-id').value.trim().toUpperCase(),
        name: document.getElementById('su-name').value.trim(),
        department: document.getElementById('su-dept').value.trim(),
        status: document.getElementById('su-status').value
      })
    });
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? (res.data.message || '已儲存') : (res.data.error || '儲存失敗');
    if (res.ok) {
      e.target.reset();
      await loadUsers();
    }
  });

  await loadUsers();
}
