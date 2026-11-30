/* ========================================
   课堂计时器 - 逻辑脚本
   两种模式：倒计时 / 正计时
   localStorage 持久化设置（不持久化计时状态）
   ======================================== */

const STORAGE_KEY = 'teachtools_timer_v1';

// 计时器状态（不持久化，刷新重置）
const state = {
  mode: 'countdown',       // 'countdown' | 'stopwatch'
  totalMs: 0,              // 倒计时模式：总时长 ms；正计时模式：已过时长 ms
  remainingMs: 0,          // 倒计时剩余 ms（正计时时 = totalMs）
  running: false,
  intervalId: null,
  finishAnchor: 0,         // performance.now() 锚点，避免 setTimeout 累积漂移
};

// 设置（持久化）
const settings = {
  mode: 'countdown',
  presetSeconds: 300,
  sound: true,
};

/* ================= 初始化 ================= */
document.addEventListener('DOMContentLoaded', async () => {
  // ========== 1. 认证初始化：requireLogin 永远不踢人 ==========
  let authResult = null;
  try {
    authResult = (typeof requireLogin === 'function') ? (await requireLogin()) : null;
  } catch (e) { console.error('[TT] requireLogin failed:', e); authResult = null; }
  const authLevel = (authResult && authResult.authLevel) || 'guest';
  const user      = (authResult && authResult.user) || null;
  const profile   = (authResult && authResult.profile) || null;

  // ========== 2. 渲染顶栏身份 ==========
  try { if (typeof renderIdentityByLevel === 'function') renderIdentityByLevel(authLevel, user, profile); }
  catch (e) { console.error('[TT] renderIdentityByLevel error:', e); }

  // ========== 3. 反馈按钮锁态 ==========
  try { if (typeof lockFeedbackIfNotLoggedIn === 'function') lockFeedbackIfNotLoggedIn(authLevel); }
  catch (e) { console.error('[TT] lockFeedback error:', e); }

  // ========== 4. 反馈弹窗 ==========
  try { if (typeof initFeedbackModalAnyPage === 'function') initFeedbackModalAnyPage(); }
  catch (e) { console.error('[TT] initFeedbackModalAnyPage error:', e); }

  // ========== 5. 监听登录态变化 ==========
  try {
    if (typeof mountAuthWatch === 'function') {
      mountAuthWatch(function (newResult) {
        const lv = (newResult && newResult.authLevel) || 'guest';
        const u  = (newResult && newResult.user) || null;
        const p  = (newResult && newResult.profile) || null;
        try { renderIdentityByLevel(lv, u, p); } catch (_) {}
        try { lockFeedbackIfNotLoggedIn(lv); } catch (_) {}
      });
    }
  } catch (e) { console.error('[TT] mountAuthWatch error:', e); }

  // ========== 6. 侧边栏切换：已由 js/app.js 的 initSidebarToggle() 统一接管 ==========

  loadFromStorage();
  applySettingsToUI();
  bindEvents();
  updateDisplay();
});

/* ================ localStorage ================ */
function saveToStorage() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings })); }
  catch (e) { /* 静默 */ }
}
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.settings) Object.assign(settings, data.settings);
  } catch (e) { /* 静默 */ }
}

function applySettingsToUI() {
  switchMode(settings.mode, true);
  refreshSoundBtn();
  // 倒计时：用上次的预设时间初始化
  if (settings.mode === 'countdown') {
    state.totalMs = settings.presetSeconds * 1000;
    state.remainingMs = state.totalMs;
    highlightPreset(settings.presetSeconds);
    syncInputsFromTotal();
  } else {
    state.totalMs = 0;
    state.remainingMs = 0;
  }
  updateDisplay();
}

/* ================ 事件绑定 ================ */
function bindEvents() {
  // 模式 tab
  document.querySelectorAll('.tm-mode-tab').forEach(tab => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));
  });

  // 预设按钮
  document.querySelectorAll('.tm-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      if (state.running) return;
      const sec = parseInt(btn.dataset.sec, 10);
      settings.presetSeconds = sec;
      state.totalMs = sec * 1000;
      state.remainingMs = state.totalMs;
      highlightPreset(sec);
      syncInputsFromTotal();
      updateDisplay();
      saveToStorage();
    });
  });

  // 自定义输入
  document.getElementById('applyCustomBtn').addEventListener('click', () => {
    if (state.running) return;
    const h = clampInt(document.getElementById('inputH').value, 0, 99);
    const m = clampInt(document.getElementById('inputM').value, 0, 59);
    const s = clampInt(document.getElementById('inputS').value, 0, 59);
    const totalSec = h * 3600 + m * 60 + s;
    if (totalSec <= 0) { ttToast('请设定大于 0 的时间', 'warn'); return; }
    settings.presetSeconds = totalSec;
    state.totalMs = totalSec * 1000;
    state.remainingMs = state.totalMs;
    highlightPreset(totalSec);
    updateDisplay();
    saveToStorage();
  });

  // 控制按钮
  document.getElementById('startBtn').addEventListener('click', toggleRun);
  document.getElementById('resetBtn').addEventListener('click', reset);

  // 声音开关
  document.getElementById('toggleSoundBtn').addEventListener('click', () => {
    settings.sound = !settings.sound;
    refreshSoundBtn();
    saveToStorage();
    if (settings.sound) playBeep(880, 0.12);
  });

  // 全屏按钮
  document.getElementById('fullscreenBtn').addEventListener('click', toggleFullscreen);

  // Esc 退出全屏
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    // 空格 = 开始/暂停（仅聚焦不在输入框时）
    if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      toggleRun();
    }
  });

  // 监听浏览器全屏变化，同步样式
  document.addEventListener('fullscreenchange', () => {
    const w = document.querySelector('.content-wrapper');
    if (!w) return;
    if (document.fullscreenElement) w.classList.add('tm-fullscreen');
    else w.classList.remove('tm-fullscreen');
  });
}

function clampInt(v, min, max) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function refreshSoundBtn() {
  const btn = document.getElementById('toggleSoundBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', settings.sound ? 'true' : 'false');
  btn.classList.toggle('active', !!settings.sound);
}

function highlightPreset(sec) {
  document.querySelectorAll('.tm-preset').forEach(b => {
    b.classList.toggle('active', parseInt(b.dataset.sec, 10) === sec);
  });
}

function syncInputsFromTotal() {
  const totalSec = Math.floor(state.totalMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  document.getElementById('inputH').value = h;
  document.getElementById('inputM').value = m;
  document.getElementById('inputS').value = s;
}

/* ================ 模式切换 ================ */
function switchMode(mode, silent = false) {
  if (!['countdown', 'stopwatch'].includes(mode)) return;
  // 切模式时如果正在运行，先停
  if (state.running) stopTick();
  state.mode = mode;
  settings.mode = mode;

  document.querySelectorAll('.tm-mode-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.mode === mode);
  });

  const presets = document.getElementById('tmPresets');
  const custom = document.getElementById('tmCustom');
  if (mode === 'countdown') {
    presets.classList.remove('hidden');
    custom.classList.remove('hidden');
    state.totalMs = settings.presetSeconds * 1000;
    state.remainingMs = state.totalMs;
    syncInputsFromTotal();
    highlightPreset(settings.presetSeconds);
  } else {
    presets.classList.add('hidden');
    custom.classList.add('hidden');
    state.totalMs = 0;
    state.remainingMs = 0;
  }

  state.running = false;
  updateStartBtn();
  updateDisplay();
  if (!silent) saveToStorage();
}

/* ================ 运行/暂停 ================ */
function toggleRun() {
  if (state.running) {
    pauseTick();
  } else {
    startTick();
  }
}

function startTick() {
  if (state.mode === 'countdown') {
    if (state.remainingMs <= 0) {
      // 倒计时结束了，点开始 = 重置后再开始
      reset();
      state.remainingMs = state.totalMs;
    }
  }
  state.running = true;
  state.finishAnchor = performance.now();
  state.intervalId = setInterval(tick, 250); // 250ms 足够顺滑，CPU 友好
  updateStartBtn();
}

function pauseTick() {
  if (state.intervalId) { clearInterval(state.intervalId); state.intervalId = null; }
  // 用 anchor 校准实际已过去的时间，避免 setInterval 累积漂移
  const now = performance.now();
  const elapsed = now - state.finishAnchor;
  if (state.mode === 'stopwatch') {
    state.totalMs += elapsed;
    state.remainingMs = state.totalMs;
  } else {
    state.remainingMs -= elapsed;
    if (state.remainingMs < 0) state.remainingMs = 0;
  }
  state.running = false;
  updateStartBtn();
  updateDisplay();
}

function stopTick() {
  if (state.intervalId) { clearInterval(state.intervalId); state.intervalId = null; }
  state.running = false;
}

function tick() {
  const now = performance.now();
  const elapsed = now - state.finishAnchor;
  if (state.mode === 'stopwatch') {
    state.remainingMs = state.totalMs + elapsed;
  } else {
    state.remainingMs = state.totalMs - elapsed;
    if (state.remainingMs <= 0) {
      state.remainingMs = 0;
      updateDisplay();
      finishCountdown();
      return;
    }
  }
  updateDisplay();
}

function finishCountdown() {
  stopTick();
  // 红色闪烁 + 声音
  document.getElementById('tmDisplay').classList.add('done');
  if (settings.sound) {
    // 3 声 beep
    let i = 0;
    const iv = setInterval(() => {
      playBeep(1040, 0.25);
      i++;
      if (i >= 3) clearInterval(iv);
    }, 350);
  }
  updateStartBtn();
}

function reset() {
  stopTick();
  document.getElementById('tmDisplay').classList.remove('urgent', 'done');
  if (state.mode === 'countdown') {
    state.totalMs = settings.presetSeconds * 1000;
    state.remainingMs = state.totalMs;
  } else {
    state.totalMs = 0;
    state.remainingMs = 0;
  }
  updateStartBtn();
  updateDisplay();
}

/* ================ 渲染时间 ================ */
function updateDisplay() {
  const ms = state.remainingMs;
  const totalSec = Math.ceil(ms / 1000);  // 向上取整，最后 1 秒显示完整
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  document.getElementById('tmHours').textContent = pad2(h);
  document.getElementById('tmMinutes').textContent = pad2(m);
  document.getElementById('tmSeconds').textContent = pad2(s);

  // 最后 10 秒红色闪烁（倒计时 + 运行中）
  const display = document.getElementById('tmDisplay');
  if (state.mode === 'countdown' && state.running && ms > 0 && ms <= 10000) {
    display.classList.add('urgent');
  } else {
    display.classList.remove('urgent');
  }
}

function pad2(n) { return String(n).padStart(2, '0'); }

/* ================ 开始按钮状态 ================ */
function updateStartBtn() {
  const btn = document.getElementById('startBtn');
  btn.classList.remove('paused', 'stopped');

  if (state.running) {
    btn.textContent = '⏸ 暂停';
    return;
  }

  // 倒计时结束（剩余 0 且模式为 countdown）
  if (state.mode === 'countdown' && state.remainingMs <= 0) {
    btn.textContent = '🔄 重新开始';
    btn.classList.add('stopped');
    return;
  }

  // 暂停过（remaining > 0）→ 继续
  if (state.mode === 'countdown' && state.remainingMs < state.totalMs) {
    btn.textContent = '▶ 继续';
    btn.classList.add('paused');
    return;
  }
  if (state.mode === 'stopwatch' && state.totalMs > 0) {
    btn.textContent = '▶ 继续';
    btn.classList.add('paused');
    return;
  }

  // 全新开始
  btn.textContent = '▶ 开始';
}

/* ================ 全屏 ================ */
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    const wrap = document.querySelector('.content-wrapper');
    if (wrap && wrap.requestFullscreen) {
      wrap.requestFullscreen().catch(err => {
        console.warn('全屏失败:', err);
        // 如果 requestFullscreen 不支持，降级用 CSS 全屏
        wrap.classList.add('tm-fullscreen');
      });
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

/* ================ 提示音 ================ */
let audioCtx = null;
function playBeep(freq = 880, durSec = 0.15) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durSec);
    o.start();
    o.stop(ctx.currentTime + durSec + 0.05);
  } catch (e) { /* 静默 */ }
}

/* ================ 侧边栏 + 反馈弹窗 ================
   两者均已由 js/app.js 统一接管：
   - initSidebarToggle()          ：切换逻辑（默认展开、不记忆状态；锁定页强制展开）
   - initFeedbackModalAnyPage()   ：支持未登录锁定拦截、统一 submitFeedback、关闭后清空输入框 */
