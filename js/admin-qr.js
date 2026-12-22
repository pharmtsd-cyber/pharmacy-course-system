import { apiFetch, downloadExcelCsv } from './api.js';

export async function renderAdminQrPage(container) {
  let metaOptions = [];
  let metaLocations = [];
  let allCourses = [];

  container.innerHTML = `
    <section class="card">
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
        <button type="button" class="btn btn-sm" data-adm-tab="courses">課程管理與新增</button>
        <button type="button" class="btn btn-sm btn-secondary" data-adm-tab="qr">現場 QR Code</button>
        <button type="button" class="btn btn-sm btn-secondary" data-adm-tab="reviews">遠距簽到覆核</button>
        <button type="button" class="btn btn-sm btn-secondary" data-adm-tab="dept">藥學部統計與匯出</button>
        <button type="button" class="btn btn-sm btn-secondary" data-adm-tab="teams">Teams 明日推播</button>
      </div>

      <!-- Tab: 課程管理 -->
      <div id="adm-panel-courses">
        <h3 style="margin-top:0;">新增 / 編輯課程</h3>
        <form id="adm-course-form" class="grid-2">
          <input id="ac-id" type="hidden" />
          <div class="form-group"><label>課程名稱 *</label><input id="ac-name" type="text" required /></div>
          <div class="form-group"><label>授課講師</label><input id="ac-inst" type="text" /></div>
          <div class="form-group"><label>上課日期 *</label><input id="ac-date" type="date" required /></div>
          <div class="form-group"><label>開始時間 *</label><input id="ac-start" type="time" value="08:00" required /></div>
          <div class="form-group"><label>結束時間 *</label><input id="ac-end" type="time" value="09:00" required /></div>
          <div class="form-group"><label>應到人數</label><input id="ac-exp" type="number" value="30" min="0" /></div>
          <div class="form-group"><label>課程類別</label><select id="ac-cat"></select></div>
          <div class="form-group"><label>積點代碼</label><select id="ac-credit"></select></div>
          <div class="form-group"><label>訓練代碼</label><select id="ac-train"></select></div>
          <div class="form-group"><label>上課地點</label><select id="ac-loc"></select></div>
          <div class="form-group" style="display:flex; gap:16px; align-items:center;">
            <label style="display:flex; align-items:center; gap:6px; margin:0;"><input id="ac-remote" type="checkbox" style="width:auto;" /> 開放遠距簽到</label>
            <label style="display:flex; align-items:center; gap:6px; margin:0;"><input id="ac-checkout" type="checkbox" style="width:auto;" /> 需簽退</label>
          </div>
          <div class="form-group" style="grid-column:1 / -1; display:flex; gap:8px;">
            <button type="submit" class="btn btn-sm">儲存課程</button>
            <button type="button" id="ac-reset" class="btn btn-sm btn-secondary">清空表單</button>
            <span id="ac-msg" class="msg" style="margin:0; align-self:center;"></span>
          </div>
        </form>
        <div id="adm-course-list" class="table-scroll" style="margin-top:14px;">載入中...</div>
      </div>

      <!-- Tab: QR -->
      <div id="adm-panel-qr" class="hidden">
        <h3 style="margin-top:0;">現場隨機 QR Code 產生</h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <select id="adm-qr-sel" style="max-width:420px;"></select>
          <input id="adm-qr-ttl" type="number" value="20" min="1" max="180" style="width:90px;" />
          <button type="button" id="adm-qr-btn" class="btn btn-sm">產生 QR Code</button>
        </div>
        <div id="adm-qr-text" style="font-size:0.9rem; font-weight:700;"></div>
        <div id="adm-qr-box" style="margin-top:10px;"></div>
      </div>

      <!-- Tab: 遠距覆核 -->
      <div id="adm-panel-reviews" class="hidden">
        <h3 style="margin-top:0;">待覆核遠距簽到清單</h3>
        <button type="button" id="adm-rev-refresh" class="btn btn-sm btn-secondary" style="margin-bottom:10px;">重新整理</button>
        <div id="adm-rev-list" class="table-scroll">載入中...</div>
      </div>

      <!-- Tab: 部門統計 -->
      <div id="adm-panel-dept" class="hidden">
        <h3 style="margin-top:0;">藥學部整體達成率與匯出</h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
          <input id="dp-year" type="text" value="2026" style="width:85px;" />
          <button type="button" id="dp-query" class="btn btn-sm">查詢統計</button>
          <button type="button" id="dp-csv-courses" class="btn btn-sm btn-success">匯出課程 CSV</button>
          <button type="button" id="dp-csv-records" class="btn btn-sm btn-success">匯出簽到紀錄 CSV</button>
        </div>
        <div id="dp-kpi" class="grid-2" style="margin-bottom:14px;"></div>
        <div id="dp-cat-table" class="table-scroll"></div>
      </div>

      <!-- Tab: Teams 推播 -->
      <div id="adm-panel-teams" class="hidden">
        <h3 style="margin-top:0;">Teams 明日課程自動推播（每日 09:00）</h3>
        <div id="tm-status" style="margin-bottom:12px;">載入中...</div>
        <button type="button" id="tm-test-btn" class="btn btn-sm">立即測試發送明日課程推播</button>
        <div id="tm-msg" class="msg"></div>
      </div>
    </section>
  `;

  function switchTab(tab) {
    ['courses', 'qr', 'reviews', 'dept', 'teams'].forEach((t) => {
      document.getElementById(`adm-panel-${t}`).classList.toggle('hidden', t !== tab);
      const b = container.querySelector(`[data-adm-tab="${t}"]`);
      if (b) b.className = t === tab ? 'btn btn-sm' : 'btn btn-sm btn-secondary';
    });
    if (tab === 'reviews') loadReviews();
    if (tab === 'dept') loadDeptStats();
    if (tab === 'teams') loadTeamsStatus();
  }

  container.querySelectorAll('[data-adm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.admTab));
  });

  async function loadMeta() {
    const res = await apiFetch('/api/meta');
    if (!res.ok) return;
    metaOptions = res.data.options || [];
    metaLocations = res.data.locations || [];

    const fillOpt = (selId, cat) => {
      const items = metaOptions.filter((o) => o.category === cat);
      document.getElementById(selId).innerHTML = `<option value="">-- 未選擇 --</option>` +
        items.map((o) => `<option value="${o.code}">${o.code} ${o.name}</option>`).join('');
    };
    fillOpt('ac-cat', 'course_category');
    fillOpt('ac-credit', 'credit_code');
    fillOpt('ac-train', 'train_code');
    document.getElementById('ac-loc').innerHTML = `<option value="">-- 未選擇 --</option>` +
      metaLocations.map((l) => `<option value="${l.location_code}">${l.location_code} ${l.location_name}</option>`).join('');
  }

  async function loadCourses() {
    const res = await apiFetch('/api/courses');
    if (!res.ok) return;
    allCourses = res.data.courses || [];

    document.getElementById('adm-qr-sel').innerHTML = allCourses
      .map((c) => `<option value="${c.course_id}">${c.course_date} ${c.start_time}｜${c.course_name}</option>`)
      .join('');

    document.getElementById('adm-course-list').innerHTML = `
      <table>
        <thead><tr><th>日期時間</th><th>課程名稱</th><th>講師</th><th>地點</th><th>遠距</th><th>操作</th></tr></thead>
        <tbody>
          ${allCourses.map((c) => `
            <tr>
              <td>${c.course_date} ${c.start_time}-${c.end_time}</td>
              <td>${c.course_name}</td>
              <td>${c.instructor || '-'}</td>
              <td>${c.location_name || c.location_code || '-'}</td>
              <td>${c.allow_remote ? '是' : '否'}</td>
              <td>
                <button type="button" class="btn btn-sm btn-secondary" data-edit-c="${c.course_id}">編輯</button>
                <button type="button" class="btn btn-sm btn-danger" data-del-c="${c.course_id}">刪除</button>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="6">無課程</td></tr>'}
        </tbody>
      </table>
    `;

    container.querySelectorAll('[data-edit-c]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = allCourses.find((x) => x.course_id === btn.dataset.editC);
        if (!c) return;
        document.getElementById('ac-id').value = c.course_id;
        document.getElementById('ac-name').value = c.course_name || '';
        document.getElementById('ac-inst').value = c.instructor || '';
        document.getElementById('ac-date').value = c.course_date || '';
        document.getElementById('ac-start').value = c.start_time || '08:00';
        document.getElementById('ac-end').value = c.end_time || '09:00';
        document.getElementById('ac-exp').value = c.expected_count || 0;
        document.getElementById('ac-cat').value = c.course_category || '';
        document.getElementById('ac-credit').value = c.credit_code || '';
        document.getElementById('ac-train').value = c.train_code || '';
        document.getElementById('ac-loc').value = c.location_code || '';
        document.getElementById('ac-remote').checked = Boolean(c.allow_remote);
        document.getElementById('ac-checkout').checked = Boolean(c.need_checkout);
      });
    });

    container.querySelectorAll('[data-del-c]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cid = btn.dataset.delC;
        if (!confirm('確定刪除此課程？（將同步刪除該課程的簽到紀錄與 QR Code）')) return;
        const r = await apiFetch(`/api/admin/courses/${encodeURIComponent(cid)}`, { method: 'DELETE' });
        alert(r.ok ? `已刪除課程與 ${r.data.deleted_records_count || 0} 筆簽到紀錄` : (r.data.error || '刪除失敗'));
        if (r.ok) loadCourses();
      });
    });
  }

  async function loadReviews() {
    const res = await apiFetch('/api/admin/remote-reviews');
    const wrap = document.getElementById('adm-rev-list');
    if (!res.ok) return (wrap.innerHTML = `<p class="msg err">${res.data.error || '載入失敗'}</p>`);
    const list = res.data.pending || [];
    wrap.innerHTML = list.length
      ? `<table>
          <thead><tr><th>課程</th><th>員工</th><th>距離(m)</th><th>時間</th><th>操作</th></tr></thead>
          <tbody>
            ${list.map((r) => `
              <tr>
                <td>${r.course_name}</td>
                <td>${r.user_name}（${r.user_id}）</td>
                <td>${r.distance_meters ?? '-'}</td>
                <td>${r.checkin_time || '-'}</td>
                <td>
                  <button type="button" class="btn btn-sm btn-success" data-rev-id="${r.record_id}" data-dec="approved">核准</button>
                  <button type="button" class="btn btn-sm btn-danger" data-rev-id="${r.record_id}" data-dec="rejected">退回</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>`
      : '<p style="color:var(--muted);">目前沒有待覆核的遠距簽到紀錄</p>';

    wrap.querySelectorAll('[data-rev-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const note = btn.dataset.dec === 'rejected' ? (prompt('退回原因（選填）：') || '') : '';
        const r = await apiFetch('/api/admin/remote-reviews/decide', {
          method: 'POST',
          body: JSON.stringify({ record_id: btn.dataset.revId, decision: btn.dataset.dec, review_note: note })
        });
        if (r.ok) loadReviews();
      });
    });
  }

  async function loadDeptStats() {
    const y = document.getElementById('dp-year').value.trim() || '2026';
    const res = await apiFetch(`/api/admin/dept-stats?year=${encodeURIComponent(y)}&start_month=01&end_month=12`);
    if (!res.ok) return;
    const d = res.data;
    document.getElementById('dp-kpi').innerHTML = `
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">藥學部整體出席率</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${d.overall_rate_pct}%</div>
        <div style="font-size:0.85rem;">實到 ${d.total_actual_attended} / 應到 ${d.total_expected_slots} 人次</div>
      </div>
      <div style="border:1px solid var(--border); border-radius:10px; padding:12px;">
        <div style="color:var(--muted); font-size:0.86rem;">在職應到人數 / 課程數</div>
        <div style="font-size:1.5rem; font-weight:800; color:var(--primary-dark);">${d.active_headcount} 人 / ${d.total_courses} 堂</div>
      </div>
    `;
    document.getElementById('dp-cat-table').innerHTML = `
      <table>
        <thead><tr><th>課程類別</th><th>堂數</th><th>實到</th><th>應到</th><th>出席率</th></tr></thead>
        <tbody>
          ${(d.by_category || []).map((c) => `
            <tr><td>${c.category_name}</td><td>${c.course_count}</td><td>${c.actual_total}</td><td>${c.expected_total}</td><td>${c.rate_pct}%</td></tr>
          `).join('') || '<tr><td colspan="5">無資料</td></tr>'}
        </tbody>
      </table>
    `;
  }

  async function loadTeamsStatus() {
    const res = await apiFetch('/api/admin/teams/status');
    const el = document.getElementById('tm-status');
    if (!res.ok) return (el.textContent = '查詢失敗');
    const log = res.data.tomorrow_log;
    el.innerHTML = log
      ? `明日日期：<strong>${res.data.tomorrow_date}</strong>｜狀態：<strong>${log.status}</strong>｜課程數：${log.course_count}｜發送時間：${log.sent_at}`
      : `明日日期：<strong>${res.data.tomorrow_date}</strong>｜尚未有推播紀錄`;
  }

  document.getElementById('ac-reset').addEventListener('click', () => {
    document.getElementById('adm-course-form').reset();
    document.getElementById('ac-id').value = '';
  });

  document.getElementById('adm-course-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('ac-id').value.trim();
    const payload = {
      course_name: document.getElementById('ac-name').value.trim(),
      instructor: document.getElementById('ac-inst').value.trim(),
      course_date: document.getElementById('ac-date').value,
      start_time: document.getElementById('ac-start').value,
      end_time: document.getElementById('ac-end').value,
      expected_count: Number(document.getElementById('ac-exp').value) || 0,
      course_category: document.getElementById('ac-cat').value || 'CAT_DEPT',
      credit_code: document.getElementById('ac-credit').value || null,
      train_code: document.getElementById('ac-train').value || null,
      location_code: document.getElementById('ac-loc').value || null,
      allow_remote: document.getElementById('ac-remote').checked,
      need_checkout: document.getElementById('ac-checkout').checked
    };
    const res = id
      ? await apiFetch(`/api/admin/courses/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) })
      : await apiFetch('/api/admin/courses', { method: 'POST', body: JSON.stringify(payload) });

    const msg = document.getElementById('ac-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? '已儲存課程' : (res.data.error || '儲存失敗');
    if (res.ok) {
      document.getElementById('adm-course-form').reset();
      document.getElementById('ac-id').value = '';
      loadCourses();
    }
  });

  document.getElementById('adm-qr-btn').addEventListener('click', async () => {
    const course_id = document.getElementById('adm-qr-sel').value;
    const ttl_minutes = Number(document.getElementById('adm-qr-ttl').value) || 20;
    if (!course_id) return;
    const res = await apiFetch('/api/admin/qr/generate', { method: 'POST', body: JSON.stringify({ course_id, ttl_minutes }) });
    if (!res.ok) return alert(res.data.error || '產生失敗');
    document.getElementById('adm-qr-text').textContent = `驗證碼：${res.data.qr.token_id}（有效 ${ttl_minutes} 分鐘）`;
    const box = document.getElementById('adm-qr-box');
    box.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      new QRCode(box, { text: `${location.origin}/?qr_token=${encodeURIComponent(res.data.qr.token_id)}#checkin`, width: 180, height: 180 });
    }
  });

  document.getElementById('adm-rev-refresh').addEventListener('click', loadReviews);
  document.getElementById('dp-query').addEventListener('click', loadDeptStats);
  document.getElementById('dp-csv-courses').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/export-data');
    if (res.ok) downloadExcelCsv(`femh_courses_${new Date().toISOString().slice(0, 10)}.csv`, res.data.courses || [], ['created_at', 'updated_at']);
  });
  document.getElementById('dp-csv-records').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/export-data');
    if (res.ok) downloadExcelCsv(`femh_records_${new Date().toISOString().slice(0, 10)}.csv`, res.data.records || [], ['checkin_time', 'checkout_time', 'reviewed_at']);
  });
  document.getElementById('tm-test-btn').addEventListener('click', async () => {
    const res = await apiFetch('/api/admin/teams/test-notify', { method: 'POST' });
    const msg = document.getElementById('tm-msg');
    msg.className = res.ok ? 'msg ok' : 'msg err';
    msg.textContent = res.ok ? `已執行：${res.data.result?.status || 'ok'}（共 ${res.data.result?.count ?? 0} 堂）` : (res.data.error || '測試失敗');
    loadTeamsStatus();
  });

  await Promise.all([loadMeta(), loadCourses()]);
}
