/* ==============================================================
 * js/dashboard.js — 首页登录后仪表盘（v=dash2）
 * 职责：
 *   1. showHomeDashboard / hideHomeDashboard（由 app.js checkAuthStateV2 调用）
 *   2. 用户信息渲染（仅管理员标注身份徽标）
 *   3. 实时时钟
 *   4. 当月日历（可翻上月/下月，高亮今天）
 *   5. 今日黄历（纯前端农历换算 1900-2100，干支生肖 + 宜忌）
 *   6. 天气（Open-Meteo 免费 API，无需 key）：
 *      - 城市首次弹窗选择，localStorage 记住，可主动更换
 *      - 当前天气 + 全天概况（最高/最低温、降水概率、日出日落）
 *      - 未来 12 小时逐小时预报 + 降水提醒（"X 小时后有小雨"）
 *   7. 互动玩偶「小熊助教」：点击弹跳 + 随机气泡 + 定时冒泡
 * ============================================================== */

/* ---------- 内部状态 ---------- */
var _dashClockTimer   = null;   // 时钟 interval
var _dashWeatherTimer = null;   // 天气自动刷新 interval（30 分钟）
var _dashPetTimer     = null;   // 玩偶定时冒泡 interval（45 秒）
var _dashPetHideTimer = null;   // 气泡自动隐藏计时器（3 秒）
var _dashPetMsgIdx    = -1;      // 上次冒泡消息下标（避免连续重复）
var _dashCalYear  = null;       // 日历当前显示年
var _dashCalMonth = null;       // 日历当前显示月（0-11）
var _dashInited   = false;      // 惰性初始化标记（首次显示仪表盘时才挂事件/启动定时器）
var _dashTaglineTimer = null;   // 默认签名轮播 interval
var _dashTaglineIdx   = 0;      // 当前默认签名下标

/* 默认签名文案（未设置 tagline 时轮播） */
var _DEFAULT_TAGLINES = [
  '用热爱点燃课堂，让学习自然发生 ✨',
  '每一天都是和学生一起成长的新起点 🌱',
  '教育的本质，是一棵树摇动另一棵树 🌳',
  '耐心陪伴，静待花开 🌸',
  '做有温度的老师，教有灵魂的知识 💡'
];

function _startTaglineRotation(el) {
  _stopTaglineRotation();
  _dashTaglineIdx = 0;
  if (el) el.textContent = _DEFAULT_TAGLINES[0];
  _dashTaglineTimer = setInterval(function () {
    _dashTaglineIdx = (_dashTaglineIdx + 1) % _DEFAULT_TAGLINES.length;
    if (el) el.textContent = _DEFAULT_TAGLINES[_dashTaglineIdx];
  }, 6000);
}

function _stopTaglineRotation() {
  if (_dashTaglineTimer) { clearInterval(_dashTaglineTimer); _dashTaglineTimer = null; }
}

/* ---------- 0. WMO 天气代码 → 中文描述 + 图标 ---------- */
function _wmoInfo(code) {
  var map = {
    0:  ['晴', '☀️'], 1: ['大部晴朗', '🌤️'], 2: ['局部多云', '⛅'], 3: ['阴', '☁️'],
    45: ['有雾', '🌫️'], 48: ['雾凇', '🌫️'],
    51: ['小毛毛雨', '🌦️'], 53: ['毛毛雨', '🌦️'], 55: ['大毛毛雨', '🌦️'],
    61: ['小雨', '🌧️'], 63: ['中雨', '🌧️'], 65: ['大雨', '🌧️'],
    66: ['冻雨', '🌧️'], 67: ['强冻雨', '🌧️'],
    71: ['小雪', '🌨️'], 73: ['中雪', '🌨️'], 75: ['大雪', '❄️'], 77: ['雪粒', '🌨️'],
    80: ['小阵雨', '🌦️'], 81: ['阵雨', '🌦️'], 82: ['强阵雨', '⛈️'],
    85: ['小阵雪', '🌨️'], 86: ['阵雪', '❄️'],
    95: ['雷阵雨', '⛈️'], 96: ['雷阵雨伴冰雹', '⛈️'], 99: ['强雷雨伴冰雹', '⛈️']
  };
  return map[code] || ['未知', '🌡️'];
}
function _wmoDesc(code) { return _wmoInfo(code)[0]; }
function _wmoIcon(code) { return _wmoInfo(code)[1]; }
function _isPrecipCode(code) { return code >= 51; } // 毛毛雨/雨/雪/雷雨都算降水

/* ---------- 1. 城市存取（localStorage 记住用户选择） ---------- */
var _TT_CITY_KEY = 'tt_weather_city_v1';
function _getSavedCity() {
  try { return JSON.parse(localStorage.getItem(_TT_CITY_KEY) || 'null'); } catch (_) { return null; }
}
function _saveCity(city) {
  try { localStorage.setItem(_TT_CITY_KEY, JSON.stringify(city)); } catch (_) {}
}
/* 常用城市（热点列表，省一次搜索请求） */
var _HOT_CITIES = [
  ['北京', 39.9042, 116.4074], ['上海', 31.2304, 121.4737], ['广州', 23.1291, 113.2644],
  ['深圳', 22.5431, 114.0579], ['杭州', 30.2741, 120.1551], ['成都', 30.5728, 104.0668],
  ['武汉', 30.5928, 114.3055], ['西安', 34.3416, 108.9398], ['南京', 32.0603, 118.7969],
  ['重庆', 29.5630, 106.5516], ['天津', 39.3434, 117.3616], ['长沙', 28.2282, 112.9388],
  ['郑州', 34.7466, 113.6254], ['苏州', 31.2989, 120.5853], ['厦门', 24.4798, 118.0894],
  ['青岛', 36.0671, 120.3826], ['合肥', 31.8206, 117.2272], ['哈尔滨', 45.8038, 126.5349],
  ['沈阳', 41.8057, 123.4315], ['济南', 36.6512, 117.1201], ['南昌', 28.6820, 115.8579],
  ['福州', 26.0745, 119.2965], ['昆明', 24.8801, 102.8329], ['贵阳', 26.6470, 106.6302]
];

/* ==============================================================
 * 2. 对外入口：show / hide
 * ============================================================== */
function showHomeDashboard(authLevel, user, profile) {
  var sec = document.getElementById('homeDashboard');
  if (!sec) return;
  var hero = document.getElementById('homeHero');
  if (hero) hero.style.display = 'none';
  sec.style.display = 'block';

  /* 2.1 用户信息：欢迎 + 个性签名；仅管理员标注 */
  var taglineEl = document.getElementById('dashTagline');
  if (taglineEl) {
    var userTagline = (profile && profile.tagline && String(profile.tagline).trim()) || '';
    if (userTagline) {
      taglineEl.textContent = userTagline;
      _stopTaglineRotation();
    } else {
      _startTaglineRotation(taglineEl);
    }
  }
  /* 欢迎语优先显示昵称（profiles.nickname / 注册姓名），都没有则保持「欢迎回来」 */
  var _meta = (user && user.user_metadata) || {};
  var displayName = (profile && profile.nickname && String(profile.nickname).trim())
                 || (_meta.nickname && String(_meta.nickname).trim())
                 || (_meta.name && String(_meta.name).trim())
                 || '';
  var welcomeEl = document.getElementById('dashWelcome');
  if (welcomeEl) welcomeEl.textContent = displayName ? ('欢迎回来，' + displayName) : '欢迎回来';
  var badge = document.getElementById('dashAdminBadge');
  if (badge) badge.style.display = (authLevel === 'admin') ? 'inline-flex' : 'none';

  /* 2.2 惰性初始化（首次显示时才挂事件 / 启动定时器） */
  if (!_dashInited) {
    _dashInited = true;
    _initDashClock();
    _initDashCalendar();
    _initDashAlmanac();
    _initDashWeather();
    _initDashPet();
  }
}

function hideHomeDashboard() {
  var sec = document.getElementById('homeDashboard');
  if (!sec) return;
  sec.style.display = 'none';
  var hero = document.getElementById('homeHero');
  if (hero) hero.style.display = '';
  /* 停掉定时器，省资源；下次 show 会重新启动 */
  if (_dashClockTimer)    { clearInterval(_dashClockTimer);    _dashClockTimer = null; }
  if (_dashWeatherTimer)  { clearInterval(_dashWeatherTimer);  _dashWeatherTimer = null; }
  if (_dashPetTimer)      { clearInterval(_dashPetTimer);      _dashPetTimer = null; }
  if (_dashPetHideTimer)  { clearTimeout(_dashPetHideTimer);   _dashPetHideTimer = null; }
  if (_petPoseTimer)      { clearTimeout(_petPoseTimer);       _petPoseTimer = null; }
  _stopTaglineRotation();
  _dashInited = false;
}

/* ==============================================================
 * 3. 实时时钟
 * ============================================================== */
function _initDashClock() {
  function tick() {
    var tEl = document.getElementById('dashTime');
    var dEl = document.getElementById('dashDate');
    if (!tEl) return;
    var now = new Date();
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    tEl.textContent = p2(now.getHours()) + ':' + p2(now.getMinutes()) + ':' + p2(now.getSeconds());
    if (dEl) {
      var wd = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
      dEl.textContent = now.getFullYear() + ' 年 ' + (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 · 星期' + wd;
    }
    // 手机端：header 时钟位被按钮行占用，时间小字显示在日历标题右侧（CSS 控制显隐）
    var cEl = document.getElementById('dashCalClock');
    if (cEl) cEl.textContent = p2(now.getHours()) + ':' + p2(now.getMinutes());
  }
  tick();
  _dashClockTimer = setInterval(tick, 1000);
}

/* ==============================================================
 * 4. 当月日历（可翻月，高亮今天）
 * ============================================================== */
function _initDashCalendar() {
  var now = new Date();
  _dashCalYear = now.getFullYear();
  _dashCalMonth = now.getMonth();
  var prev = document.getElementById('dashCalPrev');
  var next = document.getElementById('dashCalNext');
  if (prev) prev.addEventListener('click', function () { _shiftCalMonth(-1); });
  if (next) next.addEventListener('click', function () { _shiftCalMonth(1); });
  _renderDashCalendar();
}
function _shiftCalMonth(delta) {
  _dashCalMonth += delta;
  if (_dashCalMonth < 0)  { _dashCalMonth = 11; _dashCalYear -= 1; }
  if (_dashCalMonth > 11) { _dashCalMonth = 0;  _dashCalYear += 1; }
  _renderDashCalendar();
}
function _renderDashCalendar() {
  var grid = document.getElementById('dashCalGrid');
  var title = document.getElementById('dashCalTitle');
  if (!grid) return;
  if (title) title.textContent = _dashCalYear + ' 年 ' + (_dashCalMonth + 1) + ' 月';

  var today = new Date();
  var isThisMonth = (today.getFullYear() === _dashCalYear && today.getMonth() === _dashCalMonth);

  grid.innerHTML = '';

  /* 手机端显示「今天前后各一周」共 14 天；桌面端显示整月 */
  var compact = (typeof window !== 'undefined' && window.innerWidth <= 640);
  if (compact) {
    var center = isThisMonth ? new Date(today.getTime()) : new Date(_dashCalYear, _dashCalMonth, 15);
    var start = new Date(center.getTime());
    var startDay = start.getDay(); // 0=周日
    start.setDate(start.getDate() - startDay); // 回到本周日，再显示两周
    for (var i = 0; i < 14; i++) {
      var d = new Date(start.getTime());
      d.setDate(start.getDate() + i);
      var cell = document.createElement('span');
      cell.className = 'dash-cal-cell';
      cell.textContent = d.getDate();
      if (d.toDateString() === today.toDateString()) cell.classList.add('dash-cal-cell--today');
      var dow = d.getDay();
      if (dow === 0 || dow === 6) cell.classList.add('dash-cal-cell--weekend');
      grid.appendChild(cell);
    }
    return;
  }

  /* 1 号是星期几 → 前面补几个空格 */
  var firstDay = new Date(_dashCalYear, _dashCalMonth, 1).getDay();
  var daysInMonth = new Date(_dashCalYear, _dashCalMonth + 1, 0).getDate();
  for (var i = 0; i < firstDay; i++) {
    var sp = document.createElement('span');
    sp.className = 'dash-cal-cell dash-cal-cell--empty';
    grid.appendChild(sp);
  }
  for (var d = 1; d <= daysInMonth; d++) {
    var cell = document.createElement('span');
    cell.className = 'dash-cal-cell';
    cell.textContent = d;
    if (isThisMonth && d === today.getDate()) cell.classList.add('dash-cal-cell--today');
    /* 周六周日标红一点 */
    var dow = new Date(_dashCalYear, _dashCalMonth, d).getDay();
    if (dow === 0 || dow === 6) cell.classList.add('dash-cal-cell--weekend');
    grid.appendChild(cell);
  }
}

/* ==============================================================
 * 5. 今日黄历（纯前端农历换算，支持 1900-2100）
 * ============================================================== */
/* 农历数据表：每年一个 16 进制数（闰月位 + 各月大小），经典通用表 */
var _LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520
];
var _LUNAR_MONTH = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
var _LUNAR_DAY = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
var _GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
var _ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
var _ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

function _lunarYearDays(y) {
  var sum = 348, i;
  for (i = 0x8000; i > 0x8; i >>= 1) sum += (_LUNAR_INFO[y - 1900] & i) ? 1 : 0;
  return sum + _lunarLeapDays(y);
}
function _lunarLeapMonth(y) { return _LUNAR_INFO[y - 1900] & 0xf; }
function _lunarLeapDays(y) {
  if (_lunarLeapMonth(y)) return (_LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29;
  return 0;
}
function _lunarMonthDays(y, m) { return (_LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29; }

/* 公历 → 农历（基准 1900-01-31 = 正月初一） */
function _solarToLunar(date) {
  var y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  var offset = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000);
  var i, temp = 0;
  for (i = 1900; i < 2101 && offset > 0; i++) { temp = _lunarYearDays(i); offset -= temp; }
  if (offset < 0) { offset += temp; i--; }
  var lunarY = i;
  var leap = _lunarLeapMonth(lunarY), isLeap = false;
  var j = 1;
  for (; j < 13 && offset > 0; j++) {
    if (leap > 0 && j === leap + 1 && !isLeap) { --j; isLeap = true; temp = _lunarLeapDays(lunarY); }
    else { temp = _lunarMonthDays(lunarY, j); }
    if (isLeap && j === leap + 1) isLeap = false;
    offset -= temp;
  }
  if (offset === 0 && leap > 0 && j === leap + 1) {
    if (isLeap) { isLeap = false; } else { isLeap = true; --j; }
  }
  if (offset < 0) { offset += temp; --j; }
  return { y: lunarY, m: j, d: offset + 1, isLeap: isLeap };
}

/* 宜 / 忌词条（教学场景向，按日期确定性抽取，同一天结果稳定） */
var _YI_LIST = ['备课', '批改作业', '表扬学生', '读书充电', '午休小憩', '喝热茶', '整理讲义',
  '早点下班', '运动出汗', '早睡', '听音乐', '收拾办公桌', '约同事散步', '深呼吸放松', '多喝水'];
var _JI_LIST = ['熬夜', '久坐不动', '空着肚子上课', '拖堂', '生气', '喝太多咖啡', '忘记喝水',
  '刷手机太久', '带情绪上课', '不吃早饭', '对着屏幕不眨眼'];

/* 按日期做确定性伪随机抽取 n 个词条 */
function _pickAlmanacItems(list, n, salt) {
  var now = new Date();
  var seed = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate() + salt * 7919;
  var picked = [];
  for (var k = 0; k < n; k++) {
    seed = (seed * 9301 + 49297) % 233280;
    var idx = Math.floor(seed / 233280 * list.length);
    if (picked.indexOf(list[idx]) !== -1) idx = (idx + 1) % list.length;
    picked.push(list[idx]);
  }
  return picked;
}

function _initDashAlmanac() {
  var box = document.getElementById('dashAlmanacBody');
  if (!box) return;
  var now = new Date();
  var lu = _solarToLunar(now);
  var gan = _GAN[(lu.y - 4) % 10];
  var zhi = _ZHI[(lu.y - 4) % 12];
  var zodiac = _ZODIAC[(lu.y - 4) % 12];
  var monthName = (lu.isLeap ? '闰' : '') + _LUNAR_MONTH[lu.m - 1] + '月';
  var dayName = _LUNAR_DAY[lu.d - 1] || (lu.d + '日');
  var yi = _pickAlmanacItems(_YI_LIST, 3, 1);
  var ji = _pickAlmanacItems(_JI_LIST, 2, 2);
  box.innerHTML =
    '<div class="dash-almanac__date">农历 ' + monthName + dayName + '</div>' +
    '<div class="dash-almanac__year">' + gan + zhi + '年 · ' + zodiac + '年</div>' +
    '<div class="dash-almanac__rows">' +
      '<div class="dash-almanac__row dash-almanac__row--yi"><b>宜</b>' + yi.join(' · ') + '</div>' +
      '<div class="dash-almanac__row dash-almanac__row--ji"><b>忌</b>' + ji.join(' · ') + '</div>' +
    '</div>';
  /* 把"宜"存起来给玩偶说 */
  _dashTodayYi = yi[0];
}
var _dashTodayYi = '';

/* ==============================================================
 * 6. 天气（Open-Meteo）
 * ============================================================== */
function _initDashWeather() {
  var changeBtn = document.getElementById('dashCityChange');
  if (changeBtn) changeBtn.addEventListener('click', function () { _openCityPicker(); });

  var city = _getSavedCity();
  if (city && city.lat !== undefined) {
    _loadWeather(city);
  } else {
    /* 第一次：弹选择框让用户挑城市（若期间已退出登录则不弹） */
    setTimeout(function () {
      var sec = document.getElementById('homeDashboard');
      if (sec && sec.style.display !== 'none') _openCityPicker();
    }, 400);
  }
  /* 每 30 分钟自动刷新一次天气 */
  _dashWeatherTimer = setInterval(function () {
    var c = _getSavedCity();
    if (c && c.lat !== undefined) _loadWeather(c);
  }, 30 * 60 * 1000);
}

function _loadWeather(city) {
  var curWrap  = document.getElementById('dashWeatherNow');
  var sumEl    = document.getElementById('dashWeatherSummary');
  var alertEl  = document.getElementById('dashWeatherAlert');
  var hourEl   = document.getElementById('dashWeatherHours');
  var cityName = document.getElementById('dashCityName');

  if (curWrap) curWrap.classList.add('dash-weather--loading');
  if (sumEl)   sumEl.textContent = '⏳ 天气数据加载中…';
  if (alertEl) alertEl.textContent = '';
  if (hourEl)  hourEl.innerHTML = '';

  if (cityName) cityName.textContent = '📍 ' + city.name;

  var url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + encodeURIComponent(city.lat)
    + '&longitude=' + encodeURIComponent(city.lon)
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m'
    + '&hourly=weather_code,temperature_2m,precipitation_probability'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
    + '&timezone=auto&forecast_days=2';

  // 设置超时处理
  var timeout = setTimeout(function() {
    if (curWrap) curWrap.classList.remove('dash-weather--loading');
    if (sumEl) sumEl.textContent = '❌ 天气获取超时，请检查网络后重试。';
  }, 10000);

  fetch(url).then(function (r) {
    clearTimeout(timeout);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (data) {
    _renderWeather(data, city);
  }).catch(function (error) {
    clearTimeout(timeout);
    console.error('[TeachTools] 天气获取失败:', error);
    if (curWrap) curWrap.classList.remove('dash-weather--loading');
    if (sumEl) sumEl.textContent = '❌ 天气获取失败，可点击右上角「切换」后重试。';
  });
}

function _renderWeather(data, city) {
  var cur = data.current || {};
  var daily = data.daily || {};
  var hourly = data.hourly || {};

  /* 5.1 当前天气 */
  var curWrap = document.getElementById('dashWeatherNow');
  if (curWrap) {
    curWrap.classList.remove('dash-weather--loading');
    var code = (cur.weather_code !== undefined) ? cur.weather_code : -1;
    var info = _wmoInfo(code);
    var cityName = document.getElementById('dashCityName');
    // city 参数是对象 {name,lat,lon}，取 name；回退取标题里的城市
    var cityText = (city && city.name) ? city.name
                   : (cityName ? cityName.textContent.replace(/^📍\s*/, '') : '当前城市');

    // 桌面端完整天气（同时内置手机端紧凑行）
    curWrap.innerHTML =
      '<div class="dash-wn__compact">' +
        '<span class="dash-wn__city" id="dashWeatherCity">' + cityText + '</span>' +
        '<span class="dash-wn__sep">·</span>' +
        '<span class="dash-wn__desc" id="dashWeatherCompactDesc">' + info[0] + '</span>' +
      '</div>' +
      '<div class="dash-weather-range" id="dashWeatherRange"></div>' +
      '<div class="dash-wn__main">' +
        '<span class="dash-wn__icon">' + info[1] + '</span>' +
        '<span class="dash-wn__temp">' + (cur.temperature_2m !== undefined ? Math.round(cur.temperature_2m) : '--') + '°</span>' +
      '</div>' +
      '<div class="dash-wn__desc">' + info[0] + '</div>' +
      '<div class="dash-wn__meta">体感 ' + (cur.apparent_temperature !== undefined ? Math.round(cur.apparent_temperature) : '--') + '° · 湿度 ' +
        (cur.relative_humidity_2m !== undefined ? cur.relative_humidity_2m : '--') + '% · 风 ' +
        (cur.wind_speed_10m !== undefined ? Math.round(cur.wind_speed_10m) : '--') + ' km/h</div>';

    // 同步把标题里的城市名也改成真实城市
    if (cityName && city && city.name) cityName.textContent = '📍 ' + city.name;
  }

  /* 5.2 全天概况 */
  var sumEl = document.getElementById('dashWeatherSummary');
  if (sumEl && daily.time && daily.time.length) {
    var dCode = (daily.weather_code && daily.weather_code.length) ? daily.weather_code[0] : -1;
    var dInfo = _wmoInfo(dCode);
    var tMax = (daily.temperature_2m_max && daily.temperature_2m_max.length) ? Math.round(daily.temperature_2m_max[0]) : '--';
    var tMin = (daily.temperature_2m_min && daily.temperature_2m_min.length) ? Math.round(daily.temperature_2m_min[0]) : '--';
    var pMax = (daily.precipitation_probability_max && daily.precipitation_probability_max.length) ? daily.precipitation_probability_max[0] : null;
    var sunR = (daily.sunrise && daily.sunrise.length) ? String(daily.sunrise[0]).slice(11, 16) : '--';
    var sunS = (daily.sunset && daily.sunset.length) ? String(daily.sunset[0]).slice(11, 16) : '--';
    var html = '今天' + dInfo[0] + '，' + tMin + '° ~ ' + tMax + '°';
    if (pMax !== null && pMax !== undefined) html += '，最大降水概率 ' + pMax + '%';
    html += '；日出 ' + sunR + '，日落 ' + sunS + '。';
    sumEl.textContent = html;

    // 同步填充手机端温度范围行
    var rangeEl2 = document.getElementById('dashWeatherRange');
    if (rangeEl2) rangeEl2.textContent = '今天 ' + tMin + '° ~ ' + tMax + '°';
  }

  /* 5.3 降水提醒（未来 12 小时内第一次降水） */
  var alertEl = document.getElementById('dashWeatherAlert');
  if (alertEl && hourly.time && hourly.time.length) {
    var nowMs = Date.now();
    var alertMsg = '';
    var curCode = (cur.weather_code !== undefined) ? cur.weather_code : -1;
    if (_isPrecipCode(curCode)) {
      alertMsg = '🌧️ 现在就有' + _wmoDesc(curCode) + '，出门记得带伞～';
    } else {
      for (var i = 0; i < hourly.time.length; i++) {
        var hMs = new Date(hourly.time[i] + ':00').getTime(); /* API 返回 "2026-09-02T14:00" 本地时区（timezone=auto） */
        var diffH = (hMs - nowMs) / 3600000;
        if (diffH <= 0.05) continue;   // 跳过已过去的整点
        if (diffH > 12) break;         // 只看未来 12 小时
        var hCode = hourly.weather_code[i];
        var prob = (hourly.precipitation_probability && hourly.precipitation_probability[i] !== undefined)
                   ? hourly.precipitation_probability[i] : null;
        if (_isPrecipCode(hCode)) {
          var hText = (diffH < 1) ? Math.max(1, Math.round(diffH * 60)) + ' 分钟后'
                     : '约 ' + Math.round(diffH) + ' 小时后';
          alertMsg = '⏰ ' + hText + '有' + _wmoDesc(hCode) +
                     (prob !== null ? '（降水概率 ' + prob + '%）' : '') + '，记得带伞 ☂️';
          break;
        }
      }
      if (!alertMsg) alertMsg = '🙂 未来 12 小时无降水，放心出门。';
    }
    alertEl.textContent = alertMsg;
  }

  /* 5.4 逐小时预报（未来 12 小时） */
  var hourEl = document.getElementById('dashWeatherHours');
  if (hourEl && hourly.time && hourly.time.length) {
    var nowMs2 = Date.now();
    hourEl.innerHTML = '';
    var shown = 0;
    for (var j = 0; j < hourly.time.length && shown < 12; j++) {
      var t = hourly.time[j];
      var hMs2 = new Date(t + ':00').getTime();
      if (hMs2 <= nowMs2 - 1800000) continue; // 从当前小时开始往后显示（半小时容差）
      var hCode2 = hourly.weather_code[j];
      var hTemp = (hourly.temperature_2m && hourly.temperature_2m[j] !== undefined) ? Math.round(hourly.temperature_2m[j]) : '--';
      var hProb = (hourly.precipitation_probability && hourly.precipitation_probability[j] !== undefined)
                  ? hourly.precipitation_probability[j] : null;
      var chip = document.createElement('div');
      chip.className = 'dash-wh-chip';
      chip.innerHTML =
        '<div class="dash-wh-chip__time">' + t.slice(11, 13) + '时</div>' +
        '<div class="dash-wh-chip__icon">' + _wmoIcon(hCode2) + '</div>' +
        '<div class="dash-wh-chip__temp">' + hTemp + '°</div>' +
        '<div class="dash-wh-chip__prob' + ((hProb !== null && hProb >= 30) ? ' dash-wh-chip__prob--wet' : '') + '">' +
          ((hProb !== null && hProb >= 10) ? hProb + '%' : '&nbsp;') + '</div>';
      hourEl.appendChild(chip);
      shown++;
    }
  }
}

/* ==============================================================
 * 6. 城市选择弹窗（搜索 + 常用城市）
 * ============================================================== */
function _openCityPicker() {
  var modal = document.getElementById('cityPickerModal');
  if (!modal) return;
  modal.style.display = 'flex';

  /* 绑定一次（幂等） */
  if (!modal._ttBound) {
    modal._ttBound = true;
    var closeBtn = modal.querySelector('[data-modal-close="cityPickerModal"]') || modal.querySelector('.modal-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { modal.style.display = 'none'; });
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.style.display = 'none'; });

    var input = document.getElementById('citySearchInput');
    var btn = document.getElementById('citySearchBtn');
    function doSearch() {
      var q = (input && input.value || '').trim();
      if (!q) return;
      _searchCity(q);
    }
    if (btn) btn.addEventListener('click', doSearch);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });

    /* 常用城市 chips */
    var hot = document.getElementById('cityHotList');
    if (hot) {
      hot.innerHTML = '';
      _HOT_CITIES.forEach(function (c) {
        var s = document.createElement('button');
        s.type = 'button';
        s.className = 'city-chip';
        s.textContent = c[0];
        s.addEventListener('click', function () {
          _saveCity({ name: c[0], lat: c[1], lon: c[2] });
          modal.style.display = 'none';
          _loadWeather({ name: c[0], lat: c[1], lon: c[2] });
        });
        hot.appendChild(s);
      });
    }
  }
  var input2 = document.getElementById('citySearchInput');
  if (input2) { input2.value = ''; input2.focus(); }
  var res = document.getElementById('citySearchResult');
  if (res) res.innerHTML = '';
}

/* ---------- 6-1 本地内置中国城市表（兜底 Open-Meteo 中文搜索盲区） ----------
 * Open-Meteo 的城市库（GeoNames）对中文地名收录不全（如"驻马店"搜不到），
 * 这里内置全国地级行政区 + 常见城市坐标（精确到 0.01°，天气查询足够用）。
 * 结构：[城市名, 省份, 纬度, 经度]
 */
var _CN_CITIES = [
  // 直辖市
  ['北京','北京市',39.90,116.41],['上海','上海市',31.23,121.47],['天津','天津市',39.13,117.20],['重庆','重庆市',29.56,106.55],
  // 河北
  ['石家庄','河北省',38.04,114.51],['唐山','河北省',39.63,118.18],['秦皇岛','河北省',39.94,119.60],['邯郸','河北省',36.63,114.54],
  ['邢台','河北省',37.07,114.50],['保定','河北省',38.87,115.46],['张家口','河北省',40.77,114.88],['承德','河北省',40.95,117.96],
  ['沧州','河北省',38.30,116.84],['廊坊','河北省',39.54,116.68],['衡水','河北省',37.74,115.67],
  // 山西
  ['太原','山西省',37.87,112.55],['大同','山西省',40.08,113.30],['阳泉','山西省',37.86,113.58],['长治','山西省',36.20,113.12],
  ['晋城','山西省',35.49,112.85],['朔州','山西省',39.33,112.43],['晋中','山西省',37.69,112.75],['运城','山西省',35.03,111.00],
  ['忻州','山西省',38.42,112.73],['临汾','山西省',36.08,111.52],['吕梁','山西省',37.52,111.14],
  // 内蒙古
  ['呼和浩特','内蒙古自治区',40.84,111.75],['包头','内蒙古自治区',40.66,109.84],['乌海','内蒙古自治区',39.65,106.79],
  ['赤峰','内蒙古自治区',42.26,118.89],['通辽','内蒙古自治区',43.65,122.24],['鄂尔多斯','内蒙古自治区',39.61,109.78],
  ['呼伦贝尔','内蒙古自治区',49.21,119.77],['巴彦淖尔','内蒙古自治区',40.74,107.42],['乌兰察布','内蒙古自治区',40.99,113.13],
  ['兴安盟','内蒙古自治区',46.08,122.05],['锡林郭勒盟','内蒙古自治区',43.93,116.05],['阿拉善盟','内蒙古自治区',38.85,105.73],
  // 辽宁
  ['沈阳','辽宁省',41.81,123.43],['大连','辽宁省',38.91,121.61],['鞍山','辽宁省',41.11,122.99],['抚顺','辽宁省',41.88,123.96],
  ['本溪','辽宁省',41.29,123.77],['丹东','辽宁省',40.13,124.38],['锦州','辽宁省',41.10,121.13],['营口','辽宁省',40.67,122.24],
  ['阜新','辽宁省',42.02,121.67],['辽阳','辽宁省',41.27,123.17],['盘锦','辽宁省',41.12,122.07],['铁岭','辽宁省',42.29,123.84],
  ['朝阳','辽宁省',41.57,120.45],['葫芦岛','辽宁省',40.71,120.84],
  // 吉林
  ['长春','吉林省',43.82,125.32],['吉林','吉林省',43.84,126.55],['四平','吉林省',43.17,124.35],['辽源','吉林省',42.89,125.14],
  ['通化','吉林省',41.73,125.94],['白山','吉林省',41.94,126.42],['松原','吉林省',45.14,124.83],['白城','吉林省',45.62,122.84],
  ['延边','吉林省',42.91,129.51],
  // 黑龙江
  ['哈尔滨','黑龙江省',45.80,126.53],['齐齐哈尔','黑龙江省',47.35,123.92],['鸡西','黑龙江省',45.30,130.97],
  ['鹤岗','黑龙江省',47.35,130.30],['双鸭山','黑龙江省',46.65,131.16],['大庆','黑龙江省',46.59,125.10],
  ['伊春','黑龙江省',47.73,128.84],['佳木斯','黑龙江省',46.80,130.32],['七台河','黑龙江省',45.77,131.00],
  ['牡丹江','黑龙江省',44.55,129.63],['黑河','黑龙江省',50.25,127.53],['绥化','黑龙江省',46.65,126.99],
  ['大兴安岭','黑龙江省',52.33,124.71],
  // 江苏
  ['南京','江苏省',32.06,118.80],['无锡','江苏省',31.49,120.31],['徐州','江苏省',34.20,117.28],['常州','江苏省',31.78,119.97],
  ['苏州','江苏省',31.30,120.58],['南通','江苏省',31.98,120.89],['连云港','江苏省',34.60,119.22],['淮安','江苏省',33.61,119.02],
  ['盐城','江苏省',33.35,120.16],['扬州','江苏省',32.39,119.41],['镇江','江苏省',32.19,119.42],['泰州','江苏省',32.45,119.92],
  ['宿迁','江苏省',33.96,118.28],
  // 浙江
  ['杭州','浙江省',30.27,120.16],['宁波','浙江省',29.87,121.54],['温州','浙江省',28.00,120.67],['嘉兴','浙江省',30.75,120.76],
  ['湖州','浙江省',30.89,120.09],['绍兴','浙江省',30.03,120.58],['金华','浙江省',29.10,119.65],['衢州','浙江省',28.94,118.87],
  ['舟山','浙江省',29.99,122.21],['台州','浙江省',28.66,121.42],['丽水','浙江省',28.45,119.92],
  // 安徽
  ['合肥','安徽省',31.82,117.23],['芜湖','安徽省',31.35,118.43],['蚌埠','安徽省',32.92,117.39],['淮南','安徽省',32.63,117.02],
  ['马鞍山','安徽省',31.67,118.51],['淮北','安徽省',33.95,116.80],['铜陵','安徽省',30.95,117.81],['安庆','安徽省',30.54,117.06],
  ['黄山','安徽省',29.71,118.34],['滁州','安徽省',32.30,118.32],['阜阳','安徽省',32.89,115.81],['宿州','安徽省',33.65,116.96],
  ['六安','安徽省',31.75,116.52],['亳州','安徽省',33.85,115.78],['池州','安徽省',30.66,117.49],['宣城','安徽省',30.94,118.76],
  // 福建
  ['福州','福建省',26.07,119.30],['厦门','福建省',24.48,118.09],['莆田','福建省',25.45,119.01],['三明','福建省',26.26,117.64],
  ['泉州','福建省',24.87,118.68],['漳州','福建省',24.51,117.65],['南平','福建省',26.64,118.18],['龙岩','福建省',25.08,117.02],
  ['宁德','福建省',26.66,119.55],
  // 江西
  ['南昌','江西省',28.68,115.86],['景德镇','江西省',29.27,117.18],['萍乡','江西省',27.62,113.85],['九江','江西省',29.71,116.00],
  ['新余','江西省',27.82,114.92],['鹰潭','江西省',28.26,117.07],['赣州','江西省',25.83,114.93],['吉安','江西省',27.11,114.99],
  ['宜春','江西省',27.80,114.42],['抚州','江西省',27.98,116.36],['上饶','江西省',28.45,117.94],
  // 山东
  ['济南','山东省',36.65,117.12],['青岛','山东省',36.07,120.38],['淄博','山东省',36.81,118.05],['枣庄','山东省',34.81,117.32],
  ['东营','山东省',37.43,118.67],['烟台','山东省',37.46,121.45],['潍坊','山东省',36.70,119.16],['济宁','山东省',35.42,116.59],
  ['泰安','山东省',36.20,117.09],['威海','山东省',37.51,122.12],['日照','山东省',35.42,119.53],['临沂','山东省',35.10,118.36],
  ['德州','山东省',37.44,116.36],['聊城','山东省',36.46,115.99],['滨州','山东省',37.38,117.97],['菏泽','山东省',35.23,115.48],
  // 河南
  ['郑州','河南省',34.75,113.63],['开封','河南省',34.80,114.31],['洛阳','河南省',34.62,112.45],['平顶山','河南省',33.77,113.19],
  ['安阳','河南省',36.10,114.39],['鹤壁','河南省',35.75,114.30],['新乡','河南省',35.30,113.93],['焦作','河南省',35.22,113.24],
  ['濮阳','河南省',35.76,115.03],['许昌','河南省',34.04,113.85],['漯河','河南省',33.58,114.05],['三门峡','河南省',34.77,111.20],
  ['南阳','河南省',32.99,112.53],['商丘','河南省',34.41,115.65],['信阳','河南省',32.15,114.09],['周口','河南省',33.63,114.70],
  ['驻马店','河南省',33.01,114.02],['济源','河南省',35.07,112.60],
  // 湖北
  ['武汉','湖北省',30.59,114.31],['黄石','湖北省',30.20,115.04],['十堰','湖北省',32.63,110.80],['宜昌','湖北省',30.69,111.29],
  ['襄阳','湖北省',32.01,112.12],['鄂州','湖北省',30.39,114.89],['荆门','湖北省',31.04,112.20],['孝感','湖北省',30.92,113.92],
  ['荆州','湖北省',30.33,112.24],['黄冈','湖北省',30.45,114.87],['咸宁','湖北省',29.84,114.32],['随州','湖北省',31.69,113.38],
  ['恩施','湖北省',30.27,109.49],['仙桃','湖北省',30.36,113.44],['潜江','湖北省',30.40,112.90],['天门','湖北省',30.66,113.17],
  // 湖南
  ['长沙','湖南省',28.23,112.94],['株洲','湖南省',27.83,113.13],['湘潭','湖南省',27.83,112.94],['衡阳','湖南省',26.89,112.57],
  ['邵阳','湖南省',27.24,111.47],['岳阳','湖南省',29.36,113.13],['常德','湖南省',29.03,111.70],['张家界','湖南省',29.12,110.48],
  ['益阳','湖南省',28.55,112.36],['郴州','湖南省',25.79,113.01],['永州','湖南省',26.42,111.61],['怀化','湖南省',27.55,110.00],
  ['娄底','湖南省',27.70,112.00],['湘西','湖南省',28.31,109.74],
  // 广东
  ['广州','广东省',23.13,113.26],['韶关','广东省',24.81,113.60],['深圳','广东省',22.54,114.06],['珠海','广东省',22.27,113.58],
  ['汕头','广东省',23.35,116.68],['佛山','广东省',23.02,113.12],['江门','广东省',22.58,113.08],['湛江','广东省',21.27,110.36],
  ['茂名','广东省',21.66,110.93],['肇庆','广东省',23.05,112.47],['惠州','广东省',23.11,114.42],['梅州','广东省',24.29,116.12],
  ['汕尾','广东省',22.79,115.37],['河源','广东省',23.74,114.70],['阳江','广东省',21.86,111.98],['清远','广东省',23.68,113.06],
  ['东莞','广东省',23.02,113.75],['中山','广东省',22.52,113.39],['潮州','广东省',23.66,116.62],['揭阳','广东省',23.55,116.37],
  ['云浮','广东省',22.92,112.04],
  // 广西
  ['南宁','广西壮族自治区',22.82,108.32],['柳州','广西壮族自治区',24.33,109.42],['桂林','广西壮族自治区',25.28,110.29],
  ['梧州','广西壮族自治区',23.48,111.28],['北海','广西壮族自治区',21.48,109.12],['防城港','广西壮族自治区',21.69,108.35],
  ['钦州','广西壮族自治区',21.98,108.65],['贵港','广西壮族自治区',23.11,109.60],['玉林','广西壮族自治区',22.65,110.18],
  ['百色','广西壮族自治区',23.90,106.62],['贺州','广西壮族自治区',24.40,111.57],['河池','广西壮族自治区',24.70,108.06],
  ['来宾','广西壮族自治区',23.75,109.23],['崇左','广西壮族自治区',22.38,107.36],
  // 海南
  ['海口','海南省',20.04,110.32],['三亚','海南省',18.25,109.51],['三沙','海南省',16.83,112.34],['儋州','海南省',19.52,109.58],
  ['五指山','海南省',18.78,109.52],['琼海','海南省',19.03,110.47],['文昌','海南省',19.54,110.75],['东方','海南省',19.10,108.65],
  ['万宁','海南省',18.80,110.36],
  // 四川
  ['成都','四川省',30.57,104.07],['自贡','四川省',29.34,104.78],['攀枝花','四川省',26.58,101.72],['泸州','四川省',28.87,105.44],
  ['德阳','四川省',31.13,104.40],['绵阳','四川省',31.47,104.68],['广元','四川省',32.44,105.84],['遂宁','四川省',30.51,105.57],
  ['内江','四川省',29.58,105.06],['乐山','四川省',29.55,103.77],['南充','四川省',30.84,106.08],['眉山','四川省',30.05,103.83],
  ['宜宾','四川省',28.75,104.64],['广安','四川省',30.46,106.63],['达州','四川省',31.21,107.47],['雅安','四川省',30.01,103.00],
  ['巴中','四川省',31.87,106.75],['资阳','四川省',30.12,104.64],['阿坝','四川省',31.90,102.22],['甘孜','四川省',30.05,101.96],
  ['凉山','四川省',27.88,102.27],
  // 贵州
  ['贵阳','贵州省',26.65,106.63],['六盘水','贵州省',26.59,104.83],['遵义','贵州省',27.72,106.93],['安顺','贵州省',26.25,105.95],
  ['毕节','贵州省',27.28,105.29],['铜仁','贵州省',27.73,109.19],['黔西南','贵州省',25.09,104.90],['黔东南','贵州省',26.58,107.98],
  ['黔南','贵州省',26.25,107.52],
  // 云南
  ['昆明','云南省',24.88,102.83],['曲靖','云南省',25.49,103.80],['玉溪','云南省',24.35,102.55],['保山','云南省',25.11,99.16],
  ['昭通','云南省',27.34,103.72],['丽江','云南省',26.86,100.23],['普洱','云南省',22.79,100.97],['临沧','云南省',23.88,100.09],
  ['楚雄','云南省',25.04,101.55],['红河','云南省',23.36,103.38],['文山','云南省',23.37,104.24],['西双版纳','云南省',22.01,100.80],
  ['大理','云南省',25.60,100.27],['德宏','云南省',24.43,98.59],['怒江','云南省',25.82,98.86],['迪庆','云南省',27.82,99.70],
  // 西藏
  ['拉萨','西藏自治区',29.65,91.14],['日喀则','西藏自治区',29.27,88.88],['昌都','西藏自治区',31.14,97.17],
  ['林芝','西藏自治区',29.65,94.36],['山南','西藏自治区',29.24,91.77],['那曲','西藏自治区',31.48,92.06],
  ['阿里','西藏自治区',32.50,80.10],
  // 陕西
  ['西安','陕西省',34.34,108.94],['铜川','陕西省',34.90,108.95],['宝鸡','陕西省',34.36,107.24],['咸阳','陕西省',34.33,108.71],
  ['渭南','陕西省',34.50,109.51],['延安','陕西省',36.59,109.49],['汉中','陕西省',33.07,107.02],['榆林','陕西省',38.29,109.73],
  ['安康','陕西省',32.69,109.03],['商洛','陕西省',33.87,109.94],
  // 甘肃
  ['兰州','甘肃省',36.06,103.83],['嘉峪关','甘肃省',39.77,98.29],['金昌','甘肃省',38.52,102.19],['白银','甘肃省',36.55,104.14],
  ['天水','甘肃省',34.58,105.72],['武威','甘肃省',37.93,102.64],['张掖','甘肃省',38.93,100.45],['平凉','甘肃省',35.54,106.68],
  ['酒泉','甘肃省',39.73,98.49],['庆阳','甘肃省',35.71,107.64],['定西','甘肃省',35.58,104.63],['陇南','甘肃省',33.40,104.92],
  ['临夏','甘肃省',35.60,103.21],['甘南','甘肃省',34.98,102.91],
  // 青海
  ['西宁','青海省',36.62,101.78],['海东','青海省',36.50,102.10],['海北','青海省',36.95,100.90],['黄南','青海省',35.52,102.02],
  ['果洛','青海省',34.47,100.24],['玉树','青海省',33.00,97.01],['海西','青海省',37.37,97.37],
  // 宁夏
  ['银川','宁夏回族自治区',38.49,106.23],['石嘴山','宁夏回族自治区',38.98,106.38],['吴忠','宁夏回族自治区',37.99,106.20],
  ['固原','宁夏回族自治区',36.00,106.24],['中卫','宁夏回族自治区',37.50,105.19],
  // 新疆
  ['乌鲁木齐','新疆维吾尔自治区',43.83,87.62],['克拉玛依','新疆维吾尔自治区',45.58,84.89],['吐鲁番','新疆维吾尔自治区',42.95,89.19],
  ['哈密','新疆维吾尔自治区',42.82,93.51],['昌吉','新疆维吾尔自治区',44.01,87.30],['博尔塔拉','新疆维吾尔自治区',44.91,82.07],
  ['巴音郭楞','新疆维吾尔自治区',41.76,86.15],['阿克苏','新疆维吾尔自治区',41.17,80.26],['克孜勒苏','新疆维吾尔自治区',39.72,76.17],
  ['喀什','新疆维吾尔自治区',39.47,75.99],['和田','新疆维吾尔自治区',37.11,79.92],['伊犁','新疆维吾尔自治区',43.92,81.28],
  ['塔城','新疆维吾尔自治区',46.75,82.98],['阿勒泰','新疆维吾尔自治区',47.84,88.14],['石河子','新疆维吾尔自治区',44.31,86.08],
  // 港澳台
  ['香港','中国香港',22.32,114.17],['澳门','中国澳门',22.20,113.55],
  ['台北','中国台湾',25.03,121.57],['新北','中国台湾',25.01,121.47],['桃园','中国台湾',24.99,121.31],['台中','中国台湾',24.15,120.67],
  ['台南','中国台湾',22.99,120.21],['高雄','中国台湾',22.62,120.31],['基隆','中国台湾',25.13,121.74],['新竹','中国台湾',24.80,120.97],
  ['嘉义','中国台湾',23.48,120.45],
  // 常用县级市和区（扩展覆盖）
  ['昆山','江苏省',31.38,120.95],['江阴','江苏省',31.91,120.26],['张家港','江苏省',31.87,120.55],['常熟','江苏省',31.65,120.74],
  ['太仓','江苏省',31.45,121.10],['慈溪','浙江省',30.17,121.14],['余姚','浙江省',30.04,121.15],['义乌','浙江省',29.31,120.06],
  ['温岭','浙江省',28.37,121.37],['瑞安','浙江省',27.80,120.65],['乐清','浙江省',28.12,120.94],['诸暨','浙江省',29.71,120.23],
  ['海宁','浙江省',30.51,120.69],['桐乡','浙江省',30.64,120.50],['平湖','浙江省',30.70,121.01],['海盐','浙江省',30.52,120.95],
  ['嘉善','浙江省',30.83,120.92],['德清','浙江省',30.54,119.96],['长兴','浙江省',31.01,119.91],['安吉','浙江省',30.68,119.68],
  ['桐庐','浙江省',29.79,119.64],['淳安','浙江省',29.61,119.03],['建德','浙江省',29.48,119.28],['富阳','浙江省',30.07,119.95],
  ['临安','浙江省',30.23,119.72],['胶州','山东省',36.28,120.03],['即墨','山东省',36.39,120.45],['平度','山东省',36.77,119.97],
  ['莱西','山东省',36.86,120.53],['滕州','山东省',35.09,117.16],['龙口','山东省',37.64,120.51],['莱阳','山东省',36.97,120.71],
  ['莱州','山东省',37.18,119.94],['蓬莱','山东省',37.81,120.75],['招远','山东省',37.36,120.41],['栖霞','山东省',37.30,120.83],
  ['海阳','山东省',36.77,121.15],['青州','山东省',36.68,118.47],['诸城','山东省',36.02,119.41],['寿光','山东省',36.88,118.73],
  ['安丘','山东省',36.43,119.20],['高密','山东省',36.38,119.75],['昌邑','山东省',36.86,119.40],['乳山','山东省',36.89,121.52],
  ['荣成','山东省',37.16,122.41],['邹城','山东省',35.40,116.97],['肥城','山东省',36.25,116.77],['新泰','山东省',35.91,117.77],
  ['文登','山东省',37.20,122.05],['平阴','山东省',36.29,116.46],['济阳','山东省',36.98,117.22],['商河','山东省',37.31,117.15],
  ['禹城','山东省',36.93,116.64],['乐陵','山东省',37.73,117.23],['临清','山东省',36.84,115.70],['茌平','山东省',36.58,116.25],
  ['高唐','山东省',36.86,116.23],['东阿','山东省',36.33,116.25],['阳谷','山东省',36.11,115.79],['莘县','山东省',36.23,115.67],
  ['冠县','山东省',36.48,115.44],['无棣','山东省',37.73,117.98],['博兴','山东省',37.13,118.12],['邹平','山东省',36.90,117.75],
  ['惠民','山东省',37.49,117.51],['阳信','山东省',37.65,117.58],['沾化','山东省',37.70,118.13],
  ['新密','河南省',34.54,113.38],['荥阳','河南省',34.79,113.39],['新郑','河南省',34.40,113.74],['登封','河南省',34.46,113.02],
  ['中牟','河南省',34.71,114.02],['巩义','河南省',34.75,112.98],['偃师','河南省',34.72,112.79],['汝州','河南省',34.16,112.84],
  ['舞钢','河南省',33.30,113.52],['林州','河南省',36.07,113.82],['卫辉','河南省',35.40,114.06],['辉县','河南省',35.46,113.80],
  ['沁阳','河南省',34.94,112.95],['孟州','河南省',34.91,112.79],['禹州','河南省',34.16,113.49],['长葛','河南省',34.22,113.77],
  ['义马','河南省',34.75,111.88],['灵宝','河南省',34.52,110.89],['永城','河南省',33.93,116.36],['项城','河南省',33.43,114.90],
  ['鹿邑','河南省',33.86,115.48],['沈丘','河南省',33.40,115.08],['郸城','河南省',33.63,115.18],['太康','河南省',34.06,114.83],
  ['商水','河南省',33.54,114.60],['西华','河南省',33.79,114.52],['扶沟','河南省',34.06,114.39],['淮阳','河南省',33.73,114.88],
  ['民权','河南省',34.65,115.14],['睢县','河南省',34.44,115.07],['宁陵','河南省',34.45,115.31],['柘城','河南省',34.08,115.31],
  ['虞城','河南省',34.40,115.86],['夏邑','河南省',34.23,116.13],
  ['仙桃','湖北省',30.37,113.45],['潜江','湖北省',30.42,112.89],['天门','湖北省',30.65,113.17],['汉川','湖北省',30.66,113.84],
  ['当阳','湖北省',30.83,111.79],['枝江','湖北省',30.43,111.77],['宜都','湖北省',30.38,111.45],['丹江口','湖北省',32.55,111.51],
  ['老河口','湖北省',32.38,111.67],['枣阳','湖北省',32.13,112.77],['宜城','湖北省',31.72,112.25],['钟祥','湖北省',31.17,112.58],
  ['京山','湖北省',31.02,113.13],['沙洋','湖北省',30.70,112.59],['安陆','湖北省',31.27,113.69],['汉川','湖北省',30.66,113.84],
  ['应城','湖北省',30.95,113.57],['云梦','湖北省',31.02,113.75],['大悟','湖北省',31.57,114.12],['孝昌','湖北省',31.23,114.06],
  ['红安','湖北省',31.29,114.61],['罗田','湖北省',30.78,115.40],['英山','湖北省',30.74,115.68],['浠水','湖北省',30.45,115.27],
  ['蕲春','湖北省',30.23,115.36],['黄梅','湖北省',30.08,115.94],['团风','湖北省',30.64,114.87],['麻城','湖北省',31.17,115.02],
  ['武穴','湖北省',29.84,115.55],['嘉鱼','湖北省',29.98,113.92],['通城','湖北省',29.25,113.82],['崇阳','湖北省',29.55,114.04],
  ['通山','湖北省',29.60,114.48],['赤壁','湖北省',29.72,113.88],
  ['浏阳','湖南省',28.16,113.63],['醴陵','湖南省',27.67,113.49],['攸县','湖南省',27.00,113.34],['茶陵','湖南省',26.79,113.54],
  ['炎陵','湖南省',26.49,113.77],['韶山','湖南省',27.92,112.53],['湘乡','湖南省',27.73,112.54],['耒阳','湖南省',26.42,112.86],
  ['常宁','湖南省',26.40,112.40],['邵东','湖南省',27.23,111.74],['武冈','湖南省',26.73,110.63],['岳阳楼','湖南省',29.37,113.09],
  ['君山','湖南省',29.46,113.00],['云溪','湖南省',29.47,113.27],['临湘','湖南省',29.47,113.45],['华容','湖南省',29.53,112.54],
  ['湘阴','湖南省',28.69,112.89],['平江','湖南省',28.72,113.58],['汨罗','湖南省',28.81,113.07],['临澧','湖南省',29.44,111.65],
  ['安乡','湖南省',29.41,112.17],['汉寿','湖南省',28.91,111.97],['澧县','湖南省',29.63,111.76],['津市','湖南省',29.65,111.88],
  ['桃源','湖南省',28.91,111.49],['石门','湖南省',29.59,111.38],['慈利','湖南省',29.43,111.14],['桑植','湖南省',29.40,110.16],
  ['南县','湖南省',29.36,112.43],['沅江','湖南省',28.84,112.37], ['桂阳','湖南省',25.74,112.72],['宜章','湖南省',25.40,112.95],
  ['永兴','湖南省',26.13,113.11],['嘉禾','湖南省',25.59,112.37],['临武','湖南省',25.28,112.57],['汝城','湖南省',25.55,113.68],
  ['桂东','湖南省',26.08,113.95],['安仁','湖南省',26.71,113.27],['资兴','湖南省',25.97,113.37],['祁阳','湖南省',26.58,111.86],
  ['东安','湖南省',26.39,111.32],['双牌','湖南省',25.96,111.65],['道县','湖南省',25.53,111.60],['江永','湖南省',25.39,111.33],
  ['宁远','湖南省',25.60,111.95],['蓝山','湖南省',25.37,112.19],['新田','湖南省',25.91,112.22],['江华','湖南省',25.19,111.58],
  ['中方','湖南省',27.44,109.94],['沅陵','湖南省',28.46,110.39],['辰溪','湖南省',28.00,110.19],['溆浦','湖南省',27.91,110.59],
  ['会同','湖南省',26.89,109.72],['麻阳','湖南省',27.87,109.80],['新晃','湖南省',27.36,109.17],['芷江','湖南省',27.44,109.68],
  ['靖州','湖南省',26.57,109.69],['通道','湖南省',26.16,109.78],['洪江','湖南省',27.11,110.14],
  ['增城','广东省',23.29,113.83],['从化','广东省',23.55,113.59],['花都','广东省',23.40,113.22],['番禺','广东省',23.35,113.33],
  ['南沙','广东省',22.80,113.54],['斗门','广东省',22.21,113.28],['金湾','广东省',22.15,113.36],['澄海','广东省',23.47,116.76],
  ['濠江','广东省',23.28,116.80],['潮阳','广东省',23.26,116.60],['潮南','广东省',23.25,116.43],['端州','广东省',23.05,112.47],
  ['鼎湖','广东省',23.07,112.57],['高要','广东省',23.03,112.46],['四会','广东省',23.34,112.69],['惠阳','广东省',22.78,114.42],
  ['惠东','广东省',22.99,114.72],['博罗','广东省',23.17,114.28],['龙门','广东省',23.73,114.25],['梅县','广东省',24.28,116.10],
  ['大埔','广东省',24.35,116.70],['丰顺','广东省',23.75,116.18],['五华','广东省',23.93,115.78],['平远','广东省',24.57,115.90],
  ['蕉岭','广东省',24.65,116.17],['兴宁','广东省',24.14,115.73],['陆丰','广东省',22.95,115.95],['海丰','广东省',22.97,115.33],
  ['陆河','广东省',23.30,115.66],['紫金','广东省',23.64,115.18],['龙川','广东省',24.10,115.26],['连平','广东省',24.37,114.49],
  ['和平','广东省',24.44,114.94],['东源','广东省',23.77,114.70],['阳东','广东省',21.86,111.98],['阳春','广东省',22.17,111.79],
  ['阳西','广东省',21.75,111.62],['清城','广东省',23.68,113.06],['清新','广东省',23.73,113.01],['英德','广东省',24.18,113.41],
  ['连州','广东省',24.78,112.38],['佛冈','广东省',23.87,113.53],['连山','广东省',24.57,112.08],['连南','广东省',24.73,112.29],
  ['阳山','广东省',24.47,112.64],['清新','广东省',23.73,113.01],['东莞','广东省',23.02,113.75],['中山','广东省',22.52,113.39],
  ['潮州','广东省',23.66,116.62],['揭阳','广东省',23.55,116.37],['云浮','广东省',22.92,112.04],['罗定','广东省',22.77,111.57],
  ['新兴','广东省',22.70,112.23],['郁南','广东省',23.23,111.54],['云安','广东省',23.08,111.75],
  ['武鸣','广西壮族自治区',23.16,108.27],['隆安','广西壮族自治区',23.17,107.69],['马山','广西壮族自治区',23.71,108.18],
  ['上林','广西壮族自治区',23.43,108.60],['宾阳','广西壮族自治区',23.22,108.81],['横县','广西壮族自治区',22.68,109.26],
  ['柳江','广西壮族自治区',24.26,109.33],['柳城','广西壮族自治区',24.65,109.24],['鹿寨','广西壮族自治区',24.47,109.75],
  ['融安','广西壮族自治区',25.22,109.40],['融水','广西壮族自治区',25.07,109.25],['三江','广西壮族自治区',25.78,109.60],
  ['桂林市','广西壮族自治区',25.27,110.29],['阳朔','广西壮族自治区',24.78,110.49],['灵川','广西壮族自治区',25.37,110.38],
  ['全州','广西壮族自治区',25.93,111.07],['兴安','广西壮族自治区',25.62,110.67],['永福','广西壮族自治区',24.98,109.99],
  ['灌阳','广西壮族自治区',25.49,111.16],['龙胜','广西壮族自治区',25.80,110.01],['资源','广西壮族自治区',26.03,110.65],
  ['平乐','广西壮族自治区',24.63,110.64],['荔浦','广西壮族自治区',24.49,110.40],['恭城','广西壮族自治区',24.83,110.83],
  ['苍梧','广西壮族自治区',23.52,111.25],['藤县','广西壮族自治区',23.36,110.91],['岑溪','广西壮族自治区',22.92,111.00],
  ['蒙山','广西壮族自治区',24.20,110.52],['合浦','广西壮族自治区',21.66,109.20],['防城','广西壮族自治区',21.61,108.35],
  ['东兴','广西壮族自治区',21.55,107.97],['钦南','广西壮族自治区',21.95,108.62],['钦北','广西壮族自治区',21.97,108.63],
  ['灵山','广西壮族自治区',22.42,109.29],['浦北','广西壮族自治区',22.27,109.55],['平南','广西壮族自治区',23.54,110.39],
  ['桂平','广西壮族自治区',23.39,110.08],['玉林','广西壮族自治区',22.65,110.18],['容县','广西壮族自治区',22.86,110.55],
  ['陆川','广西壮族自治区',22.32,110.27],['博白','广西壮族自治区',22.27,109.98],['兴业','广西壮族自治区',22.74,109.88],
  ['北流','广西壮族自治区',22.71,110.35],['百色','广西壮族自治区',23.90,106.62],['田阳','广西壮族自治区',23.74,106.92],
  ['田东','广西壮族自治区',23.60,107.12],['平果','广西壮族自治区',23.33,107.59],['德保','广西壮族自治区',23.33,106.62],
  ['靖西','广西壮族自治区',23.13,106.42],['那坡','广西壮族自治区',23.41,105.84],['凌云','广西壮族自治区',24.35,106.56],
  ['乐业','广西壮族自治区',24.78,106.56],['田林','广西壮族自治区',24.29,106.23],['西林','广西壮族自治区',24.49,105.09],
  ['隆林','广西壮族自治区',24.77,105.34],['八步','广西壮族自治区',24.41,111.55],['昭平','广西壮族自治区',24.17,110.81],
  ['钟山','广西壮族自治区',24.53,111.30],['富川','广西壮族自治区',24.83,111.28],['河池','广西壮族自治区',24.70,108.06],
  ['宜州','广西壮族自治区',24.47,108.65],['南丹','广西壮族自治区',24.98,107.54],['天峨','广西壮族自治区',25.03,107.17],
  ['凤山','广西壮族自治区',24.55,107.05],['东兰','广西壮族自治区',24.51,107.37],['巴马','广西壮族自治区',24.14,107.25],
  ['都安','广西壮族自治区',23.93,108.10],['大化','广西壮族自治区',23.73,107.99],['忻城','广西壮族自治区',24.07,108.66],
  ['象州','广西壮族自治区',23.97,109.70],['武宣','广西壮族自治区',23.60,109.66],['金秀','广西壮族自治区',24.13,110.20],
  ['合山','广西壮族自治区',23.77,108.88],['凭祥','广西壮族自治区',22.10,106.75],['扶绥','广西壮族自治区',22.63,107.91],
  ['宁明','广西壮族自治区',22.37,107.07],['龙州','广西壮族自治区',22.35,106.85],['大新','广西壮族自治区',22.83,107.20],
  ['天等','广西壮族自治区',23.08,107.15],['崇左','广西壮族自治区',22.38,107.36]
];

/* 本地城市匹配：增强版支持模糊搜索和拼音首字母 */
function _matchLocalCities(q) {
  var byName = [], byProv = [];
  var qLower = q.toLowerCase();

  for (var i = 0; i < _CN_CITIES.length; i++) {
    var c = _CN_CITIES[i];
    var nameLower = c[0].toLowerCase();
    var provLower = c[1].toLowerCase();

    // 精确匹配
    if (nameLower === qLower || provLower === qLower) {
      byName.unshift(c); // 精确匹配放前面
      continue;
    }

    // 包含匹配
    if (nameLower.indexOf(qLower) !== -1 || qLower.indexOf(nameLower) !== -1) {
      byName.push(c);
      continue;
    }

    // 省份匹配
    if (provLower.indexOf(qLower) !== -1) {
      byProv.push(c);
    }
  }

  // 按匹配度排序：精确匹配 > 前缀匹配 > 包含匹配
  byName.sort(function(a, b) {
    var aName = a[0].toLowerCase();
    var bName = b[0].toLowerCase();
    var aStart = aName.startsWith(qLower);
    var bStart = bName.startsWith(qLower);

    if (aStart && !bStart) return -1;
    if (!aStart && bStart) return 1;
    return aName.length - bName.length; // 短的优先
  });

  return byName.concat(byProv).slice(0, 8);
}

function _searchCity(q) {
  var res = document.getElementById('citySearchResult');
  if (!res) return;

  if (!q || q.trim().length < 1) {
    res.innerHTML = '<div class="city-searching">请输入城市名称进行搜索～</div>';
    return;
  }

  res.innerHTML = '<div class="city-searching">⏳ 搜索中…</div>';

  // 本地内置表先匹配（不受网络影响，覆盖 Open-Meteo 中文盲区）
  var local = _matchLocalCities(q);

  // 如果本地已经有结果，优先显示本地结果
  if (local.length > 0) {
    res.innerHTML = '<div class="city-searching">🔍 已找到本地城市，正在获取更多信息…</div>';
  }

  var url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q)
          + '&count=8&language=zh&format=json';

  // 设置超时处理
  var timeout = setTimeout(function() {
    // 5秒超时后直接显示本地结果
    _renderCityResults(res, local, []);
  }, 5000);

  fetch(url).then(function (r) {
    clearTimeout(timeout);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (data) {
    var list = (data && data.results) || [];
    // 去掉与本地结果同名的远程条目，本地优先
    var seen = {};
    local.forEach(function (c) { seen[c[0]] = 1; });
    var remote = list.filter(function (c) { return !seen[c.name]; });
    _renderCityResults(res, local, remote);
  }).catch(function (error) {
    clearTimeout(timeout);
    console.error('[TeachTools] 城市搜索失败:', error);
    // 网络失败也展示本地结果
    _renderCityResults(res, local, []);
  });
}

/* 渲染合并后的城市结果列表 */
function _renderCityResults(res, local, remote) {
  res.innerHTML = '';

  if (!local.length && !remote.length) {
    res.innerHTML = '<div class="city-searching">没有找到匹配的城市，换个关键词试试～</div>';
    res.innerHTML += '<div class="city-search-tip">💡 提示：可以尝试输入城市名或省份名，如"上海"、"江苏"等</div>';
    return;
  }

  var modal = document.getElementById('cityPickerModal');

  // 如果有本地结果，添加提示
  if (local.length > 0) {
    var tip = document.createElement('div');
    tip.className = 'city-search-tip';
    tip.textContent = '🇨🇳 以下为本地收录城市，天气数据准确可靠';
    res.appendChild(tip);
  }

  function addRow(name, fullName, lat, lon, isLocal) {
    var row = document.createElement('button');
    row.type = 'button';
    row.className = 'city-result-row';
    if (isLocal) {
      row.classList.add('city-result-row--local');
    }
    row.innerHTML = '<span class="city-result-row__name">' + fullName + '</span>'
                  + '<span class="city-result-row__go">' + (isLocal ? '本地 →' : '选择 →') + '</span>';
    row.addEventListener('click', function () {
      var city = { name: name, lat: lat, lon: lon };
      _saveCity(city);
      if (modal) modal.style.display = 'none';
      _loadWeather(city);
    });
    res.appendChild(row);
  }

  local.forEach(function (c) {
    addRow(c[0], c[0] + ' · ' + c[1] + '，中国', c[2], c[3], true);
  });

  if (remote.length > 0 && local.length > 0) {
    var divider = document.createElement('div');
    divider.className = 'city-result-divider';
    divider.textContent = '其他城市';
    res.appendChild(divider);
  }

  remote.forEach(function (c) {
    var fullName = c.name + (c.admin1 && c.admin1 !== c.name ? ' · ' + c.admin1 : '') + (c.country ? '，' + c.country : '');
    addRow(c.name, fullName, c.latitude, c.longitude, false);
  });
}

/* ==============================================================
 * 7. 互动玩偶「小熊助教」
 *    点击：弹跳 + 随机气泡；空闲 45 秒自动冒泡一次
 * ============================================================== */
function _petMessages() {
  var h = new Date().getHours();
  var greet = (h < 6) ? '这么晚了还没睡呀…早点休息 🌙'
            : (h < 9) ? '早上好！今天也是元气满满的一天 ☀️'
            : (h < 12) ? '上午好～记得多喝水哦 💧'
            : (h < 14) ? '中午啦，好好吃饭，午休一会儿 😊'
            : (h < 18) ? '下午好！站起来活动一下吧 🤸'
            : (h < 23) ? '晚上好～辛苦一天啦 🌇'
            : '夜深了，别熬太晚哦 🌙';
  var msgs = [
    greet,
    '听说今天宜「' + (_dashTodayYi || '开心') + '」，照做准没错！',
    '老师，点个名吗？🎲 我可以帮你摇骰子…开玩笑的，去工具箱啦',
    '批改作业辛苦了，让我抱抱你 🤗',
    '小声说：课间十分钟，深呼吸三次试试～',
    '我数过了，你已经很久没喝水啦 💧',
    '教师是人类灵魂的工程师，你是我的偶像！✨',
    '累了就眯两分钟，我帮你看着时间 ⏰',
    '今天有我在，一切顺利！🍊',
    '偷偷告诉你：微笑是最好的课堂管理 😄'
  ];
  return msgs;
}
function _petSpeak(msg) {
  var bubble = document.getElementById('dashPetBubble');
  if (!bubble) return;
  bubble.innerHTML = msg;
  bubble.classList.remove('dash-pet__bubble--hidden');
  bubble.classList.remove('dash-pet__bubble--pop');
  /* 强制 reflow 让动画能重放 */
  void bubble.offsetWidth;
  bubble.classList.add('dash-pet__bubble--pop');
  /* 3 秒后自动收回气泡，恢复卡片"只露玩偶"的状态 */
  if (_dashPetHideTimer) clearTimeout(_dashPetHideTimer);
  _dashPetHideTimer = setTimeout(function () {
    bubble.classList.add('dash-pet__bubble--hidden');
    _dashPetHideTimer = null;
  }, 3000);
}
function _petRandomSpeak() {
  var msgs = _petMessages();
  var idx = Math.floor(Math.random() * msgs.length);
  if (idx === _dashPetMsgIdx) idx = (idx + 1) % msgs.length;  /* 不连续重复 */
  _dashPetMsgIdx = idx;
  _petSpeak(msgs[idx]);
}
function _initDashPet() {
  var face = document.getElementById('dashPetFace');
  if (!face) return;
  /* 点击：随机切到一个动作（excited/shy/wink），持续 ~2.5s 后回 idle */
  face.addEventListener('click', function () {
    _petTriggerAction();
    _petRandomSpeak();
  });
  /* 悬停进入：眨眼敬礼一下 */
  face.addEventListener('mouseenter', function () {
    if (_petCurrentPose === 'idle') _petSetPose('wink', 1200);
  });
  /* 空闲 45 秒：进入睡觉 */
  _dashPetTimer = setInterval(function () {
    var sec = document.getElementById('homeDashboard');
    if (!sec || sec.style.display === 'none') return;
    if (_petCurrentPose === 'idle') _petSetPose('sleep', null);
  }, 45000);
}
/* ---------- 玩偶状态机 ---------- */
var _petCurrentPose = 'idle';
var _petPoseTimer   = null;
function _petSetPose(pose, durationMs) {
  var face = document.getElementById('dashPetFace');
  if (!face) return;
  /* 触发新的 CSS 动画前清掉旧 class */
  ['idle', 'excited', 'shy', 'wink', 'sleep'].forEach(function (p) {
    face.classList.remove('dash-pet__face--pose-' + p);
  });
  void face.offsetWidth;  /* reflow 让动画能重放 */
  face.classList.add('dash-pet__face--pose-' + pose);
  _petCurrentPose = pose;
  if (_petPoseTimer) { clearTimeout(_petPoseTimer); _petPoseTimer = null; }
  if (durationMs) {
    _petPoseTimer = setTimeout(function () { _petSetPose('idle', null); }, durationMs);
  }
}
function _petTriggerAction() {
  var pool = ['excited', 'shy', 'wink'];
  /* 不要连续两次同一个动作 */
  var pick;
  do { pick = pool[Math.floor(Math.random() * pool.length)]; }
  while (pick === _petLastAction && pool.length > 1);
  _petLastAction = pick;
  _petSetPose(pick, 2500);
}
var _petLastAction = null;
