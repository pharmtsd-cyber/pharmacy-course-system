export function renderLearningPassportHtml({ user, stats }) {
  const s = stats.summary;
  const rangeLabel = `${stats.year}年 ${stats.start_month}月～${stats.end_month}月`;

  const creditRows = (stats.credit_summary || []).map((cr) => `
    <tr>
      <td><strong>${cr.credit_name}</strong></td>
      <td>${cr.total_courses}</td>
      <td>${cr.attended_courses}</td>
      <td>${cr.unattended_courses}</td>
      <td>${cr.earned_hours} 小時（${cr.earned_minutes} 分）</td>
    </tr>
  `).join('');

  const courseRows = (stats.courses || []).map((c) => {
    const stText = c.attended_status === 'attended'
      ? '✅ 已上'
      : (c.attended_status === 'pending' ? '⏳ 待覆核' : '⬜ 未上');
    return `
      <tr>
        <td>${stText}</td>
        <td>${c.course_date} ${c.start_time}-${c.end_time}</td>
        <td><strong>${c.course_name}</strong></td>
        <td>${c.category_name}</td>
        <td>${c.credit_name}</td>
        <td>${c.duration_minutes} 分</td>
      </tr>
    `;
  }).join('');

  return `
    <div style="border:1px solid var(--border); border-radius:12px; padding:20px; background:#fff;">
      <h3 style="margin-top:0;">📘 學習護照（${user.name}・${user.user_id}｜${rangeLabel}）</h3>

      <h4>一、 達成率統計</h4>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; margin-bottom:14px;">
        <div style="border:1px solid var(--border); border-radius:8px; padding:10px;">
          <div style="font-size:0.82rem; color:var(--muted);">完成課程數達成率</div>
          <div style="font-size:1.35rem; font-weight:800; color:var(--primary-dark);">${s.course_achievement_pct}%</div>
          <div style="font-size:0.82rem;">已上 ${s.attended_courses} / 共 ${s.total_annual_courses} 堂</div>
        </div>
        <div style="border:1px solid var(--border); border-radius:8px; padding:10px;">
          <div style="font-size:0.82rem; color:var(--muted);">累計上課時數達成率</div>
          <div style="font-size:1.35rem; font-weight:800; color:var(--primary-dark);">${s.hour_achievement_pct}%</div>
          <div style="font-size:0.82rem;">已上 ${s.earned_hours} / 共 ${s.total_annual_hours} 小時</div>
        </div>
        <div style="border:1px solid var(--border); border-radius:8px; padding:10px;">
          <div style="font-size:0.82rem; color:var(--muted);">追蹤課程完成率</div>
          <div style="font-size:1.35rem; font-weight:800; color:var(--primary-dark);">${s.bookmark_achievement_pct}%</div>
          <div style="font-size:0.82rem;">已完成 ${s.bookmarked_attended} / ${s.bookmarked_total} 堂</div>
        </div>
      </div>

      <h4>二、 各積點類別總表</h4>
      <table>
        <thead>
          <tr><th>積點類別</th><th>區間總堂數</th><th>已上</th><th>未上</th><th>累計時數</th></tr>
        </thead>
        <tbody>${creditRows || '<tr><td colspan="5">此區間無資料</td></tr>'}</tbody>
      </table>

      <h4>三、 課程明細</h4>
      <table>
        <thead>
          <tr><th>狀態</th><th>日期時間</th><th>課程名稱</th><th>分類</th><th>積點類別</th><th>時數</th></tr>
        </thead>
        <tbody>${courseRows || '<tr><td colspan="6">此區間無課程明細</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

export function renderSingleCertHtml({ user, course, template }) {
  const org = template?.org_title || '醫療財團法人亞東紀念醫院 藥學部';
  const title = template?.cert_title || '藥師繼續教育課程上課證明';
  const footer = template?.footer_note || '亞東醫院藥學部 藥學教育組製發';
  const rawBody = template?.body_template ||
    '茲證明 {{user_name}}（員工編號：{{user_id}}，部門：{{department}}）參加「{{course_name}}」（課程日期：{{course_date}} {{start_time}}-{{end_time}}，時數：{{duration_minutes}} 分鐘，積點：{{credit_name}}），特此證明。';

  const filled = rawBody
    .replaceAll('{{user_name}}', user.name || '')
    .replaceAll('{{user_id}}', user.user_id || '')
    .replaceAll('{{department}}', user.department || '藥學部')
    .replaceAll('{{course_name}}', course.course_name || '')
    .replaceAll('{{course_date}}', course.course_date || '')
    .replaceAll('{{start_time}}', course.start_time || '')
    .replaceAll('{{end_time}}', course.end_time || '')
    .replaceAll('{{duration_minutes}}', String(course.duration_minutes || 0))
    .replaceAll('{{credit_name}}', course.credit_name || '');

  return `
    <div style="border:2px solid var(--primary); border-radius:12px; padding:24px; background:#fff; line-height:1.9;">
      <div style="text-align:center; font-size:0.95rem; color:var(--muted);">${org}</div>
      <h2 style="text-align:center; border:none; font-size:1.4rem; margin:8px 0 18px;">${title}</h2>
      <p style="font-size:1.02rem;">${filled}</p>
      <div style="text-align:right; margin-top:24px; font-weight:700;">${footer}</div>
    </div>
  `;
}
