import { apiFetch } from './api.js';
import { API_BASE } from './config.js';
import { renderAdminQrPage } from './admin-qr.js';
import { hasEduOrAdminRole } from './app.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveFileUrl(key) {
  if (!key) return '';
  if (/^https?:\/\//i.test(key)) return key;
  return `${API_BASE}/api/files/${encodeURIComponent(key)}`;
}

function extractTokenFromScanText(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  try {
    const u = new URL(txt);
    return (u.searchParams.get('qr_token') || u.searchParams.get('token') || txt).trim();
  } catch {
    const m = txt.match(/(?:qr_token|token)=([^&\s]+)/i);
    return m ? decodeURIComponent(m[1]).trim() : txt;
  }
}

function shiftMonthStr(monthStr, deltaMonths) {
  const base = monthStr && /^\d{4}-\d{2}$/.test(monthStr)
    ? monthStr
    : (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      })();
  const [y, m] = base.split('-').map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function renderCheckinStatusBadge(c) {
  const rec = c.my_checkin;
  if (!rec) {
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#f1f5f9; color:#64748b;">未打卡</span>`;
  }
  const typeLabel = rec.checkin_type === 'onsite'
    ? '現場'
    : (rec.checkin_type === 'duty_remote' ? '值班' : '遠端');

  if (rec.review_status === 'pending') {
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#fef3c7; color:#92400e;">待審核（${typeLabel}）</span>`;
  }
  if (rec.review_status === 'rejected') {
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#fee2e2; color:#991b1b;">未通過（${typeLabel}）</span>`;
  }
  if (c.need_checkout && !rec.checkout_time) {
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#e0f2fe; color:#0369a1;">已簽到・待簽退（${typeLabel}）</span>`;
  }
  return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#dcfce7; color:#166534;">已打卡（${typeLabel}）</span>`;
}

export async function renderCoursesPage(container, { user, realUser, canMaintain, isMobile, openAdmin, refreshDisplay }) {
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const mobile = Boolean(isMobile ?? window.matchMedia('(max-width: 768px)').matches);

  let viewMode = 'list';
  let currentMonth = thisMonth;
  let rangeStartMonth = thisMonth;
  let rangeEndMonth = shiftMonthStr(thisMonth, 2);
  let selectedDate = '';
  let allCourses = [];
  const allowEdit = Boolean(!mobile && (canMaintain || hasEduOrAdminRole(realUser) || hasEduOrAdminRole(user)));

  let renderSeq = 0;
  let stream = null;
  let scanRafId = null;
  let submittingCheckin = false;

  const q = (sel) => container.querySelector(sel);

  function stopCamera() {
    if (scanRafId) {
      cancelAnimationFrame(scanRafId);
      scanRafId = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  }

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <h2 style="margin:0;">課程行事曆</h2>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${allowEdit ? `<button type="button" id="c-new-btn" class="btn btn-sm desktop-only">＋ 新增課程</button>` : ''}
          <button type="button" id="c-view-list" class="btn btn-sm">課程列表</button>
          <button type="button" id="c-view-cal" class="btn btn-sm btn-secondary">月曆格子</button>
        </div>
      </div>

      <div id="c-range-bar" style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px;">
        <input id="c-start-month" type="month" value="${rangeStartMonth}" style="width:auto;" />
        <span>～</span>
        <input id="c-end-month" type="month" value="${rangeEndMonth}" style="width:auto;" />
        <button type="button" id="c-range-query" class="btn btn-sm">查詢</button>
        <button type="button" id="c-all-btn" class="btn btn-sm btn-secondary">全部</button>
      </div>

      <div id="c-month-bar" class="hidden" style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px;">
        <button type="button" id="c-prev-month" class="btn btn-sm btn-secondary" style="padding:4px 10px;">◀</button>
        <input id="c-month" type="month" value="${currentMonth}" style="width:auto;" />
        <button type="button" id="c-next-month" class="btn btn-sm btn-secondary" style="padding:4px 10px;">▶</button>
        <button type="button" id="c-clear-date" class="btn btn-sm btn-secondary hidden">清除日期</button>
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px;">
        <input id="c-kw" type="text" placeholder="搜尋課名、講師、地點..." style="flex:1; min-width:150px;" />
        <label style="display:flex; align-items:center; gap:5px; margin:0; font-size:0.88rem; white-space:nowrap;">
          <input id="c-tracked" type="checkbox" style="width:18px; height:18px;" /> 只看追蹤
        </label>
      </div>

      <div id="c-main">載入中...</div>
    </section>

    <div id="c-modal" class="hidden" style="position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:999; display:flex; align-items:center; justify-content:center; padding:12px;">
      <div class="card" style="max-width:580px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
          <h3 id="cm-title" style="margin:0;"></h3>
          <button type="button" id="cm-close" class="btn btn-sm btn-secondary">關閉</button>
        </div>
        <div id="cm-body" style="margin-top:12px; font-size:0.94rem; line-height:1.6;"></div>
        <div id="cm-checkin-area" style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border); display:flex; flex-direction:column; gap:10px;"></div>
        <div id="cm-actions" style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap;"></div>
      </div>
    </div>
  `;

  const modalEl = q('#c-modal');
  const closeModal = () => {
    stopCamera();
    modalEl?.classList.add('hidden');
  };

  q('#cm-close')?.addEventListener('click', closeModal);
  modalEl?.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  async function deleteCourse(courseId) {
    if (!confirm('確定刪除此課程？（將同步刪除該課程相關簽到紀錄）')) return;
    const res = await apiFetch(`/api/admin/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });
    if (!res.ok) {
      alert(res.data?.error || '刪除失敗');
      return;
    }
    allCourses = [];
    if (typeof refreshDisplay === 'function') await refreshDisplay();
  }

  async function submitCourseCheckin(payload) {
    if (submittingCheckin) return;
    submittingCheckin = true;
    const msgEl = q('#cm-checkin-msg');
    if (msgEl) {
      msgEl.className = 'msg';
      msgEl.textContent = '打卡處理中...';
    }
    try {
      const res = await apiFetch('/api/checkin', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        if (msgEl) {
          msgEl.className = 'msg err';
          msgEl.textContent = res.data?.error || '打卡失敗';
        }
        return;
      }
      alert(res.data?.message || '打卡完成');
      closeModal();
      allCourses = [];
      if (typeof refreshDisplay === 'function') await refreshDisplay();
    } finally {
      submittingCheckin = false;
    }
  }

  async function startCameraScanner(courseId) {
    const scannerBox = q('#cm-scanner-box');
    const videoEl = q('#cm-video');
    const statusEl = q('#cm-scan-status');
    if (!scannerBox || !videoEl) return;

    scannerBox.classList.remove('hidden');
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      if (statusEl) statusEl.textContent = '請直接輸入或貼上 QR 驗證碼';
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      videoEl.srcObject = stream;
      await videoEl.play();

      const hasDetector = typeof window.BarcodeDetector === 'function';
      const detector = hasDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

      if (!detector) {
        if (statusEl) statusEl.textContent = '請掃描後貼上驗證碼或網址';
        return;
      }
      if (statusEl) statusEl.textContent = '掃描中...';

      const tick = async () => {
        if (!stream || videoEl.readyState < 2) {
          scanRafId = requestAnimationFrame(tick);
          return;
        }
        try {
          const codes = await detector.detect(videoEl);
          if (codes && codes.length > 0) {
            const token = extractTokenFromScanText(codes[0].rawValue || '');
            if (token) {
              stopCamera();
              await submitCourseCheckin({ course_id: courseId, checkin_type: 'onsite', qr_token: token });
              return;
            }
          }
        } catch {}
        scanRafId = requestAnimationFrame(tick);
      };
      scanRafId = requestAnimationFrame(tick);
    } catch {
      if (statusEl) statusEl.textContent = '無法啟動相機，請改用輸入或貼上 QR 驗證碼';
    }
  }

  function openCourseModal(c) {
    stopCamera();
    const titleEl = q('#cm-title');
    const bodyEl = q('#cm-body');
    const checkinAreaEl = q('#cm-checkin-area');
    const actionsEl = q('#cm-actions');
    if (!titleEl || !bodyEl || !checkinAreaEl || !actionsEl || !modalEl) return;

    titleEl.textContent = c.course_name || '課程詳情';
    const links = [];
    if (c.attachment_url) {
      links.push(`<a href="${resolveFileUrl(c.attachment_url)}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">課程附件</a>`);
    }
    if (c.survey_url) {
      links.push(`<a href="${esc(c.survey_url)}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">課後問卷</a>`);
    }

    const windowText = (c.checkin_start || c.checkin_end)
      ? `｜簽到：${esc(c.checkin_start || c.start_time || '')} - ${esc(c.checkin_end || c.end_time || '')}`
      : '';

    bodyEl.innerHTML = `
      <div style="margin-bottom:6px;"><strong>狀態：</strong>${renderCheckinStatusBadge(c)}</div>
      <div><strong>時間：</strong>${esc(c.course_date || '-')} ${esc(c.start_time || '')} - ${esc(c.end_time || '')}（${esc(c.duration_minutes || 0)} 分鐘）${windowText}</div>
      <div><strong>講師：</strong>${esc(c.instructor || '未定')}</div>
      <div><strong>地點：</strong>${esc(c.location_name || c.location_code || '未定')}</div>
      <div><strong>類別：</strong>${esc(c.category_name || c.course_category || '未分類')}｜<strong>積點：</strong>${esc(c.credit_name || c.credit_code || '無')}</div>
      ${c.description ? `<div style="margin-top:10px; background:#f8fafc; padding:10px; border-radius:8px; white-space:pre-line;">${esc(c.description)}</div>` : ''}
      ${c.note ? `<div style="margin-top:8px; color:var(--muted); font-size:0.86rem;">備註：${esc(c.note)}</div>` : ''}
    `;

    checkinAreaEl.innerHTML = `
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" id="cm-scan-qr-btn" class="btn btn-sm" style="flex:1 1 120px;">掃描 QR Code</button>
        <button type="button" id="cm-duty-btn" class="btn btn-sm btn-secondary" style="flex:1 1 100px;">值班打卡</button>
        ${c.allow_remote ? `<button type="button" id="cm-remote-btn" class="btn btn-sm btn-secondary" style="flex:1 1 100px;">遠端打卡</button>` : ''}
      </div>

      <div id="cm-scanner-box" class="hidden" style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:10px;">
        <div id="cm-scan-status" style="font-size:0.8rem; color:var(--muted); margin-bottom:8px;"></div>
        <video id="cm-video" playsinline muted style="width:100%; max-height:220px; border-radius:8px; background:#000; margin-bottom:8px;"></video>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input id="cm-manual-token" type="text" placeholder="貼上或輸入 QR 驗證碼或網址" style="flex:1; min-width:170px; padding:6px 9px; font-size:0.84rem;" />
          <button type="button" id="cm-submit-token-btn" class="btn btn-sm btn-success">確認簽到</button>
          <button type="button" id="cm-stop-cam-btn" class="btn btn-sm btn-secondary">關閉鏡頭</button>
        </div>
      </div>

      <div id="cm-checkin-msg" class="msg" style="margin:0;"></div>
    `;

    actionsEl.innerHTML = `
      <button type="button" id="cm-bm-btn" class="btn btn-sm ${c.is_bookmarked ? 'btn-success' : 'btn-secondary'}">
        ${c.is_bookmarked ? '★ 已追蹤' : '☆ 追蹤'}
      </button>
      ${allowEdit ? `<button type="button" id="cm-edit-btn" class="btn btn-sm btn-secondary desktop-only">編輯課程</button>` : ''}
      ${allowEdit ? `<button type="button" id="cm-del-btn" class="btn btn-sm btn-danger desktop-only">刪除課程</button>` : ''}
      ${links.join('')}
    `;

    q('#cm-scan-qr-btn')?.addEventListener('click', () => startCameraScanner(c.course_id));
    q('#cm-stop-cam-btn')?.addEventListener('click', () => {
      stopCamera();
      q('#cm-scanner-box')?.classList.add('hidden');
    });

    q('#cm-submit-token-btn')?.addEventListener('click', async () => {
      const token = extractTokenFromScanText(q('#cm-manual-token')?.value || '');
      if (!token) {
        const msgEl = q('#cm-checkin-msg');
        if (msgEl) {
          msgEl.className = 'msg err';
          msgEl.textContent = '請先掃描或輸入 QR 驗證碼';
        }
        return;
      }
      await submitCourseCheckin({ course_id: c.course_id, checkin_type: 'onsite', qr_token: token });
    });

    q('#cm-duty-btn')?.addEventListener('click', async () => {
      if (!confirm(`確定送出「${c.course_name}」值班打卡？`)) return;
      await submitCourseCheckin({ course_id: c.course_id, checkin_type: 'duty_remote' });
    });

    q('#cm-remote-btn')?.addEventListener('click', async () => {
      if (!confirm(`確定送出「${c.course_name}」遠端打卡？`)) return;
      await submitCourseCheckin({ course_id: c.course_id, checkin_type: 'remote' });
    });

    q('#cm-bm-btn')?.addEventListener('click', async () => {
      const ok = await toggleBookmark(c.course_id);
      if (ok) openCourseModal(allCourses.find((x) => x.course_id === c.course_id) || c);
    });

    q('#cm-edit-btn')?.addEventListener('click', () => {
      closeModal();
      openAdmin?.(renderAdminQrPage, { mode: 'edit', course: c, refreshDisplay });
    });

    q('#cm-del-btn')?.addEventListener('click', async () => {
      closeModal();
      await deleteCourse(c.course_id);
    });

    modalEl.classList.remove('hidden');
  }

  async function toggleBookmark(courseId) {
    const res = await apiFetch('/api/bookmarks/toggle', {
      method: 'POST',
      body: JSON.stringify({ course_id: courseId })
    });
    if (!res.ok) return false;
    const target = allCourses.find((x) => x.course_id === courseId);
    if (target) target.is_bookmarked = Boolean(res.data.bookmarked);
    draw();
    return true;
  }

  function getFilteredCourses() {
    const onlyTracked = Boolean(q('#c-tracked')?.checked);
    const kw = (q('#c-kw')?.value || '').trim().toLowerCase();
    return allCourses
      .filter((c) => {
        if (selectedDate && c.course_date !== selectedDate) return false;
        if (onlyTracked && !c.is_bookmarked) return false;
        if (kw) {
          const hay = `${c.course_name || ''} ${c.instructor || ''} ${c.location_name || ''} ${c.location_code || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => `${a.course_date || ''} ${a.start_time || ''}`.localeCompare(`${b.course_date || ''} ${b.start_time || ''}`));
  }

  function renderCalendarGrid(list) {
    if (!currentMonth) {
      return renderListView(list);
    }
    const [yStr, mStr] = currentMonth.split('-');
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const firstDay = new Date(year, monthIdx, 1).getDay();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

    const byDate = new Map();
    for (const c of list) {
      if (!byDate.has(c.course_date)) byDate.set(c.course_date, []);
      byDate.get(c.course_date).push(c);
    }

    const weekHeaders = ['日', '一', '二', '三', '四', '五', '六']
      .map((w) => `<div style="text-align:center; font-weight:700; font-size:0.82rem; color:var(--muted); padding:4px;">${w}</div>`)
      .join('');

    const cells = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push(`<div style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; min-height:74px;"></div>`);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${yStr}-${mStr}-${String(day).padStart(2, '0')}`;
      const dayCourses = byDate.get(dateStr) || [];
      const isSelected = selectedDate === dateStr;
      cells.push(`
        <div data-cal-date="${dateStr}" style="border:1px solid ${isSelected ? 'var(--primary)' : 'var(--border)'}; background:${isSelected ? '#f0f9ff' : '#fff'}; border-radius:8px; min-height:74px; padding:5px; cursor:pointer;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
            <span style="font-weight:700; font-size:0.84rem;">${day}</span>
            ${dayCourses.length ? `<span style="font-size:0.72rem; background:#e0f2fe; color:var(--primary-dark); padding:1px 5px; border-radius:999px;">${dayCourses.length} 堂</span>` : ''}
          </div>
          <div style="display:flex; flex-direction:column; gap:2px;">
            ${dayCourses.slice(0, 3).map((c) => `
              <button type="button" data-open-cid="${esc(c.course_id)}" style="text-align:left; border:none; background:#f1f5f9; color:var(--text); border-radius:5px; padding:3px 5px; font-size:0.74rem; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                ${c.is_bookmarked ? '★ ' : ''}${esc(c.start_time || '')} ${esc(c.course_name)}
              </button>
            `).join('')}
            ${dayCourses.length > 3 ? `<div style="font-size:0.72rem; color:var(--muted);">+${dayCourses.length - 3}</div>` : ''}
          </div>
        </div>
      `);
    }

    return `
      <div style="overflow-x:auto;">
        <div style="display:grid; grid-template-columns:repeat(7, minmax(44px, 1fr)); gap:5px;">
          ${weekHeaders}
          ${cells.join('')}
        </div>
      </div>
      ${selectedDate ? `<div style="margin-top:14px;"><h3 style="margin:0 0 8px;">${esc(selectedDate)}</h3>${renderListView(list)}</div>` : ''}
    `;
  }

  function renderListView(list) {
    if (!list.length) {
      return '<p style="color:var(--muted); text-align:center; padding:20px;">無符合條件的課程</p>';
    }

    if (mobile) {
      return list.map((c) => `
        <div data-open-cid="${esc(c.course_id)}" style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#fff; cursor:pointer; display:flex; flex-direction:column; gap:6px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span style="font-size:0.82rem; color:var(--muted); font-weight:600;">${esc(c.course_date || '')} ${esc(c.start_time || '')}-${esc(c.end_time || '')}</span>
            ${renderCheckinStatusBadge(c)}
          </div>
          <div style="font-weight:700; font-size:1.02rem; color:var(--text);">${c.is_bookmarked ? '★ ' : ''}${esc(c.course_name)}</div>
        </div>
      `).join('');
    }

    return list.map((c) => `
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:center;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:0.84rem; color:var(--muted);">
            <span>${esc(c.course_date || '')} ${esc(c.start_time || '')}-${esc(c.end_time || '')}（${esc(c.duration_minutes || 0)} 分鐘）</span>
            ${renderCheckinStatusBadge(c)}
            ${c.remote_window_open ? '<span style="color:var(--success); font-weight:700;">● 遠端開放中</span>' : ''}
          </div>
          <div style="font-weight:700; font-size:1.03rem; margin:3px 0;">${esc(c.course_name)}</div>
          <div style="font-size:0.86rem; color:var(--muted);">地點：${esc(c.location_name || c.location_code || '未定')}｜講師：${esc(c.instructor || '未定')}</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-secondary" data-open-cid="${esc(c.course_id)}">詳情與打卡</button>
          <button type="button" class="btn btn-sm ${c.is_bookmarked ? 'btn-success' : 'btn-secondary'}" data-bm="${esc(c.course_id)}">
            ${c.is_bookmarked ? '★ 已追蹤' : '☆ 追蹤'}
          </button>
          ${allowEdit ? `<button type="button" class="btn btn-sm btn-secondary desktop-only" data-edit-c="${esc(c.course_id)}">編輯</button>` : ''}
          ${allowEdit ? `<button type="button" class="btn btn-sm btn-danger desktop-only" data-del-c="${esc(c.course_id)}">刪除</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  function syncToolbarVisibility() {
    q('#c-range-bar')?.classList.toggle('hidden', viewMode !== 'list');
    q('#c-month-bar')?.classList.toggle('hidden', viewMode !== 'calendar');

    const calBtn = q('#c-view-cal');
    const listBtn = q('#c-view-list');
    if (calBtn) calBtn.className = viewMode === 'calendar' ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
    if (listBtn) listBtn.className = viewMode === 'list' ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
  }

  function draw() {
    syncToolbarVisibility();
    const clearBtn = q('#c-clear-date');
    if (clearBtn) clearBtn.classList.toggle('hidden', !selectedDate);

    const list = getFilteredCourses();
    const mainEl = q('#c-main');
    if (!mainEl) return;

    mainEl.innerHTML = viewMode === 'calendar' ? renderCalendarGrid(list) : renderListView(list);

    mainEl.querySelectorAll('[data-open-cid]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = allCourses.find((x) => x.course_id === el.dataset.openCid);
        if (item) openCourseModal(item);
      });
    });

    mainEl.querySelectorAll('[data-cal-date]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const d = cell.dataset.calDate;
        selectedDate = selectedDate === d ? '' : d;
        draw();
      });
    });

    mainEl.querySelectorAll('[data-bm]').forEach((btn) => {
      btn.addEventListener('click', () => toggleBookmark(btn.dataset.bm));
    });

    mainEl.querySelectorAll('[data-edit-c]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = allCourses.find((x) => x.course_id === btn.dataset.editC);
        if (item) openAdmin?.(renderAdminQrPage, { mode: 'edit', course: item, refreshDisplay });
      });
    });

    mainEl.querySelectorAll('[data-del-c]').forEach((btn) => {
      btn.addEventListener('click', () => deleteCourse(btn.dataset.delC));
    });
  }

  async function loadByQuery(queryStr) {
    const mySeq = ++renderSeq;
    selectedDate = '';
    const mainEl = q('#c-main');
    if (mainEl) mainEl.innerHTML = '載入中...';

    const sep = queryStr.includes('?') ? '&' : '?';
    const res = await apiFetch(`/api/courses${queryStr}${sep}_t=${Date.now()}`);
    if (mySeq !== renderSeq) return;

    const latestMain = q('#c-main');
    if (!latestMain) return;
    if (!res.ok) {
      latestMain.innerHTML = `<p class="msg err">${esc(res.data?.error || '載入課程失敗')}</p>`;
      return;
    }
    allCourses = res.data.courses || [];
    draw();
  }

  async function loadListRange() {
    if (rangeStartMonth && rangeEndMonth) {
      await loadByQuery(`?start_month=${encodeURIComponent(rangeStartMonth)}&end_month=${encodeURIComponent(rangeEndMonth)}`);
    } else {
      await loadByQuery('');
    }
  }

  async function loadMonth(month) {
    currentMonth = month;
    const mEl = q('#c-month');
    if (mEl) mEl.value = month;
    await loadByQuery(month ? `?month=${encodeURIComponent(month)}` : '');
  }

  q('#c-view-list')?.addEventListener('click', async () => {
    viewMode = 'list';
    syncToolbarVisibility();
    await loadListRange();
  });

  q('#c-view-cal')?.addEventListener('click', async () => {
    viewMode = 'calendar';
    syncToolbarVisibility();
    await loadMonth(currentMonth || thisMonth);
  });

  q('#c-range-query')?.addEventListener('click', async () => {
    rangeStartMonth = q('#c-start-month')?.value || thisMonth;
    rangeEndMonth = q('#c-end-month')?.value || shiftMonthStr(thisMonth, 2);
    await loadListRange();
  });

  q('#c-all-btn')?.addEventListener('click', async () => {
    rangeStartMonth = '';
    rangeEndMonth = '';
    const sEl = q('#c-start-month');
    const eEl = q('#c-end-month');
    if (sEl) sEl.value = '';
    if (eEl) eEl.value = '';
    await loadByQuery('');
  });

  q('#c-prev-month')?.addEventListener('click', () => loadMonth(shiftMonthStr(currentMonth, -1)));
  q('#c-next-month')?.addEventListener('click', () => loadMonth(shiftMonthStr(currentMonth, 1)));
  q('#c-month')?.addEventListener('change', (e) => loadMonth(e.target.value));
  q('#c-clear-date')?.addEventListener('click', () => {
    selectedDate = '';
    draw();
  });

  q('#c-new-btn')?.addEventListener('click', () => {
    openAdmin?.(renderAdminQrPage, { mode: 'new', course: null, refreshDisplay });
  });

  q('#c-kw')?.addEventListener('input', draw);
  q('#c-tracked')?.addEventListener('change', draw);

  await loadListRange();

  return () => {
    renderSeq += 1;
    stopCamera();
  };
}
