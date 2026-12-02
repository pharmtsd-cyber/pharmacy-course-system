let pieChartInstance = null;
let barChartInstance = null;
let currentDeptData = null;

export function renderDeptStatsView(data) {
  currentDeptData = data;

  // 1. KPI 卡片
  document.getElementById('dept-kpi').innerHTML = `
    <div class="kpi-box">
      <div class="kpi-title">應到人員母體（在職且具學員身分）</div>
      <div class="kpi-val">${data.active_headcount} 人</div>
      <div class="kpi-sub">排除不適用與非學員</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-title">區間總開課數</div>
      <div class="kpi-val">${data.total_courses} 堂</div>
      <div class="kpi-sub">各分類合計</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-title">藥學部總到課率</div>
      <div class="kpi-val">${data.overall_rate_pct}%</div>
      <div class="kpi-sub">實到 ${data.total_actual_attended} / 應到人次 ${data.total_expected_slots}</div>
    </div>
  `;

  // 2. 圓餅圖與長條圖
  renderDeptCharts(data.by_category || []);

  // 3. 各課程分類開課數、到課率與「查看分類內課程」
  document.getElementById('dept-cat-table').innerHTML = `
    <table>
      <thead>
        <tr><th>課程分類</th><th>開課數</th><th>實到人次</th><th>應到人次</th><th>分類到課率</th><th>分類內課程</th></tr>
      </thead>
      <tbody>
        ${(data.by_category || []).map((c, idx) => `
          <tr>
            <td><strong>${c.category_name}</strong></td>
            <td>${c.course_count} 堂</td>
            <td>${c.actual_total}</td>
            <td>${c.expected_total}</td>
            <td><strong>${c.rate_pct}%</strong></td>
            <td><button type="button" class="btn btn-sm btn-secondary" data-cat-idx="${idx}">查看課程 (${c.courses.length})</button></td>
          </tr>
        `).join('') || '<tr><td colspan="6">無資料</td></tr>'}
      </tbody>
    </table>
  `;

  document.querySelectorAll('[data-cat-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = data.by_category[Number(btn.dataset.catIdx)];
      if (!cat) return;
      openDeptModal(
        `📂 分類「${cat.category_name}」課程清單（共 ${cat.courses.length} 堂）`,
        `<table>
          <thead><tr><th>日期</th><th>課程名稱</th><th>積點</th><th>實到 / 應到</th><th>到課率</th></tr></thead>
          <tbody>
            ${cat.courses.map((cr) => `
              <tr>
                <td>${cr.course_date} ${cr.start_time}</td>
                <td><strong>${cr.course_name}</strong></td>
                <td>${cr.credit_name}</td>
                <td>${cr.actual_count} / ${cr.expected_count}</td>
                <td><strong>${cr.rate_pct}%</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`
      );
    });
  });

  // 4. 各課程到課率與應到/實到人員名單
  document.getElementById('dept-course-table').innerHTML = `
    <table>
      <thead>
        <tr><th>日期</th><th>課程名稱</th><th>分類</th><th>實到 / 應到</th><th>到課率</th><th>人員名單</th></tr>
      </thead>
      <tbody>
        ${(data.courses || []).map((c) => `
          <tr>
            <td>${c.course_date} ${c.start_time}</td>
            <td><strong>${c.course_name}</strong></td>
            <td>${c.category_name}</td>
            <td>${c.actual_count} / ${c.expected_count}</td>
            <td><strong>${c.rate_pct}%</strong></td>
            <td><button type="button" class="btn btn-sm" data-course-attend="${c.course_id}">應到 / 實到名單</button></td>
          </tr>
        `).join('') || '<tr><td colspan="6">無課程</td></tr>'}
      </tbody>
    </table>
  `;

  document.querySelectorAll('[data-course-attend]').forEach((btn) => {
    btn.addEventListener('click', () => showCourseAttendeesModal(btn.dataset.courseAttend));
  });

  // 5. 區間內全部人員到課率排名
  renderStaffRanking(data.staff_ranking || []);
}

function renderDeptCharts(byCategory) {
  if (typeof window.Chart === 'undefined') return;
  const labels = byCategory.map((c) => c.category_name);
  const counts = byCategory.map((c) => c.course_count);
  const rates = byCategory.map((c) => c.rate_pct);
  const colors = ['#0f6cbd', '#16a34a', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];

  const pieCtx = document.getElementById('dept-pie-chart')?.getContext('2d');
  if (pieCtx) {
    if (pieChartInstance) pieChartInstance.destroy();
    pieChartInstance = new window.Chart(pieCtx, {
      type: 'pie',
      data: {
        labels,
        datasets: [{ data: counts, backgroundColor: colors }]
      },
      options: {
        responsive: true,
        plugins: { legend: { position: 'bottom' }, title: { display: true, text: '各課程分類開課數佔比' } }
      }
    });
  }

  const barCtx = document.getElementById('dept-bar-chart')?.getContext('2d');
  if (barCtx) {
    if (barChartInstance) barChartInstance.destroy();
    barChartInstance = new window.Chart(barCtx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{ label: '到課率 (%)', data: rates, backgroundColor: '#0f6cbd', borderRadius: 6 }]
      },
      options: {
        responsive: true,
        scales: { y: { beginAtZero: true, max: 100 } },
        plugins: { legend: { display: false }, title: { display: true, text: '各課程分類平均到課率 (%)' } }
      }
    });
  }
}

function showCourseAttendeesModal(courseId) {
  const course = (currentDeptData?.courses || []).find((c) => c.course_id === courseId);
  if (!course) return;
  const expectedUsers = currentDeptData.expected_users || [];
  const actualMap = new Map((course.actual_users || []).map((u) => [u.user_id, u]));

  const actualRows = (course.actual_users || []).map((u) =>
    `<tr><td><strong>${u.user_id}</strong></td><td>${u.user_name}</td><td>${u.department || '-'}</td><td>${u.checkin_time || '-'}</td></tr>`
  ).join('');

  const absentUsers = expectedUsers.filter((u) => !actualMap.has(u.user_id));
  const absentRows = absentUsers.map((u) =>
    `<tr><td><strong>${u.user_id}</strong></td><td>${u.name}</td><td>${u.department || '-'}</td><td>${u.student_role || '-'}</td></tr>`
  ).join('');

  openDeptModal(
    `👥 ${course.course_name}（實到 ${course.actual_count} / 應到 ${expectedUsers.length}）`,
    `
      <div class="grid-2">
        <div>
          <h4 style="color:var(--success); margin-top:0;">✅ 實到人員（${course.actual_users.length} 人）</h4>
          <table><thead><tr><th>工號</th><th>姓名</th><th>單位</th><th>簽到時間</th></tr></thead><tbody>${actualRows || '<tr><td colspan="4">尚無人簽到</td></tr>'}</tbody></table>
        </div>
        <div>
          <h4 style="color:var(--danger); margin-top:0;">⬜ 應到未到人員（${absentUsers.length} 人）</h4>
          <table><thead><tr><th>工號</th><th>姓名</th><th>單位</th><th>學員身分</th></tr></thead><tbody>${absentRows || '<tr><td colspan="4">全員已到</td></tr>'}</tbody></table>
        </div>
      </div>
    `
  );
}

function renderStaffRanking(ranking) {
  const wrap = document.getElementById('dept-ranking-table');
  if (!wrap) return;
  wrap.innerHTML = `
    <table>
      <thead>
        <tr><th>排名</th><th>工號</th><th>姓名</th><th>單位</th><th>已上 / 總課數</th><th>到課率</th><th>各分類修課比例</th><th>明細</th></tr>
      </thead>
      <tbody>
        ${ranking.map((r, idx) => {
          const catBadges = (r.category_breakdown || [])
            .map((cb) => `<span style="display:inline-block; background:#f1f5f9; padding:2px 6px; border-radius:6px; font-size:0.78rem; margin:2px;">${cb.category_name}: ${cb.attended}/${cb.total} (${cb.pct}%)</span>`)
            .join('');
          return `
            <tr>
              <td><strong>#${idx + 1}</strong></td>
              <td>${r.user_id}</td>
              <td><strong>${r.name}</strong></td>
              <td>${r.department || '-'}</td>
              <td>${r.attended_count} / ${r.total_courses}</td>
              <td><strong>${r.rate_pct}%</strong></td>
              <td style="white-space:normal; min-width:220px;">${catBadges || '-'}</td>
              <td><button type="button" class="btn btn-sm btn-secondary" data-rank-uid="${r.user_id}">已上課程</button></td>
            </tr>
          `;
        }).join('') || '<tr><td colspan="8">無人員資料</td></tr>'}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll('[data-rank-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const st = ranking.find((x) => x.user_id === btn.dataset.rankUid);
      if (!st) return;
      openDeptModal(
        `🎓 ${st.name}（${st.user_id}）已上課程明細（共 ${st.attended_count} 堂，到課率 ${st.rate_pct}%）`,
        `<table>
          <thead><tr><th>日期</th><th>課程名稱</th><th>課程分類</th></tr></thead>
          <tbody>
            ${st.attended_courses.map((c) => `<tr><td>${c.course_date}</td><td><strong>${c.course_name}</strong></td><td>${c.category_name}</td></tr>`).join('') || '<tr><td colspan="3">此區間尚無已上課程</td></tr>'}
          </tbody>
        </table>`
      );
    });
  });
}

function openDeptModal(title, bodyHtml) {
  document.getElementById('dept-modal-title').textContent = title;
  document.getElementById('dept-modal-body').innerHTML = bodyHtml;
  document.getElementById('dept-modal').classList.remove('hidden');
}
