/**
 * 演示课件：Python 循环（90 分钟）
 * 这是 M1 的主交付物，同时充当渲染器的验证素材。
 * 内容必须真实：代码可运行、运行结果正确、题目难度合理。
 */
const CW_DEMO = {
  id: 'demo-python-loop',
  meta: {
    lang: 'python',
    stage: 'primary-high',
    topic: 'Python 循环：让电脑帮你重复做事',
    duration: 90,
    objectivesText: '',
    theme: 'clean'
  },
  pages: [
    {
      id: 'p1', type: 'cover', title: 'Python 循环', minutes: 1, status: 'ready',
      content: {
        subtitle: '让电脑帮你重复做事',
        meta: 'Python 入门班 · 第 8 课 · 90 分钟'
      }, questions: []
    },
    {
      id: 'p2', type: 'objectives', title: '🎯 今天你能学会', minutes: 2, status: 'ready',
      content: {
        items: [
          '我能说出 for 循环的作用',
          '我能用 range() 控制重复次数',
          '我能自己写一个重复任务'
        ]
      }, questions: []
    },
    {
      id: 'p3', type: 'hook', title: '🤔 先想一个问题', minutes: 5, status: 'ready',
      content: {
        question: '要让小派说 100 遍「你好」\n你要写多少行代码？',
        hint: '动手试 30 秒，再往下看 →'
      }, questions: []
    },
    {
      id: 'p4', type: 'concept', title: 'for 循环长什么样', minutes: 8, status: 'ready',
      content: {
        syntax: 'for i in range(3):\n    print("你好")',
        points: [
          'for = 对每一个',
          '冒号后面要缩进',
          '缩进的代码会重复执行'
        ]
      }, questions: []
    },
    {
      id: 'p5', type: 'code', variant: 'b', title: '💻 一起来写', minutes: 5, status: 'ready',
      content: {
        code: '# 打招呼机器人\nfor i in range(3):\n    print("你好，我是小派！")\n\nprint("说完啦~")',
        tip: '第 5 行没有缩进，所以它只在循环结束后跑 1 次',
        output: null
      }, questions: []
    },
    {
      id: 'p6', type: 'practice', variant: 'text', title: '💪 随堂练 1', minutes: 10, status: 'ready',
      content: {},
      questions: [
        { id: 'q1', text: '用 for 循环打印 3 遍「加油」', imageData: null, source: 'demo', bankId: null },
        { id: 'q2', text: '把 range(3) 改成 range(5)，输出会变几次？', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p7', type: 'concept', title: 'range() 怎么控制次数', minutes: 8, status: 'ready',
      content: {
        syntax: 'range(3)\nrange(1, 6)\nrange(2, 11, 2)',
        points: [
          '0, 1, 2',
          '1, 2, 3, 4, 5',
          '2, 4, 6, 8, 10'
        ]
      }, questions: []
    },
    {
      id: 'p8', type: 'code', variant: 'b', title: '▶ 改一改，看结果', minutes: 7, status: 'ready',
      content: {
        code: 'for i in range(1, 6):\n    print(i)',
        tip: 'range(1, 6) 从 1 开始，到 5 结束 —— 不含 6',
        output: '1\n2\n3\n4\n5'
      }, questions: []
    },
    {
      id: 'p9', type: 'practice', variant: 'text', title: '💪 随堂练 2', minutes: 12, status: 'ready',
      content: {},
      questions: [
        { id: 'q3', text: '打印 1 到 10', imageData: null, source: 'demo', bankId: null },
        { id: 'q4', text: '打印 10 到 1（倒着来）', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p10', type: 'practice', variant: 'text', title: '🧩 综合小任务', minutes: 15, status: 'ready',
      content: {},
      questions: [
        { id: 'q5', text: '打印一个 5 行的三角形：\n*\n* *\n* * *\n* * * *\n* * * * *', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p11', type: 'practice', variant: 'text', title: '⭐ 挑战一下', minutes: 5, status: 'ready',
      content: {},
      questions: [
        { id: 'q6', text: '打印乘法表第 3 行：3×1=3  3×2=6  ……  3×9=27', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p12', type: 'summary', title: '📌 今天我们学了', minutes: 5, status: 'ready',
      content: {
        points: [
          'for 循环 = 让代码重复执行',
          'range(n) 控制重复次数',
          '循环体必须缩进 4 个空格'
        ]
      }, questions: []
    },
    {
      id: 'p13', type: 'homework', title: '🏠 课后作业', minutes: 2, status: 'ready',
      content: {
        items: [
          '用 for 循环画一个 5 行的三角形',
          '预习：while 循环'
        ],
        submit: '下次课前交给老师'
      }, questions: []
    }
  ]
};
