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
    const note = rec.review_note ? `：${esc(rec.review_note)}` : '';
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#fee2e2; color:#991b1b;">未核准（${typeLabel}）${note}</span>`;
  }
  if (c.need_checkout && !rec.checkout_time) {
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#e0f2fe; color:#0369a1;">已簽到・待簽退（${typeLabel}）</span>`;
  }
  const note = rec.review_note ? `（${esc(rec.review_note)}）` : '';
  return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#dcfce7; color:#166534;">已打卡（${typeLabel}）${note}</span>`;
}

function getCourseLinks(c) {
  if (!c?.extra_links_json) return [];
  try {
    const parsed = JSON.parse(c.extra_links_json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        title: String(item?.title ?? item?.label ?? '連結').trim() || '連結',
        url: String(item?.url ?? '').trim()
      }))
      .filter((x) => x.url);
  } catch {
    return [];
  }
}

function renderCourseLinkButtons(c) {
  return getCourseLinks(c)
    .map((item) => `<a href="${esc(resolveFileUrl(item.url))}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary" data-stop="1">${esc(item.title)}</a>`)
    .join('');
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
  let gcalEvents = [];
  const allowEdit = Boolean(!mobile && (canMaintain || hasEduOrAdminRole(realUser) || hasEduOrAdminRole(user)));

  let renderSeq = 0;
  let submittingCheckin = false;

  const q = (sel) => container.querySelector(sel);

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <h2 style="margin:0;">課程行事曆</h2>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${allowEdit ? `<button type="button" id="c-new-btn" class="btn btn-sm desktop-only">＋ 新增課程</button>` : ''}
          <button type="button" id="c-view-list" class="btn btn-sm">課程清單</button>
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
        <input id="c-kw" type="text" placeholder="搜尋課名、講師、地點、事件、日曆名稱..." style="flex:1; min-width:150px;" />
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
        <div id="cm-checkin-area" style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border); display:flex; flex-direction:column; gap:8px;"></div>
        <div id="cm-resource-area" style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border); display:flex; flex-direction:column; gap:8px;"></div>
        <div id="cm-admin-area" style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border); display:flex; gap:8px; flex-wrap:wrap;"></div>
      </div>
    </div>
  `;

  const modalEl = q('#c-modal');
  const closeModal = () => modalEl?.classList.add('hidden');

  q('#cm-close')?.addEventListener('click', closeModal);
  modalEl?.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  async function deleteCourse(courseId, courseName = '') {
    const label = courseName ? `「${courseName}」` : '此課程';
    if (!confirm(`確定要刪除${label}嗎？\n\n刪除後將一併清除後台所有關聯資料（含簽到紀錄、現場 QR Code、追蹤清單），且無法復原！`)) return;
    const res = await apiFetch(`/api/admin/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });
    if (!res.ok) {
      alert(res.data?.error || '刪除失敗');
      return;
    }
    const delCount = Number(res.data?.deleted_records_count || 0);
    alert(`已刪除課程，並同步清除 ${delCount} 筆關聯簽到紀錄`);
    allCourses = [];
    if (typeof refreshDisplay === 'function') await refreshDisplay();
  }

  async function openAttendanceListModal(course, initialTab = 'attended') {
    document.getElementById('att-list-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'att-list-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1002; display:flex; align-items:center; justify-content:center; padding:12px;';
    document.body.appendChild(modal);

    let activeTab = initialTab === 'pending' ? 'review' : initialTab;
    let data = { attended: [], review_list: [], unattended: [] };

    const loadAttData = async () => {
      modal.innerHTML = `<div class="card" style="max-width:680px; width:100%; margin:0;">載入名單中...</div>`;
      const res = await apiFetch(`/api/admin/course-attendance/${encodeURIComponent(course.course_id)}?_t=${Date.now()}`);
      if (!res.ok) {
        modal.innerHTML = `
          <div class="card" style="max-width:520px; width:100%; margin:0;">
            <div class="msg err">${esc(res.data?.error || '讀取名單失敗')}</div>
            <div style="margin-top:12px; text-align:right;"><button type="button" id="alm-close" class="btn btn-sm btn-secondary">關閉</button></div>
          </div>
        `;
        modal.querySelector('#alm-close')?.addEventListener('click', () => modal.remove());
        return;
      }
      data = {
        attended: res.data.attended || [],
        review_list: res.data.review_list || [],
        unattended: res.data.unattended || []
      };
      drawAttModal();
    };

    const drawAttModal = () => {
      const renderRows = () => {
        if (activeTab === 'attended') {
          if (!data.attended.length) return '<p style="color:var(--muted); margin:12px 0;">目前無已簽到人員</p>';
          return `
            <div class="table-scroll">
              <table>
                <thead><tr><th>員編</th><th>姓名</th><th>單位</th><th>方式</th><th>簽到時間</th></tr></thead>
                <tbody>
                  ${data.attended.map((r) => `
                    <tr>
                      <td>${esc(r.user_id)}</td>
                      <td>${esc(r.user_name)}</td>
                      <td>${esc(r.department || '-')}</td>
                      <td>${esc(r.checkin_type === 'onsite' ? '現場' : (r.checkin_type === 'duty_remote' ? '值班' : '遠端'))}</td>
                      <td>${esc(r.checkin_time || '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }

        if (activeTab === 'unattended') {
          if (!data.unattended.length) return '<p style="color:var(--muted); margin:12px 0;">所有應到人員皆已處理</p>';
          return `
            <div class="table-scroll">
              <table>
                <thead><tr><th>員編</th><th>姓名</th><th>單位</th><th>學生身分</th><th>教師身分</th></tr></thead>
                <tbody>
                  ${data.unattended.map((u) => `
                    <tr>
                      <td>${esc(u.user_id)}</td>
                      <td>${esc(u.user_name)}</td>
                      <td>${esc(u.department || '-')}</td>
                      <td>${esc(u.student_role || '-')}</td>
                      <td>${esc(u.teacher_role || '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }

        if (!data.review_list.length) return '<p style="color:var(--muted); margin:12px 0;">目前無審核清單紀錄</p>';
        return data.review_list.map((r) => {
          const isApproved = r.review_status === 'approved';
          const isRejected = r.review_status === 'rejected';
          const statusBadge = isApproved
            ? `<span style="padding:2px 8px; border-radius:999px; font-size:0.76rem; font-weight:700; background:#dcfce7; color:#166534;">已核准</span>`
            : (isRejected
              ? `<span style="padding:2px 8px; border-radius:999px; font-size:0.76rem; font-weight:700; background:#fee2e2; color:#991b1b;">未核准</span>`
              : `<span style="padding:2px 8px; border-radius:999px; font-size:0.76rem; font-weight:700; background:#fef3c7; color:#92400e;">待審核</span>`);

          return `
            <div data-rec-card="${esc(r.record_id)}" style="border:1px solid var(--border); border-radius:8px; padding:10px; margin-top:8px; background:#fff; display:flex; flex-direction:column; gap:8px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <div>
                  ${statusBadge}
                  <strong style="margin-left:6px;">${esc(r.user_name)}（${esc(r.user_id)}）</strong>｜${esc(r.department || '-')}｜${esc(r.checkin_type === 'duty_remote' ? '值班打卡' : '遠端打卡')}
                </div>
                <span style="font-size:0.78rem; color:var(--muted);">${esc(r.checkin_time || '')}</span>
              </div>
              <input type="text" class="alm-note-input" placeholder="審核理由備註（note）" value="${esc(r.review_note || '')}" />
              <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
                <button type="button" class="btn btn-sm ${isApproved ? 'btn-success' : 'btn-secondary'} alm-decide-btn" data-id="${esc(r.record_id)}" data-decision="approved">核准</button>
                <button type="button" class="btn btn-sm ${isRejected ? 'btn-danger' : 'btn-secondary'} alm-decide-btn" data-id="${esc(r.record_id)}" data-decision="rejected">未核准</button>
                ${(isApproved || isRejected)
                  ? `<button type="button" class="btn btn-sm alm-decide-btn" data-id="${esc(r.record_id)}" data-decision="${esc(r.review_status)}">僅儲存備註</button>`
                  : ''}
              </div>
            </div>
          `;
        }).join('');
      };

      modal.innerHTML = `
        <div class="card" style="max-width:720px; width:100%; max-height:90vh; overflow-y:auto; margin:0;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:10px;">
            <div>
              <h3 style="margin:0 0 2px;">${esc(course.course_name)}</h3>
              <div style="font-size:0.82rem; color:var(--muted);">${esc(course.course_date)} ${esc(course.start_time || '')}-${esc(course.end_time || '')}</div>
            </div>
            <button type="button" id="alm-close" class="btn btn-sm btn-secondary">關閉</button>
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <button type="button" class="btn btn-sm ${activeTab === 'attended' ? '' : 'btn-secondary'} alm-tab" data-tab="attended">已簽到（${data.attended.length}）</button>
            <button type="button" class="btn btn-sm ${activeTab === 'unattended' ? '' : 'btn-secondary'} alm-tab" data-tab="unattended">未簽到（${data.unattended.length}）</button>
            <button type="button" class="btn btn-sm ${activeTab === 'review' ? '' : 'btn-secondary'} alm-tab" data-tab="review">審核清單（${data.review_list.length}）</button>
          </div>

          <div>${renderRows()}</div>
        </div>
      `;

      modal.querySelector('#alm-close')?.addEventListener('click', () => modal.remove());
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
      });

      modal.querySelectorAll('.alm-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.dataset.tab;
          drawAttModal();
        });
      });

      modal.querySelectorAll('.alm-decide-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const recId = btn.dataset.id;
          const decision = btn.dataset.decision;
          const cardEl = btn.closest('[data-rec-card]');
          const noteVal = (cardEl?.querySelector('.alm-note-input')?.value || '').trim();

          const res = await apiFetch('/api/admin/remote-reviews/decide', {
            method: 'POST',
            body: JSON.stringify({ record_id: recId, decision, review_note: noteVal })
          });

          if (!res.ok) {
            alert(res.data?.error || '儲存失敗');
            return;
          }

          await loadAttData();
          if (typeof refreshDisplay === 'function') await refreshDisplay();
        });
      });
    };

    await loadAttData();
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

  function openCourseModal(c) {
    const titleEl = q('#cm-title');
    const bodyEl = q('#cm-body');
    const checkinAreaEl = q('#cm-checkin-area');
    const resourceAreaEl = q('#cm-resource-area');
    const adminAreaEl = q('#cm-admin-area');
    if (!titleEl || !bodyEl || !checkinAreaEl || !resourceAreaEl || !adminAreaEl || !modalEl) return;

    titleEl.textContent = c.course_name || '課程詳情';
    const windowText = (c.checkin_start || c.checkin_end)
      ? `｜簽到：${esc(c.checkin_start || c.start_time || '')} - ${esc(c.checkin_end || c.end_time || '')}`
      : '';

    bodyEl.innerHTML = `
      <div style="margin-bottom:6px;"><strong>狀態：</strong>${renderCheckinStatusBadge(c)}</div>
      <div><strong>時間：</strong>${esc(c.course_date || '-')} ${esc(c.start_time || '')} - ${esc(c.end_time || '')}（${esc(c.duration_minutes || 0)} 分鐘）${windowText}</div>
      <div><strong>講師：</strong>${esc(c.instructor || '未定')}</div>
      <div><strong>地點：</strong>${esc(c.location_name || c.location_code || '未定')}</div>
      <div><strong>課程類別：</strong>${esc(c.category_name || c.course_category || '未分類')}｜<strong>積點類別：</strong>${esc(c.credit_name || c.credit_code || '無')}｜<strong>訓練類別：</strong>${esc(c.train_name || c.train_code || '無')}</div>
      ${c.description ? `<div style="margin-top:10px; background:#f8fafc; padding:10px; border-radius:8px; white-space:pre-line;">${esc(c.description)}</div>` : ''}
      ${c.note ? `<div style="margin-top:8px; color:var(--muted); font-size:0.86rem;">備註：${esc(c.note)}</div>` : ''}
    `;

    // 1. 打卡操作區（不含相機掃描）
    checkinAreaEl.innerHTML = `
      <div style="font-size:0.82rem; font-weight:700; color:var(--muted);">打卡方式</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" id="cm-duty-btn" class="btn btn-sm btn-secondary">值班打卡</button>
        ${c.allow_remote ? `<button type="button" id="cm-remote-btn" class="btn btn-sm btn-secondary">遠端打卡</button>` : ''}
      </div>
      <div id="cm-checkin-msg" class="msg" style="margin:0;"></div>
    `;

    // 2. 追蹤與課程連結區
    const linkBtns = renderCourseLinkButtons(c);
    resourceAreaEl.innerHTML = `
      <div style="font-size:0.82rem; font-weight:700; color:var(--muted);">追蹤與教材連結</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" id="cm-bm-btn" class="btn btn-sm ${c.is_bookmarked ? 'btn-success' : 'btn-secondary'}">
          ${c.is_bookmarked ? '★ 已追蹤' : '☆ 追蹤'}
        </button>
        ${linkBtns}
      </div>
    `;

    // 3. 管理員操作區
    if (allowEdit) {
      adminAreaEl.classList.remove('hidden');
      adminAreaEl.innerHTML = `
        <span style="width:100%; font-size:0.82rem; font-weight:700; color:var(--muted);">課程管理</span>
        <button type="button" id="cm-edit-btn" class="btn btn-sm btn-secondary desktop-only">編輯課程</button>
        <button type="button" id="cm-del-btn" class="btn btn-sm btn-danger desktop-only">刪除課程</button>
      `;
    } else {
      adminAreaEl.classList.add('hidden');
      adminAreaEl.innerHTML = '';
    }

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
      await deleteCourse(c.course_id, c.course_name);
    });

    modalEl.classList.remove('hidden');
  }

  function openGoogleEventModal(ev) {
    const titleEl = q('#cm-title');
    const bodyEl = q('#cm-body');
    const checkinAreaEl = q('#cm-checkin-area');
    const resourceAreaEl = q('#cm-resource-area');
    const adminAreaEl = q('#cm-admin-area');
    if (!titleEl || !bodyEl || !checkinAreaEl || !resourceAreaEl || !adminAreaEl || !modalEl) return;

    titleEl.textContent = ev.title || 'Google 行事曆事件';
    bodyEl.innerHTML = `
      <div style="margin-bottom:6px;">
        <span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; background:#e0f2fe; color:#0369a1;">
          ${esc(ev.calendar_label || 'Google 行事曆事件')}
        </span>
      </div>
      <div><strong>時間：</strong>${esc(ev.event_date || '-')} ${esc(ev.start_time || '')}${ev.end_time ? ` - ${esc(ev.end_time)}` : ''}</div>
      ${ev.location ? `<div><strong>地點：</strong>${esc(ev.location)}</div>` : ''}
      ${ev.description ? `<div style="margin-top:10px; background:#f8fafc; padding:10px; border-radius:8px; white-space:pre-line;">${esc(ev.description)}</div>` : ''}
    `;

    checkinAreaEl.innerHTML = '';
    resourceAreaEl.innerHTML = ev.html_link
      ? `<a href="${esc(ev.html_link)}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">於 Google 行事曆開啟</a>`
      : '';
    adminAreaEl.classList.add('hidden');
    adminAreaEl.innerHTML = '';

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

  function getFilteredGoogleEvents() {
    const onlyTracked = Boolean(q('#c-tracked')?.checked);
    if (onlyTracked) return [];
    const kw = (q('#c-kw')?.value || '').trim().toLowerCase();
    return gcalEvents
      .filter((ev) => {
        if (selectedDate && ev.event_date !== selectedDate) return false;
        if (kw) {
          const hay = `${ev.title || ''} ${ev.location || ''} ${ev.description || ''} ${ev.calendar_label || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => `${a.event_date || ''} ${a.start_time || ''}`.localeCompare(`${b.event_date || ''} ${b.start_time || ''}`));
  }

  function renderGoogleCalendarGrid(eventsList) {
    if (!currentMonth) {
      return renderGoogleEventList(eventsList);
    }
    const [yStr, mStr] = currentMonth.split('-');
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const firstDay = new Date(year, monthIdx, 1).getDay();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

    const byDate = new Map();
    for (const ev of eventsList) {
      if (!byDate.has(ev.event_date)) byDate.set(ev.event_date, []);
      byDate.get(ev.event_date).push(ev);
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
      const dayEvents = byDate.get(dateStr) || [];
      const isSelected = selectedDate === dateStr;
      cells.push(`
        <div data-cal-date="${dateStr}" style="border:1px solid ${isSelected ? 'var(--primary)' : 'var(--border)'}; background:${isSelected ? '#f0f9ff' : '#fff'}; border-radius:8px; min-height:74px; padding:5px; cursor:pointer;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
            <span style="font-weight:700; font-size:0.84rem;">${day}</span>
            ${dayEvents.length ? `<span style="font-size:0.72rem; background:#e0f2fe; color:var(--primary-dark); padding:1px 5px; border-radius:999px;">${dayEvents.length} 則</span>` : ''}
          </div>
          <div style="display:flex; flex-direction:column; gap:2px;">
            ${dayEvents.slice(0, 3).map((ev) => `
              <button type="button" data-open-gev="${esc(ev.event_id)}" title="${esc(ev.calendar_label || '')}" style="text-align:left; border:none; background:#e0f2fe; color:#0369a1; border-radius:5px; padding:3px 5px; font-size:0.74rem; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                ${esc(ev.start_time || '')} ${esc(ev.title)}
              </button>
            `).join('')}
            ${dayEvents.length > 3 ? `<div style="font-size:0.72rem; color:var(--muted);">+${dayEvents.length - 3}</div>` : ''}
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
      ${selectedDate ? `<div style="margin-top:14px;"><h3 style="margin:0 0 8px;">${esc(selectedDate)}</h3>${renderGoogleEventList(eventsList)}</div>` : ''}
    `;
  }

  function renderGoogleEventList(eventsList) {
    if (!eventsList.length) {
      return '<p style="color:var(--muted); text-align:center; padding:20px;">此期間無 Google 行事曆事件</p>';
    }
    return eventsList.map((ev) => `
      <div data-open-gev="${esc(ev.event_id)}" style="border:1px solid var(--border); border-radius:10px; padding:10px 14px; margin-bottom:8px; background:#fff; cursor:pointer; display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; align-items:center;">
        <div>
          <div style="font-size:0.8rem; color:var(--muted);">${esc(ev.event_date || '')} ${esc(ev.start_time || '')}${ev.end_time ? ` - ${esc(ev.end_time)}` : ''}</div>
          <div style="font-weight:700; font-size:0.98rem;">${esc(ev.title)}</div>
          ${ev.location ? `<div style="font-size:0.82rem; color:var(--muted);">${esc(ev.location)}</div>` : ''}
        </div>
        <span style="padding:2px 8px; border-radius:999px; font-size:0.76rem; font-weight:700; background:#e0f2fe; color:#0369a1;">${esc(ev.calendar_label || 'Google 事件')}</span>
      </div>
    `).join('');
  }

  function renderCombinedListView(coursesList, eventsList) {
    const merged = [
      ...coursesList.map((c) => ({
        kind: 'course',
        sortKey: `${c.course_date || ''} ${c.start_time || ''}`,
        data: c
      })),
      ...eventsList.map((ev) => ({
        kind: 'gcal',
        sortKey: `${ev.event_date || ''} ${ev.start_time || ''}`,
        data: ev
      }))
    ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    if (!merged.length) {
      return '<p style="color:var(--muted); text-align:center; padding:20px;">無符合條件的課程或事件</p>';
    }

    return merged.map((entry) => {
      if (entry.kind === 'gcal') {
        const ev = entry.data;
        return `
          <div data-open-gev="${esc(ev.event_id)}" style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#f8fafc; cursor:pointer; display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center;">
            <div>
              <div style="display:flex; align-items:center; gap:8px; font-size:0.82rem; color:var(--muted); flex-wrap:wrap;">
                <span>${esc(ev.event_date || '')} ${esc(ev.start_time || '')}${ev.end_time ? ` - ${esc(ev.end_time)}` : ''}</span>
                <span style="padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:700; background:#e0f2fe; color:#0369a1;">${esc(ev.calendar_label || 'Google 行事曆事件')}</span>
              </div>
              <div style="font-weight:700; font-size:1rem; margin:3px 0;">${esc(ev.title)}</div>
              ${ev.location ? `<div style="font-size:0.84rem; color:var(--muted);">地點：${esc(ev.location)}</div>` : ''}
            </div>
          </div>
        `;
      }

      const c = entry.data;
      const linkBtns = renderCourseLinkButtons(c);

      if (mobile) {
        return `
          <div data-open-cid="${esc(c.course_id)}" style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#fff; cursor:pointer; display:flex; flex-direction:column; gap:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <span style="font-size:0.82rem; color:var(--muted); font-weight:600;">${esc(c.course_date || '')} ${esc(c.start_time || '')}-${esc(c.end_time || '')}</span>
              ${renderCheckinStatusBadge(c)}
            </div>
            <div style="font-weight:700; font-size:1.02rem; color:var(--text);">${c.is_bookmarked ? '★ ' : ''}${esc(c.course_name)}</div>
            <div style="font-size:0.8rem; color:var(--muted);">
              類別：${esc(c.category_name || c.course_category || '未分類')}｜積點：${esc(c.credit_name || c.credit_code || '無')}｜訓練：${esc(c.train_name || c.train_code || '無')}
            </div>
            ${c.description ? `<div style="font-size:0.82rem; color:var(--text); white-space:pre-line;">${esc(c.description)}</div>` : ''}
            ${linkBtns ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">${linkBtns}</div>` : ''}
          </div>
        `;
      }

      const counts = c.admin_counts;
      return `
        <div style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:flex-start;">
          <div style="flex:1; min-width:260px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:0.84rem; color:var(--muted);">
              <span>${esc(c.course_date || '')} ${esc(c.start_time || '')}-${esc(c.end_time || '')}（${esc(c.duration_minutes || 0)} 分鐘）</span>
              ${renderCheckinStatusBadge(c)}
              ${c.remote_window_open ? '<span style="color:var(--success); font-weight:700;">● 遠端開放中</span>' : ''}
            </div>
            <div style="font-weight:700; font-size:1.03rem; margin:4px 0;">${esc(c.course_name)}</div>
            <div style="font-size:0.84rem; color:var(--muted);">地點：${esc(c.location_name || c.location_code || '未定')}｜講師：${esc(c.instructor || '未定')}</div>
            <div style="font-size:0.84rem; color:var(--muted); margin-top:2px;">
              課程類別：${esc(c.category_name || c.course_category || '未分類')}｜積點類別：${esc(c.credit_name || c.credit_code || '無')}｜訓練類別：${esc(c.train_name || c.train_code || '無')}
            </div>
            ${c.description ? `<div style="font-size:0.84rem; color:var(--text); margin-top:4px; white-space:pre-line;">${esc(c.description)}</div>` : ''}
            ${linkBtns ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">${linkBtns}</div>` : ''}
            ${allowEdit && counts ? `
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
                <button type="button" class="btn btn-sm btn-secondary desktop-only" data-att-cid="${esc(c.course_id)}" data-att-tab="attended">已簽到 ${counts.attended}</button>
                <button type="button" class="btn btn-sm btn-secondary desktop-only" data-att-cid="${esc(c.course_id)}" data-att-tab="unattended">未簽到 ${counts.unattended}</button>
                <button type="button" class="btn btn-sm ${counts.pending > 0 ? '' : 'btn-secondary'} desktop-only" data-att-cid="${esc(c.course_id)}" data-att-tab="review">審核清單 ${counts.reviewTotal ?? counts.pending ?? 0}</button>
              </div>
            ` : ''}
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
      `;
    }).join('');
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

    const coursesList = getFilteredCourses();
    const eventsList = getFilteredGoogleEvents();
    const mainEl = q('#c-main');
    if (!mainEl) return;

    mainEl.innerHTML = viewMode === 'calendar'
      ? renderGoogleCalendarGrid(eventsList)
      : renderCombinedListView(coursesList, eventsList);

    mainEl.querySelectorAll('[data-stop="1"]').forEach((el) => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });

    mainEl.querySelectorAll('[data-open-cid]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = allCourses.find((x) => x.course_id === el.dataset.openCid);
        if (item) openCourseModal(item);
      });
    });

    mainEl.querySelectorAll('[data-open-gev]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const ev = gcalEvents.find((x) => x.event_id === el.dataset.openGev);
        if (ev) openGoogleEventModal(ev);
      });
    });

    mainEl.querySelectorAll('[data-att-cid]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = allCourses.find((x) => x.course_id === btn.dataset.attCid);
        if (item) openAttendanceListModal(item, btn.dataset.attTab || 'attended');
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
      btn.addEventListener('click', () => {
        const item = allCourses.find((x) => x.course_id === btn.dataset.delC);
        deleteCourse(btn.dataset.delC, item?.course_name || '');
      });
    });
  }

  async function loadByQuery(queryStr) {
    const mySeq = ++renderSeq;
    selectedDate = '';
    const mainEl = q('#c-main');
    if (mainEl) mainEl.innerHTML = '載入中...';

    const sep = queryStr.includes('?') ? '&' : '?';
    const [cRes, evRes] = await Promise.all([
      apiFetch(`/api/courses${queryStr}${sep}_t=${Date.now()}`),
      apiFetch(`/api/calendar-events${queryStr}${sep}_t=${Date.now()}`)
    ]);

    if (mySeq !== renderSeq) return;

    const latestMain = q('#c-main');
    if (!latestMain) return;
    if (!cRes.ok) {
      latestMain.innerHTML = `<p class="msg err">${esc(cRes.data?.error || '載入課程失敗')}</p>`;
      return;
    }
    allCourses = cRes.data.courses || [];
    gcalEvents = evRes.ok && Array.isArray(evRes.data?.events) ? evRes.data.events : [];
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
  };
}
