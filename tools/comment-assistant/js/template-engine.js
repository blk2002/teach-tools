/**
 * 课后评语助手 - 模板引擎
 * 
 * 功能：
 * 1. 官方模板库（5 学段 × 固定句式/三段式）
 * 2. 关键词替换：{{学生姓名}} {{亮点标签}} {{成长点标签}} {{成长建议}}
 *                {{表现/能力/习惯/态度/性格/进步标签}} {{所有标签}}
 *                {{思维目标}} {{学科}}
 * 3. 标签缺失时自动用兜底语，避免 {{xxx}} 残留
 * 4. 自定义模板管理（读写 storage.templates.custom）
 * 
 * 依赖：commentStorage（storage.js）
 */

const TemplateEngine = (function () {

  // ============ 关键词定义 ============

  const KEYWORDS = [
    { key: '学生姓名', desc: '学生姓名' },
    { key: '亮点标签', desc: '所有亮点标签（闪光帽，未选则用兜底语）' },
    { key: '成长点标签', desc: '成长机会标签（未选则用鼓励语）' },
    { key: '成长建议', desc: '学科成长建议（按学科自动填充）' },
    { key: '表现标签', desc: '课堂表现标签' },
    { key: '能力标签', desc: '学习能力标签' },
    { key: '习惯标签', desc: '学习习惯标签' },
    { key: '态度标签', desc: '学习态度标签' },
    { key: '性格标签', desc: '性格特质标签' },
    { key: '进步标签', desc: '进步表现标签' },
    { key: '所有标签', desc: '全部选中标签' },
    { key: '思维目标', desc: '本节课思维目标' },
    { key: '学科', desc: '学科名称' }
  ];

  // 标签类别兜底语（某类标签未选时使用）
  const TAG_FALLBACK = {
    performance: '课堂表现积极',
    ability: '学习能力稳步提升',
    habit: '学习习惯良好',
    attitude: '学习态度端正',
    personality: '与同学相处融洽',
    progress: '状态持续向好',
    growth: '继续保持现在的努力'
  };

  const SUBJECT_NAMES = {
    math: '数学', chinese: '语文', english: '英语', coding: '编程', science: '科学',
    art: '美术', music: '音乐', pe: '体育', robot: '乐高/机器人', chess: '围棋/棋类', general: ''
  };

  // 学科成长建议片段（{{成长建议}} 按学科填充，委婉正面）
  const SUBJECT_ADVICE = {
    general: '如果课后也能坚持复习，效果会更好',
    math: '每天花几分钟做做「计算小热身」，正确率会越来越稳',
    chinese: '每天读一篇短文、圈一圈关键词，理解力会越来越强',
    english: '每天听一听、开口读一读，英语会越来越自然',
    coding: '先画流程图再动手，代码会更有条理',
    science: '多动手做小实验，科学会变得看得见摸得着',
    art: '在家准备一个小画本，鼓励孩子随时画下想法，表达会越来越自由',
    music: '每天听一段音乐、跟着哼一哼，节奏感和乐感会慢慢建立',
    pe: '每天坚持户外运动 20 分钟，身体协调性和体能都会提升',
    robot: '搭完作品后请孩子讲讲原理，动手和表达会一起进步',
    chess: '每天下一盘棋或复盘一步关键棋，思路会越来越清晰'
  };

  // ============ 官方模板库（5 学段 × 固定句式/三段式） ============

  const OFFICIAL_TEMPLATES = [
    // ===== 幼儿园 · 家长向 =====
    {
      id: 'off_kg_fixed',
      name: '幼儿园 · 家长向 · 固定句式',
      audience: 'kindergarten',
      structure: 'fixed',
      subject: 'general',
      content: '{{学生姓名}}爸爸/妈妈您好，今天{{学科}}课上，{{学生姓名}}{{亮点标签}}，特别棒！我们一起玩了「{{思维目标}}」的内容，宝贝学得特别认真。{{成长点标签}}，{{成长建议}}。回家后您可以陪宝贝再玩一次类似的小游戏，TA会记得更牢。'
    },
    {
      id: 'off_kg_para',
      name: '幼儿园 · 家长向 · 三段式',
      audience: 'kindergarten',
      structure: 'paragraph',
      subject: 'general',
      content: '【课堂表现】\n{{学生姓名}}爸爸/妈妈您好，今天{{学科}}课上，{{学生姓名}}{{亮点标签}}，老师给宝贝点个大大的赞！\n\n【能力提升】\n我们一起玩了「{{思维目标}}」，宝贝特别投入，进步看得见。\n\n【给家长的小建议】\n{{成长点标签}}，{{成长建议}}。回家后陪宝贝再玩一次类似的小游戏，TA会记得更牢。'
    },

    // ===== 小学低年级 · 家长向 =====
    {
      id: 'off_low_fixed',
      name: '小学低年级 · 家长向 · 固定句式',
      audience: 'primary-low',
      structure: 'fixed',
      subject: 'general',
      content: '{{学生姓名}}爸爸/妈妈您好，本节{{学科}}课上，{{学生姓名}}{{亮点标签}}。我们一起学习了「{{思维目标}}」，{{学生姓名}}完成得很认真。{{成长点标签}}，{{成长建议}}。回家后您可以请{{学生姓名}}把今天学到的内容讲给您听，这样能帮TA巩固得更好。'
    },
    {
      id: 'off_low_para',
      name: '小学低年级 · 家长向 · 三段式',
      audience: 'primary-low',
      structure: 'paragraph',
      subject: 'general',
      content: '【课堂表现】\n{{学生姓名}}爸爸/妈妈您好，本节{{学科}}课上，{{学生姓名}}{{亮点标签}}。\n\n【能力提升】\n围绕「{{思维目标}}」，{{学生姓名}}学得很认真，进步看得见。\n\n【给家长的小建议】\n{{成长点标签}}，{{成长建议}}。回家后请{{学生姓名}}当小老师，把今天的内容讲给您听，会记得更牢。'
    },

    // ===== 小学高年级 · 家长向 =====
    {
      id: 'off_high_fixed',
      name: '小学高年级 · 家长向 · 固定句式',
      audience: 'primary-high',
      structure: 'fixed',
      subject: 'general',
      content: '{{学生姓名}}家长您好，本节{{学科}}课，{{学生姓名}}{{亮点标签}}。围绕「{{思维目标}}」的学习中，{{学生姓名}}的状态很投入。{{成长点标签}}，{{成长建议}}。建议您在家和{{学生姓名}}一起回顾一下今天的学习要点，帮助TA形成自己的理解。'
    },
    {
      id: 'off_high_para',
      name: '小学高年级 · 家长向 · 三段式',
      audience: 'primary-high',
      structure: 'paragraph',
      subject: 'general',
      content: '【课堂表现】\n{{学生姓名}}家长您好，本节{{学科}}课，{{学生姓名}}{{亮点标签}}。\n\n【能力提升】\n围绕「{{思维目标}}」，{{学生姓名}}的学习状态很不错。\n\n【给家长的建议】\n{{成长点标签}}，{{成长建议}}。建议您和{{学生姓名}}一起回顾今天要点，帮助TA梳理清楚。'
    },

    // ===== 初中 · 家长向 =====
    {
      id: 'off_junior_fixed',
      name: '初中 · 家长向 · 固定句式',
      audience: 'junior',
      structure: 'fixed',
      subject: 'general',
      content: '{{学生姓名}}家长您好，本节{{学科}}课，{{学生姓名}}{{亮点标签}}。围绕「{{思维目标}}」，{{学生姓名}}的课堂参与度不错。{{成长点标签}}，{{成长建议}}。建议课后及时督促{{学生姓名}}梳理本节要点，巩固学习效果。'
    },
    {
      id: 'off_junior_para',
      name: '初中 · 家长向 · 三段式',
      audience: 'junior',
      structure: 'paragraph',
      subject: 'general',
      content: '【课堂表现】\n{{学生姓名}}家长您好，本节{{学科}}课，{{学生姓名}}{{亮点标签}}。\n\n【能力提升】\n围绕「{{思维目标}}」，{{学生姓名}}展现了不错的学习能力。\n\n【给家长的建议】\n{{成长点标签}}，{{成长建议}}。建议督促{{学生姓名}}及时整理错题与笔记，稳步提升。'
    },

    // ===== 高中 · 家长向 =====
    {
      id: 'off_senior_fixed',
      name: '高中 · 家长向 · 固定句式',
      audience: 'senior',
      structure: 'fixed',
      subject: 'general',
      content: '{{学生姓名}}家长您好，本节{{学科}}课，{{学生姓名}}{{亮点标签}}。围绕「{{思维目标}}」的学习中，{{学生姓名}}思路清晰、状态投入。{{成长点标签}}，{{成长建议}}。建议提醒{{学生姓名}}课后梳理本节要点，形成自己的知识框架。'
    },
    {
      id: 'off_senior_para',
      name: '高中 · 家长向 · 三段式',
      audience: 'senior',
      structure: 'paragraph',
      subject: 'general',
      content: '【课堂表现】\n{{学生姓名}}家长您好，本节{{学科}}课，{{学生姓名}}{{亮点标签}}。\n\n【能力提升】\n围绕「{{思维目标}}」，{{学生姓名}}的学习状态与思维深度都值得肯定。\n\n【给家长的建议】\n{{成长点标签}}，{{成长建议}}。建议提醒{{学生姓名}}做好章节小结，稳步提升。'
    },

    // ===== 幼儿园 · 少儿编程 · 家长向 =====
    {
      id: 'off_kg_coding_fixed',
      name: '幼儿园 · 少儿编程 · 家长向 · 固定句式',
      audience: 'kindergarten',
      structure: 'fixed',
      subject: 'coding',
      content: '{{学生姓名}}爸爸/妈妈您好，今天编程课上，{{学生姓名}}{{亮点标签}}！我们一起玩了「{{思维目标}}」的小任务，宝贝特别投入。{{成长点标签}}，{{成长建议}}。回家后您可以陪宝贝用积木或纸牌再玩一次类似游戏，TA会记得更牢。'
    },
    {
      id: 'off_kg_coding_para',
      name: '幼儿园 · 少儿编程 · 家长向 · 三段式',
      audience: 'kindergarten',
      structure: 'paragraph',
      subject: 'coding',
      content: '【课堂表现】\n{{学生姓名}}爸爸/妈妈您好，今天编程课上，{{学生姓名}}{{亮点标签}}，特别棒！\n\n【能力提升】\n我们一起玩了「{{思维目标}}」的小任务，宝贝玩得很认真，逻辑思维在慢慢建立。\n\n【给家长的小建议】\n{{成长点标签}}，{{成长建议}}。回家后陪宝贝用积木或纸牌再玩一次，会记得更牢。'
    },

    // ===== 小学低年级 · 少儿编程 · 家长向 =====
    {
      id: 'off_low_coding_fixed',
      name: '小学低年级 · 少儿编程 · 家长向 · 固定句式',
      audience: 'primary-low',
      structure: 'fixed',
      subject: 'coding',
      content: '{{学生姓名}}爸爸/妈妈您好，本节编程课上，{{学生姓名}}{{亮点标签}}。我们一起学习了「{{思维目标}}」，{{学生姓名}}完成得很认真。{{成长点标签}}，{{成长建议}}。回家后您可以请{{学生姓名}}把今天的程序思路讲给您听，这样能帮TA巩固得更好。'
    },
    {
      id: 'off_low_coding_para',
      name: '小学低年级 · 少儿编程 · 家长向 · 三段式',
      audience: 'primary-low',
      structure: 'paragraph',
      subject: 'coding',
      content: '【课堂表现】\n{{学生姓名}}爸爸/妈妈您好，本节编程课上，{{学生姓名}}{{亮点标签}}。\n\n【能力提升】\n围绕「{{思维目标}}」，{{学生姓名}}学得很认真，逻辑思维能力在慢慢建立。\n\n【给家长的小建议】\n{{成长点标签}}，{{成长建议}}。回家后请{{学生姓名}}当小老师，把程序思路讲给您听，会记得更牢。'
    },

    // ===== 小学高年级 · 少儿编程 · 家长向 =====
    {
      id: 'off_high_coding_fixed',
      name: '小学高年级 · 少儿编程 · 家长向 · 固定句式',
      audience: 'primary-high',
      structure: 'fixed',
      subject: 'coding',
      content: '{{学生姓名}}家长您好，本节编程课上，{{学生姓名}}{{亮点标签}}。围绕「{{思维目标}}」的学习中，{{学生姓名}}的状态很投入。{{成长点标签}}，{{成长建议}}。建议您在家让{{学生姓名}}把今天的代码或思路讲一讲，帮助TA形成自己的理解。'
    },
    {
      id: 'off_high_coding_para',
      name: '小学高年级 · 少儿编程 · 家长向 · 三段式',
      audience: 'primary-high',
      structure: 'paragraph',
      subject: 'coding',
      content: '【课堂表现】\n{{学生姓名}}家长您好，本节编程课上，{{学生姓名}}{{亮点标签}}。\n\n【能力提升】\n围绕「{{思维目标}}」，{{学生姓名}}的学习状态很不错，逻辑思维越来越清晰。\n\n【给家长的建议】\n{{成长点标签}}，{{成长建议}}。建议您让{{学生姓名}}把今天的代码或思路讲一讲，帮助TA梳理清楚。'
    }
  ];

  // ============ 渲染 ============

  /** 亮点分类（闪光帽），growth 之外均为亮点 */
  const HIGHLIGHT_CATS = ['performance', 'ability', 'habit', 'attitude', 'personality', 'progress'];

  /**
   * 按类别分组选中标签
   * @param {Array<{name, category}>} selectedTags
   */
  function groupTags(selectedTags) {
    const groups = { performance: [], ability: [], habit: [], attitude: [], personality: [], progress: [], growth: [] };
    (selectedTags || []).forEach(t => {
      if (groups[t.category]) groups[t.category].push(t.name);
      else groups.performance.push(t.name); // 未知类别归入课堂表现（避免丢失）
    });
    return groups;
  }

  /**
   * 渲染模板
   * @param {string} content 模板内容（含 {{关键词}}）
   * @param {Object} context
   *   - studentName: 学生名
   *   - selectedTags: [{name, category}]
   *   - goal: 思维目标（多行取第一条）
   *   - subject: 'general'|'math'|'chinese'|'english'|'coding'|'science'
   * @returns {string} 评语文本
   */
  function render(content, context) {
    const ctx = context || {};
    const groups = groupTags(ctx.selectedTags);
    const allTags = (ctx.selectedTags || []).map(t => t.name);

    // 亮点标签 = 所有非 growth 的选中标签
    const highlightTags = (ctx.selectedTags || [])
      .filter(t => HIGHLIGHT_CATS.includes(t.category))
      .map(t => t.name);

    // 思维目标取第一条（去序号）
    const goalLines = String(ctx.goal || '').split('\n').map(l => l.trim()).filter(Boolean);
    const firstGoal = goalLines[0] ? goalLines[0].replace(/^\d+[.、]\s*/, '') : '';

    const subjectName = SUBJECT_NAMES[ctx.subject] || '';

    const replacements = {
      '学生姓名': ctx.studentName || '同学',
      '亮点标签': highlightTags.join('、') || '课堂表现积极',
      '成长点标签': groups.growth.length
        ? groups.growth.join('、')
        : '继续保持现在的努力',
      '成长建议': SUBJECT_ADVICE[ctx.subject] || SUBJECT_ADVICE.general,
      '表现标签': groups.performance.join('、') || TAG_FALLBACK.performance,
      '能力标签': groups.ability.join('、') || TAG_FALLBACK.ability,
      '习惯标签': groups.habit.join('、') || TAG_FALLBACK.habit,
      '态度标签': groups.attitude.join('、') || TAG_FALLBACK.attitude,
      '性格标签': groups.personality.join('、') || TAG_FALLBACK.personality,
      '进步标签': groups.progress.join('、') || TAG_FALLBACK.progress,
      '所有标签': allTags.join('、') || '表现良好',
      '思维目标': firstGoal || '本节课程要点',
      '学科': subjectName   // 纯学科名（模板里自行搭配「课上」等）
    };

    let out = String(content || '');
    Object.entries(replacements).forEach(([key, val]) => {
      // 全局替换 {{key}}（容忍两侧空白）
      out = out.replace(new RegExp('\\{\\{\\s*' + key + '\\s*\\}\\}', 'g'), val);
    });

    // 清除未被识别的 {{...}} 占位符
    out = out.replace(/\{\{[^}]*\}\}/g, '');
    // 清理行首尾空白与多余空行
    out = out.split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

    return out;
  }

  // ============ 模板存取 ============

  /**
   * 全部模板：官方（内置）+ 自定义（storage）
   */
  function getAllTemplates() {
    const custom = commentStorage.getTemplates().custom || [];
    return [...OFFICIAL_TEMPLATES, ...custom];
  }

  function getTemplateById(id) {
    return getAllTemplates().find(t => t.id === id) || null;
  }

  /**
   * 推荐模板：优先匹配受众 + 结构 + 学科
   */
  function pickDefault(audience, structure, subject) {
    const all = getAllTemplates();
    return all.find(t => t.audience === audience && t.structure === structure && (t.subject === subject || t.subject === 'general'))
      || all.find(t => t.audience === audience && t.structure === structure)
      || all[0];
  }

  // ============ 自定义模板管理 ============

  /**
   * 保存自定义模板（新建或更新）
   * @param {Object} tpl { id?, name, audience, structure, subject, content }
   */
  function saveCustomTemplate(tpl) {
    if (!tpl.name || !tpl.name.trim()) throw new Error('模板名称不能为空');
    if (!tpl.content || !tpl.content.trim()) throw new Error('模板内容不能为空');
    tpl.name = tpl.name.trim();
    tpl.content = tpl.content.trim();
    return commentStorage.saveCustomTemplate(tpl);
  }

  function deleteCustomTemplate(id) {
    return commentStorage.deleteCustomTemplate(id);
  }

  // ============ 导出 ============

  return {
    KEYWORDS,
    OFFICIAL_TEMPLATES,
    TAG_FALLBACK,
    SUBJECT_NAMES,
    SUBJECT_ADVICE,
    groupTags,
    render,
    getAllTemplates,
    getTemplateById,
    pickDefault,
    saveCustomTemplate,
    deleteCustomTemplate
  };
})();

window.TemplateEngine = TemplateEngine;
