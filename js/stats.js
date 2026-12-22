import { apiFetch, getUser, renderLayout, downloadExcelCsv } from './api.js';

let currentUser = null;

async function loadStats() {
  const year = document.getElementById('year-input').value.trim() || '2026';
  const sm = document.getElementById('start-month').value;
  const em = document.getElementById('end-month').value;

  const res = await apiFetch(
    `/api/stats/me?user_id=${encodeURIComponent(currentUser.user_id)}&year=${encodeURIComponent(year)}&start_month=${sm}&end_month=${em}`
  );
  if (!res.ok) return;

  const s = res.data.stats.summary;
  document.getElementById('personal-title').textContent = `個人達成率統計 — ${currentUser.name}（${currentUser.user_id}）`;
  document.getElementById('personal-kpi').innerHTML = `
    <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
      <div style="color:var(--muted); font-size:0.86rem;">完成課程數達成率</div>
      <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${s.course_achievement_pct}%</div>
      <div style="font-size:0.85rem;">已上 ${s.attended_courses} / 共 ${s.total_annual_courses} 堂</div>
    </div>
    <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
      <div style="color:var(--muted); font-size:0.86rem;">累計上課時數達成率</div>
      <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${s.hour_achievement_pct}%</div>
      <div style="font-size:0.85rem;">已上 ${s.earned_hours} / 共 ${s.total_annual_hours} 小時</div>
    </div>
  `;

  const rows = res.data.stats.courses || [];
  document.getElementById('personal-detail-table').innerHTML = `
    <table>
      <thead><tr><th>狀態</th><th>日期</th><th>課程名稱</th><th>時數</th><th>講師</th></tr></thead>
      <tbody>
        ${rows.map((c) => `
          <tr>
            <td>${c.attended_status === 'attended' ? '已上' : (c.attended_status === 'pending' ? '待覆核' : '未上')}</td>
            <td>${c.course_date} ${c.start_time}</td>
            <td>${c.course_name}</td>
            <td>${c.duration_minutes} 分</td>
            <td>${c.instructor || '-'}</td>
          </tr>
        `).join('') || '<tr><td colspan="5">無資料</td></tr>'}
      </tbody>
    </table>
  `;
}

document.getElementById('btn-query')?.addEventListener('click', loadStats);
document.getElementById('btn-print')?.addEventListener('click', () => window.print());
document.getElementById('btn-dl-csv')?.addEventListener('click', async () => {
  const year = document.getElementById('year-input').value.trim() || '2026';
  const sm = document.getElementById('start-month').value;
  const em = document.getElementById('end-month').value;
  const res = await apiFetch(`/api/me/passport?year=${encodeURIComponent(year)}&start_month=${sm}&end_month=${em}`);
  if (res.ok) downloadExcelCsv(`my_records_${currentUser.user_id}.csv`, res.data.records || [], ['checkin_time', 'checkout_time', 'reviewed_at']);
});

async function init() {
  currentUser = getUser();
  renderLayout('stats');
  if (!currentUser) {
    document.getElementById('need-login').classList.remove('hidden');
    return;
  }
  document.getElementById('stats-wrap').classList.remove('hidden');
  await loadStats();
}

init();
