/**
 * 考纲数据：CSP-J / CSP-S（CCF 非专业级软件能力认证）
 *
 * 来源：《全国青少年信息学奥林匹克系列竞赛大纲》（CCF NOI 科学委员会审定），
 *       入门级（2.1）与提高级（2.2）的知识点及难度系数均按大纲原文整理。
 * 说明：数据随仓库版本控制，不进数据库；每个知识点可直接作为一节课的选题。
 *
 * 结构：groups = 级别（入门级 / 提高级），每个级别含 topics = 章节（知识点）
 *   points 中的【X】为大纲标注的学习难度系数（范围 1~10）。
 *   CSP 只考 C++，故 topic.code 均为 C++ 写法；纯理论类知识点不附代码。
 */
const CW_CSP_SYLLABUS = {
  id: 'csp',
  name: 'CSP-J/S',
  fullName: 'CCF 非专业级软件能力认证',
  brief: '信奥系列 · C++ 语言 · 入门级 / 提高级',
  source: '《全国青少年信息学奥林匹克系列竞赛大纲》',
  sourceUrl: 'https://www.noi.cn/',
  languages: ['cpp'],
  groups: [
    /* ================= 入门级 CSP-J ================= */
    {
      id: 'csp-j',
      name: '入门级（CSP-J）',
      brief: '难度系数 1-5',
      goal: '掌握计算机基础知识、C++ 程序设计、常用数据结构与基础算法，能独立完成入门级难度的程序设计任务。',
      topics: [
        {
          id: 'j-env',
          name: '基础知识与编程环境',
          block: '基础知识与编程环境',
          points: [
            '计算机的基本构成：CPU、内存、I/O 设备【1】',
            'Windows、Linux 等操作系统的基本概念与常见操作【1】',
            '计算机网络和 Internet 的基本概念【1】',
            '计算机的历史和常见用途、NOI 活动历史与规则【1】',
            '位、字节与字【1】',
            '程序设计语言以及程序编译和运行的基本概念【1】',
            '使用图形界面新建、复制、删除、移动文件或目录【1】',
            '使用 Windows / Linux 系统下的集成开发环境【1】',
            'g++、gcc 等常见编译器的基本使用【1】'
          ]
        },
        {
          id: 'j-basicconcept',
          name: '程序基本概念',
          block: 'C++ 程序设计',
          points: [
            '标识符、关键字、常量、变量、字符串、表达式的概念【1】',
            '常量与变量的命名、定义及作用【1】',
            '头文件与名字空间的概念【2】',
            '编辑、编译、解释、调试的概念【2】'
          ],
          code: '#include <iostream>      // 头文件\nusing namespace std;     // 名字空间\n\nint main() {\n    const double PI = 3.14159;   // 常量\n    int radius = 5;              // 变量\n    cout << PI * radius * radius << endl;\n    return 0;\n}'
        },
        {
          id: 'j-datatype',
          name: '基本数据类型',
          block: 'C++ 程序设计',
          points: [
            '整数型：int、long long【1】',
            '实数型：float、double【1】',
            '字符型：char【1】',
            '布尔型：bool【1】',
            '各类型的取值范围与溢出问题'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    int a = 100;\n    long long b = 1234567890123LL;   // 大整数用 long long\n    double c = 3.14;\n    char d = \'A\';\n    bool e = true;\n\n    cout << a << " " << b << " " << c << " "\n         << d << " " << e << endl;\n    return 0;\n}'
        },
        {
          id: 'j-statement',
          name: '程序基本语句',
          block: 'C++ 程序设计',
          points: [
            'cin、scanf、cout、printf、赋值语句、复合语句【2】',
            'if 语句、switch 语句、多层条件语句【2】',
            'for 语句、while 语句、do while 语句【2】',
            '多层循环语句【3】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    // 输入输出\n    int n;\n    cin >> n;\n\n    // 分支\n    if (n % 2 == 0) cout << "偶数" << endl;\n    else cout << "奇数" << endl;\n\n    // 多层循环：打印乘法口诀表\n    for (int i = 1; i <= 9; i++) {\n        for (int j = 1; j <= i; j++)\n            cout << j << "x" << i << "=" << i * j << "\\t";\n        cout << endl;\n    }\n    return 0;\n}'
        },
        {
          id: 'j-operation',
          name: '基本运算',
          block: 'C++ 程序设计',
          points: [
            '算术运算：加、减、乘、除、整除、求余【1】',
            '关系运算：大于、大于等于、小于、小于等于、等于、不等于【1】',
            '逻辑运算：与（&&）、或（||）、非（!）【1】',
            '变量自增与自减运算【1】',
            '三目运算【1】',
            '位运算：与（&）、或（|）、非（~）、异或（^）、左移（<<）、右移（>>）【2】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    int a = 12, b = 10;\n    cout << a / b << " " << a % b << endl;   // 1 2，整除与求余\n    cout << (a & b) << " " << (a | b) << " " << (a ^ b) << endl;  // 8 14 6\n    cout << (a << 1) << " " << (a >> 1) << endl;                  // 24 6\n\n    int maxv = (a > b) ? a : b;    // 三目运算\n    cout << maxv << endl;          // 12\n    return 0;\n}'
        },
        {
          id: 'j-mathfunc',
          name: '数学库常用函数',
          block: 'C++ 程序设计',
          points: [
            '绝对值函数、四舍五入函数【3】',
            '下取整函数、上取整函数【3】',
            '平方根函数【3】',
            '常用三角函数、对数函数、指数函数【3】'
          ],
          code: '#include <iostream>\n#include <cmath>\nusing namespace std;\n\nint main() {\n    cout << abs(-8) << endl;         // 8\n    cout << sqrt(16) << endl;        // 4\n    cout << floor(3.7) << endl;      // 3，下取整\n    cout << ceil(3.2) << endl;       // 4，上取整\n    cout << round(3.5) << endl;      // 4，四舍五入\n    cout << pow(2, 10) << endl;      // 1024\n    cout << log10(1000) << endl;     // 3\n    return 0;\n}'
        },
        {
          id: 'j-structure',
          name: '结构化程序设计',
          block: 'C++ 程序设计',
          points: [
            '顺序结构、分支结构和循环结构【1】',
            '自顶向下、逐步求精的模块化程序设计【2】',
            '流程图的概念及流程图描述【2】'
          ]
        },
        {
          id: 'j-array',
          name: '数组',
          block: 'C++ 程序设计',
          points: [
            '数组与数组下标（下标从 0 开始）【1】',
            '数组的读入与输出【1】',
            '数组的遍历：求和、求最值、计数',
            '二维数组与多维数组【3】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    int a[5] = {88, 92, 75, 96, 81};\n\n    int sum = 0, maxv = a[0];\n    for (int i = 0; i < 5; i++) {\n        sum += a[i];\n        if (a[i] > maxv) maxv = a[i];\n    }\n    cout << "总分：" << sum << " 最高分：" << maxv << endl;\n\n    // 二维数组\n    int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};\n    for (int i = 0; i < 2; i++) {\n        for (int j = 0; j < 3; j++)\n            cout << grid[i][j] << " ";\n        cout << endl;\n    }\n    return 0;\n}'
        },
        {
          id: 'j-string',
          name: '字符串的处理',
          block: 'C++ 程序设计',
          points: [
            '字符数组与相关函数【2】',
            'string 类与相关函数【2】',
            '字符串的长度、查找、截取与拼接',
            '字符串与数字的相互转换'
          ],
          code: '#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string s = "Hello Python";\n\n    cout << s.length() << endl;          // 12\n    cout << s.find("Python") << endl;    // 6\n    cout << s.substr(0, 5) << endl;      // Hello\n    s.replace(6, 6, "World");\n    cout << s << endl;                   // Hello World\n\n    // 字符数组（C 风格）\n    char buf[20] = "abc";\n    cout << strlen(buf) << endl;         // 3\n    return 0;\n}'
        },
        {
          id: 'j-function',
          name: '函数与递归',
          block: 'C++ 程序设计',
          points: [
            '函数定义与调用、形参与实参【2】',
            '传值参数与传引用参数【3】',
            '常量与变量的作用范围【2】',
            '递归函数【2】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 传引用参数：函数内改动会影响原变量\nvoid addOne(int &x) {\n    x++;\n}\n\n// 递归：阶乘\nlong long fact(int n) {\n    if (n <= 1) return 1;        // 递归出口\n    return n * fact(n - 1);\n}\n\nint main() {\n    int a = 10;\n    addOne(a);\n    cout << a << endl;           // 11\n    cout << fact(5) << endl;     // 120\n    return 0;\n}'
        },
        {
          id: 'j-struct',
          name: '结构体与联合体',
          block: 'C++ 程序设计',
          points: [
            '结构体：把不同类型的数据组合在一起【3】',
            '结构体变量的定义与成员访问',
            '结构体数组与结构体排序',
            '联合体（union）的概念【3】'
          ],
          code: '#include <iostream>\n#include <string>\n#include <algorithm>\nusing namespace std;\n\nstruct Student {\n    string name;\n    int score;\n};\n\n// 按成绩从高到低排序\nbool cmp(Student a, Student b) {\n    return a.score > b.score;\n}\n\nint main() {\n    Student arr[3] = {{"小派", 92}, {"小明", 88}, {"小红", 95}};\n    sort(arr, arr + 3, cmp);\n    for (int i = 0; i < 3; i++)\n        cout << arr[i].name << ": " << arr[i].score << endl;\n    return 0;\n}'
        },
        {
          id: 'j-pointer',
          name: '指针类型',
          block: 'C++ 程序设计',
          points: [
            '指针的概念与定义【4】',
            '取地址与解引用',
            '基于指针的数组访问【4】',
            '字符指针【4】',
            '指向结构体的指针【4】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nstruct Point { int x, y; };\n\nint main() {\n    int a = 10;\n    int *p = &a;          // p 保存 a 的地址\n    *p = 20;              // 通过指针修改 a\n    cout << a << endl;    // 20\n\n    int arr[3] = {1, 2, 3};\n    int *q = arr;\n    cout << *(q + 1) << endl;    // 2，基于指针访问数组\n\n    Point pt = {3, 4};\n    Point *pp = &pt;\n    cout << pp->x << "," << pp->y << endl;   // 3,4\n    return 0;\n}'
        },
        {
          id: 'j-file',
          name: '文件及基本读写',
          block: 'C++ 程序设计',
          points: [
            '文件的基本概念、文本文件的基本操作【2】',
            '文本文件类型与二进制文件类型【2】',
            '文件重定向、文件读写等操作【2】',
            '常用写法：freopen 重定向与 fstream'
          ],
          code: '#include <iostream>\n#include <fstream>\nusing namespace std;\n\nint main() {\n    // 写入文件\n    ofstream fout("score.txt");\n    fout << "xiaopai 92" << endl;\n    fout.close();\n\n    // 读取文件\n    ifstream fin("score.txt");\n    string name;\n    int score;\n    while (fin >> name >> score) {\n        cout << name << " 的成绩是 " << score << endl;\n    }\n    fin.close();\n    return 0;\n}'
        },
        {
          id: 'j-stl',
          name: 'STL 模板',
          block: 'C++ 程序设计',
          points: [
            '算法模板库中的函数：min、max、swap、sort【3】',
            '容器：栈（stack）、队列（queue）、链表（list）、向量（vector）【4】',
            '容器的常用操作：push、pop、size、empty',
            '排序的自定义比较函数'
          ],
          code: '#include <iostream>\n#include <vector>\n#include <algorithm>\n#include <stack>\nusing namespace std;\n\nint main() {\n    vector<int> v = {5, 2, 9, 1};\n    sort(v.begin(), v.end());              // 从小到大排序\n    for (int x : v) cout << x << " ";      // 1 2 5 9\n    cout << endl;\n\n    cout << max(3, 9) << " " << min(3, 9) << endl;\n\n    stack<int> st;\n    st.push(1);\n    st.push(2);\n    cout << st.top() << endl;    // 2，后进先出\n    st.pop();\n    cout << st.top() << endl;    // 1\n    return 0;\n}'
        },
        {
          id: 'j-linear',
          name: '线性结构（链表、栈、队列）',
          block: '数据结构',
          points: [
            '链表：单链表、双向链表、循环链表【3】',
            '栈：后进先出（LIFO）【3】',
            '队列：先进先出（FIFO）【3】',
            '典型应用：括号匹配、表达式求值、模拟'
          ],
          code: '#include <iostream>\n#include <stack>\nusing namespace std;\n\n// 用栈判断括号是否匹配\nbool check(string s) {\n    stack<char> st;\n    for (char c : s) {\n        if (c == \'(\' || c == \'[\' || c == \'{\') st.push(c);\n        else {\n            if (st.empty()) return false;\n            char t = st.top();\n            if ((c == \')\' && t != \'(\') ||\n                (c == \']\' && t != \'[\') ||\n                (c == \'}\' && t != \'{\')) return false;\n            st.pop();\n        }\n    }\n    return st.empty();\n}\n\nint main() {\n    cout << check("([{}])") << endl;   // 1，匹配\n    cout << check("([)]") << endl;     // 0，不匹配\n    return 0;\n}'
        },
        {
          id: 'j-tree',
          name: '简单树',
          block: '数据结构',
          points: [
            '树的定义与相关概念【3】',
            '树的表示与存储【4】',
            '二叉树的定义与基本性质【3】',
            '二叉树的表示与存储【4】',
            '二叉树的遍历：前序、中序、后序【4】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 二叉树节点\nstruct Node {\n    char val;\n    Node *left, *right;\n    Node(char v) : val(v), left(NULL), right(NULL) {}\n};\n\n// 前序遍历：根 左 右\nvoid preorder(Node *root) {\n    if (!root) return;\n    cout << root->val << " ";\n    preorder(root->left);\n    preorder(root->right);\n}\n\n// 中序遍历：左 根 右\nvoid inorder(Node *root) {\n    if (!root) return;\n    inorder(root->left);\n    cout << root->val << " ";\n    inorder(root->right);\n}'
        },
        {
          id: 'j-specialtree',
          name: '特殊树（完全二叉树、哈夫曼树、二叉搜索树）',
          block: '数据结构',
          points: [
            '完全二叉树的定义与基本性质【4】',
            '完全二叉树的数组表示法（i 的孩子为 2i、2i+1）【4】',
            '哈夫曼树的定义和构造、哈夫曼编码【4】',
            '二叉搜索树的定义和构造【4】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 完全二叉树的数组表示：下标从 1 开始\nchar tree[10] = {\' \', \'A\', \'B\', \'C\', \'D\', \'E\'};\n\n// 节点 i 的左孩子是 2i，右孩子是 2i+1，父节点是 i/2\nint main() {\n    int i = 1;\n    cout << tree[i] << " 的左孩子：" << tree[2 * i] << endl;   // A 的左孩子 B\n    cout << tree[i] << " 的右孩子：" << tree[2 * i + 1] << endl; // A 的右孩子 C\n    return 0;\n}'
        },
        {
          id: 'j-graph',
          name: '简单图',
          block: '数据结构',
          points: [
            '图的定义与相关概念：顶点、边、度、路径、连通【3】',
            '有向图与无向图、带权图',
            '图的表示与存储：邻接矩阵【4】',
            '图的表示与存储：邻接表【4】'
          ],
          code: '#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    int n = 4;\n\n    // 邻接矩阵\n    int g[5][5] = {0};\n    int edges[4][2] = {{0, 1}, {0, 2}, {1, 3}, {2, 3}};\n    for (int i = 0; i < 4; i++) {\n        int u = edges[i][0], v = edges[i][1];\n        g[u][v] = g[v][u] = 1;      // 无向图对称\n    }\n\n    // 邻接表\n    vector<int> adj[5];\n    for (int i = 0; i < 4; i++) {\n        int u = edges[i][0], v = edges[i][1];\n        adj[u].push_back(v);\n        adj[v].push_back(u);\n    }\n\n    for (int v : adj[0]) cout << v << " ";   // 0 的邻居：1 2\n    return 0;\n}'
        },
        {
          id: 'j-algoconcept',
          name: '算法概念与描述',
          block: '算法',
          points: [
            '算法概念【1】',
            '算法描述：自然语言描述、流程图描述、伪代码描述【2】',
            '算法的三种基本结构：顺序、分支、循环'
          ]
        },
        {
          id: 'j-entryalgo',
          name: '入门算法（枚举法、模拟法）',
          block: '算法',
          points: [
            '枚举法：逐一列举所有可能的情况【1】',
            '模拟法：按题意逐步模拟过程【1】',
            '枚举范围的确定与剪枝优化'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 枚举法：找出 2~50 之间的所有素数\nint main() {\n    for (int n = 2; n <= 50; n++) {\n        bool isPrime = true;\n        for (int i = 2; i * i <= n; i++) {\n            if (n % i == 0) { isPrime = false; break; }\n        }\n        if (isPrime) cout << n << " ";\n    }\n    return 0;\n}'
        },
        {
          id: 'j-basicalgo',
          name: '基础算法（贪心、递推、递归、二分、倍增）',
          block: '算法',
          points: [
            '贪心法：每步取当前最优【3】',
            '递推法：由已知推出未知【3】',
            '递归法：函数自己调用自己，需要递归出口【4】',
            '二分法：在有序区间中快速查找【4】',
            '倍增法：以 2 的幂为步长逼近答案【4】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 二分查找：在有序数组中查找目标值\nint binarySearch(int arr[], int n, int target) {\n    int left = 0, right = n - 1;\n    while (left <= right) {\n        int mid = left + (right - left) / 2;\n        if (arr[mid] == target) return mid;\n        else if (arr[mid] < target) left = mid + 1;\n        else right = mid - 1;\n    }\n    return -1;      // 没找到\n}\n\nint main() {\n    int a[7] = {1, 3, 5, 7, 9, 11, 13};\n    cout << binarySearch(a, 7, 7) << endl;    // 3\n    return 0;\n}'
        },
        {
          id: 'j-bignum',
          name: '数值处理算法（高精度）',
          block: '算法',
          points: [
            '高精度的加法【4】',
            '高精度的减法【4】',
            '高精度的乘法【4】',
            '高精度整数除以单精度整数的商和余数【4】'
          ],
          code: '#include <iostream>\n#include <vector>\nusing namespace std;\n\n// 高精度加法：用数组逐位模拟，低位存在数组前面\nvector<int> add(vector<int> &A, vector<int> &B) {\n    vector<int> C;\n    int t = 0;                            // 进位\n    for (int i = 0; i < A.size() || i < B.size(); i++) {\n        if (i < A.size()) t += A[i];\n        if (i < B.size()) t += B[i];\n        C.push_back(t % 10);\n        t /= 10;\n    }\n    if (t) C.push_back(t);\n    return C;                             // 结果逆序存放\n}'
        },
        {
          id: 'j-sortalgo',
          name: '排序算法',
          block: '算法',
          points: [
            '排序的基本概念【3】',
            '冒泡排序【3】',
            '选择排序【3】',
            '插入排序【3】',
            '计数排序【3】',
            '各排序算法的时间复杂度与稳定性对比'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 冒泡排序\nvoid bubbleSort(int a[], int n) {\n    for (int i = 0; i < n - 1; i++) {\n        for (int j = 0; j < n - 1 - i; j++) {\n            if (a[j] > a[j + 1]) {\n                int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t;\n            }\n        }\n    }\n}\n\nint main() {\n    int a[6] = {5, 2, 9, 1, 5, 6};\n    bubbleSort(a, 6);\n    for (int i = 0; i < 6; i++) cout << a[i] << " ";   // 1 2 5 5 6 9\n    return 0;\n}'
        },
        {
          id: 'j-search',
          name: '搜索算法（DFS、BFS）',
          block: '算法',
          points: [
            '深度优先搜索：一条路走到头再回退【5】',
            '广度优先搜索：一层一层向外扩展【5】',
            '访问标记与边界判断',
            'BFS 求最短步数（边权相同时）'
          ],
          code: '#include <iostream>\n#include <vector>\n#include <queue>\nusing namespace std;\n\nvector<int> adj[6];\nbool visited[6];\n\n// 深度优先搜索\nvoid dfs(int u) {\n    visited[u] = true;\n    cout << u << " ";\n    for (int v : adj[u])\n        if (!visited[v]) dfs(v);\n}\n\n// 广度优先搜索\nvoid bfs(int start) {\n    queue<int> q;\n    q.push(start);\n    visited[start] = true;\n    while (!q.empty()) {\n        int u = q.front(); q.pop();\n        cout << u << " ";\n        for (int v : adj[u])\n            if (!visited[v]) { visited[v] = true; q.push(v); }\n    }\n}'
        },
        {
          id: 'j-graphalgo',
          name: '图论算法（遍历、泛洪算法）',
          block: '算法',
          points: [
            '深度优先遍历【4】',
            '广度优先遍历【4】',
            '泛洪算法（flood fill）【5】',
            '网格图上的连通块计数与最短路径'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint grid[5][5] = {\n    {1, 1, 0, 0, 0},\n    {1, 1, 0, 0, 1},\n    {0, 0, 0, 1, 1},\n    {0, 0, 0, 0, 0},\n    {1, 0, 0, 0, 1}\n};\n\n// 泛洪算法：向四个方向扩散，把连通的陆地标记掉\nvoid flood(int i, int j) {\n    if (i < 0 || i >= 5 || j < 0 || j >= 5 || grid[i][j] == 0) return;\n    grid[i][j] = 0;\n    flood(i + 1, j); flood(i - 1, j);\n    flood(i, j + 1); flood(i, j - 1);\n}\n\nint main() {\n    int count = 0;\n    for (int i = 0; i < 5; i++)\n        for (int j = 0; j < 5; j++)\n            if (grid[i][j] == 1) { count++; flood(i, j); }\n    cout << "岛屿数量：" << count << endl;   // 4\n    return 0;\n}'
        },
        {
          id: 'j-dp',
          name: '动态规划',
          block: '算法',
          points: [
            '动态规划的基本思路【4】',
            '简单一维动态规划【4】',
            '简单背包类型动态规划【5】',
            '简单区间类型动态规划【5】',
            '状态设计与状态转移方程'
          ],
          code: '#include <iostream>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    // 一维 DP：爬楼梯，每次走 1 级或 2 级\n    int n = 5;\n    int dp[10];\n    dp[0] = 1; dp[1] = 1;\n    for (int i = 2; i <= n; i++)\n        dp[i] = dp[i - 1] + dp[i - 2];\n    cout << dp[n] << endl;      // 8\n\n    // 0-1 背包：容量 5，物品重量 {1,2,3}，价值 {15,20,30}\n    int cap = 5;\n    int w[3] = {1, 2, 3}, v[3] = {15, 20, 30};\n    int f[10] = {0};\n    for (int i = 0; i < 3; i++)\n        for (int c = cap; c >= w[i]; c--)          // 倒序保证每件只用一次\n            f[c] = max(f[c], f[c - w[i]] + v[i]);\n    cout << f[cap] << endl;     // 50\n    return 0;\n}'
        },
        {
          id: 'j-number',
          name: '数及其运算',
          block: '数学与其他',
          points: [
            '自然数、整数、有理数、实数及其算术运算【1】',
            '进制与进制转换：二进制、八进制、十进制、十六进制【1】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    int num = 45;\n    cout << num << endl;      // 45，十进制\n    cout << oct << num << endl;   // 55，八进制\n    cout << hex << num << endl;   // 2d，十六进制\n    return 0;\n}'
        },
        {
          id: 'j-elementary',
          name: '初等数学',
          block: '数学与其他',
          points: [
            '代数（初中部分）【1】',
            '几何（初中部分）【1】',
            '几何量在程序中的计算：距离、面积'
          ]
        },
        {
          id: 'j-numtheory',
          name: '初等数论',
          block: '数学与其他',
          points: [
            '整除、因数、倍数、指数、质数、合数【3】',
            '取整【3】',
            '模运算与同余【3】',
            '整数唯一分解定理【3】',
            '辗转相除法（欧几里得算法）【3】',
            '素数筛法：埃氏筛法与线性筛法【4】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 辗转相除法求最大公约数\nint gcd(int a, int b) {\n    while (b != 0) {\n        int t = a % b;\n        a = b;\n        b = t;\n    }\n    return a;\n}\n\n// 埃氏筛法：筛出 n 以内的素数\nbool isPrime[101];\nvoid sieve(int n) {\n    for (int i = 2; i <= n; i++) isPrime[i] = true;\n    for (int i = 2; i * i <= n; i++)\n        if (isPrime[i])\n            for (int j = i * i; j <= n; j += i)\n                isPrime[j] = false;\n}\n\nint main() {\n    cout << gcd(48, 18) << endl;    // 6\n    sieve(30);\n    for (int i = 2; i <= 30; i++) if (isPrime[i]) cout << i << " ";\n    return 0;\n}'
        },
        {
          id: 'j-combinatorics',
          name: '离散与组合数学',
          block: '数学与其他',
          points: [
            '集合【2】',
            '加法原理【2】',
            '乘法原理【2】',
            '排列【4】',
            '组合【4】',
            '杨辉三角【4】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\n// 杨辉三角：第 i 行第 j 个数即组合数 C(i, j)\nint main() {\n    int c[10][10] = {0};\n    for (int i = 0; i <= 8; i++) {\n        c[i][0] = c[i][i] = 1;\n        for (int j = 1; j < i; j++)\n            c[i][j] = c[i - 1][j - 1] + c[i - 1][j];\n    }\n    cout << "C(7,3) = " << c[7][3] << endl;    // 35\n    return 0;\n}'
        },
        {
          id: 'j-encoding',
          name: '其他（ASCII 码、格雷码）',
          block: '数学与其他',
          points: [
            'ASCII 码：空格 32、"0" 48、"A" 65、"a" 97【2】',
            '格雷码：相邻编码只差一位【2】',
            '二进制与格雷码的相互转换'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint main() {\n    // ASCII 码互转\n    cout << (int)\'A\' << endl;          // 65\n    cout << (char)97 << endl;           // a\n    cout << (char)(\'a\' - 32) << endl;   // A，小写转大写\n\n    // 二进制转格雷码：g = b ^ (b >> 1)\n    for (int i = 0; i < 4; i++) {\n        int g = i ^ (i >> 1);\n        cout << g << " ";               // 0 1 3 2\n    }\n    return 0;\n}'
        }
      ]
    },

    /* ================= 提高级 CSP-S ================= */
    {
      id: 'csp-s',
      name: '提高级（CSP-S）',
      brief: '难度系数 5-8',
      goal: '掌握类与 STL、进阶数据结构与算法，能使用图论、动态规划等知识解决提高级难度的程序设计任务。',
      topics: [
        {
          id: 's-env',
          name: '基础知识与编程环境',
          block: '基础知识与编程环境',
          points: [
            'Linux 系统终端中常用的文件与目录操作命令【5】',
            'Linux 系统下常见文本编辑工具的使用【5】',
            'g++、gcc 等编译器与相关编译选项【5】',
            '在 Linux 系统终端中运行程序，使用 time 命令查看程序用时【5】',
            '调试工具 GDB 的使用【5】'
          ]
        },
        {
          id: 's-class',
          name: '类（class）',
          block: 'C++ 程序设计',
          points: [
            '类的概念及简单应用【6】',
            '成员函数和运算符重载【6】',
            '构造与析构、访问控制'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nclass Vec2 {\npublic:\n    int x, y;\n\n    Vec2(int x = 0, int y = 0) : x(x), y(y) {}   // 构造函数\n\n    // 运算符重载：向量相加\n    Vec2 operator+(const Vec2 &o) const {\n        return Vec2(x + o.x, y + o.y);\n    }\n\n    void show() const {\n        cout << "(" << x << "," << y << ")" << endl;\n    }\n};\n\nint main() {\n    Vec2 a(1, 2), b(3, 4);\n    (a + b).show();       // (4,6)\n    return 0;\n}'
        },
        {
          id: 's-stl',
          name: 'STL 模板',
          block: 'C++ 程序设计',
          points: [
            '容器（container）和迭代器（iterator）【5】',
            '对（pair）、元组（tuple）【5】',
            '集合（set）、多重集合（multiset）【5】',
            '双端队列（deque）、优先队列（priority_queue）【5】',
            '映射（map）、多重映射（multimap）【5】',
            '算法模板库中的常用函数【5】'
          ],
          code: '#include <iostream>\n#include <set>\n#include <map>\n#include <queue>\nusing namespace std;\n\nint main() {\n    // set：自动去重并排序\n    set<int> s = {5, 2, 9, 2};\n    for (int x : s) cout << x << " ";     // 2 5 9\n    cout << endl;\n\n    // map：键值对\n    map<string, int> score;\n    score["xiaopai"] = 92;\n    cout << score["xiaopai"] << endl;     // 92\n\n    // 优先队列：默认大根堆\n    priority_queue<int> pq;\n    pq.push(3);\n    pq.push(9);\n    cout << pq.top() << endl;             // 9\n    return 0;\n}'
        },
        {
          id: 's-linear',
          name: '线性结构（双端栈、双端队列、单调队列）',
          block: '数据结构',
          points: [
            '双端栈【5】',
            '双端队列【5】',
            '单调队列：求滑动窗口最值【5】',
            '单调队列的复杂度优势 O(n)'
          ],
          code: '#include <iostream>\n#include <deque>\nusing namespace std;\n\n// 单调队列：求长度为 k 的滑动窗口最大值\nint a[8] = {1, 3, -1, -3, 5, 3, 6, 7};\n\nint main() {\n    int n = 8, k = 3;\n    deque<int> dq;        // 存下标，对应值单调递减\n    for (int i = 0; i < n; i++) {\n        if (!dq.empty() && dq.front() <= i - k) dq.pop_front();   // 窗口左移\n        while (!dq.empty() && a[dq.back()] <= a[i]) dq.pop_back(); // 保持单调\n        dq.push_back(i);\n        if (i >= k - 1) cout << a[dq.front()] << " ";   // 3 3 5 5 6 7\n    }\n    return 0;\n}'
        },
        {
          id: 's-pq-st',
          name: '优先队列与 ST 表',
          block: '数据结构',
          points: [
            '优先队列（堆）的实现与使用【6】',
            'ST 表（Sparse Table）：静态区间最值查询【6】',
            'ST 表的倍增预处理与 O(1) 查询',
            '适用条件：数据不修改'
          ],
          code: '#include <iostream>\n#include <cmath>\nusing namespace std;\n\n// ST 表：静态区间最大值查询，O(n log n) 预处理，O(1) 查询\nint a[10] = {0, 5, 3, 8, 1, 9, 2, 7};\nint st[10][4];       // st[i][j]：从 i 开始长度 2^j 的区间最值\n\nint main() {\n    int n = 7;\n    for (int i = 1; i <= n; i++) st[i][0] = a[i];\n    for (int j = 1; (1 << j) <= n; j++)\n        for (int i = 1; i + (1 << j) - 1 <= n; i++)\n            st[i][j] = max(st[i][j - 1], st[i + (1 << (j - 1))][j - 1]);\n\n    int l = 2, r = 6;\n    int k = log2(r - l + 1);\n    cout << max(st[l][k], st[r - (1 << k) + 1][k]) << endl;   // 9\n    return 0;\n}'
        },
        {
          id: 's-unionfind',
          name: '并查集',
          block: '数据结构',
          points: [
            '并查集：维护元素所属集合【6】',
            '路径压缩与按秩合并',
            '判断两个元素是否属于同一集合',
            '并查集的复杂度近似 O(1)'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint parent[100];\n\nint find(int x) {\n    if (parent[x] != x)\n        parent[x] = find(parent[x]);    // 路径压缩\n    return parent[x];\n}\n\nvoid unite(int a, int b) {\n    parent[find(a)] = find(b);\n}\n\nint main() {\n    for (int i = 1; i <= 10; i++) parent[i] = i;\n    unite(1, 2);\n    unite(3, 4);\n    cout << (find(1) == find(2)) << endl;   // 1，在同一集合\n    cout << (find(1) == find(3)) << endl;   // 0，不在同一集合\n    return 0;\n}'
        },
        {
          id: 's-childsibling',
          name: '树的孩子兄弟表示法',
          block: '数据结构',
          points: [
            '孩子兄弟表示法：左指针指向第一个孩子，右指针指向下一个兄弟【6】',
            '多叉树转二叉树',
            '基于孩子兄弟表示法的遍历'
          ]
        },
        {
          id: 's-binaryheap',
          name: '二叉堆',
          block: '数据结构',
          points: [
            '二叉堆的结构性质：完全二叉树 + 堆序性质【6】',
            '用数组实现堆',
            '上浮与下沉操作',
            '建堆与堆排序'
          ],
          code: '#include <iostream>\n#include <algorithm>\nusing namespace std;\n\n// 大根堆：数组从下标 1 开始，父节点 i/2，孩子 2i、2i+1\nint heap[100];\nint sz = 0;\n\nvoid push(int x) {\n    heap[++sz] = x;\n    int i = sz;\n    while (i > 1 && heap[i] > heap[i / 2]) {   // 上浮\n        swap(heap[i], heap[i / 2]);\n        i /= 2;\n    }\n}\n\nint top() { return heap[1]; }\n\nvoid pop() {\n    heap[1] = heap[sz--];\n    int i = 1;\n    while (true) {                             // 下沉\n        int l = 2 * i, r = 2 * i + 1, big = i;\n        if (l <= sz && heap[l] > heap[big]) big = l;\n        if (r <= sz && heap[r] > heap[big]) big = r;\n        if (big == i) break;\n        swap(heap[i], heap[big]);\n        i = big;\n    }\n}\n\nint main() {\n    push(3); push(9); push(5);\n    cout << top() << endl;      // 9\n    return 0;\n}'
        },
        {
          id: 's-bit',
          name: '树状数组',
          block: '数据结构',
          points: [
            '树状数组：单点修改 + 前缀和查询【6】',
            'lowbit 运算',
            '区间和的求法',
            '复杂度 O(log n)'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint n = 8;\nint tree[10];\n\nint lowbit(int x) { return x & (-x); }\n\n// 单点修改：a[i] 加上 v\nvoid update(int i, int v) {\n    while (i <= n) {\n        tree[i] += v;\n        i += lowbit(i);\n    }\n}\n\n// 查询前缀和 a[1..i]\nint query(int i) {\n    int s = 0;\n    while (i > 0) {\n        s += tree[i];\n        i -= lowbit(i);\n    }\n    return s;\n}\n\nint main() {\n    for (int i = 1; i <= n; i++) update(i, i);   // 数组为 1..8\n    cout << query(5) << endl;              // 15，1+2+3+4+5\n    cout << query(5) - query(2) << endl;   // 12，区间 a[3..5] 的和\n    return 0;\n}'
        },
        {
          id: 's-segtree',
          name: '线段树',
          block: '数据结构',
          points: [
            '线段树：区间修改与区间查询【6】',
            '懒标记（lazy tag）与下传',
            '建树、单点修改、区间查询',
            '复杂度 O(log n)'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint a[6] = {0, 1, 3, 5, 7, 9};\nint tree[25];       // 线段树数组开到 4*n\n\n// 建树：节点 p 维护区间 [l, r]\nvoid build(int p, int l, int r) {\n    if (l == r) { tree[p] = a[l]; return; }\n    int mid = (l + r) / 2;\n    build(p * 2, l, mid);\n    build(p * 2 + 1, mid + 1, r);\n    tree[p] = tree[p * 2] + tree[p * 2 + 1];\n}\n\n// 区间查询 [ql, qr] 的和\nint query(int p, int l, int r, int ql, int qr) {\n    if (ql <= l && r <= qr) return tree[p];\n    int mid = (l + r) / 2, sum = 0;\n    if (ql <= mid) sum += query(p * 2, l, mid, ql, qr);\n    if (qr > mid) sum += query(p * 2 + 1, mid + 1, r, ql, qr);\n    return sum;\n}\n\nint main() {\n    build(1, 1, 5);\n    cout << query(1, 1, 5, 2, 4) << endl;   // 15，3+5+7\n    return 0;\n}'
        },
        {
          id: 's-trie',
          name: '字典树（Trie 树）',
          block: '数据结构',
          points: [
            '字典树的定义与结构【6】',
            '插入与查询字符串',
            '前缀匹配与统计',
            '空间换时间的思想'
          ],
          code: '#include <iostream>\n#include <string>\nusing namespace std;\n\nint trie[100][26];\nbool isEnd[100];\nint tot = 0;\n\n// 插入字符串\nvoid insert(string s) {\n    int p = 0;\n    for (char c : s) {\n        int idx = c - \'a\';\n        if (!trie[p][idx]) trie[p][idx] = ++tot;   // 新建节点\n        p = trie[p][idx];\n    }\n    isEnd[p] = true;\n}\n\n// 查询字符串是否存在\nbool query(string s) {\n    int p = 0;\n    for (char c : s) {\n        int idx = c - \'a\';\n        if (!trie[p][idx]) return false;\n        p = trie[p][idx];\n    }\n    return isEnd[p];\n}\n\nint main() {\n    insert("apple");\n    insert("app");\n    cout << query("app") << endl;      // 1\n    cout << query("appl") << endl;     // 0\n    return 0;\n}'
        },
        {
          id: 's-cartesiantree',
          name: '笛卡尔树',
          block: '数据结构',
          points: [
            '笛卡尔树的定义：同时满足二叉搜索树与堆性质【7】',
            '用单调栈线性建树',
            '笛卡尔树与 RMQ 的关系'
          ]
        },
        {
          id: 's-balancedtree',
          name: '平衡树（AVL、treap、splay）',
          block: '数据结构',
          points: [
            '二叉搜索树退化成链的问题【8】',
            'AVL 树的旋转与平衡因子',
            'treap 的随机优先级',
            'splay 的伸展操作'
          ]
        },
        {
          id: 's-commongraph',
          name: '常见图',
          block: '数据结构',
          points: [
            '稀疏图【5】',
            '偶图（二分图）【6】',
            '欧拉图【6】',
            '有向无环图【6】',
            '连通图与强连通图【7】',
            '双连通图【7】'
          ]
        },
        {
          id: 's-hash',
          name: '哈希表',
          block: '数据结构',
          points: [
            '数值哈希函数构造【5】',
            '字符串哈希函数构造【6】',
            '哈希冲突的常用处理方法：链地址法、开放地址法【6】',
            '哈希表的应用：快速判重、字符串匹配'
          ],
          code: '#include <iostream>\n#include <string>\nusing namespace std;\n\n// 字符串哈希：把字符串映射成整数\nconst int MOD = 1000000007;\nconst int BASE = 131;\n\nlong long strHash(string s) {\n    long long h = 0;\n    for (char c : s)\n        h = (h * BASE + c) % MOD;\n    return h;\n}\n\nint main() {\n    cout << strHash("hello") << endl;\n    cout << (strHash("hello") == strHash("hello")) << endl;   // 1\n    cout << (strHash("hello") == strHash("world")) << endl;   // 0\n    return 0;\n}'
        },
        {
          id: 's-complexity',
          name: '复杂度分析',
          block: '算法',
          points: [
            '时间复杂度分析【6】',
            '空间复杂度分析【6】',
            '常见复杂度量级的增长对比',
            '根据数据规模反推可用的复杂度'
          ]
        },
        {
          id: 's-discretize',
          name: '离散化',
          block: '算法',
          points: [
            '离散化的思想：大范围数值映射到小范围下标【6】',
            '排序 + 去重 + 二分查找的实现步骤',
            '离散化在树状数组、线段树中的应用'
          ],
          code: '#include <iostream>\n#include <algorithm>\nusing namespace std;\n\n// 离散化：把大数值映射成 1..m 的下标\nint a[10] = {1000000, 5, 999999, 5, 12345};\nint b[10], m;\n\nint getId(int x) {\n    return lower_bound(b + 1, b + m + 1, x) - b;   // 二分查找下标\n}\n\nint main() {\n    int n = 5;\n    for (int i = 1; i <= n; i++) b[i] = a[i - 1];\n    sort(b + 1, b + n + 1);\n    m = unique(b + 1, b + n + 1) - b - 1;    // 去重，m = 4\n\n    for (int i = 0; i < n; i++)\n        cout << a[i] << " -> " << getId(a[i]) << endl;\n    return 0;\n}'
        },
        {
          id: 's-divide',
          name: '分治算法',
          block: '算法',
          points: [
            '分治的思想：分、治、合【6】',
            '分治的适用条件与复杂度分析',
            '经典应用：归并排序、快速排序、二分'
          ]
        },
        {
          id: 's-sortalgo',
          name: '排序算法（进阶）',
          block: '算法',
          points: [
            '归并排序【5】',
            '快速排序【5】',
            '堆排序【6】',
            '桶排序【5】',
            '基数排序【6】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\nint tmp[100];\n\n// 归并排序：分治 + 线性合并\nvoid mergeSort(int a[], int l, int r) {\n    if (l >= r) return;\n    int mid = (l + r) / 2;\n    mergeSort(a, l, mid);\n    mergeSort(a, mid + 1, r);\n\n    int i = l, j = mid + 1, k = l;\n    while (i <= mid && j <= r)\n        tmp[k++] = (a[i] <= a[j]) ? a[i++] : a[j++];\n    while (i <= mid) tmp[k++] = a[i++];\n    while (j <= r)   tmp[k++] = a[j++];\n    for (int t = l; t <= r; t++) a[t] = tmp[t];\n}\n\nint main() {\n    int a[6] = {5, 2, 9, 1, 6, 3};\n    mergeSort(a, 0, 5);\n    for (int i = 0; i < 6; i++) cout << a[i] << " ";   // 1 2 3 5 6 9\n    return 0;\n}'
        },
        {
          id: 's-stringalgo',
          name: '字符串匹配：KMP 算法',
          block: '算法',
          points: [
            '暴力匹配的复杂度问题【5】',
            'KMP 的核心：next 数组（失配指针）',
            'next 数组的构造',
            'KMP 的时间复杂度 O(n + m)'
          ],
          code: '#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\n\n// 构造 next 数组：next[i] 表示前 i 个字符的最长相等前后缀长度\nvector<int> buildNext(string p) {\n    int m = p.size();\n    vector<int> nxt(m + 1, 0);\n    nxt[0] = -1;\n    int i = 0, j = -1;\n    while (i < m) {\n        if (j == -1 || p[i] == p[j]) nxt[++i] = ++j;\n        else j = nxt[j];\n    }\n    return nxt;\n}\n\n// 在主串 s 中查找模式串 p，返回首次出现的位置\nint kmp(string s, string p) {\n    vector<int> nxt = buildNext(p);\n    int i = 0, j = 0;\n    while (i < (int)s.size() && j < (int)p.size()) {\n        if (j == -1 || s[i] == p[j]) { i++; j++; }\n        else j = nxt[j];\n    }\n    return (j == (int)p.size()) ? i - j : -1;\n}\n\nint main() {\n    cout << kmp("ababcabcacbab", "abcac") << endl;   // 5\n    return 0;\n}'
        },
        {
          id: 's-searchopt',
          name: '搜索算法（剪枝与优化）',
          block: '算法',
          points: [
            '搜索的剪枝优化【6】',
            '记忆化搜索【6】',
            '启发式搜索【7】',
            '双向广度优先搜索【7】',
            '迭代加深搜索【7】'
          ],
          code: '#include <iostream>\n#include <cstring>\nusing namespace std;\n\n// 记忆化搜索：斐波那契数列\nlong long memo[100];\n\nlong long fib(int n) {\n    if (n <= 2) return 1;\n    if (memo[n] != -1) return memo[n];      // 已经算过，直接返回\n    return memo[n] = fib(n - 1) + fib(n - 2);\n}\n\nint main() {\n    memset(memo, -1, sizeof(memo));\n    cout << fib(50) << endl;    // 12586269025，无记忆化时会极慢\n    return 0;\n}'
        },
        {
          id: 's-graphalgo',
          name: '图论算法',
          block: '算法',
          points: [
            '最小生成树：Prim 和 Kruskal 等算法【6】',
            '次小生成树【7】',
            '单源最短路：Bellman-Ford、Dijkstra、SPFA 等算法【6】',
            '单源次短路【7】',
            'Floyd-Warshall 算法【6】',
            '有向无环图的拓扑排序【6】',
            '欧拉道路和欧拉回路【6】',
            '二分图的判定【6】',
            '强连通分量【7】',
            '割点、割边【7】',
            '树的重心、直径、DFS 序与欧拉序【6】',
            '树上差分、子树和与倍增【6】',
            '最近公共祖先【6】'
          ],
          code: '#include <iostream>\n#include <vector>\n#include <queue>\nusing namespace std;\n\ntypedef pair<int, int> PII;      // (距离, 顶点)\nconst int INF = 1e9;\n\n// Dijkstra 求单源最短路（堆优化）\nint n = 4;\nvector<PII> adj[5];\n\nvector<int> dijkstra(int start) {\n    vector<int> dist(n + 1, INF);\n    priority_queue<PII, vector<PII>, greater<PII>> pq;   // 小根堆\n    dist[start] = 0;\n    pq.push({0, start});\n\n    while (!pq.empty()) {\n        PII cur = pq.top(); pq.pop();\n        int d = cur.first, u = cur.second;\n        if (d > dist[u]) continue;                  // 过期状态跳过\n        for (PII e : adj[u]) {\n            int v = e.first, w = e.second;\n            if (dist[u] + w < dist[v]) {\n                dist[v] = dist[u] + w;\n                pq.push({dist[v], v});\n            }\n        }\n    }\n    return dist;\n}\n\nint main() {\n    adj[1].push_back({2, 5}); adj[2].push_back({1, 5});\n    adj[1].push_back({3, 1}); adj[3].push_back({1, 1});\n    adj[3].push_back({2, 3}); adj[2].push_back({3, 3});\n    adj[2].push_back({4, 4}); adj[4].push_back({2, 4});\n\n    vector<int> dist = dijkstra(1);\n    for (int i = 1; i <= n; i++) cout << i << ":" << dist[i] << " ";\n    // 1:0 2:4 3:1 4:8\n    return 0;\n}'
        },
        {
          id: 's-dp',
          name: '动态规划（提高级）',
          block: '算法',
          points: [
            '树型动态规划【6】',
            '状态压缩动态规划【7】',
            '动态规划的常用优化【8】',
            '状态设计与转移方程的设计技巧'
          ],
          code: '#include <iostream>\n#include <cstring>\n#include <algorithm>\nusing namespace std;\n\n// 状态压缩 DP：旅行商问题（TSP）\n// dp[S][i]：已访问集合为 S、当前在 i 的最小花费\nint n = 4;\nint w[4][4] = {\n    {0, 5, 1, 9},\n    {5, 0, 3, 4},\n    {1, 3, 0, 2},\n    {9, 4, 2, 0}\n};\nint dp[1 << 4][4];\n\nint main() {\n    memset(dp, 0x3f, sizeof(dp));\n    dp[1][0] = 0;                 // 从 0 号点出发\n\n    for (int S = 1; S < (1 << n); S++)\n        for (int u = 0; u < n; u++) {\n            if (!(S & (1 << u)) || dp[S][u] == 0x3f3f3f3f) continue;\n            for (int v = 0; v < n; v++) {\n                if (S & (1 << v)) continue;              // v 已访问\n                int nS = S | (1 << v);\n                dp[nS][v] = min(dp[nS][v], dp[S][u] + w[u][v]);\n            }\n        }\n\n    int ans = 0x3f3f3f3f;\n    for (int u = 1; u < n; u++)\n        ans = min(ans, dp[(1 << n) - 1][u] + w[u][0]);   // 回到起点\n    cout << ans << endl;    // 12，最优路线 0->2->3->1->0（1+2+4+5）\n    return 0;\n}'
        },
        {
          id: 's-elementary',
          name: '初等数学（高中部分）',
          block: '数学与其他',
          points: [
            '代数（高中部分）【5】',
            '几何（高中部分）【6】',
            '几何与代数的程序化求解'
          ]
        },
        {
          id: 's-numtheory',
          name: '初等数论',
          block: '数学与其他',
          points: [
            '同余式【5】',
            '欧拉定理和欧拉函数【7】',
            '费马小定理【7】',
            '威尔逊定理【7】',
            '裴蜀定理【7】',
            '模运算意义下的逆元【7】',
            '扩展欧几里得算法【7】',
            '中国剩余定理【7】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\ntypedef long long ll;\n\n// 快速幂：计算 a^b mod m\nll qpow(ll a, ll b, ll m) {\n    ll ans = 1 % m;\n    a %= m;\n    while (b) {\n        if (b & 1) ans = ans * a % m;\n        a = a * a % m;\n        b >>= 1;\n    }\n    return ans;\n}\n\n// 费马小定理求逆元（要求 m 为质数）\nll inv(ll a, ll m) {\n    return qpow(a, m - 2, m);\n}\n\nint main() {\n    cout << qpow(3, 20, 17) << endl;    // 13\n    cout << inv(3, 7) << endl;          // 5，因为 3*5 mod 7 = 1\n    return 0;\n}'
        },
        {
          id: 's-combinatorics',
          name: '离散与组合数学',
          block: '数学与其他',
          points: [
            '多重集合【6】',
            '等价类【6】',
            '多重集上的排列【6】',
            '多重集上的组合【6】',
            '错排列、圆排列【6】',
            '鸽巢原理【6】',
            '二项式定理【6】',
            '容斥原理【7】',
            '卡特兰（Catalan）数【7】'
          ],
          code: '#include <iostream>\nusing namespace std;\n\ntypedef long long ll;\nconst int MOD = 1000000007;\n\n// 快速幂求逆元\nll qpow(ll a, ll b) {\n    ll ans = 1;\n    while (b) {\n        if (b & 1) ans = ans * a % MOD;\n        a = a * a % MOD;\n        b >>= 1;\n    }\n    return ans;\n}\n\n// 组合数 C(n, m) = n! / (m!(n-m)!)，用逆元处理除法\nll C(int n, int m) {\n    if (m < 0 || m > n) return 0;\n    ll num = 1, den = 1;\n    for (int i = 1; i <= m; i++) {\n        num = num * (n - m + i) % MOD;\n        den = den * i % MOD;\n    }\n    return num * qpow(den, MOD - 2) % MOD;\n}\n\n// 卡特兰数：C(2n, n) / (n + 1)\nll catalan(int n) {\n    return C(2 * n, n) * qpow(n + 1, MOD - 2) % MOD;\n}\n\nint main() {\n    cout << C(5, 3) << endl;        // 10\n    cout << C(7, 3) << endl;        // 35\n    cout << catalan(3) << endl;     // 5\n    return 0;\n}'
        },
        {
          id: 's-linearalgebra',
          name: '线性代数',
          block: '数学与其他',
          points: [
            '向量与矩阵的概念【5】',
            '向量的运算【6】',
            '矩阵的初等变换【6】',
            '矩阵的运算：加法、减法、乘法与转置【6】',
            '特殊矩阵的概念：单位阵、三角阵、对称阵和稀疏矩阵【6】',
            '高斯消元法【7】'
          ],
          code: '#include <iostream>\n#include <cmath>\nusing namespace std;\n\n// 矩阵乘法\nint A[2][3] = {{1, 2, 3}, {4, 5, 6}};\nint B[3][2] = {{7, 8}, {9, 10}, {11, 12}};\nint C[2][2];\n\nint main() {\n    for (int i = 0; i < 2; i++)\n        for (int j = 0; j < 2; j++) {\n            C[i][j] = 0;\n            for (int k = 0; k < 3; k++)\n                C[i][j] += A[i][k] * B[k][j];\n        }\n\n    for (int i = 0; i < 2; i++) {\n        for (int j = 0; j < 2; j++) cout << C[i][j] << " ";\n        cout << endl;\n    }\n    // 58 64\n    // 139 154\n    return 0;\n}'
        }
      ]
    }
  ]
};

if (typeof globalThis !== 'undefined') globalThis.CW_CSP_SYLLABUS = CW_CSP_SYLLABUS;
