/**
 * 课件生成器 - AI 生成逻辑
 *
 * 流程：
 *   1. cwGenerateOutline(meta)  → 13 页大纲（一次 chat）
 *   2. cwGeneratePage(meta, outline, pageIdx)  → 单页内容（13 次 chat）
 *   3. cwGenerateAll(meta) → {pages, meta} 完整课件
 *
 * 每页 prompt 内含上一两页的标题，让 AI 保持上下文连贯。
 * 三层容错：网络错误友好化、JSON 解析失败返回原始 text 让 UI 提示、人工兜底（任意页失败可单页重试）
 */

const CW_PLAN = [
  { type: 'cover',      label: '封面',         minutes: 1 },
  { type: 'objectives', label: '学习目标',     minutes: 3 },
  { type: 'hook',       label: '情境导入',     minutes: 4 },
  { type: 'concept',    label: '知识点讲解',   minutes: 8 },
  { type: 'code',       label: '代码演示',     minutes: 8, variant: 'b' },
  { type: 'practice',   label: '随堂练 1',     minutes: 10 },
  { type: 'concept',    label: '深入知识点',   minutes: 7 },
  { type: 'code',       label: '改一改，看结果',     minutes: 7, variant: 'b' },
  { type: 'practice',   label: '随堂练 2',     minutes: 12 },
  { type: 'practice',   label: '综合小任务',   minutes: 15 },
  { type: 'practice',   label: '挑战一下',     minutes: 5 },
  { type: 'summary',    label: '本节小结',     minutes: 4 },
  { type: 'homework',   label: '课后作业',     minutes: 6 }
];

const STAGE_GUIDE = {
  kindergarten: '幼儿园（5-6 岁）',
  'primary-low': '小学低年级（1-3 年级）',
  'primary-high': '小学高年级（4-6 年级）',
  junior: '初中（7-9 年级）',
  senior: '高中（10-12 年级）'
};

const LESSON_GUIDE = {
  new: '新授课',
  review: '复习课',
  exercise: '习题课',
  project: '项目课',
  test: '测评课'
};

const SUBJECT_GUIDE = {
  coding: '少儿编程（默认 Python，可选 C++）',
  math: '数学',
  chinese: '语文',
  english: '英语',
  science: '科学',
  general: '综合 / 通识'
};

/**
 * 把老师填的「课件生成要求」追加到 system 指令末尾。
 * 放在最后并声明优先级最高，这样与内置规则冲突时以老师的为准。
 * @param {string[]} sysLines 原有指令行
 * @param {string} extra 老师自定义要求（可为空）
 */
function cwAppendExtraRules(sysLines, extra) {
  if (!extra) return sysLines;
  return sysLines.concat([
    '',
    '【老师的额外要求】以下要求优先级最高，与上面任何一条冲突时，一律以下面为准：',
    extra
  ]);
}

/**
 * 考纲选题的上下文说明。自由主题模式下返回空数组。
 * 作用：把「哪个考纲、哪一级、哪个知识点、考纲要求了哪些要点、典型代码长什么样」告诉 AI，
 * 让生成内容严格落在这个知识点的考查范围内，不跑到更高一级的知识点去。
 */
function cwSyllabusLines(meta) {
  const s = meta && meta.syllabus;
  if (!s) return [];
  const lines = [
    '',
    '【考纲依据】本次课件有明确的考纲出处，必须严格围绕下面这个考点组织内容：',
    `考纲：${s.examName} ${s.levelName}`,
    `知识点：${s.topicName}${s.topicBlock ? '（属于「' + s.topicBlock + '」板块）' : ''}`
  ];
  if (s.topicPoints && s.topicPoints.length) {
    lines.push('该知识点在考纲中要求掌握的内容：');
    s.topicPoints.forEach(p => lines.push('  · ' + p));
  }
  if (s.topicGoal) lines.push(`该级别的考核目标：${s.topicGoal}`);
  if (s.topicCode) {
    lines.push('该知识点的典型代码示例（可在此基础上按学段调整难度与示例场景）：');
    lines.push('```');
    lines.push(s.topicCode);
    lines.push('```');
  }
  lines.push('要求：讲解、示例、练习都必须落在这个知识点上；可以补充必要的前置知识作为铺垫，但不得延伸到更高等级的知识点。');
  return lines;
}

/** 构建大纲生成 prompt */
function cwBuildOutlineMessages(meta) {
  const stage = STAGE_GUIDE[meta.stage] || STAGE_GUIDE['primary-high'];
  const lesson = LESSON_GUIDE[meta.lessonType] || LESSON_GUIDE.new;
  const subject = SUBJECT_GUIDE[meta.subject] || SUBJECT_GUIDE.coding;

  const sysLines = [
    '你是一位经验丰富的教培机构老师，擅长制作面向中小学生的讲义型课件。',
    '你现在的任务是：根据用户输入的课题、学段、课时长度、课型、教材版本，输出一份完整的 13 页课件大纲。',
    '',
    '硬性要求：',
    '1. 只输出严格的 JSON，不要任何解释、markdown、注释、前缀后缀；',
    '2. JSON 顶层是一个对象，含 topic 与 outline 两个字段；outline 是 13 项的数组，对应 13 页；',
    '3. 每项含 type、title、minutes、reason、points 五个字段；',
    '   - type 必须是以下之一：cover / objectives / hook / concept / code / practice / summary / homework',
    '   - minutes 是这页建议讲几分钟（正整数）；',
    '   - title 是这页的标题（简短，14 字以内）；',
    '   - reason 是这页的 1 句话目的说明（教学角度，不要超过 20 字）；',
    '   - points 是本页要讲到的 3-4 条内容要点，每条不超过 30 字，必须是具体的知识点或任务',
    '     （例："前提是数据有序，乱序要先排序"），不要写"讲解本知识点""做练习"这类空话；',
    '4. 页序遵循「讲练穿插」原则：连续讲超过 15 分钟必须插一次 practice；',
    '5. 13 页的总分钟数与课时长度大致相符（±10 分钟内）；',
    '6. code 页必须给出 language 字段（"python" 或 "cpp"）；',
    '7. 内容编排贴合用户的「学段/课型/教材版本」特点，不照搬通用模板。'
  ];
  const sys = cwAppendExtraRules(sysLines.concat(cwSyllabusLines(meta)), CW_AI.getExtraRules()).join('\n');

  const usr = [
    `课题：${meta.topic}`,
    `学段：${stage}`,
    `学科：${subject}`,
    `课时长度：${meta.minutes} 分钟`,
    `课型：${lesson}`,
    `教材版本：${meta.textbook || '（未指定，可自由发挥但要符合主流）'}`,
    `教学目标：${meta.goal || '（未指定，由你归纳出 3 条本节课学习目标）'}`
  ].join('\n');

  return [
    { role: 'system', content: sys },
    { role: 'user', content: usr }
  ];
}

/**
 * 各版式的 content 字段规范。
 * fields / example 用于给 AI 下指令（字段名、字数上限、合格正例）；
 * required 用于产出后的校验——缺必需字段就判该页失败，不再静默渲染出空白页。
 */
const CW_PAGE_SPEC = {
  cover: {
    required: ['subtitle'],
    fields: 'subtitle（副标题，≤30 字）、meta（课程信息，≤50 字，写清学段 + 编程语言 + 课时）',
    example: '{"subtitle":"从猜数游戏到二分答案","meta":"初中 7-9 年级 · Python · 约 90 分钟"}'
  },
  objectives: {
    required: ['items'],
    fields: 'items（学习目标，恰好 3 条，每条 ≤30 字，用「能 / 会 / 理解」等可检测的动词开头）',
    example: '{"items":["说出二分查找的前提是数据有序","写对 left、right、mid 的边界更新","理解二分答案并会写判定函数"]}'
  },
  hook: {
    required: ['question'],
    fields: 'question（情境问题，≤80 字，要能勾起好奇）、hint（一句提示，≤50 字，可空）',
    example: '{"question":"1 到 100 猜一个数，每次只说大了或小了，最少几次一定能猜中？","hint":"先自己想 30 秒再往下看"}'
  },
  concept: {
    required: ['points'],
    fields: 'syntax（示例代码或语法，≤200 字，4 空格缩进）、points（要点 3-4 条，每条 ≤50 字）',
    example: '{"syntax":"left, right = 0, len(nums) - 1\\nwhile left <= right:\\n    mid = (left + right) // 2","points":["区间用 [left, right] 表示","每比较一次中点就丢掉一半区间"]}'
  },
  code: {
    required: ['code'],
    fields: 'code（完整可运行的代码，≤400 字且不超过 12 行，4 空格缩进，注释用中文）、tip（易错点，≤80 字）、output（真实运行结果，≤200 字，必须与代码一致）',
    example: '{"code":"nums = [1, 3, 5, 7]\\nprint(nums[1])","tip":"下标从 0 开始，不是从 1 开始","output":"3"}'
  },
  practice: {
    required: [],
    fields: 'questions（题目数组，2-3 道；每道一个对象，只给 text（题干，≤80 字，写清数据与要做什么），不要给答案）',
    example: '{"questions":[{"text":"在有序数组 [2,4,6,8,10] 中查 8，写出每一轮的 left、right、mid"}]}'
  },
  summary: {
    required: ['points'],
    fields: 'points（小结要点 3-4 条，每条 ≤50 字）',
    example: '{"points":["二分查找的前提是数据有序","循环条件写 left <= right，更新用 mid 加减 1"]}'
  },
  homework: {
    required: ['items'],
    fields: 'items（作业 2-3 项，按难度分层，每项 ≤60 字）、submit（提交方式，≤30 字）',
    example: '{"items":["基础：默写二分查找模板并跑通","提高：完成「找下界」的变式"],"submit":"下节课前提交到班级群"}'
  }
};

/** 构建单页内容生成 prompt */
function cwBuildPageMessages(meta, outline, pageIdx, ctxTitles) {
  const item = outline[pageIdx];
  const stage = STAGE_GUIDE[meta.stage] || STAGE_GUIDE['primary-high'];
  const spec = CW_PAGE_SPEC[item.type] || CW_PAGE_SPEC.concept;
  const sysLines = [
    '你是一位经验丰富的教培机构老师，正在按既定大纲为第 ' + (pageIdx + 1) + ' / ' + outline.length + ' 页生成具体内容。',
    '',
    '硬性要求：',
    '1. 只输出严格的 JSON，不要任何解释、markdown、注释；',
    '2. 直接输出 page 对象本身（不要用 page 字段再包一层），含 type / title / minutes / content 四个字段；',
    '3. content 必须严格按下面给出的「本页字段清单」来写，字段名一字不差，不多写也不少写；',
    '4. 所有文字使用中文，且必须能直接上屏：写成短句、要点式，不要「同学们」「下面我们来看」这类课堂过渡语；',
    '5. 难度与用词贴合学段（' + stage + '），内容具体、可操作；',
    '6. 每个字段都不许超字数上限，超了就精简；不许留空、不许写「略」「同上」之类占位。'
  ];
  const sys = cwAppendExtraRules(sysLines.concat(cwSyllabusLines(meta)), CW_AI.getExtraRules()).join('\n');

  const usr = [
    `课题：${meta.topic}`,
    `学段：${stage}`,
    `本页位置：第 ${pageIdx + 1} / ${outline.length} 页，版式 = ${item.type}，标题 = ${item.title}，建议时长 ${item.minutes} 分钟`,
    item.points && item.points.length
      ? '本页必须讲到的要点（逐条覆盖，不得遗漏、不得替换成别的知识点）：\n' + item.points.map(p => '  · ' + p).join('\n')
      : '',
    '本课完整大纲（页码 · 版式 · 标题）：\n' + outline.map((o, i) => `  ${i + 1}. [${o.type}] ${o.title}`).join('\n'),
    `前 1-2 页的标题（用于衔接）：${ctxTitles || '（本页是第 1 页）'}`,
    `language（仅 code 页需要）：${item.language || 'python'}`,
    '',
    '本页 content 需要包含的字段：',
    spec.fields,
    '',
    '合格示例（结构照抄，内容按本页主题替换）：',
    spec.example
  ].filter(Boolean).join('\n');

  return [
    { role: 'system', content: sys },
    { role: 'user', content: usr }
  ];
}

/** 调 AI 生成大纲，返回 13 页 outline 数组 */
async function cwGenerateOutline(meta) {
  const reply = await CW_AI.chat(cwBuildOutlineMessages(meta), { temperature: 0.5 });
  const json = CW_AI.extractJson(reply);
  let parsed;
  try { parsed = JSON.parse(json); } catch (e) { throw new Error('大纲 JSON 解析失败：' + e.message); }
  const arr = Array.isArray(parsed.outline) ? parsed.outline : (Array.isArray(parsed) ? parsed : null);
  if (!arr) throw new Error('大纲格式不对：找不到 outline 数组');
  const got = arr.length;
  // 智能收敛：13 页上下浮动 2 页内都能救，避免老师反复重试
  if (got === 13) {
    return arr.map((item, i) => cwNormalizeOutlineItem(item, i));
  }
  if (got >= 11 && got <= 15) {
    // 选最近的 13 项：多则截前 13，少则补占位（让用户在大纲页手动调整）
    const trimmed = arr.slice(0, 13);
    while (trimmed.length < 13) trimmed.push({ title: '待补充', minutes: 5, reason: 'AI 未生成，请编辑', type: CW_PLAN[trimmed.length].type });
    return trimmed.map((item, i) => cwNormalizeOutlineItem(item, i));
  }
  throw new Error('大纲页数偏差过大：要求 13 页，实际收到 ' + got + ' 页。请重试或在大纲页手动调整');
}

/** 版式的默认 variant：code 用「上码下讲」，practice 用「纯文字题」 */
const CW_TYPE_VARIANT = { code: 'b', practice: 'text' };

/**
 * 把 AI 返回的大纲单项归一化。
 * 注意：type 一律以 AI 返回的为准（它就是老师在界面上看到并改过的版式），
 * 不能用 CW_PLAN 按下标覆盖，否则页面类型与实际内容会错位、渲染出空白页。
 */
function cwNormalizeOutlineItem(item, i) {
  const plan = CW_PLAN[i] || CW_PLAN[0];
  const rawType = String(item.type || '').toLowerCase();
  const validTypes = ['cover','objectives','hook','concept','code','practice','summary','homework'];
  const type = validTypes.includes(rawType) ? rawType : plan.type;
  return {
    type,
    title: String(item.title || plan.label).slice(0, 18),
    minutes: Math.max(1, Math.min(20, parseInt(item.minutes, 10) || plan.minutes)),
    reason: String(item.reason || '').slice(0, 30),
    // 内容要点：逐页生成时作为「必须覆盖」的输入，避免每页自由发挥
    points: cwNormalizePoints(item.points),
    // variant 必须与 type 配套，否则布局引擎取不到元素（code→b、practice→text）
    variant: CW_TYPE_VARIANT[type],
    language: (item.language === 'cpp' ? 'cpp' : 'python')
  };
}

/** 归一化大纲页的内容要点：最多 4 条，每条 ≤30 字 */
function cwNormalizePoints(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(p => String(p == null ? '' : p).trim()).filter(p => p).slice(0, 4)
    .map(p => p.slice(0, 30));
}

/**
 * 归一化题目数组。
 * 渲染器与编辑器都从顶层的 page.questions 取，且每项要 {id,text,imageData,source,bankId}，
 * 所以这里既做层级搬家、也做结构对齐（AI 可能给字符串、或给 {q,answer} 这种自定义结构）。
 */
function cwNormalizeQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, i) => {
    const text = (typeof item === 'string')
      ? item
      : String((item && (item.text || item.q || item.question)) || '');
    return { id: 'q' + (i + 1), text: text.trim(), imageData: null, source: 'ai', bankId: null };
  }).filter(q => q.text);
}

/** 按版式校验必需字段，返回缺失的字段名数组 */
function cwMissingFields(type, content, questions) {
  const spec = CW_PAGE_SPEC[type] || CW_PAGE_SPEC.concept;
  const missing = (spec.required || []).filter(k => {
    const v = content[k];
    if (Array.isArray(v)) return v.length === 0;
    return v === null || v === undefined || String(v).trim() === '';
  });
  // practice 页的题目存在顶层 questions，单独校验
  if (type === 'practice' && (!questions || !questions.length)) missing.push('questions');
  return missing;
}

/** 调 AI 生成单页内容，返回 page 对象 */
async function cwGeneratePage(meta, outline, pageIdx) {
  const item = outline[pageIdx];
  const type = item.type;
  const ctxTitles = outline.slice(Math.max(0, pageIdx - 2), pageIdx).map(p => p.title).join(' / ');
  const reply = await CW_AI.chat(cwBuildPageMessages(meta, outline, pageIdx, ctxTitles), { temperature: 0.7 });
  const json = CW_AI.extractJson(reply);
  let parsed;
  try { parsed = JSON.parse(json); } catch (e) { throw new Error('第 ' + (pageIdx + 1) + ' 页 JSON 解析失败：' + e.message); }
  // 模型常把结果包一层 { page: {...} }（与大纲的 { outline: [...] } 同理），这里统一拆开拿真正的 page
  const raw = (parsed && typeof parsed.page === 'object' && parsed.page) ? parsed.page : parsed;
  const content = (raw.content && typeof raw.content === 'object') ? raw.content : {};
  // 题目搬到顶层，并去掉 content 里的重复副本
  const questions = cwNormalizeQuestions(content.questions);
  if (questions.length) delete content.questions;
  // 按版式校验必需字段：缺字段就判该页失败，不再静默渲染出空白页
  const missing = cwMissingFields(type, content, questions);
  if (missing.length) {
    throw new Error('第 ' + (pageIdx + 1) + ' 页缺少必需字段：' + missing.join('、'));
  }
  return {
    // 版式一律用大纲里的那个（老师在界面上看到并确认过的），不能用 CW_PLAN 按下标覆盖
    type,
    variant: item.variant,
    title: String(raw.title || item.title || ''),
    minutes: item.minutes,
    content,
    questions,
    language: item.language
  };
}

/** 完整生成：用已确认的大纲逐页生成；未传大纲时才让 AI 重新生成一份 */
async function cwGenerateAll(meta, onProgress, presetOutline) {
  // 1) 大纲：老师在大纲页改过的版本优先
  let outline;
  if (presetOutline && presetOutline.length) {
    outline = presetOutline;
    onProgress && onProgress({ phase: 'outline', current: 1, total: outline.length + 1, message: `按已确认的大纲生成（${outline.length} 页）` });
  } else {
    onProgress && onProgress({ phase: 'outline', current: 0, total: 0, message: 'AI 正在生成大纲…' });
    outline = await cwGenerateOutline(meta);
    onProgress && onProgress({ phase: 'outline', current: 1, total: outline.length + 1, message: `大纲生成完成（${outline.length} 页）` });
  }
  const total = outline.length + 1;

  // 2) 逐页
  const pages = [];
  for (let i = 0; i < outline.length; i++) {
    onProgress && onProgress({ phase: 'page', current: i + 1, total, message: `正在生成第 ${i + 1} / ${outline.length} 页（${outline[i].title}）…` });
    const item = outline[i];
    try {
      const page = await cwGeneratePage(meta, outline, i);
      page.status = 'ready';
      pages.push(page);
    } catch (e) {
      // 单页失败：插入占位页（沿用大纲的版式与标题），其余页不受影响
      pages.push({
        id: 'p' + (i + 1),
        type: item.type,
        variant: item.variant,
        title: item.title,
        minutes: item.minutes,
        language: item.language,
        status: 'failed',
        error: e.message,
        content: {},
        questions: []
      });
    }
  }

  onProgress && onProgress({ phase: 'done', current: total, total, message: '全部完成' });

  return {
    meta: { ...meta, topic: meta.topic },
    pages
  };
}

// 暴露给 app.js 用（无需重复定义 STAGE_GUIDE / SUBJECT_GUIDE）
if (typeof globalThis !== 'undefined') {
  globalThis.STAGE_GUIDE = STAGE_GUIDE;
  globalThis.SUBJECT_GUIDE = SUBJECT_GUIDE;
  globalThis.CW_PLAN = CW_PLAN;
}