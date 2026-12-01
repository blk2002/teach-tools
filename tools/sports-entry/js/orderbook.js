/* ============================================================
   秩序册解析：代表队名单 / 竞赛日程表 / 竞赛分组表
   ============================================================ */
(function () {
  'use strict';
  const SE = window.SE;
  const U = SE.utils;
  const OB = SE.orderbook = SE.orderbook || {};

  function isRosterName(s) {
    if (!s) return false;
    if (/班|预赛|决赛|复赛|径赛|田赛|组|队|人|成绩|名次/.test(s)) return false;
    return /^[\u4e00-\u9fa5·]{2,6}$/.test(s);
  }

  function parseEventHeader(line) {
    const m = String(line || '').match(/^\d+\.\s*(.+?)\s+(男子|女子|混合)\s+(.+)$/);
    if (!m) return null;
    return { grade: m[1].trim(), gender: m[2], name: m[3].trim() };
  }

  function eventKey(grade, gender, name) {
    return grade + '|' + gender + '|' + U.normalizeEventName(name);
  }

  function earlier(a, b) {
    const da = U.daySortKey(a.day), db = U.daySortKey(b.day);
    if (da !== db) return da < db;
    const pa = U.periodOrder(a.session), pb = U.periodOrder(b.session);
    if (pa !== pb) return pa < pb;
    return U.timeSortKey(a.time) < U.timeSortKey(b.time);
  }

  function parseRoster(lines, start, end) {
    const students = [];
    const relayGenders = new Set();
    let gender = null;
    for (let i = start + 1; i < end; i++) {
      const line = lines[i];
      const gm = line.match(/^(男子|女子|混合)/);
      if (gm) {
        gender = gm[1];
        if (/接力|4\s*[×xX]\s*100/.test(line)) relayGenders.add(gender);
        continue;
      }
      if (/^\d{3,4}$/.test(line) && i + 2 < end) {
        const name = lines[i + 1];
        const evLine = lines[i + 2];
        if (isRosterName(name) && evLine && !/^\d+$/.test(evLine)) {
          const evs = evLine.split(/[、,，/]/).map(function (s) { return s.trim(); })
            .filter(Boolean)
            .filter(function (e) { return !/接力|4\s*[×xX]\s*100/.test(e); });
          students.push({ number: line, name: name, gender: gender, events: evs });
          i += 2;
        }
      }
    }
    return { students: students, relayGenders: Array.from(relayGenders) };
  }

  function parseSchedule(lines, start, end) {
    const events = [];
    let day = '', session = '', category = '';
    for (let i = start; i < end; i++) {
      const line = lines[i];
      const dm = line.match(/^(\d{1,2}月\d{1,2}日（星期.）)\s*(上午|下午)$/);
      if (dm) {
        day = dm[1].replace(/\s+/g, '');
        session = dm[2];
        continue;
      }
      if (line === '径赛' || line === '田赛') { category = line; continue; }
      const h = parseEventHeader(line);
      if (!h) continue;
      let round = '';
      for (let j = i + 1; j < Math.min(i + 5, end); j++) {
        if (/^(预赛|决赛|复赛)$/.test(lines[j])) { round = lines[j]; break; }
      }
      let time = '';
      for (let j = i + 1; j < Math.min(i + 10, end); j++) {
        const tm = lines[j].match(/^(\d{1,2})[:：](\d{2})$/);
        if (tm) {
          time = String(tm[1]).padStart(2, '0') + ':' + tm[2];
          break;
        }
      }
      events.push({
        grade: h.grade, gender: h.gender, name: h.name, round: round,
        day: day, session: session, category: category, time: time, index: i
      });
    }
    return events;
  }

  function parseGroupTable(lines, start, end) {
    const map = {};
    let cur = null;
    for (let i = start; i < end; i++) {
      const line = lines[i];
      const h = parseEventHeader(line);
      if (h) { cur = h; continue; }
      if (!cur) continue;
      if (!/^\d+组$/.test(line)) continue;

      const groupNo = parseInt(line, 10);
      let j = i + 1;
      const lanes = [];
      while (j < end && /^\d$/.test(lines[j])) { lanes.push(Number(lines[j])); j++; }
      const numbers = [];
      while (j < end && /^\d{3,4}$/.test(lines[j])) { numbers.push(lines[j]); j++; }
      const names = [];
      while (j < end && isRosterName(lines[j])) { names.push(lines[j]); j++; }
      const classes = [];
      while (j < end && /班/.test(lines[j]) && lines[j].length <= 20) { classes.push(lines[j]); j++; }

      const count = Math.min(numbers.length, names.length);
      for (let k = 0; k < count; k++) {
        const num = numbers[k];
        const name = names[k];
        const cls = classes[k] || '';
        const lane = lanes.length === count ? lanes[k] : null;
        const info = { group: groupNo, lane: lane, order: k + 1, number: num, name: name, className: cls };
        const base = eventKey(cur.grade, cur.gender, cur.name);
        map[base + '|' + num] = info;
        map[base + '|' + name] = info;
        if (cls) map[base + '|' + cls] = info;
      }
      i = j - 1;
    }
    return map;
  }

  OB.parseText = function (text) {
    const lines = String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    const rosterIdx = [], scheduleIdx = [], groupIdx = [];
    lines.forEach(function (l, i) {
      if (l === '代表队名单') rosterIdx.push(i);
      if (l === '竞赛日程表') scheduleIdx.push(i);
      if (l === '竞赛分组表') groupIdx.push(i);
    });
    const scheduleStart = scheduleIdx.length ? scheduleIdx[scheduleIdx.length - 1] : -1;
    const groupStart = groupIdx.length ? groupIdx[groupIdx.length - 1] : -1;
    const rosterStart = rosterIdx.filter(function (i) { return scheduleStart < 0 || i < scheduleStart; }).pop();
    const rs = rosterStart == null ? (rosterIdx[0] != null ? rosterIdx[0] : 0) : rosterStart;
    const re = scheduleStart >= 0 ? scheduleStart : (groupStart >= 0 ? groupStart : lines.length);

    // 班级标题
    const classes = [];
    for (let i = rs; i < re; i++) {
      let m = lines[i].match(/^(.+?)·(.+?班)$/);
      if (!m) m = lines[i].match(/^(.+?年级)\s*(.+?班)$/);
      if (!m) continue;
      classes.push({
        title: lines[i],
        grade: m[1].trim(),
        className: m[2].trim(),
        displayName: U.classDisplayName(lines[i]),
        start: i,
        end: null
      });
    }
    classes.forEach(function (c, i) {
      c.end = (i + 1 < classes.length) ? classes[i + 1].start : re;
    });

    const rosterByClass = {};
    classes.forEach(function (c) {
      rosterByClass[c.title] = parseRoster(lines, c.start, c.end);
    });

    const scheduleEvents = (scheduleStart >= 0 && groupStart > scheduleStart)
      ? parseSchedule(lines, scheduleStart + 1, groupStart)
      : (scheduleStart >= 0 ? parseSchedule(lines, scheduleStart + 1, lines.length) : []);

    const eventMap = {};
    scheduleEvents.forEach(function (ev) {
      const key = eventKey(ev.grade, ev.gender, ev.name);
      if (!eventMap[key] || earlier(ev, eventMap[key])) eventMap[key] = ev;
    });

    const groupMap = (groupStart >= 0)
      ? parseGroupTable(lines, groupStart + 1, lines.length)
      : {};

    return {
      lines: lines,
      classes: classes,
      rosterByClass: rosterByClass,
      scheduleEvents: scheduleEvents,
      eventMap: eventMap,
      groupMap: groupMap
    };
  };

  function formatGroup(ev, info) {
    if (!info) return '';
    if (ev.category === '田赛') return '第 ' + info.order + ' 个出场';
    if (info.lane != null) return info.group + ' 组 ' + info.lane + ' 道';
    if (info.group) return info.group + ' 组';
    return '';
  }

  function sortParticipants(a, b) {
    if (a.group !== b.group) return (a.group || 0) - (b.group || 0);
    if (a.lane !== b.lane) return (a.lane == null ? 99 : a.lane) - (b.lane == null ? 99 : b.lane);
    return (a.order || 0) - (b.order || 0);
  }

  OB.buildSchedule = function (parsed, classInfo) {
    const grade = classInfo.grade;
    const roster = parsed.rosterByClass[classInfo.title] || { students: [], relayGenders: [] };
    const entries = [];
    const missing = [];

    roster.students.forEach(function (st) {
      if (!st.gender) return;
      st.events.forEach(function (evName) {
        const key = eventKey(grade, st.gender, evName);
        const ev = parsed.eventMap[key];
        if (!ev) {
          missing.push({ name: st.name, event: evName, reason: '日程表中未找到该年级项目' });
          return;
        }
        const info = parsed.groupMap[key + '|' + st.number] || parsed.groupMap[key + '|' + st.name];
        entries.push({
          day: ev.day,
          time: ev.time,
          period: ev.session,
          category: ev.category,
          event: st.gender + evName,
          name: st.name,
          bib: st.number,
          groupText: formatGroup(ev, info),
          group: info ? info.group : 99,
          lane: info ? info.lane : null,
          order: info ? info.order : 99
        });
      });
    });

    roster.relayGenders.forEach(function (g) {
      const evName = '4×100米';
      const key = eventKey(grade, g, evName);
      const ev = parsed.eventMap[key];
      if (!ev) return;
      const label = U.shortClassLabel(grade, classInfo.className);
      const info = parsed.groupMap[key + '|' + classInfo.className] || parsed.groupMap[key + '|' + label];
      entries.push({
        day: ev.day,
        time: ev.time,
        period: ev.session,
        category: ev.category,
        event: g + '4×100米',
        name: label,
        bib: '',
        groupText: formatGroup(ev, info),
        group: info ? info.group : 99,
        lane: info ? info.lane : null,
        order: info ? info.order : 99,
        isRelay: true
      });
    });

    entries.sort(function (a, b) {
      let d = U.daySortKey(a.day) - U.daySortKey(b.day);
      if (d) return d;
      let p = U.periodOrder(a.period) - U.periodOrder(b.period);
      if (p) return p;
      let t = U.timeSortKey(a.time) - U.timeSortKey(b.time);
      if (t) return t;
      let c = (a.category === '径赛' ? 0 : 1) - (b.category === '径赛' ? 0 : 1);
      if (c) return c;
      let e = String(a.event).localeCompare(String(b.event), 'zh');
      if (e) return e;
      return sortParticipants(a, b);
    });

    // 按天 -> 时间 -> 项目分组
    const dayMap = {};
    entries.forEach(function (e) {
      if (!dayMap[e.day]) dayMap[e.day] = [];
      dayMap[e.day].push(e);
    });

    const days = Object.keys(dayMap)
      .sort(function (a, b) { return U.daySortKey(a) - U.daySortKey(b); })
      .map(function (day) {
        const list = dayMap[day];
        const timeMap = {};
        list.forEach(function (e) {
          const k = e.period + '|' + e.time;
          if (!timeMap[k]) timeMap[k] = [];
          timeMap[k].push(e);
        });
        const timeGroups = Object.keys(timeMap)
          .sort(function (a, b) {
            const pa = a.split('|')[0], pb = b.split('|')[0];
            let p = U.periodOrder(pa) - U.periodOrder(pb);
            if (p) return p;
            return U.timeSortKey(a.split('|')[1]) - U.timeSortKey(b.split('|')[1]);
          })
          .map(function (k) {
            const items = timeMap[k];
            const evMap = {};
            items.forEach(function (e) {
              if (!evMap[e.event]) evMap[e.event] = [];
              evMap[e.event].push(e);
            });
            const events = Object.keys(evMap).map(function (name) {
              const ps = evMap[name].slice().sort(sortParticipants);
              return { name: name, category: ps[0].category, participants: ps };
            }).sort(function (a, b) {
              const ca = a.category === '径赛' ? 0 : 1;
              const cb = b.category === '径赛' ? 0 : 1;
              if (ca !== cb) return ca - cb;
              return a.name.localeCompare(b.name, 'zh');
            });
            return { time: items[0].time, period: items[0].period, events: events };
          });
        return { day: day, timeGroups: timeGroups, entries: list };
      });

    const totalTimePoints = days.reduce(function (s, d) { return s + d.timeGroups.length; }, 0);
    return {
      classInfo: classInfo,
      grade: grade,
      days: days,
      entries: entries,
      missing: missing,
      totalTimePoints: totalTimePoints,
      totalEntries: entries.length
    };
  };
})();
