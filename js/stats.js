import { apiFetch, downloadExcelCsv } from './api.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function renderStatsPage(container, { user, isMobile }) {
  const mobile = Boolean(isMobile ?? window.matchMedia('(max-width: 768px)').matches);
  let renderSeq = 0;
  const q = (sel) => container.querySelector(sel);

  const safeName = esc(user?.name || '');
  const safeUserId = esc(user?.user_id || '');

  container.innerHTML = `
    <section class="card no-print">
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <input id="st-year" type="text" value="2026" style="width:86px;" />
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
        ${!mobile ? `
          <button type="button" id="st-csv" class="btn btn-sm btn-success desktop-only">匯出學習紀錄 CSV</button>
          <button type="button" id="st-print" class="btn btn-sm btn-secondary desktop-only">列印學習護照</button>
        ` : ''}
      </div>
    </section>

    <section class="card">
      ${!mobile ? `<h2 style="margin-top:0;">個人學習護照與達成率 — ${safeName}（${safeUserId}）</h2>` : ''}
      <div id="st-kpi" class="grid-2">載入中...</div>
      <h3 style="margin:16px 0 8px;">積點分類統計</h3>
      <div id="st-credit" class="table-scroll"></div>
      <h3 style="margin:16px 0 8px;">課程明細</h3>
      <div id="st-table" class="table-scroll"></div>
    </section>
  `;

  async function load() {
    const mySeq = ++renderSeq;
    const y = (q('#st-year')?.value || '').trim() || '2026';
    const sm = q('#st-sm')?.value || '01';
    const em = q('#st-em')?.value || '12';

    const kpiEl = q('#st-kpi');
    if (kpiEl) kpiEl.innerHTML = '<div style="color:var(--muted);">載入中...</div>';

    const res = await apiFetch(
      `/api/stats/me?user_id=${encodeURIComponent(user?.user_id || '')}&year=${encodeURIComponent(y)}&start_month=${encodeURIComponent(sm)}&end_month=${encodeURIComponent(em)}&_t=${Date.now()}`
    );

    if (mySeq !== renderSeq) return;

    const latestKpi = q('#st-kpi');
    const latestCredit = q('#st-credit');
    const latestTable = q('#st-table');
    if (!latestKpi || !latestCredit || !latestTable) return;

    if (!res.ok || !res.data?.stats?.summary) {
      latestKpi.innerHTML =
        `<div class="msg err">${esc(res.data?.error || '無法取得統計資料')}</div>`;
      return;
    }

    const s = res.data.stats.summary;
    const credits = res.data.stats.credit_summary || [];
    const rows = res.data.stats.courses || [];

    latestKpi.innerHTML = `
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">完成課程數達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${esc(s.course_achievement_pct ?? 0)}%</div>
        <div style="font-size:0.85rem;">已上 ${esc(s.attended_courses ?? 0)} / 共 ${esc(s.total_annual_courses ?? 0)} 堂（待覆核 ${esc(s.pending_courses ?? 0)}）</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">累計上課時數達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${esc(s.hour_achievement_pct ?? 0)}%</div>
        <div style="font-size:0.85rem;">已上 ${esc(s.earned_hours ?? 0)} / 共 ${esc(s.total_annual_hours ?? 0)} 小時</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">追蹤課程達成率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${esc(s.bookmark_achievement_pct ?? 0)}%</div>
        <div style="font-size:0.85rem;">已完成 ${esc(s.bookmarked_attended ?? 0)} / 追蹤 ${esc(s.bookmarked_total ?? 0)} 堂</div>
      </div>
    `;

    latestCredit.innerHTML = `
      <table>
        <thead><tr><th>積點類別</th><th>總堂數</th><th>已上</th><th>未上</th><th>取得時數</th></tr></thead>
        <tbody>
          ${credits.map((c) => `
            <tr>
              <td>${esc(c.credit_name)}</td>
              <td>${esc(c.total_courses)}</td>
              <td>${esc(c.attended_courses)}</td>
              <td>${esc(c.unattended_courses)}</td>
              <td>${esc(c.earned_hours)}</td>
            </tr>
          `).join('') || '<tr><td colspan="5">無資料</td></tr>'}
        </tbody>
      </table>
    `;

    latestTable.innerHTML = `
      <table>
        <thead><tr><th>狀態</th><th>日期</th><th>課程名稱</th><th>積點類別</th><th>時數</th><th>講師</th></tr></thead>
        <tbody>
          ${rows.map((c) => {
            const stText = c.attended_status === 'attended'
              ? '已上'
              : (c.attended_status === 'pending' ? '待覆核' : '未上');
            return `
              <tr>
                <td>${esc(stText)}</td>
                <td>${esc(c.course_date)} ${esc(c.start_time)}</td>
                <td>${esc(c.course_name)}</td>
                <td>${esc(c.credit_name || '-')}</td>
                <td>${esc(c.duration_minutes)} 分</td>
                <td>${esc(c.instructor || '-')}</td>
              </tr>
            `;
          }).join('') || '<tr><td colspan="6">無資料</td></tr>'}
        </tbody>
      </table>
    `;
  }

  q('#st-query')?.addEventListener('click', load);
  q('#st-print')?.addEventListener('click', () => window.print());
  q('#st-csv')?.addEventListener('click', async () => {
    const y = (q('#st-year')?.value || '').trim() || '2026';
    const sm = q('#st-sm')?.value || '01';
    const em = q('#st-em')?.value || '12';
    const res = await apiFetch(
      `/api/me/passport?year=${encodeURIComponent(y)}&start_month=${encodeURIComponent(sm)}&end_month=${encodeURIComponent(em)}`
    );
    if (res.ok) {
      downloadExcelCsv(
        `my_records_${user?.user_id || 'me'}.csv`,
        res.data?.records || [],
        ['checkin_time', 'checkout_time', 'reviewed_at']
      );
    }
  });

  await load();

  return () => {
    renderSeq += 1;
  };
}
