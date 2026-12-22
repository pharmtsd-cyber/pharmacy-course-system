import { apiFetch, downloadExcelCsv } from './api.js';

export async function renderStatsPage(container, { user }) {
  container.innerHTML = `
    <section class="card no-print">
      <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
        <input id="st-year" type="text" value="2026" style="width:90px;" />
        <select id="st-sm" style="width:auto;">
          ${Array.from({ length: 12 }, (_, i) => {
            const v = String(i + 1).padStart(2, '0');
            return `<option value="${v}" ${v === '01' ? 'selected' : ''}>${i + 1}月</option>`;
          }).join('')}
        </select>
        <span>～</span>
        <select id="st-em" style="width:auto;">
          ${Array.from({ length: 12 }, (_, i) => {
            const v = String(i + 1).padStart(2, '0');
            return `<option value="${v}" ${v === '12' ? 'selected' : ''}>${i + 1}月</option>`;
          }).join('')}
        </select>
        <button type="button" id="st-query" class="btn btn-sm">查詢</button>
        <button type="button" id="st-csv" class="btn btn-sm btn-success">匯出學習紀錄 CSV</button>
        <button type="button" id="st-print" class="btn btn-sm btn-secondary">列印學習護照</button>
      </div>
    </section>

    <section class="card">
      <h2 style="margin-top:0;">個人學習護照與達成率 — ${user.name}（${user.user_id}）</h2>
      <div id="st-kpi" class="grid-2">載入中...</div>
      <h3 style="margin:18px 0 8px;">積點分類統計</h3>
      <div id="st-credit" class="table-scroll"></div>
      <h3 style="margin:18px 0 8px;">課程明細</h3>
      <div id="st-table" class="table-scroll"></div>
    </section>
  `;

  async function load() {
    const y = document.getElementById('st-year').value.trim() || '2026';
    const sm = document.getElementById('st-sm').value;
    const em = document.getElementById('st-em').value;
    document.getElementById('st-kpi').innerHTML = '<div style="color:var(--muted);">載入中...</div>';

    const res = await apiFetch(
      `/api/stats/me?user_id=${encodeURIComponent(user.user_id)}&year=${encodeURIComponent(y)}&start_month=${sm}&end_month=${em}`
    );

    if (!res.ok || !res.data?.stats?.summary) {
      document.getElementById('st-kpi').innerHTML =
        `<div class="msg err">${res.data?.error || '無法取得統計資料，請重新登入或檢查 API 連線'}</div>`;
      return;
    }

    const s = res.data.stats.summary;
    const credits = res.data.stats.credit_summary || [];
    const rows = res.data.stats.courses || [];

    document.getElementById('st-kpi').innerHTML = `
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">完成課程數達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${s.course_achievement_pct ?? 0}%</div>
        <div style="font-size:0.85rem;">已上 ${s.attended_courses ?? 0} / 共 ${s.total_annual_courses ?? 0} 堂（待覆核 ${s.pending_courses ?? 0}）</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">累計上課時數達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${s.hour_achievement_pct ?? 0}%</div>
        <div style="font-size:0.85rem;">已上 ${s.earned_hours ?? 0} / 共 ${s.total_annual_hours ?? 0} 小時</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">追蹤課程達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${s.bookmark_achievement_pct ?? 0}%</div>
        <div style="font-size:0.85rem;">已完成 ${s.bookmarked_attended ?? 0} / 追蹤 ${s.bookmarked_total ?? 0} 堂</div>
      </div>
    `;

    document.getElementById('st-credit').innerHTML = `
      <table>
        <thead><tr><th>積點類別</th><th>總堂數</th><th>已上</th><th>未上</th><th>取得時數（小時）</th></tr></thead>
        <tbody>
          ${credits.map((c) => `
            <tr>
              <td>${c.credit_name}</td>
              <td>${c.total_courses}</td>
              <td>${c.attended_courses}</td>
              <td>${c.unattended_courses}</td>
              <td>${c.earned_hours}</td>
            </tr>
          `).join('') || '<tr><td colspan="5">無資料</td></tr>'}
        </tbody>
      </table>
    `;

    document.getElementById('st-table').innerHTML = `
      <table>
        <thead><tr><th>狀態</th><th>日期</th><th>課程名稱</th><th>積點類別</th><th>時數</th><th>講師</th></tr></thead>
        <tbody>
          ${rows.map((c) => `
            <tr>
              <td>${c.attended_status === 'attended' ? '已上' : (c.attended_status === 'pending' ? '待覆核' : '未上')}</td>
              <td>${c.course_date} ${c.start_time}</td>
              <td>${c.course_name}</td>
              <td>${c.credit_name || '-'}</td>
              <td>${c.duration_minutes} 分</td>
              <td>${c.instructor || '-'}</td>
            </tr>
          `).join('') || '<tr><td colspan="6">無資料</td></tr>'}
        </tbody>
      </table>
    `;
  }

  document.getElementById('st-query').addEventListener('click', load);
  document.getElementById('st-print').addEventListener('click', () => window.print());
  document.getElementById('st-csv').addEventListener('click', async () => {
    const y = document.getElementById('st-year').value.trim() || '2026';
    const sm = document.getElementById('st-sm').value;
    const em = document.getElementById('st-em').value;
    const res = await apiFetch(`/api/me/passport?year=${encodeURIComponent(y)}&start_month=${sm}&end_month=${em}`);
    if (res.ok) downloadExcelCsv(`my_records_${user.user_id}.csv`, res.data.records || [], ['checkin_time', 'checkout_time', 'reviewed_at']);
  });

  await load();
}
