/* ==============================================================
 * js/app.js  —  TeachTools 前端主控（v=s3-2，3-Tab 版本）
 * 职责：
 *   1. 三 Tab 切换（登录/注册/忘记密码）+ URL hash 联动
 *   2. 全量表单交互：QQ 邮箱自动补/提示、密码眼睛显示/隐藏、强度条、二次密码比对
 *   3. 3 个表单提交：login / register / requestPasswordReset
 *   4. 重置密码弹窗（recovery 流程）+ updateUserPassword
 *   5. checkAuthStateV2：requireLogin → 身份渲染 → 锁态反馈 → 未配置 Supabase 引导卡
 *   6. 反馈弹窗：锁态拦截 + 三视图切换 + 提交
 * ============================================================== */

/* ==============================================================
 * 0. 安全的 DOM 工具（避免 $ 被控制台/第三方库覆盖时冲突；不依赖全局 jQuery）
 * ============================================================== */
function  $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

function showError(el, msg) {
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}
function showSuccess(el, msg) {
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}
function clearFormMsg(form) {
  if (!form) return;
  var e = form.querySelector('[data-role="form-error"]');
  var s = form.querySelector('[data-role="form-success"]');
  if (e) showError(e, '');
  if (s) showSuccess(s, '');
}
/* auth-submit 按钮：.btn--loading → 锁住 submit + 显示 spinner 圈 */
function setBtnLoading(btn, loading) {
  if (!btn) return;
  btn.classList.toggle('btn--loading', !!loading);
  btn.disabled = !!loading;
}

/* ==============================================================
 * 1. 三 Tab 切换（.auth-tab → .auth-panel 联动；hash 同步）
 * ============================================================== */
function initThreeAuthTabs() {
  var tabs   = $$('.auth-tab');
  var panels = $$('.auth-panel');
  if (!tabs.length || !panels.length) return;

  function switchTab(name, pushHash) {
    if (!name) return;
    tabs.forEach(function (t) {
      var on = (t.getAttribute('data-tab') === name);
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    panels.forEach(function (p) {
      p.classList.toggle('active', (p.getAttribute('data-panel') === name));
    });
    if (pushHash !== false) {
      try {
        if (history.replaceState) history.replaceState(null, '', '#tab=' + name);
        else location.hash = '#tab=' + name;
      } catch (_) { /* ignore */ }
    }
  }

  // 1) 点击 Tab 切换
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      switchTab(t.getAttribute('data-tab'));
    });
  });

  // 2) 面板里的 [data-jump-tab] 跳转链接（如“忘记密码？”“返回登录”）
  $$('[data-jump-tab]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var to = a.getAttribute('data-jump-tab');
      if (!to) return;
      e.preventDefault();
      switchTab(to);
    });
  });

  // 3) 初始跳转：hash 里 #tab=register / forgot / login
  try {
    var m = /[#&?]tab=(login|register|forgot)/i.exec(location.hash + location.search);
    if (m) switchTab(m[1].toLowerCase(), false);
  } catch (_) { /* ignore */ }
}

/* ==============================================================
 * 2. 全量表单交互（QQ 邮箱 / 密码眼睛 / 强度条 / 二次密码比对）
 *    不依赖具体 form id —— 只看 data-role，4 个 form 全生效。
 * ============================================================== */
function initAllFormInteractions() {
  /* --- 2.1 QQ 邮箱：input 失焦/粘贴 → 自动补 @qq.com + 渲染提示（data-hint-for） --- */
  $$('[data-role="qq-email"]').forEach(function (input) {
    function renderHint() {
      if (typeof qqEmailHint !== 'function') return;
      var id = input.getAttribute('id');
      if (!id) return;
      var hintEl = document.querySelector('[data-hint-for="' + id + '"]');
      if (!hintEl) return;
      var r = qqEmailHint(input.value || '');
      hintEl.className = 'qq-email-hint qq-email-hint--' + r.status;
      hintEl.textContent = r.msg;
      hintEl.setAttribute('data-status', r.status);
    }
    input.addEventListener('blur',  function () {
      if (typeof autoCompleteQQ === 'function') input.value = autoCompleteQQ(input.value || '');
      renderHint();
    });
    input.addEventListener('paste', function () { setTimeout(renderHint, 30); });
    input.addEventListener('input', function () {
      /* 输入中：状态 ok/unknown 先不弹红，失焦再评；输入过空则清掉提示 */
      if (!input.value) {
        var id = input.getAttribute('id');
        var hintEl = id ? document.querySelector('[data-hint-for="' + id + '"]') : null;
        if (hintEl) { hintEl.className = 'qq-email-hint'; hintEl.textContent = ''; hintEl.removeAttribute('data-status'); }
      }
    });
  });

  /* --- 2.2 密码眼睛按钮：.pw-eye[data-toggle-for="INPUT_ID"] --- */
  $$('.pw-eye').forEach(function (btn) {
    var forId = btn.getAttribute('data-toggle-for');
    if (!forId) return;
    var target = document.getElementById(forId);
    if (!target) return;
    function tog() {
      target.type = (target.type === 'password') ? 'text' : 'password';
    }
    btn.addEventListener('click', function (e) { e.preventDefault(); tog(); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 32) {
        e.preventDefault(); tog();
      }
    });
  });

  /* --- 2.3 密码强度条：input[data-role="pw"] → [data-strength-for="ID"] --- */
  if (typeof evalPasswordStrength === 'function') {
    $$('[data-role="pw"]').forEach(function (input) {
      var id = input.getAttribute('id');
      if (!id) return;
      var wrap = document.querySelector('[data-strength-for="' + id + '"]');
      if (!wrap) return;
      var fill  = wrap.querySelector('.pw-strength-bar__fill');
      var label = wrap.querySelector('.pw-strength-text__label');
      if (!fill || !label) return;
      input.addEventListener('input', function () {
        var r = evalPasswordStrength(input.value || '');
        // class: pw-strength-wrap--weak / medium / strong
        ['weak','medium','strong'].forEach(function (k) {
          wrap.classList.toggle('pw-strength-wrap--' + k, (r.level === k));
        });
        fill.style.width = r.percent + '%';
        if (label) label.textContent = r.label;
      });
    });
  }

  /* --- 2.4 二次密码比对：input[data-role="pw2" data-match-for="PW_ID"] → .pw-match-text[data-match-for="PW2_ID"] --- */
  $$('[data-role="pw2"]').forEach(function (pw2) {
    var pwId = pw2.getAttribute('data-match-for');
    var pw2Id = pw2.getAttribute('id');
    var pwEl = pwId ? document.getElementById(pwId) : null;
    var txtEl = pw2Id ? document.querySelector('.pw-match-text[data-match-for="' + pw2Id + '"]') : null;
    if (!pwEl || !txtEl) return;
    function check() {
      var v1 = pwEl.value || '', v2 = pw2.value || '';
      var ok = (v2 === '' ? '' : (v1 === v2 ? 'match' : 'mismatch'));
      txtEl.setAttribute('data-match', ok || '');
      if (!ok) txtEl.textContent = '两次密码需要一致';
      else if (ok === 'match') txtEl.textContent = '✅ 两次密码一致';
      else txtEl.textContent = '❌ 两次密码不一致';
    }
    pwEl .addEventListener('input', check);
    pw2  .addEventListener('input', check);
  });
}

/* ==============================================================
 * 3. 三个表单 Submit 处理器
 * ============================================================== */
function _checkPwStrengthRequirement(pw) {
  if (typeof evalPasswordStrength !== 'function') return { ok: true, msg: '' };
  var r = evalPasswordStrength(pw || '');
  if (r.score < 2) return { ok: false, msg: '密码强度不足，请至少使用 8 位 + 至少 2 种字符组合（字母 + 数字/符号）。' };
  return { ok: true, msg: r.level };
}
function _checkPwMatch(pw, pw2, requireBoth) {
  if (requireBoth === false) {
    if (!pw && !pw2) return { ok: false, msg: '请输入新密码' };
  }
  if (!pw || !pw2) return { ok: false, msg: '请两次输入新密码并确保一致' };
  if (pw !== pw2) return { ok: false, msg: '两次新密码不一致' };
  return { ok: true };
}

/* ---------- 3.1 登录 submit ---------- */
function initLoginSubmit() {
  var form = $('#loginForm');
  if (!form) return;
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearFormMsg(form);
    var eEl = form.querySelector('[data-role="form-error"]');
    var btn = $('#loginSubmitBtn');
    var email = ($('#loginEmail')   || {}).value || '';
    var pwd   = ($('#loginPassword')|| {}).value || '';

    if (!email || !pwd) { showError(eEl, '请输入 QQ 邮箱和密码。'); return; }
    if (typeof isQQEmail === 'function' && !isQQEmail(email)) {
      showError(eEl, '请使用 QQ 邮箱（格式：QQ号@qq.com）登录。');
      return;
    }
    setBtnLoading(btn, true);
    try {
      var r = await login(email, pwd);
      if (r.ok) {
        ttToast('✅ 登录成功，正在返回首页…', 'success');
        try { await checkAuthStateV2(); } catch(_) {}
        // 登录成功：短暂展示提示后自动返回首页
        setTimeout(function () { location.href = '/index.html'; }, 1200);
      } else if (r.mode === 'authed' && r.user) {
        // 已登录但未过审（pending / rejected）：同样跳回首页，首页会显示对应状态
        showError(eEl, (r && r.error && r.error.zh) || '登录成功，账号审核中。');
        setTimeout(function () { location.href = '/index.html'; }, 1800);
      } else {
        showError(eEl, (r && r.error && r.error.zh) || '登录失败，请检查邮箱和密码。');
      }
    } catch (err) {
      showError(eEl, (typeof translateSupabaseError === 'function' ? translateSupabaseError(err) : null) || '登录出错，请稍后重试。');
    } finally {
      setBtnLoading(btn, false);
    }
  });
}

/* ---------- 3.2 注册 submit ---------- */
function initRegisterSubmit() {
  var form = $('#registerForm');
  if (!form) return;
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearFormMsg(form);
    var eEl = form.querySelector('[data-role="form-error"]');
    var btn = $('#registerSubmitBtn');

    var name  = ($('#registerName')             || {}).value || '';
    var email = ($('#registerEmail')            || {}).value || '';
    var pw    = ($('#registerPassword')         || {}).value || '';
    var pw2   = ($('#registerConfirmPassword')  || {}).value || '';

    if (!email) { showError(eEl, '请输入 QQ 邮箱。'); return; }
    if (typeof isQQEmail === 'function' && !isQQEmail(email)) {
      showError(eEl, '只支持 QQ 邮箱注册（格式：QQ号@qq.com）。');
      return;
    }
    var s = _checkPwStrengthRequirement(pw);
    if (!s.ok) { showError(eEl, s.msg); return; }
    var m = _checkPwMatch(pw, pw2);
    if (!m.ok) { showError(eEl, m.msg); return; }

    setBtnLoading(btn, true);
    try {
      var r = await register(email, pw, name);
      if (r.ok) {
        ttToast('🎉 注册成功！你的账号默认进入「审核中」状态，教学工具随时可用，留言/邮箱联系等审核通过后解锁。', 'success', 4500);
        try { await checkAuthStateV2(); } catch(_) {}
        // 留在注册面板也可；跳到登录面板更符合 UX 预期：
        try {
          var tab = document.querySelector('.auth-tab[data-tab="login"]');
          if (tab) tab.click();
        } catch(_) {}
      } else {
        showError(eEl, (r && r.error && r.error.zh) || '注册失败，请稍后重试。');
      }
    } catch (err) {
      showError(eEl, (typeof translateSupabaseError === 'function' ? translateSupabaseError(err) : null) || '注册出错，请稍后重试。');
    } finally {
      setBtnLoading(btn, false);
    }
  });
}

/* ---------- 3.3 忘记密码 submit（发重置邮件） ---------- */
function initForgotSubmit() {
  var form = $('#forgotForm');
  if (!form) return;
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearFormMsg(form);
    var eEl = form.querySelector('[data-role="form-error"]');
    var sEl = form.querySelector('[data-role="form-success"]');
    var btn = $('#forgotSubmitBtn');
    var email = ($('#forgotEmail') || {}).value || '';
    if (!email) { showError(eEl, '请输入 QQ 邮箱。'); return; }
    if (typeof isQQEmail === 'function' && !isQQEmail(email)) {
      showError(eEl, '只支持 QQ 邮箱（格式：QQ号@qq.com）。');
      return;
    }
    setBtnLoading(btn, true);
    try {
      var r = await requestPasswordReset(email);
      if (r.ok) {
        showSuccess(sEl, '📨 已向你的 QQ 邮箱发送重置邮件，请在 1 小时内点击邮件中的链接来设置新密码。');
        ttToast('📨 重置密码邮件已发送', 'success', 3500);
      } else {
        showError(eEl, (r && r.error && r.error.zh) || '发送重置邮件失败，请稍后重试。');
      }
    } catch (err) {
      showError(eEl, (typeof translateSupabaseError === 'function' ? translateSupabaseError(err) : null) || '发送重置邮件出错，请稍后重试。');
    } finally {
      setBtnLoading(btn, false);
    }
  });
}

/* ==============================================================
 * 4. 重置密码弹窗（recovery 链接：?type=recovery#access_token=xx / ?token=xx&type=recovery）
 * ============================================================== */
function initRecoveryFlow() {
  var modal = $('#resetPasswordModal');
  if (!modal) return;
  var tip   = $('#resetModalTip');
  var form  = $('#resetPasswordForm');
  var eEl   = $('#resetError');
  var sEl   = $('#resetSuccess');
  var btn   = $('#resetSubmitBtn');
  if (!tip || !form || !eEl || !sEl || !btn) return;

  /* --- 4.1 判断是否处于 recovery 场景 --- */
  var url        = (location.hash || '') + '&' + (location.search || '');
  var isRecovery = /[#&?]type=recovery/i.test(url) || /[#&?]access_token=/.test(url) || /[#&?]token=[^&]+type=recovery/i.test(url) || /[#&?]type=recovery[^&]*token=/i.test(url);

  function openModal() { modal.style.display = 'flex'; }
  function closeModal() { modal.style.display = 'none'; try { location.hash = ''; } catch(_) {} }

  /* × 关闭按钮 / 遮罩点击关闭 */
  var closeBtn = modal.querySelector('[data-modal-close="resetPasswordModal"]') || modal.querySelector('.modal-close');
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) {
    if (e.target === modal) closeModal();
  });

  if (!isRecovery) return; // 不是 recovery 场景 → 不需要弹窗

  openModal();

  /* 给 supabase-js 一点时间解析 URL hash 并恢复 session，然后再显示表单 */
  tip.textContent = '正在验证重置密码链接…';
  form.style.display = 'none';

  setTimeout(async function () {
    try {
      var r = typeof requireLogin === 'function' ? await requireLogin() : null;
      var hasUser = !!(r && r.user && r.mode === 'authed');
      if (hasUser) {
        tip.textContent = '✅ 链接有效，请设置你的新密码（至少 8 位，字母 + 数字/符号组合）。';
        form.style.display = 'block';
      } else {
        tip.textContent = '⚠️ 重置链接无效或已过期。请回到「忘记密码」页重新发送邮件。';
        form.style.display = 'none';
      }
    } catch (_) {
      tip.textContent = '⚠️ 无法验证该链接，请重新发送重置邮件。';
    }
  }, 1200);

  /* --- 4.2 form submit → updateUserPassword --- */
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    showError(eEl, '');
    showSuccess(sEl, '');
    var pw  = ($('#resetNewPwd')  || {}).value || '';
    var pw2 = ($('#resetNewPwd2') || {}).value || '';
    var s = _checkPwStrengthRequirement(pw);
    if (!s.ok) { showError(eEl, s.msg); return; }
    var m = _checkPwMatch(pw, pw2, false);
    if (!m.ok) { showError(eEl, m.msg); return; }

    setBtnLoading(btn, true);
    try {
      var r = await updateUserPassword(pw);
      if (r.ok) {
        showSuccess(sEl, '✅ 密码已更新！稍后自动跳转到登录面板…');
        ttToast('✅ 密码修改成功，请用新密码登录', 'success', 2500);
        setTimeout(function () {
          closeModal();
          var tab = document.querySelector('.auth-tab[data-tab="login"]');
          if (tab) tab.click();
          try { checkAuthStateV2(); } catch(_) {}
        }, 1600);
      } else {
        showError(eEl, (r && r.error && r.error.zh) || '更新密码失败，请稍后重试。');
      }
    } catch (err) {
      showError(eEl, (typeof translateSupabaseError === 'function' ? translateSupabaseError(err) : null) || '更新密码出错，请稍后重试。');
    } finally {
      setBtnLoading(btn, false);
    }
  });
}

/* ==============================================================
 * 5. 身份检查总入口（首页）：requireLogin → 渲染身份/锁态/配置引导卡
 * ============================================================== */
var _authStateBusy = false;
async function checkAuthStateV2() {
  if (_authStateBusy) return;
  _authStateBusy = true;
  try {
    if (typeof requireLogin !== 'function') return;
    var r = await requireLogin();

    /* 5.1 身份条 */
    if (typeof renderIdentityByLevel === 'function') {
      renderIdentityByLevel(r.authLevel, r.user, r.profile);
    }

    /* 5.2 反馈按钮锁态 + 侧边栏锁态 */
    if (typeof lockFeedbackIfNotLoggedIn === 'function') {
      lockFeedbackIfNotLoggedIn(r.authLevel);
    }

    /* 5.3 未配置 Supabase → 显示配置引导卡 */
    var cfgCard = $('#supabaseConfigCard');
    if (cfgCard) {
      var unconfig = !!(r && r.error && r.error.code === 'SUPABASE_NOT_CONFIGURED');
      cfgCard.style.display = unconfig ? 'block' : 'none';
    }

    /* 5.4 绑定退出按钮（pg_logout）：登录态=confirm+logout；访客态=跳转到登录区 */
    var logoutBtn = $('#pg_logout');
    if (logoutBtn) {
      // 每次重新解绑避免重复绑定
      if (logoutBtn._ttHandler) logoutBtn.removeEventListener('click', logoutBtn._ttHandler);
      logoutBtn._ttHandler = async function () {
        var text = logoutBtn.textContent || '';
        var isAuthed = /退出|登出|logout/i.test(text);
        if (isAuthed) {
          try {
            var ok = await ttConfirm('确定要退出登录吗？退出后留言/邮箱联系将重新上锁，教学工具仍可正常使用。', '退出登录');
            if (!ok) return;
          } catch(_) { return; }
          try { if (typeof logout === 'function') await logout(); } catch(_) {}
          try { await checkAuthStateV2(); } catch(_) {}
        } else {
          // 访客：点击按钮 → 滚动到认证区 + 打开登录 tab
          if (typeof jumpToAuth === 'function') jumpToAuth('login');
        }
      };
      logoutBtn.addEventListener('click', logoutBtn._ttHandler);
    }

    /* 5.5 管理员入口：仅 admin 显示；否则隐藏 */
    var adminLink = $('#pg_adminLink');
    if (adminLink) {
      var ok = (r.authLevel === 'admin');
      adminLink.style.display = ok ? '' : 'none';
    }

    /* 5.6 首页两套布局切换：approved/admin → 仪表盘（用户信息+日历+时钟+天气）；
           guest/pending/rejected → 登录注册欢迎卡（审核中用户也显示未登录版式） */
    if (typeof showHomeDashboard === 'function' && typeof hideHomeDashboard === 'function') {
      if (r.authLevel === 'approved' || r.authLevel === 'admin') {
        showHomeDashboard(r.authLevel, r.user, r.profile);
      } else {
        hideHomeDashboard();
      }
    }

    /* 5.6 配置引导卡：健康检查按钮 + 关闭 */
    var hBtn = $('#cfgRunHealthCheckBtn');
    var hOut = $('#cfgHealthResult');
    var cBtn = $('#cfgCardClose');
    if (hBtn && hOut && !hBtn._ttBound) {
      hBtn._ttBound = true;
      hBtn.addEventListener('click', async function () {
        if (typeof testSupabaseHealth !== 'function') { hOut.textContent = '函数未就绪，请刷新页面。'; return; }
        hOut.textContent = '⏳ 正在检查 Supabase 连接…';
        try {
          var s = await testSupabaseHealth();
          hOut.textContent = '';
          var div = document.createElement('div');
          div.style.cssText = 'font-size:13px;line-height:1.7;';
          div.innerHTML =
            '<div style="font-weight:600;margin-bottom:4px;color:' + (s.ok ? '#065f46' : '#991b1b') + ';">' + s.title + '</div>' +
            '<div style="white-space:pre-wrap;">' + s.body + '</div>';
          hOut.appendChild(div);
        } catch (e) {
          hOut.textContent = '❌ 检查失败：' + (e && e.message || String(e));
        }
      });
    }
    if (cBtn && !cBtn._ttBound) {
      cBtn._ttBound = true;
      cBtn.addEventListener('click', function () {
        if (cfgCard) cfgCard.style.display = 'none';
      });
    }

  } finally {
    _authStateBusy = false;
  }
}

/* ==============================================================
 * 6. 反馈弹窗：锁态拦截 + 选项视图/邮件视图/留言视图切换 + 提交留言
 * ============================================================== */
function initFeedbackModalAnyPage() {
  var modal = $('#feedbackModal');
  if (!modal) return;

  var vOptions = $('#feedbackOptionsView');
  var vEmail   = $('#feedbackEmailView');
  var vMsg     = $('#feedbackMessageView');
  function showOptions() { if (vOptions) vOptions.style.display = '';  if (vEmail) vEmail.style.display = 'none';  if (vMsg) vMsg.style.display = 'none'; }
  function showEmail()   { if (vOptions) vOptions.style.display = 'none'; if (vEmail) vEmail.style.display = '';   if (vMsg) vMsg.style.display = 'none'; }
  function showMsg()     { if (vOptions) vOptions.style.display = 'none'; if (vEmail) vEmail.style.display = 'none'; if (vMsg) vMsg.style.display = ''; }
  function openModal()   { modal.style.display = 'flex'; showOptions(); }
  function closeModal()  { modal.style.display = 'none'; showOptions();
    var t = $('#feedbackMessageText'); if (t) t.value = '';
    var n = $('#feedbackName');        if (n) n.value = '';
    var e = $('#feedbackEmailInput');  if (e) e.value = '';
  }

  /* open/close */
  var closeBtn = modal.querySelector('.modal-close');
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });

  /* 反馈按钮：未登录/未审核 → toast 并拦截；已审核 → 打开弹窗 */
  $$('.btn-feedback').forEach(function (b) {
    if (b._ttFb) return;
    b._ttFb = true;
    b.addEventListener('click', function () {
      if (b.classList.contains('btn-feedback--locked')) {
        try { ttToast('🔒 请先登录并通过审核后再使用留言/邮箱联系。教学工具无需登录即可使用～', 'info', 3200); } catch(_) {}
        try {
          if (typeof jumpToAuth === 'function') {
            setTimeout(function () { jumpToAuth('login'); }, 450);
          }
        } catch(_) {}
        return;
      }
      openModal();
    });
  });

  /* 选项切换 */
  var opEmail = $('#feedbackOptionEmail');
  var opMsg   = $('#feedbackOptionMessage');
  if (opEmail) opEmail.addEventListener('click', showEmail);
  if (opMsg)   opMsg  .addEventListener('click', showMsg);

  /* 提交留言：submitFeedback() */
  var subBtn = $('#submitFeedback');
  if (subBtn && !subBtn._ttBound) {
    subBtn._ttBound = true;
    subBtn.addEventListener('click', async function () {
      var textArea = $('#feedbackMessageText');
      if (!textArea || !textArea.value.trim()) {
        try { ttToast('请先填写留言内容～', 'warn'); } catch(_) {}
        if (textArea) textArea.focus();
        return;
      }
      setBtnLoading(subBtn, true);
      try {
        var r = await submitFeedback({
          name:    ($('#feedbackName')       || {}).value || '',
          email:   ($('#feedbackEmailInput')|| {}).value || '',
          message: textArea.value
        });
        if (r.ok) {
          try { ttToast('✅ 留言已成功提交，感谢你的反馈！', 'success'); } catch(_) {}
          closeModal();
        } else {
          try { ttToast((r && r.error && r.error.zh) || '提交失败，请稍后重试', 'error'); } catch(_) {}
        }
      } catch (e) {
        try { ttToast((typeof translateSupabaseError === 'function' ? translateSupabaseError(e) : null) || '提交失败，请稍后重试', 'error'); } catch(_) {}
      } finally {
        setBtnLoading(subBtn, false);
      }
    });
  }
}

/* ==============================================================
 * 7. onAuthStateChange 监听（只要 Supabase 配了就挂一次；保持锁态/身份条实时）
 * ============================================================== */
function _bindSupabaseAuthChangeListener() {
  try {
    var sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (!sb || !sb.auth || typeof sb.auth.onAuthStateChange !== 'function') return;
    sb.auth.onAuthStateChange(function (_evt, _session) {
      // 节流不阻塞 UI；轻微延迟确保 session/user 刷新完
      setTimeout(function () { checkAuthStateV2(); }, 80);
    });
  } catch (_) { /* ignore */ }
}

/* ==============================================================
 * 9. 侧边栏切换（全站统一入口，各页面不再各自实现）
 *    - data-sidebar-mode="locked"（首页 / 登录注册页）：
 *        宽屏下永远展开，不允许收起；窄屏下仍可用 ☰ 浮标拉出抽屉
 *    - 其他页面（admin + 各工具页）：自由展开 / 收起，
 *        不写 localStorage —— 刷新或换页后恢复默认展开状态
 * ============================================================= */
function initSidebarToggle() {
  var sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  var locked = sidebar.getAttribute('data-sidebar-mode') === 'locked';
  var btns = document.querySelectorAll('.sidebar-toggle, .sidebar-float-toggle');
  function isNarrow() { return window.matchMedia && window.matchMedia('(max-width: 899px)').matches; }
  function doToggle() {
    if (locked && !isNarrow()) return; // 锁定页宽屏：任何按钮都不许收起
    if (isNarrow()) {
      sidebar.classList.toggle('mobile-open');
    } else {
      sidebar.classList.toggle('collapsed'); // 不持久化，刷新即恢复默认（自由页默认收起）
    }
  }
  btns.forEach(function (b) {
    if (b._ttSidebarBound) return;
    b._ttSidebarBound = true;
    b.addEventListener('click', function (e) {
      e.preventDefault();
      doToggle();
    });
  });
  // 初始化：锁定页强制去掉 collapsed；顺手清掉旧版本遗留的持久化键
  if (locked) sidebar.classList.remove('collapsed');
  try { localStorage.removeItem('sidebarCollapsed'); } catch (_) { /* ignore */ }
  // 窄屏：点击主内容区自动收起抽屉（原各工具页脚本里的逻辑，收口到这里）
  var main = document.querySelector('.main-content');
  if (main) {
    main.addEventListener('click', function () {
      if (isNarrow() && sidebar.classList.contains('mobile-open')) {
        sidebar.classList.remove('mobile-open');
      }
    });
  }
  // 响应式：缩到窄屏时自动去掉 collapsed 类，避免双重样式打架
  try {
    var mq = window.matchMedia('(max-width: 899px)');
    function onChange() {
      if (isNarrow()) sidebar.classList.remove('collapsed');
      else {
        sidebar.classList.remove('mobile-open');
        if (locked) sidebar.classList.remove('collapsed'); // 拉回宽屏时锁定页保持展开
      }
    }
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    onChange();
  } catch (_) { /* ignore */ }
}

/* ==============================================================
 * 10. 工具卡片跳转（白名单 toolPaths，未命中 alert('开发中') 不会静默吞掉，用 ttToast）
 * ============================================================== */
var toolPaths = {
  'seat-planner':    'tools/seat-planner/index.html',
  'duty-roster':     'tools/duty-roster/index.html',
  'random-picker':   'tools/random-picker/index.html',
  'timer':           'tools/timer/index.html',
  'grade-calculator':'tools/grade-calculator/index.html',
  'comment-assistant':'tools/comment-assistant/index.html',
  'sports-entry':    'tools/sports-entry/index.html'
};
function openTool(toolId) {
  var path = toolPaths[toolId];
  if (!path) {
    try { ttToast('🔧 该工具还在开发中，敬请期待～', 'info'); } catch(_) {}
    return;
  }
  // 加随机 query 防止浏览器缓存旧版本
  var sep = path.indexOf('?') >= 0 ? '&' : '?';
  location.href = path + sep + '_=' + Date.now();
}
function initToolCards() {
  var cards = document.querySelectorAll('.tool-card[data-tool]');
  if (!cards.length) return;
  cards.forEach(function (c) {
    if (c._ttToolBound) return;
    c._ttToolBound = true;
    c.style.cursor = 'pointer';
    c.addEventListener('click', function () {
      var id = c.getAttribute('data-tool');
      openTool(id);
    });
    // 支持键盘可达
    if (!c.getAttribute('tabindex')) {
      c.setAttribute('tabindex', '0');
      c.setAttribute('role', 'button');
      c.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTool(c.getAttribute('data-tool')); }
      });
    }
  });
}

/* ==============================================================
 * 11. jumpToAuth 行为调整（兼容两页）
 *     - 在 login.html 上已经是认证页：切换 tab + 轻微滚动到 .auth-card
 *     - 在 index.html（或其它页）：跳转到 login.html?tab=xxx
 *     - 同时支持 jumpToAuth('home') 回首页
 * ============================================================== */
function jumpToAuth(tabOrMode) {
  if (!tabOrMode) tabOrMode = 'login';
  if (tabOrMode === 'home') {
    location.href = '/index.html';
    return;
  }
  var isAuthPage = (typeof location.pathname === 'string' && location.pathname.toLowerCase().indexOf('login.html') !== -1);
  if (isAuthPage) {
    try {
      var btn = document.querySelector('.auth-tab[data-tab="' + tabOrMode + '"]');
      if (btn) btn.click();
      var card = document.getElementById('authCard') || document.getElementById('auth');
      if (card && typeof card.scrollIntoView === 'function') {
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (_) {}
  } else {
    location.href = '/login.html?tab=' + encodeURIComponent(tabOrMode);
  }
}

/* ==============================================================
 * 12. 初始化入口（首页 + login.html + 工具页通用：各函数内部做 DOM 不存在安全检查）
 * ============================================================== */
document.addEventListener('DOMContentLoaded', function () {
  try { initSidebarToggle();       } catch (e) { console.error('[TT] initSidebarToggle error:', e); }
  try { initThreeAuthTabs();        } catch (e) { console.error('[TT] initThreeAuthTabs error:', e); }
  try { initAllFormInteractions();  } catch (e) { console.error('[TT] initAllFormInteractions error:', e); }
  try { initLoginSubmit();          } catch (e) { console.error('[TT] initLoginSubmit error:', e); }
  try { initRegisterSubmit();       } catch (e) { console.error('[TT] initRegisterSubmit error:', e); }
  try { initForgotSubmit();         } catch (e) { console.error('[TT] initForgotSubmit error:', e); }
  try { initRecoveryFlow();         } catch (e) { console.error('[TT] initRecoveryFlow error:', e); }
  try { initFeedbackModalAnyPage(); } catch (e) { console.error('[TT] initFeedbackModal error:', e); }
  try { initToolCards();            } catch (e) { console.error('[TT] initToolCards error:', e); }
  try {
    checkAuthStateV2();
    _bindSupabaseAuthChangeListener();
  } catch (e) { console.error('[TT] checkAuthStateV2 error:', e); }
});
