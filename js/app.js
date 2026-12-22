import {
  apiFetch,
  getUser,
  saveAuth,
  clearAuth,
  canMaintainSystem,
  getEffectiveViewUser,
  getImpersonatedUser,
  setImpersonatedUser,
  isSidebarCollapsed,
  setSidebarCollapsed
} from './api.js';
import { renderHomePage } from './home.js';
import { renderCoursesPage } from './courses.js';
import { renderCheckinPage } from './checkin.js';
import { renderStatsPage } from './stats.js';
import { renderAdminQrPage } from './admin-qr.js';
import { renderUserListAdminPane, renderSystemAdminPage } from './system-admin.js';

const PAGES = {
  home: {
    code: '首',
    label: '首頁公告',
    renderDisplay: renderHomePage,
    adminOnly: false
  },
  courses: {
    code: '課',
    label: '課程行事曆',
    renderDisplay: renderCoursesPage,
    renderDefaultAdmin: renderAdminQrPage,
    adminOnly: false
  },
  checkin: {
    code: '簽',
    label: '課程簽到',
    renderDisplay: renderCheckinPage,
    adminOnly: false
  },
  stats: {
    code: '統',
    label: '達成率統計',
    renderDisplay: renderStatsPage,
    adminOnly: false
  },
  users: {
    code: '員',
    label: '人員清單維護',
    renderDisplay: renderUserListAdminPane,
    renderDefaultAdmin: renderSystemAdminPage,
    adminOnly: true
  }
};

function renderSidebar(activeKey, realUser, viewUser) {
  const canMaintain = canMaintainSystem(realUser);
  const collapsed = isSidebarCollapsed();
  const sidebarEl = document.getElementById('app-sidebar');
  sidebarEl.classList.toggle('collapsed', collapsed);

  const linksHtml = Object.entries(PAGES)
    .filter(([, cfg]) => !cfg.adminOnly || canMaintain)
    .map(([key, cfg]) => `
      <a href="#${key}" class="app-nav-link ${key === activeKey ? 'active' : ''}" data-page="${key}" title="${cfg.label}">
        <span class="nav-badge">${cfg.code}</span>
        <span class="nav-label">${cfg.label}</span>
      </a>
    `)
    .join('');

  sidebarEl.innerHTML = `
    <div>
      <div class="app-sidebar-header">
        <a href="#home" class="app-brand-group">
          <img src="./assets/femh-pharmacy-logo.png" alt="亞東醫院藥學部 Logo" class="logo-square" />
          <span class="app-brand-title">亞東醫院藥學部<br /><span style="font-size:0.78rem; font-weight:600; color:var(--muted);">課程簽到系統</span></span>
        </a>
        <button type="button" id="btn-toggle-sidebar" class="btn btn-sm btn-secondary" title="伸縮選單">
          ${collapsed ? '»' : '«'}
        </button>
      </div>
      <div class="app-nav-links">${linksHtml}</div>
    </div>

    <div class="app-user-box">
      <div class="user-meta-text" style="font-weight:700; color:var(--text);">${realUser.name}（${realUser.user_id}）</div>
      <div class="user-meta-text">${realUser.department || '藥學部'}${canMaintain ? '｜維護權限' : ''}</div>
      ${viewUser && viewUser.user_id !== realUser.user_id
        ? `<div class="user-meta-text" style="color:var(--warn); font-weight:700;">檢視視角：${viewUser.name}（${viewUser.user_id}）</div>`
        : ''}
      <button type="button" id="btn-change-pwd" class="btn btn-sm btn-secondary">
        <span class="nav-badge" style="width:18px; height:18px; font-size:0.7rem;">密</span>
        <span class="nav-label">變更密碼</span>
      </button>
      <button type="button" id="btn-logout" class="btn btn-sm btn-danger">
        <span class="nav-badge" style="width:18px; height:18px; font-size:0.7rem;">出</span>
        <span class="nav-label">登出</span>
      </button>
    </div>
  `;

  document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
    setSidebarCollapsed(!isSidebarCollapsed());
    renderSidebar(activeKey, realUser, viewUser);
  });

  document.getElementById('btn-change-pwd').addEventListener('click', () => {
    openChangePasswordModal(realUser);
  });

  document.getElementById('btn-logout').addEventListener('click', () => {
    clearAuth();
    location.hash = '';
    location.reload();
  });
}

function openChangePasswordModal(realUser) {
  const existing = document.getElementById('pwd-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'pwd-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
  modal.innerHTML = `
    <div class="card" style="max-width:400px; width:100%; margin:0;">
      <h3 style="margin-top:0;">變更個人密碼（${realUser.name}）</h3>
      <form id="pwd-form">
        <div class="form-group">
          <label for="old-pwd">舊密碼 *</label>
          <input id="old-pwd" type="password" required />
        </div>
        <div class="form-group">
          <label for="new-pwd">新密碼 *</label>
          <input id="new-pwd" type="password" required minlength="4" />
        </div>
        <div class="form-group">
          <label for="confirm-pwd">確認新密碼 *</label>
          <input id="confirm-pwd" type="password" required minlength="4" />
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end;">
          <button type="button" id="pwd-cancel" class="btn btn-sm btn-secondary">取消</button>
          <button type="submit" class="btn btn-sm">確認更新</button>
        </div>
        <div id="pwd-msg" class="msg"></div>
      </form>
    </div>
  `;
  document.body.appendChild(modal);

  document.getElementById('pwd-cancel').addEventListener('click', () => modal.remove());
  document.getElementById('pwd-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('pwd-msg');
    const old_password = document.getElementById('old-pwd').value;
    const new_password = document.getElementById('new-pwd').value;
    const confirm_password = document.getElementById('confirm-pwd').value;

    if (new_password !== confirm_password) {
      msg.className = 'msg err';
      msg.textContent = '兩次輸入的新密碼不一致';
      return;
    }

    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ old_password, new_password })
    });

    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? '密碼已更新，下次請使用新密碼登入' : (res.data?.error || '密碼更新失敗');
    if (res.ok) {
      setTimeout(() => modal.remove(), 1000);
    }
  });
}

async function renderImpersonateBar(realUser, viewUser, onRefresh) {
  const barEl = document.getElementById('impersonate-bar');
  if (!canMaintainSystem(realUser)) {
    barEl.classList.add('hidden');
    return;
  }
  barEl.classList.remove('hidden');

  const imp = getImpersonatedUser();
  const isImpersonating = Boolean(imp && imp.user_id && imp.user_id !== realUser.user_id);

  barEl.innerHTML = `
    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
      <span>視角切換：</span>
      <select id="imp-user-select" style="width:auto; min-width:220px; padding:4px 8px;">
        <option value="${realUser.user_id}">自己（${realUser.name} / ${realUser.user_id}）</option>
      </select>
      ${isImpersonating ? `<button type="button" id="imp-back-self" class="btn btn-sm btn-secondary">切回自己視角</button>` : ''}
    </div>
    <div>
      ${isImpersonating
        ? `目前檢視 <strong>${viewUser.name}（${viewUser.user_id}）</strong> 的真實資料`
        : `目前檢視自己的視角（點擊區塊維護按鈕可展開右側維護區）`}
    </div>
  `;

  const sel = document.getElementById('imp-user-select');
  const uRes = await apiFetch('/api/admin/users');
  if (uRes.ok && Array.isArray(uRes.data.users)) {
    sel.innerHTML = uRes.data.users
      .map((u) => `<option value="${u.user_id}" ${u.user_id === viewUser.user_id ? 'selected' : ''}>${u.name}（${u.user_id}｜${u.department || ''}）</option>`)
      .join('');
  }

  sel.addEventListener('change', async () => {
    const pickedId = sel.value;
    if (pickedId === realUser.user_id) {
      setImpersonatedUser(null);
    } else {
      const picked = (uRes.data?.users || []).find((x) => x.user_id === pickedId) || { user_id: pickedId, name: pickedId };
      setImpersonatedUser(picked);
    }
    await onRefresh();
  });

  document.getElementById('imp-back-self')?.addEventListener('click', async () => {
    setImpersonatedUser(null);
    await onRefresh();
  });
}

async function navigate(pageKey) {
  const realUser = getUser();
  if (!realUser) return;

  const canMaintain = canMaintainSystem(realUser);
  let targetKey = PAGES[pageKey] ? pageKey : 'home';
  if (PAGES[targetKey].adminOnly && !canMaintain) targetKey = 'home';

  const viewUser = getEffectiveViewUser();
  renderSidebar(targetKey, realUser, viewUser);

  const pageCfg = PAGES[targetKey];
  const gridEl = document.getElementById('workspace-grid');
  const displayEl = document.getElementById('display-pane');
  const adminEl = document.getElementById('admin-pane');

  let activeAdminRenderer = null;
  let activeAdminPayload = null;

  const setAdminPanel = async (rendererFn, payload = null) => {
    if (!canMaintain || !rendererFn) {
      activeAdminRenderer = null;
      activeAdminPayload = null;
      gridEl.classList.remove('split-view');
      adminEl.classList.add('hidden');
      adminEl.innerHTML = '';
      return;
    }
    activeAdminRenderer = rendererFn;
    activeAdminPayload = payload;
    gridEl.classList.add('split-view');
    adminEl.classList.remove('hidden');
    adminEl.innerHTML = '<div class="card">載入維護面板中...</div>';
    await rendererFn(adminEl, {
      ...ctx,
      payload,
      closeAdmin: () => setAdminPanel(null, null)
    });
  };

  const refreshDisplayOnly = async () => {
    if (pageCfg.renderDisplay) {
      await pageCfg.renderDisplay(displayEl, ctx);
    }
  };

  const refreshAll = async () => {
    await navigate(targetKey);
  };

  const ctx = {
    user: viewUser,
    realUser,
    viewUser,
    canMaintain,
    navigate,
    openAdmin: setAdminPanel,
    closeAdmin: () => setAdminPanel(null, null),
    refreshDisplay: refreshDisplayOnly
  };

  await renderImpersonateBar(realUser, viewUser, refreshAll);

  // 預設先收合右側維護面板，只顯示左側顯示畫面
  await setAdminPanel(null, null);

  displayEl.innerHTML = '<div class="card">載入顯示畫面中...</div>';
  if (pageCfg.renderDisplay) {
    await pageCfg.renderDisplay(displayEl, ctx);
  }

  // 若切換頁面時有指定預設維護面板，可按需呼叫 ctx.openAdmin(...)
  if (activeAdminRenderer) {
    await activeAdminRenderer(adminEl, { ...ctx, payload: activeAdminPayload });
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      user_id: document.getElementById('login-uid').value.trim(),
      password: document.getElementById('login-pwd').value
    })
  });

  if (!res.ok) {
    errEl.textContent = res.data?.error || '登入失敗';
    return;
  }
  setImpersonatedUser(null);
  saveAuth(res.data.token, res.data.user);
  location.reload();
});

window.addEventListener('hashchange', () => {
  const key = location.hash.replace('#', '').split('?')[0];
  navigate(key);
});

function init() {
  const realUser = getUser();
  if (!realUser) {
    document.getElementById('login-view').classList.remove('hidden');
    document.getElementById('app-view').classList.add('hidden');
    return;
  }
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');

  const params = new URLSearchParams(location.search);
  const initialPage = params.get('qr_token')
    ? 'checkin'
    : (location.hash.replace('#', '').split('?')[0] || 'home');
  navigate(initialPage);
}

init();
