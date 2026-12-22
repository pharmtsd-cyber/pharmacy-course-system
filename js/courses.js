import { apiFetch } from './api.js';
import { API_BASE } from './config.js';
import { renderAdminQrPage } from './admin-qr.js';

function resolveFileUrl(key) {
  if (!key) return '';
  if (/^https?:\/\//i.test(key)) return key;
  return `${API_BASE}/api/files/${encodeURIComponent(key)}`;
}

export async function renderCoursesPage(container, { canMaintain, openAdmin, refreshDisplay, navigate }) {
  const now = new Date();
  let currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let viewMode = 'calendar';
  let selectedDate = '';
  let allCourses = [];
  const allowEdit = Boolean(canMaintain);

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <h2 style="margin:0;">課程行事曆與清單</h2>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${allowEdit ? `<button type="button" id="c-new-btn" class="btn btn-sm desktop-only">＋ 新增課程</button>` : ''}
          <button type="button" id="c-view-cal" class="btn btn-sm">月曆格子</button>
          <button type="button" id="c-view-list" class="btn btn-sm btn-secondary">課程列表</button>
        </div>
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:14px;">
        <input id="c-month" type="month" value="${currentMonth}" style="width:auto;" />
        <button type="button" id="c-all-btn" class="btn btn-sm btn-secondary">全部課程</button>
        <input id="c-kw" type="text" placeholder="搜尋課名、講師、地點..." style="width:210px;" />
        <label style="display:flex; align-items:center; gap:5px; margin:0; font-size:0.9rem;">
          <input id="c-tracked" type="checkbox" style="width:auto;" /> 只看追蹤
        </label>
        <button type="button" id="c-clear-date" class="btn btn-sm btn-secondary hidden">清除日期篩選</button>
      </div>

      <div id="c-main">載入中...</div>
    </section>

    <div id="c-modal" class="hidden" style="position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:999; display:flex; align-items:center; justify-content:center; padding:14px;">
      <div class="card" style="max-width:560px; width:100%; max-height:88vh; overflow-y:auto; margin:0;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
          <h3 id="cm-title" style="margin:0;"></h3>
          <button type="button" id="cm-close" class="btn btn-sm btn-secondary">關閉</button>
        </div>
        <div id="cm-body" style="margin-top:12px; font-size:0.92rem; line-height:1.6;"></div>
        <div id="cm-actions" style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap;"></div>
      </div>
    </div>
  `;

  const modalEl = document.getElementById('c-modal');
  document.getElementById('cm-close').addEventListener('click', () => modalEl.classList.add('hidden'));
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) modalEl.classList.add('hidden');
  });

  async function deleteCourse(courseId) {
    if (!confirm('確定刪除此課程？（將同步刪除該課程相關簽到紀錄）')) return;
    const res = await apiFetch(`/api/admin/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });
    if (!res.ok) {
      alert(res.data?.error || '刪除失敗');
      return;
    }
    if (typeof refreshDisplay === 'function') await refreshDisplay();
  }

  function openCourseModal(c) {
    document.getElementById('cm-title').textContent = c.course_name || '課程詳情';
    const links = [];
    if (c.attachment_url) {
      links.push(`<a href="${resolveFileUrl(c.attachment_url)}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">課程附件／講義</a>`);
    }
    if (c.survey_url) {
      links.push(`<a href="${c.survey_url}" target="_blank" rel="noopener" class="btn btn-sm btn-secondary">課後問卷</a>`);
    }

    document.getElementById('cm-body').innerHTML = `
      <div><strong>日期時間：</strong>${c.course_date || '-'} ${c.start_time || ''} - ${c.end_time || ''}（${c.duration_minutes || 0} 分鐘）</div>
      <div><strong>授課講師：</strong>${c.instructor || '未定'}</div>
      <div><strong>上課地點：</strong>${c.location_name || c.location_code || '未定'}</div>
      <div><strong>課程類別：</strong>${c.category_name || c.course_category || '未分類'}｜<strong>積點：</strong>${c.credit_name || c.credit_code || '無'}</div>
      <div><strong>簽到方式：</strong>${c.allow_remote ? (c.remote_window_open ? '定位打卡 ＋ 遠端打卡開放中' : '定位打卡 ＋ 遠端打卡') : '定位打卡'}${c.need_checkout ? '｜需簽退' : ''}</div>
      ${c.description ? `<div style="margin-top:10px; background:#f8fafc; padding:10px; border-radius:8px; white-space:pre-line;">${c.description}</div>` : ''}
      ${c.note ? `<div style="margin-top:8px; color:var(--muted); font-size:0.86rem;">備註：${c.note}</div>` : ''}
    `;

    document.getElementById('cm-actions').innerHTML = `
      <button type="button" id="cm-bm-btn" class="btn btn-sm ${c.is_bookmarked ? 'btn-success' : 'btn-secondary'}">
        ${c.is_bookmarked ? '★ 已追蹤' : '☆ 加入追蹤'}
      </button>
      <button type="button" id="cm-checkin-btn" class="btn btn-sm">前往簽到</button>
      ${allowEdit ? `<button type="button" id="cm-edit-btn" class="btn btn-sm btn-secondary desktop-only">編輯課程</button>` : ''}
      ${allowEdit ? `<button type="button" id="cm-del-btn" class="btn btn-sm btn-danger desktop-only">刪除課程</button>` : ''}
      ${links.join('')}
    `;

    document.getElementById('cm-bm-btn').addEventListener('click', async () => {
      const ok = await toggleBookmark(c.course_id);
      if (ok) openCourseModal(allCourses.find((x) => x.course_id === c.course_id) || c);
    });

    document.getElementById('cm-checkin-btn').addEventListener('click', () => {
      modalEl.classList.add('hidden');
      location.hash = 'checkin';
      navigate('checkin');
    });

    document.getElementById('cm-edit-btn')?.addEventListener('click', () => {
      modalEl.classList.add('hidden');
      openAdmin(renderAdminQrPage, { mode: 'edit', course: c, refreshDisplay });
    });

    document.getElementById('cm-del-btn')?.addEventListener('click', async () => {
      modalEl.classList.add('hidden');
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
    const onlyTracked = document.getElementById('c-tracked').checked;
    const kw = document.getElementById('c-kw').value.trim().toLowerCase();
    return allCourses.filter((c) => {
      if (selectedDate && c.course_date !== selectedDate) return false;
      if (onlyTracked && !c.is_bookmarked) return false;
      if (kw) {
        const hay = `${c.course_name || ''} ${c.instructor || ''} ${c.location_name || ''} ${c.location_code || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }

  function renderCalendarGrid(list) {
    if (!currentMonth) {
      return `<p style="color:var(--muted);">目前顯示「全部課程」，請選擇特定月份以檢視月曆格子，或切換至「課程列表」。</p>${renderListView(list)}`;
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
      .map((w) => `<div style="text-align:center; font-weight:700; font-size:0.84rem; color:var(--muted); padding:6px;">${w}</div>`)
      .join('');

    const cells = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push(`<div style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; min-height:92px;"></div>`);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${yStr}-${mStr}-${String(day).padStart(2, '0')}`;
      const dayCourses = byDate.get(dateStr) || [];
      const isSelected = selectedDate === dateStr;
      cells.push(`
        <div data-cal-date="${dateStr}" style="border:1px solid ${isSelected ? 'var(--primary)' : 'var(--border)'}; background:${isSelected ? '#f0f9ff' : '#fff'}; border-radius:8px; min-height:92px; padding:6px; cursor:pointer;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <span style="font-weight:700; font-size:0.86rem;">${day}</span>
            ${dayCourses.length ? `<span style="font-size:0.74rem; background:#e0f2fe; color:var(--primary-dark); padding:1px 6px; border-radius:999px;">${dayCourses.length} 堂</span>` : ''}
          </div>
          <div style="display:flex; flex-direction:column; gap:3px;">
            ${dayCourses.slice(0, 3).map((c) => `
              <button type="button" data-open-cid="${c.course_id}" style="text-align:left; border:none; background:#f1f5f9; color:var(--text); border-radius:5px; padding:3px 6px; font-size:0.76rem; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                ${c.is_bookmarked ? '★ ' : ''}${c.start_time || ''} ${c.course_name}
              </button>
            `).join('')}
            ${dayCourses.length > 3 ? `<div style="font-size:0.74rem; color:var(--muted);">+${dayCourses.length - 3} 更多</div>` : ''}
          </div>
        </div>
      `);
    }

    return `
      <div style="display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); gap:6px;">
        ${weekHeaders}
        ${cells.join('')}
      </div>
      ${selectedDate ? `<div style="margin-top:14px;"><h3 style="margin:0 0 8px;">${selectedDate} 課程明細</h3>${renderListView(list)}</div>` : ''}
    `;
  }

  function renderListView(list) {
    if (!list.length) {
      return '<p style="color:var(--muted); text-align:center; padding:20px;">目前沒有符合條件的課程</p>';
    }
    return list.map((c) => `
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:center;">
        <div>
          <div style="font-size:0.84rem; color:var(--muted);">
            ${c.course_date || ''} ${c.start_time || ''}-${c.end_time || ''}（${c.duration_minutes || 0} 分鐘）
            ${c.remote_window_open ? '<span style="color:var(--success); font-weight:700; margin-left:6px;">● 遠端打卡開放中</span>' : ''}
          </div>
          <div style="font-weight:700; font-size:1.03rem; margin:2px 0;">${c.course_name}</div>
          <div style="font-size:0.86rem; color:var(--muted);">地點：${c.location_name || c.location_code || '未定'}｜講師：${c.instructor || '未定'}</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-secondary" data-open-cid="${c.course_id}">詳情</button>
          <button type="button" class="btn btn-sm ${c.is_bookmarked ? 'btn-success' : 'btn-secondary'}" data-bm="${c.course_id}">
            ${c.is_bookmarked ? '★ 已追蹤' : '☆ 追蹤'}
          </button>
          <button type="button" class="btn btn-sm" data-go-checkin="1">前往簽到</button>
          ${allowEdit ? `<button type="button" class="btn btn-sm btn-secondary desktop-only" data-edit-c="${c.course_id}">編輯</button>` : ''}
          ${allowEdit ? `<button type="button" class="btn btn-sm btn-danger desktop-only" data-del-c="${c.course_id}">刪除</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  function draw() {
    const clearBtn = document.getElementById('c-clear-date');
    if (clearBtn) clearBtn.classList.toggle('hidden', !selectedDate);

    const list = getFilteredCourses();
    const mainEl = document.getElementById('c-main');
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

    mainEl.querySelectorAll('[data-go-checkin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        location.hash = 'checkin';
        navigate('checkin');
      });
    });

    mainEl.querySelectorAll('[data-edit-c]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = allCourses.find((x) => x.course_id === btn.dataset.editC);
        if (item) openAdmin(renderAdminQrPage, { mode: 'edit', course: item, refreshDisplay });
      });
    });

    mainEl.querySelectorAll('[data-del-c]').forEach((btn) => {
      btn.addEventListener('click', () => deleteCourse(btn.dataset.delC));
    });
  }

  async function load(month = '') {
    currentMonth = month;
    selectedDate = '';
    document.getElementById('c-main').innerHTML = '載入中...';
    const q = month ? `?month=${encodeURIComponent(month)}` : '';
    const res = await apiFetch(`/api/courses${q}`);
    if (!res.ok) {
      document.getElementById('c-main').innerHTML = `<p class="msg err">${res.data?.error || '載入課程失敗'}</p>`;
      return;
    }
    allCourses = res.data.courses || [];
    draw();
  }

  document.getElementById('c-new-btn')?.addEventListener('click', () => {
    openAdmin(renderAdminQrPage, { mode: 'new', course: null, refreshDisplay });
  });

  document.getElementById('c-view-cal').addEventListener('click', () => {
    viewMode = 'calendar';
    document.getElementById('c-view-cal').className = 'btn btn-sm';
    document.getElementById('c-view-list').className = 'btn btn-sm btn-secondary';
    draw();
  });

  document.getElementById('c-view-list').addEventListener('click', () => {
    viewMode = 'list';
    document.getElementById('c-view-list').className = 'btn btn-sm';
    document.getElementById('c-view-cal').className = 'btn btn-sm btn-secondary';
    draw();
  });

  document.getElementById('c-month').addEventListener('change', (e) => load(e.target.value));
  document.getElementById('c-all-btn').addEventListener('click', () => {
    document.getElementById('c-month').value = '';
    load('');
  });
  document.getElementById('c-clear-date').addEventListener('click', () => {
    selectedDate = '';
    draw();
  });
  document.getElementById('c-kw').addEventListener('input', draw);
  document.getElementById('c-tracked').addEventListener('change', draw);

  await load(currentMonth);
}
