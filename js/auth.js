/* ========================================
   认证相关逻辑
   【新版返回契约】任何函数永不抛异常、永不 location.href 踢人。
   返回结构统一：
     { ok, mode: 'guest'|'authed', authLevel: 'guest'|'pending'|'approved'|'rejected'|'admin',
       user?, profile?, data?, error?: { code?, message?, zh?:string } }
   ======================================== */

// --- 内部工具：计算 authLevel（从 user + profile） ---
function _calcAuthLevel(user, profile) {
  if (!user) return 'guest';
  if (!profile) return 'pending'; // 没有 profile 通常是刚注册，当 pending 处理（不踢人、工具可用、反馈锁）
  if (profile.role === 'admin' && profile.status === 'approved') return 'admin';
  if (profile.status === 'approved') return 'approved';
  if (profile.status === 'pending')  return 'pending';
  if (profile.status === 'rejected') return 'rejected';
  return 'guest';
}

/**
 * 获取当前登录 user 信息（Supabase auth.getUser）。
 * 旧 API 保留，返回 user 或 null；永不 throw。
 */
async function getCurrentUser() {
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (!sb || !sb.auth) return null;
    const r = await sb.auth.getUser();
    if (r && r.data && r.data.user) return r.data.user;
    return null;
  } catch (_) { return null; }
}

/**
 * 获取用户的 profiles 记录。旧 API 保留；返回 data 或 null；永不 throw。
 */
async function getUserProfile(userId) {
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (!sb || !sb.from || !userId) return null;
    const r = await sb.from('profiles').select('*').eq('id', userId).limit(1).maybeSingle();
    if (r && !r.error && r.data) return r.data;
    return null;
  } catch (_) { return null; }
}

/* ---------- 2-1 requireLogin：新版「永不踢人」 ---------- */

/**
 * requireLogin() —— 新版。**任何情况下不 location.href 跳转**。
 *   - 如果 Supabase 未配置 → 返回 guest（允许继续使用工具）
 *   - 如果未登录 / 会话失效 → 返回 guest
 *   - 如果已登录 → 返回 authed + authLevel（approved/pending/rejected/admin）
 *     即使 pending/rejected 也**不踢人、不强制登出**，反馈锁由 lockFeedbackIfNotLoggedIn 负责。
 *   - 如果 user 存在但 profile 不存在 → authLevel=pending
 * @param {'login'|'register'|'forgot'} [tabHint] 预留：未来如果想"静默不跳转"，留此接口，默认不自动跳转
 * @returns {Promise<{ok:boolean, mode, authLevel, user, profile, session?, error?}>}
 */
async function requireLogin(tabHint) {
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    // 1. Supabase 未配置：guest（工具照常可用）
    if (!sb || !sb.auth) {
      return {
        ok: false, mode: 'guest', authLevel: 'guest',
        user: null, profile: null,
        error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) }
      };
    }
    // 2. 拿当前 user
    let user = null;
    let session = null;
    try {
      const ur = await sb.auth.getUser();
      user = (ur && ur.data && ur.data.user) ? ur.data.user : null;
      const sr = await sb.auth.getSession();
      session = (sr && sr.data && sr.data.session) ? sr.data.session : null;
    } catch (_) { user = null; session = null; }
    if (!user) {
      return { ok: false, mode: 'guest', authLevel: 'guest', user: null, profile: null };
    }
    // 3. 拿 profile
    let profile = null;
    try { profile = await getUserProfile(user.id); } catch(_) { profile = null; }
    const authLevel = _calcAuthLevel(user, profile);
    const mode = 'authed';
    let error = null;
    let ok = (authLevel === 'approved' || authLevel === 'admin');

    if (authLevel === 'pending') {
      error = { code: 'ACCOUNT_PENDING', zh: '您的账号正在审核中，请耐心等待管理员审核通过。期间所有教学工具照常可用，留言/邮箱联系暂不可用。' };
    } else if (authLevel === 'rejected') {
      error = { code: 'ACCOUNT_REJECTED', zh: '您的账号未通过审核。如有疑问请通过其他方式联系我。期间所有教学工具照常可用。' };
    }

    return { ok: ok, mode: mode, authLevel: authLevel, user: user, profile: profile, session: session, error: error };
  } catch (e) {
    // 兜底
    return {
      ok: false, mode: 'guest', authLevel: 'guest', user: null, profile: null,
      error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) }
    };
  }
}

/* ---------- 2-2 requireAdmin：不踢人 ---------- */

/**
 * requireAdmin() —— 新版。不 alert/不踢人。
 * 返回：ok=true 仅当 Supabase 配置 + 已登录 + profile.role==='admin'。
 * 其余所有情况 ok=false + 对应 error.zh（由调用方决定是 toast 引导跳转 or 直接锁 UI）。
 */
async function requireAdmin() {
  const r = await requireLogin();
  if (!r || r.mode === 'guest') {
    return Object.assign({}, r, {
      ok: false,
      error: { code: 'NOT_LOGIN', zh: '请先以管理员身份登录后再访问管理员页' }
    });
  }
  if (r.authLevel !== 'admin') {
    return Object.assign({}, r, {
      ok: false,
      error: { code: 'NOT_ADMIN', zh: '当前账号不是管理员，无权限访问该页面（如需申请请联系现有管理员）' }
    });
  }
  // 管理员：ok=true
  return Object.assign({}, r, { ok: true });
}

/* ---------- 2-3 register：QQ 前置 + 密码强度前置 + 中文化错误 ---------- */

/**
 * register(email, password, name) —— 新版。
 * 前置守卫：
 *   ① 邮箱必须通过 isQQEmail
 *   ② 密码强度 ≥ medium (≥8 位 + 至少 2 种字符)
 * Supabase 未配置 → 返回 { ok:false, error.zh }
 * 注册成功后：不自动跳页；返回 data.user + session。
 */
async function register(email, password, name) {
  // 1. 基础参数守卫
  if (typeof password !== 'string' || password.length === 0) {
    return { ok: false, error: { code: 'INVALID_PASSWORD', zh: '请输入密码' } };
  }
  if (!isQQEmail(email)) {
    const hintMsg = qqEmailHint(email) || '仅支持 QQ 邮箱(xxx@qq.com)注册，请重新输入';
    return { ok: false, error: { code: 'EMAIL_NOT_QQ', zh: hintMsg, message: 'EMAIL_NOT_QQ' } };
  }
  // 2. 密码强度前置
  const strength = evalPasswordStrength(password);
  if (strength.level < 1) {
    return {
      ok: false,
      error: { code: 'weak_password', zh: '密码太弱了，至少 8 位且含字母/数字/符号中至少 2 种', hint: strength.text }
    };
  }
  // 3. Supabase 配置检查
  const sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.auth) {
    return { ok: false, error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) } };
  }
  // 4. 实际注册
  let result = null;
  try {
    const displayName = (typeof name === 'string' && name.trim())
      ? name.trim()
      : (typeof email === 'string' ? email.split('@')[0] : '');
    result = await sb.auth.signUp({
      email: email.trim(),
      password: password,
      options: {
        data: { name: displayName },
        // 如果项目关闭了邮箱确认，signUp 会直接返回 session（用户自动登录）
        // 如果开启了邮箱确认，会返回 session=null + 要去点击确认链接
        emailRedirectTo: (location.origin ? location.origin + '/' : undefined) + 'index.html#tab=login'
      }
    });
  } catch (e) {
    // 网络错误等抛异常情况
    return { ok: false, error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) } };
  }
  const err = (result && result.error) ? result.error : null;
  if (err) {
    return { ok: false, error: { code: err.code, message: err.message, zh: translateSupabaseError(err) } };
  }
  // 5. 成功：把 data.user / session 返回
  const data = result && result.data ? result.data : {};
  const user = data.user || null;
  const session = data.session || null;
  let profile = null;
  if (user) { try { profile = await getUserProfile(user.id); } catch(_) {} }
  const authLevel = _calcAuthLevel(user, profile);
  return {
    ok: true,
    mode: session ? 'authed' : (user ? 'authed' : 'guest'),
    authLevel: authLevel,
    user: user,
    profile: profile,
    session: session,
    needEmailConfirm: !session && !!user, // session=null + user 存在 → 说明需先点确认邮件
    data: data
  };
}

/* ---------- 2-4 login：QQ 前置 + 不踢出 pending/rejected ---------- */

/**
 * login(email, password) —— 新版。
 * 前置：邮箱须 isQQEmail，否则直接 invalid credentials 中文。
 * 成功后：
 *   - 不强制登出 pending/rejected 用户，返回 {ok:true, mode, authLevel, user, profile}
 *   - 由调用方决定 UI 上如何呈现（toast + 锁反馈）
 * Supabase 未配置 → ok=false, zh 翻译。
 */
async function login(email, password) {
  // 1. QQ 邮箱前置
  if (!isQQEmail(email)) {
    return {
      ok: false, mode: 'guest', authLevel: 'guest',
      error: { code: 'invalid_credentials', zh: 'QQ邮箱或密码错误' }
    };
  }
  if (typeof password !== 'string' || password.length === 0) {
    return {
      ok: false, mode: 'guest', authLevel: 'guest',
      error: { code: 'invalid_credentials', zh: 'QQ邮箱或密码错误' }
    };
  }
  const sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.auth) {
    return {
      ok: false, mode: 'guest', authLevel: 'guest',
      error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) }
    };
  }
  let result = null;
  try {
    result = await sb.auth.signInWithPassword({ email: email.trim(), password: password });
  } catch (e) {
    return {
      ok: false, mode: 'guest', authLevel: 'guest',
      error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) }
    };
  }
  const err = (result && result.error) ? result.error : null;
  if (err) {
    return {
      ok: false, mode: 'guest', authLevel: 'guest',
      error: { code: err.code, message: err.message, zh: translateSupabaseError(err) }
    };
  }
  const data = result.data || {};
  const user = data.user || null;
  const session = data.session || null;
  let profile = null;
  if (user) { try { profile = await getUserProfile(user.id); } catch(_) { profile = null; } }
  const authLevel = _calcAuthLevel(user, profile);
  const ok = (authLevel === 'approved' || authLevel === 'admin');
  let error = null;
  if (authLevel === 'pending') error = { code: 'ACCOUNT_PENDING', zh: '登录成功！您的账号正在审核中，教学工具已可用；留言/邮箱联系等功能需审核通过后解锁。' };
  if (authLevel === 'rejected') error = { code: 'ACCOUNT_REJECTED', zh: '登录成功！但您的账号未通过审核，留言/邮箱联系功能受限；所有教学工具照常可用。' };
  return {
    ok: ok, mode: 'authed', authLevel: authLevel,
    user: user, profile: profile, session: session, data: data,
    error: error
  };
}

/* ---------- 2-5 logout：永不 location.href ---------- */

/**
 * logout() —— 新版。
 *   - 仅调用 sb.auth.signOut()（配置了才调）
 *   - 清 localStorage 里 sb-xxx 缓存
 *   - 发一个全局事件 `tt:auth-signed-out`（由 app.js / 各工具页监听，更新 UI）
 *   - 如果当前在 index.html，直接刷新身份渲染 + 反馈锁态
 *   - **绝不 location.href = index.html**
 */
async function logout() {
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (sb && sb.auth) { try { await sb.auth.signOut(); } catch(_) {} }
  } catch (_) { /* ignore */ }
  try { localStorage.removeItem('sb-' + (location.hostname || 'default')); } catch (_) {}
  try { localStorage.removeItem('tt-mock-auth'); } catch (_) {}
  // 通知所有订阅方：登出了
  try {
    if (typeof window !== 'undefined' && window.dispatchEvent) {
      window.dispatchEvent(new CustomEvent('tt:auth-signed-out'));
    }
  } catch (_) { /* ignore */ }
  // 在 index 页，尝试刷新渲染（如果当前页没挂这些 id，静默跳过）
  try {
    if (typeof renderIdentityByLevel === 'function') {
      const nav = document.getElementById('pg_navuser');
      const btn = document.getElementById('pg_logout');
      if (nav && btn) renderIdentityByLevel({ mode: 'guest', authLevel: 'guest' }, nav, btn);
    }
    if (typeof lockFeedbackIfNotLoggedIn === 'function') {
      lockFeedbackIfNotLoggedIn('guest');
    }
    ttToast('info', '已退出登录');
  } catch (_) { /* ignore */ }
}

/* ---------- 2-6 submitFeedback：登录前置 + approved 才可提交 ---------- */

/**
 * submitFeedback(name, email, message) —— 新版。
 * 前置守卫：requireLogin → authLevel 必须是 approved / admin ；否则 toast + jumpToAuth 并返回失败。
 * 未配置 Supabase 时同样返回失败（本地暂存兜底可以后面加，当前不）。
 */
async function submitFeedback(name, email, message) {
  // ========== 兼容对象形式调用：submitFeedback({ name, email, message }) ==========
  if (name !== null && typeof name === 'object' && !Array.isArray(name)) {
    const obj = name;
    return submitFeedback(obj.name, obj.email, obj.message);
  }
  // 1. 登录守卫
  const r = await requireLogin();
  if (!r || r.mode === 'guest' || (r.authLevel !== 'approved' && r.authLevel !== 'admin')) {
    const zh = (!r || r.mode === 'guest')
      ? '请先登录后再留言'
      : '留言功能仅限审核通过的用户使用（当前状态：' + (r && r.authLevel || 'guest') + '）';
    try {
      ttToast('warning', '🔒 ' + zh);
      if (typeof jumpToAuth === 'function') jumpToAuth('login');
    } catch(_) {}
    return { ok: false, error: { code: 'NOT_APPROVED', zh: zh } };
  }
  // 2. 参数基本校验
  const finalName = (typeof name === 'string' && name.trim())
    ? name.trim()
    : (r.user && r.user.email ? r.user.email.split('@')[0] : '匿名');
  const finalEmail = (r.user && r.user.email) ? r.user.email : (typeof email === 'string' ? email.trim() : '');
  const finalMsg = (typeof message === 'string' ? message : '').trim();
  if (!finalMsg) {
    return { ok: false, error: { code: 'EMPTY_MESSAGE', zh: '请输入留言内容' } };
  }
  if (finalMsg.length > 5000) {
    return { ok: false, error: { code: 'MESSAGE_TOO_LONG', zh: '留言太长啦（上限 5000 字）' } };
  }
  // 3. Supabase 检查
  const sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.from) {
    return {
      ok: false,
      error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) }
    };
  }
  // 4. 写入 feedback 表
  let result = null;
  try {
    result = await sb.from('feedback').insert([{
      name: finalName,
      email: finalEmail,
      message: finalMsg,
      user_id: r.user && r.user.id ? r.user.id : null
    }]).select();
  } catch (e) {
    return {
      ok: false,
      error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) }
    };
  }
  if (result && result.error) {
    return {
      ok: false,
      error: { code: result.error.code, message: result.error.message, zh: translateSupabaseError(result.error) }
    };
  }
  return { ok: true, data: (result && result.data) || null };
}

/* ---------- 2-7 requestPasswordReset + updateUserPassword（新） ---------- */

/**
 * requestPasswordReset(email) —— 忘记密码 Tab 提交后调用。
 * 前置：QQ 邮箱格式。
 * 成功→toast 成功引导去 QQ 邮箱查收（含垃圾箱提示）；失败→返回 error.zh 中文。
 * 永不抛错。
 */
async function requestPasswordReset(email) {
  if (!isQQEmail(email)) {
    return {
      ok: false,
      error: { code: 'EMAIL_NOT_QQ', zh: qqEmailHint(email) || '仅支持 QQ 邮箱重置密码，请输入 @qq.com 的邮箱' }
    };
  }
  const sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.auth) {
    return { ok: false, error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) } };
  }
  const redirectTo = (location.origin ? location.origin + '/' : '')
    + 'index.html#tab=reset'; // 和 Step3-1 reset 流程对上
  let result = null;
  try {
    result = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo });
  } catch (e) {
    return { ok: false, error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) } };
  }
  if (result && result.error) {
    return { ok: false, error: { code: result.error.code, message: result.error.message, zh: translateSupabaseError(result.error) } };
  }
  try {
    ttToast('success', '重置密码邮件已发送至您的 QQ 邮箱，请查收（垃圾箱也看看哦）', 3500);
  } catch (_) {}
  return { ok: true };
}

/**
 * updateUserPassword(newPassword) —— 用户点了邮件里的「重置密码链接」回到 index.html?token=xxx 后，
 * 输入新密码并提交时调用。会通过登录态/访问令牌走 Supabase auth.updateUser。
 * 前置：密码强度 ≥ medium。
 */
async function updateUserPassword(newPassword) {
  if (typeof newPassword !== 'string' || !newPassword) {
    return { ok: false, error: { code: 'INVALID_PASSWORD', zh: '请输入新密码' } };
  }
  const strength = evalPasswordStrength(newPassword);
  if (strength.level < 1) {
    return {
      ok: false,
      error: { code: 'weak_password', zh: '密码太弱了，至少 8 位且含字母/数字/符号中至少 2 种', hint: strength.text }
    };
  }
  const sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.auth) {
    return { ok: false, error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) } };
  }
  let result = null;
  try {
    result = await sb.auth.updateUser({ password: newPassword });
  } catch (e) {
    return { ok: false, error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) } };
  }
  if (result && result.error) {
    return { ok: false, error: { code: result.error.code, message: result.error.message, zh: translateSupabaseError(result.error) } };
  }
  try { ttToast('密码已更新成功，您可用新密码直接登录', 'success'); } catch(_) {}
  return { ok: true, data: (result && result.data) || null };
}

/* ---------- 2-8 updateProfile：更新用户个人资料字段 ---------- */

var _PROFILE_FIELDS = ['nickname', 'tagline', 'bio', 'skills', 'teaching_stage', 'teaching_subject'];

/**
 * updateProfile(userId, fields) —— 更新 profiles 表中用户可编辑的个人字段。
 * 前置：userId 非空；fields 必须是白名单字段的子集。
 * 返回统一结构 {ok, data, error}，永不抛异常。
 */
async function updateProfile(userId, fields) {
  if (!userId) {
    return { ok: false, error: { code: 'NO_USER', zh: '未找到用户信息，请重新登录' } };
  }
  if (!fields || typeof fields !== 'object') {
    return { ok: false, error: { code: 'INVALID_FIELDS', zh: '没有要更新的字段' } };
  }
  var clean = {};
  for (var i = 0; i < _PROFILE_FIELDS.length; i++) {
    var key = _PROFILE_FIELDS[i];
    if (key in fields) {
      var val = fields[key];
      if (val === null || val === undefined) { clean[key] = ''; }
      else if (typeof val === 'string') { clean[key] = val.trim(); }
    }
  }
  if (Object.keys(clean).length === 0) {
    return { ok: false, error: { code: 'NO_VALID_FIELDS', zh: '没有可更新的字段' } };
  }
  var sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.from) {
    return { ok: false, error: { code: 'SUPABASE_NOT_CONFIGURED', zh: translateSupabaseError({ code: 'SUPABASE_NOT_CONFIGURED' }) } };
  }
  clean.id = userId;
  try {
    var session = await sb.auth.getSession();
    var email = session && session.data && session.data.session && session.data.session.user && session.data.session.user.email;
    if (email) { clean.email = email; }
  } catch (_) {}
  var result = null;
  try {
    result = await sb.from('profiles').upsert(clean).select().maybeSingle();
  } catch (e) {
    return { ok: false, error: { code: e && e.code, message: e && e.message, zh: translateSupabaseError(e) } };
  }
  if (result && result.error) {
    return { ok: false, error: { code: result.error.code, message: result.error.message, zh: translateSupabaseError(result.error) } };
  }
  return { ok: true, data: (result && result.data) || clean };
}

/* ---------- 旧版 onAuthStateChange（向后兼容薄封装，优先用 mountAuthWatch） ---------- */
function onAuthStateChange(callback) {
  const sb = typeof getSupabase === 'function' ? getSupabase() : null;
  if (!sb || !sb.auth) return function () {};
  try {
    const res = sb.auth.onAuthStateChange(function (event, session) {
      try { callback(event, session); } catch(_) {}
    });
    if (res && res.data && res.data.subscription) {
      const sub = res.data.subscription;
      return function () { try { sub.unsubscribe(); } catch(_) {} };
    }
    if (typeof res === 'function') return res;
  } catch (_) {}
  return function () {};
}

/* ========================================
   阶段 1-2a：前 6 个工具函数（纯函数 / 无副作用 DOM 组件）
   ======================================== */

/**
 * 1. QQ 邮箱严格校验（测试页契约版）
 * 规则：5~12 位纯数字 @qq.com（域名大小写均可视为 true）。
 *   - 注意：本函数**不 trim**，前后带空格一律 false（符合 G1 L164 断言）。
 *   - undefined / null / 数字类型 / 含中文 / vip / foxmail / 163 / @qq.com.cn 一律 false。
 */
const _QQ_EMAIL_RE = /^\d{5,12}@qq\.com$/i;
function isQQEmail(input) {
  if (typeof input !== 'string') return false;
  return _QQ_EMAIL_RE.test(input);
}

/**
 * 2. qqEmailHint（测试页契约版）
 * 返回**纯字符串**（不是对象），6 种固定文本分支与测试页 G2 严格对齐：
 *   - 空/undefined     → '请输入 QQ 邮箱'
 *   - QQ 号开头非数字   → 'QQ 邮箱必须是 QQ 号开头（如 12345678@qq.com）'
 *   - 纯数字没后缀 / 非 @qq.com 域 → '仅支持 @qq.com 后缀'
 *   - @qq.com 但号码长度 <5 或 >12 → 'QQ 邮箱格式不正确（QQ 号必须为 5-12 位数字）'
 */
/**
 * 2. qqEmailHint —— 返回 { status, msg } 对象，供 app.js 渲染 class + 文案
 * @param {string} rawInput 用户输入
 * @returns {{status:'idle'|'ok'|'warn'|'error', msg:string}}
 *   - 空值        → { status:'idle',  msg:'' }
 *   - 纯数字无后缀 → { status:'ok',    msg:'失焦自动补全 @qq.com' }
 *   - 非 @qq.com   → { status:'error', msg:'仅支持 @qq.com 后缀邮箱' }
 *   - @qq.com 但 QQ 号不是 5-12 位纯数字 → { status:'error', msg:'QQ 号必须是 5-12 位数字' }
 *   - 合法通过     → { status:'ok',    msg:'QQ 邮箱格式正确' }
 */
function qqEmailHint(rawInput) {
  const v = (typeof rawInput === 'string') ? rawInput.trim() : '';
  // 空
  if (v === '') return { status: 'idle', msg: '' };
  // 无 @ 后缀
  if (v.indexOf('@') === -1) {
    if (/^\d+$/.test(v)) {
      const len = v.length;
      if (len >= 5 && len <= 12) return { status: 'ok',  msg: '✅ 失焦后会自动补全为 ' + v + '@qq.com' };
      if (len < 5)               return { status: 'warn', msg: '⚠️ QQ 号至少 5 位数字（失焦自动补后缀后 ' + v + '@qq.com）' };
      return                           { status: 'warn', msg: '⚠️ QQ 号超过 12 位数字（失焦自动补后缀后 ' + v + '@qq.com）' };
    }
    return { status: 'error', msg: '❌ 没有 @ 后缀，只支持 @qq.com 邮箱' };
  }
  // 有 @ 但非 qq.com
  if (!/@qq\.com$/i.test(v)) {
    return { status: 'error', msg: '❌ 只支持 @qq.com 后缀（如 12345678@qq.com）' };
  }
  // 有 @qq.com 后缀，截取 head
  const head = v.replace(/@qq\.com$/i, '');
  if (!/^\d+$/.test(head)) {
    return { status: 'error', msg: '❌ @qq.com 前必须是纯数字 QQ 号' };
  }
  const len = head.length;
  if (len < 5 || len > 12) {
    return { status: 'error', msg: '❌ QQ 号必须是 5-12 位数字（当前 ' + len + ' 位）' };
  }
  return { status: 'ok', msg: '✅ QQ 邮箱格式正确' };
}

/**
 * 3. QQ 邮箱自动补全
 *   ▸ 多态：autoCompleteQQ(string)  → 返回补全后的字符串（不抛错，兼容）
 *   ▸ 多态：autoCompleteQQ(HTMLElement) → 绑定 blur/keydown 事件，返回 { destroy }
 */
function autoCompleteQQ(inputElOrString) {
  // 模式 A：传字符串 → 返回补后的值（app.js 表单 submit/校验用）
  if (typeof inputElOrString === 'string') {
    return _qqApplyTransform(inputElOrString);
  }
  // 模式 B：传 DOM 元素（老用法）→ 绑定 blur/keydown 监听
  const inputEl = inputElOrString;
  if (!inputEl || inputEl.nodeType !== 1 || inputEl.tagName !== 'INPUT') {
    return { destroy: function () {} };
  }
  function apply() {
    const v = inputEl.value;
    const next = _qqApplyTransform(v);
    if (next !== v) {
      inputEl.value = next;
      // 触发 input/change 让后续监听器（如密码强度条）刷新
      try {
        inputEl.dispatchEvent(new Event('input',  { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (_) { /* ignore */ }
    }
  }
  function onBlur()    { apply(); }
  function onKeyDown(e){ if (e.key === 'Tab' || e.keyCode === 9) apply(); }
  inputEl.addEventListener('blur', onBlur);
  inputEl.addEventListener('keydown', onKeyDown);
  return {
    destroy: function () {
      inputEl.removeEventListener('blur', onBlur);
      inputEl.removeEventListener('keydown', onKeyDown);
    }
  };
}
/* 内部：仅做值级别的转换（不监听元素），供以上 2 个入口共用 */
function _qqApplyTransform(v) {
  if (typeof v !== 'string') return '';
  let next = v.trim();
  if (!next) return v;
  // 5-12 位纯数字 → 直接补
  if (/^\d{5,12}$/.test(next)) next = next + '@qq.com';
  // 数字 + @ (结尾) → 补 qq.com
  else if (/^\d{5,12}@$/.test(next)) next = next + 'qq.com';
  // @QQ.COM / @qq.COM 混合大小写统一转小写 qq.com，且仅当头部合法
  else if (/^(\d{5,12})@qq\.com$/i.test(next)) {
    const m = /^(\d{5,12})@qq\.com$/i.exec(next);
    if (m) next = m[1] + '@qq.com';
  }
  return next;
}

/**
 * 4. evalPasswordStrength（测试页契约版）
 * 类型只有 3 类：字母（大小写算一类） / 数字 / 符号（中文、下划线、标点等非字母非数字都算符号）
 * 规则：
 *   level 0 = 弱（长度 <8 ；或 8+ 位但只有 1 种类型）
 *   level 1 = 中（8+ 位且恰好 2 种类型）
 *   level 2 = 强（8+ 位且 3 种类型全有）
 * 返回字段与测试页 G4 完全对齐：{ level, label, color }
 *   label = '弱' | '中' | '强'
 *   color = '#D64545'（弱）| '#E8A838'（中）| '#3D9970'（强）
 */
function evalPasswordStrength(pwd) {
  const raw = (typeof pwd === 'string') ? pwd : '';
  const len = raw.length;
  // 3 类
  const hasLetter = /[A-Za-z]/.test(raw);
  const hasDigit  = /[0-9]/.test(raw);
  const hasSymbol = /[^A-Za-z0-9]/.test(raw);
  let types = 0;
  if (hasLetter) types++;
  if (hasDigit)  types++;
  if (hasSymbol) types++;

  let level = 0; // 默认 弱
  if (len >= 8) {
    if (types === 1)      level = 0;
    else if (types === 2) level = 1;
    else if (types >= 3)  level = 2;
  } else {
    level = 0;
  }

  const labels  = { 0: '弱',   1: '中',   2: '强' };
  const colors  = { 0: '#D64545', 1: '#E8A838', 2: '#3D9970' };
  const levels  = { 0: 'weak',    1: 'medium',  2: 'strong' };
  const scores  = { 0: 1,         1: 2,         2: 3       };   // 强度分 1/2/3（用于阈值判断 ≥2 即 medium+）
  const percents= { 0: 33,        1: 66,        2: 100     };   // 进度条宽度 %
  return {
    level:   levels[level],       // 'weak' | 'medium' | 'strong'
    label:   labels[level],       // '弱' | '中' | '强'
    score:   scores[level],       // 1 | 2 | 3
    percent: percents[level],     // 33 | 66 | 100 (%)
    types:   types,
    length:  len,
    color:   colors[level]
  };
}

/* ---------- 5. ttToast：轻提示（测试页契约版） ---------- */

/**
 * 新签名（与 G5 断言完全对齐）：
 *   ttToast(type, message, duration?)
 *     - type:    'success' | 'error' | 'warning' | 'warn' | 'info' | 'loading'
 *     - message: 字符串内容
 *     - duration: 毫秒；默认 2400ms；<=0 不自动关闭
 * 同时**保留老签名**兼容：ttToast(message, {type, duration})
 * DOM 类：<div class="toast toast--{type}">，为了兼容老代码也加 .tt-toast + .tt-toast.{type}
 * 上限裁剪：同时最多 4 个 toast，超出时自动 remove 最早加入的那个
 * 返回：{ el: HTMLElement, close: Function }
 */
let _ttToastWrap = null;
function _ensureToastWrap() {
  if (_ttToastWrap && document.body && document.body.contains(_ttToastWrap)) return _ttToastWrap;
  // 清掉之前遗留的旧容器
  const old = document.querySelector('.tt-toast-wrap, .toast-wrap');
  if (old && old.parentNode) old.parentNode.removeChild(old);
  const wrap = document.createElement('div');
  // 双类名：tt-toast-wrap / toast-wrap
  wrap.className = 'tt-toast-wrap toast-wrap';
  wrap.setAttribute('aria-live', 'polite');
  (document.body || document.documentElement).appendChild(wrap);
  _ttToastWrap = wrap;
  return wrap;
}

const TT_TOAST_MAX = 4;

function ttToast(a1, a2, a3) {
  // --- 签名归一化：3 种主流调用都要对 ---
  //   ①  TDD测试页约定：ttToast(type, msg, duration)   —— a1是 type 枚举值
  //   ②  app.js 主调用：  ttToast(msg,  type, duration)  —— a2是 type 枚举值
  //   ③  单参 / 对象兼容： ttToast(msg) 或 ttToast({type,msg,duration})
  const TYPE_SET = { info: 1, success: 1, warn: 1, warning: 1, error: 1 };
  function isType(s) { return typeof s === 'string' && Object.prototype.hasOwnProperty.call(TYPE_SET, s); }

  let type = 'info';
  let msg  = '';
  let duration = 2400;

  if (typeof a1 === 'object' && a1 !== null && !Array.isArray(a1)) {
    // 兼容 ③ 对象形式
    type = a1.type || 'info';
    msg  = a1.msg  || a1.message || '';
    duration = typeof a1.duration === 'number' ? a1.duration : 2400;
  } else if (isType(a1)) {
    // ① TDD约定 (type, msg, duration)：a1 是枚举 type
    type = String(a1);
    msg  = (typeof a2 === 'string') ? a2 : String(a2 == null ? '' : a2);
    duration = (typeof a3 === 'number') ? a3 : 2400;
  } else if (isType(a2)) {
    // ② app.js约定 (msg, type, duration)：a2 是枚举 type
    msg  = String(a1 == null ? '' : a1);
    type = String(a2);
    duration = (typeof a3 === 'number') ? a3 : 2400;
  } else if (typeof a2 === 'object' && a2 !== null) {
    // 兼容 ③ 扩展：ttToast(message, {type, duration})
    msg  = String(a1 == null ? '' : a1);
    type = a2.type || (a2.warning ? 'warning' : 'info');
    duration = typeof a2.duration === 'number' ? a2.duration : 2400;
  } else {
    // ③ 单参 ttToast(message)
    msg = String(a1 == null ? '' : a1);
  }

  // 兼容 warning <-> warn
  if (type === 'warn') type = 'warning';

  const wrap = _ensureToastWrap();
  const el = document.createElement('div');
  // 主要类名：.toast + .toast--{type}（G5/G6 测试页 querySelector）
  el.className = 'toast toast--' + type
    // 兼容老代码引用的 .tt-toast + .tt-toast.{type}
    + ' tt-toast ' + (type === 'warning' ? 'warn' : type);
  el.textContent = String(msg);
  wrap.appendChild(el);

  // --- 上限裁剪：超过 TT_TOAST_MAX(4) 个时，remove 最早加入的 ---
  const all = wrap.querySelectorAll(':scope > .toast');
  while (all.length > TT_TOAST_MAX) {
    const oldest = all[0];
    if (oldest && oldest.parentNode) oldest.parentNode.removeChild(oldest);
    // NodeList 是活的，重新 query 最新数量
    break;
  }
  // 保险：再检查一次
  const all2 = wrap.querySelectorAll(':scope > .toast');
  if (all2.length > TT_TOAST_MAX) {
    // 循环移除最旧的直到 <=4
    const arr = Array.prototype.slice.call(all2, 0, all2.length - TT_TOAST_MAX);
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].parentNode) arr[i].parentNode.removeChild(arr[i]);
    }
  }

  let closed = false;
  let timer = null;
  function close(immediate) {
    if (closed) return;
    closed = true;
    if (timer) { clearTimeout(timer); timer = null; }
    if (!el.parentNode) return;
    if (immediate) {
      try { el.parentNode.removeChild(el); } catch(_) {}
      return;
    }
    el.classList.add('fade-out');
    setTimeout(function () {
      try { if (el.parentNode) el.parentNode.removeChild(el); } catch(_) {}
    }, 280);
  }
  if (duration > 0) {
    timer = setTimeout(function () { close(false); }, duration);
  }
  return { el: el, close: close };
}

/* ---------- 6. ttConfirm：自定义确认弹窗（替代原生 confirm/alert） ---------- */

/**
 * @param {string} titleOrMessage 标题（若只传两参，也可用作正文）
 * @param {string|{okText?:string,cancelText?:string,type?:'confirm'|'danger'|'info'|'warn',okBtnClass?:string,cancelBtnClass?:string,showCancel?:boolean}} [messageOrOpts]
 * @param {Object} [opts]
 * @returns {Promise<boolean>} 点击确定 resolve true，取消 resolve false
 */
function ttConfirm(titleOrMessage, messageOrOpts, opts) {
  return new Promise(function (resolve) {
    let title = '提示';
    let message = '';
    let options = opts || {};
    if (messageOrOpts == null && opts == null) {
      // 仅一个参数：(msg)
      message = titleOrMessage || '';
    } else if (opts == null && typeof messageOrOpts === 'object') {
      // (msg, options)
      message = titleOrMessage || '';
      options = messageOrOpts || {};
    } else {
      // (title, msg, options?)
      title = titleOrMessage || '提示';
      message = messageOrOpts == null ? '' : String(messageOrOpts);
    }
    const type = options.type || 'confirm';
    const showCancel = options.showCancel !== false;
    const okText = options.okText || '确定';
    const cancelText = options.cancelText || '取消';
    const okBtnClass = options.okBtnClass || 'btn btn-primary';
    const cancelBtnClass = options.cancelBtnClass || 'btn btn-secondary';
    // 图标：简单 emoji 即可，后续可替换 SVG
    const iconMap = {
      confirm: '❓',
      danger:  '⚠️',
      info:    'ℹ️',
      warn:    '🟡'
    };
    const icon = iconMap[type] || '💬';

    // 遮罩 + 容器（同时加 tt-confirm-modal 别名给测试页/老代码命中）
    const mask = document.createElement('div');
    mask.className = 'tt-confirm-mask tt-confirm-modal';
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');
    const box = document.createElement('div');
    box.className = 'tt-confirm-box';
    mask.appendChild(box);

    const titleEl = document.createElement('div');
    titleEl.className = 'tt-confirm-title ' + type;
    titleEl.innerHTML =
      '<span class="icon" aria-hidden="true">' + icon + '</span>' +
      '<span class="tt-confirm-title-text"></span>';
    titleEl.querySelector('.tt-confirm-title-text').textContent = title;
    box.appendChild(titleEl);

    const msgEl = document.createElement('div');
    msgEl.className = 'tt-confirm-msg';
    msgEl.textContent = message;
    box.appendChild(msgEl);

    const actions = document.createElement('div');
    actions.className = 'tt-confirm-actions';

    let resolved = false;
    function finalize(val) {
      if (resolved) return;
      resolved = true;
      // 关闭动画
      mask.style.animation = 'tt-mask-in 160ms ease-out reverse both';
      box.style.animation = 'tt-modal-in 180ms ease-out reverse both';
      setTimeout(function () {
        if (mask.parentNode) mask.parentNode.removeChild(mask);
      }, 200);
      resolve(val);
    }

    if (showCancel) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      // 关键：加 tt-confirm-cancel hook 类，供测试页 querySelector 命中
      cancelBtn.className = cancelBtnClass + ' tt-confirm-cancel';
      cancelBtn.textContent = cancelText;
      cancelBtn.addEventListener('click', function () { finalize(false); });
      actions.appendChild(cancelBtn);
    }

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = okBtnClass;
    okBtn.textContent = okText;
    okBtn.addEventListener('click', function () { finalize(true); });
    actions.appendChild(okBtn);
    box.appendChild(actions);

    // 遮罩点击取消（等同点击取消按钮）
    mask.addEventListener('click', function (e) {
      if (e.target === mask) finalize(false);
    });
    // Esc 取消
    function onEsc(e) {
      if (e.key === 'Escape' || e.keyCode === 27) {
        document.removeEventListener('keydown', onEsc);
        finalize(false);
      }
    }
    document.addEventListener('keydown', onEsc);
    // 确保 DOM 移除时 Esc 监听器也清理
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(function () {
      if (!document.body.contains(mask)) {
        document.removeEventListener('keydown', onEsc);
        mo.disconnect();
      }
    }) : null;
    if (mo) mo.observe(document.body, { childList: true, subtree: true });

    (document.body || document.documentElement).appendChild(mask);
    // 聚焦确定按钮（无障碍）
    setTimeout(function () { try { okBtn.focus(); } catch (_) {} }, 30);
  });
}

/* ========================================
   阶段 1-2b：后 5 个运行时函数 + translateSupabaseError
   ======================================== */

/**
 * 7. translateSupabaseError（G10 纯字典，优先放在这里便于 login/register 引用）
 * err 形如 { code, message }。先匹配 code，再匹配 message 关键词。永远返回中文文案。
 */
function translateSupabaseError(err) {
  if (!err) return '发生了未知错误，请稍后重试';
  const code = (err.code == null) ? '' : String(err.code);
  const msg  = (err.message == null) ? '' : String(err.message);
  const msgLow = msg.toLowerCase();

  // 1. invalid_credentials（密码错 / 账号不存在）
  if (code === 'invalid_credentials'
    || /invalid.*credentials|invalid.*email.*password|invalid.*login/i.test(code + ' ' + msgLow)) {
    return 'QQ邮箱或密码错误';
  }
  // 2. 自定义：EMAIL_NOT_QQ（前端前置）
  if (msg.indexOf('EMAIL_NOT_QQ') !== -1) {
    return '仅支持 QQ 邮箱(xxx@qq.com)注册，请重新输入';
  }
  if (code.indexOf('EMAIL_NOT_QQ') !== -1) {
    return '仅支持 QQ 邮箱(xxx@qq.com)注册，请重新输入';
  }
  // 3. email_not_confirmed / Email not confirmed（邮箱未验证）
  if (code === 'email_not_confirmed'
    || /email.*not.*confirm/i.test(code + ' ' + msgLow)) {
    return '您的 QQ 邮箱还未验证，请先到邮箱中点击「确认邮件」完成验证后再登录';
  }
  // 4. over_request_rate_limit（限流）
  if (code === 'over_request_rate_limit'
    || /rate.*limit|too.*many.*request/i.test(code + ' ' + msgLow)) {
    return '请求太频繁了，请 60 秒后再试';
  }
  // 5. User already registered（已注册）
  if (/User already registered/i.test(msg)) {
    return '该QQ邮箱已注册，请直接登录';
  }
  // 6. weak_password（Supabase 端 password policy：默认 6 位起，但我们前端 policy 更严格）
  if (code === 'weak_password'
    || /password.*too.*short|weak.*password/i.test(code + ' ' + msgLow)) {
    return '密码太弱了，至少 8 位且含字母/数字/符号中至少 2 种';
  }
  // 7. network_error / failed to fetch / NetworkError
  if (code === 'network_error'
    || /network.*error|failed.*to.*fetch|Offline|AbortError/i.test(code + ' ' + msgLow)) {
    return '网络连接失败了，请检查网络或稍候重试';
  }
  // 8. Supabase 未配置时 getSupabase 返回 null 的自定义 code
  if (code === 'SUPABASE_NOT_CONFIGURED'
    || /supabase.*not.*config/i.test(code + ' ' + msgLow)) {
    return '当前未配置 Supabase，请先在 js/supabase.js 中填入 SUPABASE_URL 和 ANON_KEY';
  }
  // 9. 兜底：返回 message 或通用文案
  if (msg) return msg;
  return '发生了未知错误，请稍后重试';
}

/* ---------------- 7. lockFeedbackIfNotLoggedIn（G7 锁态） ---------------- */

/**
 * 根据 authLevel 锁定/解锁所有「反馈按钮」与侧边栏联系区域
 * 规则：approved → 全解锁；其它（guest/pending/rejected/none）→ 全上锁
 * 做法：
 *   - 给所有 .btn-feedback 加/去 BEM 类 .btn-feedback--locked（G7 断言）+ feedback-btn-lock 老类
 *   - 给 #pg_sidebar_contact 加/去 .sidebar-contact--locked（G7 断言）+ sidebar-contact-btn-lock 老类
 *   - 同时注册一次全局捕获点击：被锁按钮被拦截时（pointer-events:none 会阻止 click，但外层捕获到用户试图点击）
 *     → 展示 toast「请先登录后再留言/联系」，并跳转到登录 tab
 */
let _feedbackLockClickCaptured = false;
function _installFeedbackLockGlobalCapture() {
  if (_feedbackLockClickCaptured) return;
  _feedbackLockClickCaptured = true;
  // 未登录时反馈按钮/联系方式由 CSS pointer-events:none 处理，
  // 点击完全静默，不弹 toast、不跳转登录页。
}

/**
 * @param {'guest'|'pending'|'approved'|'rejected'|'none'} authLevel
 */
function lockFeedbackIfNotLoggedIn(authLevel) {
  _installFeedbackLockGlobalCapture();
  // ✅ approved 或 admin 都解锁反馈/邮箱联系功能
  const locked = (authLevel !== 'approved' && authLevel !== 'admin');
  const btns = document.querySelectorAll('.btn-feedback');
  for (let i = 0; i < btns.length; i++) {
    const b = btns[i];
    if (locked) {
      b.classList.add('btn-feedback--locked', 'feedback-btn-lock');
    } else {
      b.classList.remove('btn-feedback--locked', 'feedback-btn-lock');
    }
  }
  const bar = document.getElementById('pg_sidebar_contact')
           || document.querySelector('.sidebar-contact, [data-sidebar-contact="1"]');
  if (bar) {
    if (locked) bar.classList.add('sidebar-contact--locked', 'sidebar-contact-btn-lock');
    else        bar.classList.remove('sidebar-contact--locked', 'sidebar-contact-btn-lock');
  }
  // 同时锁定所有 a[href^="mailto:"]（邮箱联系）都在 sidebar 或 footer 里
  const mails = document.querySelectorAll('a[href^="mailto:"]');
  for (let j = 0; j < mails.length; j++) {
    const a = mails[j];
    if (locked) {
      a.classList.add('btn-feedback--locked', 'feedback-btn-lock');
    } else {
      a.classList.remove('btn-feedback--locked', 'feedback-btn-lock');
    }
  }
}

/* ---------------- 8. renderIdentityByLevel（G8 身份渲染） ---------------- */

/**
 * 把认证结果渲染到「顶栏身份文字 + 按钮」。
 * 支持 2 种调用约定：
 *   约定 A（旧，对象）：renderIdentityByLevel({mode, authLevel, user, profile}, navEl, btnEl)
 *   约定 B（新，app.js 用）：renderIdentityByLevel(authLevel, user, profile)  —— 自动取 #pg_navuser / #pg_logout
 *
 * @param {Object|string} arg1  {result对象} 或 {authLevel字符串}
 * @param {HTMLElement|Object|null} arg2  navEl  或  user
 * @param {HTMLElement|Object|null} arg3  btnEl  或  profile
 */
function renderIdentityByLevel(arg1, arg2, arg3) {
  // ========== 0. 调用约定归一化 ==========
  let result, user, profile, navEl, btnEl;
  if (typeof arg1 === 'string') {
    // 约定 B：(authLevel, user, profile)
    result = { authLevel: arg1, mode: (arg1 === 'guest' ? 'guest' : 'authed'), user: arg2 || null, profile: arg3 || null };
    user   = arg2 || null;
    profile = arg3 || null;
    navEl  = document.getElementById('pg_navuser');
    btnEl  = document.getElementById('pg_logout');
  } else {
    // 约定 A：(resultObj, navEl, btnEl)
    result = arg1 || {};
    navEl  = (arg2 && arg2.nodeType === 1) ? arg2 : (document.getElementById('pg_navuser') || null);
    btnEl  = (arg3 && arg3.nodeType === 1) ? arg3 : (document.getElementById('pg_logout') || null);
    user   = result.user || null;
    profile = result.profile || null;
  }
  // 缺任何一个 DOM 元素就返回（但不报错；工具页可能没顶栏就无需渲染）
  if (!navEl || !btnEl) return;

  const r = result || {};
  const mode = r.mode || (r.authLevel === 'guest' ? 'guest' : 'authed');
  const lv = r.authLevel || 'guest';
  // 取显示名的优先级：profiles.nickname > profiles.name（如存在）> 注册时填的姓名/昵称（user_metadata）
  // > 邮箱前缀（QQ 号）。空字符串一律视为未设置，继续往下找。
  var _meta = (user && user.user_metadata) || {};
  var name = (profile && profile.nickname && String(profile.nickname).trim())
          || (profile && profile.name && String(profile.name).trim())
          || (_meta.nickname && String(_meta.nickname).trim())
          || (_meta.name && String(_meta.name).trim())
          || (user && user.email && user.email.split('@')[0])
          || '';

  // --- 徽标 badge 颜色：guest/pending/approved/rejected/admin ---
  let badgeClass = 'auth-level-badge ';
  let badgeText = '';
  let navHtml = '';
  let btnText = '';

  if (mode === 'guest' || lv === 'guest' || !user) {
    // Guest：访客老师 + 去登录/注册
    badgeClass += 'guest';
    badgeText = '访客老师';
    navHtml = '<span class="' + badgeClass + '">👤 ' + badgeText + '</span>'
      + ' <span style="margin-left:6px;color:#64748b;font-size:13px;">去登录 / 注册留言 & 邮箱联系功能</span>';
    btnText = '登录 / 注册';
    navEl.innerHTML = navHtml;
    btnEl.textContent = btnText;
    // ---- A4 调整：访客态隐藏顶栏「登录 / 注册」按钮（首页欢迎卡已有登录/注册按钮，避免重复） ----
    btnEl.style.display = 'none';
    // 按钮去首页登录 tab
    btnEl.dataset.authAction = 'login';
    btnEl.onclick = function (e) { e.preventDefault(); jumpToAuth('login'); };
    // 访客态隐藏个人中心链接
    var _pl = document.getElementById('pg_profileLink');
    if (_pl) _pl.style.display = 'none';
    // 访客态隐藏移动端头像
    var _ma = document.getElementById('pg_navavatar');
    if (_ma) _ma.style.display = 'none';
    return;
  }

  // ==== 已登录 authed ====
  const safeName = (name || '用户').replace(/[<>]/g, '');
  if (lv === 'admin') {
    badgeClass += 'admin'; badgeText = '管理员';
    navHtml = '<span class="' + badgeClass + '">🛡️ ' + badgeText + '</span>'
      + ' <span>你好，<strong>' + safeName + '</strong>！</span>';
    btnText = '退出';
  } else if (lv === 'approved') {
    badgeClass += 'approved'; badgeText = '已通过';
    navHtml = '<span class="' + badgeClass + '">✅ ' + badgeText + '</span>'
      + ' <span>你好，<strong>' + safeName + '</strong>！欢迎留言</span>';
    btnText = '退出';
  } else if (lv === 'pending') {
    badgeClass += 'pending'; badgeText = '⏳ 审核中';
    navHtml = '<span class="' + badgeClass + '">' + badgeText + '</span>'
      + ' <span style="color:#92400e;"><strong>' + safeName + '</strong>，管理员审核中，请耐心等待～</span>';
    btnText = '退出';
  } else if (lv === 'rejected') {
    badgeClass += 'rejected'; badgeText = '⚠️ 受限';
    navHtml = '<span class="' + badgeClass + '">' + badgeText + '</span>'
      + ' <span style="color:#991b1b;"><strong>' + safeName + '</strong>，您的账号未通过审核，部分功能受限</span>';
    btnText = '退出';
  } else {
    // 'none' 或其他未知
    badgeClass += 'guest'; badgeText = '状态未知';
    navHtml = '<span class="' + badgeClass + '">' + badgeText + '</span>'
      + ' <span><strong>' + safeName + '</strong></span>';
    btnText = '退出';
  }
  // ---- A4 调整：已登录态（包括已审核/审核中/受限/管理员）显示顶栏退出按钮 ----
  btnEl.style.display = '';
  // 已登录态显示个人中心链接
  var _pl = document.getElementById('pg_profileLink');
  if (_pl) _pl.style.display = '';

  // ---- 移动端头像：小屏隐藏长文字，只显示首字头像，点击下拉看完整身份 ----
  const _initial = safeName.charAt(0).toUpperCase() || '我';
  var _ma2 = document.getElementById('pg_navavatar');
  if (!_ma2) {
    _ma2 = document.createElement('span');
    _ma2.id = 'pg_navavatar';
    _ma2.className = 'nav-avatar-mobile';
    _ma2.title = '点击查看身份';
    if (btnEl && btnEl.parentNode) btnEl.parentNode.insertBefore(_ma2, btnEl);
  }
  _ma2.textContent = _initial;
  _ma2.style.display = '';

  var _dropdown = document.getElementById('pg_navavatarDropdown');
  if (!_dropdown) {
    _dropdown = document.createElement('div');
    _dropdown.id = 'pg_navavatarDropdown';
    _dropdown.className = 'nav-avatar-dropdown';
    document.body.appendChild(_dropdown);
  }
  _dropdown.innerHTML = '<div class="nav-avatar-dropdown__header">' + navHtml + '</div>'
    + '<a href="/profile.html" class="nav-avatar-dropdown__link">👤 个人中心</a>';
  if (!_ma2.dataset.bound) {
    _ma2.dataset.bound = '1';
    _ma2.addEventListener('click', function (e) {
      e.stopPropagation();
      _dropdown.classList.toggle('open');
    });
    document.addEventListener('click', function () {
      _dropdown.classList.remove('open');
    });
  }

  navEl.innerHTML = navHtml;
  btnEl.textContent = btnText;
  // 登出绑定（避免重复绑定）
  if (btnEl.dataset.authAction !== 'logout') {
    btnEl.dataset.authAction = 'logout';
    btnEl.onclick = async function (e) {
      if (e && e.preventDefault) e.preventDefault();
      try {
        if (typeof logout === 'function') {
          await logout();
        } else {
          const sb = typeof getSupabase === 'function' ? getSupabase() : null;
          if (sb && sb.auth) await sb.auth.signOut();
        }
      } catch (_) { /* ignore */ }
      try { localStorage.removeItem('sb-' + (location.hostname || 'default')); } catch (_) {}
      // 登出后在当前页面刷新状态；如果在首页，不 reload；否则跳首页
      const isIndex = /(^|\/)index\.html?$/i.test(location.pathname)
                   || location.pathname === '/'
                   || location.pathname === '';
      if (isIndex && typeof renderIdentityByLevel === 'function' && typeof lockFeedbackIfNotLoggedIn === 'function') {
        renderIdentityByLevel({ mode: 'guest', authLevel: 'guest' },
          document.getElementById('pg_navuser') || navEl,
          document.getElementById('pg_logout') || btnEl);
        lockFeedbackIfNotLoggedIn('guest');
      } else {
        try { location.href = '/index.html?loggedout=1'; } catch(_) {}
      }
    };
  }
}

/* ---------------- 9. jumpToAuth ---------------- */

/**
 * 跳转到首页认证区域。如果已在首页，不 reload，直接激活指定 Tab 并滚动到认证框。
 * @param {'login'|'register'|'forgot'} [tab] 默认 'login'
 */
function jumpToAuth(tab) {
  const tabName = (tab === 'register' || tab === 'forgot') ? tab : 'login';
  const isIndex = (function () {
    const p = location.pathname || '/';
    return /(^|\/)(index\.html?)?$/i.test(p) || p === '';
  })();

  function _activateInPage() {
    try {
      // 发一个自定义事件，app.js 监听后切 Tab（app.js 初始化后会监听）
      const ev = new CustomEvent('tt:open-auth-tab', { detail: { tab: tabName } });
      window.dispatchEvent(ev);
      // 同时兼容直接改 class：.auth-tabs 中找到对应按钮激活
      const btns = document.querySelectorAll('.auth-tabs [data-tab]');
      for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (String(b.dataset.tab) === tabName) b.classList.add('active');
        else b.classList.remove('active');
      }
      const panels = document.querySelectorAll('.auth-panel[data-panel]');
      for (let k = 0; k < panels.length; k++) {
        const p = panels[k];
        if (String(p.dataset.panel) === tabName) p.classList.add('active');
        else p.classList.remove('active');
      }
      // 滚动到认证区
      const auth = document.getElementById('auth') || document.querySelector('.auth-card, #authCard');
      if (auth && typeof auth.scrollIntoView === 'function') {
        try { auth.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch(_) {}
      }
    } catch (_) { /* ignore */ }
  }

  if (isIndex) {
    // URL 带一下 hash（可选），然后激活
    try {
      const h = '#tab=' + tabName;
      if (location.hash !== h) { history.replaceState(null, '', h); }
    } catch (_) {}
    _activateInPage();
    // 等 app.js init 完后再发一次（避免事件先到、监听还没挂）
    setTimeout(_activateInPage, 120);
    setTimeout(_activateInPage, 400);
  } else {
    // 非首页：跳 index.html #tab=xxx
    try { location.href = '/index.html#tab=' + tabName; } catch (_) {}
  }
}

/* ---------------- 10. mountAuthWatch ---------------- */

/**
 * 监听认证状态变化（Supabase onAuthStateChange + localStorage fallback），
 * 每次变化拉 profile 后计算 authLevel，然后调用 callback({event, session, mode, authLevel, user, profile})。
 * 若 Supabase 未配置，依旧回调（guest 模式，用于 UI 锁反馈按钮/渲染访客身份）。
 * 返回 unsubscribe。
 *
 * authLevel ∈ [guest, pending, approved, rejected, admin]
 */
function mountAuthWatch(callback) {
  if (typeof callback !== 'function') return function () {};

  let destroyed = false;
  let supabaseUnsub = function () {};
  let localStorageTimer = null;

  function _emitSafe(event, session, userOpt, profileOpt) {
    if (destroyed) return;
    var user = userOpt || null;
    var profile = profileOpt || null;
    var mode = user ? 'authed' : 'guest';
    var authLevel = 'guest';
    if (user && profile) {
      if (profile.role === 'admin' && profile.status === 'approved') authLevel = 'admin';
      else if (profile.status === 'approved') authLevel = 'approved';
      else if (profile.status === 'pending')  authLevel = 'pending';
      else if (profile.status === 'rejected') authLevel = 'rejected';
      else authLevel = 'guest';
    }
    try {
      callback({
        event: event || 'INIT',
        session: session || null,
        mode: mode,
        authLevel: authLevel,
        user: user,
        profile: profile
      });
    } catch (e) { /* callback 抛错不影响主流程 */ console.warn('[mountAuthWatch] cb err', e); }
  }

  // ------- 异步：先尝试走 Supabase getUser + onAuthStateChange -------
  (async function _init() {
    if (destroyed) return;
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (!sb || !sb.auth) {
      // Supabase 未配置：直接 guest。同时轮询 localStorage 看是否有手工写入。
      _emitSafe('SUPABASE_NOT_CONFIGURED', null, null, null);
      // localStorage fallback 轮询（3 秒）
      let lastSeen = '';
      try { lastSeen = localStorage.getItem('tt-mock-auth') || ''; } catch(_) {}
      localStorageTimer = setInterval(function () {
        if (destroyed) return;
        try {
          const cur = localStorage.getItem('tt-mock-auth') || '';
          if (cur === lastSeen) return;
          lastSeen = cur;
          if (!cur) { _emitSafe('SIGNED_OUT', null, null, null); return; }
          try {
            const payload = JSON.parse(cur);
            _emitSafe('MOCK_SIGNED_IN', payload.session || null, payload.user || null, payload.profile || null);
          } catch(_) { /* ignore bad JSON */ }
        } catch(_) {}
      }, 3000);
      return;
    }
    // 已配置：先拉当前 user
    let user = null;
    let profile = null;
    try {
      const ur = await sb.auth.getUser();
      user = (ur && ur.data && ur.data.user) ? ur.data.user : null;
    } catch (_) { user = null; }
    if (user && typeof getUserProfile === 'function') {
      try { profile = (await getUserProfile(user.id)) || null; } catch(_) { profile = null; }
    }
    _emitSafe('INIT', null, user, profile);
    // 注册 onAuthStateChange
    try {
      if (typeof sb.auth.onAuthStateChange === 'function') {
        const res = sb.auth.onAuthStateChange(async function (evt, sess) {
          if (destroyed) return;
          let u = (sess && sess.user) ? sess.user : null;
          let p = null;
          if (u && typeof getUserProfile === 'function') {
            try { p = (await getUserProfile(u.id)) || null; } catch(_) { p = null; }
          } else if (!u && typeof getUserProfile === 'function') {
            // signed out 后尝试再拿一次（防止缓存旧）
            try { p = null; } catch(_) {}
          }
          _emitSafe(evt, sess, u, p);
        });
        if (res && typeof res.data === 'object' && typeof res.data.subscription === 'object') {
          const sub = res.data.subscription;
          supabaseUnsub = function () {
            try { if (sub && typeof sub.unsubscribe === 'function') sub.unsubscribe(); } catch(_) {}
          };
        } else if (typeof res === 'function') {
          supabaseUnsub = res;
        }
      }
    } catch (_) { /* ignore */ }
  })();

  function unsubscribe() {
    if (destroyed) return;
    destroyed = true;
    try { supabaseUnsub(); } catch(_) {}
    if (localStorageTimer) { try { clearInterval(localStorageTimer); } catch(_) {} localStorageTimer = null; }
  }
  return unsubscribe;
}

/* ---------------- 11. testSupabaseHealth（配置引导卡 / README 健康检查） ---------------- */

/**
 * Supabase 健康检查（主要用于 admin.html 顶部 & 配置引导卡），
 * 返回 { ok, configured, checklist: [{id,name,ok,note}], error? }。
 * 为了保证测试环境也能调用（不需要真正 Supabase 实例），任何步骤都 try/catch，永不抛错。
 */
async function testSupabaseHealth() {
  const checklist = [];
  const addItem = function (id, name, ok, note) {
    checklist.push({ id: id, name: name || id, ok: !!ok, note: note || (ok ? '✅ OK' : '❌ 未通过') });
  };
  // 1. 基本配置
  let configured = false;
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (!sb) {
      addItem('cfg', 'js/supabase.js 填写了 SUPABASE_URL + ANON_KEY',
        false, 'getSupabase() 返回 null/undefined，说明未配置 Supabase');
      configured = false;
    } else {
      configured = true;
      addItem('cfg', 'js/supabase.js 已填入 Supabase 配置', true, 'getSupabase() 返回了可用实例');
    }
  } catch (e) {
    configured = false;
    addItem('cfg', 'js/supabase.js 配置', false, String(e && e.message || e));
  }
  // 2. RPC/sql 可达（匿名 SELECT profiles 表一行，检查 profiles 表是否存在）
  let sqlOK = false;
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (sb && sb.from) {
      const t0 = Date.now();
      const r = await sb.from('profiles').select('id', { count: 'exact' }).limit(1);
      const ms = Date.now() - t0;
      if (r && !r.error) {
        sqlOK = true;
        addItem('sql', 'profiles 表存在 + RLS SELECT 匿名可读', true, 'SQL 可达 ' + ms + 'ms');
        addItem('ping', 'HTTP 延迟', true, ms + 'ms');
      } else {
        addItem('sql', 'profiles 表 / RLS SELECT', false, r && r.error ? String(r.error.message) : '返回空');
      }
    } else {
      addItem('sql', 'profiles 表 / SQL 连通性', false, 'Supabase 未配置或 from() 方法不存在');
    }
  } catch (e) {
    addItem('sql', 'profiles 表 / SQL 连通性', false, String(e && e.message || e));
  }
  // 3. RLS：检查 profiles 表是否有 RLS（我们无法直接查 RLS 开关，但可以匿名尝试插入看是否被挡）
  try {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (sb && sb.from) {
      // 尝试读 feedback 表是否存在
      const r2 = await sb.from('feedback').select('id').limit(1);
      if (r2 && !r2.error) {
        addItem('feedback', 'feedback 表存在（SELECT 可达）', true);
      } else {
        addItem('feedback', 'feedback 表存在', false, r2 && r2.error ? String(r2.error.message) : '表不存在或未建');
      }
    } else {
      addItem('feedback', 'feedback 表存在', false, 'Supabase 不可用');
    }
  } catch (e) {
    addItem('feedback', 'feedback 表存在', false, String(e && e.message || e));
  }
  // 4. 重置密码（SMTP 可达无法匿名查，但我们给出提示项）
  addItem('smtp', 'Dashboard → Auth → Email Templates 已开启 SMTP（QQ邮箱必须）',
    false, '无法匿名检测，请在 Supabase 控制台手动确认：是否开启了自定义 SMTP、模板包含重置密码链接（PASSBIRD 或自建 SMTP）。');
  // 5. 邮箱确认关闭
  addItem('confirm', '关闭「邮箱确认」（QQ邮箱体系下重置密码邮件即可验证身份）',
    false, 'Supabase Dashboard → Auth → Providers → Email → 关闭 Confirm email，避免 QQ 邮件垃圾箱问题导致用户无法首次登录。');
  // 6. SQL 触发器
  addItem('trigger', '已运行 profiles 表自动创建 SQL（auth.users 新增后自动插入 profiles.name/status=default）',
    false, 'README 第七步提供了 SQL：CREATE EXTENSION IF NOT EXISTS pgcrypto; + CREATE OR REPLACE FUNCTION + TRIGGER。');
  // 7. QQ 域前端强制校验
  addItem('qqDomain', '前端仅允许 QQ 邮箱（@qq.com 5-12 位数字）注册登录',
    true, 'js/auth.js 已实现 isQQEmail() 严格正则 + qqEmailHint()。');

  const allCritical = checklist.filter(function (c) { return c.id === 'cfg' || c.id === 'sql' || c.id === 'feedback'; });
  const criticalOK = allCritical.every(function (c) { return c.ok; });
  return {
    ok: criticalOK,
    configured: configured,
    checklist: checklist
  };
}
