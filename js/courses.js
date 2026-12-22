import { apiFetch } from './api.js';

export async function renderCoursesPage(container, { navigate }) {
  const now = new Date();
  let currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let allCourses = [];

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:14px;">
        <input id="c-month" type="month" value="${currentMonth}" style="width:auto;" />
        <button type="button" id="c-all-btn" class="btn btn-sm btn-secondary">全部月份</button>
        <input id="c-kw" type="text" placeholder="搜尋課名、講師、地點..." style="width:200px;" />
        <label style="display:flex; align-items:center; gap:4px; margin:0; font-size:0.9rem;">
          <input id="c-tracked" type="checkbox" style="width:auto;" /> 只看追蹤
        </label>
      </div>
      <div id="c-list">載入中...</div>
    </section>
  `;

  async function load(month = '') {
    const q = month ? `?month=${encodeURIComponent(month)}` : '';
    const res = await apiFetch(`/api/courses${q}`);
    if (!res.ok) {
      document.getElementById('c-list').innerHTML = `<p class="msg err">${res.data.error || '載入失敗'}</p>`;
      return;
    }
    allCourses = res.data.courses || [];
    draw();
  }

  function draw() {
    const onlyTracked = document.getElementById('c-tracked').checked;
    const kw = document.getElementById('c-kw').value.trim().toLowerCase();
    const list = allCourses.filter((c) => {
      if (onlyTracked && !c.is_bookmarked) return false;
      if (kw && !`${c.course_name || ''} ${c.instructor || ''} ${c.location_name || ''}`.toLowerCase().includes(kw)) return false;
      return true;
    });

    const el = document.getElementById('c-list');
    el.innerHTML = list.length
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
              <button type="button" class="btn btn-sm" data-go-checkin="1">前往簽到</button>
            </div>
          </div>
        `).join('')
      : '<p style="color:var(--muted); text-align:center; padding:20px;">目前沒有符合條件的課程</p>';

    el.querySelectorAll('[data-bm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await apiFetch('/api/bookmarks/toggle', {
          method: 'POST',
          body: JSON.stringify({ course_id: btn.dataset.bm })
        });
        if (res.ok) {
          const item = allCourses.find((x) => x.course_id === btn.dataset.bm);
          if (item) item.is_bookmarked = res.data.bookmarked;
          draw();
        }
      });
    });

    el.querySelectorAll('[data-go-checkin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        location.hash = 'checkin';
        navigate('checkin');
      });
    });
  }

  document.getElementById('c-month').addEventListener('change', (e) => load(e.target.value));
  document.getElementById('c-all-btn').addEventListener('click', () => {
    document.getElementById('c-month').value = '';
    load('');
  });
  document.getElementById('c-kw').addEventListener('input', draw);
  document.getElementById('c-tracked').addEventListener('change', draw);

  await load(currentMonth);
}
