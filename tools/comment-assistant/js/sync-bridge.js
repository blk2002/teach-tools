/**
 * 同步桥接层（M4-1）
 *
 * 职责：
 *   1. 在 commentStorage 关键修改方法后自动触发云端同步
 *   2. 监听网络 online/offline 事件，恢复后自动补传
 *   3. 维护同步状态（idle/syncing/synced/offline/error），供 UI 消费
 *   4. 提供手动同步入口 SyncBridge.sync()
 *
 * 设计要点：
 *   · 同步是「后台、fire-and-forget」的：不阻塞用户操作，失败只更新状态/提示
 *   · 不 patch commentStorage.save()，避免 applyCloudChanges 写入本地时触发循环同步
 *   · 未登录时直接跳过，演示数据由 sync.js 内部过滤
 */
(function () {
  'use strict';

  const SyncBridge = {
    status: 'idle',      // idle | syncing | synced | offline | error
    lastResult: null,
    lastError: null,
    pending: false,      // 同步期间又有新变更，结束后补一次
    initialized: false,
    online: navigator.onLine !== false,
    _syncing: false
  };

  function _isAuthenticated() {
    return typeof commentAuth !== 'undefined' &&
           typeof commentAuth.isAuthenticated === 'function' &&
           commentAuth.isAuthenticated();
  }

  function _emit(status, detail) {
    SyncBridge.status = status;
    try {
      window.dispatchEvent(new CustomEvent('syncbridge:status', {
        detail: { status, ...(detail || {}) }
      }));
    } catch (_) {}
  }

  /** 计算「自上次同步以来本地有变更、待上传」的记录数（近似） */
  function _pendingCount() {
    try {
      const localData = (typeof commentStorage !== 'undefined' && commentStorage.data) ? commentStorage.data : null;
      if (!localData) return 0;

      const last = (typeof SyncEngine !== 'undefined' && SyncEngine._getLastSyncedAt)
        ? SyncEngine._getLastSyncedAt()
        : null;
      const lastTs = last ? new Date(last).getTime() : 0;

      let n = 0;
      const check = (rec) => {
        const t = rec && rec.updatedAt ? new Date(rec.updatedAt).getTime() : 0;
        if (t > lastTs) n++;
      };

      ((localData.schedule && localData.schedule.schedules) || [])
        .filter(s => s.id !== 'demo_schedule')
        .forEach(s => {
          check(s);
          (s.classes || []).forEach(c => {
            if (!c.deletedAt) check(c);
            (c.students || []).forEach(st => {
              if (!st.deletedAt) check(st);
            });
          });
        });

      ((localData.attendance && localData.attendance.records) || [])
        .filter(a => a.scheduleId !== 'demo_schedule')
        .forEach(a => check(a));

      return n;
    } catch (_) {
      return 0;
    }
  }

  /**
   * 执行一次同步。
   * @param {string} reason 触发原因，用于调试
   * @returns {Promise<Object>} SyncEngine.sync() 的返回结果
   */
  async function doSync(reason) {
    if (!SyncBridge.online) {
      _emit('offline', { reason, pending: _pendingCount() });
      return { ok: false, reason: 'offline' };
    }
    if (typeof SyncEngine === 'undefined' || !SyncEngine.sync) {
      return { ok: false, reason: 'sync_engine_not_ready' };
    }
    if (!_isAuthenticated()) {
      _emit('idle', { reason: 'not_logged_in' });
      return { ok: false, reason: 'not_logged_in' };
    }

    if (SyncBridge._syncing) {
      SyncBridge.pending = true;
      return { ok: true, reason: 'already_syncing_queued' };
    }

    SyncBridge._syncing = true;
    _emit('syncing', { reason });

    let result;
    try {
      result = await SyncEngine.sync();
      SyncBridge.lastResult = result;

      if (!result || !result.ok) {
        SyncBridge.lastError = (result && result.reason) || 'unknown';
        _emit('error', { reason: SyncBridge.lastError, result });
      } else {
        _emit('synced', { stats: result.stats, pushed: result.pushed, applied: result.applied, conflicts: result.conflicts });
      }
    } catch (e) {
      SyncBridge.lastError = e && e.message ? e.message : String(e);
      _emit('error', { reason: SyncBridge.lastError });
      result = { ok: false, reason: SyncBridge.lastError };
    } finally {
      SyncBridge._syncing = false;
      if (SyncBridge.pending) {
        SyncBridge.pending = false;
        // 短暂延迟后补传，避免高频连续调用
        setTimeout(() => doSync('pending_catchup').catch(() => {}), 300);
      }
    }

    return result;
  }

  /**
   * 外部触发同步（fire-and-forget）。
   * 由 commentStorage 方法后置钩子、online 事件、手动按钮调用。
   */
  function triggerSync(reason) {
    if (!SyncBridge.online) {
      _emit('offline', { reason, pending: _pendingCount() });
      return;
    }
    if (!_isAuthenticated()) return;
    doSync(reason).catch(() => {});
  }

  /**
   * 给 commentStorage 的关键修改方法包一层同步触发。
   * 注意：不包 save()，否则 applyCloudChanges 写入本地时会循环触发。
   */
  function patchCommentStorage() {
    if (typeof commentStorage === 'undefined') return;

    const METHODS = [
      'saveSchedule', 'deleteSchedule',
      'addClass', 'updateClass', 'deleteClass',
      'addStudent', 'updateStudent', 'deleteStudent',
      'saveAttendanceRecord'
    ];

    METHODS.forEach(name => {
      const original = commentStorage[name];
      if (typeof original !== 'function') return;

      commentStorage[name] = function (...args) {
        const result = original.apply(this, args);
        triggerSync('after_' + name);
        return result;
      };
    });
  }

  /**
   * 初始化桥接层。应在 commentAuth.init() 之后调用。
   */
  function init() {
    if (SyncBridge.initialized) return;
    SyncBridge.initialized = true;

    patchCommentStorage();

    window.addEventListener('online', () => {
      SyncBridge.online = true;
      _emit('online');
      triggerSync('online');
    });

    window.addEventListener('offline', () => {
      SyncBridge.online = false;
      _emit('offline', { reason: 'offline', pending: _pendingCount() });
    });

    // 页面加载后：若已登录，仅拉取云端最新（不自动推），让老数据迁移横幅有机会出现
    if (_isAuthenticated()) {
      doPull('init').catch(() => {});
    }
  }

  async function doPull(reason) {
    if (!SyncBridge.online) {
      _emit('offline', { reason, pending: _pendingCount() });
      return { ok: false, reason: 'offline' };
    }
    if (typeof SyncEngine === 'undefined' || !SyncEngine.pull) {
      return { ok: false, reason: 'sync_engine_not_ready' };
    }
    if (!_isAuthenticated()) {
      _emit('idle', { reason: 'not_logged_in' });
      return { ok: false, reason: 'not_logged_in' };
    }

    _emit('syncing', { reason });
    try {
      const result = await SyncEngine.pull();
      SyncBridge.lastResult = result;
      if (!result || !result.ok) {
        SyncBridge.lastError = (result && result.reason) || 'unknown';
        _emit('error', { reason: SyncBridge.lastError, result });
      } else {
        _emit('synced', { applied: result.applied, pulled: result.pulled, mode: 'pull' });
      }
      return result;
    } catch (e) {
      SyncBridge.lastError = e && e.message ? e.message : String(e);
      _emit('error', { reason: SyncBridge.lastError });
      return { ok: false, reason: SyncBridge.lastError };
    }
  }

  SyncBridge.init = init;
  SyncBridge.sync = () => doSync('manual');
  SyncBridge.pull = () => doPull('manual');

  window.SyncBridge = SyncBridge;
})();
