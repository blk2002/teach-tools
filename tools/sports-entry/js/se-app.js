/* ============================================================
   运动会报名编排器 - 核心/公共工具
   ============================================================ */
(function () {
  'use strict';

  const SE = window.SE = window.SE || {};

  SE.state = {
    stage1: {
      workbook: null,
      sheetName: '',
      classLabel: '',
      students: [],       // {id,name,gender,metrics:{},scores:{}}
      events: [],         // {key,name,category,boys,girls,enabled,teamOnly}
      constraints: { boys: 13, girls: 13, maxEvents: 2 },
      editMode: false,
      pendingSwap: null
    },
    stage2: {
      parsed: null,
      selectedClass: null,
      schedule: null,
      settings: {
        showPeriod: true,
        showBib: false,
        showGroup: true,
        spacing: 'normal',
        colWidth: 'normal'
      }
    }
  };

  /* ---------------- 基础工具 ---------------- */

  const utils = SE.utils = {};

  utils.$ = function (sel, root) { return (root || document).querySelector(sel); };
  utils.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  utils.escapeHtml = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  utils.escapeAttr = function (s) { return utils.escapeHtml(s).replace(/"/g, '&quot;'); };

  utils.toast = function (msg, type) {
    if (typeof window.ttToast === 'function') {
      try { window.ttToast(msg, type || 'info'); return; } catch (_) {}
    }
    let wrap = document.getElementById('seToastWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'seToastWrap';
      wrap.style.cssText = 'position:fixed;right:20px;bottom:24px;z-index:9999;display:flex;flex-direction:column;gap:8px;';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = 'padding:10px 14px;border-radius:8px;background:#2C3E50;color:#fff;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.18);';
    wrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  };

  utils.downloadBlob = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  };

  utils.readArrayBuffer = function (file) {
    return new Promise(function (resolve, reject) {
      const fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsArrayBuffer(file);
    });
  };

  utils.normalizeHeader = function (s) {
    return String(s == null ? '' : s)
      .replace(/\s+/g, '')
      .replace(/[（(]/g, '')
      .replace(/[）)]/g, '')
      .replace(/一分钟/g, '')
      .replace(/分钟/g, '')
      .replace(/成绩/g, '')
      .toLowerCase();
  };

  utils.parsePerf = function (v, isTime) {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).trim();
    if (!s || s === '-' || s === '—' || s === '/' || s === '／') return null;
    s = s.replace(/，/g, ',').replace(/：/g, ':');
    // 1,50.39 或 1:50.39 → 秒
    const m = s.match(/^(\d+)\s*[,:]\s*(\d+(?:\.\d+)?)\s*$/);
    if (m && (isTime || true)) return Number(m[1]) * 60 + Number(m[2]);
    // 1,50. （小数被截断）
    const m2 = s.match(/^(\d+)\s*[,:]\s*(\d+)\.\s*$/);
    if (m2) return Number(m2[1]) * 60 + Number(m2[2]);
    // 4.9米 / 5.1m
    s = s.replace(/[米mM]$/, '');
    const n = Number(s);
    return isFinite(n) ? n : null;
  };

  utils.normalizeEventName = function (s) {
    return String(s == null ? '' : s)
      .replace(/\s+/g, '')
      .replace(/米$/g, '')
      .replace(/×/g, 'x')
      .replace(/X/g, 'x')
      .replace(/跑$/g, '')
      .replace(/^男子/, '')
      .replace(/^女子/, '')
      .toLowerCase();
  };

  utils.periodOrder = function (p) { return p === '下午' ? 1 : 0; };

  utils.timeSortKey = function (t) {
    const m = String(t || '').match(/^(\d{1,2})[:：](\d{2})$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 9999;
  };

  utils.daySortKey = function (d) {
    const m = String(d || '').match(/(\d{1,2})月(\d{1,2})日/);
    return m ? Number(m[1]) * 100 + Number(m[2]) : 9999;
  };

  utils.classDisplayName = function (title) {
    const s = String(title || '');
    const parts = s.split('·');
    if (parts.length === 2) {
      const grade = parts[0].trim();
      let cls = parts[1].trim();
      if (cls.indexOf(grade) === 0) cls = cls.slice(grade.length).trim();
      const num = cls.match(/(\d+)/);
      if (num) return grade + num[1] + '班';
      return (grade + cls).replace(/\s+/g, '');
    }
    return s.replace(/[·\s]/g, '');
  };

  utils.shortClassLabel = function (grade, className) {
    const g = String(grade || '').replace(/年级/g, '').trim();
    const gChar = g ? g.charAt(0) : '班';
    const m = String(className || '').match(/(\d+)/);
    return gChar + (m ? m[1] : '') + '班';
  };

  utils.stamp = function () {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  };

  utils.uid = (function () {
    let n = 0;
    return function (prefix) { n += 1; return (prefix || 'id') + '_' + n; };
  })();

  /* ---------------- 页签与初始化 ---------------- */

  SE.ui = SE.ui || {};
  SE.ui.switchStage = function (n) {
    utils.$$('.se-tab').forEach(function (b) {
      b.classList.toggle('is-active', String(b.dataset.stage) === String(n));
    });
    const s1 = document.getElementById('seStage1');
    const s2 = document.getElementById('seStage2');
    if (s1) s1.hidden = String(n) !== '1';
    if (s2) s2.hidden = String(n) !== '2';
  };

  async function initAuth() {
    let authResult = null;
    try {
      if (typeof window.requireLogin === 'function') {
        authResult = await window.requireLogin();
      }
    } catch (e) { console.error('[SE] requireLogin failed:', e); }
    const authLevel = (authResult && authResult.authLevel) || 'guest';
    const user = (authResult && authResult.user) || null;
    const profile = (authResult && authResult.profile) || null;
    try {
      if (typeof window.renderIdentityByLevel === 'function') {
        window.renderIdentityByLevel(authLevel, user, profile);
      }
    } catch (e) { console.error('[SE] renderIdentity error:', e); }
    try {
      if (typeof window.lockFeedbackIfNotLoggedIn === 'function') {
        window.lockFeedbackIfNotLoggedIn(authLevel);
      }
    } catch (e) { console.error('[SE] lockFeedback error:', e); }
    try {
      if (typeof window.initFeedbackModalAnyPage === 'function') {
        window.initFeedbackModalAnyPage();
      }
    } catch (e) { console.error('[SE] initFeedback error:', e); }
    try {
      if (typeof window.mountAuthWatch === 'function') {
        window.mountAuthWatch(function (r) {
          const lv = (r && r.authLevel) || 'guest';
          const u = (r && r.user) || null;
          const p = (r && r.profile) || null;
          try { window.renderIdentityByLevel(lv, u, p); } catch (_) {}
          try { window.lockFeedbackIfNotLoggedIn(lv); } catch (_) {}
        });
      }
    } catch (e) { console.error('[SE] mountAuthWatch error:', e); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initAuth();

    utils.$$('.se-tab').forEach(function (btn) {
      btn.addEventListener('click', function () { SE.ui.switchStage(btn.dataset.stage); });
    });

    try { if (SE.stage1 && SE.stage1.init) SE.stage1.init(); } catch (e) { console.error('[SE] stage1 init:', e); }
    try { if (SE.stage2 && SE.stage2.init) SE.stage2.init(); } catch (e) { console.error('[SE] stage2 init:', e); }
  });
})();
