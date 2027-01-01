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
import { renderProfilePage } from './profile.js';
import { renderQrDisplayPane } from './admin-qr-display.js';
import { renderUserListAdminPane } from './system-admin.js';

const PENDING_QR_KEY = 'femh_pending_qr_token';

export function hasEduOrAdminRole(u) {
  if (!u) return false;
  return Boolean(
    canMaintainSystem(u) ||
    String(u.is_admin || '').trim() === '是' ||
    String(u.department || '').trim() === '藥學教育組'
  );
}

const isMobileViewport = () => window.matchMedia('(max-width: 768px)').matches;

const DESKTOP_PAGES = {
  home: {
    icon: '📢',
    label: '首頁公告',
    renderDisplay: renderHomePage,
    adminOnly: false
  },
  courses: {
    icon: '📅',
    label: '課程行事曆',
    renderDisplay: renderCoursesPage,
    adminOnly: false
  },
  stats: {
    icon: '📊',
    label: '達成率統計',
    renderDisplay: renderStatsPage,
    adminOnly: false
  },
  users: {
    icon: '👥',
    label: '人員清單維護',
    renderDisplay: renderUserListAdminPane,
    adminOnly: true
  },
  qr_display: {
    icon: '📱',
    label: '顯示 QR Code',
    renderDisplay: renderQrDisplayPane,
    adminOnly: true
  }
};

const MOBILE_PAGES = {
  home: {
    label: '首頁公告',
    renderDisplay: renderHomePage
  },
  courses: {
    label: '課程行事曆',
    renderDisplay: renderCoursesPage
  },
  checkin: {
    label: '課程簽到',
    renderDisplay: renderCheckinPage
  },
  stats: {
    label: '達成率統計',
    renderDisplay: renderStatsPage
  },
  profile: {
    label: '我的',
    renderDisplay: renderProfilePage
  }
};

let cachedAllUsers = [];
let activePaneCleanup = null;
let handledQrTokenInUrl = false;
let currentPageKey = 'home';

function extractQrTokenFromLocation() {
  const searchParams = new URLSearchParams(window.location.search);
  let token = (searchParams.get('qr_token') || searchParams.get('token') || '').trim();
  if (token) return token;

  const rawHash = window.location.hash || '';
  const qIdx = rawHash.indexOf('?');
  if (qIdx >= 0) {
    const hashParams = new URLSearchParams(rawHash.slice(qIdx + 1));
    token = (hashParams.get('qr_token') || hashParams.get('token') || '').trim();
  }
  return token;
}

function capturePendingQrTokenIfPresent() {
  const token = extractQrTokenFromLocation();
  if (!token) return;
  try {
    sessionStorage.setItem(PENDING_QR_KEY, token);
  } catch {}
  if (window.location.search) {
    const cleanHash = window.location.hash || '';
    window.history.replaceState({}, '', `${window.location.pathname}${cleanHash}`);
  }
}

function consumePendingQrToken() {
  const fromUrl = extractQrTokenFromLocation();
  if (fromUrl) {
    try {
      sessionStorage.removeItem(PENDING_QR_KEY);
    } catch {}
    return fromUrl;
  }
  try {
    const saved = (sessionStorage.getItem(PENDING_QR_KEY) || '').trim();
    if (saved) {
      sessionStorage.removeItem(PENDING_QR_KEY);
      return saved;
    }
  } catch {}
  return '';
}

function runActivePaneCleanup() {
  if (typeof activePaneCleanup === 'function') {
    try {
      activePaneCleanup();
    } catch {}
  }
  activePaneCleanup = null;
}

async function ensureAllUsersIfNeeded(canMaintain) {
  if (!canMaintain) return [];
  if (cachedAllUsers.length > 0) return cachedAllUsers;
  const res = await apiFetch(`/api/admin/users?_t=${Date.now()}`);
  if (res.ok && Array.isArray(res.data?.users)) {
    cachedAllUsers = res.data.users;
  }
  return cachedAllUsers;
}

function syncMobileShell(activeKey, realUser) {
  const titleEl = document.getElementById('mobile-header-title');
  const userEl = document.getElementById('mobile-header-user');
  const cfg = MOBILE_PAGES[activeKey] || MOBILE_PAGES.home;
  if (titleEl) titleEl.textContent = cfg.label;
  if (userEl && realUser) userEl.textContent = `${realUser.name}（${realUser.user_id}）`;

  document.querySelectorAll('#mobile-bottom-nav .m-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === activeKey);
  });
}

function renderSidebar(activeKey, realUser, viewUser, allUsers, onRefresh) {
  const canMaintain = hasEduOrAdminRole(realUser);
  const collapsed = isSidebarCollapsed();
  const sidebarEl = document.getElementById('app-sidebar');
  if (!sidebarEl) return;

  sidebarEl.classList.toggle('collapsed', collapsed);

  const imp = getImpersonatedUser();
  const isImpersonating = Boolean(imp && imp.user_id && imp.user_id !== realUser.user_id);

  const linksHtml = Object.entries(DESKTOP_PAGES)
    .filter(([, cfg]) => !cfg.adminOnly || canMaintain)
    .map(([key, cfg]) => `
      <a href="#${key}" class="app-nav-link ${key === activeKey ? 'active' : ''}" data-page="${key}" title="${cfg.label}">
        <span class="nav-badge">${cfg.icon}</span>
        <span class="nav-label">${cfg.label}</span>
      </a>
    `)
    .join('');

  sidebarEl.innerHTML = `
    <div>
      <div class="app-sidebar-header">
        <a href="#home" class="app-brand-group">
          <img src="./femh-pharmacy-logo.png" alt="亞東醫院藥學部 Logo" class="logo-square" />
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
      <div class="user-meta-text">${realUser.department || '藥學部'}${canMaintain ? '｜教育組／管理權限' : ''}</div>

      ${canMaintain ? `
        <div class="user-meta-text" style="background:#fef3c7; border:1px solid #f59e0b; border-radius:8px; padding:8px; color:#78350f;">
          <div style="font-weight:700; margin-bottom:4px;">切換視角</div>
          <input id="imp-search-input" type="text" placeholder="姓名或員編" style="padding:5px 7px; font-size:0.8rem; margin-bottom:6px;" />
          <select id="imp-user-select" style="padding:5px 7px; font-size:0.8rem;"></select>
          ${isImpersonating
            ? `<div style="margin-top:6px; display:flex; justify-content:space-between; align-items:center; gap:4px;">
                 <span>${viewUser.name}</span>
                 <button type="button" id="imp-back-self" class="btn btn-sm btn-secondary" style="padding:2px 6px; font-size:0.74rem;">回自己</button>
               </div>`
            : ''}
        </div>
      ` : ''}

      <button type="button" id="btn-change-pwd" class="btn btn-sm btn-secondary">
        <span class="nav-badge" style="width:18px; height:18px; font-size:0.72rem; background:transparent; color:#fff;">🔑</span>
        <span class="nav-label">變更密碼</span>
      </button>
      <button type="button" id="btn-logout" class="btn btn-sm btn-danger">
        <span class="nav-badge" style="width:18px; height:18px; font-size:0.72rem; background:transparent; color:#fff;">🚪</span>
        <span class="nav-label">登出</span>
      </button>
    </div>
  `;

  document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => {
    setSidebarCollapsed(!isSidebarCollapsed());
    renderSidebar(activeKey, realUser, viewUser, allUsers, onRefresh);
  });

  document.getElementById('btn-change-pwd')?.addEventListener('click', () => {
    openChangePasswordModal(realUser);
  });

  document.getElementById('btn-logout')?.addEventListener('click', () => {
    runActivePaneCleanup();
    clearAuth();
    location.hash = '';
    location.reload();
  });

  if (canMaintain) {
    const searchInput = document.getElementById('imp-search-input');
    const sel = document.getElementById('imp-user-select');

    const populateOptions = (keyword = '') => {
      const kw = keyword.trim().toLowerCase();
      const list = allUsers.filter((u) => {
        if (!kw) return true;
        return `${u.name || ''} ${u.user_id || ''} ${u.department || ''}`.toLowerCase().includes(kw);
      });
      sel.innerHTML = list.length
        ? list.map((u) => `<option value="${u.user_id}" ${u.user_id === viewUser.user_id ? 'selected' : ''}>${u.name}（${u.user_id}）</option>`).join('')
        : `<option value="${viewUser.user_id}">${viewUser.name}（${viewUser.user_id}）</option>`;
    };

    populateOptions('');
    searchInput?.addEventListener('input', (e) => populateOptions(e.target.value));

    sel?.addEventListener('change', async () => {
      const pickedId = sel.value;
      if (pickedId === realUser.user_id) {
        setImpersonatedUser(null);
      } else {
        const picked = allUsers.find((x) => x.user_id === pickedId) || { user_id: pickedId, name: pickedId };
        setImpersonatedUser(picked);
      }
      await onRefresh();
    });

    document.getElementById('imp-back-self')?.addEventListener('click', async () => {
      setImpersonatedUser(null);
      await onRefresh();
    });
  }
}

export function openChangePasswordModal(realUser) {
  const existing = document.getElementById('pwd-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'pwd-modal';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; display:flex; align-items:center; justify-content:center; padding:14px;';
  modal.innerHTML = `
    <div class="card" style="max-width:400px; width:100%; margin:0;">
      <h3 style="margin-top:0;">變更密碼（${realUser.name}）</h3>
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

  document.getElementById('pwd-cancel')?.addEventListener('click', () => modal.remove());
  document.getElementById('pwd-form')?.addEventListener('submit', async (e) => {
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
    msg.textContent = res.ok ? '密碼已更新' : (res.data?.error || '密碼更新失敗');
    if (res.ok) {
      setTimeout(() => modal.remove(), 900);
    }
  });
}

async function handleScannedQrTokenIfPresent() {
  if (handledQrTokenInUrl) return false;
  const qrToken = consumePendingQrToken();
  if (!qrToken) return false;

  handledQrTokenInUrl = true;
  if (window.location.search || window.location.hash !== '#courses') {
    window.history.replaceState({}, '', `${window.location.pathname}#courses`);
  }

  const res = await apiFetch('/api/checkin', {
    method: 'POST',
    body: JSON.stringify({
      checkin_type: 'onsite',
      qr_token: qrToken
    })
  });

  alert(res.ok ? (res.data?.message || '現場簽到成功') : (res.data?.error || '現場簽到失敗'));
  return true;
}

async function navigate(pageKey) {
  const realUser = getUser();
  if (!realUser) return;

  runActivePaneCleanup();

  const mobile = isMobileViewport();
  const canMaintain = !mobile && hasEduOrAdminRole(realUser);

  let targetKey = pageKey || 'home';
  if (mobile) {
    if (!MOBILE_PAGES[targetKey]) targetKey = 'home';
  } else {
    if (!DESKTOP_PAGES[targetKey]) targetKey = 'home';
    if (DESKTOP_PAGES[targetKey].adminOnly && !canMaintain) targetKey = 'home';
  }

  currentPageKey = targetKey;

  const allUsers = await ensureAllUsersIfNeeded(canMaintain);
  const viewUser = mobile ? realUser : getEffectiveViewUser();
  const pageCfg = mobile ? MOBILE_PAGES[targetKey] : DESKTOP_PAGES[targetKey];

  const gridEl = document.getElementById('workspace-grid');
  const displayEl = document.getElementById('display-pane');
  const adminEl = document.getElementById('admin-pane');

  const setAdminPanel = async (rendererFn, payload = null) => {
    if (!canMaintain || !rendererFn) {
      gridEl?.classList.remove('split-view');
      adminEl?.classList.add('hidden');
      if (adminEl) adminEl.innerHTML = '';
      return;
    }
    gridEl?.classList.add('split-view');
    adminEl?.classList.remove('hidden');
    if (adminEl) adminEl.innerHTML = '<div class="card">載入中...</div>';
    await rendererFn(adminEl, {
      user: viewUser,
      realUser,
      viewUser,
      canMaintain,
      navigate,
      openAdmin: setAdminPanel,
      closeAdmin: () => setAdminPanel(null, null),
      payload
    });
  };

  const refreshDisplayOnly = async () => {
    runActivePaneCleanup();
    if (pageCfg.renderDisplay) {
      const cleanup = await pageCfg.renderDisplay(displayEl, {
        user: viewUser,
        realUser,
        viewUser,
        canMaintain,
        isMobile: mobile,
        navigate,
        openAdmin: setAdminPanel,
        closeAdmin: () => setAdminPanel(null, null)
      });
      if (typeof cleanup === 'function') activePaneCleanup = cleanup;
    }
  };

  const refreshAll = async () => {
    cachedAllUsers = [];
    await navigate(targetKey);
  };

  const ctx = {
    user: viewUser,
    realUser,
    viewUser,
    canMaintain,
    isMobile: mobile,
    navigate,
    openAdmin: setAdminPanel,
    closeAdmin: () => setAdminPanel(null, null),
    refreshDisplay: refreshDisplayOnly,
    refreshAll
  };

  if (mobile) {
    syncMobileShell(targetKey, realUser);
    if (adminEl) {
      adminEl.classList.add('hidden');
      adminEl.innerHTML = '';
    }
    gridEl?.classList.remove('split-view');
  } else {
    renderSidebar(targetKey, realUser, viewUser, allUsers, refreshAll);
    await setAdminPanel(null, null);
  }

  if (displayEl) {
    displayEl.innerHTML = '<div class="card">載入中...</div>';
    if (pageCfg.renderDisplay) {
      const cleanup = await pageCfg.renderDisplay(displayEl, ctx);
      if (typeof cleanup === 'function') activePaneCleanup = cleanup;
    }
  }
}

document.querySelectorAll('#mobile-bottom-nav .m-tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab || 'home';
    location.hash = tab;
    navigate(tab);
  });
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!getUser()) return;
    navigate(currentPageKey);
  }, 150);
});

document.getElementById('login-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  if (errEl) errEl.textContent = '';

  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      user_id: document.getElementById('login-uid')?.value.trim(),
      password: document.getElementById('login-pwd')?.value
    })
  });

  if (!res.ok) {
    if (errEl) errEl.textContent = res.data?.error || '登入失敗';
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

async function init() {
  const realUser = getUser();
  if (!realUser) {
    capturePendingQrTokenIfPresent();
    document.getElementById('login-view')?.classList.remove('hidden');
    document.getElementById('app-view')?.classList.add('hidden');
    return;
  }
  document.getElementById('login-view')?.classList.add('hidden');
  document.getElementById('app-view')?.classList.remove('hidden');

  const hadQrToken = await handleScannedQrTokenIfPresent();
  const key = hadQrToken
    ? 'courses'
    : (location.hash.replace('#', '').split('?')[0] || 'home');
  await navigate(key);
}

init();
```[cite: 7]
