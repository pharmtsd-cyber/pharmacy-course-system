import { apiFetch, getUser, renderLayout } from './api.js';

let allCourses = [];
let currentView = 'list';

function currentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

async function loadCourses(month = '') {
  const q = month ? `?month=${encodeURIComponent(month)}` : '';
  const res = await apiFetch(`/api/courses${q}`);
  if (!res.ok) {
    document.getElementById('course-list-view').innerHTML = `<p class="msg err">${res.data.error || '載入失敗'}</p>`;
    return;
  }
  allCourses = res.data.courses || [];
  renderView();
}

function getFiltered() {
  const onlyTracked = document.getElementById('only-tracked').checked;
  const kw = document.getElementById('keyword-input').value.trim().toLowerCase();
  return allCourses.filter((c) => {
    if (onlyTracked && !c.is_bookmarked) return false;
    if (kw) {
      const hay = `${c.course_name || ''} ${c.instructor || ''} ${c.location_name || ''}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function renderView() {
  const list = getFiltered();
  const listEl = document.getElementById('course-list-view');
  const calEl = document.getElementById('course-cal-view');

  if (currentView === 'list') {
    listEl.classList.remove('hidden');
    calEl.classList.add('hidden');
    listEl.innerHTML = list.length
      ? list.map((c) => `
          <div style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; margin-bottom:10px; display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <div>
              <div style="font-size:0.84rem; color:var(--muted);">${c.course_date} ${c.start_time}-${c.end_time}（${c.duration_minutes} 分鐘）</div>
              <div style="font-weight:700; font-size:1.05rem; margin:2px 0;">${c.course_name}</div>
              <div style="font-size:0.86rem; color:var(--muted);">地點：${c.location_name || c.location_code || '未定'}｜講師：${c.instructor || '未定'}</div>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <button type="button" class="btn btn-sm ${c.is_bookmarked ? 'btn-success' : 'btn-secondary'}" data-bm="${c.course_id}">
                ${c.is_bookmarked ? '★ 已追蹤' : '☆ 追蹤'}
              </button>
              <a class="btn btn-sm" href="checkin.html?course_id=${encodeURIComponent(c.course_id)}">前往簽到</a>
            </div>
          </div>
        `).join('')
      : '<p style="color:var(--muted); text-align:center; padding:20px;">目前沒有符合條件的課程</p>';

    listEl.querySelectorAll('[data-bm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await apiFetch('/api/bookmarks/toggle', {
          method: 'POST',
          body: JSON.stringify({ course_id: btn.dataset.bm })
        });
        if (res.ok) {
          const item = allCourses.find((x) => x.course_id === btn.dataset.bm);
          if (item) item.is_bookmarked = res.data.bookmarked;
          renderView();
        }
      });
    });
  } else {
    listEl.classList.add('hidden');
    calEl.classList.remove('hidden');
    const mStr = document.getElementById('month-picker').value || currentMonthStr();
    const [y, m] = mStr.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1).getDay();
    const days = new Date(y, m, 0).getDate();
    let cells = Array.from({ length: firstDay }, () => `<div style="min-height:80px; border:1px dashed var(--border); border-radius:8px; background:#f8fafc;"></div>`).join('');
    for (let d = 1; d <= days; d++) {
      const key = `${mStr}-${String(d).padStart(2, '0')}`;
      const evs = list.filter((c) => c.course_date === key).map((c) =>
        `<a href="checkin.html?course_id=${encodeURIComponent(c.course_id)}" style="display:block; font-size:0.75rem; background:#e0f2fe; color:#0369a1; padding:2px 5px; border-radius:4px; margin-top:3px; text-decoration:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.start_time} ${c.course_name}</a>`
      ).join('');
      cells += `<div style="min-height:80px; border:1px solid var(--border); border-radius:8px; padding:6px; background:#fff;"><div style="font-size:0.82rem; font-weight:700; color:var(--muted);">${d}</div>${evs}</div>`;
    }
    calEl.innerHTML = `<div style="display:grid; grid-template-columns:repeat(7,1fr); gap:6px;">${cells}</div>`;
  }
}

document.getElementById('month-picker')?.addEventListener('change', (e) => loadCourses(e.target.value));
document.getElementById('btn-all-courses')?.addEventListener('click', () => {
  document.getElementById('month-picker').value = '';
  loadCourses('');
});
document.getElementById('keyword-input')?.addEventListener('input', renderView);
document.getElementById('only-tracked')?.addEventListener('change', renderView);
document.getElementById('view-list-btn')?.addEventListener('click', () => { currentView = 'list'; renderView(); });
document.getElementById('view-cal-btn')?.addEventListener('click', () => { currentView = 'cal'; renderView(); });

async function init() {
  const user = getUser();
  renderLayout('courses');
  if (!user) {
    document.getElementById('need-login').classList.remove('hidden');
    return;
  }
  document.getElementById('courses-panel').classList.remove('hidden');
  const mp = document.getElementById('month-picker');
  mp.value = currentMonthStr();
  await loadCourses(mp.value);
}

init();
