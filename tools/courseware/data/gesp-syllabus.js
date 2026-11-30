/**
 * 考纲数据：GESP（CCF 编程能力等级认证）一至八级
 *
 * 来源：CCF GESP《C++&Python 认证标准》（gesp.ccf.org.cn），
 *       各级「知识内容」与「知识块」表按原文整理。
 * 说明：数据随仓库版本控制，不进数据库；每个知识点可直接作为一节课的选题。
 *
 * 结构：groups = 级别，每个级别含 topics = 章节（知识点）
 *   topic.code 为该知识点的典型代码示例（Python 写法，与工具默认语言一致；
 *   选 C++ 生成时由 AI 按同一知识点改写）。
 *   纯理论类知识点（计算机基础、网络、编码理论、复杂度分析等）不附代码。
 */
const CW_GESP_SYLLABUS = {
  id: 'gesp',
  name: 'GESP',
  fullName: 'CCF 编程能力等级认证（GESP）',
  brief: '中小学阶段 · C++ / Python 双语言 · 一至八级',
  source: 'CCF GESP《C++&Python 认证标准》',
  sourceUrl: 'https://gesp.ccf.org.cn/',
  languages: ['python', 'cpp'],
  groups: [
    /* ================= 一级 ================= */
    {
      id: 'gesp-1',
      name: '一级',
      brief: '顺序 / 分支 / 循环',
      goal: '掌握顺序、循环、分支的简单程序结构，可以使用集成开发环境进行编程与调试，完成单一功能的程序设计。',
      topics: [
        {
          id: 'g1-env',
          name: '计算机基础与编程环境',
          points: [
            '计算机的基本构成：CPU、内存、输入输出设备',
            'Windows / Linux 常见操作与文件管理',
            '集成开发环境的使用：新建、编辑、保存、编译、运行、调试',
            '程序设计语言与程序编译、解释的基本概念'
          ]
        },
        {
          id: 'g1-var',
          name: '变量与基本数据类型',
          points: [
            '变量的命名规则、定义与赋值',
            '基本数据类型：整型、浮点型、字符型、布尔型',
            '常量与变量的区别',
            '变量的自增与自减运算'
          ],
          code: '# 定义变量并赋值\nname = "小派"\nage = 10\nheight = 1.35\nis_student = True\n\nprint(name, age, height, is_student)\n\n# 变量的值可以改变\nage = age + 1          # age 变成 11\nprint("过生日啦，今年", age, "岁")'
        },
        {
          id: 'g1-io',
          name: '输入输出语句',
          points: [
            '输入语句：input() / cin，注意输入得到的是字符串',
            '输出语句：print() / cout',
            '输入数据的类型转换（int、float）',
            '程序的注释写法'
          ],
          code: '# 输入两个数，输出它们的和\nnum1 = int(input("请输入第一个数："))\nnum2 = int(input("请输入第二个数："))\n\nresult = num1 + num2\nprint("两数之和是：", result)'
        },
        {
          id: 'g1-op',
          name: '基本运算',
          points: [
            '算术运算：加、减、乘、除、整除、求余',
            '关系运算：大于、大于等于、小于、小于等于、等于、不等于',
            '逻辑运算：与、或、非',
            '运算符的优先级'
          ],
          code: 'a = 7\nb = 2\n\nprint(a + b)      # 9  加\nprint(a - b)      # 5  减\nprint(a * b)      # 14 乘\nprint(a / b)      # 3.5 除\nprint(a // b)     # 3  整除（只要商）\nprint(a % b)      # 1  求余（只要余数）\n\n# 关系运算得到布尔值\nprint(a > b)                # True\n# 逻辑运算组合条件\nprint(a > 5 and b < 5)      # True'
        },
        {
          id: 'g1-seq',
          name: '顺序结构',
          points: [
            '程序按书写顺序从上到下依次执行',
            '「输入 — 处理 — 输出」三步式程序',
            '用变量保存中间结果',
            '顺序结构是三种基本结构中最简单的一种'
          ],
          code: '# 计算长方形面积：输入 — 处理 — 输出\nlength = float(input("长："))\nwidth  = float(input("宽："))\n\narea = length * width        # 处理\n\nprint("面积是：", area)     # 输出'
        },
        {
          id: 'g1-if',
          name: '分支结构',
          points: [
            'if 单分支：条件成立才执行',
            'if-else 双分支：两条路走一条',
            'if-elif-else（Python）/ switch（C++）多分支',
            '条件表达式与缩进规则'
          ],
          code: 'score = int(input("请输入成绩："))\n\nif score >= 90:\n    print("优秀")\nelif score >= 60:\n    print("及格")\nelse:\n    print("需要加油")'
        },
        {
          id: 'g1-loop',
          name: '循环结构',
          points: [
            'for 循环：已知重复次数时使用',
            'while 循环：条件成立就继续重复',
            'break 跳出循环、continue 跳过本次循环',
            '循环变量的变化与循环结束条件'
          ],
          code: '# 1 到 100 求和\ntotal = 0\nfor i in range(1, 101):\n    total = total + i\nprint("1 到 100 的和是：", total)\n\n# while 版本：数到 5\nn = 1\nwhile n <= 5:\n    print("第", n, "次说你好")\n    n = n + 1'
        },
        {
          id: 'g1-turtle',
          name: 'Turtle 绘图（Python）',
          points: [
            '导入 turtle 模块',
            '前进、后退、左转、右转指令',
            '抬笔与落笔、设置画笔颜色和粗细',
            '用循环画规则图形'
          ],
          code: 'import turtle\n\nt = turtle.Turtle()\nt.color("blue")\nt.pensize(3)\n\n# 用循环画正方形\nfor i in range(4):\n    t.forward(100)     # 前进 100\n    t.right(90)        # 右转 90 度\n\nturtle.done()'
        }
      ]
    },

    /* ================= 二级 ================= */
    {
      id: 'gesp-2',
      name: '二级',
      brief: '多层分支与循环 / 数学函数',
      goal: '掌握程序设计，能够使用简单数学函数；可以独立完成包含分支语句、循环语句等比较综合的案例，可以使用分支循环嵌套结构。',
      topics: [
        {
          id: 'g2-storage',
          name: '计算机的存储与网络',
          points: [
            '存储器的分类：RAM、ROM、Cache 的功能与区别',
            '计算机网络分类：广域网、城域网、局域网',
            'TCP/IP 四层模型与 OSI 七层模型',
            'IP 地址与子网划分'
          ]
        },
        {
          id: 'g2-lang',
          name: '程序设计语言的特点',
          points: [
            '机器语言、汇编语言、高级语言的区别',
            '编译型语言与解释型语言',
            '常见高级语言：C++、Python 各自的特点',
            '源程序到可执行程序的过程'
          ]
        },
        {
          id: 'g2-flowchart',
          name: '流程图',
          points: [
            '流程图的基本符号：起止框、处理框、判断框、输入输出框',
            '用流程图描述顺序、分支、循环三种结构',
            '流程图与代码的对应关系',
            '根据流程图写出程序、根据程序画出流程图'
          ]
        },
        {
          id: 'g2-ascii',
          name: 'ASCII 编码',
          points: [
            'ASCII 编码原理：用一个字节表示字符',
            '常用字符的编码：空格 32、"0" 48、"A" 65、"a" 97',
            '字符与编码之间的相互转换',
            '大小写字母编码相差 32'
          ],
          code: '# 字符与 ASCII 码互转\nprint(ord("A"))     # 65，字符转编码\nprint(chr(97))      # a，编码转字符\n\n# 大小写转换的小技巧\nlower = "a"\nupper = chr(ord(lower) - 32)\nprint(upper)        # A'
        },
        {
          id: 'g2-cast',
          name: '数据类型转换',
          points: [
            '隐式类型转换：整型与实型混合运算时的自动提升',
            '强制类型转换的写法',
            '整型除法与实型除法的区别',
            '转换过程中的精度丢失问题'
          ],
          code: '# 隐式转换：整数与实数运算，结果自动变成实数\nprint(7 / 2)            # 3.5\nprint(7 // 2)           # 3，整除\n\n# 强制转换\nnum = "123"\nnum = int(num)          # 字符串转整数\nprint(num + 1)          # 124\n\nprint(float(5))         # 5.0\nprint(int(3.99))        # 3，直接截断不是四舍五入'
        },
        {
          id: 'g2-ifnested',
          name: '多层分支结构',
          points: [
            '分支结构的嵌套：条件里再写条件',
            '多层条件语句的执行顺序',
            '用逻辑运算简化嵌套',
            '嵌套层次过深时的改写思路'
          ],
          code: '# 判断闰年\nyear = int(input("请输入年份："))\n\nif year % 400 == 0:\n    print("是闰年")\nelif year % 100 == 0:\n    print("不是闰年")\nelif year % 4 == 0:\n    print("是闰年")\nelse:\n    print("不是闰年")'
        },
        {
          id: 'g2-loopnested',
          name: '多层循环结构',
          points: [
            '循环的嵌套：外层循环走一轮，内层循环走完整一遍',
            '内外层循环变量的关系',
            '嵌套循环的总执行次数',
            '用嵌套循环处理二维问题'
          ],
          code: '# 打印乘法口诀表\nfor i in range(1, 10):\n    for j in range(1, i + 1):\n        print(f"{j}x{i}={i * j}", end="\\t")\n    print()     # 一行结束后换行'
        },
        {
          id: 'g2-mathfunc',
          name: '常用数学函数',
          points: [
            '绝对值函数、平方根函数',
            '最大值函数与最小值函数',
            '四舍五入函数',
            '随机数函数的使用'
          ],
          code: 'import math\nimport random\n\nprint(abs(-8))          # 8，绝对值\nprint(math.sqrt(16))    # 4.0，平方根\nprint(max(3, 9, 5))     # 9，最大值\nprint(min(3, 9, 5))     # 3，最小值\nprint(round(3.567, 1))  # 3.6，四舍五入保留一位\n\n# 随机数\ndice = random.randint(1, 6)\nprint("掷骰子：", dice)'
        }
      ]
    },

    /* ================= 三级 ================= */
    {
      id: 'gesp-3',
      name: '三级',
      brief: '编码 / 进制 / 数组 / 枚举模拟',
      goal: '掌握数据编码、进制转换、位运算等知识，掌握一维数组、字符串及函数的使用，能够独立使用模拟法、枚举法解决对应的算法问题。',
      topics: [
        {
          id: 'g3-encode',
          name: '数据编码（原码、反码、补码）',
          points: [
            '原码：最高位为符号位，其余位表示数值',
            '反码：负数在原码基础上按位取反（符号位除外）',
            '补码：反码加一，计算机中实际使用补码存储整数',
            '补码能把减法变成加法，以及溢出问题'
          ],
          code: '# 用 Python 观察补码（固定 8 位）\ndef to_bin(n, bits=8):\n    """把整数转成指定位数的补码二进制串"""\n    if n < 0:\n        n = (1 << bits) + n        # 负数转补码\n    return format(n, f"0{bits}b")\n\nprint(to_bin(5))      # 00000101\nprint(to_bin(-5))     # 11111011'
        },
        {
          id: 'g3-radix',
          name: '进制转换',
          points: [
            '二进制、八进制、十进制、十六进制',
            '其他进制转十进制：按权展开求和',
            '十进制转其他进制：除基取余',
            '编程实现进制转换'
          ],
          code: '# Python 内置函数完成进制转换\nnum = 45\n\nprint(bin(num))     # 0b101101  二进制\nprint(oct(num))     # 0o55      八进制\nprint(hex(num))     # 0x2d      十六进制\nprint(int("101101", 2))   # 45，二进制字符串转十进制'
        },
        {
          id: 'g3-bit',
          name: '位运算',
          points: [
            '与 &、或 |、非 ~、异或 ^',
            '左移 << 与右移 >>',
            '位运算的应用：判断奇偶、取某一位、快速乘除 2 的幂',
            '异或的性质：相同为 0、不同为 1'
          ],
          code: 'a = 12      # 二进制 1100\nb = 10      # 二进制 1010\n\nprint(a & b)    # 8   1000，按位与\nprint(a | b)    # 14  1110，按位或\nprint(a ^ b)    # 6   0110，按位异或\nprint(a << 1)   # 24，左移一位相当于乘 2\nprint(a >> 1)   # 6， 右移一位相当于整除 2\n\n# 判断奇偶的小技巧：末位是 1 就是奇数\nprint(a & 1)    # 0，说明 a 是偶数'
        },
        {
          id: 'g3-algodesc',
          name: '算法的概念与描述',
          points: [
            '算法的概念与基本特征：有穷性、确定性、可行性',
            '自然语言描述算法',
            '流程图描述算法',
            '伪代码描述算法'
          ]
        },
        {
          id: 'g3-array',
          name: '一维数组与列表',
          points: [
            '一维数组的定义与初始化',
            '通过下标访问元素，下标从 0 开始',
            '遍历数组求最值、求和、计数',
            'Python 列表、字典、元组、集合与列表解析的使用'
          ],
          code: '# 一维列表的基本使用\nscores = [88, 92, 75, 96, 81]\n\n# 遍历求和\ns = 0\nfor x in scores:\n    s += x\nprint("总分：", s, "平均分：", s / len(scores))\n\n# 求最大值\nmax_score = scores[0]\nfor x in scores:\n    if x > max_score:\n        max_score = x\nprint("最高分：", max_score)'
        },
        {
          id: 'g3-string',
          name: '字符串及其函数',
          points: [
            '字符串的表示与遍历',
            '大小写转换、查找子串',
            '字符串分割与替换',
            '字符串比较与拼接'
          ],
          code: 's = "Hello Python"\n\nprint(s.upper())            # HELLO PYTHON，转大写\nprint(s.lower())            # hello python，转小写\nprint(s.find("Python"))     # 6，查找子串位置\nprint(s.replace("Python", "World"))   # 替换\nprint(s.split(" "))         # [\'Hello\', \'Python\']，分割\nprint("长度：", len(s))     # 12'
        },
        {
          id: 'g3-enum',
          name: '算法：枚举法',
          points: [
            '枚举法的思想：逐一列举所有可能的情况',
            '确定枚举范围与判断条件',
            '枚举与循环、条件判断的结合',
            '缩小枚举范围来优化'
          ],
          code: '# 枚举法：找出 2 到 50 之间的所有素数\nfor n in range(2, 51):\n    is_prime = True\n    for i in range(2, n):\n        if n % i == 0:      # 能整除就不是素数\n            is_prime = False\n            break\n    if is_prime:\n        print(n, end=" ")'
        },
        {
          id: 'g3-simulate',
          name: '算法：模拟法',
          points: [
            '模拟法的思想：按题目的描述逐步模拟过程',
            '用变量记录当前状态',
            '状态随步骤发生转移',
            '把生活场景翻译成程序步骤'
          ],
          code: '# 模拟法：模拟电梯上下楼\nfloor = 1               # 当前楼层\ncommands = ["上", "上", "下", "上"]\n\nfor cmd in commands:\n    if cmd == "上" and floor < 10:\n        floor += 1\n    elif cmd == "下" and floor > 1:\n        floor -= 1\n    print(f"执行「{cmd}」后，当前在 {floor} 楼")'
        }
      ]
    },

    /* ================= 四级 ================= */
    {
      id: 'gesp-4',
      name: '四级',
      brief: '函数 / 二维数组 / 排序 / 递推',
      goal: '掌握函数的定义、调用及函数参数传递的方法；掌握二维数组与多维数组的使用技巧；掌握常用排序算法、文件读写和异常处理的使用，能够解决递推相关问题。',
      topics: [
        {
          id: 'g4-func',
          name: '函数的定义与调用',
          points: [
            '函数的返回值、函数名与参数列表',
            '函数的声明与调用',
            '函数的作用：代码复用与模块化',
            '函数的嵌套调用'
          ],
          code: '# 定义函数：计算两个数的最大值\ndef get_max(a, b):\n    if a > b:\n        return a\n    return b\n\n# 调用函数\nprint(get_max(3, 9))        # 9\nprint(get_max(get_max(3, 9), 5))   # 嵌套调用，结果是 9'
        },
        {
          id: 'g4-scope',
          name: '形参与实参、作用域',
          points: [
            '形参（函数定义里的参数）与实参（调用时传入的值）',
            '局部变量与全局变量',
            '变量的作用域与生命周期',
            '同名变量在不同作用域中互不影响'
          ],
          code: 'count = 0          # 全局变量\n\ndef add_one(n):\n    n = n + 1      # 这里的 n 是形参、局部变量\n    return n\n\nx = 10\nprint(add_one(x))   # 11\nprint(x)            # 10，实参 x 没有被改变'
        },
        {
          id: 'g4-pass',
          name: '函数参数传递',
          points: [
            '值传递：传递的是副本，函数内改动不影响外面',
            '引用传递：函数内改动会影响原变量',
            'C++ 的三种传递方式：值传递、引用传递、指针传递',
            'Python 中可变对象与不可变对象的区别'
          ],
          code: '# 不可变对象（数字、字符串）：函数内改动不影响外面\ndef change_num(n):\n    n = 100\n\nnum = 5\nchange_num(num)\nprint(num)          # 5，没变\n\n# 可变对象（列表）：函数内改动会影响外面\ndef add_item(lst):\n    lst.append(4)\n\ndata = [1, 2, 3]\nadd_item(data)\nprint(data)         # [1, 2, 3, 4]，变了'
        },
        {
          id: 'g4-pointer',
          name: '指针类型（C++）',
          points: [
            '指针的概念：存放变量地址的变量',
            '取地址运算符与解引用运算符',
            '基于指针的数组访问',
            '字符指针与指向结构体的指针'
          ],
          code: '// C++ 指针的基本使用\n#include <iostream>\nusing namespace std;\n\nint main() {\n    int a = 10;\n    int *p = &a;          // p 保存 a 的地址\n\n    cout << *p << endl;   // 10，解引用取出 a 的值\n    *p = 20;              // 通过指针修改 a\n    cout << a << endl;    // 20\n\n    int arr[3] = {1, 2, 3};\n    int *q = arr;         // 指向数组首元素\n    cout << *(q + 1) << endl;   // 2，基于指针访问数组\n    return 0;\n}'
        },
        {
          id: 'g4-struct',
          name: '结构体（C++）',
          points: [
            '结构体的定义：把不同类型的数据打包在一起',
            '结构体变量的声明与成员访问',
            '结构体数组',
            '结构体作为函数参数'
          ],
          code: '// C++ 结构体：表示一个学生\n#include <iostream>\n#include <string>\nusing namespace std;\n\nstruct Student {\n    string name;\n    int score;\n};\n\nint main() {\n    Student s1 = {"小派", 92};\n    cout << s1.name << " " << s1.score << endl;\n\n    Student arr[2] = {{"小明", 88}, {"小红", 95}};\n    for (int i = 0; i < 2; i++)\n        cout << arr[i].name << ": " << arr[i].score << endl;\n    return 0;\n}'
        },
        {
          id: 'g4-2darray',
          name: '二维数组与多维数组',
          points: [
            '二维数组的定义与初始化',
            '用行列下标访问元素',
            '二维数组的双重循环遍历',
            '矩阵的常见操作：求和、找最值、转置',
            'Python 中复合数据类型的嵌套'
          ],
          code: '# 二维数组（列表的嵌套）\ngrid = [\n    [1, 2, 3],\n    [4, 5, 6],\n    [7, 8, 9]\n]\n\n# 双重循环遍历求和\ntotal = 0\nfor i in range(3):\n    for j in range(3):\n        total += grid[i][j]\nprint("所有元素之和：", total)\n\n# 访问第二行第三列（下标从 0 开始）\nprint(grid[1][2])       # 6'
        },
        {
          id: 'g4-sortconcept',
          name: '排序概念和稳定性',
          points: [
            '排序的基本概念：把数据按某种顺序排列',
            '升序与降序',
            '排序的稳定性：相同关键字元素的相对次序是否保持不变',
            '常见排序算法的分类'
          ]
        },
        {
          id: 'g4-sortalgo',
          name: '排序算法（冒泡、插入、选择）',
          points: [
            '冒泡排序：相邻两两比较，大的往后冒',
            '插入排序：把元素插入到前面已排好的部分',
            '选择排序：每轮选出最小（大）的放到前面',
            '三种排序的时间复杂度与稳定性对比'
          ],
          code: '# 冒泡排序\ndef bubble_sort(arr):\n    n = len(arr)\n    for i in range(n - 1):\n        for j in range(n - 1 - i):\n            if arr[j] > arr[j + 1]:\n                arr[j], arr[j + 1] = arr[j + 1], arr[j]\n    return arr\n\ndata = [5, 2, 9, 1, 5, 6]\nprint(bubble_sort(data))    # [1, 2, 5, 5, 6, 9]'
        },
        {
          id: 'g4-recur',
          name: '算法：递推',
          points: [
            '递推的思想：由已知的初值推出后面的值',
            '建立递推关系式',
            '确定递推的初始条件与边界',
            '递推与循环的结合'
          ],
          code: '# 递推：斐波那契数列\na, b = 1, 1\nprint(a, b, end=" ")\nfor i in range(8):\n    a, b = b, a + b\n    print(b, end=" ")\n\n# 输出：1 1 2 3 5 8 13 21 34 55\n\n# 爬楼梯问题：每次走 1 级或 2 级，走 n 级有几种走法\n# 递推式：f(n) = f(n-1) + f(n-2)\ndef climb(n):\n    if n <= 2:\n        return n\n    x, y = 1, 2\n    for i in range(3, n + 1):\n        x, y = y, x + y\n    return y\n\nprint(climb(5))     # 8'
        },
        {
          id: 'g4-complexity',
          name: '简单算法复杂度的估算',
          points: [
            '时间复杂度的概念：基本操作执行次数随数据规模的增长',
            '多项式复杂度：O(1)、O(n)、O(n²)',
            '指数复杂度：O(2ⁿ)',
            '复杂度与数据规模、运行时间的关系'
          ]
        },
        {
          id: 'g4-file',
          name: '文件重定向与文件读写',
          points: [
            '文件的基本概念与分类：文本文件、二进制文件',
            '文本文件的打开、读取、写入、关闭',
            '文件重定向',
            '逐行读取与处理文件内容'
          ],
          code: '# 写入文件\nwith open("score.txt", "w", encoding="utf-8") as f:\n    f.write("小派 92\\n")\n    f.write("小明 88\\n")\n\n# 读取文件\nwith open("score.txt", "r", encoding="utf-8") as f:\n    for line in f:\n        name, score = line.split()\n        print(name, "的成绩是", score)'
        },
        {
          id: 'g4-exception',
          name: '异常处理',
          points: [
            '异常的概念：程序运行时出现的错误',
            '捕获异常与处理异常',
            'C++ 的 try / catch、Python 的 try / except',
            '常见运行时错误：除零、下标越界、类型错误'
          ],
          code: '# 捕获除零异常\ntry:\n    a = int(input("被除数："))\n    b = int(input("除数："))\n    print("结果是：", a / b)\nexcept ZeroDivisionError:\n    print("除数不能为 0")\nexcept ValueError:\n    print("请输入合法的整数")\nfinally:\n    print("程序结束")'
        }
      ]
    },

    /* ================= 五级 ================= */
    {
      id: 'gesp-5',
      name: '五级',
      brief: '数论 / 链表 / 二分 / 贪心 / 分治 / 递归',
      goal: '掌握初等数论、线性表的知识，理解二分法、分治法、贪心法的思想，能完成指定功能的程序。',
      topics: [
        {
          id: 'g5-numbertheory',
          name: '初等数论',
          points: [
            '整除、因数、倍数、质数、合数',
            '取整与取余运算',
            '模运算与同余',
            '整数唯一分解定理'
          ]
        },
        {
          id: 'g5-gcd',
          name: '辗转相除法（欧几里得算法）',
          points: [
            '最大公约数的求法：辗转相除法',
            '最大公约数与最小公倍数的关系',
            '递归写法与迭代写法',
            '算法效率优于暴力枚举'
          ],
          code: '# 辗转相除法求最大公约数\ndef gcd(a, b):\n    while b != 0:\n        a, b = b, a % b\n    return a\n\n# 递归写法\ndef gcd_rec(a, b):\n    return a if b == 0 else gcd_rec(b, a % b)\n\nprint(gcd(48, 18))          # 6\n\n# 最小公倍数 = 两数之积 / 最大公约数\na, b = 48, 18\nprint(a * b // gcd(a, b))   # 144'
        },
        {
          id: 'g5-prime',
          name: '素数表的埃氏筛法和线性筛法',
          points: [
            '素数的判定',
            '埃氏筛法：用素数的倍数标记合数',
            '线性筛法：每个合数只被它的最小质因子筛去一次',
            '两种筛法的复杂度对比'
          ],
          code: '# 埃氏筛法：筛出 n 以内的所有素数\ndef sieve(n):\n    is_prime = [True] * (n + 1)\n    is_prime[0] = is_prime[1] = False\n    for i in range(2, int(n ** 0.5) + 1):\n        if is_prime[i]:\n            # 从 i*i 开始标记，前面的已被更小的素数标记过\n            for j in range(i * i, n + 1, i):\n                is_prime[j] = False\n    return [i for i in range(n + 1) if is_prime[i]]\n\nprint(sieve(30))'
        },
        {
          id: 'g5-bignum',
          name: '高精度运算（C++ 数组模拟）',
          points: [
            '高精度加法的实现',
            '高精度减法的实现',
            '高精度乘法的实现',
            '高精度整数除以单精度整数'
          ],
          code: '// C++ 高精度加法：用数组逐位模拟\n#include <iostream>\n#include <vector>\nusing namespace std;\n\nvector<int> add(vector<int> &A, vector<int> &B) {\n    vector<int> C;\n    int t = 0;                        // 进位\n    for (int i = 0; i < A.size() || i < B.size(); i++) {\n        if (i < A.size()) t += A[i];\n        if (i < B.size()) t += B[i];\n        C.push_back(t % 10);\n        t /= 10;\n    }\n    if (t) C.push_back(t);\n    return C;\n}'
        },
        {
          id: 'g5-list',
          name: '线性表：单链表、双链表、循环链表',
          points: [
            '单链表的节点结构与指针连接',
            '双链表：多一个前驱指针',
            '循环链表：尾节点指回头节点',
            '链表的插入与删除操作'
          ],
          code: '# 用类实现单链表\nclass Node:\n    def __init__(self, val):\n        self.val = val\n        self.next = None\n\n# 头插法创建链表 1 -> 2 -> 3\nhead = None\nfor v in [1, 2, 3]:\n    node = Node(v)\n    node.next = head\n    head = node\n\n# 遍历链表\np = head\nwhile p:\n    print(p.val, end=" ")\n    p = p.next'
        },
        {
          id: 'g5-binarysearch',
          name: '二分查找 / 二分答案',
          points: [
            '二分查找的前提：数据有序',
            '二分查找的区间与边界处理',
            '二分答案的思想：对答案的范围二分',
            '二分答案中判定函数的设计'
          ],
          code: '# 二分查找：在有序数组中找目标值\ndef binary_search(arr, target):\n    left, right = 0, len(arr) - 1\n    while left <= right:\n        mid = (left + right) // 2\n        if arr[mid] == target:\n            return mid\n        elif arr[mid] < target:\n            left = mid + 1\n        else:\n            right = mid - 1\n    return -1        # 没找到\n\nnums = [1, 3, 5, 7, 9, 11, 13]\nprint(binary_search(nums, 7))    # 3'
        },
        {
          id: 'g5-greedy',
          name: '贪心算法',
          points: [
            '贪心法的思想：每一步都取当前看起来最优的选择',
            '贪心策略的正确性判断',
            '典型贪心问题：区间调度、找零钱',
            '贪心与动态规划的区别'
          ],
          code: '# 贪心：区间调度，选最多不重叠的区间\n# 策略：每次选结束时间最早的\nactivities = [(1, 4), (3, 5), (0, 6), (5, 7), (3, 9), (5, 9), (6, 10), (8, 11)]\nactivities.sort(key=lambda x: x[1])     # 按结束时间排序\n\ncount = 0\nlast_end = -1\nfor start, end in activities:\n    if start >= last_end:      # 与上一个不冲突\n        count += 1\n        last_end = end\n        print("选中：", (start, end))\nprint("最多可选：", count, "个")'
        },
        {
          id: 'g5-divide',
          name: '分治算法',
          points: [
            '分治的思想：分、治、合',
            '归并排序的分治实现',
            '快速排序的分治实现',
            '分治算法的时间复杂度分析'
          ],
          code: '# 分治：归并排序\ndef merge_sort(arr):\n    if len(arr) <= 1:\n        return arr\n    mid = len(arr) // 2\n    left = merge_sort(arr[:mid])        # 分，递归处理左边\n    right = merge_sort(arr[mid:])       # 分，递归处理右边\n\n    # 合：把两个有序数组合并\n    result, i, j = [], 0, 0\n    while i < len(left) and j < len(right):\n        if left[i] <= right[j]:\n            result.append(left[i]); i += 1\n        else:\n            result.append(right[j]); j += 1\n    result += left[i:]\n    result += right[j:]\n    return result\n\nprint(merge_sort([5, 2, 9, 1, 6, 3]))'
        },
        {
          id: 'g5-recursion',
          name: '递归',
          points: [
            '递归的定义：函数自己调用自己',
            '递归出口：必须有一个终止条件',
            '递归的执行过程与调用栈',
            '递归与迭代的相互转换'
          ],
          code: '# 递归：计算阶乘\ndef fact(n):\n    if n <= 1:          # 递归出口\n        return 1\n    return n * fact(n - 1)     # 递归调用\n\nprint(fact(5))      # 120\n\n# 递归：汉诺塔\ndef hanoi(n, a, b, c):\n    if n == 1:\n        print(f"{a} -> {c}")\n        return\n    hanoi(n - 1, a, c, b)\n    print(f"{a} -> {c}")\n    hanoi(n - 1, b, a, c)\n\nhanoi(2, "A", "B", "C")'
        },
        {
          id: 'g5-complexity',
          name: '算法复杂度的估算',
          points: [
            '大 O 表示法',
            '多项式复杂度：O(1)、O(n)、O(n log n)、O(n²)',
            '指数复杂度与对数复杂度',
            '根据数据规模选择合适复杂度的算法'
          ]
        }
      ]
    },

    /* ================= 六级 ================= */
    {
      id: 'gesp-6',
      name: '六级',
      brief: '树 / 搜索 / 简单 DP / 栈队列 / 面向对象',
      goal: '掌握树的基础知识，能够分辨不同的树，并根据不同的搜索算法进行遍历；掌握简单线性动态规划和简单背包问题。',
      topics: [
        {
          id: 'g6-tree',
          name: '树的定义、构造与遍历',
          points: [
            '树的基本概念：根、父节点、子节点、兄弟、叶子、深度',
            '树的表示与存储：孩子兄弟表示法、邻接表',
            '树的深度优先遍历',
            '树的广度优先遍历与层次遍历'
          ],
          code: '# 树的存储与深度优先遍历（邻接表）\nchildren = {\n    "A": ["B", "C"],\n    "B": ["D", "E"],\n    "C": ["F"],\n    "D": [], "E": [], "F": []\n}\n\ndef dfs(node, depth=0):\n    print("  " * depth + node)\n    for child in children[node]:\n        dfs(child, depth + 1)\n\ndfs("A")'
        },
        {
          id: 'g6-completebt',
          name: '完全二叉树',
          points: [
            '完全二叉树的定义：除最后一层外都填满，最后一层靠左排列',
            '完全二叉树的数组表示法',
            '父子节点的下标关系：i 的左孩子 2i、右孩子 2i+1',
            '完全二叉树与堆的关系'
          ],
          code: '# 完全二叉树的数组表示\n# 节点从下标 1 开始存：左孩子 2i，右孩子 2i+1，父节点 i//2\ntree = [None, "A", "B", "C", "D", "E"]   # 下标 0 不用\n\ndef print_children(i):\n    left, right = 2 * i, 2 * i + 1\n    print(f"{tree[i]} 的左孩子：", tree[left] if left < len(tree) else "无")\n    print(f"{tree[i]} 的右孩子：", tree[right] if right < len(tree) else "无")\n\nprint_children(1)   # A 的孩子是 B 和 C'
        },
        {
          id: 'g6-bst',
          name: '二叉排序树',
          points: [
            '二叉搜索树的定义：左子树都比根小，右子树都比根大',
            '插入节点',
            '查找节点',
            '中序遍历得到有序序列'
          ],
          code: '# 二叉搜索树的插入与中序遍历\nclass Node:\n    def __init__(self, val):\n        self.val = val\n        self.left = None\n        self.right = None\n\ndef insert(root, val):\n    if root is None:\n        return Node(val)\n    if val < root.val:\n        root.left = insert(root.left, val)\n    else:\n        root.right = insert(root.right, val)\n    return root\n\ndef inorder(root):\n    if root:\n        inorder(root.left)\n        print(root.val, end=" ")\n        inorder(root.right)\n\nroot = None\nfor v in [8, 3, 10, 1, 6, 14]:\n    root = insert(root, v)\ninorder(root)      # 1 3 6 8 10 14，中序遍历结果有序'
        },
        {
          id: 'g6-huffman',
          name: '哈夫曼树与哈夫曼编码',
          points: [
            '哈夫曼树的构造：每次取权值最小的两棵树合并',
            '带权路径长度（WPL）',
            '哈夫曼编码的生成',
            '哈夫曼编码是前缀编码，解码不会产生歧义'
          ],
          code: '# 哈夫曼树构造与带权路径长度\nimport heapq\n\ndef huffman_wpl(weights):\n    heapq.heapify(weights)          # 小根堆\n    total = 0\n    while len(weights) > 1:\n        a = heapq.heappop(weights)  # 取最小\n        b = heapq.heappop(weights)  # 取次小\n        merged = a + b\n        total += merged             # 合并代价累加即为 WPL\n        heapq.heappush(weights, merged)\n    return total\n\nprint(huffman_wpl([5, 2, 7, 4]))    # 35'
        },
        {
          id: 'g6-gray',
          name: '格雷编码',
          points: [
            '格雷码的定义：相邻两个编码只有一位不同',
            '二进制与格雷码的相互转换',
            '格雷码的生成方法',
            '格雷码在减少传输错误中的应用'
          ],
          code: '# 二进制转格雷码：g = b ^ (b >> 1)\ndef to_gray(n):\n    return n ^ (n >> 1)\n\n# 生成 3 位格雷码序列\nfor i in range(8):\n    print(format(to_gray(i), "03b"))\n# 输出：000 001 011 010 110 111 101 100'
        },
        {
          id: 'g6-dfs',
          name: '深度优先搜索（DFS）',
          points: [
            'DFS 的思想：一条路走到头，走不通再回退',
            '递归实现与访问标记',
            '回溯的过程',
            'DFS 在树与图上的应用'
          ],
          code: '# DFS 遍历图（邻接表）\ngraph = {\n    1: [2, 3],\n    2: [1, 4],\n    3: [1, 5],\n    4: [2],\n    5: [3]\n}\nvisited = set()\n\ndef dfs(node):\n    visited.add(node)\n    print(node, end=" ")\n    for nxt in graph[node]:\n        if nxt not in visited:\n            dfs(nxt)\n\ndfs(1)      # 1 2 4 3 5'
        },
        {
          id: 'g6-bfs',
          name: '宽度优先搜索（BFS）',
          points: [
            'BFS 的思想：一层一层向外扩展',
            '用队列实现 BFS',
            'BFS 求最短步数（边权相同时）',
            'DFS 与 BFS 的适用场景对比'
          ],
          code: '# BFS 遍历图 + 求最短步数\nfrom collections import deque\n\ngraph = {1: [2, 3], 2: [1, 4], 3: [1, 5], 4: [2, 6], 5: [3], 6: [4]}\n\ndef bfs(start):\n    q = deque([start])\n    visited = {start}\n    dist = {start: 0}\n    while q:\n        node = q.popleft()\n        for nxt in graph[node]:\n            if nxt not in visited:\n                visited.add(nxt)\n                dist[nxt] = dist[node] + 1\n                q.append(nxt)\n    return dist\n\nprint(bfs(1))       # {1: 0, 2: 1, 3: 1, 4: 2, 5: 2, 6: 3}'
        },
        {
          id: 'g6-btsearch',
          name: '二叉树的搜索算法',
          points: [
            '二叉树的前序、中序、后序遍历',
            '二叉树上的深度优先搜索',
            '二叉树上的广度优先搜索（层次遍历）',
            '在二叉搜索树上按值查找'
          ],
          code: '# 二叉树的三种遍历\nclass Node:\n    def __init__(self, val):\n        self.val = val\n        self.left = None\n        self.right = None\n\ndef preorder(root):\n    if root:\n        print(root.val, end=" ")      # 根\n        preorder(root.left)           # 左\n        preorder(root.right)          # 右\n\ndef inorder(root):\n    if root:\n        inorder(root.left)\n        print(root.val, end=" ")\n        inorder(root.right)\n\ndef postorder(root):\n    if root:\n        postorder(root.left)\n        postorder(root.right)\n        print(root.val, end=" ")'
        },
        {
          id: 'g6-dp',
          name: '简单动态规划（一维 DP、简单背包）',
          points: [
            '动态规划的基本思想：把大问题拆成小问题，保存子问题的答案',
            '状态与状态转移方程',
            '一维动态规划',
            '0-1 背包问题'
          ],
          code: '# 一维 DP：爬楼梯（每次走 1 或 2 级）\ndef climb(n):\n    dp = [0] * (n + 1)\n    dp[0], dp[1] = 1, 1\n    for i in range(2, n + 1):\n        dp[i] = dp[i - 1] + dp[i - 2]     # 状态转移方程\n    return dp[n]\n\nprint(climb(5))     # 8\n\n# 0-1 背包：容量 cap，每件物品有重量和价值，求最大价值\ndef knapsack(cap, weights, values):\n    dp = [0] * (cap + 1)\n    for i in range(len(weights)):\n        for c in range(cap, weights[i] - 1, -1):    # 倒序遍历，保证每件只用一次\n            dp[c] = max(dp[c], dp[c - weights[i]] + values[i])\n    return dp[cap]\n\nprint(knapsack(5, [1, 2, 3], [15, 20, 30]))   # 50，选重量 2 和 3 的两件'
        },
        {
          id: 'g6-stackqueue',
          name: '栈、队列、循环队列',
          points: [
            '栈：后进先出（LIFO）',
            '队列：先进先出（FIFO）',
            '循环队列的数组实现',
            '栈与队列的典型应用：括号匹配、表达式求值'
          ],
          code: '# 栈：用列表模拟，判断括号是否匹配\ndef check_brackets(s):\n    stack = []\n    pairs = {")": "(", "]": "[", "}": "{"}\n    for ch in s:\n        if ch in "([{":\n            stack.append(ch)\n        elif ch in ")]}":\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n    return not stack          # 栈空说明全部匹配\n\nprint(check_brackets("([{}])"))    # True\nprint(check_brackets("([)]"))      # False\n\n# 队列：用 deque\nfrom collections import deque\nq = deque()\nq.append("A")\nq.append("B")\nprint(q.popleft())      # A，先进先出'
        },
        {
          id: 'g6-oop',
          name: '面向对象的思想与类的创建',
          points: [
            '面向对象的基本概念：类与对象',
            '成员变量与成员方法',
            '构造方法与析构方法',
            '封装：把数据和对数据的操作放在一起'
          ],
          code: '# 定义一个类，创建对象\nclass Student:\n    def __init__(self, name, score):     # 构造方法\n        self.name = name                 # 成员变量\n        self.score = score\n\n    def is_pass(self):                   # 成员方法\n        return self.score >= 60\n\n    def show(self):\n        print(f"{self.name}：{self.score} 分", "及格" if self.is_pass() else "不及格")\n\ns1 = Student("小派", 92)\ns2 = Student("小明", 55)\ns1.show()\ns2.show()'
        }
      ]
    },

    /* ================= 七级 ================= */
    {
      id: 'gesp-7',
      name: '七级',
      brief: '二维 DP / 图论 / 哈希表',
      goal: '掌握图的定义与遍历相关算法，掌握图论基本概念及基础算法；能使用二维动态规划、动态规划最值优化的知识完成复杂的动态规划算法。',
      topics: [
        {
          id: 'g7-mathlib',
          name: '数学库常用函数',
          points: [
            '三角函数：sin、cos、tan（参数为弧度）',
            '对数函数：log、log10、log2',
            '指数函数与幂运算',
            '浮点数精度问题'
          ],
          code: 'import math\n\nprint(math.sin(math.pi / 2))    # 1.0，注意参数是弧度\nprint(math.degrees(math.pi))    # 180.0，弧度转角度\nprint(math.log(math.e))         # 1.0，自然对数\nprint(math.log10(1000))         # 3.0，以 10 为底\nprint(math.log(8, 2))           # 3.0，以 2 为底\nprint(math.pow(2, 10))          # 1024.0'
        },
        {
          id: 'g7-2ddp',
          name: '复杂动态规划（二维 DP、最值优化）',
          points: [
            '二维动态规划：状态由两个维度确定',
            '状态转移方程的设计',
            '动态规划的最值优化',
            '滚动数组优化空间'
          ],
          code: '# 二维 DP：数字三角形，求从顶到底的最大路径和\ntriangle = [\n    [7],\n    [3, 8],\n    [8, 1, 0],\n    [2, 7, 4, 4]\n]\n\ndef max_path(triangle):\n    n = len(triangle)\n    dp = triangle[-1][:]                 # 从最后一行往回推\n    for i in range(n - 2, -1, -1):\n        for j in range(i + 1):\n            dp[j] = triangle[i][j] + max(dp[j], dp[j + 1])\n    return dp[0]\n\nprint(max_path(triangle))    # 25，最优路径 7 -> 3 -> 8 -> 7'
        },
        {
          id: 'g7-graph',
          name: '图的定义及遍历',
          points: [
            '图的基本概念：顶点、边、度、路径、连通',
            '有向图与无向图、带权图',
            '图的存储：邻接矩阵与邻接表',
            '图的深度优先遍历与广度优先遍历'
          ],
          code: '# 邻接矩阵存储无向图\n#   0 - 1\n#   |   |\n#   2 - 3\nn = 4\ngraph = [[0] * n for _ in range(n)]\n\nedges = [(0, 1), (0, 2), (1, 3), (2, 3)]\nfor u, v in edges:\n    graph[u][v] = 1\n    graph[v][u] = 1        # 无向图对称\n\nfor row in graph:\n    print(row)\n\n# 遍历 0 的邻居\nfor v in range(n):\n    if graph[0][v]:\n        print("0 的邻居：", v)'
        },
        {
          id: 'g7-floodfill',
          name: '图论基本算法（DFS / BFS / 泛洪算法）',
          points: [
            '泛洪算法（FloodFill）的思想：从一个格子向四周扩散',
            '网格图上的连通块计数',
            'BFS 求网格最短路径',
            '图遍历的综合应用'
          ],
          code: '# 泛洪算法：统计网格中「岛屿」的个数\n# 1 表示陆地，0 表示水\ngrid = [\n    [1, 1, 0, 0, 0],\n    [1, 1, 0, 0, 1],\n    [0, 0, 0, 1, 1],\n    [0, 0, 0, 0, 0],\n    [1, 0, 0, 0, 1]\n]\n\ndef flood(grid, i, j):\n    if i < 0 or i >= len(grid) or j < 0 or j >= len(grid[0]) or grid[i][j] == 0:\n        return\n    grid[i][j] = 0                     # 标记已访问\n    flood(grid, i + 1, j)              # 向下扩散\n    flood(grid, i - 1, j)\n    flood(grid, i, j + 1)\n    flood(grid, i, j - 1)\n\ncount = 0\nfor i in range(len(grid)):\n    for j in range(len(grid[0])):\n        if grid[i][j] == 1:\n            count += 1\n            flood(grid, i, j)\nprint("岛屿数量：", count)'
        },
        {
          id: 'g7-hash',
          name: '哈希表',
          points: [
            '哈希函数的设计',
            '哈希冲突的处理：链地址法、开放地址法',
            '哈希表的查找、插入、删除',
            'Python 字典与 C++ unordered_map / set 的使用'
          ],
          code: '# 哈希表：统计每个单词出现的次数\nwords = ["apple", "banana", "apple", "cherry", "banana", "apple"]\n\ncounter = {}\nfor w in words:\n    counter[w] = counter.get(w, 0) + 1\n\nprint(counter)      # {\'apple\': 3, \'banana\': 2, \'cherry\': 1}\n\n# 哈希表实现两数之和：找出一对和为目标值的数\ndef two_sum(nums, target):\n    seen = {}                  # 值 -> 下标\n    for i, x in enumerate(nums):\n        if target - x in seen:     # 查找是 O(1)\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n\nprint(two_sum([2, 7, 11, 15], 9))    # [0, 1]'
        }
      ]
    },

    /* ================= 八级 ================= */
    {
      id: 'gesp-8',
      name: '八级',
      brief: '组合数学 / 倍增 / 图论算法 / 效率分析',
      goal: '掌握组合数学基础知识，通过算法的时间和空间效率分析，可以完成相对应的算法优化。',
      topics: [
        {
          id: 'g8-counting',
          name: '计数原理',
          points: [
            '加法原理：分类完成，各类方法数相加',
            '乘法原理：分步完成，各步方法数相乘',
            '两类原理的区分：分类用加法、分步用乘法',
            '计数问题中的分类讨论'
          ],
          code: '# 加法原理：从 A 到 B 可以坐高铁或飞机\nby_train = 3        # 高铁有 3 个班次\nby_plane = 2        # 飞机有 2 个班次\nprint("从 A 到 B 共有", by_train + by_plane, "种走法")   # 5\n\n# 乘法原理：先到 C 再到 B\nleg1 = 2\nleg2 = 4\nprint("经 C 中转共有", leg1 * leg2, "种走法")            # 8'
        },
        {
          id: 'g8-permcomb',
          name: '排列与组合',
          points: [
            '排列：讲究顺序，P(n, m)',
            '组合：不计顺序，C(n, m)',
            '组合数的性质：C(n,m) = C(n,n-m)',
            '排列组合问题的编程求解'
          ],
          code: 'import math\n\n# 排列：从 5 人中选 3 人排队，有几种排法\nprint(math.perm(5, 3))      # 60\n\n# 组合：从 5 人中选 3 人，有几种选法\nprint(math.comb(5, 3))      # 10\n\n# 也可以自己实现\nn, m = 5, 3\np = 1\nfor i in range(n - m + 1, n + 1):\n    p *= i\nprint("P(5,3) =", p)\n\nc = p\nfor i in range(1, m + 1):\n    c //= i\nprint("C(5,3) =", c)'
        },
        {
          id: 'g8-pascal',
          name: '杨辉三角',
          points: [
            '杨辉三角的构造规律：每个数等于上方两数之和',
            '杨辉三角与组合数的关系：第 n 行第 m 个即为 C(n, m)',
            '杨辉三角的编程实现',
            '用杨辉三角预处理组合数'
          ],
          code: '# 生成杨辉三角的前 n 行\ndef pascal(n):\n    tri = [[1]]\n    for i in range(1, n):\n        row = [1] * (i + 1)\n        for j in range(1, i):\n            row[j] = tri[i - 1][j - 1] + tri[i - 1][j]\n        tri.append(row)\n    return tri\n\nfor row in pascal(6):\n    print(row)\n\n# 第 7 行第 3 个数（行列从 0 开始）就是 C(7,3) = 35\ntri = pascal(8)\nprint("C(7,3) =", tri[7][3])'
        },
        {
          id: 'g8-doubling',
          name: '倍增法',
          points: [
            '倍增的思想：以 2 的幂为步长快速逼近答案',
            '快速幂：把指数按二进制拆分',
            '倍增法的时间复杂度 O(log n)',
            '倍增在区间查询中的应用'
          ],
          code: '# 快速幂：计算 a^b mod m\ndef fast_pow(a, b, m):\n    ans = 1\n    a %= m\n    while b:\n        if b & 1:               # 该位为 1，乘进去\n            ans = ans * a % m\n        a = a * a % m           # 底数平方\n        b >>= 1                 # 指数右移一位\n    return ans\n\nprint(fast_pow(3, 20, 17))      # 13\n# 对比：朴素做法要乘 20 次，快速幂只需约 log2(20) ≈ 5 次'
        },
        {
          id: 'g8-geometry',
          name: '代数与平面几何（初中数学部分）',
          points: [
            '平面直角坐标系与两点距离',
            '三角形面积的计算',
            '判断点是否在圆内',
            '几何量在程序中的计算方法'
          ],
          code: 'import math\n\n# 两点距离\ndef dist(x1, y1, x2, y2):\n    return math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2)\n\nprint(dist(0, 0, 3, 4))     # 5.0\n\n# 判断点是否在以原点为圆心、半径 5 的圆内或圆上\n# 比较平方，避免开方带来的精度误差\ndef in_circle(x, y, r):\n    return x * x + y * y <= r * r\n\nprint(in_circle(3, 4, 5))   # True，恰好在圆上'
        },
        {
          id: 'g8-graphalgo',
          name: '图论算法及综合应用（最小生成树、单源最短路）',
          points: [
            '最小生成树：Prim 算法与 Kruskal 算法',
            '单源最短路：Dijkstra 算法与 Floyd 算法',
            '图的连通性与连通分量',
            '图论算法在实际问题中的综合应用'
          ],
          code: '# Kruskal 求最小生成树（并查集 + 边排序）\ndef find(parent, x):\n    while parent[x] != x:\n        parent[x] = parent[parent[x]]     # 路径压缩\n        x = parent[x]\n    return x\n\ndef kruskal(n, edges):\n    parent = list(range(n))\n    edges.sort(key=lambda e: e[2])         # 按边权从小到大排序\n    total, used = 0, 0\n    for u, v, w in edges:\n        ru, rv = find(parent, u), find(parent, v)\n        if ru != rv:                       # 不在同一集合，不会成环\n            parent[ru] = rv\n            total += w\n            used += 1\n            if used == n - 1:\n                break\n    return total\n\n# 4 个顶点，边 (u, v, 权值)\nedges = [(0, 1, 5), (0, 2, 1), (1, 2, 3), (1, 3, 4), (2, 3, 2)]\nprint("最小生成树权值：", kruskal(4, edges))\n\n# Dijkstra 求单源最短路（堆优化）\nimport heapq\n\ndef dijkstra(n, graph, start):\n    INF = float("inf")\n    dist = [INF] * n\n    dist[start] = 0\n    pq = [(0, start)]\n    while pq:\n        d, u = heapq.heappop(pq)\n        if d > dist[u]:\n            continue\n        for v, w in graph[u]:\n            if dist[u] + w < dist[v]:\n                dist[v] = dist[u] + w\n                heapq.heappush(pq, (dist[v], v))\n    return dist\n\ngraph = [[(1, 5), (2, 1)], [(2, 3), (3, 4)], [(3, 2)], []]\nprint(dijkstra(4, graph, 0))    # [0, 5, 1, 3]'
        },
        {
          id: 'g8-efficiency',
          name: '较复杂算法的空间和时间效率分析',
          points: [
            '渐进复杂度分析：大 O 记号',
            '最坏情况、平均情况与最好情况',
            '空间复杂度与内存限制',
            '常见算法的复杂度对比与优化思路'
          ]
        }
      ]
    }
  ]
};

if (typeof globalThis !== 'undefined') globalThis.CW_GESP_SYLLABUS = CW_GESP_SYLLABUS;
