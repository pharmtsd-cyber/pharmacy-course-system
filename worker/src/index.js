import { loginWithUsersDb, getCurrentUser } from './auth.js';
import { generateOnsiteQr, submitCheckin, reviewRemoteCheckin } from './checkin.js';
import { getUserAchievementStats } from './stats.js';
import { sendTomorrowCoursesToTeams } from './teams.js';

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}

// 計算起迄時間的分鐘數 (HH:MM -> minutes)
function calcDurationMinutes(startTime, endTime) {
  if (!startTime || !endTime) return 0;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
  const diff = (eh * 60 + em) - (sh * 60 + sm);
  return diff > 0 ? diff : 0;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return jsonRes({}, 204);
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // 1. 登入（跨 DB_USERS）
      if (path === '/api/auth/login' && request.method === 'POST') {
        const body = await request.json();
        const res = await loginWithUsersDb(env, body);
        return jsonRes(res.ok ? { ok: true, ...res.data } : { ok: false, error: res.error }, res.status);
      }

      // 2. 取得選項與亞東地理圍欄設定
      if (path === '/api/meta' && request.method === 'GET') {
        const { results: options } = await env.DB_COURSE.prepare(`SELECT * FROM ref_options`).all();
        const { results: locations } = await env.DB_COURSE.prepare(`SELECT * FROM ref_locations`).all();
        const geofence = await env.DB_COURSE.prepare(`SELECT * FROM geofence_settings WHERE zone_key = 'femh_main'`).first();
        return jsonRes({ ok: true, options, locations, geofence });
      }

      // 3. 課程清單（支援依月份/日期篩選，並帶出目前登入者是否已追蹤）
      if (path === '/api/courses' && request.method === 'GET') {
        const user = await getCurrentUser(request, env);
        const month = url.searchParams.get('month'); // e.g. 2026-11
        const date = url.searchParams.get('date');   // e.g. 2026-11-30

        let sql = `
          SELECT c.*, loc.location_name,
                 opt_c.name AS credit_name, opt_t.name AS train_name
          FROM courses c
          LEFT JOIN ref_locations loc ON c.location_code = loc.location_code
          LEFT JOIN ref_options opt_c ON opt_c.category = 'credit_code' AND c.credit_code = opt_c.code
          LEFT JOIN ref_options opt_t ON opt_t.category = 'train_code' AND c.train_code = opt_t.code
        `;
        const params = [];
        if (date) {
          sql += ` WHERE c.course_date = ?`;
          params.push(date);
        } else if (month) {
          sql += ` WHERE c.course_date LIKE ?`;
          params.push(`${month}%`);
        }
        sql += ` ORDER BY c.course_date ASC, c.start_time ASC`;

        const { results: courses } = await env.DB_COURSE.prepare(sql).bind(...params).all();

        let bookmarkedIds = new Set();
        if (user) {
          const { results: bm } = await env.DB_COURSE.prepare(
            `SELECT course_id FROM course_bookmarks WHERE user_id = ?`
          ).bind(user.user_id).all();
          bookmarkedIds = new Set(bm.map((x) => x.course_id));
        }

        const enriched = courses.map((c) => ({
          ...c,
          is_bookmarked: bookmarkedIds.has(c.course_id)
        }));
        return jsonRes({ ok: true, courses: enriched });
      }

      // 以下皆需登入驗證
      const currentUser = await getCurrentUser(request, env);
      if (!currentUser) {
        return jsonRes({ ok: false, error: '尚未登入或登入已逾時' }, 401);
      }

      // 4. 追蹤 / 取消追蹤課程（行事曆用）
      if (path === '/api/bookmarks/toggle' && request.method === 'POST') {
        const { course_id } = await request.json();
        const exists = await env.DB_COURSE.prepare(
          `SELECT 1 FROM course_bookmarks WHERE user_id = ? AND course_id = ?`
        ).bind(currentUser.user_id, course_id).first();

        if (exists) {
          await env.DB_COURSE.prepare(
            `DELETE FROM course_bookmarks WHERE user_id = ? AND course_id = ?`
          ).bind(currentUser.user_id, course_id).run();
          return jsonRes({ ok: true, bookmarked: false });
        } else {
          await env.DB_COURSE.prepare(
            `INSERT INTO course_bookmarks (user_id, course_id) VALUES (?, ?)`
          ).bind(currentUser.user_id, course_id).run();
          return jsonRes({ ok: true, bookmarked: true });
        }
      }

      // 5. 藥師簽到（現場隨機碼免覆核 / 遠距亞東定位待覆核）
      if (path === '/api/checkin' && request.method === 'POST') {
        const body = await request.json();
        const res = await submitCheckin(env, currentUser, body);
        return jsonRes(res.ok ? { ok: true, ...res.data } : { ok: false, error: res.error }, res.status);
      }

      // 6. 個人達成率統計
      if (path === '/api/stats/me' && request.method === 'GET') {
        const period = url.searchParams.get('period') || '2026';
        const stats = await getUserAchievementStats(env, currentUser.user_id, period);
        return jsonRes({ ok: true, stats });
      }

      // === 教育組 / 管理者專屬路由 ===
      if (!currentUser.is_edu_admin) {
        return jsonRes({ ok: false, error: '此功能僅限藥學教育組或管理者使用' }, 403);
      }

      // 7. 新增課程（自動計算上課時數 duration_minutes）
      if (path === '/api/admin/courses' && request.method === 'POST') {
        const b = await request.json();
        const courseId = b.course_id || `CRS-${Date.now()}`;
        const durationMinutes = Number(b.duration_minutes) || calcDurationMinutes(b.start_time, b.end_time);

        await env.DB_COURSE.prepare(
          `INSERT INTO courses (
            course_id, report_code, course_name, instructor, course_date,
            start_time, end_time, duration_minutes, checkin_start, checkin_end,
            need_checkout, allow_remote, train_code, credit_code, host_unit_code,
            location_code, expected_count, course_link, note, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          courseId,
          b.report_code || '',
          b.course_name,
          b.instructor || '',
          b.course_date,
          b.start_time,
          b.end_time,
          durationMinutes,
          b.checkin_start || null,
          b.checkin_end || null,
          b.need_checkout ? 1 : 0,
          b.allow_remote ? 1 : 0,
          b.train_code || null,
          b.credit_code || null,
          b.host_unit_code || '12700',
          b.location_code || null,
          Number(b.expected_count) || 0,
          b.course_link || '',
          b.note || '',
          currentUser.user_id
        ).run();

        return jsonRes({ ok: true, course_id: courseId, duration_minutes: durationMinutes });
      }

      // 8. 產生/刷新現場隨機 QR Code
      if (path === '/api/admin/qr/generate' && request.method === 'POST') {
        const { course_id, ttl_minutes } = await request.json();
        const qr = await generateOnsiteQr(env, course_id, currentUser.user_id, Number(ttl_minutes) || 20);
        return jsonRes({ ok: true, qr });
      }

      // 9. 查詢待覆核遠距簽到清單 & 執行核准/駁回
      if (path === '/api/admin/remote-reviews' && request.method === 'GET') {
        const { results } = await env.DB_COURSE.prepare(
          `SELECT r.*, c.course_name, c.course_date, c.start_time, c.end_time
           FROM attendance_records r
           JOIN courses c ON r.course_id = c.course_id
           WHERE r.checkin_type = 'remote' AND r.review_status = 'pending'
           ORDER BY r.checkin_time DESC`
        ).all();
        return jsonRes({ ok: true, pending: results });
      }

      if (path === '/api/admin/remote-reviews/decide' && request.method === 'POST') {
        const body = await request.json();
        const res = await reviewRemoteCheckin(env, currentUser, body);
        return jsonRes(res.ok ? { ok: true, ...res.data } : { ok: false, error: res.error }, res.status);
      }

      // 10. 手動觸發測試 Teams 明日課程推播
      if (path === '/api/admin/teams/test-notify' && request.method === 'POST') {
        const result = await sendTomorrowCoursesToTeams(env);
        return jsonRes({ ok: true, result });
      }

      return jsonRes({ ok: false, error: '找不到對應的 API 路徑' }, 404);
    } catch (err) {
      return jsonRes({ ok: false, error: err.message || '伺服器內部錯誤' }, 500);
    }
  },

  // 每日 09:00 (UTC 01:00) 自動執行：依據課程清單發送隔日課程至 Teams
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendTomorrowCoursesToTeams(env));
  }
};
