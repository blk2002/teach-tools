/**
 * 课后评语助手 - 本地存储封装
 * 
 * 存储结构：
 * {
 *   version: 1,
 *   schedule: { ... },      // 课表数据
 *   attendance: { ... },     // 考勤记录
 *   comments: { ... },      // 评语记录
 *   tags: { ... },          // 标签管理
 *   templates: { ... },      // 模板管理
 *   settings: { ... }       // 用户设置
 * }
 */

const STORAGE_KEY = 'teachtools_comment_assistant';
const STORAGE_VERSION = 1;

// 容量水位（字节；浏览器 localStorage 上限约 5MB）
// 3MB 提醒、4.2MB 警告。评语不上云且会持续累积（约 1.4MB/学期），需提醒导出备份
const QUOTA_WARN_BYTES = 3 * 1024 * 1024;
const QUOTA_DANGER_BYTES = 4.2 * 1024 * 1024;

// 默认数据结构
const DEFAULT_DATA = {
  version: STORAGE_VERSION,
  schedule: {
    schedules: [],           // 课表列表
    currentScheduleId: null   // 当前选中的课表ID
  },
  attendance: {
    records: []              // 考勤记录
  },
  comments: {
    records: []              // 评语记录
  },
  tags: {
    // 标签体系版本：每次调整内置标签结构都要 +1，否则老数据不会自动升级
    version: 3,
    // 默认标签分类：7 个维度组（前 6 组为「亮点/闪光帽」，growth 为「成长机会/成长帽」），措辞全部委婉正面
    categories: [
      {
        id: 'performance',
        name: '课堂表现',
        icon: '📝',
        tags: [
          { id: 'p1', name: '专注力在稳步提升', editable: false },
          { id: 'p2', name: '主动举手发言', editable: false },
          { id: 'p3', name: '参与课堂活动积极', editable: false },
          { id: 'p4', name: '经提醒能快速回到状态', editable: false },
          { id: 'p5', name: '能独立完成课堂练习', editable: false },
          { id: 'p6', name: '能跟上课堂节奏', editable: false },
          { id: 'p7', name: '听讲时眼神专注', editable: false }
        ]
      },
      {
        id: 'ability',
        name: '学习能力',
        icon: '💪',
        tags: [
          { id: 'a1', name: '理解能力强', editable: false },
          { id: 'a2', name: '逻辑清晰', editable: false },
          { id: 'a3', name: '表达有条理', editable: false },
          { id: 'a4', name: '能把知识迁移到新题', editable: false },
          { id: 'a5', name: '举一反三能力强', editable: false },
          { id: 'a6', name: '解题思路清晰', editable: false }
        ]
      },
      {
        id: 'habit',
        name: '学习习惯',
        icon: '📚',
        tags: [
          { id: 'h1', name: '作业完成及时', editable: false },
          { id: 'h2', name: '错题订正认真', editable: false },
          { id: 'h3', name: '笔记整理有条理', editable: false },
          { id: 'h4', name: '会主动整理错题本', editable: false },
          { id: 'h5', name: '会主动预习新课', editable: false },
          { id: 'h6', name: '书写工整卷面整洁', editable: false }
        ]
      },
      {
        id: 'attitude',
        name: '学习态度',
        icon: '🎯',
        tags: [
          { id: 'at1', name: '学习态度认真', editable: false },
          { id: 'at2', name: '遇难愿意尝试', editable: false },
          { id: 'at3', name: '敢于提问', editable: false },
          { id: 'at4', name: '遇到难题不轻易放弃', editable: false },
          { id: 'at5', name: '主动请教老师', editable: false },
          { id: 'at6', name: '对待学习有责任心', editable: false }
        ]
      },
      {
        id: 'personality',
        name: '性格特质',
        icon: '🌟',
        tags: [
          { id: 'pe1', name: '乐于帮助同学', editable: false },
          { id: 'pe2', name: '表达越来越自信', editable: false },
          { id: 'pe3', name: '沉稳有礼', editable: false },
          { id: 'pe4', name: '小组合作中主动担当', editable: false },
          { id: 'pe5', name: '温柔友善待人', editable: false },
          { id: 'pe6', name: '好奇心强爱提问', editable: false }
        ]
      },
      {
        id: 'progress',
        name: '进步表现',
        icon: '📈',
        tags: [
          { id: 'pr1', name: '近期进步明显', editable: false },
          { id: 'pr2', name: '状态在变好', editable: false },
          { id: 'pr3', name: '情绪更稳定', editable: false },
          { id: 'pr4', name: '专注时间比之前更长', editable: false },
          { id: 'pr5', name: '表达比之前更自信', editable: false },
          { id: 'pr6', name: '作业质量在提升', editable: false }
        ]
      },
      {
        id: 'growth',
        name: '成长机会',
        icon: '🌱',
        tags: [
          { id: 'g1', name: '审题可以更细心', editable: false },
          { id: 'g2', name: '计算稳定性待加强', editable: false },
          { id: 'g3', name: '做题速度可以再提升', editable: false },
          { id: 'g4', name: '表达可以更主动一些', editable: false },
          { id: 'g5', name: '书写可以更工整', editable: false },
          { id: 'g6', name: '课堂参与可以更积极', editable: false },
          { id: 'g7', name: '复习节奏可以更稳定', editable: false },
          { id: 'g8', name: '表达思路可以更清晰', editable: false },
          { id: 'g9', name: '错题分析可以更深入', editable: false },
          { id: 'g10', name: '阅读理解可以更细致', editable: false }
        ]
      }
    ],
    // 学科专属标签（选择对应学科时动态追加到标签区）
    subjectTags: {
      math: [
        { id: 'm1', name: '计算准确率在提升', editable: false },
        { id: 'm2', name: '应用题思路清晰', editable: false },
        { id: 'm3', name: '几何直观在建立', editable: false },
        { id: 'm4', name: '数学思维活跃', editable: false }
      ],
      chinese: [
        { id: 'c1', name: '生字识记在进步', editable: false },
        { id: 'c2', name: '阅读兴趣浓厚', editable: false },
        { id: 'c3', name: '作文细节描写好', editable: false },
        { id: 'c4', name: '古诗文记得牢', editable: false }
      ],
      english: [
        { id: 'e1', name: '词汇积累在进步', editable: false },
        { id: 'e2', name: '发音越来越标准', editable: false },
        { id: 'e3', name: '听力在提升', editable: false },
        { id: 'e4', name: '敢开口说英语', editable: false }
      ],
      coding: [
        { id: 'cd1', name: '逻辑顺序清晰', editable: false },
        { id: 'cd2', name: '调试能力在提升', editable: false },
        { id: 'cd3', name: '创意作品丰富', editable: false },
        { id: 'cd4', name: '代码结构清晰', editable: false }
      ],
      science: [
        { id: 'sc1', name: '科学探究兴趣浓', editable: false },
        { id: 'sc2', name: '实验操作规范', editable: false },
        { id: 'sc3', name: '概念理解到位', editable: false },
        { id: 'sc4', name: '善于观察提问', editable: false }
      ]
    },
    // 成长机会的学科专属标签：选择对应学科时，「成长机会」分组里的默认标签整体替换为该学科集合
    // （“通用/空”时回退到 categories.growth 里的默认标签）
    growthTags: {
      math: [
        { id: 'gm1', name: '计算准确率可以再稳', editable: false },
        { id: 'gm2', name: '应用题审题可以再仔细', editable: false },
        { id: 'gm3', name: '几何作图可以更规范', editable: false },
        { id: 'gm4', name: '做完题验算的习惯可以再养成', editable: false },
        { id: 'gm5', name: '解题步骤书写可以更完整', editable: false },
        { id: 'gm6', name: '遇到难题可以先拆解再下手', editable: false },
        { id: 'gm7', name: '做题节奏可以更从容', editable: false }
      ],
      chinese: [
        { id: 'gc1', name: '阅读理解可以更细致', editable: false },
        { id: 'gc2', name: '作文开头可以更抓人', editable: false },
        { id: 'gc3', name: '错别字可以更少一些', editable: false },
        { id: 'gc4', name: '古诗文背诵可以更熟练', editable: false },
        { id: 'gc5', name: '书写可以更工整', editable: false },
        { id: 'gc6', name: '课外积累可以更丰富', editable: false },
        { id: 'gc7', name: '表达可以更自信流畅', editable: false }
      ],
      english: [
        { id: 'ge1', name: '词汇拼写可以更准', editable: false },
        { id: 'ge2', name: '开口说英语可以更自信', editable: false },
        { id: 'ge3', name: '语法细节可以更注意', editable: false },
        { id: 'ge4', name: '听力抓关键词可以更准', editable: false },
        { id: 'ge5', name: '课文朗读可以更流利', editable: false },
        { id: 'ge6', name: '写作句式可以更丰富', editable: false }
      ],
      coding: [
        { id: 'gcd1', name: '代码缩进可以更规范', editable: false },
        { id: 'gcd2', name: '调试时可以更有耐心', editable: false },
        { id: 'gcd3', name: '思路可以先画流程图再写', editable: false },
        { id: 'gcd4', name: '命名可以更清晰易懂', editable: false },
        { id: 'gcd5', name: '做完可以多测试几组数据', editable: false },
        { id: 'gcd6', name: '逻辑结构可以更清晰', editable: false }
      ],
      science: [
        { id: 'gsc1', name: '实验操作可以更规范', editable: false },
        { id: 'gsc2', name: '观察记录可以更细致', editable: false },
        { id: 'gsc3', name: '结论表达可以更严谨', editable: false },
        { id: 'gsc4', name: '探究时可以更大胆假设', editable: false },
        { id: 'gsc5', name: '概念联系可以更清晰', editable: false },
        { id: 'gsc6', name: '动手前可以再想清原理', editable: false }
      ]
    }
  },
  templates: {
    official: [],            // 官方模板（云端同步）
    custom: []               // 自定义模板
  },
  settings: {
    defaultStyle: 'primary', // 默认风格：幼儿园/小低/小高
    defaultSubject: 'general' // 默认学科
  }
};

// 存储管理器类
class CommentStorage {
  constructor() {
    this.data = this.load();
  }

  /**
   * 从 LocalStorage 加载数据
   */
  load() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        // 版本一致：补齐新字段后返回
        if (parsed.version === STORAGE_VERSION) {
          return this.mergeDefaults(parsed);
        }
        // 版本不一致：先备份原始数据，再走迁移。绝不直接清空——
        // 历史上这里会丢弃全部数据，老师的整学期考勤会瞬间归零
        console.warn('存储版本不一致：' + parsed.version + ' → ' + STORAGE_VERSION + '，已备份原始数据后迁移');
        this._backupRaw(stored, parsed.version);
        return this.migrate(parsed);
      }
    } catch (e) {
      console.error('加载存储数据失败:', e);
      try { this._backupRaw(localStorage.getItem(STORAGE_KEY) || '', 'broken'); } catch (_) {}
    }
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }

  /** 把原始数据另存一份，避免迁移或解析失败时数据彻底消失 */
  _backupRaw(raw, fromVersion) {
    if (!raw) return;
    try {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      localStorage.setItem(STORAGE_KEY + '_backup_v' + fromVersion + '_' + stamp, raw);
    } catch (_) { /* 备份失败也不能阻断主流程 */ }
  }

  /** 版本迁移：目前只有 v1，将来升版本时在这里逐级迁移，保持用户数据不丢 */
  migrate(old) {
    return this.mergeDefaults(old);
  }

  /**
   * 合并默认数据（确保新字段存在）
   */
  mergeDefaults(stored) {
    const result = { ...DEFAULT_DATA, ...stored };
    
    // 确保嵌套对象存在
    result.schedule = { ...DEFAULT_DATA.schedule, ...stored.schedule };
    result.attendance = { ...DEFAULT_DATA.attendance, ...stored.attendance };
    result.comments = { ...DEFAULT_DATA.comments, ...stored.comments };
    result.tags = { ...DEFAULT_DATA.tags, ...stored.tags };
    result.templates = { ...DEFAULT_DATA.templates, ...stored.templates };
    result.settings = { ...DEFAULT_DATA.settings, ...stored.settings };

    // 标签体系迁移：内置标签版本号不一致时整体升级，但保留用户自定义标签
    const storedTagsVersion = stored.tags && stored.tags.version;
    if (storedTagsVersion !== DEFAULT_DATA.tags.version) {
      // 先收集老数据里的自定义标签（editable: true），按分类 id 归拢
      const customByCat = {};
      (stored.tags && stored.tags.categories || []).forEach(c => {
        const customs = (c.tags || []).filter(t => t.editable === true);
        if (customs.length) customByCat[c.id] = customs;
      });
      // 用最新内置标签重建分类，再追加回自定义标签
      result.tags.categories = DEFAULT_DATA.tags.categories.map(c => ({
        ...c,
        tags: c.tags.map(t => ({ ...t }))
          .concat((customByCat[c.id] || []).map(t => ({ ...t })))
      }));
      result.tags.subjectTags = JSON.parse(JSON.stringify(DEFAULT_DATA.tags.subjectTags));
      result.tags.growthTags = JSON.parse(JSON.stringify(DEFAULT_DATA.tags.growthTags));
      result.tags.version = DEFAULT_DATA.tags.version;
    }

    return result;
  }

  /**
   * 保存数据到 LocalStorage
   *
   * 失败时返回 false（调用方应据此提示用户，而非假装成功）。
   * 成功时若体积超过水位，通过 onQuotaWarning 回调通知上层提示导出备份。
   */
  save() {
    try {
      this.data.version = STORAGE_VERSION;
      const raw = JSON.stringify(this.data);
      localStorage.setItem(STORAGE_KEY, raw);
      this._checkQuota(raw.length);
      return true;
    } catch (e) {
      console.error('保存数据失败:', e);
      // 保存失败属严重异常：数据没落盘，必须让上层知道，不能静默吞掉
      this._notifySaveFailed(e);
      return false;
    }
  }

  /**
   * 容量水位检查：本地数据体积超过阈值时提醒用户导出备份。
   * 评语不上云、且会持续累积（约 1.4MB/学期），不清迟早撞 5MB 上限。
   * 阈值：3MB 提醒、4.2MB 警告（浏览器上限约 5MB）。
   */
  _checkQuota(charCount) {
    const bytes = charCount * 2; // UTF-16，1 字符 = 2 字节
    const MB = 1024 * 1024;
    let level = null;
    if (bytes >= QUOTA_DANGER_BYTES) level = 'danger';
    else if (bytes >= QUOTA_WARN_BYTES) level = 'warn';
    if (!level) return;

    // 同级别只提醒一次，避免每次保存都弹
    if (this._lastQuotaLevel === level) return;
    this._lastQuotaLevel = level;

    if (typeof this.onQuotaWarning === 'function') {
      this.onQuotaWarning(level, Math.round(bytes / MB * 10) / 10);
    }
  }

  /** 保存失败通知：默认打日志，上层可覆盖为弹窗提示 */
  _notifySaveFailed(e) {
    if (typeof this.onSaveFailed === 'function') {
      try { this.onSaveFailed(e); } catch (_) {}
    }
  }

  /**
   * 清空所有数据
   */
  clear() {
    localStorage.removeItem(STORAGE_KEY);
    this.data = { ...DEFAULT_DATA };
  }

  /**
   * 导出数据为 JSON 文件
   */
  exportToFile() {
    const dataStr = JSON.stringify(this.data, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `课后评语助手备份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * 从 JSON 文件导入数据
   */
  async importFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const imported = JSON.parse(e.target.result);
          if (imported && imported.version) {
            this.data = this.mergeDefaults(imported);
            this.save();
            resolve(true);
          } else {
            reject(new Error('无效的备份文件'));
          }
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsText(file);
    });
  }

  // ============ 课表相关方法 ============

  /**
   * 获取所有课表
   */
  getSchedules() {
    return this.data.schedule.schedules || [];
  }

  /**
   * 获取当前课表
   */
  getCurrentSchedule() {
    if (!this.data.schedule.currentScheduleId) return null;
    return this.data.schedule.schedules.find(s => s.id === this.data.schedule.currentScheduleId);
  }

  /**
   * 保存课表
   */
  saveSchedule(schedule) {
    const schedules = this.data.schedule.schedules;
    const index = schedules.findIndex(s => s.id === schedule.id);
    
    if (index >= 0) {
      schedules[index] = schedule;
    } else {
      schedule.id = schedule.id || this.generateId();
      schedule.createdAt = schedule.createdAt || new Date().toISOString();
      schedules.push(schedule);
    }
    
    schedule.updatedAt = new Date().toISOString();
    this.data.schedule.currentScheduleId = schedule.id;
    return this.save();
  }

  /**
   * 删除课表
   */
  deleteSchedule(scheduleId) {
    this.data.schedule.schedules = this.data.schedule.schedules.filter(s => s.id !== scheduleId);
    if (this.data.schedule.currentScheduleId === scheduleId) {
      this.data.schedule.currentScheduleId = this.data.schedule.schedules[0]?.id || null;
    }
    return this.save();
  }

  // ============ 班级相关方法 ============

  /**
   * 添加班级
   */
  addClass(scheduleId, classData) {
    const schedule = this.data.schedule.schedules.find(s => s.id === scheduleId);
    if (!schedule) return false;
    
    if (!schedule.classes) schedule.classes = [];
    classData.id = classData.id || this.generateId();
    classData.createdAt = new Date().toISOString();
    // updatedAt 是云端同步 LWW 判定的唯一依据，缺失会导致本地改动被云端反向覆盖
    classData.updatedAt = classData.updatedAt || classData.createdAt;
    schedule.classes.push(classData);
    
    return this.save();
  }

  /**
   * 更新班级
   */
  updateClass(scheduleId, classId, classData) {
    const schedule = this.data.schedule.schedules.find(s => s.id === scheduleId);
    if (!schedule) return false;

    const cls = schedule.classes.find(c => c.id === classId);
    if (!cls) return false;

    // 编辑班级时，classData.students 只包含当前界面上的学生（未删除）。
    // 必须保留已软删除的学生，否则云端同步会丢失删除标记，已删学生又会重新出现。
    if (classData.students && Array.isArray(classData.students)) {
      const deletedStudents = (cls.students || []).filter(s => s.deletedAt);
      classData.students = classData.students.concat(deletedStudents);
    }

    Object.assign(cls, classData, { updatedAt: new Date().toISOString() });
    return this.save();
  }

  /**
   * 删除班级（软删除，保留 deletedAt 用于同步下发删除标记）
   */
  deleteClass(scheduleId, classId) {
    const schedule = this.data.schedule.schedules.find(s => s.id === scheduleId);
    if (!schedule) return false;

    const cls = schedule.classes.find(c => c.id === classId);
    if (!cls) return false;

    cls.deletedAt = new Date().toISOString();
    cls.updatedAt = cls.deletedAt;
    return this.save();
  }

  /**
   * 获取未删除的班级列表
   */
  getActiveClasses(schedule) {
    return (schedule.classes || []).filter(c => !c.deletedAt);
  }

  /**
   * 添加学生
   */
  addStudent(scheduleId, classId, studentData) {
    const schedule = this.data.schedule.schedules.find(s => s.id === scheduleId);
    if (!schedule) return false;
    
    const cls = schedule.classes.find(c => c.id === classId);
    if (!cls) return false;
    
    if (!cls.students) cls.students = [];
    studentData.id = studentData.id || this.generateId();
    // 时间戳是云端同步 LWW 判定的依据，缺一不可（历史上一度完全没有，导致学生改动被覆盖）
    studentData.createdAt = studentData.createdAt || new Date().toISOString();
    studentData.updatedAt = studentData.updatedAt || studentData.createdAt;
    cls.students.push(studentData);
    
    return this.save();
  }

  /**
   * 更新学生
   */
  updateStudent(scheduleId, classId, studentId, studentData) {
    const schedule = this.data.schedule.schedules.find(s => s.id === scheduleId);
    if (!schedule) return false;
    
    const cls = schedule.classes.find(c => c.id === classId);
    if (!cls) return false;
    
    const student = cls.students.find(s => s.id === studentId);
    if (!student) return false;
    
    // 必须刷新 updatedAt，否则云端同步时本地这次改动会被判定为「更旧」而丢弃
    Object.assign(student, studentData, { updatedAt: new Date().toISOString() });
    return this.save();
  }

  /**
   * 删除学生（软删除，保留 deletedAt 用于同步下发删除标记）
   */
  deleteStudent(scheduleId, classId, studentId) {
    const schedule = this.data.schedule.schedules.find(s => s.id === scheduleId);
    if (!schedule) return false;

    const cls = schedule.classes.find(c => c.id === classId);
    if (!cls) return false;

    const student = cls.students.find(s => s.id === studentId);
    if (!student) return false;

    student.deletedAt = new Date().toISOString();
    student.updatedAt = student.deletedAt;
    return this.save();
  }

  /**
   * 获取未删除的学生列表
   */
  getActiveStudents(cls) {
    return (cls.students || []).filter(s => !s.deletedAt);
  }

  // ============ 考勤相关方法 ============

  /**
   * 获取考勤记录
   */
  getAttendanceRecords(filters = {}) {
    let records = this.data.attendance.records || [];
    
    if (filters.scheduleId) {
      records = records.filter(r => r.scheduleId === filters.scheduleId);
    }
    if (filters.classId) {
      records = records.filter(r => r.classId === filters.classId);
    }
    if (filters.date) {
      records = records.filter(r => r.date === filters.date);
    }
    if (filters.dateFrom) {
      records = records.filter(r => r.date >= filters.dateFrom);
    }
    if (filters.dateTo) {
      records = records.filter(r => r.date <= filters.dateTo);
    }
    
    return records;
  }

  /**
   * 保存考勤记录
   */
  saveAttendanceRecord(record) {
    if (!record.id) {
      record.id = this.generateId();
      record.createdAt = new Date().toISOString();
    }
    
    const records = this.data.attendance.records;
    const index = records.findIndex(r => r.id === record.id);
    
    if (index >= 0) {
      records[index] = record;
    } else {
      records.push(record);
    }
    
    record.updatedAt = new Date().toISOString();
    return this.save();
  }

  // ============ 评语相关方法 ============

  /**
   * 获取评语记录
   */
  getCommentRecords(filters = {}) {
    let records = this.data.comments.records || [];
    
    if (filters.classId) {
      records = records.filter(r => r.classId === filters.classId);
    }
    if (filters.studentId) {
      records = records.filter(r => r.studentId === filters.studentId);
    }
    if (filters.date) {
      records = records.filter(r => r.date === filters.date);
    }
    if (filters.dateFrom) {
      records = records.filter(r => r.date >= filters.dateFrom);
    }
    if (filters.dateTo) {
      records = records.filter(r => r.date <= filters.dateTo);
    }
    
    return records;
  }

  /**
   * 保存评语记录
   */
  saveCommentRecord(record) {
    if (!record.id) {
      record.id = this.generateId();
      record.createdAt = new Date().toISOString();
    }
    
    const records = this.data.comments.records;
    const index = records.findIndex(r => r.id === record.id);
    
    if (index >= 0) {
      records[index] = record;
    } else {
      records.push(record);
    }
    
    record.updatedAt = new Date().toISOString();
    return this.save();
  }

  /**
   * 批量保存评语
   */
  saveCommentRecords(records) {
    records.forEach(record => this.saveCommentRecord(record));
    return true;
  }

  /**
   * 按 id 删除单条评语
   */
  deleteCommentRecord(id) {
    if (!id) return false;
    this.data.comments.records = (this.data.comments.records || []).filter(r => r.id !== id);
    return this.save();
  }

  // ============ 标签相关方法 ============

  /**
   * 获取所有标签
   */
  getTags() {
    return this.data.tags.categories;
  }

  /**
   * 获取某个学科的专属标签（subject 为 general 或空时返回空数组）
   */
  getSubjectTags(subject) {
    if (!subject || subject === 'general') return [];
    return this.data.tags.subjectTags?.[subject] || [];
  }

  /**
   * 获取「成长机会」分组的标签：按学科返回不同集合
   * - subject 为 general/空：返回 growth 分类里的默认标签（原 10 个）+ 用户自定义成长标签
   * - subject 为具体学科：返回该学科专属成长标签 + 用户自定义成长标签
   */
  getGrowthTags(subject) {
    const growthCat = this.data.tags.categories.find(c => c.id === 'growth');
    const all = growthCat?.tags || [];
    const customs = all.filter(t => t.editable).map(t => ({ ...t }));
    if (!subject || subject === 'general') {
      return all.filter(t => !t.editable).map(t => ({ ...t })).concat(customs);
    }
    const defaults = (this.data.tags.growthTags?.[subject] || []).map(t => ({ ...t }));
    return defaults.concat(customs);
  }

  /**
   * 添加自定义标签
   */
  addCustomTag(categoryId, tagName) {
    const category = this.data.tags.categories.find(c => c.id === categoryId);
    if (!category) return false;
    
    const id = 'custom_' + this.generateId();
    category.tags.push({ id, name: tagName, editable: true });
    return this.save();
  }

  /**
   * 删除自定义标签
   */
  deleteCustomTag(categoryId, tagId) {
    const category = this.data.tags.categories.find(c => c.id === categoryId);
    if (!category) return false;
    
    category.tags = category.tags.filter(t => t.id !== tagId || !t.editable);
    return this.save();
  }

  // ============ 模板相关方法 ============

  /**
   * 获取所有模板
   */
  getTemplates() {
    return {
      official: this.data.templates.official || [],
      custom: this.data.templates.custom || []
    };
  }

  /**
   * 保存自定义模板
   */
  saveCustomTemplate(template) {
    if (!template.id) {
      template.id = this.generateId();
      template.createdAt = new Date().toISOString();
    }
    
    const templates = this.data.templates.custom;
    const index = templates.findIndex(t => t.id === template.id);
    
    if (index >= 0) {
      templates[index] = template;
    } else {
      templates.push(template);
    }
    
    return this.save();
  }

  /**
   * 删除自定义模板
   */
  deleteCustomTemplate(templateId) {
    this.data.templates.custom = this.data.templates.custom.filter(t => t.id !== templateId);
    return this.save();
  }

  /**
   * 同步官方模板（从云端拉取）
   */
  syncOfficialTemplates(officialTemplates) {
    this.data.templates.official = officialTemplates;
    return this.save();
  }

  // ============ 统计相关方法 ============

  /**
   * 获取统计数据
   */
  getStatistics(dateFrom, dateTo) {
    const attendance = this.getAttendanceRecords({ dateFrom, dateTo });
    const comments = this.getCommentRecords({ dateFrom, dateTo });

    // 按班级统计
    const classStats = {};

    const ensure = (classId, className) => {
      if (!classStats[classId]) {
        classStats[classId] = {
          classId,
          className: className || '未知班级',
          sessions: 0,      // 上课次数（考勤记录条数）
          present: 0,       // 出勤人次（正式出勤 + 到场的临时学生）
          absent: 0,        // 请假人次（含请假的临时学生）
          makeup: 0,        // 已销假人次
          adjust: 0,        // 到场的调课学生人次
          extraMakeup: 0,   // 到场的补课学生人次
          trial: 0,         // 到场的体验生人次
          commentCount: 0
        };
      }
      return classStats[classId];
    };

    attendance.forEach(record => {
      const st = ensure(record.classId, record.className);
      st.sessions++;

      // 正式学生：students 为 { 学生id: 状态 } 映射
      Object.values(record.students || {}).forEach(status => {
        if (status === 'present') st.present++;
        else if (status === 'absent') st.absent++;
        else if (status === 'makeup') st.makeup++;
      });

      // 临时学生（调课/补课/体验）：到场的计入出勤 + 对应类型；请假的计入请假
      (record.extras || []).forEach(e => {
        if (e.status === 'absent') { st.absent++; return; }
        st.present++;
        if (e.kind === 'adjust') st.adjust++;
        else if (e.kind === 'makeup') st.extraMakeup++;
        else if (e.kind === 'trial') st.trial++;
      });
    });

    comments.forEach(record => {
      ensure(record.classId, record.className).commentCount++;
    });

    // 附加出勤率（出勤 + 销假 视为到课）
    return Object.values(classStats).map(st => {
      const total = st.present + st.absent + st.makeup;
      return { ...st, rate: total > 0 ? Math.round((st.present + st.makeup) / total * 100) : null };
    });
  }

  // ============ 工具方法 ============

  /**
   * 生成唯一ID
   */
  generateId() {
    return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
  }
}

// 导出单例
const commentStorage = new CommentStorage();
