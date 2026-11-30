/**
 * 课后评语助手 - 班级明细 / 学生管理 / 调课
 * 
 * 功能：
 * 1. 班级展开面板：展示学生 chips，单个学生添加/重命名/删除
 * 2. 体验生标记：status normal ↔ trial，徽章显示
 * 3. 批量粘贴导入学生（支持换行/逗号/顿号分隔）
 * 4. 调课：修改班级时间，写入 adjustments 历史记录
 * 
 * 依赖：commentStorage（storage.js）、页面全局函数 refreshScheduleUI/toast（app.js）
 */

const ClassManager = (function () {

  let expandedClassId = null;   // 当前展开的学生面板班级

  // ============================================================
  // 名单编辑器工厂（列表模式 + 文本模式，样式与座位表生成器一致）
  // prefix: 'bulk'（批量导入弹窗）| 'class'（添加/编辑班级弹窗）
  // 约定元素 ID：{prefix}ListContainer / {prefix}ListMode / {prefix}TextMode
  //            {prefix}Textarea / {prefix}ModeBtn / {prefix}AddRowBtn
  //            {prefix}ClearBtn / {prefix}CountHint
  // ============================================================

  function createNameEditor(prefix) {
    const el = id => document.getElementById(prefix + id);
    const listContainer = el('ListContainer');
    const listMode = el('ListMode');
    const textMode = el('TextMode');
    const textarea = el('Textarea');
    const switchBtn = el('ModeBtn');
    const addBtn = el('AddRowBtn');
    const clearBtn = el('ClearBtn');
    const countHint = el('CountHint');

    let mode = 'list';            // 'list' | 'text'
    let lastListStudents = [];    // 切到文本模式前缓存（姓名+id），切回时按序匹配回填

    /**
     * 按「姓名 + 出现次序」匹配旧名单中未占用的同名 id（重名学生不丢身份）
     */
    function matchIdsByNamesAndOrder(names, oldStudents) {
      const buckets = new Map();
      for (const s of oldStudents) {
        if (!buckets.has(s.name)) buckets.set(s.name, []);
        buckets.get(s.name).push(s.id);
      }
      return names.map(name => {
        const queue = buckets.get(name);
        if (queue && queue.length) return { name, id: queue.shift() };
        return { name, id: '' };
      });
    }

    function setMode(m) {
      mode = m;
      if (m === 'text') {
        listMode.style.display = 'none';
        textMode.style.display = '';
        switchBtn.textContent = '🧾 列表模式';
        lastListStudents = collectStudents();
        textarea.value = lastListStudents.map(s => s.name).join('\n');
      } else {
        textMode.style.display = 'none';
        listMode.style.display = '';
        switchBtn.textContent = '📝 文本模式';
        const names = textarea.value.split(/[\r\n,，、;；\t]+/).map(s => s.trim()).filter(Boolean);
        renderNamesList(matchIdsByNamesAndOrder(names, lastListStudents));
      }
      updateCount();
    }

    function renderNamesList(students) {
      listContainer.innerHTML = '';
      const arr = students && students.length ? students : [{ name: '', id: '', status: 'normal' }];
      arr.forEach(s => addNameRow(s.name, s.id, s.status));
      updateCount();
    }

    function addNameRow(name = '', id = '', status = 'normal') {
      const row = document.createElement('div');
      row.className = 'names-row';

      const num = document.createElement('div');
      num.className = 'names-row-num';
      num.textContent = listContainer.children.length + 1;

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'names-row-input';
      input.placeholder = '请输入学生姓名';
      input.value = name || '';
      if (id) input.dataset.id = id;   // 保存时追踪学生身份（重名不丢）
      input.addEventListener('input', updateCount);

      // 身份选择：正式生 / 体验生
      const typeSel = document.createElement('select');
      typeSel.className = 'names-row-type';
      typeSel.title = '学生身份';
      typeSel.innerHTML = '<option value="normal">正式生</option><option value="trial">体验生</option>';
      typeSel.value = status === 'trial' ? 'trial' : 'normal';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'names-row-del';
      delBtn.title = '删除此行';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', () => {
        row.remove();
        Array.from(listContainer.children).forEach((r, i) => {
          const n = r.querySelector('.names-row-num');
          if (n) n.textContent = i + 1;
        });
        updateCount();
      });

      row.appendChild(num);
      row.appendChild(input);
      row.appendChild(typeSel);
      row.appendChild(delBtn);
      listContainer.appendChild(row);
      return row;
    }

    /** 收集当前内容 → [{name, id?, status}]（文本模式统一默认正式生） */
    function collectStudents() {
      if (mode === 'list') {
        return Array.from(listContainer.querySelectorAll('.names-row')).map(row => {
          const input = row.querySelector('.names-row-input');
          const sel = row.querySelector('.names-row-type');
          return {
            name: input.value.trim(),
            id: input.dataset.id || '',
            status: sel ? sel.value : 'normal'
          };
        }).filter(s => s.name);
      }
      return textarea.value.split(/[\r\n,，、;；\t]+/)
        .map(s => s.trim())
        .filter(Boolean)
        .map(name => ({ name, id: '', status: 'normal' }));
    }

    function updateCount() {
      if (!countHint) return;
      const n = collectStudents().length;
      countHint.textContent = `共 ${n} 人`;
    }

    // 事件绑定
    switchBtn.addEventListener('click', () => setMode(mode === 'list' ? 'text' : 'list'));
    clearBtn.addEventListener('click', () => {
      lastListStudents = [];
      textarea.value = '';
      renderNamesList([]);
    });
    addBtn.addEventListener('click', () => {
      const row = addNameRow('', '');
      updateCount();
      const inp = row.querySelector('.names-row-input');
      if (inp) inp.focus();
    });
    textarea.addEventListener('input', updateCount);

    return {
      /** 回填学生名单（默认切到列表模式） */
      setStudents(arr) {
        lastListStudents = (arr || []).slice();
        textarea.value = lastListStudents.map(s => s.name).join('\n');
        renderNamesList(lastListStudents);
        mode = 'list';
        textMode.style.display = 'none';
        listMode.style.display = '';
        switchBtn.textContent = '📝 文本模式';
      },
      /** 清空为一行空行 */
      reset() {
        lastListStudents = [];
        textarea.value = '';
        renderNamesList([]);
        mode = 'list';
        textMode.style.display = 'none';
        listMode.style.display = '';
        switchBtn.textContent = '📝 文本模式';
      },
      collectStudents
    };
  }

  // 两个弹窗各一个编辑器实例（脚本在 body 底部加载，DOM 已就绪）
  const editors = {
    bulk: createNameEditor('bulk'),
    class: createNameEditor('class')
  };

  // 重命名保存按钮
  document.getElementById('renameStudentSaveBtn').addEventListener('click', confirmRename);
  document.getElementById('renameStudentInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') confirmRename();
  });

  // ============ 学生面板 ============

  /**
   * 切换班级学生面板展开/收起
   */
  function toggleStudentPanel(classId) {
    expandedClassId = (expandedClassId === classId) ? null : classId;
    if (typeof renderClassTable === 'function') renderClassTable();
  }

  /**
   * 渲染班级学生面板 HTML（嵌入班级表格展开行）
   */
  function renderStudentPanel(schedule, cls) {
    const students = (commentStorage.getActiveStudents(cls) || []);

    const chips = students.length === 0
      ? '<span class="text-muted" style="font-size: 13px;">暂无学生，可在下方添加</span>'
      : students.map(s => `
          <span class="student-chip ${s.status === 'trial' ? 'student-chip--trial' : ''}" title="${s.status === 'trial' ? '体验生' : '正式学员'}">
            <span class="student-chip__name">${escapeHtml(s.name)}</span>
            ${s.status === 'trial' ? '<span class="student-chip__badge">体验</span>' : ''}
            <button class="student-chip__btn" onclick="ClassManager.toggleTrial('${cls.id}','${s.id}')" title="${s.status === 'trial' ? '转为正式学员' : '标记为体验生'}">${s.status === 'trial' ? '🎓' : '⭐'}</button>
            <button class="student-chip__btn" onclick="ClassManager.renameStudent('${cls.id}','${s.id}')" title="重命名">✏️</button>
            <button class="student-chip__btn" onclick="ClassManager.deleteStudent('${cls.id}','${s.id}')" title="移除">✕</button>
          </span>
        `).join('');

    const trialCount = students.filter(s => s.status === 'trial').length;

    return `
      <div class="student-panel">
        <div class="student-panel__header">
          <span>👥 学生名单（${students.length}人${trialCount ? ` · 体验生${trialCount}人` : ''}）</span>
          <button class="btn btn-text btn-sm" onclick="ClassManager.openBulkImport('${cls.id}')">📋 批量粘贴导入</button>
        </div>
        <div class="student-panel__chips">${chips}</div>
        <div class="student-panel__add">
          <input type="text" class="ca-input" id="addStudentInput_${cls.id}" placeholder="输入学生姓名"
                 style="max-width: 180px;" onkeydown="ClassManager.addStudentOnEnter(event,'${cls.id}')">
          <button class="btn btn-sm btn-primary" onclick="ClassManager.addSingleStudent('${cls.id}')">➕ 添加学生</button>
          ${students.length ? `<span class="text-muted" style="font-size:12px;">提示：⭐ 标记体验生 · ✏️ 重命名 · ✕ 移除</span>` : ''}
        </div>
      </div>
    `;
  }

  // ============ 学生 CRUD ============

  function findTarget(classId) {
    const schedule = commentStorage.getSchedules().find(s =>
      s.classes?.some(c => c.id === classId));
    if (!schedule) return null;
    const cls = schedule.classes.find(c => c.id === classId);
    return { schedule, cls };
  }

  function addSingleStudent(classId, nameArg) {
    const input = document.getElementById('addStudentInput_' + classId);
    const name = (nameArg || input?.value || '').trim();
    if (!name) {
      toast('请输入学生姓名');
      return;
    }

    const target = findTarget(classId);
    if (!target) return;

    if (commentStorage.getActiveStudents(target.cls).some(s => s.name === name)) {
      toast(`学生「${name}」已存在`);
      return;
    }

    commentStorage.addStudent(target.schedule.id, classId, {
      id: commentStorage.generateId(),
      name,
      status: 'normal'
    });

    if (input) input.value = '';
    refreshScheduleUI();
    toast(`已添加学生「${name}」`);
  }

  function addStudentOnEnter(event, classId) {
    if (event.key === 'Enter') {
      event.preventDefault();
      addSingleStudent(classId);
    }
  }

  function renameStudent(classId, studentId) {
    const target = findTarget(classId);
    if (!target) return;
    const student = commentStorage.getActiveStudents(target.cls).find(s => s.id === studentId);
    if (!student) return;

    // 页面内模态框（替代原生 prompt）
    pendingRename = { classId, studentId };
    document.getElementById('renameStudentHint').textContent = `当前姓名：${student.name}`;
    const input = document.getElementById('renameStudentInput');
    input.value = student.name;
    openModal('renameStudentModal');
    setTimeout(() => { input.focus(); input.select(); }, 60);
  }

  let pendingRename = null;

  function confirmRename() {
    if (!pendingRename) return;
    const { classId, studentId } = pendingRename;

    const target = findTarget(classId);
    if (!target) return;
    const activeStudents = commentStorage.getActiveStudents(target.cls);
    const student = activeStudents.find(s => s.id === studentId);
    if (!student) return;

    const newName = document.getElementById('renameStudentInput').value.trim();
    if (!newName) {
      toast('请输入姓名');
      return;
    }
    if (newName === student.name) {
      closeModal('renameStudentModal');
      pendingRename = null;
      return;
    }
    // 同班重名检查（只与未删除学生比较）
    if (activeStudents.some(s => s.id !== studentId && s.name === newName)) {
      toast(`学生「${newName}」已存在`);
      return;
    }

    commentStorage.updateStudent(target.schedule.id, classId, studentId, { name: newName });
    closeModal('renameStudentModal');
    pendingRename = null;
    refreshScheduleUI();
    toast(`已重命名为「${newName}」`);
  }

  async function deleteStudent(classId, studentId) {
    const target = findTarget(classId);
    if (!target) return;
    const student = commentStorage.getActiveStudents(target.cls).find(s => s.id === studentId);
    if (!student) return;

    // 页面内确认弹窗（替代原生 confirm）
    const ok = await ttConfirm(
      '移除学生',
      `确定移除学生「${student.name}」？\n历史考勤与评语记录仍会保留。`,
      { type: 'danger', okText: '移除', cancelText: '再想想' }
    );
    if (!ok) return;

    commentStorage.deleteStudent(target.schedule.id, classId, studentId);
    refreshScheduleUI();
    toast(`已移除「${student.name}」`);
  }

  /**
   * 标记/取消体验生
   */
  function toggleTrial(classId, studentId) {
    const target = findTarget(classId);
    if (!target) return;
    const student = commentStorage.getActiveStudents(target.cls).find(s => s.id === studentId);
    if (!student) return;

    const newStatus = student.status === 'trial' ? 'normal' : 'trial';
    commentStorage.updateStudent(target.schedule.id, classId, studentId, { status: newStatus });
    refreshScheduleUI();
    toast(newStatus === 'trial' ? `「${student.name}」已标记为体验生` : `「${student.name}」已转为正式学员`);
  }

  // ============ 批量导入 ============

  function openBulkImport(classId) {
    const target = findTarget(classId);
    if (!target) return;

    document.getElementById('bulkImportClassName').textContent = target.cls.name;
    document.getElementById('bulkImportClassId').value = classId;
    editors.bulk.reset();

    openModal('bulkImportModal');
  }

  function confirmBulkImport() {
    const classId = document.getElementById('bulkImportClassId').value;
    const target = findTarget(classId);
    if (!target) return;

    const students = editors.bulk.collectStudents();
    if (students.length === 0) {
      toast('请先输入学生姓名');
      return;
    }

    const existing = new Set(commentStorage.getActiveStudents(target.cls).map(s => s.name));
    let added = 0, skipped = 0;

    students.forEach(({ name, status }) => {
      if (existing.has(name)) {
        skipped++;
        return;
      }
      commentStorage.addStudent(target.schedule.id, classId, {
        id: commentStorage.generateId(),
        name,
        status: status === 'trial' ? 'trial' : 'normal'
      });
      existing.add(name);
      added++;
    });

    closeModal('bulkImportModal');
    refreshScheduleUI();

    if (added === 0) {
      toast('没有新增学生（全部与现有学生重名）');
    } else {
      toast(`批量导入完成：新增 ${added} 人${skipped ? `，跳过重复 ${skipped} 人` : ''}`);
    }
  }

  // ============ 调课 ============

  /**
   * 打开调课弹窗（修改班级时间）
   */
  function openRescheduleModal(classId) {
    const target = findTarget(classId);
    if (!target) return;

    const { cls } = target;

    document.getElementById('rescheduleClassName').textContent = cls.name;
    document.getElementById('rescheduleClassId').value = classId;
    document.getElementById('rescheduleDaySelect').value = cls.dayOfWeek || 1;
    document.getElementById('rescheduleTimeStart').value = cls.startTime || '09:00';
    document.getElementById('rescheduleTimeEnd').value = cls.endTime || '10:00';
    document.getElementById('rescheduleReason').value = '';

    openModal('rescheduleModal');
  }

  /**
   * 保存调课：更新班级时间 + 追加调整记录
   */
  function saveReschedule() {
    const classId = document.getElementById('rescheduleClassId').value;
    const target = findTarget(classId);
    if (!target) return;

    const { schedule, cls } = target;

    const from = {
      dayOfWeek: cls.dayOfWeek || null,
      startTime: cls.startTime || '',
      endTime: cls.endTime || ''
    };
    const to = {
      dayOfWeek: parseInt(document.getElementById('rescheduleDaySelect').value, 10),
      startTime: document.getElementById('rescheduleTimeStart').value,
      endTime: document.getElementById('rescheduleTimeEnd').value
    };
    const reason = document.getElementById('rescheduleReason').value.trim();

    if (from.dayOfWeek === to.dayOfWeek && from.startTime === to.startTime && from.endTime === to.endTime) {
      toast('时间未变化，无需调课');
      return;
    }

    // 更新班级时间
    commentStorage.updateClass(schedule.id, classId, to);

    // 追加调课历史
    if (!cls.adjustments) cls.adjustments = [];
    cls.adjustments.push({
      id: commentStorage.generateId(),
      date: todayStr(),
      from,
      to,
      reason: reason || '未填写'
    });

    // 直接写回 adjustments（updateClass 之外的字段）
    const stored = commentStorage.getSchedules().find(s => s.id === schedule.id);
    const storedCls = stored.classes.find(c => c.id === classId);
    storedCls.adjustments = cls.adjustments;
    commentStorage.save();

    closeModal('rescheduleModal');
    refreshScheduleUI();
    toast(`「${cls.name}」已调整为 ${dayName(to.dayOfWeek)} ${to.startTime}${to.endTime ? '-' + to.endTime : ''}`);
  }

  /**
   * 查看调课历史
   */
  function showAdjustmentHistory(classId) {
    const target = findTarget(classId);
    if (!target) return;
    const list = target.cls.adjustments || [];

    if (list.length === 0) {
      toast(`「${target.cls.name}」暂无调课记录`);
      return;
    }

    const lines = list.map(a =>
      `· ${a.date}：${dayName(a.from.dayOfWeek)} ${a.from.startTime || '未设置'} → ${dayName(a.to.dayOfWeek)} ${a.to.startTime}${a.to.endTime ? '-' + a.to.endTime : ''}${a.reason ? `（${a.reason}）` : ''}`
    );

    alert(`「${target.cls.name}」调课历史（${list.length} 次）：\n\n${lines.join('\n')}`);
  }

  // ============ 工具 ============

  function dayName(n) {
    return ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'][n] || '未设置';
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // 导出
  return {
    editors,
    toggleStudentPanel,
    renderStudentPanel,
    addSingleStudent,
    addStudentOnEnter,
    renameStudent,
    confirmRename,
    deleteStudent,
    toggleTrial,
    openBulkImport,
    confirmBulkImport,
    openRescheduleModal,
    saveReschedule,
    showAdjustmentHistory,
    getExpandedClassId: () => expandedClassId
  };
})();

window.ClassManager = ClassManager;
