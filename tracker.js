/*
 * tracker.js — 選座號打卡 + 成績回傳到 Google 試算表
 *
 * 放在 https://amazelife12.github.io/tracker.js ，各遊戲用 <script src="../tracker.js"> 引入。
 *
 * 啟用方式：作業連結後面加 &t=班級代號，例如
 *   https://amazelife12.github.io/oclock/?hw=xxxx&t=301
 *   可選：&n=28  代表全班 28 人（預設 30，上限 60）
 * 沒有 t 參數時（家長連結、老師入口頁），這個檔案什麼都不做，遊戲照常使用。
 */
(function () {
  'use strict';

  // ★ 把 Apps Script 部署後的網址（結尾 /exec）貼在這裡 ★
  var TRACK_URL = 'https://script.google.com/macros/s/AKfycbxhzlmwDoqfI9-qYuOPY_NnmEh5qmpbv9zBDGN2W6TEY_gd8s0d0wfEQMLYSrLxH9YJeg/exec';
  window.TRACKER_URL = TRACK_URL; // 給老師看板讀取同一個網址

  var P = new URLSearchParams(location.search);
  var CLS = (P.get('t') || '').trim().slice(0, 20);
  var N = Math.max(1, Math.min(60, parseInt(P.get('n'), 10) || 30));
  var SEAT_KEY = 'track:seat:' + CLS;
  var QUEUE_KEY = 'track:queue';

  var noop = { on: false, seat: function () { return ''; }, report: function () {} };
  if (!CLS) { window.Tracker = noop; return; }
  if (!TRACK_URL) {
    console.warn('[tracker] TRACK_URL 還沒設定，成績不會回傳。');
  }

  function store(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) {} return null; }
  function lget(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var seat = store(SEAT_KEY) || '';

  /* ---------- 傳送（失敗會先存起來，下次開啟或恢復網路時補傳） ---------- */
  function post(row) {
    return fetch(TRACK_URL, {
      method: 'POST',
      mode: 'no-cors',
      keepalive: true,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(row)
    });
  }
  function flush() {
    if (!TRACK_URL) return;
    var q = lget(QUEUE_KEY) || [];
    if (!q.length) return;
    lset(QUEUE_KEY, []);
    q.forEach(function (row) { send(row, true); });
  }
  function send(row, isRetry) {
    if (!TRACK_URL) return;
    post(row).catch(function () {
      var q = lget(QUEUE_KEY) || [];
      q.push(row);
      lset(QUEUE_KEY, q.slice(-100));
    });
  }
  window.addEventListener('online', flush);

  /* ---------- 小提示 ---------- */
  var toastEl, toastTimer;
  function toast(msg) {
    if (!document.body) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.setAttribute('role', 'status');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#2a2238;color:#fff;padding:10px 18px;border-radius:999px;font:700 16px/1.2 "Noto Sans TC",system-ui,sans-serif;z-index:10000;box-shadow:0 4px 14px rgba(0,0,0,.35);transition:opacity .3s';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.opacity = '0'; }, 2600);
  }

  /* ---------- 座號畫面 ---------- */
  var overlay, badge, picked = '';
  function css(el, s) { el.style.cssText = s; return el; }
  function mk(tag, s, text) { var e = document.createElement(tag); if (s) css(e, s); if (text != null) e.textContent = text; return e; }

  function buildBadge() {
    if (badge) badge.remove();
    // 右下角小圓鈕：只顯示座號，點一下可更換，不遮到遊戲上方的按鈕
    badge = mk('button',
      'position:fixed;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:9000;width:44px;height:44px;padding:0;border:2px solid #2a2238;background:#ffc928;color:#2a2238;border-radius:50%;font:800 18px/1 "Baloo 2","Noto Sans TC",system-ui,sans-serif;cursor:pointer;opacity:.88;box-shadow:0 2px 6px rgba(0,0,0,.3)',
      seat);
    badge.type = 'button';
    badge.setAttribute('aria-label', '座號 ' + seat + '，點此更換');
    badge.addEventListener('click', function () { openPicker(true); });
    document.body.appendChild(badge);
  }

  function openPicker(isChange) {
    if (overlay) overlay.remove();
    picked = '';
    overlay = mk('div', 'position:fixed;inset:0;z-index:9999;background:#fff4d6;color:#2a2238;overflow:auto;display:flex;flex-direction:column;align-items:center;padding:20px 14px 28px;font-family:"Noto Sans TC",system-ui,sans-serif');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', '選座號');
    overlay.appendChild(mk('h1', 'margin:6px 0 4px;font-size:clamp(26px,6vw,38px);font-weight:900', isChange ? '換座號' : '你是幾號？'));
    overlay.appendChild(mk('p', 'margin:0 0 14px;font-size:clamp(15px,3.6vw,19px)', CLS + ' 班・請點你的座號，再按「確定」'));

    var grid = mk('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:10px;width:100%;max-width:620px');
    var btns = [];
    for (var i = 1; i <= N; i++) {
      (function (no) {
        var b = mk('button', 'height:64px;border-radius:16px;border:3px solid #2a2238;background:#fff;color:#2a2238;font:900 26px/1 "Baloo 2","Noto Sans TC",system-ui,sans-serif;cursor:pointer', String(no));
        b.type = 'button';
        b.addEventListener('click', function () {
          picked = String(no);
          btns.forEach(function (x) { x.style.background = '#fff'; x.style.color = '#2a2238'; });
          b.style.background = '#2d6fe0'; b.style.color = '#fff';
          ok.disabled = false; ok.style.opacity = '1';
          ok.textContent = '我是 ' + no + ' 號，確定';
        });
        btns.push(b); grid.appendChild(b);
      })(i);
    }
    overlay.appendChild(grid);

    var row = mk('div', 'position:sticky;bottom:0;margin-top:18px;padding:10px 0;display:flex;gap:10px;justify-content:center;width:100%;background:#fff4d6');
    var ok = mk('button', 'min-height:56px;padding:0 26px;border-radius:999px;border:3px solid #2a2238;background:#16a865;color:#fff;font:900 20px/1 "Noto Sans TC",system-ui,sans-serif;cursor:pointer;opacity:.45', '請先點座號');
    ok.type = 'button'; ok.disabled = true;
    ok.addEventListener('click', function () {
      if (!picked) return;
      var changed = picked !== seat;
      seat = picked; store(SEAT_KEY, seat);
      overlay.remove(); overlay = null;
      buildBadge();
      if (changed || !isChange) {
        send(row_('打卡', { setting: '', right: '', total: '', acc: '', pts: '', seconds: '' }));
        toast('✓ ' + seat + ' 號打卡完成');
      }
    });
    row.appendChild(ok);
    if (isChange && seat) {
      var cancel = mk('button', 'min-height:56px;padding:0 20px;border-radius:999px;border:3px solid #2a2238;background:#fff;color:#2a2238;font:900 18px/1 "Noto Sans TC",system-ui,sans-serif;cursor:pointer', '取消');
      cancel.type = 'button';
      cancel.addEventListener('click', function () { overlay.remove(); overlay = null; });
      row.appendChild(cancel);
    }
    overlay.appendChild(row);
    document.body.appendChild(overlay);
  }

  /* ---------- 組一筆資料 ---------- */
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  var curGame = document.title || '';
  function row_(type, o) {
    return {
      id: uid(),
      cls: CLS,
      seat: seat,
      game: o.game || curGame,
      type: type,
      setting: o.setting || '',
      right: o.right == null ? '' : o.right,
      total: o.total == null ? '' : o.total,
      acc: o.acc == null ? '' : o.acc,
      pts: o.pts == null ? '' : o.pts,
      seconds: o.seconds == null ? '' : o.seconds,
      misses: (o.misses || []).slice(0, 30).map(function (x) { return String(x).replace(/[；\n]/g, ' ').trim().slice(0, 60); }).join('；')
    };
  }

  /* ---------- 給遊戲呼叫：結束時回報成績 ---------- */
  function report(o) {
    if (!seat) { openPicker(false); return; }       // 理論上不會發生：還沒打卡就不能玩
    o = o || {};
    if (o.acc == null && o.total) o.acc = Math.round((o.right || 0) / o.total * 100);
    send(row_('練習', o));
    toast('✓ 成績已傳給老師');
  }

  function init() {
    if (seat) buildBadge(); else openPicker(false);
    flush();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.Tracker = { on: true, seat: function () { return seat; }, report: report };
})();
