/* ============================================================
   示例数据
   注意：以下姓名、号码、成绩均为虚构，仅用于演示，不对应真实学生。
   ============================================================ */
(function () {
  'use strict';
  const SE = window.SE;
  const S = SE.sample = SE.sample || {};

  S.events = [
    { key: '60m',     name: '60米',    category: 'track', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: '100m',    name: '100米',   category: 'track', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: '200m',    name: '200米',   category: 'track', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: '400m',    name: '400米',   category: 'track', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: '800m',    name: '800米',   category: 'track', boys: 2, girls: 2, enabled: true,  teamOnly: false },
    { key: 'highjump',name: '跳高',    category: 'field', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: 'longjump',name: '跳远',    category: 'field', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: 'shotput', name: '实心球',  category: 'field', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: 'softball',name: '垒球',    category: 'field', boys: 3, girls: 3, enabled: true,  teamOnly: false },
    { key: 'relay',   name: '4×100米', category: 'relay', boys: 0, girls: 0, enabled: true,  teamOnly: true }
  ];

  const BOYS = [
    '陈昊然', '林嘉豪', '黄子轩', '张宇航', '李泽辰', '王浩然', '刘俊熙', '周明轩', '吴梓涵', '徐嘉乐',
    '孙一鸣', '马晨曦', '朱俊杰', '胡博文', '郭天佑', '何思远', '高子墨', '罗宇辰', '郑凯文', '谢承泽'
  ];
  const GIRLS = [
    '陈雨桐', '林诗涵', '黄欣怡', '张梦琪', '李思颖', '王佳宁', '刘语嫣', '周若曦', '吴静怡', '徐嘉怡',
    '孙悦宁', '马晓萱', '朱婉清', '胡可欣', '郭雅琪', '何雨欣', '高梦洁', '罗诗琪', '郑心怡', '谢欣然'
  ];

  function rnd(seed) {
    const x = Math.sin(seed * 99991) * 10000;
    return x - Math.floor(x);
  }

  function round(v, d) {
    const p = Math.pow(10, d || 0);
    return Math.round(v * p) / p;
  }

  /* ---------------- 第一阶段示例：40 名学生 ---------------- */
  S.fitness = function () {
    const students = [];
    let seed = 1;

    BOYS.forEach(function (name, i) {
      seed += 1;
      const base = rnd(seed);
      students.push({
        id: 'demo_b_' + i,
        name: name,
        gender: '男',
        metrics: {
          run50: round(9.0 + base * 3.2, 2),
          sitReach: i % 7 === 0 ? null : round(-4 + rnd(seed + 3) * 24, 1),
          situp: Math.round(18 + rnd(seed + 5) * 30),
          rope: i % 9 === 0 ? null : Math.round(70 + rnd(seed + 7) * 115),
          run100: i % 5 === 0 ? null : round(15.2 + rnd(seed + 9) * 7.5, 2),
          run200: i % 6 === 0 ? null : round(35 + rnd(seed + 11) * 20, 2),
          run400: i % 4 === 0 ? null : round(82 + rnd(seed + 13) * 38, 2),
          height: Math.round(132 + rnd(seed + 15) * 26),
          weight: Math.round(27 + rnd(seed + 17) * 22)
        }
      });
    });

    GIRLS.forEach(function (name, i) {
      seed += 1;
      const base = rnd(seed);
      students.push({
        id: 'demo_g_' + i,
        name: name,
        gender: '女',
        metrics: {
          run50: round(9.4 + base * 3.0, 2),
          sitReach: i % 8 === 0 ? null : round(-2 + rnd(seed + 3) * 26, 1),
          situp: Math.round(16 + rnd(seed + 5) * 30),
          rope: i % 10 === 0 ? null : Math.round(75 + rnd(seed + 7) * 110),
          run100: i % 6 === 0 ? null : round(15.8 + rnd(seed + 9) * 7.2, 2),
          run200: i % 7 === 0 ? null : round(36 + rnd(seed + 11) * 19, 2),
          run400: i % 5 === 0 ? null : round(86 + rnd(seed + 13) * 36, 2),
          height: Math.round(130 + rnd(seed + 15) * 25),
          weight: Math.round(25 + rnd(seed + 17) * 20)
        }
      });
    });

    return { className: '四年级2班', students: students };
  };

  /* ---------------- 第二阶段示例：26 人报名 + 两天赛程 ---------------- */

  const CLASS_TITLE = '四年级·四年级2 班';
  const CLASS_NAME = '四年级2 班';
  const GRADE = '四年级';

  // 每人两个单项；13 男 + 13 女，项目名额正好 3 人（800 米 2 人）
  const EVENTS_BY_INDEX = [
    ['60米', '跳远'],
    ['100米', '跳高'],
    ['200米', '实心球'],
    ['400米', '垒球'],
    ['800米', '60米'],
    ['100米', '200米'],
    ['400米', '跳远'],
    ['800米', '跳高'],
    ['60米', '实心球'],
    ['100米', '垒球'],
    ['200米', '400米'],
    ['跳远', '实心球'],
    ['跳高', '垒球']
  ];

  const BOY_ROSTER = BOYS.slice(0, 13).map(function (name, i) {
    return { num: String(4201 + i), name: name, events: EVENTS_BY_INDEX[i].slice() };
  });
  const GIRL_ROSTER = GIRLS.slice(0, 13).map(function (name, i) {
    return { num: String(4214 + i), name: name, events: EVENTS_BY_INDEX[i].slice() };
  });

  const SCHEDULE = [
    { day: '11月26日（星期四）', session: '上午', category: '径赛', gender: '男子', event: '60米', round: '预赛', time: '10:00' },
    { day: '11月26日（星期四）', session: '上午', category: '径赛', gender: '女子', event: '60米', round: '预赛', time: '10:10' },
    { day: '11月26日（星期四）', session: '上午', category: '径赛', gender: '男子', event: '100米', round: '预赛', time: '10:20' },
    { day: '11月26日（星期四）', session: '上午', category: '径赛', gender: '女子', event: '100米', round: '预赛', time: '10:30' },
    { day: '11月26日（星期四）', session: '上午', category: '田赛', gender: '男子', event: '跳高', round: '决赛', time: '09:30' },
    { day: '11月26日（星期四）', session: '上午', category: '田赛', gender: '女子', event: '跳高', round: '决赛', time: '09:40' },
    { day: '11月26日（星期四）', session: '上午', category: '田赛', gender: '男子', event: '实心球', round: '决赛', time: '11:00' },
    { day: '11月26日（星期四）', session: '上午', category: '田赛', gender: '女子', event: '实心球', round: '决赛', time: '11:10' },
    { day: '11月26日（星期四）', session: '下午', category: '径赛', gender: '男子', event: '200米', round: '决赛', time: '14:00' },
    { day: '11月26日（星期四）', session: '下午', category: '径赛', gender: '女子', event: '200米', round: '决赛', time: '14:10' },
    { day: '11月27日（星期五）', session: '上午', category: '田赛', gender: '男子', event: '跳远', round: '决赛', time: '08:50' },
    { day: '11月27日（星期五）', session: '上午', category: '田赛', gender: '女子', event: '跳远', round: '决赛', time: '09:00' },
    { day: '11月27日（星期五）', session: '上午', category: '径赛', gender: '男子', event: '400米', round: '决赛', time: '09:30' },
    { day: '11月27日（星期五）', session: '上午', category: '径赛', gender: '女子', event: '400米', round: '决赛', time: '09:40' },
    { day: '11月27日（星期五）', session: '上午', category: '径赛', gender: '男子', event: '800米', round: '决赛', time: '10:00' },
    { day: '11月27日（星期五）', session: '上午', category: '径赛', gender: '女子', event: '800米', round: '决赛', time: '10:10' },
    { day: '11月27日（星期五）', session: '下午', category: '田赛', gender: '男子', event: '垒球', round: '决赛', time: '14:00' },
    { day: '11月27日（星期五）', session: '下午', category: '田赛', gender: '女子', event: '垒球', round: '决赛', time: '14:10' },
    { day: '11月27日（星期五）', session: '下午', category: '径赛', gender: '男子', event: '4×100米', round: '决赛', time: '14:30' },
    { day: '11月27日（星期五）', session: '下午', category: '径赛', gender: '女子', event: '4×100米', round: '决赛', time: '14:40' }
  ];

  const DAY_SESSIONS = [
    { day: '11月26日（星期四）', session: '上午' },
    { day: '11月26日（星期四）', session: '下午' },
    { day: '11月27日（星期五）', session: '上午' },
    { day: '11月27日（星期五）', session: '下午' }
  ];

  function participants(gender, event) {
    const roster = gender === '男子' ? BOY_ROSTER : GIRL_ROSTER;
    return roster.filter(function (s) { return s.events.indexOf(event) >= 0; });
  }

  function buildOrderText() {
    const lines = [];

    lines.push('代表队名单', CLASS_TITLE, '混合：迎面接力', '男子：4×100米');
    BOY_ROSTER.forEach(function (s) { lines.push(s.num, s.name, s.events.join('、')); });
    lines.push('女子：4×100米');
    GIRL_ROSTER.forEach(function (s) { lines.push(s.num, s.name, s.events.join('、')); });

    lines.push('竞赛日程表');
    DAY_SESSIONS.forEach(function (ds) {
      lines.push(ds.day + ds.session);
      ['径赛', '田赛'].forEach(function (cat) {
        const events = SCHEDULE.filter(function (e) {
          return e.day === ds.day && e.session === ds.session && e.category === cat;
        });
        if (!events.length) return;
        lines.push(cat);
        events.forEach(function (ev, idx) {
          lines.push((idx + 1) + '.' + GRADE + ' ' + ev.gender + ' ' + ev.event);
          lines.push(ev.round);
          lines.push(ev.time);
        });
      });
    });

    lines.push('竞赛分组表');
    DAY_SESSIONS.forEach(function (ds) {
      ['径赛', '田赛'].forEach(function (cat) {
        const events = SCHEDULE.filter(function (e) {
          return e.day === ds.day && e.session === ds.session && e.category === cat;
        });
        if (!events.length) return;
        lines.push(ds.day + ds.session + ' ' + cat);
        events.forEach(function (ev, idx) {
          lines.push((idx + 1) + '.' + GRADE + ' ' + ev.gender + ' ' + ev.event);
          lines.push(ev.round);
          if (ev.event === '4×100米') {
            lines.push('1队', '1组', ev.time, '1组', '3', ev.gender === '男子' ? '4201' : '4214', CLASS_NAME, CLASS_NAME);
            return;
          }
          const ps = participants(ev.gender, ev.event);
          lines.push(ps.length + '人', '1组', '按成绩取前六名 决', ev.time, '1组');
          const startLane = ev.category === '田赛' ? 1 : 2;
          lines.push.apply(lines, ps.map(function (_, i) { return String(startLane + i); }));
          lines.push.apply(lines, ps.map(function (s) { return s.num; }));
          lines.push.apply(lines, ps.map(function (s) { return s.name; }));
          lines.push.apply(lines, ps.map(function () { return CLASS_NAME; }));
        });
      });
    });

    return lines.join('\n');
  }

  S.orderText = buildOrderText();
})();
