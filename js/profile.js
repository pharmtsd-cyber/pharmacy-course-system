import { clearAuth } from './api.js';
import { openChangePasswordModal } from './app.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function renderProfilePage(container, { realUser, user }) {
  const u = realUser || user || {};

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; align-items:center; gap:12px;">
        <img src="./femh-pharmacy-logo.png" alt="亞東醫院藥學部 Logo" class="logo-square" />
        <div>
          <h2 style="margin:0; font-size:1.15rem;">${esc(u.name || '')}</h2>
          <div style="color:var(--muted); font-size:0.86rem;">員工編號：${esc(u.user_id || '')}</div>
        </div>
      </div>

      <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border); font-size:0.9rem; display:flex; flex-direction:column; gap:6px;">
        <div><strong>所屬單位：</strong>${esc(u.department || '藥學部')}</div>
        ${u.mgmt_role ? `<div><strong>身分：</strong>${esc(u.mgmt_role)}</div>` : ''}
        ${u.email ? `<div><strong>信箱：</strong>${esc(u.email)}</div>` : ''}
      </div>
    </section>

    <section class="card" style="display:flex; flex-direction:column; gap:10px;">
      <button type="button" id="pf-change-pwd" class="btn btn-secondary">變更密碼</button>
      <button type="button" id="pf-logout" class="btn btn-danger">登出</button>
    </section>
  `;

  container.querySelector('#pf-change-pwd')?.addEventListener('click', () => {
    openChangePasswordModal(u);
  });

  container.querySelector('#pf-logout')?.addEventListener('click', () => {
    clearAuth();
    location.hash = '';
    location.reload();
  });
}
