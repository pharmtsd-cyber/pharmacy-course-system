// 產生簡易 HMAC-SHA256 簽章 Token（使用 Web Crypto API，無需外部套件）
const textEncoder = new TextEncoder();

async function signPayload(payloadObj, secret) {
  const payloadB64 = btoa(unescape(encodeURIComponent(JSON.stringify(payloadObj))));
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret || 'dev-secret-change-in-prod'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyToken(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sigB64] = token.split('.');
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret || 'dev-secret-change-in-prod'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const sigBytes = Uint8Array.from(atob(sigB64), (c) => c.charCodeAt(0));
  const valid = await crypto.subtle.verify('HMAC', key, sigBytes, textEncoder.encode(payloadB64));
  if (!valid) return null;

  const data = JSON.parse(decodeURIComponent(escape(atob(payloadB64))));
  if (!data.exp || Date.now() > data.exp) return null;
  return data;
}

// 跨 femh-users-db 登入驗證
export async function loginWithUsersDb(env, { user_id, password }) {
  if (!user_id || !password) {
    return { ok: false, status: 400, error: '請輸入員工編號與密碼' };
  }

  const user = await env.DB_USERS.prepare(
    `SELECT user_id, name, email, status, department, mgmt_role, student_role, teacher_role, is_admin, password
     FROM users
     WHERE user_id = ?`
  ).bind(String(user_id).trim()).first();

  if (!user || String(user.password) !== String(password)) {
    return { ok: false, status: 401, error: '員工編號或密碼錯誤' };
  }

  if (user.status && user.status !== '在職') {
    return { ok: false, status: 403, error: `此帳號狀態為「${user.status}」，無法登入` };
  }

  const isEduAdmin = user.is_admin === '是' || user.department === '藥學教育組';

  const tokenPayload = {
    user_id: user.user_id,
    name: user.name,
    department: user.department || '',
    is_edu_admin: isEduAdmin,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000 // 7 天有效
  };

  const token = await signPayload(tokenPayload, env.JWT_SECRET);

  return {
    ok: true,
    status: 200,
    data: {
      token,
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        department: user.department,
        mgmt_role: user.mgmt_role,
        is_edu_admin: isEduAdmin
      }
    }
  };
}

// 從 Request Header 取得目前登入使用者
export async function getCurrentUser(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return await verifyToken(token, env.JWT_SECRET);
}
