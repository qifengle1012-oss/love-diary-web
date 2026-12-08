(function () {
  'use strict';

  var CFG = window.DIARY_CONFIG || {};
  var IS_CLOUD = !!(CFG.supabaseUrl && CFG.anonKey);

  var LS_KEY = 'love-diary:v1';
  var MOODS = ['😍', '🥰', '😊', '🥳', '😘', '😢', '😡', '😴'];

  /* ---------- 工具 ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function fmt(date) {
    if (!date) return '';
    var p = date.split('-');
    return p[0] + '年' + Number(p[1]) + '月' + Number(p[2]) + '日';
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
  function dayNumber(start, date) {
    if (!start) return 0;
    var s = new Date(start + 'T00:00:00');
    var d = new Date(date + 'T00:00:00');
    var diff = Math.floor((d - s) / 86400000);
    return diff >= 0 ? diff + 1 : 0;
  }
  function nextAnniversary(start) {
    if (!start) return null;
    var p = start.split('-').map(Number);
    var now = new Date();
    var next = new Date(now.getFullYear(), p[1] - 1, p[2]);
    if (next <= now) next = new Date(now.getFullYear() + 1, p[1] - 1, p[2]);
    var days = Math.round((next - now) / 86400000);
    return { label: next.getFullYear() + '年' + p[1] + '月' + p[2] + '日', days: days };
  }
  function nextMilestone(start) {
    if (!start) return null;
    var s = new Date(start + 'T00:00:00');
    var now = new Date();
    var total = Math.floor((now - s) / 86400000) + 1;
    var list = [100, 200, 300, 365, 520, 1000, 1314];
    for (var i = 0; i < list.length; i++) {
      if (list[i] > total) return { day: list[i], daysLeft: list[i] - total };
    }
    return null;
  }
  function buildShareText(names, startDate, entry) {
    var days = dayNumber(startDate, entry.date);
    return [
      '💕 ' + names.me + ' & ' + names.partner,
      '————————',
      '📅 ' + fmt(entry.date) + ' · 在一起第 ' + days + ' 天',
      entry.title ? '「' + entry.title + '」' : '',
      entry.mood + ' ' + entry.text
    ].filter(Boolean).join('\n');
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text); return true;
      }
    } catch (e) {}
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }

  /* ---------- 数据层 ---------- */
  function rest(path, method, body) {
    return fetch(CFG.supabaseUrl + path, {
      method: method,
      headers: {
        apikey: CFG.anonKey,
        Authorization: 'Bearer ' + CFG.anonKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.status === 204 ? null : r.json();
    });
  }
  function mapIn(e) { return { id: e.id, date: e.date, mood: e.mood, title: e.title, text: e.body }; }
  function mapOut(entry, diaryId) {
    return { id: entry.id, diary_id: diaryId, date: entry.date, mood: entry.mood, title: entry.title, body: entry.text };
  }

  async function cloudFetchDiary(id) {
    var results = await Promise.all([
      rest('/rest/v1/diaries?id=eq.' + id + '&select=*'),
      rest('/rest/v1/entries?diary_id=eq.' + id + '&select=*&order=date.desc,created_at.desc')
    ]);
    var d = results[0], e = results[1];
    if (!d || d.length === 0) return null;
    return {
      names: { me: d[0].me, partner: d[0].partner },
      startDate: d[0].start_date,
      entries: (e || []).map(mapIn)
    };
  }
  function localLoad() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
  }
  function localSave(data) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(data)); } catch (e) {}
  }

  /* ---------- 状态 ---------- */
  var state = {
    mode: IS_CLOUD ? 'cloud' : 'local',
    diaryId: null,
    names: { me: '小枫', partner: '小茵' },
    startDate: '',
    entries: [],
    view: 'loading',          // loading | setup | home | new | detail | settings | error
    currentId: null,
    shareText: null,
    status: IS_CLOUD ? 'cloud' : 'local',
    errMsg: '',
    form: {},                 // 表单临时值（输入框用）
    toast: ''
  };

  function parseHash() {
    var m = (location.hash || '').match(/[#&]d=([0-9a-f-]{36})/i);
    return m ? m[1] : null;
  }
  function inviteUrl() {
    return location.origin + location.pathname + '#d=' + state.diaryId;
  }

  /* ---------- 渲染 ---------- */
  var app = document.getElementById('app');

  function statusbar() {
    var label = state.status === 'cloud' ? '已同步 · 两人共用' : state.status === 'local' ? '仅本机 · 未连接云' : '同步出错了';
    return '<div class="statusbar ' + state.status + '"><span class="dot"></span>' + label + '</div>';
  }

  function viewSetup(isSettings) {
    var f = state.form;
    var names = state.names, start = state.startDate || todayStr();
    return '<div class="page">'
      + '<div class="hero"><div class="hero-big">💕</div>'
      + '<h1>' + (isSettings ? '设置' : '你们的恋爱日记') + '</h1>'
      + '<p class="hero-sub">' + (isSettings ? '改名字和在一起的日子' : '先告诉我你俩的名字和在一起的日子') + '</p></div>'
      + '<div class="form">'
      + '<label>你的名字<input data-field="me" value="' + esc(f.me != null ? f.me : names.me) + '" placeholder="小枫"></label>'
      + '<label>TA 的名字<input data-field="partner" value="' + esc(f.partner != null ? f.partner : names.partner) + '" placeholder="小茵"></label>'
      + '<label>在一起的日子<input type="date" data-field="start" value="' + esc(f.start != null ? f.start : start) + '"></label>'
      + '<button class="primary" data-action="' + (isSettings ? 'save-settings' : 'create') + '">' + (isSettings ? '保存' : '开始记录 💕') + '</button>'
      + (isSettings ? '' : '<p class="empty">创建后把链接发给 TA，TA 打开就能一起写同一本。</p>')
      + '</div></div>';
  }

  function viewNew() {
    var f = state.form;
    return '<div class="page">'
      + '<div class="topbar"><button class="ghost" data-action="home">‹ 返回</button>'
      + '<span class="topbar-title">写一篇</span>'
      + '<button class="primary small" data-action="save-entry">保存</button></div>'
      + '<div class="form">'
      + '<label>今天的心情</label><div class="moods">'
      + MOODS.map(function (m) {
          return '<button class="mood' + (m === (f.mood || '😊') ? ' on' : '') + '" data-action="pick-mood" data-mood="' + m + '">' + m + '</button>';
        }).join('')
      + '</div>'
      + '<label>标题（可选）<input data-field="title" value="' + esc(f.title || '') + '" placeholder="今天的一句话"></label>'
      + '<label>日期<input type="date" data-field="date" value="' + esc(f.date || todayStr()) + '"></label>'
      + '<label>写点什么<textarea data-field="text" rows="6" placeholder="记录下今天的小事…">' + esc(f.text || '') + '</textarea></label>'
      + '</div></div>';
  }

  function viewDetail() {
    var e = state.entries.find(function (x) { return x.id === state.currentId; });
    if (!e) return viewHome();
    return '<div class="page">'
      + '<div class="topbar"><button class="ghost" data-action="home">‹ 返回</button>'
      + '<span class="topbar-title">日记</span>'
      + '<button class="ghost danger" data-action="del">删除</button></div>'
      + '<div class="detail">'
      + '<div class="detail-date">' + fmt(e.date) + ' · 在一起第 ' + dayNumber(state.startDate, e.date) + ' 天</div>'
      + (e.title ? '<h2>「' + esc(e.title) + '」</h2>' : '')
      + '<div class="detail-text">' + e.mood + ' ' + esc(e.text) + '</div>'
      + '<button class="primary" data-action="share">分享给 TA 💌</button>'
      + '</div></div>';
  }

  function viewHome() {
    var days = dayNumber(state.startDate, todayStr());
    var anni = nextAnniversary(state.startDate);
    var milestone = nextMilestone(state.startDate);
    var entries = state.entries.slice().sort(function (a, b) { return b.date.localeCompare(a.date); });

    var heroChips = '';
    if (milestone) heroChips += '<div class="hero-chip">🎉 距 ' + milestone.day + ' 天还有 ' + milestone.daysLeft + ' 天</div>';
    if (anni && anni.days > 0) heroChips += '<div class="hero-chip dim">💍 周年纪念日 ' + anni.label + ' · 还有 ' + anni.days + ' 天</div>';

    var list = entries.length === 0
      ? '<div class="empty">还没有日记，点下面开始记录第一篇吧 💕</div>'
      : entries.map(function (e) {
          return '<button class="entry" data-action="open" data-id="' + e.id + '">'
            + '<span class="entry-mood">' + e.mood + '</span>'
            + '<span class="entry-body"><span class="entry-date">' + fmt(e.date) + '</span>'
            + '<span class="entry-title">' + esc(e.title || e.text) + '</span></span>'
            + '<span class="entry-chev">›</span></button>';
        }).join('');

    var invite = '';
    if (state.mode === 'cloud' && state.diaryId) {
      invite = '<div class="invite"><p>把链接发给 TA，一起写同一本 💌</p>'
        + '<button class="ghost" data-action="invite">复制邀请链接</button>'
        + '<div class="url">' + esc(inviteUrl()) + '</div></div>';
    } else if (state.mode === 'local') {
      invite = '<div class="banner">当前是「仅本机」模式：还没连 Supabase，TA 打不开。先填好 config.js 里的 supabaseUrl 和 anonKey 再部署，就能两人共用了。现在也能正常记日记（存在本机浏览器）。</div>';
    }

    return '<div class="page">'
      + '<div class="hero"><div class="hero-names">' + esc(state.names.me) + ' <span class="heart">♥</span> ' + esc(state.names.partner) + '</div>'
      + '<div class="hero-days"><b>' + days + '</b> 天</div>'
      + '<div class="hero-sub">我们已经在一起</div>' + heroChips + '</div>'
      + statusbar()
      + invite
      + '<div class="content">'
      + '<div class="row between"><h2 class="section-title">我们的日记</h2>'
      + '<button class="ghost small" data-action="settings">设置</button></div>'
      + list + '</div>'
      + '<div class="fabbar"><button class="primary fab" data-action="new">＋ 写一篇</button></div>'
      + (state.shareText ? shareSheet() : '')
      + (state.toast ? '<div class="mask" data-action="close-toast"><div class="sheet"><h3>提示</h3><p class="sheet-sub">' + esc(state.toast) + '</p><button class="ghost" data-action="close-toast">知道了</button></div></div>' : '')
      + '</div>';
  }

  function shareSheet() {
    return '<div class="mask" data-action="close-share"><div class="sheet" data-stop="1">'
      + '<h3>分享这一篇 💌</h3><p class="sheet-sub">TA 不用装任何东西，收到就能看</p>'
      + '<textarea class="sheet-text" readonly>' + esc(state.shareText) + '</textarea>'
      + '<div class="row"><button class="primary" data-action="do-share">分享给 TA</button>'
      + '<button class="ghost" data-action="do-copy">复制文字</button></div>'
      + '<button class="ghost" data-action="close-share">关闭</button></div></div>';
  }

  function viewSettings() {
    var backup = '<div class="form" style="gap:10px">'
      + '<h2 class="section-title">备份与迁移</h2>'
      + '<button class="ghost" data-action="export">导出备份（复制 JSON）</button>'
      + '<button class="ghost" data-action="import">从旧版导入（粘贴 JSON）</button>'
      + '<p class="empty">旧版「恋爱日记」迷你 App 的数据可以通过「导出 → 粘贴到这里」搬过来。</p>'
      + '</div>';
    return '<div class="page">' + viewSetup(true) + backup + '</div>';
  }

  function viewError() {
    return '<div class="page"><div class="hero"><div class="hero-big">💔</div><h1>打不开这本日记</h1>'
      + '<p class="hero-sub">' + esc(state.errMsg) + '</p></div>'
      + '<div class="content"><button class="primary" data-action="new-local">回到本机模式</button></div></div>';
  }

  function render() {
    var html;
    switch (state.view) {
      case 'loading': html = '<div class="page"><div class="empty">加载中…</div></div>'; break;
      case 'setup': html = viewSetup(false); break;
      case 'new': html = viewNew(); break;
      case 'detail': html = viewDetail(); break;
      case 'settings': html = viewSettings(); break;
      case 'error': html = viewError(); break;
      default: html = viewHome();
    }
    app.innerHTML = html;
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.dataset && t.dataset.field) state.form[t.dataset.field] = t.value;
  });

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.dataset && t.dataset.stop) return;
    var el = t && t.closest ? t.closest('[data-action]') : null;
    if (!el) return;
    var action = el.dataset.action;
    var id = el.dataset.id;
    if (id) state.currentId = id;
    handle(action, el);
  });

  function handle(action, el) {
    switch (action) {
      case 'home': state.view = 'home'; state.form = {}; render(); break;
      case 'new': state.view = 'new'; state.form = { mood: '😊', date: todayStr() }; render(); break;
      case 'settings': state.view = 'settings'; state.form = {}; render(); break;
      case 'open': state.view = 'detail'; render(); break;

      case 'pick-mood':
        state.form.mood = el.dataset.mood; render(); break;

      case 'create': doCreate(); break;
      case 'save-settings': doSaveSettings(); break;
      case 'save-entry': doSaveEntry(); break;
      case 'del': doDelete(); break;

      case 'share':
        var cur = state.entries.find(function (x) { return x.id === state.currentId; });
        if (cur) { state.shareText = buildShareText(state.names, state.startDate, cur); render(); }
        break;
      case 'close-share': state.shareText = null; render(); break;
      case 'do-share': doNativeShare(); break;
      case 'do-copy': doCopy(); break;

      case 'invite': doInvite(); break;
      case 'close-toast': state.toast = ''; render(); break;
      case 'export': doExport(); break;
      case 'import': doImport(); break;
      case 'new-local': doNewLocal(); break;
    }
  }

  function toast(msg) { state.toast = msg; render(); }

  /* ---------- 动作 ---------- */
  async function doCreate() {
    var me = (state.form.me || '').trim() || '小枫';
    var partner = (state.form.partner || '').trim() || '小茵';
    var start = state.form.start || todayStr();
    state.names = { me: me, partner: partner };
    state.startDate = start;

    if (state.mode === 'cloud') {
      var id = uuid();
      try {
        await rest('/rest/v1/diaries', 'POST', { id: id, me: me, partner: partner, start_date: start });
        state.diaryId = id;
        state.entries = [];
        location.hash = 'd=' + id;
        state.view = 'home'; state.form = {}; render();
      } catch (err) {
        state.status = 'err';
        toast('连不上云端：' + err.message + '。检查 config.js 里 Supabase 地址和密钥。');
      }
    } else {
      state.diaryId = null;
      state.entries = [];
      localSave({ names: state.names, startDate: start, entries: [] });
      state.view = 'home'; state.form = {}; render();
    }
  }

  async function doSaveSettings() {
    var me = (state.form.me || '').trim() || state.names.me;
    var partner = (state.form.partner || '').trim() || state.names.partner;
    var start = state.form.start || state.startDate;
    state.names = { me: me, partner: partner };
    state.startDate = start;

    if (state.mode === 'cloud' && state.diaryId) {
      try {
        await rest('/rest/v1/diaries?id=eq.' + state.diaryId, 'PATCH', { me: me, partner: partner, start_date: start });
        state.view = 'home'; state.form = {}; render();
      } catch (err) { toast('保存失败：' + err.message); }
    } else {
      localSave({ names: state.names, startDate: start, entries: state.entries });
      state.view = 'home'; state.form = {}; render();
    }
  }

  async function doSaveEntry() {
    var text = (state.form.text || '').trim();
    if (!text) return;
    var entry = {
      id: uuid(),
      date: state.form.date || todayStr(),
      mood: state.form.mood || '😊',
      title: (state.form.title || '').trim(),
      text: text
    };
    if (state.mode === 'cloud' && state.diaryId) {
      try {
        await rest('/rest/v1/entries', 'POST', mapOut(entry, state.diaryId));
        state.entries.push(entry);
        state.view = 'home'; state.form = {}; render();
      } catch (err) { toast('保存失败：' + err.message); }
    } else {
      state.entries.push(entry);
      localSave({ names: state.names, startDate: state.startDate, entries: state.entries });
      state.view = 'home'; state.form = {}; render();
    }
  }

  async function doDelete() {
    var id = state.currentId;
    if (!id) return;
    if (!confirm('删除这篇日记？')) return;
    if (state.mode === 'cloud' && state.diaryId) {
      try {
        await rest('/rest/v1/entries?id=eq.' + id, 'DELETE');
        state.entries = state.entries.filter(function (x) { return x.id !== id; });
        state.view = 'home'; render();
      } catch (err) { toast('删除失败：' + err.message); }
    } else {
      state.entries = state.entries.filter(function (x) { return x.id !== id; });
      localSave({ names: state.names, startDate: state.startDate, entries: state.entries });
      state.view = 'home'; render();
    }
  }

  async function doNativeShare() {
    if (!state.shareText) return;
    if (navigator.share) {
      try { await navigator.share({ text: state.shareText }); state.shareText = null; render(); return; } catch (e) {}
    }
    doCopy();
  }
  async function doCopy() {
    var ok = await copyText(state.shareText);
    state.shareText = null;
    toast(ok ? '已复制 ✓' : '复制失败，请长按手动复制');
  }

  async function doInvite() {
    var url = inviteUrl();
    var ok = await copyText(url);
    toast(ok ? '链接已复制，发给 TA 打开就行 ✓' : '复制失败，链接在下面，长按复制');
  }

  async function doExport() {
    var data = { names: state.names, startDate: state.startDate, entries: state.entries };
    var ok = await copyText(JSON.stringify(data));
    toast(ok ? '备份 JSON 已复制 ✓ 存到备忘录或发给对方' : '复制失败');
  }

  async function doImport() {
    var raw = prompt('把旧版导出的 JSON 粘贴进来：');
    if (!raw || !raw.trim()) return;
    try {
      var data = JSON.parse(raw);
      if (!data || !data.names || !Array.isArray(data.entries)) throw new Error('格式不对');
      state.names = data.names; state.startDate = data.startDate || todayStr();
      var seen = {};
      state.entries.forEach(function (e) { seen[e.id] = 1; });
      var incoming = data.entries.map(function (e) {
        return { id: e.id || uuid(), date: e.date, mood: e.mood || '😊', title: e.title || '', text: e.text || '' };
      });
      if (state.mode === 'cloud' && state.diaryId) {
        var toUpload = incoming.filter(function (e) { return !seen[e.id]; });
        for (var i = 0; i < toUpload.length; i++) {
          await rest('/rest/v1/entries', 'POST', mapOut(toUpload[i], state.diaryId));
          state.entries.push(toUpload[i]);
        }
      } else {
        incoming.forEach(function (e) { if (!seen[e.id]) state.entries.push(e); });
        localSave({ names: state.names, startDate: state.startDate, entries: state.entries });
      }
      state.view = 'home'; state.form = {};
      toast('导入完成，共 ' + incoming.length + ' 篇');
    } catch (err) {
      toast('导入失败：' + err.message);
    }
  }

  function doNewLocal() {
    state.mode = 'local';
    state.status = 'local';
    var data = localLoad();
    if (data && data.startDate) {
      state.names = data.names; state.startDate = data.startDate; state.entries = data.entries || [];
      state.view = 'home';
    } else {
      state.view = 'setup';
    }
    state.form = {}; render();
  }

  /* ---------- 轮询（云模式静默刷新） ---------- */
  function refreshEntries() {
    if (state.mode !== 'cloud' || !state.diaryId || document.hidden) return;
    rest('/rest/v1/entries?diary_id=eq.' + state.diaryId + '&select=*&order=date.desc,created_at.desc')
      .then(function (rows) {
        state.entries = (rows || []).map(mapIn);
        if (state.status !== 'cloud') { state.status = 'cloud'; }
        if (state.view === 'home' || state.view === 'detail') render();
      })
      .catch(function () {});
  }

  /* ---------- 初始化 ---------- */
  async function init() {
    if (state.mode === 'cloud') {
      var id = parseHash();
      if (id) {
        state.diaryId = id;
        state.view = 'loading'; render();
        try {
          var d = await cloudFetchDiary(id);
          if (!d) {
            state.view = 'error';
            state.errMsg = '链接里的日记编号找不到（可能已被删除）。让 TA 重新发一次链接，或回本机模式重新开始。';
            render(); return;
          }
          state.names = d.names; state.startDate = d.startDate; state.entries = d.entries;
          state.view = 'home'; render();
          setInterval(refreshEntries, 20000);
          document.addEventListener('visibilitychange', refreshEntries);
        } catch (err) {
          state.view = 'error';
          state.errMsg = '连不上云端：' + err.message + '。检查网络，或先回本机模式。';
          render();
        }
      } else {
        state.view = 'setup'; state.form = {}; render();
      }
    } else {
      var data = localLoad();
      if (data && data.startDate) {
        state.names = data.names; state.startDate = data.startDate; state.entries = data.entries || [];
        state.view = 'home';
      } else {
        state.view = 'setup';
      }
      state.form = {}; render();
    }
  }

  init();
})();
