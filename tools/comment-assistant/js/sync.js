/**
 * 课表考勤云端同步引擎（M3）
 *
 * 设计要点（对应 docs/superpowers/specs/2026-09-05-cloud-sync-design.md）：
 *   · 本地优先：所有读写先落本地，再与云端对齐；断网可用
 *   · 记录级增量：不做整块覆盖，逐条比对 updated_at 决定推还是拉
 *   · LWW：同一条记录两端都改过 → 取 updated_at 较新的一方
 *   · 软删除：删除只标 deleted_at，靠同步下发删除标记（不物理删）
 *   · id 映射：本地字符串 id（id_xxx） ↔ 云端 uuid，映射持久化在本地
 *   · 拍平/重组：本地嵌套结构（schedule.classes[].students[]）↔ 云端关系化表
 *
 * ── updated_at 语义（关键，勿改）─────────────────────────────
 * updated_at = **客户端数据变更时间**，由本地记录的 updatedAt 写入。
 * 服务端触发器不得覆盖它，否则每次同步都会把 updated_at 刷成 now()，
 * 导致 LWW 判定失效（云端永远比本地新 → 本地改动永远推不上去）。
 * 配套触发器见 docs/cloud-sync-migration.sql 第 8 节（set_updated_at 只做 insert 兜底）。
 * ─────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  // ============ 常量 ============
  const MAP_KEY = 'teachtools_cloud_id_map';       // 本地 id ↔ 云端 uuid 映射
  const SYNC_META_KEY = 'teachtools_cloud_sync_meta'; // 同步游标 lastSyncedAt
  const LAYERS = ['schedules', 'classes', 'students', 'attendance'];

  // 演示数据标识：未登录时给访客体验用的假课表（app.js loadDemoData）。
  // 绝不能同步到云端——否则老师登录后会看到一堆不存在的班级混在真实数据里。
  // 注意：登录时 app.js 已会主动删除 demo_schedule，这里是防御性兜底，
  // 防止任何绕过路径（如登录态判定异常）把演示数据推上去。
  const DEMO_SCHEDULE_ID = 'demo_schedule';

  function _isDemoSchedule(s) {
    return !!s && (s.id === DEMO_SCHEDULE_ID || s.isDemo === true);
  }
  function _isDemoAttendance(a) {
    if (!a) return false;
    if (a.scheduleId === DEMO_SCHEDULE_ID) return true;
    return typeof a.classId === 'string' && a.classId.indexOf('test_class_') === 0;
  }

  // ============ 工具 ============
  function _nowISO() { return new Date().toISOString(); }

  function _uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0, v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function _isUuid(s) {
    return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
  }

  /** 任意时间值 → 毫秒时间戳（无法解析返回 0，保证比较不抛错） */
  function _ts(v) {
    if (!v) return 0;
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'number') return v;
    const t = Date.parse(v);
    return isNaN(t) ? 0 : t;
  }

  /** 取本地记录的变更时间戳：优先 updatedAt，回退 createdAt */
  function _pickTs(rec) { return _ts(rec && (rec.updatedAt || rec.createdAt)); }

  /** 取本地记录变更时间的 ISO 串，供写入云端 updated_at */
  function _isoOf(rec) {
    const t = _pickTs(rec);
    return t ? new Date(t).toISOString() : _nowISO();
  }

  function _sb() {
    if (typeof getSupabase === 'function') return getSupabase();
    return null;
  }

  async function _uid() {
    try {
      if (typeof getCurrentUser === 'function') {
        const u = await getCurrentUser();
        return u ? u.id : null;
      }
    } catch (_) {}
    const sb = _sb();
    if (sb && sb.auth) {
      try {
        const r = await sb.auth.getUser();
        return (r && r.data && r.data.user) ? r.data.user.id : null;
      } catch (_) {}
    }
    return null;
  }

  // ============ id 映射 ============
  function _loadMap() {
    try {
      const raw = localStorage.getItem(MAP_KEY);
      const m = raw ? JSON.parse(raw) : null;
      return {
        schedules: (m && m.schedules) || {},
        classes: (m && m.classes) || {},
        students: (m && m.students) || {},
        attendance: (m && m.attendance) || {}
      };
    } catch (_) {
      return { schedules: {}, classes: {}, students: {}, attendance: {} };
    }
  }
  function _saveMap(map) {
    try { localStorage.setItem(MAP_KEY, JSON.stringify(map)); } catch (_) {}
  }

  /**
   * 本地 id → 云端 uuid。
   * 若 localId 本身已是 uuid（另一台设备同步过来的记录），直接返回它，
   * 不再生成新 uuid——否则同一条数据会在云端被映射成两条。
   */
  function _toCloudId(map, type, localId) {
    if (!localId) return null;
    if (_isUuid(localId)) return localId;
    return (map[type] && map[type][localId]) || null;
  }

  function _ensureCloudId(map, type, localId) {
    if (!localId) return null;
    if (_isUuid(localId)) return localId;
    let m = map[type] || (map[type] = {});
    if (!m[localId]) m[localId] = _uuid();
    return m[localId];
  }

  /** 云端 uuid → 本地 id（找不到返回 null） */
  function _reverseLookup(map, type, cloudId) {
    const m = map[type] || {};
    for (const k in m) { if (m[k] === cloudId) return k; }
    return null;
  }

  /** 记录映射（非 uuid 的本地 id 才记） */
  function _remember(map, type, localId, cloudId) {
    if (!localId || !cloudId || _isUuid(localId)) return;
    if (!map[type]) map[type] = {};
    map[type][localId] = cloudId;
  }

  /**
   * 把考勤对象里 keyed by 学生 id 的字段做本地↔云端 id 映射。
   * reverse=false: 本地 id → 云端 uuid（推上去前）
   * reverse=true : 云端 uuid → 本地 id（拉下来后）
   */
  function _mapStudentKeys(obj, map, reverse) {
    const out = {};
    Object.keys(obj || {}).forEach(k => {
      const mapped = reverse
        ? (_reverseLookup(map, 'students', k) || k)
        : (_ensureCloudId(map, 'students', k) || k);
      out[mapped] = obj[k];
    });
    return out;
  }

  // ============ 拍平：本地嵌套 → 云端关系化 ============

  function flattenSchedule(schedule, map) {
    const sid = _ensureCloudId(map, 'schedules', schedule.id);
    const rows = {
      schedule: {
        id: sid,
        name: schedule.name || '',
        term_label: schedule.termLabel || schedule.term_label || null,
        archived_at: schedule.archivedAt || null,
        deleted_at: schedule.deletedAt || null,
        updated_at: _isoOf(schedule)
      },
      classes: [],
      students: []
    };
    (schedule.classes || []).forEach(cls => {
      const cid = _ensureCloudId(map, 'classes', cls.id);
      rows.classes.push({
        id: cid,
        schedule_id: sid,
        name: cls.name || '',
        day_of_week: cls.dayOfWeek != null ? cls.dayOfWeek : null,
        start_time: cls.startTime || null,
        end_time: cls.endTime || null,
        deleted_at: cls.deletedAt || null,
        updated_at: _isoOf(cls)
      });
      (cls.students || []).forEach(st => {
        rows.students.push({
          id: _ensureCloudId(map, 'students', st.id),
          class_id: cid,
          name: st.name || '',
          note: st.note || null,
          deleted_at: st.deletedAt || null,
          updated_at: _isoOf(st)
        });
      });
    });
    return rows;
  }

  function flattenAttendance(rec, map) {
    return {
      id: _ensureCloudId(map, 'attendance', rec.id),
      schedule_id: _ensureCloudId(map, 'schedules', rec.scheduleId),
      class_id: _ensureCloudId(map, 'classes', rec.classId),
      class_name: rec.className || '',
      date: rec.date,
      students: _mapStudentKeys(rec.students, map, false),
      reasons: _mapStudentKeys(rec.reasons, map, false),
      extras: rec.extras || [],
      deleted_at: rec.deletedAt || null,
      updated_at: _isoOf(rec)
    };
  }

  /**
   * 把本地整份数据摊平成四层「可比对待同步行」。
   * 每层元素 = { localId, cloudId, updatedAt(数字), row(云端格式) }
   */
  function _collectLocalRows(localData, map) {
    const rows = { schedules: [], classes: [], students: [], attendance: [] };
    // 过滤演示数据：演示课表及其下所有班级/学生都不会被收集，自然不会同步
    const scheds = ((localData.schedule && localData.schedule.schedules) || [])
      .filter(s => !_isDemoSchedule(s));

    scheds.forEach(s => {
      const sid = _ensureCloudId(map, 'schedules', s.id);
      rows.schedules.push({
        localId: s.id,
        cloudId: sid,
        updatedAt: _pickTs(s),
        row: {
          id: sid,
          name: s.name || '',
          term_label: s.termLabel || null,
          archived_at: s.archivedAt || null,
          deleted_at: s.deletedAt || null,
          updated_at: _isoOf(s)
        }
      });

      (s.classes || []).forEach(c => {
        const cid = _ensureCloudId(map, 'classes', c.id);
        rows.classes.push({
          localId: c.id,
          cloudId: cid,
          updatedAt: _pickTs(c),
          row: {
            id: cid,
            schedule_id: sid,
            name: c.name || '',
            day_of_week: c.dayOfWeek != null ? c.dayOfWeek : null,
            start_time: c.startTime || null,
            end_time: c.endTime || null,
            deleted_at: c.deletedAt || null,
            updated_at: _isoOf(c)
          }
        });

        (c.students || []).forEach(st => {
          const stid = _ensureCloudId(map, 'students', st.id);
          rows.students.push({
            localId: st.id,
            cloudId: stid,
            updatedAt: _pickTs(st),
            row: {
              id: stid,
              class_id: cid,
              name: st.name || '',
              note: st.note || null,
              deleted_at: st.deletedAt || null,
              updated_at: _isoOf(st)
            }
          });
        });
      });
    });

    ((localData.attendance && localData.attendance.records) || [])
      .filter(a => !_isDemoAttendance(a))
      .forEach(a => {
      const aid = _ensureCloudId(map, 'attendance', a.id);
      rows.attendance.push({
        localId: a.id,
        cloudId: aid,
        updatedAt: _pickTs(a),
        row: {
          id: aid,
          schedule_id: _ensureCloudId(map, 'schedules', a.scheduleId),
          class_id: _ensureCloudId(map, 'classes', a.classId),
          class_name: a.className || '',
          date: a.date,
          students: _mapStudentKeys(a.students, map, false),
          reasons: _mapStudentKeys(a.reasons, map, false),
          extras: a.extras || [],
          deleted_at: a.deletedAt || null,
          updated_at: _isoOf(a)
        }
      });
    });

    return rows;
  }

  // ============ 重组：云端关系化 → 本地嵌套（全量重组用） ============

  function assembleSchedule(scheduleRow, classRows, studentRows, map) {
    const localId = _reverseLookup(map, 'schedules', scheduleRow.id) || scheduleRow.id;
    const classes = classRows.map(cr => {
      const cLocalId = _reverseLookup(map, 'classes', cr.id) || cr.id;
      const students = studentRows
        .filter(sr => sr.class_id === cr.id)
        .map(sr => ({
          id: _reverseLookup(map, 'students', sr.id) || sr.id,
          name: sr.name,
          note: sr.note,
          deletedAt: sr.deleted_at || undefined
        }));
      return {
        id: cLocalId,
        name: cr.name,
        dayOfWeek: cr.day_of_week,
        startTime: cr.start_time,
        endTime: cr.end_time,
        deletedAt: cr.deleted_at || undefined,
        students
      };
    });
    return {
      id: localId,
      name: scheduleRow.name,
      termLabel: scheduleRow.term_label,
      archivedAt: scheduleRow.archived_at || undefined,
      deletedAt: scheduleRow.deleted_at || undefined,
      classes
    };
  }

  // ============ 云端读写 ============

  /**
   * 拉取当前用户云端四表全量（**含软删除记录**）。
   * 必须含软删除：否则「删除」这个动作无法同步到其他设备。
   */
  async function pullAll() {
    const uid = await _uid();
    const sb = _sb();
    if (!uid || !sb || !sb.from) return null;

    const out = { schedules: [], classes: [], students: [], attendance: [] };
    for (const t of LAYERS) {
      const r = await sb.from(t).select('*').eq('user_id', uid);
      if (r.error) { console.error('pullAll 拉取失败', t, r.error); return null; }
      out[t] = r.data || [];
    }
    return out;
  }

  /** 只拉未删除的（业务读取用，同步引擎不要用这个） */
  async function pullActive() {
    const all = await pullAll();
    if (!all) return null;
    LAYERS.forEach(t => { all[t] = (all[t] || []).filter(r => !r.deleted_at); });
    return all;
  }

  /**
   * upsert 一条记录。
   * 注意：updated_at **由 row 提供**（客户端数据变更时间），这里不覆盖，
   * 否则会破坏 LWW 判定。
   */
  async function _upsert(table, row, uid) {
    const sb = _sb();
    if (!sb || !sb.from) return { ok: false, error: { message: 'no_client' } };
    const payload = { ...row, user_id: uid };
    const r = await sb.from(table).upsert(payload, { onConflict: 'id' });
    if (r.error) {
      console.error('upsert 失败', table, r.error);
      return { ok: false, error: r.error };
    }
    return { ok: true };
  }

  /** 软删除（标 deleted_at，不物理删） */
  async function _softDelete(table, cloudId, uid) {
    const sb = _sb();
    if (!sb || !sb.from) return { ok: false, error: { message: 'no_client' } };
    const r = await sb.from(table).update({ deleted_at: _nowISO() }).eq('id', cloudId).eq('user_id', uid);
    if (r.error) { console.error('softDelete 失败', table, r.error); return { ok: false, error: r.error }; }
    return { ok: true };
  }

  // ============ 同步计划（纯函数，可单测） ============

  /**
   * 比对本地与云端，产出同步计划。
   * 对每一层、每一条记录：
   *   · 云端没有            → push（新增）
   *   · 两边都有，本地更新  → push（覆盖云端）
   *   · 两边都有，云端更新  → 拉到本地
   *   · 两边都有，时间相同  → 跳过
   * · 云端有、本地没有      → 拉到本地（另一台设备新建的）
   *
   * @returns {{push:Object, local:Object, stats:Object}}
   */
  function computeSyncPlan(localData, cloud, map) {
    const plan = {
      push: { schedules: [], classes: [], students: [], attendance: [] },
      local: { schedules: [], classes: [], students: [], attendance: [] },
      stats: { push: 0, pull: 0, same: 0 }
    };
    const rows = _collectLocalRows(localData, map);
    const conflictDetails = [];

    LAYERS.forEach(type => {
      const cloudRows = cloud[type] || [];
      const cloudById = {};
      cloudRows.forEach(r => { cloudById[r.id] = r; });

      const seen = {};
      (rows[type] || []).forEach(lr => {
        if (!lr.cloudId) return;
        const cr = cloudById[lr.cloudId];
        seen[lr.cloudId] = true;
        if (!cr) {
          plan.push[type].push(lr.row);
          plan.stats.push++;
        } else {
          const lt = lr.updatedAt;
          const ct = _ts(cr.updated_at);
          if (lt > ct) {
            plan.push[type].push(lr.row);
            plan.stats.push++;
          } else if (ct > lt) {
            plan.local[type].push(cr);
            plan.stats.pull++;
            if (lt > 0) conflictDetails.push({ type, id: cr.id, local: lt, cloud: ct, winner: 'cloud' });
          } else {
            plan.stats.same++;
          }
        }
      });

      cloudRows.forEach(cr => {
        if (!seen[cr.id]) {
          plan.local[type].push(cr);
          plan.stats.pull++;
        }
      });
    });

    plan.conflicts = conflictDetails;
    return plan;
  }

  // ============ 应用云端变更到本地 ============

  /**
   * 把云端变更写回本地嵌套结构。
   * 只改「被判定为云端更新」的记录，不动本地较新的记录（避免覆盖本地改动）。
   * @returns {number} 实际写入的条数
   */
  function applyCloudChanges(localData, changes, map) {
    if (!localData) return 0;
    if (!localData.schedule) localData.schedule = {};
    if (!localData.schedule.schedules) localData.schedule.schedules = [];
    if (!localData.attendance) localData.attendance = {};
    if (!localData.attendance.records) localData.attendance.records = [];
    let n = 0;

    const _findSched = id => localData.schedule.schedules.find(x => x.id === id);
    const _findClass = cid => {
      let hit = null;
      localData.schedule.schedules.forEach(s => {
        (s.classes || []).forEach(c => { if (c.id === cid) hit = c; });
      });
      return hit;
    };

    // --- schedules ---
    (changes.schedules || []).forEach(cr => {
      const localId = _reverseLookup(map, 'schedules', cr.id) || cr.id;
      let s = _findSched(localId);
      if (!s) {
        s = { id: localId, name: cr.name, termLabel: cr.term_label, archivedAt: cr.archived_at, deletedAt: cr.deleted_at || undefined, classes: [], createdAt: cr.created_at, updatedAt: cr.updated_at };
        localData.schedule.schedules.push(s);
      } else {
        s.name = cr.name;
        s.termLabel = cr.term_label;
        s.archivedAt = cr.archived_at || undefined;
        s.deletedAt = cr.deleted_at || undefined;
        s.updatedAt = cr.updated_at;
      }
      _remember(map, 'schedules', localId, cr.id);
      n++;
    });

    // --- classes（挂到所属 schedule 下）---
    (changes.classes || []).forEach(cr => {
      const localId = _reverseLookup(map, 'classes', cr.id) || cr.id;
      const schedLocalId = _reverseLookup(map, 'schedules', cr.schedule_id) || cr.schedule_id;
      let sched = _findSched(schedLocalId);
      if (!sched) return; // 父课表缺失（异常数据），跳过避免污染
      if (!sched.classes) sched.classes = [];
      let c = sched.classes.find(x => x.id === localId);
      if (!c) {
        c = { id: localId, name: cr.name, dayOfWeek: cr.day_of_week, startTime: cr.start_time, endTime: cr.end_time, deletedAt: cr.deleted_at || undefined, students: [], createdAt: cr.created_at, updatedAt: cr.updated_at };
        sched.classes.push(c);
      } else {
        c.name = cr.name;
        c.dayOfWeek = cr.day_of_week;
        c.startTime = cr.start_time;
        c.endTime = cr.end_time;
        c.deletedAt = cr.deleted_at || undefined;
        c.updatedAt = cr.updated_at;
      }
      _remember(map, 'classes', localId, cr.id);
      n++;
    });

    // --- students（三层定位）---
    (changes.students || []).forEach(cr => {
      const localId = _reverseLookup(map, 'students', cr.id) || cr.id;
      const classLocalId = _reverseLookup(map, 'classes', cr.class_id) || cr.class_id;
      const target = _findClass(classLocalId);
      if (!target) return;
      if (!target.students) target.students = [];
      let st = target.students.find(x => x.id === localId);
      if (!st) {
        st = { id: localId, name: cr.name, note: cr.note, deletedAt: cr.deleted_at || undefined, createdAt: cr.created_at, updatedAt: cr.updated_at };
        target.students.push(st);
      } else {
        st.name = cr.name;
        st.note = cr.note;
        st.deletedAt = cr.deleted_at || undefined;
        st.updatedAt = cr.updated_at;
      }
      _remember(map, 'students', localId, cr.id);
      n++;
    });

    // --- attendance ---
    (changes.attendance || []).forEach(cr => {
      const localId = _reverseLookup(map, 'attendance', cr.id) || cr.id;
      const schedLocalId = _reverseLookup(map, 'schedules', cr.schedule_id) || cr.schedule_id;
      const classLocalId = _reverseLookup(map, 'classes', cr.class_id) || cr.class_id;
      let a = localData.attendance.records.find(x => x.id === localId);
      const localStudents = _mapStudentKeys(cr.students, map, true);
      const localReasons = _mapStudentKeys(cr.reasons, map, true);
      if (!a) {
        a = {
          id: localId, scheduleId: schedLocalId, classId: classLocalId,
          className: cr.class_name, date: cr.date,
          students: localStudents, reasons: localReasons, extras: cr.extras || [],
          deletedAt: cr.deleted_at || undefined,
          createdAt: cr.created_at, updatedAt: cr.updated_at
        };
        localData.attendance.records.push(a);
      } else {
        a.className = cr.class_name;
        a.date = cr.date;
        a.students = localStudents;
        a.reasons = localReasons;
        a.extras = cr.extras || [];
        a.deletedAt = cr.deleted_at || undefined;
        a.updatedAt = cr.updated_at;
      }
      _remember(map, 'attendance', localId, cr.id);
      n++;
    });

    return n;
  }

  // ============ 同步主流程 ============

  function _getLastSyncedAt() {
    try {
      const raw = localStorage.getItem(SYNC_META_KEY);
      return raw ? (JSON.parse(raw).lastSyncedAt || null) : null;
    } catch (_) { return null; }
  }
  function _setLastSyncedAt(iso) {
    try { localStorage.setItem(SYNC_META_KEY, JSON.stringify({ lastSyncedAt: iso })); } catch (_) {}
  }

  /**
   * 补齐本地老数据缺失的时间戳。
   *
   * 历史数据里，addStudent 一度完全没有写 createdAt/updatedAt，
   * 这类记录的时间戳恒为 0 → LWW 判定时必然「输给」云端 → 本地改动被反向覆盖。
   * 同步前统一兜底：没有 updatedAt 的用 createdAt，都没有的用当前时间。
   *
   * @returns {number} 补齐的字段数
   */
  function _ensureLocalTimestamps(localData) {
    if (!localData) return 0;
    let fixed = 0;
    const now = _nowISO();
    const fix = (obj) => {
      if (!obj.updatedAt) { obj.updatedAt = obj.createdAt || now; fixed++; }
      if (!obj.createdAt) { obj.createdAt = obj.updatedAt; }
    };
    ((localData.schedule && localData.schedule.schedules) || []).forEach(s => {
      fix(s);
      (s.classes || []).forEach(c => {
        fix(c);
        (c.students || []).forEach(st => fix(st));
      });
    });
    ((localData.attendance && localData.attendance.records) || []).forEach(a => fix(a));
    return fixed;
  }

  /**
   * 仅拉取云端数据并应用到本地（用于页面初始化时「拉取最新」）。
   * 不会把本地改动推上去，避免首次加载时自动覆盖云端。
   */
  async function pull() {
    const uid = await _uid();
    if (!uid) return { ok: false, reason: 'not_logged_in' };

    const localData = (typeof commentStorage !== 'undefined' && commentStorage.data) ? commentStorage.data : null;
    if (!localData) return { ok: false, reason: 'no_local_data' };

    _ensureLocalTimestamps(localData);
    const map = _loadMap();
    const cloud = await pullAll();
    if (!cloud) return { ok: false, reason: 'pull_failed' };

    const applied = applyCloudChanges(localData, cloud, map);
    _saveMap(map);
    if (applied > 0) {
      try { commentStorage.save(); } catch (e) { console.error('拉取后保存本地失败', e); }
    }

    return { ok: true, applied, pulled: (cloud.schedules || []).length };
  }

  /**
   * 双向同步：拉云端 → 算计划 → 推本地改动 → 应用云端改动 → 存本地。
   * 未登录 / 拉取失败时安全返回，不抛异常。
   */
  async function sync() {
    const uid = await _uid();
    if (!uid) return { ok: false, reason: 'not_logged_in' };

    const localData = (typeof commentStorage !== 'undefined' && commentStorage.data) ? commentStorage.data : null;
    if (!localData) return { ok: false, reason: 'no_local_data' };

    // 先补时间戳再比对，否则无时间戳的老记录会被判为 0 而被云端反向覆盖
    const fixedTs = _ensureLocalTimestamps(localData);

    const map = _loadMap();
    const cloud = await pullAll();
    if (!cloud) return { ok: false, reason: 'pull_failed' };

    const plan = computeSyncPlan(localData, cloud, map);

    // 推
    let pushed = 0;
    const errors = [];
    for (const type of LAYERS) {
      for (const row of plan.push[type]) {
        const res = await _upsert(type, row, uid);
        if (res.ok) pushed++;
        else errors.push({ type, id: row.id, message: (res.error && res.error.message) || 'unknown' });
      }
    }

    // 拉（应用到本地）
    const applied = applyCloudChanges(localData, plan.local, map);

    _saveMap(map);

    // 只有真的变了才写本地，避免无谓的全量序列化
    if (pushed > 0 || applied > 0) {
      try { commentStorage.save(); } catch (e) { console.error('同步后保存本地失败', e); }
    }

    _setLastSyncedAt(_nowISO());

    return {
      ok: true,
      pushed, applied, errors, fixedTs,
      stats: plan.stats,
      conflicts: plan.conflicts
    };
  }

  /** 全量推送（首次迁移 / 兜底）：不比较，直接把本地所有记录 upsert 到云端 */
  async function pushAll(localData) {
    const uid = await _uid();
    if (!uid) return { ok: false, reason: 'not_logged_in' };
    const map = _loadMap();
    const sb = _sb();
    if (!sb || !sb.from) return { ok: false, reason: 'no_client' };

    let sCount = 0, cCount = 0, stCount = 0, aCount = 0;
    const errors = [];

    for (const s of ((localData.schedule && localData.schedule.schedules) || [])) {
      const rows = flattenSchedule(s, map);
      const r1 = await _upsert('schedules', rows.schedule, uid);
      if (r1.ok) sCount++; else errors.push({ type: 'schedules', message: r1.error && r1.error.message });
      for (const c of rows.classes) {
        const r2 = await _upsert('classes', c, uid);
        if (r2.ok) cCount++; else errors.push({ type: 'classes', message: r2.error && r2.error.message });
      }
      for (const st of rows.students) {
        const r3 = await _upsert('students', st, uid);
        if (r3.ok) stCount++; else errors.push({ type: 'students', message: r3.error && r3.error.message });
      }
    }
    for (const a of ((localData.attendance && localData.attendance.records) || [])) {
      const row = flattenAttendance(a, map);
      const r4 = await _upsert('attendance', row, uid);
      if (r4.ok) aCount++; else errors.push({ type: 'attendance', message: r4.error && r4.error.message });
    }

    _saveMap(map);
    return { ok: errors.length === 0, schedules: sCount, classes: cCount, students: stCount, attendance: aCount, errors };
  }

  // ============ 暴露 ============
  window.SyncEngine = {
    // 拍平 / 重组
    flattenSchedule, flattenAttendance, assembleSchedule,
    // 云端读写
    pullAll, pullActive, pushAll, _upsert, _softDelete,
    // 同步核心
    computeSyncPlan, applyCloudChanges, sync, pull,
    // 工具
    _loadMap, _saveMap, _uid, _ensureCloudId, _toCloudId, _reverseLookup,
    _collectLocalRows, _ensureLocalTimestamps, _getLastSyncedAt, _setLastSyncedAt, _isUuid, _ts
  };
})();
