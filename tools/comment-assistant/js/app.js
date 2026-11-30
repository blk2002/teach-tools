/**
 * 课后评语助手 - 主逻辑
 * 
 * 依赖：
 * - ../../js/app.js（项目主控：侧边栏、顶部导航、反馈弹窗、ttToast）
 * - js/storage.js（本地存储 commentStorage）
 * - js/auth-check.js（登录检查 commentAuth）
 */

let currentSchedule = null;
let currentComments = [];
let editingClassId = null;

// 评语生成（逐个学生）工作态
let generateWork = null;          // { scheduleId, classId, className, date, students:[{id,name}] }
let generateCurrentIndex = 0;     // 当前学生下标

// ============ UI 状态记忆（跨刷新/重开保持用户上次操作） ============
// 统一读写 commentStorage.data.settings，兼容字段迁移（mergeDefaults 会保留多余 key）
function saveUi(patch) {
  Object.assign(commentStorage.data.settings, patch);
  commentStorage.save();
}
function getUi(key, fallback) {
  const v = commentStorage.data.settings[key];
  return v === undefined ? fallback : v;
}

/**
 * 初始化时恢复各页上次的 UI 状态（课表选择、考勤日期、报表类型）。
 * 数据本身已存在 localStorage，这里只恢复「选择/填写」层面的工作态。
 */
function restoreUiState() {
  // 考勤：恢复上次选中的课表与考勤日期
  const attSel = document.getElementById('attendanceScheduleSelect');
  const savedAtt = getUi('lastAttendanceScheduleId', '');
  if (attSel && savedAtt && attSel.querySelector(`option[value="${savedAtt}"]`)) {
    attSel.value = savedAtt;
  }

  // 报表：恢复上次选择的类型（本周/本月/自定义）
  const repSel = document.getElementById('reportTypeSelect');
  const savedReport = getUi('lastReportType', 'week');
  if (repSel) {
    if (repSel.querySelector(`option[value="${savedReport}"]`)) {
      repSel.value = savedReport;
    } else {
      repSel.value = 'week';
    }
    // 自定义范围按规则清空日期，其余类型隐藏日期选择器
    const rangeEl = document.getElementById('reportCustomRange');
    if (rangeEl) rangeEl.style.display = (repSel.value === 'custom') ? 'inline-flex' : 'none';
  }
}

// ============ 初始化 ============

document.addEventListener('DOMContentLoaded', async () => {
  // 初始化存储告警（容量水位 / 保存失败提示）
  initStorageAlerts();

  // 初始化认证状态（项目 app.js 已填充顶部导航用户区）
  await commentAuth.init();
  renderAuthState();

  // 初始化云端同步桥接（M4）：保存后自动同步、网络恢复自动补传
  if (typeof SyncBridge !== 'undefined' && SyncBridge.init) {
    SyncBridge.init();
  }

  // 初始化同步状态 UI（M4-2）
  initSyncStatusUI();

  // 初始化老数据迁移提示（M4-3）：首次同步完成后检测
  initMigrationBanner();

  // 初始化学期归档提示（M5-2）：首次同步完成后检测
  initArchiveBanner();

  // 考勤日期固定默认为当天（不记忆上次选择的日期）
  const dateInput = document.getElementById('attendanceDate');
  if (dateInput) dateInput.value = todayStr();

  // 加载数据
  loadScheduleList();
  renderTagSelector();
  updateSelectOptions();
  restoreUiState();   // 恢复考勤课表/日期、报表类型等上次工作态
  initTemplateSelect();
  syncTemplateToStyle();
  updateAIStatusHint();

  // 绑定事件
  bindEvents();

  // 空数据时加载演示课表
  loadDemoData();
});

// ============ 认证状态 ============

function renderAuthState() {
  const demoBanner = document.getElementById('demoBanner');
  const loginPrompt = document.getElementById('loginPrompt');

  if (commentAuth.isAuthenticated()) {
    demoBanner.style.display = 'none';
    loginPrompt.style.display = 'none';
  } else {
    demoBanner.style.display = 'flex';
    loginPrompt.style.display = 'flex';
  }
}

// ============ 同步状态 UI（M4-2） ============

function initSyncStatusUI() {
  const el = document.getElementById('syncStatus');
  const iconEl = document.getElementById('syncStatusIcon');
  const textEl = document.getElementById('syncStatusText');
  if (!el || !iconEl || !textEl) return;

  const STATES = {
    idle:     { icon: '✅', text: '已同步', className: 'sync-status--synced' },
    synced:   { icon: '✅', text: '已同步', className: 'sync-status--synced' },
    syncing:  { icon: '⏳', text: '同步中', className: 'sync-status--syncing' },
    offline:  { icon: '📴', text: '离线',   className: 'sync-status--offline' },
    error:    { icon: '⚠️',  text: '同步失败', className: 'sync-status--error' }
  };

  function apply(status, detail) {
    let cfg = STATES[status] || STATES.idle;
    let text = cfg.text;

    // 离线时显示待同步数量
    if (status === 'offline' && detail && detail.pending > 0) {
      text = `离线（${detail.pending} 条待同步）`;
    }

    iconEl.textContent = cfg.icon;
    textEl.textContent = text;
    el.classList.remove('sync-status--synced', 'sync-status--syncing', 'sync-status--offline', 'sync-status--error');
    if (cfg.className) el.classList.add(cfg.className);
  }

  // 根据登录态控制显示/隐藏
  if (typeof commentAuth !== 'undefined' && !commentAuth.isAuthenticated()) {
    el.style.display = 'none';
    return;
  } else {
    el.style.display = '';
  }

  // 监听状态事件
  window.addEventListener('syncbridge:status', (e) => {
    if (!e.detail || !e.detail.status) return;
    apply(e.detail.status, e.detail);

    // 冲突提示
    if (e.detail.status === 'synced' && e.detail.conflicts && e.detail.conflicts.length) {
      const n = e.detail.conflicts.length;
      toast(`检测到 ${n} 条记录在其他设备上被更新，已同步为最新版本`, { duration: 4000 });
    }

    // 失败提示
    if (e.detail.status === 'error' && e.detail.reason) {
      toast('同步失败：' + e.detail.reason, { type: 'warning' });
    }
  });

  // 点击手动同步
  el.addEventListener('click', () => {
    if (typeof SyncBridge !== 'undefined' && SyncBridge.sync) {
      SyncBridge.sync();
    }
  });

  // 初始状态
  apply((typeof SyncBridge !== 'undefined' && SyncBridge.status) || 'idle');
}

// ============ 老数据迁移提示（M4-3） ============

function initMigrationBanner() {
  const banner = document.getElementById('migrationBanner');
  const uploadBtn = document.getElementById('migrationUploadBtn');
  const dismissBtn = document.getElementById('migrationDismissBtn');
  if (!banner || !uploadBtn || !dismissBtn) return;

  let checked = false;

  async function checkNeed() {
    if (checked) return;

    // 未登录不检测
    if (typeof commentAuth === 'undefined' || !commentAuth.isAuthenticated()) return;

    checked = true;

    // 本地是否有非演示课表
    const localSchedules = (commentStorage.getSchedules() || []).filter(s => s.id !== 'demo_schedule');
    if (localSchedules.length === 0) return;

    // 云端是否为空
    try {
      const sb = (typeof getSupabase === 'function') ? getSupabase() : null;
      if (!sb || !sb.from) return;
      const uid = (commentAuth.getUser && commentAuth.getUser())?.id;
      if (!uid) return;
      const cloud = await sb.from('schedules').select('id', { count: 'exact', head: true }).eq('user_id', uid).is('deleted_at', null);
      const cloudCount = cloud.count || 0;
      if (cloudCount > 0) return;
    } catch (e) {
      console.error('迁移检测失败', e);
      return;
    }

    // 显示横幅
    banner.style.display = 'flex';
  }

  // 首次同步完成后检测（先完成一次 pull，才能判断云端是否为空）
  window.addEventListener('syncbridge:status', (e) => {
    if (e.detail && e.detail.status === 'synced' && !checked) {
      checkNeed();
    }
  });

  // 上传按钮
  uploadBtn.addEventListener('click', async () => {
    uploadBtn.disabled = true;
    uploadBtn.textContent = '上传中…';
    try {
      const result = await SyncBridge.sync();
      if (result && result.ok) {
        banner.style.display = 'none';
        toast('本地课表已上传到云端');
      } else {
        toast('上传失败：' + (result && result.reason ? result.reason : '未知错误'));
        uploadBtn.disabled = false;
        uploadBtn.textContent = '一键上传';
      }
    } catch (e) {
      toast('上传失败：' + (e.message || '未知错误'));
      uploadBtn.disabled = false;
      uploadBtn.textContent = '一键上传';
    }
  });

  //  dismiss 按钮
  dismissBtn.addEventListener('click', () => {
    banner.style.display = 'none';
  });
}

// ============ 学期归档提示（M5-2） ============

function initArchiveBanner() {
  const banner = document.getElementById('archiveBanner');
  const exportBtn = document.getElementById('archiveExportBtn');
  const dismissBtn = document.getElementById('archiveDismissBtn');
  const countEl = document.getElementById('archiveCount');
  if (!banner || !exportBtn || !dismissBtn || !countEl) return;

  let checked = false;

  async function checkNeed() {
    if (checked) return;

    // 未登录不检测
    if (typeof commentAuth === 'undefined' || !commentAuth.isAuthenticated()) return;

    checked = true;

    try {
      const sb = (typeof getSupabase === 'function') ? getSupabase() : null;
      if (!sb || !sb.from) return;
      const uid = (commentAuth.getUser && commentAuth.getUser())?.id;
      if (!uid) return;

      // 超过 1 年的 schedules（未删除）
      const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
      const old = await sb.from('schedules')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', uid)
        .is('deleted_at', null)
        .lt('created_at', oneYearAgo);

      const count = old.count || 0;
      if (count === 0) return;

      countEl.textContent = count;
      banner.style.display = 'flex';
    } catch (e) {
      console.error('归档检测失败', e);
    }
  }

  // 首次同步（拉取）完成后检测
  window.addEventListener('syncbridge:status', (e) => {
    if (e.detail && e.detail.status === 'synced' && !checked) {
      checkNeed();
    }
  });

  // 去导出：切换到统计报表页
  exportBtn.addEventListener('click', () => {
    switchTab('reports');
    banner.style.display = 'none';
  });

  // 稍后再说
  dismissBtn.addEventListener('click', () => {
    banner.style.display = 'none';
  });
}

// ============ 导航切换 ============

function bindEvents() {
  // 导航切换
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      switchTab(tab.dataset.tab);
    });
  });

  // 功能卡片点击（功能介绍页 → 跳转对应 Tab）
  document.querySelectorAll('.ca-card[data-target]').forEach(card => {
    card.addEventListener('click', () => {
      // 未登录且未进入演示模式时，先引导
      switchTab(card.dataset.target);
    });
  });

  // 演示按钮：关闭登录提示，进入演示浏览
  document.getElementById('viewDemoBtn').addEventListener('click', () => {
    document.getElementById('loginPrompt').style.display = 'none';
  });

  // 课表按钮
  document.getElementById('uploadScheduleBtn').addEventListener('click', () => requireAuthThen(triggerFileUpload));
  document.getElementById('newScheduleBtn').addEventListener('click', () => requireAuthThen(createNewSchedule));
  document.getElementById('editScheduleName').addEventListener('click', editScheduleName);
  document.getElementById('addClassBtn').addEventListener('click', () => openAddClassModal());

  // 文件上传
  document.getElementById('fileInput').addEventListener('change', handleFileUpload);

  // 班级保存
  document.getElementById('saveClassBtn').addEventListener('click', saveClass);

  // 考勤选择联动
  document.getElementById('attendanceScheduleSelect').addEventListener('change', onAttendanceScheduleChange);
  document.getElementById('attendanceDate').addEventListener('change', loadAttendanceContent);
  document.getElementById('saveAttendanceBtn').addEventListener('click', saveAttendance);
  document.getElementById('confirmMakeupBtn').addEventListener('click', confirmMakeup);

  // 评语生成
  document.getElementById('generateAIBtn').addEventListener('click', () => generateForCurrentStudent('ai'));
  document.getElementById('generateTemplateBtn').addEventListener('click', () => generateForCurrentStudent('template'));
  document.getElementById('backToClassListBtn').addEventListener('click', renderGenerateClassList);
  document.getElementById('generateDate').addEventListener('change', () => {
    const d = document.getElementById('generateDate');
    renderGenerateClassListForDate(d ? d.value : todayStr());
  });
  document.getElementById('generateSubjectSelect').addEventListener('change', renderTagSelector);
  document.getElementById('generateStyleSelect').addEventListener('change', syncTemplateToStyle);
  document.getElementById('openAIConfigBtn').addEventListener('click', openAIConfigModal);
  document.getElementById('saveAIConfigBtn').addEventListener('click', saveAIConfig);
  document.getElementById('testAIConnBtn').addEventListener('click', testAIConnection);
  document.getElementById('previewPromptBtn').addEventListener('click', openPromptPreview);
  document.getElementById('aiModePlatform').addEventListener('change', toggleAIConfigMode);
  document.getElementById('aiModeCustom').addEventListener('change', toggleAIConfigMode);
  document.getElementById('aiModel').addEventListener('change', syncModelToBaseUrl);
  initModelPicker();
  document.getElementById('exportCommentsBtn').addEventListener('click', exportComments);
  document.getElementById('historyBtn').addEventListener('click', openHistoryModal);
  document.getElementById('batchEditBtn').addEventListener('click', openBatchEdit);

  // 统计报表
  document.getElementById('reportTypeSelect').addEventListener('change', onReportTypeChange);
  document.getElementById('reportDateFrom').addEventListener('change', loadStatistics);
  document.getElementById('reportDateTo').addEventListener('change', loadStatistics);
  document.getElementById('exportReportBtn').addEventListener('click', exportReport);

  // 统计卡片点击查看明细
  document.querySelectorAll('.stat-card--clickable').forEach(card => {
    card.addEventListener('click', () => showStatDetail(card.dataset.stat));
  });
}

function switchTab(tabId) {
  // 更新导航
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.tab === tabId);
  });

  // 更新内容
  document.querySelectorAll('.page-section').forEach(section => {
    section.classList.toggle('active', section.id === tabId + 'Section');
  });

  // 加载对应数据
  if (tabId === 'attendance') {
    updateSelectOptions();
    loadAttendanceContent();
  } else if (tabId === 'generate') {
    // 保持进行中的生成状态，否则尝试断点续生成，都没有则渲染班级列表
    if (generateWork) {
      renderGenerateStudent();
    } else {
      resumeGenerate();
    }
  } else if (tabId === 'reports') {
    loadStatistics();
  }
}

/**
 * 写操作前检查登录；未登录时提示（不强制跳转，允许演示浏览）
 */
function requireAuthThen(fn) {
  if (!commentAuth.isAuthenticated()) {
    if (typeof ttToast === 'function') {
      ttToast('🔒 请先登录后使用，当前为演示模式', 'info');
    } else {
      alert('请先登录后使用，当前为演示模式');
    }
    return;
  }
  fn();
}

// ============ 课表管理 ============

/**
 * 统一刷新：从 storage 重新加载并重绘所有相关 UI
 * （class-manager.js 的增删改操作完成后调用）
 * loadScheduleList 内部会自动补选第一个课表并渲染明细
 */
function refreshScheduleUI() {
  loadScheduleList();
  updateSelectOptions();
}

function loadScheduleList() {
  const schedules = commentStorage.getSchedules();
  const listEl = document.getElementById('scheduleList');

  if (schedules.length === 0) {
    // 无课表：列表显示空状态，明细与今日提示都隐藏
    currentSchedule = null;
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-title">暂无课表</div>
        <div class="empty-state-desc">上传 Excel 课表或新建空白课表开始使用</div>
      </div>
    `;
    document.getElementById('scheduleDetail').style.display = 'none';
    renderTodayPanel();
    return;
  }

  listEl.innerHTML = `
    <div class="ca-grid">
      ${schedules.map(schedule => `
        <div class="ca-card" onclick="selectSchedule('${schedule.id}')">
          <div class="ca-card-icon">📅</div>
          <div class="ca-card-title">${escapeHtml(schedule.name)}</div>
          <div class="ca-card-desc">
            ${commentStorage.getActiveClasses(schedule).length} 个班级
            · ${new Date(schedule.createdAt).toLocaleDateString()}
          </div>
          <div class="ca-card-delete">
            <button class="btn btn-text btn-sm text-danger" onclick="event.stopPropagation();deleteSchedule('${schedule.id}')" title="删除该课表">删除</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  // 无选中课表（或已不存在）时，默认选中列表第一个并展示明细
  if (!currentSchedule || !schedules.some(s => s.id === currentSchedule.id)) {
    selectSchedule(schedules[0].id);
  } else {
    // 已有选中课表：同步明细标题、班级表格与今日提示
    document.getElementById('scheduleDetail').style.display = 'block';
    document.getElementById('scheduleTitle').textContent = currentSchedule.name;
    renderClassTable();
    renderTodayPanel();
  }
}

function selectSchedule(scheduleId) {
  const schedules = commentStorage.getSchedules();
  currentSchedule = schedules.find(s => s.id === scheduleId);

  if (!currentSchedule) return;

  // 更新当前课表ID
  commentStorage.data.schedule.currentScheduleId = scheduleId;
  commentStorage.save();

  // 显示明细
  document.getElementById('scheduleDetail').style.display = 'block';
  document.getElementById('scheduleTitle').textContent = currentSchedule.name;

  renderClassTable();
  renderTodayPanel();
}

function renderTodayPanel() {
  const panel = document.getElementById('scheduleTodayPanel');
  if (!panel) return;

  // 只在选中某个课表时显示；未选中（仅列表页）不显示
  if (!currentSchedule) {
    panel.style.display = 'none';
    return;
  }

  const jsDayToDow = [7, 1, 2, 3, 4, 5, 6];
  const today = new Date();
  const todayDow = jsDayToDow[today.getDay()];
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const todayName = dayNames[today.getDay()];

  const todayClasses = commentStorage.getActiveClasses(currentSchedule)
    .filter(c => c.dayOfWeek === todayDow)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  const count = todayClasses.length;

  // 胶囊内只显示纯班名（去掉解析时加的“（周X HH:MM）”时间后缀，避免与时间列重复）
  const stripTimeSuffix = name => name.replace(/（周[一二三四五六日]\s*[\d:]+）$/, '');
  const classListHtml = todayClasses.map(c => `
    <li class="today-panel__item">
      <span class="today-panel__item-name" title="${escapeHtml(c.name)}">${escapeHtml(stripTimeSuffix(c.name))}</span>
      <span class="today-panel__item-time">${c.startTime || ''}${c.endTime ? '-' + c.endTime : ''}</span>
    </li>
  `).join('');

  const quotes = [
    '每一节课，都是点亮孩子思维的星火。',
    '今天的课堂，是你和学生共同书写的成长故事。',
    '用心准备的每一堂课，都会在孩子心里留下痕迹。',
    '讲台很小，但你能影响的世界很大。',
    '教育是一场温柔的坚持，今天的你也很棒。',
    '孩子的进步，就藏在你日复一日的认真里。',
    '带着热爱出发，今天的课堂一定会有回响。',
    '你点亮的不仅是知识，还有眼里的光。'
  ];
  const quote = quotes[Math.floor(today.getTime() / 86400000) % quotes.length];

  panel.style.display = 'block';
  panel.innerHTML = `
    <div class="today-panel__header">
      <div class="today-panel__title">📅 今日课程</div>
      <div class="today-panel__badge">${todayName}</div>
    </div>
    <div class="today-panel__count">
      <span class="today-panel__count-num">${count}</span>
      <span class="today-panel__count-text">节课</span>
      <span class="today-panel__count-date">${today.getMonth() + 1} 月 ${today.getDate()} 日</span>
    </div>
    ${count > 0
      ? `<ul class="today-panel__list">${classListHtml}</ul>`
      : `<div class="today-panel__empty">今天没有排课，好好休息一下吧 ☕</div>`}
    <div class="today-panel__quote">💬 ${quote}</div>
  `;
}

function renderClassTable() {
  const tbody = document.getElementById('classTableBody');

  const activeClasses = commentStorage.getActiveClasses(currentSchedule);
  if (!currentSchedule || activeClasses.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-muted" style="text-align:center;">暂无班级，点击下方「添加班级」开始</td></tr>`;
    return;
  }

  const dayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const expandedId = typeof ClassManager !== 'undefined' ? ClassManager.getExpandedClassId() : null;

  // 按周一 → 周日、早上 → 晚上排序；未设置星期/时间的排最后；过滤已软删除班级
  const sortedClasses = commentStorage.getActiveClasses(currentSchedule).sort((a, b) => {
    const da = a.dayOfWeek || 8;
    const db = b.dayOfWeek || 8;
    if (da !== db) return da - db;
    return (a.startTime || '').localeCompare(b.startTime || '');
  });

  // 当天高亮（getDay 0=周日，映射为 7；1=周一，映射为 1）
  const jsDayToDow = [7, 1, 2, 3, 4, 5, 6];
  const todayDow = jsDayToDow[new Date().getDay()];

  let html = '';
  sortedClasses.forEach(cls => {
    const activeStudents = commentStorage.getActiveStudents(cls);
    const trialCount = activeStudents.filter(s => s.status === 'trial').length;
    const adjCount = (cls.adjustments || []).length;
    const isExpanded = expandedId === cls.id;
    const isToday = cls.dayOfWeek === todayDow;

    // 班级行
    html += `
      <tr class="${isExpanded ? 'expanded-row' : ''} ${isToday ? 'today-class' : ''}">
        <td>
          <button class="btn btn-text btn-sm" onclick="ClassManager.toggleStudentPanel('${cls.id}')" title="展开/收起学生名单" style="padding: 2px 6px;">${isExpanded ? '▼' : '▶'}</button>
          ${escapeHtml(cls.name)}
        </td>
        <td>${cls.dayOfWeek ? dayNames[cls.dayOfWeek] + ' ' : ''}${cls.startTime || ''}${cls.endTime ? ' - ' + cls.endTime : ''}</td>
        <td>${activeStudents.length}人${trialCount ? ` <span class="tag tag-warning">体验${trialCount}</span>` : ''}</td>
        <td>
          <button class="btn btn-text btn-sm" onclick="ClassManager.openRescheduleModal('${cls.id}')" title="修改上课时间">🔄 调课</button>
          ${adjCount ? `<button class="btn btn-text btn-sm" onclick="ClassManager.showAdjustmentHistory('${cls.id}')" title="查看调课历史">🕘 ${adjCount}</button>` : ''}
          <button class="btn btn-text btn-sm" onclick="editClass('${cls.id}')">编辑</button>
          <button class="btn btn-text btn-sm text-danger" onclick="deleteClass('${cls.id}')">删除</button>
        </td>
      </tr>
    `;

    // 展开的学生面板行
    if (isExpanded) {
      html += `
        <tr class="panel-row">
          <td colspan="4">${ClassManager.renderStudentPanel(currentSchedule, cls)}</td>
        </tr>
      `;
    }
  });

  tbody.innerHTML = html;
}

function triggerFileUpload() {
  document.getElementById('fileInput').click();
}

async function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  try {
    // 增强解析：多 Sheet / 宽长表自动识别 / 时间容错
    const result = await ScheduleParser.parseFile(file);

    if (result.classes.length === 0) {
      toast('未识别到班级数据：请确保第一列为班级名称。' + (result.warnings[0] || ''));
      e.target.value = '';
      return;
    }

    // 补齐 ID（学生 id 由 storage 补齐，班级 id 此处生成）
    result.classes.forEach(cls => {
      cls.id = commentStorage.generateId();
      cls.createdAt = new Date().toISOString();
      if (!cls.adjustments) cls.adjustments = [];
      cls.students.forEach(s => { s.id = commentStorage.generateId(); });
    });

    // 创建课表
    const schedule = {
      id: commentStorage.generateId(),
      name: file.name.replace(/\.(xlsx|xls)$/i, ''),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      classes: result.classes
    };

    commentStorage.saveSchedule(schedule);

    // 刷新
    loadScheduleList();
    selectSchedule(schedule.id);
    updateSelectOptions();

    let msg = `课表上传成功，共 ${result.sheetCount} 个 Sheet，识别出 ${result.classes.length} 个班级`;
    const studentTotal = result.classes.reduce((n, c) => n + c.students.length, 0);
    if (studentTotal > 0) msg += `、${studentTotal} 名学生`;
    if (result.warnings.length > 0) msg += `；${result.warnings.length} 条提示`;

    if (result.warnings.length > 0) {
      console.warn('课表解析提示：', result.warnings);
      msg += '\n\n' + result.warnings.slice(0, 5).join('\n');
      if (result.warnings.length > 5) msg += `\n...等共 ${result.warnings.length} 条`;
    }

    toast(msg);
  } catch (err) {
    console.error('解析失败:', err);
    toast(err.message || '解析失败，请确保是有效的 Excel 文件');
  }

  // 清空input，便于重复上传同一文件
  e.target.value = '';
}

function createNewSchedule() {
  openTextPrompt({
    title: '📅 新建空白课表',
    placeholder: '如：2026秋季课表',
    okText: '创建',
    onConfirm: (name) => {
      const schedule = {
        id: commentStorage.generateId(),
        name: name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        classes: []
      };

      commentStorage.saveSchedule(schedule);
      loadScheduleList();
      selectSchedule(schedule.id);
      toast('空白课表已创建，请添加班级');
    }
  });
}

function editScheduleName() {
  if (!currentSchedule) return;

  openTextPrompt({
    title: '✏️ 修改课表名称',
    defaultValue: currentSchedule.name,
    placeholder: '请输入新的课表名称',
    okText: '保存',
    onConfirm: (newName) => {
      if (newName === currentSchedule.name) return;

      currentSchedule.name = newName;
      commentStorage.saveSchedule(currentSchedule);

      document.getElementById('scheduleTitle').textContent = newName;
      loadScheduleList();
    }
  });
}

/**
 * 删除课表（含确认弹窗；登录后才可操作）
 */
async function deleteSchedule(scheduleId) {
  const target = commentStorage.getSchedules().find(s => s.id === scheduleId);
  if (!target) return;

  requireAuthThen(async () => {
    const ok = await ttConfirm(
      '删除课表',
      `确定删除课表「${target.name}」？\n该课表下的 ${target.classes?.length || 0} 个班级、学生名单及关联考勤记录将一并删除，不可恢复。`,
      { type: 'danger', okText: '删除', cancelText: '再想想' }
    );
    if (!ok) return;

    commentStorage.deleteSchedule(scheduleId);

    // 若删除的是当前打开的课表，清空选中；loadScheduleList 会自动补选剩余的第一个
    if (currentSchedule && currentSchedule.id === scheduleId) {
      currentSchedule = null;
    }

    loadScheduleList();
    updateSelectOptions();
    toast('课表已删除');
  });
}

// ============ 班级管理 ============

function openAddClassModal() {
  if (!currentSchedule) {
    toast('请先选择一个课表');
    return;
  }
  editingClassId = null;
  document.getElementById('addClassModalTitle').textContent = '添加班级';
  document.getElementById('classNameInput').value = '';
  ClassManager.editors.class.reset();
  openModal('addClassModal');
}

function saveClass() {
  const name = document.getElementById('classNameInput').value.trim();
  if (!name) {
    toast('请输入班级名称');
    return;
  }

  const dayOfWeek = parseInt(document.getElementById('classDaySelect').value);
  const startTime = document.getElementById('classTimeStart').value;
  const endTime = document.getElementById('classTimeEnd').value;

  // 从名单编辑器收集学生（列表/文本模式通用，行内含正式生/体验生身份）
  const editorStudents = ClassManager.editors.class.collectStudents();
  const oldStudents = editingClassId
    ? (currentSchedule.classes.find(c => c.id === editingClassId)?.students || [])
    : [];
  const students = editorStudents.map(s => {
    const old = oldStudents.find(x => x.id === s.id);
    return {
      id: s.id || commentStorage.generateId(),
      name: s.name,
      status: s.status === 'trial' ? 'trial' : (old ? old.status : 'normal')
    };
  });

  if (editingClassId) {
    commentStorage.updateClass(currentSchedule.id, editingClassId, {
      name: name,
      dayOfWeek: dayOfWeek,
      startTime: startTime,
      endTime: endTime,
      students: students
    });
    editingClassId = null;
  } else {
    commentStorage.addClass(currentSchedule.id, {
      name: name,
      dayOfWeek: dayOfWeek,
      startTime: startTime,
      endTime: endTime,
      students: students,
      adjustments: []
    });
  }

  // 刷新
  refreshScheduleUI();

  closeModal('addClassModal');
  toast('班级已保存');
}

function editClass(classId) {
  const cls = currentSchedule.classes.find(c => c.id === classId);
  if (!cls) return;

  editingClassId = classId;

  document.getElementById('addClassModalTitle').textContent = '编辑班级';
  document.getElementById('classNameInput').value = cls.name;
  document.getElementById('classDaySelect').value = cls.dayOfWeek || 1;
  document.getElementById('classTimeStart').value = cls.startTime || '09:00';
  document.getElementById('classTimeEnd').value = cls.endTime || '10:00';
  // 回填学生名单（带 id 与身份，体验生状态、重名学生身份都保留）
  ClassManager.editors.class.setStudents(
    (cls.students || []).map(s => ({ name: s.name, id: s.id, status: s.status }))
  );

  openModal('addClassModal');
}

async function deleteClass(classId) {
  const cls = currentSchedule.classes.find(c => c.id === classId);
  if (!cls) return;

  // 页面内确认弹窗（替代原生 confirm）
  const ok = await ttConfirm(
    '删除班级',
    `确定删除班级「${cls.name}」？\n该操作不可恢复。`,
    { type: 'danger', okText: '删除', cancelText: '再想想' }
  );
  if (!ok) return;

  commentStorage.deleteClass(currentSchedule.id, classId);
  refreshScheduleUI();
  toast('班级已删除');
}

// ============ 考勤管理 ============

function updateSelectOptions() {
  const schedules = commentStorage.getSchedules();

  // 考勤页：课表下拉
  const scheduleSelect = document.getElementById('attendanceScheduleSelect');
  const prevSchedule = scheduleSelect.value;
  scheduleSelect.innerHTML = '<option value="">选择课表</option>' +
    schedules.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  if (prevSchedule && schedules.some(s => s.id === prevSchedule)) {
    scheduleSelect.value = prevSchedule;
  }
}

function onAttendanceScheduleChange() {
  saveUi({ lastAttendanceScheduleId: document.getElementById('attendanceScheduleSelect').value });
  loadAttendanceContent();
}

function loadAttendanceContent() {
  const scheduleId = document.getElementById('attendanceScheduleSelect').value;
  const date = document.getElementById('attendanceDate').value || todayStr();

  if (!scheduleId) {
    document.getElementById('attendanceContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-title">请先选择课表</div>
        <div class="empty-state-desc">选择课表后将显示当天所有班级的出勤情况</div>
      </div>
    `;
    return;
  }

  const schedule = commentStorage.getSchedules().find(s => s.id === scheduleId);
  if (!schedule) return;

  // 根据所选日期计算星期（dayOfWeek：周一=1 … 周日=7）
  const [y, m, d] = date.split('-').map(Number);
  const selectedDate = new Date(y, m - 1, d);
  const jsDayToDow = [7, 1, 2, 3, 4, 5, 6];
  const dow = jsDayToDow[selectedDate.getDay()];
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dowName = dayNames[selectedDate.getDay()];

  // 筛选当天班级，并按上课时间从早到晚排序
  const classes = (schedule.classes || [])
    .filter(c => c.dayOfWeek === dow)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

  if (classes.length === 0) {
    document.getElementById('attendanceContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">🗓️</div>
        <div class="empty-state-title">${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 · ${dowName} 没有课程安排</div>
        <div class="empty-state-desc">当前课表在这一天没有安排班级，可切换日期或去课表管理添加班级</div>
      </div>
    `;
    return;
  }

  const cards = classes.map(cls => {
    const existingRecord = commentStorage.getAttendanceRecords({ scheduleId, classId: cls.id, date })[0];
    const statuses = existingRecord?.students || {};
    // 临时学生（调课/补课/体验）与正式学生一并计入出勤/请假
    const extras = existingRecord?.extras || [];
    const presentCount = (cls.students?.filter(s => studentStatus(statuses[s.id]) === 'present').length || 0)
      + extras.filter(e => e.status !== 'absent').length;
    const absentCount = (cls.students?.filter(s => studentStatus(statuses[s.id]) === 'absent').length || 0)
      + extras.filter(e => e.status === 'absent').length;
    const makeupCount = cls.students?.filter(s => studentStatus(statuses[s.id]) === 'makeup').length || 0;
    const total = (cls.students?.length || 0) + extras.length;
    const timeRange = `${cls.startTime || ''}${cls.endTime ? ' - ' + cls.endTime : ''}`;

    return `
      <div class="attendance-class-card">
        <div class="attendance-class-card__header">
          <div class="attendance-class-card__time">${escapeHtml(timeRange)}</div>
          <div class="attendance-class-card__name">${escapeHtml(cls.name)}</div>
          <div class="attendance-class-card__meta">${total} 人${extras.length ? `<span class="tag tag-extra tag-extra--all">临时 ${extras.length}</span>` : ''}</div>
        </div>
        <div class="stat-grid" style="margin-bottom: 0;">
          <div class="stat-card">
            <div class="stat-value text-success">${presentCount}</div>
            <div class="stat-label">出勤</div>
          </div>
          <div class="stat-card">
            <div class="stat-value text-danger">${absentCount}</div>
            <div class="stat-label">请假</div>
          </div>
          <div class="stat-card">
            <div class="stat-value" style="color: var(--warning-color, #f39c12);">${makeupCount}</div>
            <div class="stat-label">已销假</div>
          </div>
        </div>
        <div class="attendance-class-card__actions">
          <button class="btn btn-primary" onclick="openAttendanceModal('${scheduleId}', '${cls.id}')">
            ${existingRecord ? '✏️ 修改考勤' : '✅ 确认考勤'}
          </button>
          ${absentCount > 0 ? `<button class="btn btn-secondary" onclick="openMakeupModal('${scheduleId}', '${cls.id}', '${date}')">🔄 补课销假</button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('attendanceContent').innerHTML = `
    <div class="attendance-date-title">${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 · ${dowName} · 共 ${classes.length} 个班</div>
    <div class="attendance-classes">${cards}</div>
  `;
}

/**
 * 学生状态归一化：未记录（undefined）视为出勤（与「默认全部出勤」一致）
 */
function studentStatus(raw) {
  if (raw === 'absent') return 'absent';
  if (raw === 'makeup') return 'makeup';
  return 'present';
}

function openAttendanceModal(scheduleId, classId) {
  const schedule = commentStorage.getSchedules().find(s => s.id === scheduleId);
  const cls = schedule?.classes?.find(c => c.id === classId);

  if (!cls) return;

  document.getElementById('attendanceClassName').textContent = cls.name;

  const date = document.getElementById('attendanceDate').value || todayStr();
  const existingRecord = commentStorage.getAttendanceRecords({ scheduleId, classId, date })[0];
  const statuses = existingRecord?.students || {};
  const extras = existingRecord?.extras || [];

  // 保存到按钮（已有记录时文案为「保存修改」）
  const btn = document.getElementById('saveAttendanceBtn');
  btn.dataset.scheduleId = scheduleId;
  btn.dataset.classId = classId;
  btn.dataset.date = date;
  btn.textContent = existingRecord ? '💾 保存修改' : '✅ 确认考勤';

  // 渲染正式学生行 + 已保存的临时学生行（过滤已软删除学生）
  const list = document.getElementById('attendanceCheckboxList');
  const rowsHtml = (commentStorage.getActiveStudents(cls) || []).map(s => {
    const st = studentStatus(statuses[s.id]);
    const checked = st !== 'absent';
    const reason = existingRecord?.reasons?.[s.id] || '';

    return `
      <div class="attendance-row" data-student-id="${s.id}" data-was-makeup="${st === 'makeup' ? 1 : 0}">
        <label class="attendance-row__check">
          <input type="checkbox" ${checked ? 'checked' : ''} onchange="onAttendanceToggle(this)">
          <span>${escapeHtml(s.name)}</span>
        </label>
        ${st === 'makeup' ? '<span class="tag tag-warning">已销假</span>' : ''}
        ${!checked ? `<div class="attendance-row__reason"><input type="text" class="ca-input reason-input" placeholder="请假原因（选填）" value="${escapeHtml(reason)}"></div>` : ''}
      </div>
    `;
  }).join('') + extras.map(e => extraRowHtml(e)).join('');

  list.innerHTML = rowsHtml || '<p class="text-muted">暂无学生，可先用上方工具条添加临时学生</p>';

  // 工具条回车事件只绑定一次（容器常驻，列表每次重绘不影响）
  if (!list.dataset.addbarBound) {
    const nameInput = document.getElementById('attendanceExtraName');
    nameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); addAttendanceExtra(); }
    });
    list.dataset.addbarBound = '1';
  }

  openModal('attendanceModal');
  document.getElementById('attendanceExtraName').focus();
}

/** 临时学生行的常量信息 */
const EXTRA_KIND_META = {
  adjust: { label: '调课', cls: 'tag-extra--adjust' },
  makeup: { label: '补课', cls: 'tag-extra--makeup' },
  trial: { label: '体验', cls: 'tag-extra--trial' }
};

/** 生成一条临时学生考勤行的 HTML（data-extra=1 用于保存时区分） */
function extraRowHtml(e) {
  const meta = EXTRA_KIND_META[e.kind] || EXTRA_KIND_META.adjust;
  const st = studentStatus(e.status);
  const checked = st !== 'absent';
  const reason = e.reason || '';
  return `
    <div class="attendance-row attendance-row--extra" data-student-id="${e.id}" data-extra="1" data-kind="${e.kind}" data-was-makeup="0">
      <label class="attendance-row__check">
        <input type="checkbox" ${checked ? 'checked' : ''} onchange="onAttendanceToggle(this)">
        <span>${escapeHtml(e.name)}</span>
      </label>
      <span class="tag tag-extra ${meta.cls}">${meta.label}</span>
      <span class="attendance-row__del" title="移除此临时学生" onclick="removeAttendanceExtra(this)">×</span>
      ${!checked ? `<div class="attendance-row__reason"><input type="text" class="ca-input reason-input" placeholder="请假原因（选填）" value="${escapeHtml(reason)}"></div>` : ''}
    </div>
  `;
}

/** 添加一条临时学生（调课 / 补课 / 体验）到考勤名单 */
function addAttendanceExtra() {
  const list = document.getElementById('attendanceCheckboxList');
  const nameInput = document.getElementById('attendanceExtraName');
  const kindEl = document.getElementById('attendanceExtraKind');
  const name = (nameInput.value || '').trim();
  if (!name) { toast('请输入学生姓名'); nameInput.focus(); return; }

  // 查重：与名单里已有学生（含正式生）同名则拦截，避免误加同一人
  const names = Array.from(list.querySelectorAll('.attendance-row__check span'))
    .map(s => (s.textContent || '').trim());
  if (names.includes(name)) { toast(`名单中已有「${name}」，无需重复添加`); nameInput.select(); return; }

  list.insertAdjacentHTML('beforeend', extraRowHtml({
    id: 'extra_' + commentStorage.generateId(),
    name,
    kind: kindEl.value,
    status: 'present',
    reason: ''
  }));

  nameInput.value = '';
  nameInput.focus();
  toast(`已添加${EXTRA_KIND_META[kindEl.value].label}生「${name}」，可取消勾选改为请假`);
}

/** 从考勤名单移除一条临时学生（未保存则直接丢弃，已保存需重新点保存生效） */
function removeAttendanceExtra(delBtn) {
  const row = delBtn.closest('.attendance-row');
  if (!row) return;
  row.remove();
  toast('已移除该临时学生，点击保存后生效');
}

/**
 * 勾选/取消学生：取消勾选时展开请假原因输入，重新勾选时移除
 */
function onAttendanceToggle(cb) {
  const row = cb.closest('.attendance-row');
  let reasonWrap = row.querySelector('.attendance-row__reason');

  if (!cb.checked) {
    if (!reasonWrap) {
      reasonWrap = document.createElement('div');
      reasonWrap.className = 'attendance-row__reason';
      reasonWrap.innerHTML = '<input type="text" class="ca-input reason-input" placeholder="请假原因（选填）">';
      row.appendChild(reasonWrap);
      reasonWrap.querySelector('.reason-input').focus();
    }
  } else if (reasonWrap) {
    reasonWrap.remove();
  }
}

function saveAttendance() {
  const btn = document.getElementById('saveAttendanceBtn');
  const scheduleId = btn.dataset.scheduleId;
  const classId = btn.dataset.classId;
  const date = btn.dataset.date;

  const schedule = commentStorage.getSchedules().find(s => s.id === scheduleId);
  const cls = schedule?.classes?.find(c => c.id === classId);

  if (!cls) return;

  // 收集考勤状态 + 请假原因（正式学生入 students，临时学生入 extras）
  const students = {}, reasons = {}, extras = [];
  document.querySelectorAll('#attendanceCheckboxList .attendance-row').forEach(row => {
    const studentId = row.dataset.studentId;
    const checked = row.querySelector('input[type="checkbox"]').checked;
    const wasMakeup = row.dataset.wasMakeup === '1';
    const status = checked ? (wasMakeup ? 'makeup' : 'present') : 'absent';
    let reason = '';
    if (!checked) {
      reason = row.querySelector('.reason-input')?.value.trim() || '';
    }

    if (row.dataset.extra === '1') {
      // 临时学生：调课 / 补课 / 体验
      const name = (row.querySelector('.attendance-row__check span')?.textContent || '').trim();
      extras.push({
        id: studentId,
        name,
        kind: row.dataset.kind || 'adjust',
        status,
        reason
      });
    } else {
      students[studentId] = status;
      if (reason) reasons[studentId] = reason;
    }
  });

  // 复用已有记录（修复重复考勤堆积多条记录的问题），保留销假补课日期
  const existingRecord = commentStorage.getAttendanceRecords({ scheduleId, classId, date })[0];
  const record = existingRecord || {
    id: commentStorage.generateId(),
    createdAt: new Date().toISOString()
  };

  Object.assign(record, {
    scheduleId,
    classId,
    className: cls.name,
    date,
    students,
    reasons,
    extras
  });

  const saved = commentStorage.saveAttendanceRecord(record);
  if (!saved) return; // 保存失败已由 onSaveFailed 弹醒目提示，不继续误导用户
  closeModal('attendanceModal');
  loadAttendanceContent();
  toast(extras.length > 0 ? `考勤已保存！含 ${extras.length} 名临时学生` : '考勤已保存！');
}

/**
 * 补课销假：打开模态框，勾选已补课学生并填补课日期
 */
function openMakeupModal(scheduleId, classId, date) {
  const record = commentStorage.getAttendanceRecords({ scheduleId, classId, date })[0];
  if (!record) {
    toast('该日期暂无考勤记录');
    return;
  }

  const schedule = commentStorage.getSchedules().find(s => s.id === scheduleId);
  const cls = schedule?.classes?.find(c => c.id === classId);
  if (!cls) return;

  // 找出请假学生（过滤已软删除学生，避免历史记录中删除的学生仍显示）
  const absentStudents = (commentStorage.getActiveStudents(cls) || []).filter(s => record.students[s.id] === 'absent');
  if (absentStudents.length === 0) {
    toast('没有请假学生需要销假');
    return;
  }

  document.getElementById('makeupClassName').textContent = cls.name;
  document.getElementById('makeupDateHint').textContent =
    `${cls.name} · ${date} 考勤 · ${absentStudents.length} 名请假学生`;

  // 保存目标到按钮
  const btn = document.getElementById('confirmMakeupBtn');
  btn.dataset.scheduleId = scheduleId;
  btn.dataset.classId = classId;
  btn.dataset.date = date;

  document.getElementById('makeupStudentList').innerHTML = absentStudents.map(s => {
    const reason = record.reasons?.[s.id];
    return `
      <div class="makeup-row" data-student-id="${s.id}">
        <label class="makeup-row__check">
          <input type="checkbox">
          <span>${escapeHtml(s.name)}</span>
        </label>
        ${reason ? `<span class="tag tag-danger">${escapeHtml(reason)}</span>` : '<span class="tag">原因未填</span>'}
        <label class="makeup-row__date">补课日期
          <input type="date" class="ca-input makeup-date" value="${todayStr()}">
        </label>
      </div>
    `;
  }).join('');

  openModal('makeupModal');
}

/**
 * 执行销假：勾选的学生 absent → makeup，记录补课日期
 */
function confirmMakeup() {
  const btn = document.getElementById('confirmMakeupBtn');
  const scheduleId = btn.dataset.scheduleId;
  const classId = btn.dataset.classId;
  const date = btn.dataset.date;

  const record = commentStorage.getAttendanceRecords({ scheduleId, classId, date })[0];
  if (!record) return;

  const rows = document.querySelectorAll('#makeupStudentList .makeup-row');
  const makeupIds = [];
  rows.forEach(row => {
    const checked = row.querySelector('input[type="checkbox"]').checked;
    if (!checked) return;
    const studentId = row.dataset.studentId;
    record.students[studentId] = 'makeup';
    const makeupDate = row.querySelector('.makeup-date').value || todayStr();
    if (!record.makeupDates) record.makeupDates = {};
    record.makeupDates[studentId] = makeupDate;
    makeupIds.push(studentId);
  });

  if (makeupIds.length === 0) {
    toast('请先勾选已补课的学生');
    return;
  }

  const saved = commentStorage.saveAttendanceRecord(record);
  if (!saved) return;
  closeModal('makeupModal');
  loadAttendanceContent();
  toast(`已为 ${makeupIds.length} 名学生销假，统计已更新`);
}

// ============ 标签系统 ============

/** 闪光帽分类（用于"一键选所有亮点"） */
const HIGHLIGHT_CATEGORY_IDS = ['performance', 'ability', 'habit', 'attitude', 'personality', 'progress'];

function renderTagSelector() {
  const tags = commentStorage.getTags();
  const container = document.getElementById('tagSelector');
  const subjectEl = document.getElementById('generateSubjectSelect');
  const subject = subjectEl ? subjectEl.value : 'general';
  const subjectTags = commentStorage.getSubjectTags(subject);

  // 当前评语对象信息（仅在评语生成第二步时显示）
  let ctx = null;
  if (generateWork) {
    const work = generateWork;
    const studentName = work.students[generateCurrentIndex]?.name || '';
    const cls = findClassById(work.classId)?.cls;
    const dowNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const dow = cls && cls.dayOfWeek ? dowNames[cls.dayOfWeek] : '';
    const time = cls
      ? `${cls.startTime || ''}${cls.endTime ? ' - ' + cls.endTime : ''}`.trim()
      : '';
    ctx = {
      student: studentName,
      className: work.className || '',
      schedule: (dow && time) ? `${dow} ${time}` : ''
    };
  }

  // ① 快速操作栏里的学生信息标签（学生名 + 班级 + 时间）
  const toolbarCtxHtml = ctx
    ? `<span class="tag-toolbar__ctx" title="当前评语对象">👤 ${escapeHtml(ctx.student)}`
      + `${ctx.className ? ' · ' + escapeHtml(ctx.className) : ''}`
      + `${ctx.schedule ? ' · ' + escapeHtml(ctx.schedule) : ''}</span>`
    : '';

  // ② 分组：在「成长机会」后面紧跟插入「当前评语对象」卡片（学科专属顺延到下一行）
  const groups = [];
  tags.forEach(c => {
    if (c.id === 'growth') {
      // 成长机会标签按学科变化：通用学科回退到默认集合，具体学科用专属集合
      const growthTags = commentStorage.getGrowthTags(subject);
      const growthName = '成长机会'
        + (subject && subject !== 'general' ? ' · ' + (SUBJECT_LABELS[subject] || '') : '');
      groups.push({ ...c, name: growthName, tags: growthTags, _kind: 'growth' });
    } else {
      groups.push({ ...c, _kind: 'highlight' });
    }
    if (c.id === 'growth' && ctx) {
      groups.push({ id: 'studentinfo', _kind: 'studentinfo', _ctx: ctx });
    }
  });
  if (subjectTags.length > 0) {
    groups.push({
      id: 'subject',
      name: SUBJECT_LABELS[subject] + '专属',
      icon: '🔬',
      tags: subjectTags,
      _kind: 'subject'
    });
  }

  const groupsHtml = groups.map(cat => {
    // 学生信息卡片：不渲染标签，改为竖排展示姓名 / 班级 / 上课时间
    if (cat._kind === 'studentinfo') {
      const c = cat._ctx;
      return `
        <div class="tag-group tag-group--student-info">
          <div class="tag-group__header">
            <div class="tag-group__title">
              <span class="tag-group__title-icon">👤</span>
              <span class="tag-group__title-text">当前评语对象</span>
            </div>
          </div>
          <div class="student-info">
            <div class="student-info__row">
              <span class="student-info__label">姓名</span>
              <span class="student-info__value">${escapeHtml(c.student)}</span>
            </div>
            ${c.className ? `
            <div class="student-info__row">
              <span class="student-info__label">班级</span>
              <span class="student-info__value">${escapeHtml(c.className)}</span>
            </div>` : ''}
            ${c.schedule ? `
            <div class="student-info__row">
              <span class="student-info__label">时间</span>
              <span class="student-info__value">${escapeHtml(c.schedule)}</span>
            </div>` : ''}
          </div>
        </div>`;
    }

    const kindCls = cat._kind === 'growth' ? ' tag-group--growth'
      : cat._kind === 'subject' ? ' tag-group--subject' : '';
    return `
      <div class="tag-group${kindCls}" data-category="${cat.id}">
        <div class="tag-group__header">
          <div class="tag-group__title">
            <span class="tag-group__title-icon">${cat.icon}</span>
            <span class="tag-group__title-text">${escapeHtml(cat.name)}</span>
            <span class="tag-group__count" data-count>0</span>
          </div>
          <button type="button" class="tag-group__add" onclick="addCustomTag('${cat.id}')">+ 添加</button>
        </div>
        <div class="tag-group__tags checkbox-group">
          ${cat.tags.map(tag => {
            // 仅用户自己添加的标签（editable:true）提供删除入口，内置标签不可删
            const delBtn = tag.editable
              ? `<span class="checkbox-item__del" title="删除此标签" role="button" tabindex="-1"
                   onmousedown="event.preventDefault(); event.stopPropagation();"
                   onclick="event.stopPropagation(); removeCustomTag('${cat.id}','${tag.id}')">×</span>`
              : '';
            return `
            <label class="checkbox-item" data-category="${cat.id}" data-tag-id="${tag.id}">
              <input type="checkbox" value="${escapeHtml(tag.name)}" onchange="onTagChange(this)">
              <span>${escapeHtml(tag.name)}</span>${delBtn}
            </label>`;
          }).join('')}
        </div>
      </div>`;
  }).join('');

  container.innerHTML = `
    <div class="tag-toolbar">
      <span class="tag-toolbar__label">快速操作：</span>
      <button type="button" class="tag-toolbar__btn" onclick="quickPickAll()">✨ 一键全选亮点</button>
      <button type="button" class="tag-toolbar__btn" onclick="quickPickGrowth()">🌱 随机加个成长</button>
      ${toolbarCtxHtml}
      <button type="button" class="tag-toolbar__btn tag-toolbar__btn--clear" onclick="resetTagSelection()">🧹 清空全部</button>
    </div>
    <div class="tag-groups-grid">${groupsHtml}</div>`;
}

function onTagChange(checkbox) {
  const item = checkbox.closest('.checkbox-item');
  item.classList.toggle('checked', checkbox.checked);
  updateTagCounts();
}

/** 刷新每组"已选 N 个"徽章 */
function updateTagCounts() {
  document.querySelectorAll('#tagSelector .tag-group').forEach(group => {
    const count = group.querySelectorAll('.checkbox-item.checked').length;
    const badge = group.querySelector('.tag-group__count');
    if (!badge) return;
    if (count > 0) {
      badge.textContent = `已选 ${count}`;
      badge.classList.add('has');
    } else {
      badge.textContent = '0';
      badge.classList.remove('has');
    }
  });
}

/** 快速操作：一键选上所有闪光帽（亮点 6 组） */
function quickPickAll() {
  let n = 0;
  document.querySelectorAll('#tagSelector .tag-group').forEach(group => {
    const cat = group.dataset.category;
    if (!HIGHLIGHT_CATEGORY_IDS.includes(cat)) return;
    group.querySelectorAll('.checkbox-item').forEach(chip => {
      const cb = chip.querySelector('input');
      if (cb && !cb.checked) {
        cb.checked = true;
        chip.classList.add('checked');
        n++;
      }
    });
  });
  updateTagCounts();
  if (n > 0) toast(`✨ 一键选上了 ${n} 个亮点标签`);
}

/** 快速操作：随机勾一个成长机会（替换已有的成长点） */
function quickPickGrowth() {
  const chips = Array.from(document.querySelectorAll('#tagSelector .tag-group[data-category="growth"] .checkbox-item'));
  if (chips.length === 0) {
    toast('暂无成长机会标签');
    return;
  }
  // 先清掉已勾的成长点
  chips.forEach(c => {
    const cb = c.querySelector('input');
    if (cb) {
      cb.checked = false;
      c.classList.remove('checked');
    }
  });
  const pick = chips[Math.floor(Math.random() * chips.length)];
  const cb = pick.querySelector('input');
  if (cb) {
    cb.checked = true;
    pick.classList.add('checked');
  }
  updateTagCounts();
  // toast 提示带上当前学生名，方便老师记住当前评到谁了
  const studentName = generateWork && generateWork.students[generateCurrentIndex]
    ? generateWork.students[generateCurrentIndex].name : '';
  toast(studentName
    ? `🌱 已为【${studentName}】随机选一个成长机会`
    : '🌱 已随机选一个成长机会');
}

function addCustomTag(categoryId) {
  // 从当前分组信息里找分组名称，便于弹窗标题更明确
  let catLabel = '';
  const cat = document.querySelector(`#tagSelector .tag-group[data-category="${categoryId}"]`);
  if (cat) {
    const header = cat.querySelector('.tag-group__header, .tag-group__title');
    if (header) catLabel = header.textContent.trim();
  }

  openTextPrompt({
    title: (catLabel ? `${catLabel}` : '添加标签') + ' · 自定义',
    placeholder: '请输入标签名称',
    okText: '添加',
    hint: '自定义标签会追加到该分组末尾并自动保存，可随时删除',
    onConfirm: (name) => {
      const ok = commentStorage.addCustomTag(categoryId, name.trim());
      renderTagSelector();
      toast(ok ? '标签已添加' : '该分组不支持添加自定义标签');
    }
  });
}

/**
 * 删除自定义标签（仅用户添加的标签会显示删除按钮）
 */
function removeCustomTag(categoryId, tagId) {
  // 反查标签名用于提示（自定义标签统一存放在分组分类下）
  let name = '';
  commentStorage.getTags().some(cat => {
    const t = (cat.tags || []).find(x => x.id === tagId);
    if (t) { name = t.name; return true; }
    return false;
  });

  const ok = commentStorage.deleteCustomTag(categoryId, tagId);
  if (ok) {
    // 若当前学生正好勾选了它，重绘后勾选会消失，属预期行为
    renderTagSelector();
    toast(`已删除自定义标签「${name || '该标签'}」`);
  } else {
    toast('删除失败，请刷新后重试');
  }
}

function getSelectedTags() {
  const tags = [];
  document.querySelectorAll('#tagSelector .checkbox-item input:checked').forEach(cb => {
    const item = cb.closest('.checkbox-item');
    tags.push({ name: cb.value, category: item.dataset.category || 'performance' });
  });
  return tags;
}

// ============ 模板系统 ============

const AUDIENCE_NAMES = { kindergarten: '幼儿园', 'primary-low': '小学低年级', 'primary-high': '小学高年级', junior: '初中', senior: '高中' };
const STRUCTURE_NAMES = { fixed: '固定句式', paragraph: '分段落' };
const SUBJECT_LABELS = {
  general: '通用', math: '数学', chinese: '语文', english: '英语', coding: '编程', science: '科学',
  art: '美术', music: '音乐', pe: '体育', robot: '乐高/机器人', chess: '围棋/棋类'
};

/**
 * 填充模板下拉（官方 + 自定义，分组显示）
 */
function initTemplateSelect() {
  const select = document.getElementById('templateSelect');
  if (!select) return;

  const all = TemplateEngine.getAllTemplates();
  const official = all.filter(t => t.id.startsWith('off_'));
  const custom = all.filter(t => !t.id.startsWith('off_'));

  let html = '<optgroup label="官方模板">';
  html += official.map(t =>
    `<option value="${t.id}">${escapeHtml(t.name)}（${SUBJECT_LABELS[t.subject] || '通用'}）</option>`
  ).join('');
  html += '</optgroup>';

  if (custom.length > 0) {
    html += '<optgroup label="我的模板">';
    html += custom.map(t =>
      `<option value="${t.id}">${escapeHtml(t.name)}（${SUBJECT_LABELS[t.subject] || '通用'}）</option>`
    ).join('');
    html += '</optgroup>';
  }

  select.innerHTML = html;

  // 保持之前的选择
  if (select.dataset.prevId && all.some(t => t.id === select.dataset.prevId)) {
    select.value = select.dataset.prevId;
  }
  select.dataset.prevId = select.value;
}

// ============ 模板管理弹窗 ============

function openTemplateManager() {
  showTemplateList();
  openModal('templateModal');
}

function showTemplateList() {
  renderTemplateList();
  document.getElementById('templateListView').style.display = '';
  document.getElementById('templateEditView').style.display = 'none';
  document.getElementById('templateListFooter').style.display = '';
  document.getElementById('templateEditFooter').style.display = 'none';
}

function renderTemplateList() {
  const all = TemplateEngine.getAllTemplates();
  const container = document.getElementById('templateList');

  const official = all.filter(t => t.id.startsWith('off_'));
  const custom = all.filter(t => !t.id.startsWith('off_'));

  container.innerHTML = `
    <div class="text-muted" style="font-size: 12px; margin: 8px 0;">官方模板（只读）</div>
    ${official.map(t => templateItemHtml(t, false)).join('')}
    <div class="text-muted" style="font-size: 12px; margin: 14px 0 8px;">我的模板（${custom.length}）</div>
    ${custom.length
      ? custom.map(t => templateItemHtml(t, true)).join('')
      : '<div class="text-muted" style="font-size: 13px; padding: 8px 0;">还没有自定义模板，点击右上角「新建模板」创建</div>'}
  `;
}

function templateItemHtml(t, editable) {
  return `
    <div class="template-item">
      <div class="template-item__info">
        <div class="template-item__name">${escapeHtml(t.name)}</div>
        <div class="template-item__meta">
          ${AUDIENCE_NAMES[t.audience] || '通用'} · ${STRUCTURE_NAMES[t.structure] || '固定句式'} · ${SUBJECT_LABELS[t.subject] || '通用'}
        </div>
      </div>
      <div class="template-item__actions">
        <button class="btn btn-text btn-sm" onclick="previewTemplate('${t.id}')" title="预览效果">👁️</button>
        ${editable ? `
          <button class="btn btn-text btn-sm" onclick="openTemplateEditor('${t.id}')">✏️ 编辑</button>
          <button class="btn btn-text btn-sm text-danger" onclick="deleteTemplateConfirm('${t.id}')">删除</button>
        ` : ''}
      </div>
    </div>
  `;
}

function previewTemplate(id) {
  const tpl = TemplateEngine.getTemplateById(id);
  if (!tpl) return;
  const sample = TemplateEngine.render(tpl.content, {
    studentName: '（学生姓名）',
    selectedTags: [
      { name: '专注力在稳步提升', category: 'performance' },
      { name: '逻辑清晰', category: 'ability' },
      { name: '审题可以更细心', category: 'growth' }
    ],
    goal: '本节课思维目标示例',
    subject: tpl.subject
  });
  alert(`模板「${tpl.name}」效果预览：\n\n${sample}`);
}

function openTemplateEditor(id) {
  const tpl = id ? TemplateEngine.getTemplateById(id) : null;
  // 官方模板不允许编辑（只读按钮不会触发这里，双保险）
  if (tpl && tpl.id.startsWith('off_')) {
    toast('官方模板不可编辑，可新建自定义模板');
    return;
  }

  document.getElementById('tplEditId').value = id || '';
  document.getElementById('tplEditName').value = tpl?.name || '';
  document.getElementById('tplEditSubject').value = tpl?.subject || 'general';
  document.getElementById('tplEditAudience').value = tpl?.audience || 'primary-low';
  document.getElementById('tplEditStructure').value = tpl?.structure || 'fixed';
  document.getElementById('tplEditContent').value = tpl?.content || '';

  document.getElementById('templateListView').style.display = 'none';
  document.getElementById('templateEditView').style.display = '';
  document.getElementById('templateListFooter').style.display = 'none';
  document.getElementById('templateEditFooter').style.display = '';
}

function saveTemplateEdit() {
  const id = document.getElementById('tplEditId').value;
  const tpl = {
    id: id || commentStorage.generateId(),
    name: document.getElementById('tplEditName').value.trim(),
    subject: document.getElementById('tplEditSubject').value,
    audience: document.getElementById('tplEditAudience').value,
    structure: document.getElementById('tplEditStructure').value,
    content: document.getElementById('tplEditContent').value
  };

  try {
    TemplateEngine.saveCustomTemplate(tpl);
  } catch (e) {
    toast(e.message);
    return;
  }

  toast(id ? '模板已更新' : '模板已创建');
  showTemplateList();
  initTemplateSelect();
}

function deleteTemplateConfirm(id) {
  const tpl = TemplateEngine.getTemplateById(id);
  if (!tpl) return;

  ttConfirm('删除模板', `确定删除模板「${tpl.name}」？`, {
    type: 'danger', okText: '删除', cancelText: '再想想'
  }).then(ok => {
    if (!ok) return;
    TemplateEngine.deleteCustomTemplate(id);
    renderTemplateList();
    initTemplateSelect();
    toast('模板已删除');
  });
}

// ============ 评语生成 ============

function findClassById(classId) {
  for (const schedule of commentStorage.getSchedules()) {
    const cls = schedule.classes?.find(c => c.id === classId);
    if (cls) return { schedule, cls };
  }
  return null;
}

/** 渲染「选择班级」列表：进入班级列表时默认重置为当天 */
function renderGenerateClassList() {
  // 每次进入班级列表都把考勤日期重置为当天（不持久化）
  const dateInput = document.getElementById('generateDate');
  if (dateInput) dateInput.value = todayStr();
  renderGenerateClassListForDate(dateInput ? dateInput.value : todayStr());
}

/** 按指定日期渲染班级列表（日期选择器手动切换时调用，不重置日期） */
function renderGenerateClassListForDate(filterDate) {
  generateWork = null;
  // 返回班级列表即视为结束当前评语生成任务，清除断点续生成记忆
  saveUi({ lastGenerate: null });
  document.getElementById('generateWorkStep').style.display = 'none';
  document.getElementById('generateClassStep').style.display = '';
  document.getElementById('commentPreview').style.display = 'none';
  currentComments = [];

  const dateInput = document.getElementById('generateDate');
  const chosenDate = (dateInput && dateInput.value) || filterDate || todayStr();

  const container = document.getElementById('generateClassList');
  // 仅取「所选日期当天有考勤」的班级
  const recordsOnDate = commentStorage.getAttendanceRecords({ date: chosenDate });
  const seen = new Map();
  recordsOnDate.forEach(r => {
    const key = `${r.scheduleId}::${r.classId}`;
    if (!seen.has(key)) seen.set(key, {
      scheduleId: r.scheduleId, classId: r.classId, className: r.className, date: chosenDate
    });
  });
  const classes = Array.from(seen.values())
    .sort((a, b) => (a.className || '').localeCompare(b.className || '', 'zh'));

  if (classes.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-title">${chosenDate === todayStr() ? '暂无已考勤的班级' : '该日期暂无考勤记录'}</div>
        <div class="empty-state-desc">${chosenDate === todayStr()
          ? '请先到「考勤确认」页完成班级考勤，再回来为出勤学生生成评语'
          : '请切换上方日期，选择有考勤记录的一天'}</div>
      </div>`;
    return;
  }

  container.innerHTML = `<div class="generate-class-list">` + classes.map(c => {
    const record = commentStorage.getAttendanceRecords({ scheduleId: c.scheduleId, classId: c.classId, date: chosenDate })[0];
    const statuses = record?.students || {};
    const extras = record?.extras || [];
    const presentCount = Object.values(statuses).filter(s => s === 'present' || s === 'makeup').length
      + extras.filter(e => e.status !== 'absent').length;
    return `
      <div class="generate-class-card" onclick="enterGenerateClass('${c.scheduleId}', '${c.classId}', '${chosenDate}')">
        <div class="generate-class-card__name">${escapeHtml(c.className)}</div>
        <div class="generate-class-card__meta">
          <span>📅 ${escapeHtml(chosenDate)}</span>
          <span>👥 出勤 ${presentCount} 人</span>
        </div>
        <div class="generate-class-card__action">进入生成 →</div>
      </div>`;
  }).join('') + `</div>`;
}

/**
 * 断点续生成：从上次记忆的班级/日期恢复评语生成任务。
 * 若记忆无效（班级已删除/当日无考勤），回退到班级列表。
 */
function resumeGenerate() {
  const saved = getUi('lastGenerate', null);
  if (!saved || !saved.classId) { renderGenerateClassList(); return; }

  // 校验该班级仍存在于课表中
  const found = findClassById(saved.classId);
  if (!found) { renderGenerateClassList(); return; }

  // 校验该班级当日仍有考勤记录，否则无法恢复出勤名单
  const rec = commentStorage.getAttendanceRecords({ classId: saved.classId })
    .find(r => r.date === saved.date);
  if (!rec) { renderGenerateClassList(); return; }

  // 复用进入班级逻辑重建工作态（会自动跳过已写评语的学生）
  enterGenerateClass(saved.scheduleId || null, saved.classId);

  // 若存在上次进度下标，跳转到当时所在学生
  if (generateWork && typeof saved.index === 'number' && saved.index >= 0 && saved.index < generateWork.students.length) {
    const s = generateWork.students[saved.index];
    // 若下标指向的学生已不在出勤名单（考勤有变动），保留自动定位结果
    if (s) {
      generateCurrentIndex = saved.index;
      renderGenerateStudent();
    }
  }
}

/** 进入某个班级：构建出勤学生列表，开始逐个生成 */
function enterGenerateClass(scheduleId, classId, date) {
  const found = findClassById(classId);
  if (!found) { toast('班级数据异常'); return; }
  const { cls } = found;

  // 取考勤记录：优先用指定日期，否则取最近一次
  const all = commentStorage.getAttendanceRecords({ classId });
  let record = null;
  if (date) {
    record = all.find(r => r.date === date) || null;
    if (!record) { toast('该日期无考勤记录'); return; }
  } else {
    const sorted = all.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    record = sorted[0] || null;
  }
  if (!record) { toast('该班级暂无考勤记录'); return; }

  // 出勤学生（present + makeup）
  const presentIds = Object.entries(record.students || {})
    .filter(([, st]) => st === 'present' || st === 'makeup')
    .map(([id]) => id);
  const students = (commentStorage.getActiveStudents(cls) || []).filter(s => presentIds.includes(s.id));

  // 出勤的临时学生（调课 / 补课 / 体验）一并进入评语名单
  (record.extras || []).forEach(e => {
    if (e.status !== 'absent') students.push({ id: e.id, name: e.name });
  });

  if (students.length === 0) { toast('该班级暂无出勤学生，无需生成评语'); return; }

  generateWork = {
    scheduleId: record.scheduleId || scheduleId,
    classId,
    className: cls.name,
    date: record.date,
    students
  };

  // 记住当前评语生成任务，便于刷新后断点续生成
  saveUi({ lastGenerate: { scheduleId: generateWork.scheduleId, classId, date: generateWork.date } });

  // 预载该班级当天已生成并写入历史的评语（中途退出后可继续），
  // 只保留当前出勤名单内的学生，避免考勤调整后混入已不在名单的评语
  const rosterIds = new Set(students.map(s => s.id));
  currentComments = commentStorage.getCommentRecords({ classId, date: record.date })
    .filter(r => rosterIds.has(r.studentId));

  // 定位到第一个还没写评语的学生；全部写完则从第一个开始
  const firstUndone = students.findIndex(s => !currentComments.some(c => c.studentId === s.id));
  generateCurrentIndex = firstUndone === -1 ? 0 : firstUndone;

  document.getElementById('generateClassStep').style.display = 'none';
  document.getElementById('generateWorkStep').style.display = '';
  document.getElementById('generateWorkTitle').textContent = `${cls.name} · ${record.date}`;

  renderGenerateStudent();
  renderCommentList();

  if (firstUndone === -1) {
    toast(`「${cls.name}」全部 ${students.length} 名学生的评语都已生成，可直接导出`);
  } else if (firstUndone > 0) {
    toast(`已跳过 ${firstUndone} 名写过评语的学生，从「${students[firstUndone].name}」继续`);
  }
}

/** 渲染学生进度条 + 当前学生，并重置标签 */
function renderGenerateStudent() {
  if (!generateWork) return;
  const { students } = generateWork;
  const total = students.length;

  document.getElementById('generateProgressBadge').textContent =
    `第 ${Math.min(generateCurrentIndex + 1, total)} / ${total} 个`;

  document.getElementById('generateStudentStrip').innerHTML = students.map((s, i) => {
    const done = currentComments.some(c => c.studentId === s.id);
    const state = i === generateCurrentIndex ? 'current' : (done ? 'done' : 'pending');
    return `<button class="generate-student-chip ${state}" onclick="selectGenerateStudent(${i})">
      ${done ? '✓ ' : ''}${escapeHtml(s.name)}
    </button>`;
  }).join('');

  const s = students[generateCurrentIndex];
  document.getElementById('generateCurrentStudent').innerHTML = `
    <span class="generate-current-label">当前学生</span>
    <span class="generate-current-value">${escapeHtml(s.name)}</span>
    ${currentComments.some(c => c.studentId === s.id) ? '<span class="tag tag-success">已生成</span>' : ''}`;

  resetTagSelection();
  // 同步刷新标签区每个分组的当前学生/班级/时间上下文
  renderTagSelector();

  // 保存续生成进度（班级/日期/当前学生下标），刷新后可断点续生成
  if (generateWork) {
    const cur = getUi('lastGenerate', {});
    saveUi({ lastGenerate: { ...cur, classId: generateWork.classId, date: generateWork.date, index: generateCurrentIndex } });
  }
}

/** 点击学生 chip 跳转 */
function selectGenerateStudent(index) {
  if (!generateWork) return;
  generateCurrentIndex = index;
  renderGenerateStudent();
}

/** 清空所有标签勾选 */
function resetTagSelection() {
  document.querySelectorAll('#tagSelector .checkbox-item input').forEach(cb => {
    cb.checked = false;
    cb.closest('.checkbox-item').classList.remove('checked');
  });
  updateTagCounts();
}

/** 获取兜底模板（优先下拉选中，否则按风格/学科推荐） */
function getFallbackTemplate(style, subject) {
  return TemplateEngine.getTemplateById(document.getElementById('templateSelect').value)
    || TemplateEngine.pickDefault(style, 'fixed', subject || 'general');
}

/** 切换评语风格时，自动把模板切换到该学段的默认模板 */
function syncTemplateToStyle() {
  const style = document.getElementById('generateStyleSelect').value;
  const subject = document.getElementById('generateSubjectSelect').value;
  const select = document.getElementById('templateSelect');
  const tpl = TemplateEngine.pickDefault(style, 'fixed', subject);
  if (tpl && select.querySelector(`option[value="${tpl.id}"]`)) {
    select.value = tpl.id;
  }
}

// ============ AI 生成 ============

const AI_STATUS_OK = '🤖 AI 已就绪（点击「AI 设置」可修改接口配置）';
const AI_STATUS_NONE = '⚠️ AI 尚未配置：点击「⚙️ AI 设置」填写接口与密钥，或直接使用「模板套用」';

function updateAIStatusHint() {
  const hint = document.getElementById('aiStatusHint');
  if (!hint) return;
  if (AIConfig.isConfigured()) {
    const cfg = AIConfig.getEffectiveConfig();
    const mode = cfg.usePlatformAI ? '平台默认' : '自定义';
    hint.textContent = `${AI_STATUS_OK}（${mode} · ${cfg.model}）`;
  } else {
    hint.textContent = AI_STATUS_NONE;
  }
}

/** 点击服务商后的弹窗内轻提示：2.6s 后淡出，连续点击会重新计时 */
let _providerTipTimer = null;
function showProviderTip(providerName) {
  const tip = document.getElementById('aiProviderTip');
  if (!tip) { toast(`已填入${providerName}，接下来填密钥即可`); return; }
  tip.textContent = `✓ 已填入「${providerName}」，接下来填密钥即可`;
  tip.style.display = 'block';
  // 触发一次重排，保证连续点击时淡入动画重新开始
  void tip.offsetWidth;
  tip.classList.add('ai-provider-tip--show');
  clearTimeout(_providerTipTimer);
  _providerTipTimer = setTimeout(() => {
    tip.classList.remove('ai-provider-tip--show');
    setTimeout(() => { tip.style.display = 'none'; }, 300);
  }, 2600);
}

/**
 * 模型选择器：原生 select 隐藏作状态存储（保存/测试连接等逻辑零改动），
 * 自绘面板提供搜索 + 分组 + 徽标。展开时以静态占位推开下方内容，避免被弹窗滚动区裁剪。
 */
let _modelGroups = null;      // 从 select 解析出的目录 [{label, options:[{value,label,url,desc,badges}]}]
let _pickerKbIndex = -1;      // 键盘导航当前高亮的扁平索引
let _pickerFlatList = [];     // 当前渲染的扁平选项列表（含分组信息）

function parseModelCatalog() {
  if (_modelGroups) return _modelGroups;
  const sel = document.getElementById('aiModel');
  const descOf = text => {
    const m = text.match(/（([^）]*)）/);
    return m ? m[1] : '';
  };
  const badgesOf = text => {
    const badges = [];
    if (/免费/.test(text)) badges.push(['免费', 'free']);
    if (/默认/.test(text)) badges.push(['默认', 'default']);
    if (/旗舰/.test(text)) badges.push(['旗舰', 'flagship']);
    if (/视觉|看图|多模态/.test(text)) badges.push(['视觉', 'vision']);
    if (/便宜|低价|性价比/.test(text)) badges.push(['低价', 'cheap']);
    if (/编程/.test(text)) badges.push(['编程', 'code']);
    return badges;
  };
  _modelGroups = Array.from(sel.querySelectorAll('optgroup')).map(g => ({
    label: g.label,
    options: Array.from(g.querySelectorAll('option')).map(o => ({
      value: o.value,
      label: o.textContent.trim(),
      url: o.dataset.url || '',
      desc: descOf(o.textContent),
      badges: badgesOf(o.textContent)
    }))
  }));
  return _modelGroups;
}

function syncModelTrigger() {
  const trigger = document.getElementById('aiModelTrigger');
  if (!trigger) return;
  const sel = document.getElementById('aiModel');
  const custom = document.getElementById('aiModelCustom');
  const isCustom = sel.value === '__custom__';
  const opt = sel.options[sel.selectedIndex];
  const name = isCustom ? (custom.value.trim() || '自定义模型') : sel.value;
  const desc = isCustom ? '手输模型名' : (opt ? descTextOf(opt.textContent) : '');
  trigger.innerHTML = '';
  const n = document.createElement('span');
  n.className = 'ca-model-trigger__name';
  n.textContent = name;
  trigger.appendChild(n);
  if (desc) {
    const d = document.createElement('span');
    d.className = 'ca-model-trigger__desc';
    d.textContent = desc;
    trigger.appendChild(d);
  }
}

function descTextOf(optionText) {
  const m = optionText.match(/（([^）]*)）/);
  return m ? m[1] : '';
}

function renderModelPanel(filter) {
  const list = document.getElementById('aiModelList');
  if (!list) return;
  const groups = parseModelCatalog();
  const kw = (filter || '').trim().toLowerCase();
  list.innerHTML = '';
  _pickerFlatList = [];
  _pickerKbIndex = -1;

  groups.forEach(g => {
    const opts = g.options.filter(o => {
      if (o.value === '__custom__') return false; // 自定义入口固定放面板底部
      if (!kw) return true;
      return (o.value + ' ' + o.label).toLowerCase().includes(kw);
    });
    if (opts.length === 0) return;
    const title = document.createElement('div');
    title.className = 'ca-model-group__title';
    title.textContent = g.label;
    list.appendChild(title);
    opts.forEach(o => {
      const row = document.createElement('div');
      row.className = 'ca-model-option';
      row.setAttribute('role', 'option');
      row.dataset.value = o.value;
      const name = document.createElement('span');
      name.className = 'ca-model-option__name';
      name.textContent = o.value;
      row.appendChild(name);
      if (o.desc) {
        const desc = document.createElement('span');
        desc.className = 'ca-model-option__desc';
        desc.textContent = o.desc;
        row.appendChild(desc);
      }
      o.badges.forEach(([text, cls]) => {
        const b = document.createElement('span');
        b.className = 'ca-model-badge ca-model-badge--' + cls;
        b.textContent = text;
        row.appendChild(b);
      });
      if (o.value === document.getElementById('aiModel').value) {
        const check = document.createElement('span');
        check.className = 'ca-model-option__check';
        check.textContent = '✓';
        row.appendChild(check);
        row.classList.add('ca-model-option--active');
      }
      row.addEventListener('click', () => applyModelSelection(o.value));
      list.appendChild(row);
      _pickerFlatList.push(row);
    });
  });

  // 自定义入口固定在底部
  const customRow = document.createElement('div');
  customRow.className = 'ca-model-option';
  customRow.dataset.value = '__custom__';
  const name = document.createElement('span');
  name.className = 'ca-model-option__name';
  name.textContent = '自定义模型（手输）…';
  customRow.appendChild(name);
  customRow.addEventListener('click', () => {
    applyModelSelection('__custom__');
    document.getElementById('aiModelCustom').focus();
  });
  list.appendChild(customRow);
  _pickerFlatList.push(customRow);

  if (_pickerFlatList.length === 1) {
    const empty = document.createElement('div');
    empty.className = 'ca-model-empty';
    empty.textContent = '没有匹配的模型，试试底部「自定义模型（手输）」';
    list.insertBefore(empty, customRow);
  }
}

function applyModelSelection(value) {
  const sel = document.getElementById('aiModel');
  const custom = document.getElementById('aiModelCustom');
  if (value === '__custom__') {
    sel.value = '__custom__';
    custom.style.display = '';
  } else {
    sel.value = value;
    custom.style.display = 'none';
    custom.value = '';
  }
  syncModelToBaseUrl();
  syncModelTrigger();
  closeModelPicker();
}

function openModelPicker() {
  const panel = document.getElementById('aiModelPanel');
  const trigger = document.getElementById('aiModelTrigger');
  if (!panel || panel.style.display === 'block') return;
  document.getElementById('aiModelSearch').value = '';
  renderModelPanel('');
  panel.style.display = 'block';
  trigger.classList.add('ca-model-trigger--open');
  document.getElementById('aiModelSearch').focus();
  // 面板是文档流占位（避开弹窗滚动区裁剪），展开后滚入视野
  panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function closeModelPicker() {
  const panel = document.getElementById('aiModelPanel');
  const trigger = document.getElementById('aiModelTrigger');
  if (!panel) return;
  panel.style.display = 'none';
  if (trigger) trigger.classList.remove('ca-model-trigger--open');
}

function initModelPicker() {
  const trigger = document.getElementById('aiModelTrigger');
  if (!trigger) return;
  syncModelTrigger();

  trigger.addEventListener('click', e => {
    e.stopPropagation();
    const panel = document.getElementById('aiModelPanel');
    if (panel.style.display === 'block') closeModelPicker();
    else openModelPicker();
  });

  const search = document.getElementById('aiModelSearch');
  search.addEventListener('input', () => renderModelPanel(search.value));
  // 点击搜索框别把面板关掉
  search.addEventListener('click', e => e.stopPropagation());
  document.getElementById('aiModelPanel').addEventListener('click', e => e.stopPropagation());

  search.addEventListener('keydown', e => {
    const rows = _pickerFlatList.filter(r => r.style.display !== 'none');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length === 0) return;
      _pickerKbIndex = e.key === 'ArrowDown'
        ? (_pickerKbIndex + 1) % rows.length
        : (_pickerKbIndex - 1 + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle('ca-model-option--kb', i === _pickerKbIndex));
      rows[_pickerKbIndex].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = rows[_pickerKbIndex >= 0 && _pickerKbIndex < rows.length ? _pickerKbIndex : 0];
      if (target) target.click();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeModelPicker();
      trigger.focus();
    }
  });

  // 点击面板外部关闭
  document.addEventListener('click', () => closeModelPicker());
}

/** 渲染服务商快捷按钮，点击即填入接口地址与模型名 */
function renderProviderChips() {
  const row = document.getElementById('aiProviderRow');
  if (!row) return;
  row.innerHTML = '';
  // 免费/性价比优先排前面
  const providers = (window.AI_PROVIDERS || []).slice().sort((a, b) => {
    if (a.free && !b.free) return -1;
    if (!a.free && b.free) return 1;
    return 0;
  });
  providers.forEach(p => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ai-chip' + (p.free ? ' ai-chip--free' : '');
    chip.textContent = p.free ? `${p.name} · 免费` : p.name;
    chip.title = `点击填入：${p.baseUrl}\n默认模型：${p.model}`;
    chip.addEventListener('click', () => {
      document.getElementById('aiBaseUrl').value = p.baseUrl;
      const sel = document.getElementById('aiModel');
      const custom = document.getElementById('aiModelCustom');
      const matched = Array.from(sel.options).find(o => o.value === p.model);
      if (matched) {
        sel.value = p.model;
        custom.style.display = 'none';
        custom.value = '';
      } else {
        sel.value = '__custom__';
        custom.style.display = '';
        custom.value = p.model;
      }
      // 选中态：只高亮当前选中的服务商
      row.querySelectorAll('.ai-chip--active').forEach(el => el.classList.remove('ai-chip--active'));
      chip.classList.add('ai-chip--active');
      syncModelTrigger();
      showProviderTip(p.name);
    });
    row.appendChild(chip);
  });
}

function openAIConfigModal() {
  const cfg = AIConfig.get();
  const usePlatform = cfg.usePlatformAI !== false;
  document.getElementById('aiModePlatform').checked = usePlatform;
  document.getElementById('aiModeCustom').checked = !usePlatform;

  // 自定义模式下，如果用户从未明确保存过自定义配置，则清空输入框，避免把平台默认地址/模型误填进去
  const hasSavedCustom = cfg.usePlatformAI === false;
  document.getElementById('aiBaseUrl').value = hasSavedCustom ? cfg.baseUrl : '';
  document.getElementById('aiApiKey').value = hasSavedCustom ? cfg.apiKey : '';
  // 把保存的模型名映射到 select 的 option；不在预设里则切到「自定义」
  const sel = document.getElementById('aiModel');
  const custom = document.getElementById('aiModelCustom');
  const saved = hasSavedCustom ? (cfg.model || '').trim() : '';
  if (saved) {
    const matched = Array.from(sel.options).find(o => o.value === saved);
    if (matched) {
      sel.value = saved;
      custom.style.display = 'none';
      custom.value = '';
    } else {
      sel.value = '__custom__';
      custom.style.display = '';
      custom.value = saved;
    }
  } else {
    sel.value = sel.options[0] ? sel.options[0].value : '';
    custom.style.display = 'none';
    custom.value = '';
  }
  syncModelToBaseUrl();
  syncModelTrigger();
  closeModelPicker();
  document.getElementById('aiExtraRules').value = cfg.extraRules || '';
  document.getElementById('aiSampleComment').value = cfg.sampleComment || '';
  renderProviderChips();
  updateAIPlatformInfo();
  toggleAIConfigMode();
  const result = document.getElementById('aiTestResult');
  result.style.display = 'none';
  openModal('aiConfigModal');
}

/** 切换 AI 来源时显示/隐藏自定义配置区 */
function toggleAIConfigMode() {
  const isCustom = document.getElementById('aiModeCustom').checked;
  document.getElementById('aiCustomConfigArea').style.display = isCustom ? 'block' : 'none';
  document.getElementById('aiPlatformInfo').style.display = isCustom ? 'none' : 'block';
  updateAIPlatformInfo();

  // 选中态高亮卡片边框
  const platformLabel = document.getElementById('aiModePlatformLabel');
  const customLabel = document.getElementById('aiModeCustomLabel');
  const activeBorder = '2px solid var(--color-primary, #6366f1)';
  const inactiveBorder = '1px solid var(--color-border-secondary, #ccc)';
  if (isCustom) {
    customLabel.style.border = activeBorder;
    customLabel.style.background = 'var(--color-background-secondary, #f8f8fb)';
    platformLabel.style.border = inactiveBorder;
    platformLabel.style.background = '';
  } else {
    platformLabel.style.border = activeBorder;
    platformLabel.style.background = 'var(--color-background-secondary, #f8f8fb)';
    customLabel.style.border = inactiveBorder;
    customLabel.style.background = '';
  }
}

/** 更新平台默认 AI 的可用状态提示 */
function updateAIPlatformInfo() {
  const pd = AIConfig.PLATFORM_AI_DEFAULT;
  document.getElementById('aiPlatformModel').textContent = pd.model || '—';
  const ok = !!(pd.viaProxy && pd.proxyUrl && pd.model);
  document.getElementById('aiPlatformStatusIcon').textContent = ok ? '✅' : '⚠️';
  document.getElementById('aiPlatformStatusText').textContent = ok ? '平台 AI 可用' : '平台 AI 未配置';
  document.getElementById('aiPlatformWarning').style.display = ok ? 'none' : 'inline';
}

/** select 改变时：选预设则同步 Base URL；选「自定义」则显示输入框 */
function syncModelToBaseUrl() {
  const sel = document.getElementById('aiModel');
  const custom = document.getElementById('aiModelCustom');
  const opt = sel.options[sel.selectedIndex];
  if (!opt) return;
  if (opt.value === '__custom__') {
    custom.style.display = '';
  } else {
    custom.style.display = 'none';
    if (opt.dataset.url) document.getElementById('aiBaseUrl').value = opt.dataset.url;
  }
}

/** 读取最终模型名（从 select 或 custom input） */
function readModel() {
  const sel = document.getElementById('aiModel');
  const custom = document.getElementById('aiModelCustom');
  if (sel.value === '__custom__') return custom.value.trim();
  return sel.value;
}

/** 从设置表单中收集全部字段（含要求与范文、AI 来源） */
function collectAIConfigForm() {
  return {
    usePlatformAI: document.getElementById('aiModePlatform').checked,
    baseUrl: document.getElementById('aiBaseUrl').value,
    apiKey: document.getElementById('aiApiKey').value,
    model: readModel(),
    extraRules: (document.getElementById('aiExtraRules').value || '').trim(),
    sampleComment: (document.getElementById('aiSampleComment').value || '').trim()
  };
}

/**
 * 预览最终提示词：优先用当前选中学生的真实信息，
 * 没选班级时退化为示例数据，保证随时可看
 */
function openPromptPreview() {
  let ctx;
  const wk = (typeof generateWork !== 'undefined' && generateWork) ? generateWork : null;
  const stu = wk && wk.students ? wk.students[generateCurrentIndex] : null;

  if (stu) {
    ctx = {
      studentName: stu.name,
      audience: document.getElementById('generateStyleSelect').value,
      subject: document.getElementById('generateSubjectSelect').value,
      tags: getSelectedTags(),
      goal: document.getElementById('generateGoal').value.trim()
    };
  } else {
    ctx = {
      studentName: '小明',
      audience: document.getElementById('generateStyleSelect')
        ? document.getElementById('generateStyleSelect').value : 'primary-low',
      subject: document.getElementById('generateSubjectSelect')
        ? document.getElementById('generateSubjectSelect').value : 'coding',
      tags: [{ name: '专注投入', category: 'attitude' }, { name: '速度可以再提升', category: 'growth' }],
      goal: '完成小车搭建与调试'
    };
  }

  // 用表单里当前的值预览，未保存也能立刻看到效果
  const form = collectAIConfigForm();
  ctx.extraRules = form.extraRules;
  ctx.sampleComment = form.sampleComment;

  document.getElementById('promptPreviewText').textContent = AIClient.previewCommentPrompt(ctx);
  openModal('promptPreviewModal');
}

function saveAIConfig() {
  const cfg = AIConfig.save(collectAIConfigForm());

  if (!AIConfig.isConfigured()) {
    if (cfg.usePlatformAI) {
      toast('平台默认 AI 尚未在代码里配置密钥，请联系管理员，或切换到「自定义 API」');
    } else {
      toast('请填写完整的接口地址、密钥和模型名');
    }
    return;
  }

  updateAIStatusHint();
  closeModal('aiConfigModal');
  const eff = AIConfig.getEffectiveConfig();
  const mode = eff.usePlatformAI ? '平台默认' : '自定义';
  const tail = (cfg.extraRules || cfg.sampleComment) ? '，自定义要求已生效' : '，未填自定义要求，仍用默认写法';
  toast(`AI 配置已保存（${mode} · ${eff.model}）${tail}`);
}

async function testAIConnection() {
  const result = document.getElementById('aiTestResult');
  const btn = document.getElementById('testAIConnBtn');

  // 先保存当前表单值再测试
  AIConfig.save(collectAIConfigForm());

  btn.disabled = true;
  btn.textContent = '🔌 测试中…';
  result.style.display = 'block';
  result.innerHTML = '<span class="text-muted" style="font-size:13px;">正在连接…</span>';

  try {
    const reply = await AIClient.testConnection();
    result.innerHTML = `<span class="text-success" style="font-size:13px;">✅ 连接成功${reply ? `：${escapeHtml(reply)}` : ''}</span>`;
  } catch (e) {
    result.innerHTML = `<span class="text-danger" style="font-size:13px;">❌ ${escapeHtml(e.message)}</span>`;
  } finally {
    btn.disabled = false;
    btn.textContent = '🔌 测试连接';
  }
}

/**
 * 为「当前学生」生成一条评语，完成后自动切换到下一个学生
 * @param {'ai'|'template'} mode
 */
async function generateForCurrentStudent(mode) {
  if (!generateWork) { toast('请先选择班级'); return; }

  const { scheduleId, classId, className, date, students } = generateWork;
  const student = students[generateCurrentIndex];
  if (!student) return;

  const tags = getSelectedTags();
  if (tags.length === 0) {
    toast('请至少为当前学生选择一个标签');
    return;
  }

  const style = document.getElementById('generateStyleSelect').value;
  const subject = document.getElementById('generateSubjectSelect').value;
  const goal = document.getElementById('generateGoal').value.trim();

  let content = null;
  let source = mode;
  let templateId = null;

  if (mode === 'ai') {
    if (!AIConfig.isConfigured()) {
      toast('请先完成 AI 设置（接口地址 + 密钥 + 模型名）');
      openAIConfigModal();
      return;
    }

    const aiBtn = document.getElementById('generateAIBtn');
    const originalText = aiBtn.innerHTML;
    aiBtn.disabled = true;
    aiBtn.innerHTML = '⏳ 正在生成…';

    try {
      content = await AIClient.generateComment({
        studentName: student.name,
        audience: style,
        subject,
        tags,
        goal
      });
      source = 'ai';
    } catch (e) {
      console.warn(`AI 生成失败（${student.name}）:`, e.message);
      toast(`AI 生成失败，已用模板兜底：${e.message}`);
      const fallbackTemplate = getFallbackTemplate(style, subject);
      content = TemplateEngine.render(fallbackTemplate.content, {
        studentName: student.name, selectedTags: tags, goal, subject
      });
      templateId = fallbackTemplate.id;
      source = 'template';
    } finally {
      aiBtn.disabled = false;
      aiBtn.innerHTML = originalText;
    }
  } else {
    const template = getFallbackTemplate(style, subject);
    content = TemplateEngine.render(template.content, {
      studentName: student.name, selectedTags: tags, goal, subject
    });
    templateId = template.id;
    source = 'template';
  }

  // 覆盖该学生已有评语（重新生成时替换），再追加
  currentComments = currentComments.filter(c => c.studentId !== student.id);
  currentComments.push({
    studentId: student.id,
    studentName: student.name,
    classId,
    className,
    scheduleId,
    date,
    tags: tags.map(t => ({ name: t.name, category: t.category })),
    goal,
    style,
    subject,
    source,
    templateId,
    content
  });

  renderCommentList();

  // 自动写入历史（评语生成即同步，无需手动保存）
  saveCommentToHistory(currentComments[currentComments.length - 1]);

  // 前进到下一个学生
  if (generateCurrentIndex < students.length - 1) {
    generateCurrentIndex++;
    renderGenerateStudent();
    toast(`✅ 已生成「${student.name}」的评语，已保存到历史，切换到下一个学生`);
  } else {
    renderGenerateStudent();
    toast(`🎉 已完成全部 ${students.length} 名学生的评语生成！已写入历史，可导出 Word`);
  }
}

function renderCommentList() {
  const preview = document.getElementById('commentPreview');

  if (currentComments.length === 0) {
    preview.style.display = 'none';
    return;
  }

  preview.style.display = 'block';

  document.getElementById('commentList').innerHTML = currentComments.map((c, index) => `
    <div class="comment-item">
      <div class="comment-item-header">
        <strong>${escapeHtml(c.studentName)}</strong>
        <span class="ca-flex-row" style="gap:4px;">
          <span class="tag ${c.source === 'ai' ? 'tag-success' : 'tag-primary'}" style="font-size:11px;">${c.source === 'ai' ? '🤖 AI' : '📝 模板'}</span>
          <button class="btn btn-text btn-sm" onclick="copyComment(${index})" title="复制">📋</button>
        </span>
      </div>
      <div class="comment-item-content"
        contenteditable="true"
        spellcheck="false"
        data-index="${index}"
        oninput="updateCommentInline(${index}, this)"
        onblur="commitCommentInline(${index}, this)">${escapeHtml(c.content)}</div>
    </div>
  `).join('');
}

function copyComment(index) {
  const c = currentComments[index];
  if (!c) return;
  navigator.clipboard?.writeText(c.content)
    .then(() => toast(`已复制「${c.studentName}」的评语`))
    .catch(() => toast('复制失败，请手动选择文本复制'));
}

/** 评语内联编辑：输入时同步 currentComments（不写历史，保证后续生成/导出能拿到最新内容） */
function updateCommentInline(index, el) {
  if (currentComments[index]) {
    currentComments[index].content = el.innerText.replace(/\u200B/g, '').trim();
  }
}

/** 评语内联编辑：失焦时持久化到历史（upsert） */
function commitCommentInline(index, el) {
  if (!currentComments[index]) return;
  const c = currentComments[index];
  c.content = el.innerText.replace(/\u200B/g, '').trim();
  saveCommentToHistory(c);
  // 同步回 content（去掉可能的 <br> 等浏览器插入标签）
  if (el.innerText.trim() !== c.content) el.textContent = c.content;
}

/** 把当前评语写入历史（同学生同日 upsert），同时刷新导出/历史数据源 */
function saveCommentToHistory(c) {
  const existing = commentStorage.getCommentRecords({
    studentId: c.studentId,
    date: c.date
  })[0];
  const record = existing || {
    id: commentStorage.generateId(),
    studentId: c.studentId,
    classId: c.classId,
    className: c.className,
    scheduleId: c.scheduleId,
    createdAt: new Date().toISOString()
  };
  record.studentName = c.studentName;
  record.date = c.date;
  record.tags = c.tags || [];
  record.goal = c.goal || '';
  record.style = c.style || '';
  record.subject = c.subject || 'general';
  record.source = c.source || 'template';
  record.templateId = c.templateId || null;
  record.content = c.content || '';
  commentStorage.saveCommentRecord(record);
}

/**
 * 批量编辑：统一追加文字 + 批量替换关键词（两者可选）
 */
function openBatchEdit() {
  if (currentComments.length === 0) {
    toast('请先生成评语');
    return;
  }

  document.getElementById('batchAppendText').value = '';
  document.getElementById('batchFindText').value = '';
  document.getElementById('batchReplaceText').value = '';
  openModal('batchEditModal');
}

function confirmBatchEdit() {
  if (currentComments.length === 0) return;

  const appendText = document.getElementById('batchAppendText').value.trim();
  const findText = document.getElementById('batchFindText').value.trim();
  const replaceText = document.getElementById('batchReplaceText').value;

  if (!appendText && !findText) {
    toast('请至少填写一项操作');
    return;
  }

  currentComments.forEach(c => {
    // ① 替换关键词
    if (findText) {
      c.content = c.content.split(findText).join(replaceText);
    }
    // ② 追加文字
    if (appendText) {
      c.content = c.content.trimEnd() + '\n' + appendText;
    }
  });

  renderCommentList();
  closeModal('batchEditModal');
  toast(`已批量更新 ${currentComments.length} 条评语`);
}

function exportComments() {
  if (currentComments.length === 0) {
    toast('没有可导出的评语');
    return;
  }

  // 生成 Word（.doc，HTML 格式，Word/WPS 均可直接打开）
  const dateStr = currentComments[0]?.date || todayStr();
  const className = currentComments[0]?.className || '';

  const body = currentComments.map(c => `
    <div style="margin-bottom: 18pt;">
      <p style="font-size: 12pt; font-weight: bold; margin: 0 0 4pt;">
        ${escapeHtml(c.studentName)}
        <span style="font-weight: normal; font-size: 9pt; color: #888;">（${escapeHtml((c.tags || []).map(t => t.name).join('、'))}）</span>
      </p>
      ${String(c.content).split('\n').map(line =>
        `<p style="font-size: 11pt; line-height: 1.8; margin: 0 0 2pt;">${escapeHtml(line)}</p>`
      ).join('')}
    </div>
  `).join('');

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
  <meta charset="utf-8">
  <title>课后评语 ${escapeHtml(className)} ${dateStr}</title>
  <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->
  <style>
    body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; margin: 48pt; }
    h1 { font-size: 16pt; text-align: center; margin-bottom: 4pt; }
    .meta { text-align: center; color: #666; font-size: 10pt; margin-bottom: 24pt; }
  </style>
</head>
<body>
  <h1>课后评语</h1>
  <p class="meta">${escapeHtml(className)} · ${dateStr} · 共 ${currentComments.length} 名学生</p>
  ${body}
</body>
</html>`;

  downloadBlob(html, `课后评语_${escapeSafe(className)}_${dateStr}.doc`, 'application/msword');
  toast(`已导出 Word（${currentComments.length} 条评语）`);
}

/**
 * 导出历史评语记录查看弹窗
 */
function openHistoryModal() {
  renderHistoryList();
  openModal('historyModal');
}

function renderHistoryList(preFiltered) {
  let records = preFiltered;
  if (!records) {
    records = [...commentStorage.getCommentRecords()]
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  }
  const className = document.getElementById('historyClassFilter').value;
  if (className) records = records.filter(r => r.className === className);
  records = records.slice(0, 200);

  document.getElementById('historyCountHint').textContent = `共 ${records.length} 条`;

  const list = document.getElementById('historyList');
  if (records.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📚</div>
        <div class="empty-state-title">暂无已生成的评语</div>
        <div class="empty-state-desc">在「评语生成」页为出勤学生生成评语后，会自动保存在这里</div>
      </div>
    `;
    return;
  }

  list.innerHTML = records.map(r => `
    <div class="comment-item" data-record-id="${r.id}">
      <div class="comment-item-header">
        <strong>${escapeHtml(r.studentName)}</strong>
        <span class="ca-flex-row" style="gap: 4px;">
          <span class="tag ${r.source === 'ai' ? 'tag-success' : 'tag-primary'}" style="font-size: 11px;">${r.source === 'ai' ? '🤖 AI' : '📝 模板'}</span>
          <span class="tag" style="font-size: 11px;">${escapeHtml(r.date || '')}</span>
          <button class="btn btn-text btn-sm" onclick="deleteHistoryRecord('${r.id}', '${escapeHtml(r.studentName)}')" title="删除">🗑️</button>
        </span>
      </div>
      <div class="text-muted" style="font-size: 12px; margin-bottom: 6px;">${escapeHtml(r.className || '')}</div>
      <div class="comment-item-content">${escapeHtml(r.content)}</div>
    </div>
  `).join('');
}

/** 删除单条历史评语 */
async function deleteHistoryRecord(id, studentName) {
  if (!id) return;
  const ok = await ttConfirm('删除评语', `确定删除「${studentName}」的评语？此操作不可恢复。`, {
    type: 'danger', okText: '删除', cancelText: '再想想'
  });
  if (!ok) return;
  commentStorage.deleteCommentRecord(id);
  renderHistoryList();
  toast('已删除');
}

// ============ 统计报表 ============

/** 把 Date 格式化为本地 yyyy-mm-dd（避免 toISOString 东八区偏移） */
function fmtYMD(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** 获取最新一条有考勤/评语记录的日期；没有记录时返回今天 */
function getLatestRecordDate() {
  const attendanceDates = (commentStorage.data.attendance?.records || []).map(r => r.date).filter(Boolean);
  const commentDates = (commentStorage.data.comments?.records || []).map(r => r.date).filter(Boolean);
  const all = [...attendanceDates, ...commentDates];
  if (all.length === 0) return todayStr();
  return all.sort().pop();
}

/** 根据当前选择计算统计日期范围，返回 { dateFrom, dateTo, label }；自定义区间无效时返回 null */
function getReportRange() {
  const reportType = document.getElementById('reportTypeSelect').value;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const latestDate = new Date(getLatestRecordDate() + 'T00:00:00');

  if (reportType === 'week') {
    // 本周：从本周一到现在，结束点取最新有数据的那天，但绝不跨周
    const dayOfWeek = today.getDay() || 7;
    const monday = new Date(today);
    monday.setDate(today.getDate() - dayOfWeek + 1);
    // 仅当最新数据落在本周（>= 周一）才用它做终点，否则回退到今天（仍在本周内）
    let end = latestDate >= monday ? latestDate : today;
    if (end > today) end = today; // 健壮性：未来日期记录也不允许跨出本周
    return { dateFrom: fmtYMD(monday), dateTo: fmtYMD(end), label: '周汇总' };
  }

  if (reportType === 'month') {
    // 本月：从本月1号到现在，结束点取最新有数据的那天，但绝不跨月
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const sameMonth = latestDate.getFullYear() === today.getFullYear() && latestDate.getMonth() === today.getMonth();
    let end = sameMonth ? latestDate : today;
    if (end > today) end = today; // 健壮性：未来日期记录也不允许跨出本月
    return { dateFrom: fmtYMD(first), dateTo: fmtYMD(end), label: '月汇总' };
  }

  // 自定义区间
  const from = document.getElementById('reportDateFrom').value;
  const to = document.getElementById('reportDateTo').value;
  if (!from || !to) { toast('请选择起止日期'); return null; }
  if (from > to) { toast('开始日期不能晚于结束日期'); return null; }
  return { dateFrom: from, dateTo: to, label: `${from} 至 ${to}` };
}

/** 切换报表类型时显示/隐藏自定义日期选择器 */
function onReportTypeChange() {
  const reportType = document.getElementById('reportTypeSelect').value;
  const isCustom = reportType === 'custom';
  const rangeEl = document.getElementById('reportCustomRange');
  rangeEl.style.display = isCustom ? 'inline-flex' : 'none';
  if (isCustom) {
    // 每次切换到自定义范围都清空，强制重新选择
    document.getElementById('reportDateFrom').value = '';
    document.getElementById('reportDateTo').value = '';
  }
  // 记住上次的报表类型，重开页面后自动恢复
  saveUi({ lastReportType: reportType });
  loadStatistics();
}

function loadStatistics() {
  const range = getReportRange();
  if (!range) return;

  const stats = commentStorage.getStatistics(range.dateFrom, range.dateTo);

  // 汇总卡片
  const sum = key => stats.reduce((s, x) => s + x[key], 0);
  const totalPresent = sum('present'), totalAbsent = sum('absent'), totalMakeup = sum('makeup');
  const totalAll = totalPresent + totalAbsent + totalMakeup;

  document.getElementById('statPresent').textContent = totalPresent;
  document.getElementById('statAbsent').textContent = totalAbsent;
  document.getElementById('statMakeup').textContent = totalMakeup;
  document.getElementById('statExtras').textContent = sum('adjust') + sum('extraMakeup') + sum('trial');
  document.getElementById('statRate').textContent = totalAll > 0
    ? Math.round((totalPresent + totalMakeup) / totalAll * 100) + '%'
    : '—';
  document.getElementById('statComments').textContent = sum('commentCount');

  // 明细表格
  const tbody = document.getElementById('reportTableBody');
  const emptyState = document.getElementById('reportEmpty');

  if (stats.length === 0) {
    tbody.innerHTML = '';
    emptyState.style.display = 'block';
    document.getElementById('reportTable').style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  document.getElementById('reportTable').style.display = '';

  const kindCell = n => n > 0 ? n : '<span class="text-muted">-</span>';
  tbody.innerHTML = stats.map(s => `
    <tr>
      <td data-label="班级">${escapeHtml(s.className)}</td>
      <td data-label="上课次数">${s.sessions}</td>
      <td data-label="出勤" class="text-success">${s.present}</td>
      <td data-label="请假" class="text-danger">${s.absent}</td>
      <td data-label="已销假" style="color: var(--warning-color, #f39c12);">${s.makeup}</td>
      <td data-label="调课">${kindCell(s.adjust)}</td>
      <td data-label="补课">${kindCell(s.extraMakeup)}</td>
      <td data-label="体验">${kindCell(s.trial)}</td>
      <td data-label="出勤率">${s.rate === null ? '—' : s.rate + '%'}</td>
      <td data-label="评语数">${s.commentCount}</td>
    </tr>
  `).join('');
}

function exportReport() {
  const range = getReportRange();
  if (!range) return;

  const stats = commentStorage.getStatistics(range.dateFrom, range.dateTo);
  if (stats.length === 0) {
    toast('暂无统计数据可导出');
    return;
  }

  const sum = key => stats.reduce((s, x) => s + x[key], 0);
  const header = ['班级', '上课次数', '出勤', '请假', '已销假', '调课', '补课', '体验', '出勤率', '评语数'];
  const rows = stats.map(s => [
    s.className, s.sessions, s.present, s.absent, s.makeup,
    s.adjust, s.extraMakeup, s.trial,
    s.rate === null ? '—' : s.rate + '%',
    s.commentCount
  ]);
  const totalAll = sum('present') + sum('absent') + sum('makeup');
  rows.push([
    '合计', sum('sessions'), sum('present'), sum('absent'), sum('makeup'),
    sum('adjust'), sum('extraMakeup'), sum('trial'),
    totalAll > 0 ? Math.round((sum('present') + sum('makeup')) / totalAll * 100) + '%' : '—',
    sum('commentCount')
  ]);

  // 优先导出 Excel（页面已加载 xlsx 库）；不可用时回退 txt
  if (window.XLSX) {
    const ws = XLSX.utils.aoa_to_sheet([
      [`课后评语助手 · 考勤统计（${range.label}）`],
      [`统计范围：${range.dateFrom} 至 ${range.dateTo}`],
      [],
      header,
      ...rows
    ]);
    ws['!cols'] = [{ wch: 22 }, ...header.slice(1).map(() => ({ wch: 9 }))];
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: header.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: header.length - 1 } }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '考勤统计');
    XLSX.writeFile(wb, `考勤统计_${range.dateFrom}_${range.dateTo}.xlsx`);
    toast('Excel 报表已导出');
    return;
  }

  let text = `课后评语助手 · 考勤统计（${range.label}）\n`;
  text += `统计范围：${range.dateFrom} 至 ${range.dateTo}\n`;
  text += '='.repeat(40) + '\n\n';
  text += header.join('\t') + '\n';
  rows.forEach(r => { text += r.join('\t') + '\n'; });
  downloadText(text, `考勤统计_${range.dateFrom}_${range.dateTo}.txt`);
}

// ============ 统计明细弹窗 ============

const STAT_META = {
  present:  { title: '出勤明细',   icon: '✅', color: 'var(--success-color, #27ae60)' },
  absent:   { title: '请假明细',   icon: '❌', color: 'var(--danger-color, #e74c3c)' },
  makeup:   { title: '已销假明细', icon: '🔄', color: 'var(--warning-color, #f39c12)' },
  extras:   { title: '临时学生明细', icon: '✨', color: '#7c3aed' },
  comments: { title: '已写评语明细', icon: '📝', color: 'var(--primary-color, #2D7A7E)' }
};

/** 构建学生ID → 姓名的查找表（跨所有课表的所有班级） */
function buildStudentLookup() {
  const lookup = {};
  commentStorage.getSchedules().forEach(sch => {
    (sch.classes || []).forEach(cls => {
      (cls.students || []).forEach(stu => {
        lookup[stu.id] = { name: stu.name, className: cls.name };
      });
    });
  });
  return lookup;
}

function showStatDetail(statType) {
  const range = getReportRange();
  if (!range) return;

  const meta = STAT_META[statType];
  if (!meta) return;

  const lookup = buildStudentLookup();
  const records = commentStorage.getAttendanceRecords({ dateFrom: range.dateFrom, dateTo: range.dateTo });
  const rows = [];

  if (statType === 'comments') {
    const comments = commentStorage.getCommentRecords({ dateFrom: range.dateFrom, dateTo: range.dateTo });
    comments.forEach(c => {
      rows.push({
        className: c.className || '未知班级',
        studentName: c.studentName || lookup[c.studentId]?.name || '未知学生',
        date: c.date,
        extra: c.content ? c.content.slice(0, 60) + (c.content.length > 60 ? '…' : '') : ''
      });
    });
  } else if (statType === 'extras') {
    records.forEach(rec => {
      (rec.extras || []).forEach(e => {
        if (e.status === 'absent') return;
        const kindLabel = EXTRA_KIND_META[e.kind]?.label || e.kind;
        rows.push({
          className: rec.className || '未知班级',
          studentName: e.name,
          date: rec.date,
          extra: kindLabel
        });
      });
    });
  } else {
    const statusMap = { present: 'present', absent: 'absent', makeup: 'makeup' };
    const targetStatus = statusMap[statType];
    records.forEach(rec => {
      Object.entries(rec.students || {}).forEach(([stuId, status]) => {
        if (status !== targetStatus) return;
        const name = lookup[stuId]?.name || '未知学生';
        const reason = rec.reasons?.[stuId] || '';
        rows.push({
          className: rec.className || '未知班级',
          studentName: name,
          date: rec.date,
          extra: reason
        });
      });
      // 请假明细也包含请假的临时学生
      if (statType === 'absent') {
        (rec.extras || []).forEach(e => {
          if (e.status !== 'absent') return;
          const kindLabel = EXTRA_KIND_META[e.kind]?.label || e.kind;
          rows.push({
            className: rec.className || '未知班级',
            studentName: e.name,
            date: rec.date,
            extra: (e.reason || '') + (kindLabel ? `（${kindLabel}）` : '')
          });
        });
      }
    });
  }

  // 按日期排序
  rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  renderStatDetailModal(meta, range, rows);
}

function renderStatDetailModal(meta, range, rows) {
  document.getElementById('statDetailTitle').innerHTML =
    `${meta.icon} ${meta.title} <span style="font-size:13px; font-weight:400; color:var(--text-secondary, #999); margin-left:8px;">（${range.label}：${range.dateFrom} ~ ${range.dateTo}）</span>`;

  const body = document.getElementById('statDetailBody');

  if (rows.length === 0) {
    body.innerHTML = `<div class="empty-state"><div class="empty-state-icon">${meta.icon}</div><div class="empty-state-title">暂无数据</div></div>`;
    openModal('statDetailModal');
    return;
  }

  // 按班级分组
  const groups = {};
  rows.forEach(r => {
    if (!groups[r.className]) groups[r.className] = [];
    groups[r.className].push(r);
  });

  const groupHtml = Object.entries(groups).map(([className, items]) => {
    const itemHtml = items.map(r => {
      const extraTag = r.extra ? `<span style="color:var(--text-muted, #999); font-size:12px;">${escapeHtml(r.extra)}</span>` : '';
      return `<div style="display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid var(--border-color, #eee);">
        <span style="min-width:70px; color:var(--text-muted, #999); font-size:12px;">${escapeHtml(r.date || '')}</span>
        <span style="font-weight:500;">${escapeHtml(r.studentName)}</span>
        ${extraTag}
      </div>`;
    }).join('');

    return `<div style="margin-bottom:16px;">
      <div style="font-weight:600; font-size:13px; color:var(--text-secondary, #555); margin-bottom:4px; padding-bottom:4px; border-bottom:2px solid ${meta.color};">
        ${escapeHtml(className)} <span style="font-weight:400; color:var(--text-muted, #999);">（${items.length} 人次）</span>
      </div>
      ${itemHtml}
    </div>`;
  }).join('');

  body.innerHTML = `<div style="margin-bottom:12px; font-size:13px; color:var(--text-muted, #999);">共 ${rows.length} 人次</div>${groupHtml}`;
  openModal('statDetailModal');
}

// ============ 演示数据 ============

/**
 * 演示课表策略：
 * - 未登录 + 本地无课表 → 加载演示课表（供游客浏览功能）
 * - 已登录 → 静默移除演示课表，登录用户只看到自己的真实课表
 */
function loadDemoData() {
  const schedules = commentStorage.getSchedules();

  if (commentAuth.isAuthenticated()) {
    const demo = schedules.find(s => s.id === 'demo_schedule');
    if (demo) {
      commentStorage.deleteSchedule('demo_schedule');
      if (currentSchedule && currentSchedule.id === 'demo_schedule') {
        currentSchedule = null; // loadScheduleList 会自动补选第一个真实课表
      }
      loadScheduleList();
      updateSelectOptions();
    }
    return;
  }

  if (schedules.length > 0) return;

  const demoSchedule = {
    id: 'demo_schedule',
    name: '示例课表（虚构数据，登录后自动隐藏）',
    createdAt: new Date().toISOString(),
    classes: [
      {
        id: 'test_class_1',
        name: '少儿英语启蒙班',
        dayOfWeek: 6,
        startTime: '08:00',
        endTime: '10:00',
        students: [
          { id: 't1_1', name: '学生01', status: 'normal' },
          { id: 't1_2', name: '学生02', status: 'normal' },
          { id: 't1_3', name: '学生03', status: 'normal' },
          { id: 't1_4', name: '学生04', status: 'normal' },
          { id: 't1_5', name: '学生05', status: 'normal' },
          { id: 't1_6', name: '学生06', status: 'normal' },
          { id: 't1_7', name: '学生07', status: 'normal' },
          { id: 't1_8', name: '学生08', status: 'normal' },
          { id: 't1_9', name: '学生09', status: 'normal' },
          { id: 't1_10', name: '学生10', status: 'normal' }
        ]
      },
      {
        id: 'test_class_2',
        name: '硬笔书法班',
        dayOfWeek: 7,
        startTime: '08:00',
        endTime: '10:00',
        students: [
          { id: 't2_1', name: '学生11', status: 'normal' },
          { id: 't2_2', name: '学生12', status: 'normal' },
          { id: 't2_3', name: '学生13', status: 'normal' },
          { id: 't2_4', name: '学生14', status: 'normal' },
          { id: 't2_5', name: '学生15', status: 'normal' },
          { id: 't2_6', name: '学生16', status: 'normal' },
          { id: 't2_7', name: '学生17', status: 'normal' },
          { id: 't2_8', name: '学生18', status: 'normal' }
        ]
      },
      {
        id: 'test_class_3',
        name: '三年级数学A班',
        dayOfWeek: 6,
        startTime: '10:10',
        endTime: '12:10',
        students: [
          { id: 't3_1', name: '学生19', status: 'normal' },
          { id: 't3_2', name: '学生20', status: 'normal' },
          { id: 't3_3', name: '学生21', status: 'normal' },
          { id: 't3_4', name: '学生22', status: 'normal' },
          { id: 't3_5', name: '学生23', status: 'normal' },
          { id: 't3_6', name: '学生24', status: 'normal' },
          { id: 't3_7', name: '学生25', status: 'normal' },
          { id: 't3_8', name: '学生26', status: 'normal' }
        ]
      },
      {
        id: 'test_class_4',
        name: '初二物理班',
        dayOfWeek: 7,
        startTime: '10:10',
        endTime: '12:10',
        students: [
          { id: 't4_1', name: '学生27', status: 'normal' },
          { id: 't4_2', name: '学生28', status: 'normal' },
          { id: 't4_3', name: '学生29', status: 'normal' },
          { id: 't4_4', name: '学生30', status: 'normal' },
          { id: 't4_5', name: '学生31', status: 'normal' },
          { id: 't4_6', name: '学生32', status: 'normal' },
          { id: 't4_7', name: '学生33', status: 'normal' },
          { id: 't4_8', name: '学生34', status: 'normal' }
        ]
      },
      {
        id: 'test_class_5',
        name: '五年级语文班',
        dayOfWeek: 6,
        startTime: '14:00',
        endTime: '16:00',
        students: [
          { id: 't5_1', name: '学生35', status: 'normal' },
          { id: 't5_2', name: '学生36', status: 'normal' },
          { id: 't5_3', name: '学生37', status: 'normal' },
          { id: 't5_4', name: '学生38', status: 'normal' },
          { id: 't5_5', name: '学生39', status: 'normal' },
          { id: 't5_6', name: '学生40', status: 'normal' },
          { id: 't5_7', name: '学生41', status: 'normal' },
          { id: 't5_8', name: '学生42', status: 'normal' },
          { id: 't5_9', name: '学生43', status: 'normal' }
        ]
      },
      {
        id: 'test_class_6',
        name: '少儿编程班',
        dayOfWeek: 7,
        startTime: '14:00',
        endTime: '16:00',
        students: [
          { id: 't6_1', name: '学生44', status: 'normal' },
          { id: 't6_2', name: '学生45', status: 'normal' },
          { id: 't6_3', name: '学生46', status: 'normal' },
          { id: 't6_4', name: '学生47', status: 'normal' },
          { id: 't6_5', name: '学生48', status: 'normal' },
          { id: 't6_6', name: '学生49', status: 'normal' },
          { id: 't6_7', name: '学生50', status: 'normal' },
          { id: 't6_8', name: '学生51', status: 'normal' }
        ]
      },
      {
        id: 'test_class_7',
        name: '奥数思维班',
        dayOfWeek: 5,
        startTime: '16:10',
        endTime: '18:10',
        students: [
          { id: 't7_1', name: '学生52', status: 'normal' },
          { id: 't7_2', name: '学生53', status: 'normal' },
          { id: 't7_3', name: '学生54', status: 'normal' },
          { id: 't7_4', name: '学生55', status: 'normal' },
          { id: 't7_5', name: '学生56', status: 'normal' },
          { id: 't7_6', name: '学生57', status: 'normal' },
          { id: 't7_7', name: '学生58', status: 'normal' },
          { id: 't7_8', name: '学生59', status: 'normal' },
          { id: 't7_9', name: '学生60', status: 'normal' },
          { id: 't7_10', name: '学生61', status: 'normal' }
        ]
      },
      {
        id: 'test_class_8',
        name: '钢琴小班',
        dayOfWeek: 7,
        startTime: '16:10',
        endTime: '18:10',
        students: [
          { id: 't8_1', name: '学生62', status: 'normal' },
          { id: 't8_2', name: '学生63', status: 'normal' },
          { id: 't8_3', name: '学生64', status: 'normal' },
          { id: 't8_4', name: '学生65', status: 'normal' },
          { id: 't8_5', name: '学生66', status: 'normal' },
          { id: 't8_6', name: '学生67', status: 'normal' }
        ]
      },
      {
        id: 'test_class_9',
        name: '初中英语班',
        dayOfWeek: 3,
        startTime: '19:00',
        endTime: '21:00',
        students: [
          { id: 't9_1', name: '学生68', status: 'normal' },
          { id: 't9_2', name: '学生69', status: 'normal' },
          { id: 't9_3', name: '学生70', status: 'normal' },
          { id: 't9_4', name: '学生71', status: 'normal' },
          { id: 't9_5', name: '学生72', status: 'normal' },
          { id: 't9_6', name: '学生73', status: 'normal' },
          { id: 't9_7', name: '学生74', status: 'normal' },
          { id: 't9_8', name: '学生75', status: 'normal' },
          { id: 't9_9', name: '学生76', status: 'normal' },
          { id: 't9_10', name: '学生49', status: 'normal' }
        ]
      },
      {
        id: 'test_class_10',
        name: '高中化学班',
        dayOfWeek: 5,
        startTime: '19:00',
        endTime: '21:00',
        students: [
          { id: 't10_1', name: '学生55', status: 'normal' },
          { id: 't10_2', name: '学生77', status: 'normal' },
          { id: 't10_3', name: '学生78', status: 'normal' },
          { id: 't10_4', name: '学生79', status: 'normal' },
          { id: 't10_5', name: '学生80', status: 'normal' },
          { id: 't10_6', name: '学生81', status: 'normal' },
          { id: 't10_7', name: '学生82', status: 'normal' }
        ]
      },
      {
        id: 'test_class_11',
        name: '成人英语口语班',
        dayOfWeek: 7,
        startTime: '19:00',
        endTime: '21:00',
        students: [
          { id: 't11_1', name: '学生69', status: 'normal' },
          { id: 't11_2', name: '学生83', status: 'normal' },
          { id: 't11_3', name: '学生84', status: 'normal' },
          { id: 't11_4', name: '学生85', status: 'normal' },
          { id: 't11_5', name: '学生86', status: 'normal' },
          { id: 't11_6', name: '学生87', status: 'normal' },
          { id: 't11_7', name: '学生88', status: 'normal' },
          { id: 't11_8', name: '学生89', status: 'normal' },
          { id: 't11_9', name: '学生90', status: 'normal' }
        ]
      }
    ]
  };

  commentStorage.saveSchedule(demoSchedule);
  loadScheduleList();
}

// ============ 模态框 ============
// 项目 css/style.css 约定：.modal-overlay 默认 display:none，加 .show 类显示

function openModal(modalId) {
  document.getElementById(modalId).classList.add('show');
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('show');
}

/**
 * 通用输入弹窗（替代浏览器原生 prompt，居中对齐显示）
 * opts: { title, placeholder, defaultValue, okText, hint, onConfirm }
 * onConfirm(value) —— value 为去除首尾空格后的文本，点击取消/Esc/遮罩时不触发
 */
function openTextPrompt(opts = {}) {
  const modal = document.getElementById('textPromptModal');
  if (!modal) return;
  const titleEl = document.getElementById('textPromptTitle');
  const input = document.getElementById('textPromptInput');
  const okBtn = document.getElementById('textPromptOk');
  const cancelBtn = document.getElementById('textPromptCancel');
  const closeBtn = document.getElementById('textPromptClose');
  const hintEl = document.getElementById('textPromptHint');

  titleEl.textContent = opts.title || '请输入';
  input.placeholder = opts.placeholder || '';
  input.value = opts.defaultValue || '';
  okBtn.textContent = opts.okText || '确定';
  if (opts.hint) {
    hintEl.textContent = opts.hint;
    hintEl.style.display = '';
  } else {
    hintEl.style.display = 'none';
  }

  let done = false;
  function cleanup() {
    if (done) return;
    done = true;
    okBtn.removeEventListener('click', onSubmit);
    cancelBtn.removeEventListener('click', onCancel);
    closeBtn.removeEventListener('click', onCancel);
    input.removeEventListener('keydown', onKey);
    modal.removeEventListener('click', onOverlay);
    document.removeEventListener('keydown', onDocKey);
  }
  function onSubmit() {
    const v = input.value.trim();
    if (!v) {
      input.focus();
      return;
    }
    const cb = opts.onConfirm;
    cleanup();
    closeModal('textPromptModal');
    if (cb) cb(v);
  }
  function onCancel() {
    cleanup();
    closeModal('textPromptModal');
  }
  function onOverlay(e) {
    if (e.target === modal) onCancel();
  }
  function onKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      onSubmit();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  }
  // 打开时若无焦点，则聚焦输入框并全选默认值；Enter/Esc 即时生效
  function onDocKey(e) {
    if (e.key === 'Escape') onCancel();
  }

  okBtn.addEventListener('click', onSubmit);
  cancelBtn.addEventListener('click', onCancel);
  closeBtn.addEventListener('click', onCancel);
  input.addEventListener('keydown', onKey);
  modal.addEventListener('click', onOverlay);
  document.addEventListener('keydown', onDocKey);

  openModal('textPromptModal');
  setTimeout(() => {
    input.focus();
    if (input.value) input.select();
  }, 60);
}

// 点击遮罩关闭（排除项目接管的 feedbackModal，它由 app.js 用 inline style 控制）
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  if (overlay.id === 'feedbackModal') return;
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.classList.remove('show');
    }
  });
});

// ============ 工具函数 ============

function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg) {
  if (typeof ttToast === 'function') {
    ttToast(msg, 'info');
  } else {
    alert(msg);
  }
}

/**
 * 存储层告警接入：把 storage.js 的容量/失败事件翻译成用户可见的提示。
 * 必须在页面初始化时调用一次（见文件末尾 initStorageAlerts）。
 */
function initStorageAlerts() {
  // 容量水位：超阈值提醒导出备份（评语不上云，不清迟早撞 5MB 上限）
  commentStorage.onQuotaWarning = (level, mb) => {
    if (level === 'danger') {
      if (typeof ttToast === 'function') {
        ttToast(`⚠️ 本地数据已占用约 ${mb}MB，接近浏览器上限，请尽快导出备份并清理旧评语`, 'error', 5000);
      }
    } else {
      if (typeof ttToast === 'function') {
        ttToast(`💾 本地数据已占用约 ${mb}MB，建议导出备份以防丢失`, 'warn', 4000);
      }
    }
  };

  // 保存失败：绝不能静默吞掉——数据没落盘，必须醒目告知
  commentStorage.onSaveFailed = () => {
    if (typeof ttToast === 'function') {
      ttToast('❌ 数据保存失败！可能是浏览器存储空间不足，请立即导出备份，切勿继续操作以免丢失', 'error', 6000);
    } else {
      alert('数据保存失败！浏览器存储空间可能不足，请导出备份。');
    }
  };
}

function downloadText(text, filename) {
  downloadBlob(text, filename, 'text/plain;charset=utf-8');
}

function downloadBlob(content, filename, mimeType) {
  const blob = content instanceof Blob ? content : new Blob(['\ufeff' + content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 文件名安全化：去除 Windows 非法字符
 */
function escapeSafe(name) {
  return String(name || '').replace(/[\\/:*?"<>|]/g, '').trim();
}
