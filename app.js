/* 나PD 술자리 오락실 — 게임 엔진 */
(function () {
  'use strict';

  /* ============================= helpers ============================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rnd(a.length)]; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function Deck(items) { this.items = items; this.bag = []; this.last = null; }
  Deck.prototype.next = function () {
    if (!this.bag.length) this.bag = shuffle(this.items.slice());
    var v = this.bag.pop();
    if (this.items.length > 1 && v === this.last && this.bag.length) { this.bag.unshift(v); v = this.bag.pop(); }
    this.last = v;
    return v;
  };
  Deck.prototype.left = function () { return this.bag.length; };

  /* ============================= storage ============================= */
  var K = {
    roster: 'napd.roster.v1',
    turn: 'napd.turn.v1',
    mute: 'napd.mute.v1',
    rating: 'napd.rating.v1',
    bgm: 'napd.bgm.v1',
    cup: function (id) { return 'napd.cup.' + id; },
    racePick: 'napd.racepick.v1'
  };

  /* GA4 — 웹(GitHub Pages) 빌드에서만 gtag가 존재한다. 미니앱에서는 조용히 통과. */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { }
  }
  var GAME_TITLES = {
    words: '3초 컷 두 글자 살리기', ban: '입 조심 이건 빼고 말해', frog: '청개구리 반대로 짠',
    cap: '3초 나라·수도 퀴즈', hero: '3초 위인 인물 퀴즈', cho: '3초 초성 퀴즈',
    lyr: '가사 1초 노래 맞히기', bomb: '폭탄·까나리', rule: '영어 원샷 마우스 디톡스',
    race: '취중 질주 경마', jenga: '미션 젠가', joker: '내 옆에 조커 있다', marble: '뭉치마블'
  };
  function read(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

  var DEFAULT_ROSTER = [{ id: 'p1', name: '뭉치1' }, { id: 'p2', name: '뭉치2' }, { id: 'p3', name: '뭉치3' }, { id: 'p4', name: '뭉치4' }];

  var roster = read(K.roster, null);
  if (!Array.isArray(roster) || roster.length < 2) roster = DEFAULT_ROSTER.map(function (p) { return { id: p.id, name: p.name }; });
  roster = roster.slice(0, 8).map(function (p, i) {
    return { id: String(p && p.id ? p.id : 'p' + (i + 1)), name: String(p && p.name ? p.name : '참가' + (i + 1)).slice(0, 12) };
  });

  var cups = {};
  roster.forEach(function (p) { cups[p.id] = Number(read(K.cup(p.id), 0)) || 0; });

  var turn = read(K.turn, roster[0].id);
  if (!roster.some(function (p) { return p.id === turn; })) turn = roster[0].id;

  function byId(id) { for (var i = 0; i < roster.length; i++) if (roster[i].id === id) return roster[i]; return null; }
  function pname(id) { var p = byId(id); return p ? p.name : '?'; }
  function curTurn() { return byId(turn) || roster[0]; }
  function saveRoster() { write(K.roster, roster); }

  /* ============================= sound ============================= */
  var AC = null, muted = read(K.mute, false), AUDIO_READY = false;
  function ac() {
    if (!AUDIO_READY) return null;
    if (AC) return AC;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { AC = new C(); } catch (e) { AC = null; }
    return AC;
  }
  function tone(f, dur, type, vol, delay) {
    if (muted) return;
    var a = ac(); if (!a) return;
    if (a.state === 'suspended') { try { a.resume(); } catch (e) { } }
    var t = (a.currentTime || 0) + (delay || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.06, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.12));
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + (dur || 0.12) + 0.03);
  }
  function sfx(k) {
    switch (k) {
      case 'tick': tone(1180, 0.05, 'square', 0.028); break;
      case 'go': tone(760, 0.09, 'square', 0.05); tone(1180, 0.12, 'square', 0.05, 0.07); break;
      case 'ok': tone(680, 0.1, 'triangle', 0.07); tone(1020, 0.16, 'triangle', 0.06, 0.08); break;
      case 'fail': tone(240, 0.18, 'sawtooth', 0.05); tone(150, 0.28, 'sawtooth', 0.05, 0.13); break;
      case 'cup': tone(520, 0.09, 'triangle', 0.065); tone(790, 0.15, 'triangle', 0.05, 0.07); break;
      case 'boom': tone(95, 0.45, 'sawtooth', 0.12); tone(58, 0.6, 'sine', 0.1, 0.04); break;
      case 'win': [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.18, 'triangle', 0.06, i * 0.09); }); break;
      case 'click': tone(620, 0.035, 'square', 0.022); break;
      /* 카드·제비 뽑기 전용 — 역할과 무관하게 항상 똑같은 소리 (조커/왕/시민 구분 불가) */
      case 'card': tone(430, 0.055, 'triangle', 0.032); tone(300, 0.06, 'triangle', 0.024, 0.055); break;
    }
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { } }


  /* ============================= BGM (오락실 신스 루프) ============================= */
  var BGM = { on: read(K.bgm, true), step: 0, next: 0, timer: 0 };
  var CHORDS = [
    [220.00, 261.63, 329.63],
    [174.61, 220.00, 261.63],
    [130.81, 164.81, 196.00],
    [196.00, 246.94, 293.66]
  ];
  function bnote(f, t, dur, type, vol) {
    var a = ac(); if (!a) return;
    var o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function bgmTick() {
    var a = ac(); if (!a || !BGM.on || muted) return;
    var spb = 60 / 116 / 2;
    var guard = 0;
    while (BGM.next < a.currentTime + 0.2 && guard++ < 40) {
      var pos = BGM.step % 8, bar = Math.floor(BGM.step / 8) % 4;
      var ch = CHORDS[bar];
      if (pos % 4 === 0) bnote(ch[0] / 2, BGM.next, 0.22, 'triangle', 0.07);
      bnote(ch[(pos + bar) % 3] * (pos % 4 === 3 ? 4 : 2), BGM.next, 0.1, 'square', 0.016);
      if (pos === 0 || pos === 4) bnote(72, BGM.next, 0.1, 'sine', 0.085);
      if (pos % 2 === 1) bnote(5200, BGM.next, 0.018, 'square', 0.010);
      BGM.next += spb; BGM.step++;
    }
  }
  function bgmSet(on) {
    BGM.on = !!on; write(K.bgm, BGM.on);
    clearInterval(BGM.timer); BGM.timer = 0;
    if (BGM.on && !muted) {
      var a = ac();
      if (a) {
        if (a.state === 'suspended') { try { a.resume(); } catch (e) { } }
        BGM.next = a.currentTime + 0.08;
        BGM.timer = setInterval(bgmTick, 25);
      }
    }
    syncMute();
  }
  function setSound(on) {
    muted = !on; write(K.mute, muted);
    if (muted) { clearInterval(BGM.timer); BGM.timer = 0; }
    else if (BGM.on) bgmSet(true);
    syncMute();
    if (!muted) sfx('ok');
  }

  /* ============================= fx ============================= */
  function toast(msg, undo) {
    var wrap = $('#toasts');
    var el = document.createElement('div');
    el.className = 'toast';
    var span = document.createElement('span');
    span.innerHTML = msg;
    el.appendChild(span);
    if (undo) {
      var b = document.createElement('button');
      b.className = 'undo'; b.textContent = '되돌리기';
      b.onclick = function () { undo(); el.remove(); };
      el.appendChild(b);
    }
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0'; el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 320);
    }, undo ? 5000 : 2300);
    while (wrap.children.length > 3) wrap.firstChild.remove();
  }
  function flash(red) {
    var f = $('#flash');
    f.className = 'flash' + (red ? ' red' : '');
    void f.offsetWidth;
    f.classList.add('on');
  }

  /* ============================= players ============================= */
  function totalCups() { var s = 0; roster.forEach(function (p) { s += cups[p.id] || 0; }); return s; }

  function renderStrip() {
    var s = $('#strip'); if (!s) return;
    s.innerHTML = '';
    roster.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'pchip' + (p.id === turn ? ' on' : '');
      b.type = 'button';
      b.setAttribute('data-pid', p.id);
      b.innerHTML = '<span class="n">' + esc(p.name) + '</span><span class="c">🍺' + (cups[p.id] || 0) + '</span>';
      b.onclick = function () { setTurn(p.id); };
      s.appendChild(b);
    });
    var add = document.createElement('button');
    add.className = 'pchip add'; add.type = 'button'; add.textContent = '＋참가자';
    add.onclick = openBoard;
    s.appendChild(add);
    var note = document.createElement('span');
    note.className = 'pnote'; note.textContent = roster.length + '/8명';
    s.appendChild(note);
    $('#totCups').textContent = totalCups();
    if ($('#pCount')) $('#pCount').textContent = roster.length;
    var on = s.querySelector('.on');
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { } }
  }

  function updateTurnLabels() {
    var name = curTurn().name;
    $$('[data-turn]').forEach(function (el) { el.innerHTML = '차례 <b>' + esc(name) + '</b>'; });
  }

  function setTurn(id) {
    if (!byId(id)) return;
    turn = id; write(K.turn, turn);
    renderStrip(); updateTurnLabels();
    sfx('click');
  }
  function nextTurn() {
    var i = -1; roster.forEach(function (p, k) { if (p.id === turn) i = k; });
    turn = roster[(i + 1) % roster.length].id;
    write(K.turn, turn);
    renderStrip(); updateTurnLabels();
  }

  function renderTotals() {
    $('#totCups').textContent = totalCups();
    roster.forEach(function (p) {
      var chip = $('.pchip[data-pid="' + p.id + '"] .c');
      if (chip) chip.textContent = '🍺' + (cups[p.id] || 0);
      var cnt = $('li[data-pid="' + p.id + '"] .cnt');
      if (cnt) cnt.textContent = '🍺' + (cups[p.id] || 0);
    });
  }

  function renderRank() {
    var ol = $('#rank'); if (!ol) return;
    var list = roster.slice().sort(function (a, b) { return (cups[b.id] || 0) - (cups[a.id] || 0); });
    var max = 1;
    list.forEach(function (p) { max = Math.max(max, cups[p.id] || 0); });
    ol.innerHTML = '';
    list.forEach(function (p, i) {
      var v = cups[p.id] || 0;
      var li = document.createElement('li');
      li.innerHTML = '<span class="nm">' + (i === 0 && v > 0 ? '👑 ' : '') + esc(p.name) + '</span>' +
        '<span class="bar"><i style="width:' + Math.round((v / max) * 100) + '%"></i></span>' +
        '<span class="v">' + v + '</span>';
      ol.appendChild(li);
    });
  }

  function award(ids, n, reason) {
    n = n || 1;
    var arr = [], seen = {};
    [].concat(ids).forEach(function (id) { if (id && !seen[id] && byId(id)) { seen[id] = 1; arr.push(id); } });
    if (!arr.length) return;
    var before = {};
    arr.forEach(function (id) {
      before[id] = cups[id] || 0;
      cups[id] = Math.max(0, (cups[id] || 0) + n);
      write(K.cup(id), cups[id]);
    });
    renderTotals(); renderRank();
    arr.forEach(function (id) {
      var chip = $('.pchip[data-pid="' + id + '"]');
      if (chip) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); }
    });
    var names = arr.map(pname).join(', ');
    toast('🍺 <b>' + esc(names) + '</b> +' + n + '잔' + (reason ? ' · ' + esc(reason) : ''), function () {
      arr.forEach(function (id) { cups[id] = before[id]; write(K.cup(id), cups[id]); });
      renderTotals(); renderRank();
      toast('되돌렸어요');
    });
    sfx('cup'); buzz(30);
  }

  /* ---------- board sheet ---------- */
  function openBoard() {
    buildBoardList(); renderRank();
    $('#board').classList.add('open'); $('#board').setAttribute('aria-hidden', 'false');
    sfx('click');
  }
  function closeBoard() { $('#board').classList.remove('open'); $('#board').setAttribute('aria-hidden', 'true'); }

  function buildBoardList() {
    var ul = $('#plist'); ul.innerHTML = '';
    roster.forEach(function (p) {
      var li = document.createElement('li');
      li.setAttribute('data-pid', p.id);
      li.innerHTML =
        '<input class="nm" maxlength="12" value="' + esc(p.name) + '" aria-label="참가자 이름">' +
        '<span class="cnt">🍺' + (cups[p.id] || 0) + '</span>' +
        '<button class="plus" type="button" aria-label="한 잔 추가">+1</button>' +
        '<button class="del" type="button" aria-label="참가자 삭제">✕</button>';
      var inp = li.querySelector('input');
      inp.addEventListener('input', function () {
        p.name = inp.value.slice(0, 12);
        saveRoster(); renderStrip(); updateTurnLabels();
      });
      inp.addEventListener('change', function () { saveRoster(); renderStrip(); });
      li.querySelector('.plus').addEventListener('click', function () { award([p.id], 1); });
      li.querySelector('.del').addEventListener('click', function () { removePlayer(p.id); });
      ul.appendChild(li);
    });
    $('#addPlayer').disabled = roster.length >= 8;
  }

  function addPlayer() {
    if (roster.length >= 8) { toast('최대 8명까지예요'); return; }
    var n = 1, id;
    do { id = 'p' + n; n++; } while (byId(id));
    var name = '참가' + (roster.length + 1);
    roster.push({ id: id, name: name });
    cups[id] = 0; write(K.cup(id), 0);
    RACE.owners = {}; JK.phase = 'idle';
    saveRoster(); buildBoardList(); renderStrip(); renderRank(); buildWho(); raceSetup();
    if (activeGame === 'joker') jkRender();
    if (MB.order.length) mbReset();
    toast(esc(name) + ' 추가! 이름을 눌러 고치세요');
  }
  function removePlayer(id) {
    if (roster.length <= 2) { toast('최소 2명은 필요해요'); return; }
    roster = roster.filter(function (p) { return p.id !== id; });
    saveRoster();
    RACE.owners = {}; JK.phase = 'idle';
    if (turn === id) turn = roster[0].id;
    write(K.turn, turn);
    buildBoardList(); renderStrip(); updateTurnLabels(); renderRank(); buildWho(); raceSetup();
    if (activeGame === 'joker') jkRender();
    if (MB.order.length) mbReset();
    toast('참가자를 뺐어요');
  }

  function resetCups() {
    var btn = $('#resetCups');
    if (btn.getAttribute('data-armed') !== '1') {
      btn.setAttribute('data-armed', '1'); btn.textContent = '정말 초기화? (한 번 더)';
      setTimeout(function () { btn.removeAttribute('data-armed'); btn.textContent = '벌주 초기화'; }, 3200);
      return;
    }
    roster.forEach(function (p) { cups[p.id] = 0; write(K.cup(p.id), 0); });
    btn.removeAttribute('data-armed'); btn.textContent = '벌주 초기화';
    renderTotals(); renderRank();
    toast('벌주를 모두 초기화했어요');
  }

  /* ============================= motion mute ============================= */
  function syncMute() {
    var txt = muted ? '🔇' : (BGM.on ? '🎵' : '🔈');
    var title = muted ? 'BGM·효과음 꺼짐' : (BGM.on ? 'BGM·효과음 켜짐' : 'BGM 꺼짐');
    var label = muted ? 'BGM과 효과음 켜기' : 'BGM과 효과음 끄기';
    $$('.js-mute').forEach(function (b) {
      b.textContent = txt;
      b.title = title;
      b.setAttribute('aria-label', label);
      b.classList.toggle('off', muted);
    });
  }

  /* ============================= 화면 전환 : 홈 → 카테고리 → 게임 ============================= */
  var CATS = [
    { id: 'all', icon: '\uD83C\uDFB2', name: '전체 보기' },
    { id: 'quiz', icon: '\uD83E\uDDE0', name: '3초 퀴즈류' },
    { id: 'psych', icon: '\uD83D\uDE08', name: '눈치\u00B7심리전' },
    { id: 'battle', icon: '\uD83C\uDFC6', name: '대결\u00B7복불복' }
  ];

  /* 카드에는 이모지 + 굵은 이름 + 한 줄만 (술자리에서 바로 읽히게) */
  var GAME_LIST = [
    { id: 'words', cat: 'quiz', icon: '\u26A1', label: '3초컷', title: '3초 컷', pl: 2, how: '두 글자로 시작하는 네 글자를 3초 안에' },
    { id: 'cap', cat: 'quiz', icon: '\uD83C\uDF0D', label: '수도', title: '나라\u00B7수도', pl: 2, how: '국기를 보고 그 나라 수도를 3초 안에' },
    { id: 'hero', cat: 'quiz', icon: '\uD83C\uDFDB\uFE0F', label: '위인', title: '위인 퀴즈', pl: 2, how: '힌트만 보고 위인 이름을 3초 안에' },
    { id: 'cho', cat: 'quiz', icon: '\uD83D\uDD24', label: '초성', title: '초성 퀴즈', pl: 2, how: '초성만 보고 단어를 3초 안에' },
    { id: 'lyr', cat: 'quiz', icon: '\uD83C\uDFB5', label: '노래', title: '노래 맞히기', pl: 2, how: '가사 한 소절만 보고 곡 제목 맞히기' },
    { id: 'ban', cat: 'psych', icon: '\uD83D\uDEAB', label: '입조심', title: '입 조심', pl: 2, how: '금지어 빼고 주제에 맞는 말 하기' },
    { id: 'joker', cat: 'psych', icon: '\uD83C\uDCCF', label: '조커', title: '조커 찾기', pl: 3, how: '제시어가 다른 조커 한 명을 찾아내기' },
    { id: 'king', cat: 'psych', icon: '\uD83D\uDC51', label: '왕게임', title: '왕게임', pl: 3, how: '비밀 번호를 받고 왕의 명령 따르기' },
    { id: 'rule', cat: 'psych', icon: '\uD83E\uDD10', label: '영어원샷', title: '영어 원샷', pl: 2, how: '영어\u00B7말하기 금지, 어기면 한 잔' },
    { id: 'frog', cat: 'battle', icon: '\uD83D\uDC38', label: '청개구리', title: '청개구리', pl: 2, how: '손과 조건을 보고 2초 안에 내기' },
    { id: 'bomb', cat: 'battle', icon: '\uD83D\uDCA3', label: '폭탄', title: '폭탄 돌리기', pl: 2, how: '폭탄 돌리다 터진 사람이 한 잔' },
    { id: 'race', cat: 'battle', icon: '\uD83C\uDFC7', label: '경마', title: '취중 경마', pl: 2, how: '말들이 달리기, 꼴등이 한 잔' },
    { id: 'jenga', cat: 'battle', icon: '\uD83E\uDDF1', label: '젠가', title: '미션 젠가', pl: 2, how: '블록 뽑으며 미션, 무너뜨리면 한 잔' },
    { id: 'marble', cat: 'battle', icon: '\uD83C\uDFB2', label: '마블', title: '뭉치마블', pl: 2, how: '주사위 굴려 20칸 술게임 미션' }
  ];

  var activeGame = 'words';
  var catView = 'all';       /* 지금 보고 있는 카테고리 */
  var VIEW = 'home';         /* 'home' | 'cat' | 'game' */

  function catOf(id) {
    for (var i = 0; i < GAME_LIST.length; i++) if (GAME_LIST[i].id === id) return GAME_LIST[i].cat;
    return 'quiz';
  }
  function catInfo(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return CATS[0];
  }
  function poolOf(cat) {
    return cat === 'all' ? GAME_LIST : GAME_LIST.filter(function (g) { return g.cat === cat; });
  }

  /* --- 홈 : 큰 카테고리 카드 4장 --- */
  function renderCatCards() {
    var box = $('#catCards'); if (!box) return;
    box.innerHTML = '';
    CATS.forEach(function (c) {
      var n = poolOf(c.id).length;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'catcard tone-' + c.id;
      b.setAttribute('data-cat', c.id);
      b.innerHTML = '<span class="emblem"><span class="ei">' + c.icon + '</span></span>' +
        '<span class="cc-txt"><span class="cc-name">' + c.name + '</span>' +
        '<span class="cc-count">' + n + '가지 게임</span></span>' +
        '<span class="cc-go">\u203A</span>';
      b.addEventListener('click', function () { goCat(c.id); });
      box.appendChild(b);
    });
  }

  /* --- 카테고리 : 큰 게임 카드 --- */
  function renderGameCards() {
    var box = $('#gameCards'); if (!box) return;
    var c = catInfo(catView), pool = poolOf(catView);
    $('#catIco').textContent = c.icon;
    $('#catTitle').textContent = c.name;
    $('#catSub').textContent = pool.length + '가지를 골라 누르면 바로 시작';
    var em = $('.catEmblem'); if (em) em.className = 'catEmblem tone-' + c.id;
    box.innerHTML = '';
    pool.forEach(function (g) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'gamecard g-' + g.id;
      b.setAttribute('data-game', g.id);
      b.innerHTML = '<span class="gemblem"><span>' + g.icon + '</span></span>' +
        '<span class="gc-name">' + g.title + '</span>' +
        '<span class="gc-how">' + (g.pl > 2 ? '<b class="pl">' + g.pl + '\uBA85+</b>' : '') + g.how + '</span>';
      b.addEventListener('click', function () { goGame(g.id); });
      box.appendChild(b);
    });
  }

  function paintView() {
    ['home', 'cat', 'game'].forEach(function (v) {
      var el = $('#v-' + v); if (!el) return;
      el.hidden = (v !== VIEW);
    });
    var cur = $('#v-' + VIEW);
    if (cur) { cur.classList.remove('anim'); void cur.offsetWidth; cur.classList.add('anim'); }
    if (VIEW === 'game') {
      var g = null;
      for (var i = 0; i < GAME_LIST.length; i++) if (GAME_LIST[i].id === activeGame) g = GAME_LIST[i];
      if (g && $('#gameNow')) { $('#gameNow').textContent = g.title; $('#gameNowIco').textContent = g.icon; }
    }
  }

  function showPanel(id) {
    $$('#v-game .panel').forEach(function (p) { p.hidden = p.id !== 'p-' + id; });
  }

  function nav(view, cat, game, isPop) {
    if (cat) catView = cat;
    if (game) activeGame = game;
    if (view === 'game' && catView !== 'all' && catOf(activeGame) !== catView) catView = catOf(activeGame);
    VIEW = view;
    stopLive();
    if (view === 'cat') renderGameCards();
    if (view === 'game') {
      showPanel(activeGame);
      track('game_play', { game_id: activeGame, game_name: GAME_TITLES[activeGame] || activeGame });
      var g = GAMES[activeGame];
      if (g && g.show) g.show();
    }
    paintView();
    try { window.scrollTo(0, 0); } catch (e) { }
    if (!isPop) { try { history.pushState({ v: VIEW, c: catView, g: activeGame }, ''); } catch (e) { } }
  }

  function goHome() { nav('home', 'all', null, false); sfx('click'); buzz(8); }
  function goCat(cat) { nav('cat', cat, null, false); sfx('click'); buzz(8); }
  function goGame(id) { nav('game', catView, id, false); sfx('go'); buzz(14); }
  function goBackToList() { nav('cat', catView, null, false); sfx('click'); }

  function onPop(e) {
    var st = e.state || { v: 'home' };
    nav(st.v || 'home', st.c || 'all', st.g || activeGame, true);
  }

  /* ============================= countdown ============================= */
  var liveTimer = null;
  function stopLive() { if (liveTimer) { liveTimer.stop(); liveTimer = null; } }

  function countdown(sec, opt) {
    stopLive();
    var total = sec * 1000, t0 = now(), lastSec = Math.ceil(sec), done = false, raf = 0;
    opt = opt || {};
    var ring = opt.ring, num = opt.num;
    function frame() {
      if (done) return;
      var left = Math.max(0, total - (now() - t0));
      if (ring) ring.style.setProperty('--p', (left / total).toFixed(3));
      var s = Math.ceil(left / 1000);
      if (num) num.textContent = s;
      if (s !== lastSec) {
        lastSec = s;
        if (opt.beep !== false && s > 0) sfx('tick');
      }
      if (left <= 0) { done = true; liveTimer = null; if (opt.onEnd) opt.onEnd(); return; }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    liveTimer = { stop: function () { done = true; cancelAnimationFrame(raf); } };
    return liveTimer;
  }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function reveal(box, html) {
    box.innerHTML = html;
    box.hidden = false;
  }

  /* ============================= 1. 네 글자 ============================= */
  var W = {
    deck: new Deck(DATA.words),
    cur: null, good: 0, bad: 0
  };
  function wNext() {
    var q = W.deck.next(); W.cur = q;
    $('#wHint').textContent = q.h;
    $('#wAns').hidden = true;
    var ring = $('#wRing'); ring.classList.remove('hot');
    ring.style.setProperty('--p', '1');
    $('#wNum').textContent = '3';
    $('#wTotal').textContent = W.deck.left();
  }
  function wStart() {
    if (!W.cur) wNext();
    sfx('go');
    var ring = $('#wRing'); ring.classList.remove('hot');
    countdown(3, {
      ring: ring, num: $('#wNum'),
      onEnd: function () {
        ring.classList.add('hot');
        sfx('fail'); buzz(60);
        wReveal();
      }
    });
  }
  function wReveal() {
    stopLive();
    if (!W.cur) return;
    var names = W.cur.a.map(function (a) { return '<i>' + esc(a) + '</i>'; }).join('');
    reveal($('#wAns'), '<span class="lb">예시 답</span><span class="aw">' + names + '</span>');
  }
  function wFail() {
    stopLive();
    W.bad++; $('#wBad').textContent = W.bad;
    award(curTurn().id, 1);
    nextTurn(); wNext(); sfx('fail');
  }
  function wPass() {
    stopLive();
    W.good++; $('#wGood').textContent = W.good;
    sfx('ok');
    nextTurn(); wNext();
  }

  /* ============================= 2. 줄줄이 ============================= */
  var B = { deck: new Deck(DATA.bans), cur: null, hits: 0, bad: 0, running: false };
  function bNext() {
    var q = B.deck.next(); B.cur = q;
    $('#bTopic').textContent = q.t;
    var br = $('#bBans'); br.innerHTML = '';
    q.ban.forEach(function (b) {
      var s = document.createElement('span');
      s.className = 'banchip';
      s.innerHTML = '<span class="x">✕</span>' + esc(b);
      br.appendChild(s);
    });
    var ring = $('#bRing'); ring.classList.remove('hot');
    ring.style.setProperty('--p', '1'); $('#bNum').textContent = '5';
    B.running = false;
    $('#bTotal').textContent = B.deck.left();
  }
  function bStart() {
    if (!B.cur) bNext();
    B.running = true;
    sfx('go');
    var ring = $('#bRing'); ring.classList.remove('hot');
    countdown(5, {
      ring: ring, num: $('#bNum'),
      onEnd: function () {
        ring.classList.add('hot'); B.running = false;
        sfx('fail'); buzz(60);
      }
    });
  }
  function bHit() {
    if (!B.cur) return;
    stopLive(); B.running = false;
    B.hits++; $('#bHitN').textContent = B.hits;
    sfx('ok');
    nextTurn();
    bStart();
  }
  function bFail() {
    stopLive(); B.running = false;
    B.bad++; $('#bBad').textContent = B.bad;
    award(curTurn().id, 1);
    sfx('fail');
    nextTurn(); bNext();
  }

  /* ============================= 3. 청개구리 ============================= */
  var HANDS = [
    { e: '✌️', n: '가위', v: 0 },
    { e: '✊', n: '바위', v: 1 },
    { e: '🖐️', n: '보', v: 2 }
  ];
  var RELS = [
    { k: 'win', t: '이기게 내세요!', sub: '지면 안 돼요' },
    { k: 'lose', t: '지게 내세요!', sub: '이기면 실패' },
    { k: 'draw', t: '비기세요!', sub: '같은 손을 내야 해요' }
  ];
  var F = { mode: 'normal', cur: null, good: 0, bad: 0 };

  function beats(a, b) { return (a - b + 3) % 3 === 1; }
  function answerFor(handV, rel) {
    for (var v = 0; v < 3; v++) {
      if (rel === 'win' && beats(v, handV)) return v;
      if (rel === 'lose' && beats(handV, v)) return v;
      if (rel === 'draw' && v === handV) return v;
    }
    return handV;
  }
  function fNext() {
    var h = HANDS[rnd(3)], r = RELS[rnd(3)];
    var rel = r.k;
    if (F.mode === 'frog') rel = (r.k === 'win' ? 'lose' : r.k === 'lose' ? 'win' : 'draw');
    F.cur = { hand: h, rel: rel, text: r.t, ans: answerFor(h.v, rel) };
    $('#fHand').textContent = h.e;
    $('#fCond').innerHTML = (F.mode === 'frog' ? '🐸 ' : '') + esc(r.t) +
      '<small>' + (F.mode === 'frog' ? '반대로! ' : '') + esc(r.sub) + '</small>';
    $('#fAns').hidden = true;
    var ring = $('#fRing'); ring.classList.remove('hot');
    ring.style.setProperty('--p', '1'); $('#fNum').textContent = '2';
    $('#fStart').disabled = false;
  }
  function fStart() {
    if (!F.cur) fNext();
    sfx('go');
    var ring = $('#fRing'); ring.classList.remove('hot');
    countdown(2, {
      ring: ring, num: $('#fNum'),
      onEnd: function () { ring.classList.add('hot'); sfx('fail'); buzz(50); fReveal(); }
    });
  }
  function fReveal() {
    stopLive();
    if (!F.cur) return;
    var a = HANDS[F.cur.ans];
    reveal($('#fAns'), '<span class="lb">내야 할 손</span><span class="aw"><i>' + a.e + ' ' + esc(a.n) + '</i></span>');
  }
  function fFail() {
    stopLive();
    F.bad++; $('#fBad').textContent = F.bad;
    award(curTurn().id, 1); sfx('fail');
    nextTurn(); fNext();
  }
  function fPass() {
    stopLive();
    F.good++; $('#fGood').textContent = F.good;
    sfx('ok'); nextTurn(); fNext();
  }

  /* ============================= 4. 3초 퀴즈 3종 ============================= */
  function QuizGame(prefix, list, fmt) {
    this.p = prefix;
    this.deck = new Deck(list);
    this.fmt = fmt;
    this.cur = null; this.good = 0; this.bad = 0;
  }
  QuizGame.prototype.el = function (k) { return $('#' + this.p + k); };
  QuizGame.prototype.start = function () {
    var g = this;
    g.cur = g.deck.next();
    var f = g.fmt(g.cur);
    g.el('Q').innerHTML = f.q;
    g.el('Ans').hidden = true;
    g.el('Total').textContent = g.deck.left();
    var ring = g.el('Ring');
    ring.classList.remove('hot'); ring.style.setProperty('--p', '1');
    g.el('Num').textContent = '3';
    sfx('go');
    countdown(3, {
      ring: ring, num: g.el('Num'),
      onEnd: function () { ring.classList.add('hot'); sfx('fail'); buzz(60); g.reveal(); }
    });
  };
  QuizGame.prototype.reveal = function () {
    stopLive();
    if (!this.cur) return;
    var f = this.fmt(this.cur);
    reveal(this.el('Ans'), '<span class="lb">정답</span><span class="aw"><i>' + esc(f.a) + '</i></span>' +
      (f.hint ? ' <span class="hintline">' + f.hint + '</span>' : ''));
  };
  QuizGame.prototype.fail = function () {
    stopLive();
    this.bad++; this.el('Bad').textContent = this.bad;
    award(curTurn().id, 1); sfx('fail');
    nextTurn(); this.start();
  };
  QuizGame.prototype.pass = function () {
    stopLive();
    this.good++; this.el('Good').textContent = this.good;
    sfx('ok'); nextTurn(); this.start();
  };
  QuizGame.prototype.bind = function () {
    var g = this;
    g.el('Start').addEventListener('click', function () { g.start(); });
    g.el('Reveal').addEventListener('click', function () { g.reveal(); });
    g.el('Fail').addEventListener('click', function () { g.fail(); });
    g.el('Pass').addEventListener('click', function () { g.pass(); });
  };

  var QUIZGAMES = {
    cap: new QuizGame('c', DATA.capitals, function (it) {
      return { q: '<span class="qbig">' + it.f + '</span><span>' + esc(it.n) + '의 수도는?</span>', a: it.a };
    }),
    hero: new QuizGame('h', DATA.heroes, function (it) {
      return { q: '<span class="qbig">' + it.e + '</span><span>' + esc(it.h) + '</span>', a: it.n };
    }),
    cho: new QuizGame('o', DATA.chosung, function (it) {
      return { q: '<span class="catpill">' + esc(it.c) + '</span><span class="cho">' + esc(it.q) +
        '</span><span class="qsmall">이 초성의 단어는?</span>', a: it.a };
    }),
    lyr: new QuizGame('l', DATA.songs, function (it) {
      return { q: '<span class="lyric">“' + esc(it.l) + '”</span><span class="qsmall">아티스트 · ' + esc(it.h) + '</span>',
        a: it.a, hint: '가사 한 소절로 곡 제목 맞히기' };
    })
  };

  /* ============================= 5. 복불복 ============================= */
  var BOMB = { running: false, t: 0, icoTimer: 0 };
  function bombStart() {
    if (BOMB.running) return;
    BOMB.running = true;
    var theme = pick(DATA.bombThemes);
    $('#bTheme').textContent = '주제 · ' + theme;
    $('#bombMsg').textContent = '돌려! 아직 안 터졌어… 빨리 다음 사람에게!';
    var ico = $('#bombIco');
    ico.className = 'bomb run';
    $('#bombStart').hidden = true;
    $('#bombPass').hidden = false;
    sfx('go');
    var dur = 10000 + rnd(25000);
    BOMB.t = setTimeout(function () {
      ico.className = 'bomb fast';
    }, Math.max(1000, dur - 4000));
    BOMB.timer = setTimeout(bombExplode, dur);
  }
  function bombExplode() {
    clearTimeout(BOMB.t); BOMB.running = false;
    var loser = curTurn();
    $('#bombIco').className = 'bomb';
    $('#bombMsg').textContent = '💥 터졌다! 폰을 든 사람이 마셔요';
    $('#bTheme').textContent = '';
    flash(true); sfx('boom'); buzz([90, 60, 160]);
    $('#bombPass').hidden = true;
    $('#bombStart').hidden = false;
    $('#bombStart').textContent = '한 번 더!';
    award(loser.id, 1, '폭탄');
    toast('💥 <b>' + esc(loser.name) + '</b> 차례에 터졌어요!');
  }
  function bombPass() {
    if (!BOMB.running) return;
    nextTurn(); sfx('click');
    $('#bombMsg').textContent = '이제 ' + curTurn().name + ' 차례!';
  }
  function bombStop() {
    clearTimeout(BOMB.t); clearTimeout(BOMB.timer);
    BOMB.running = false;
    $('#bombIco').className = 'bomb';
    $('#bombStart').hidden = false; $('#bombPass').hidden = true;
    $('#bombMsg').textContent = '폰을 돌아가며 들고, 주제어를 외치세요!';
    $('#bTheme').textContent = '';
    $('#bombStart').textContent = '폭탄 받기';
  }

  /* 까나리카노 */
  var ROU = { n: 6, k: 1, cells: [], open: 0 };
  function rouBuild() {
    var grid = $('#rouGrid');
    grid.innerHTML = '';
    ROU.cells = [];
    for (var i = 0; i < ROU.n; i++) ROU.cells.push(i < ROU.k ? 1 : 0);
    shuffle(ROU.cells);
    ROU.open = 0;
    ROU.cells.forEach(function (hit, i) {
      var c = document.createElement('button');
      c.className = 'cupcell'; c.type = 'button';
      c.innerHTML = '🍺<span class="who">' + (i + 1) + '</span>';
      c.addEventListener('click', function () { rouTap(c, hit); });
      grid.appendChild(c);
    });
    $('#rouTurn').textContent = '지금 ' + curTurn().name + ' 차례 — 잔 하나를 골라요';
  }
  function rouTap(cell, hit) {
    if (cell.classList.contains('open')) return;
    var who = curTurn();
    cell.classList.add('open');
    cell.innerHTML = (hit ? '🐟' : '🍺') + '<span class="who">' + esc(who.name) + '</span>';
    cell.querySelector('.who').style.color = hit ? '#ff8e9c' : '';
    ROU.open++;
    if (hit) {
      cell.classList.add('hit');
      flash(true); sfx('boom'); buzz(120);
      award(who.id, 1, '까나리카노');
      cell.querySelector('.who').textContent = who.name + ' 😵';
    } else {
      sfx('ok');
    }
    nextTurn();
    if (ROU.open >= ROU.n) {
      $('#rouTurn').textContent = '다 열었어요! ' + (ROU.k ? '까나리 ' + ROU.k + '잔이 나왔네요' : '') + ' — 다시 섞어요';
      sfx('win');
    } else {
      $('#rouTurn').textContent = '지금 ' + curTurn().name + ' 차례';
    }
  }

  /* ============================= 6. 벌칙 모드 ============================= */
  var RULE = { mode: 'hmm', dur: 180, left: 180, running: false, iv: 0 };
  var RULE_TEXT = {
    hmm: '🤐 <b>훈민정음</b> — 영어 단어 금지! “OK”, “아이스크림” 같은 외래어도 금지요. 영어가 나오면 그 자리에서 🍺 +1.',
    mouse: '🖱️ <b>마우스 디톡스</b> — 침묵 타임! 말하는 순간 🍺 +1. 손짓·눈짓·표정만 허용돼요.'
  };
  function rUpdate() {
    var m = Math.floor(RULE.left / 60), s = RULE.left % 60;
    $('#rNum').textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    $('#rRing').style.setProperty('--p', (RULE.left / RULE.dur).toFixed(3));
  }
  function rStart() {
    if (RULE.running) { rPause(); return; }
    if (RULE.left <= 0) RULE.left = RULE.dur;
    RULE.running = true;
    $('#rStart').textContent = '일시정지';
    sfx('go');
    RULE.iv = setInterval(function () {
      RULE.left = Math.max(0, RULE.left - 1);
      rUpdate();
      if (RULE.left <= 0) {
        rPause();
        sfx('win'); buzz([60, 50, 60]);
        toast('⏰ 시간 종료! 벌주판을 확인하세요');
      } else if (RULE.left <= 5) { sfx('tick'); }
    }, 1000);
  }
  function rPause() {
    RULE.running = false; clearInterval(RULE.iv);
    $('#rStart').textContent = '시작';
  }
  function rReset() {
    rPause(); RULE.left = RULE.dur; rUpdate();
    $('#rLog').innerHTML = '';
  }
  function buildWho() {
    var w = $('#rWho'); if (!w) return;
    w.innerHTML = '';
    roster.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'whobtn'; b.type = 'button'; b.textContent = p.name;
      b.onclick = function () {
        award([p.id], 1, RULE.mode === 'hmm' ? '영어 발언' : '말했음');
        var t = Math.floor((RULE.dur - RULE.left) / 60) + ':' + ('0' + ((RULE.dur - RULE.left) % 60)).slice(-2);
        var li = document.createElement('li');
        li.innerHTML = '<span>' + esc(p.name) + ' 🍺 +1</span><span>' + t + '</span>';
        $('#rLog').prepend(li);
      };
      w.appendChild(b);
    });
  }

  /* ============================= 8. 경마 ============================= */
  var CHARS = [
    { id: 1, name: '적토마', emoji: '🐎', color: '#ff5a5a', skill: { k: 'rocket', icon: '🚀', n: '한방 질주' } },
    { id: 2, name: '번개호', emoji: '⚡', color: '#ffd83d', skill: { k: 'bolt', icon: '⚡', n: '번개 폭주' } },
    { id: 3, name: '취권달인', emoji: '🍶', color: '#ff9f43', skill: { k: 'awaken', icon: '🍺', n: '취권 각성' } },
    { id: 4, name: '폭주족', emoji: '🏍️', color: '#ff3ea5', skill: { k: 'rampage', icon: '😤', n: '폭주 본능' } },
    { id: 5, name: '닌자말', emoji: '🥷', color: '#9b6bff', skill: { k: 'ninja', icon: '🥷', n: '은신 질주' } },
    { id: 6, name: '거북이', emoji: '🐢', color: '#5dffa8', skill: { k: 'steady', icon: '🐢', n: '꾸준한 걸음' } },
    { id: 7, name: '치타', emoji: '🐆', color: '#ffe066', skill: { k: 'draft', icon: '🌪️', n: '슬립스트림' } },
    { id: 8, name: '자석마', emoji: '🧲', color: '#c07cff', skill: { k: 'magnet', icon: '🧲', n: '선두 견제' } },
    { id: 9, name: '바나나킥', emoji: '🍌', color: '#fff59d', skill: { k: 'banana', icon: '🍌', n: '바나나 함정' } },
    { id: 10, name: '회오리', emoji: '🌀', color: '#26e6d8', skill: { k: 'warp', icon: '🌀', n: '순간이동' } },
    { id: 11, name: '철벽마', emoji: '🛡️', color: '#c3c8e0', skill: { k: 'shield', icon: '🛡️', n: '철벽 멘탈' } },
    { id: 12, name: '불꽃마', emoji: '🔥', color: '#ff7a3d', skill: { k: 'comeback', icon: '🔥', n: '꼴찌의 반란' } },
    { id: 13, name: '뱀파이어', emoji: '🦇', color: '#d16bff', skill: { k: 'steal', icon: '🧛', n: '속도 흡수' } },
    { id: 14, name: '얼음마', emoji: '❄️', color: '#7fd8ff', skill: { k: 'freeze', icon: '❄️', n: '얼음 정지' } },
    { id: 15, name: '터보탱크', emoji: '🚜', color: '#8bd450', skill: { k: 'triple', icon: '💥', n: '3단 부스터' } },
    { id: 16, name: '로또말', emoji: '🍀', color: '#7dff9e', skill: { k: 'luck', icon: '🍀', n: '행운 한방' } },
    { id: 17, name: '도깨비', emoji: '🎭', color: '#ff5ea8', skill: { k: 'swap', icon: '🔀', n: '자리 바꾸기' } },
    { id: 18, name: '졸음마', emoji: '😴', color: '#a9a4c9', skill: { k: 'sleep', icon: '😴', n: '잠깐 잠' } },
    { id: 19, name: '나팔수', emoji: '🎺', color: '#ffc93c', skill: { k: 'sonic', icon: '🎺', n: '돌격 나팔' } },
    { id: 20, name: '백마', emoji: '🦄', color: '#efeaff', skill: { k: 'boost', icon: '🚀', n: '막판 역전' } }
  ];
  var CHAR_BY_ID = {};
  CHARS.forEach(function (c) { CHAR_BY_ID[c.id] = c; });

  var MAPS = {
    neon: {
      name: '네온 밤거리', emoji: '🏟️', cls: 'map-neon',
      events: [
        { n: '🚦 신호등 정지', mod: 0, dur: 1.0, color: '#ff5a6e' },
        { n: '↩️ 역주행!', mod: 0.5, dur: 1.0, back: 0.05, color: '#ff5a6e' }
      ]
    },
    beach: {
      name: '파타야 해변', emoji: '🏖️', cls: 'map-beach',
      events: [
        { n: '🏖️ 모래 빠짐', mod: 0.3, dur: 1.2, color: '#ff5a6e' },
        { n: '🏄 파도 서핑!', mod: 1.9, dur: 0.9, color: '#26e6d8', good: true }
      ]
    },
    ice: {
      name: '혹한기 빙판', emoji: '❄️', cls: 'map-ice',
      events: [
        { n: '🧊 빙판 미끄럼', mod: 0.25, dur: 1.1, back: 0.03, color: '#ff5a6e' },
        { n: '🌨️ 눈보라', mod: 0.5, dur: 1.5, color: '#7fd8ff' }
      ]
    },
    volcano: {
      name: '용암 트랙', emoji: '🌋', cls: 'map-volcano',
      events: [
        { n: '🔥 발바닥 뜨거워!', mod: 2.2, dur: 0.9, color: '#ffd83d', good: true },
        { n: '🌋 불똥 튐', mod: 0.4, dur: 1.0, color: '#ff5a6e' }
      ]
    }
  };
  var DEBUFFS = [
    { k: 'zigzag', n: '🥴 취해서 갈지자', mod: 0.5, dur: 1.6, color: '#ff5a6e' },
    { k: 'cramp', n: '💤 다리에 쥐!', mod: 0, dur: 1.0, color: '#ff5a6e' },
    { k: 'slip', n: '🍌 바나나 미끄럼', mod: 0.3, dur: 1.1, back: 0.02, color: '#ff5a6e' },
    { k: 'shot', n: '🍺 원샷 멍때림', mod: 0.35, dur: 1.2, color: '#b47cff' },
    { k: 'wind', n: '💨 역풍', mod: 0.6, dur: 1.5, color: '#7fd8ff' }
  ];
  var RACE = {
    map: 'neon', pick: read(K.racePick, {}) || {}, entries: [], running: false, raf: 0, step: 1,
    last: 0, t0: 0, result: [], debuffAt: 0, done: 0
  };

  function setMod(e, m, ms) { e.mod = m; e.modUntil = now() + ms; }

  function raceSetup() {
    var box = $('#raceSetup'); box.innerHTML = '';
    var players = roster.slice(0, 8);
    var used = {}, rows = [];
    players.forEach(function (p) {
      var hid = RACE.pick[p.id];
      if (!hid || !CHAR_BY_ID[hid] || used[hid]) hid = 0;
      if (hid) used[hid] = 1;
      rows.push({ pid: p.id, hid: hid });
    });
    rows.forEach(function (r) {
      if (r.hid) return;
      for (var i = 1; i <= CHARS.length; i++) {
        if (!used[i]) { r.hid = i; used[i] = 1; RACE.pick[r.pid] = i; break; }
      }
    });
    write(K.racePick, RACE.pick);
    RACE.entries = rows.map(function (r) {
      var c = CHAR_BY_ID[r.hid];
      return {
        hid: r.hid, pid: r.pid, horse: c, skill: c.skill, ownerId: r.pid,
        label: pname(r.pid), sub: c.emoji + ' ' + c.name
      };
    });
    RACE.entries.forEach(function (e) {
      var b = document.createElement('button');
      b.className = 'slot'; b.type = 'button';
      b.style.setProperty('--c', e.horse.color);
      b.innerHTML = '<span class="he">' + e.horse.emoji + '</span>' +
        '<span class="sx"><b>' + esc(e.label) + '</b>' + esc(e.horse.name) +
        '<span class="sk">' + e.skill.icon + ' ' + esc(e.skill.n) + '</span></span>';
      b.onclick = function () { if (!RACE.running) openCharSheet(e.pid); };
      box.appendChild(b);
    });
    applyMap();
    $('#raceFeed').innerHTML = '';
    $('#raceResult').hidden = true;
    RACE.entries.forEach(function (e) { e.p = 0; e.finT = 0; });
    raceBuildLanes();
  }

  function applyMap() {
    var m = MAPS[RACE.map] || MAPS.neon;
    var card = $('#p-race .card');
    Object.keys(MAPS).forEach(function (k) { card.classList.remove(MAPS[k].cls); });
    card.classList.add(m.cls);
    $$('#raceMaps .mapchip').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-map') === RACE.map);
    });
  }

  function openCharSheet(pid) {
    CHARPICK.pid = pid;
    $('#charTitle').textContent = pname(pid) + ' 캐릭터 고르기';
    var grid = $('#charGrid'); grid.innerHTML = '';
    var taken = {};
    RACE.entries.forEach(function (e) { if (e.pid !== pid) taken[e.hid] = e.pid; });
    CHARS.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'charcell'; b.type = 'button';
      b.style.setProperty('--c', c.color);
      b.innerHTML = '<span class="ce">' + c.emoji + '</span><span class="cn">' + esc(c.name) +
        '</span><span class="cs">' + c.skill.icon + esc(c.skill.n) + '</span>';
      if (taken[c.id]) {
        b.classList.add('taken');
        b.innerHTML += '<span class="ct">' + esc(pname(taken[c.id])) + '</span>';
      } else {
        b.onclick = function () {
          RACE.pick[pid] = c.id; write(K.racePick, RACE.pick);
          closeCharSheet(); raceSetup(); sfx('ok');
        };
      }
      grid.appendChild(b);
    });
    $('#charSheet').classList.add('open');
    sfx('click');
  }
  function closeCharSheet() { $('#charSheet').classList.remove('open'); }
  var CHARPICK = { pid: null };

  function raceRandom() {
    if (RACE.running) return;
    var ids = shuffle(CHARS.map(function (c) { return c.id; }));
    roster.slice(0, 8).forEach(function (p, i) { RACE.pick[p.id] = ids[i]; });
    write(K.racePick, RACE.pick);
    raceSetup(); sfx('ok');
    toast('🎲 캐릭터를 랜덤 배정했어요');
  }

  function raceBuildLanes() {
    var track = $('#raceTrack');
    track.innerHTML = '';
    RACE.entries.forEach(function (e, i) {
      var lane = document.createElement('div');
      lane.className = 'lane';
      lane.style.setProperty('--c', e.horse.color);
      lane.innerHTML =
        '<div class="lh"><span class="pos">' + (i + 1) + '</span>' +
        '<span class="hn">' + esc(e.label) + '</span>' +
        '<span class="hh">' + esc(e.sub) + '</span>' +
        '<span class="sk2">' + e.skill.icon + '</span></div>' +
        '<div class="lt"><div class="lf"></div><span class="hrs"><b class="num">' + e.hid + '</b>' + e.horse.emoji + '</span><div class="fline"></div></div>';
      track.appendChild(lane);
      e.lane = lane;
      e.hrs = lane.querySelector('.hrs');
      e.posEl = lane.querySelector('.pos');
      e.lt = lane.querySelector('.lt');
    });
  }

  function raceFeedLine(html, cls) {
    var f = $('#raceFeed');
    var d = document.createElement('div');
    d.className = 'l ' + (cls || '');
    d.innerHTML = html;
    f.insertBefore(d, f.firstChild);
    while (f.children.length > 3) f.removeChild(f.lastChild);
  }

  function laneFX(e, type) {
    if (!e || !e.lane) return;
    e.lane.classList.add(type);
    if (e.hrs) { e.hrs.classList.remove('burst'); void e.hrs.offsetWidth; e.hrs.classList.add('burst'); }
    setTimeout(function () { e.lane.classList.remove(type); }, 560);
  }

  function bubble(e, text, color) {
    if (!e || !e.lt) return;
    var b = document.createElement('span');
    b.className = 'bub';
    b.style.setProperty('--bc', color || '#ffd83d');
    b.textContent = text;
    e.lt.appendChild(b);
    setTimeout(function () { b.remove(); }, 1600);
  }

  /* 3단계 화면 : 1 말 고르기 → 2 맵 고르기 → 3 경기 */
  function raceStep(n) {
    RACE.step = n;
    [1, 2, 3].forEach(function (k) {
      var el = $('#raceStep' + k);
      if (el) { el.hidden = (k !== n); if (k === n) { el.classList.remove('anim'); void el.offsetWidth; el.classList.add('anim'); } }
    });
    if (n !== 3) { var ar = $('#raceAgainRow'); if (ar) ar.hidden = true; }
    if (n === 2) applyMap();
    if (n === 3) {
      var m = MAPS[RACE.map] || MAPS.neon;
      if ($('#raceMapName')) $('#raceMapName').textContent = m.emoji + ' ' + m.name;
    }
    try { window.scrollTo(0, 0); } catch (e) { }
  }

  function raceStart() {
    if (RACE.running) return;
    if (RACE.entries.length < 2) { toast('참가자가 2명 이상 필요해요'); return; }
    raceSetup2Entries();
    raceBuildLanes();
    $('#raceResult').hidden = true;
    var ar = $('#raceAgainRow'); if (ar) ar.hidden = true;
    raceStep(3);
    $('#raceFeed').innerHTML = '';
    var lv0 = $('#raceStep3 .live');
    if (lv0) { lv0.classList.remove('done'); lv0.innerHTML = '<i></i>LIVE'; }
    RACE.running = true; RACE.done = 0; RACE.result = [];
    RACE.t0 = now(); RACE.last = now();
    RACE.debuffAt = now() + 1600;
    $('#raceStart').textContent = '출발! 🏁';
    $('#raceStart').disabled = true;
    sfx('go');
    raceFeedLine('🏁 ' + MAPS[RACE.map].emoji + ' ' + MAPS[RACE.map].name + ' — ' + RACE.entries.length + '명 출발!', 'buff');
    RACE.raf = requestAnimationFrame(raceLoop);
  }
  function raceSetup2Entries() {
    RACE.entries.forEach(function (e, i) {
      e.p = 0; e.v = 0.083 + Math.random() * 0.018;
      e.mod = 1; e.modUntil = 0; e.immUntil = 0;
      e.finT = 0; e.rankNow = i + 1; e.usedSwap = false;
      e.cd = 1.5 + Math.random() * 3;
    });
  }
  function alive() { return RACE.entries.filter(function (e) { return !e.finT; }); }
  function leaderOf(except) {
    var best = null;
    RACE.entries.forEach(function (e) { if (e !== except && !e.finT && (!best || e.p > best.p)) best = e; });
    return best;
  }
  function aheadOf(e) {
    var best = null;
    RACE.entries.forEach(function (o) { if (o !== e && !o.finT && o.p > e.p && (!best || o.p < best.p)) best = o; });
    return best;
  }
  function rankMap() {
    var arr = RACE.entries.slice().sort(function (a, b) {
      if (a.finT && b.finT) return a.finT - b.finT;
      if (a.finT) return -1;
      if (b.finT) return 1;
      return b.p - a.p;
    });
    var m = {};
    arr.forEach(function (e, i) { m[e.hid] = i + 1; });
    return { map: m, order: arr };
  }

  function slow(o, m, ms, text, color) {
    if (!o || o.finT) return;
    if (o.immUntil > now() || o.skill.k === 'shield') { bubble(o, '🛡️ 방어!', '#5dffa8'); return; }
    setMod(o, m, ms);
    if (text) { bubble(o, text, color || '#ff5a6e'); laneFX(o, 'debuff'); }
  }

  function useSkill(e, t) {
    var s = e.skill, n = RACE.entries.length, T = now();
    function ok(text, color) {
      bubble(e, text, color); laneFX(e, 'buff');
      raceFeedLine('🟡 <b>' + esc(e.label) + '</b> ' + text + ' <span style="opacity:.55">' + esc(s.n) + '</span>', 'buff');
    }
    switch (s.k) {
      case 'bolt': setMod(e, 2.1, 800); ok('⚡ 번개 폭주!', '#ffd83d'); break;
      case 'rocket': setMod(e, 3.0, 520); ok('🚀 한방 질주!', '#ffd83d'); break;
      case 'awaken': setMod(e, 1.9, 900); e.immUntil = T + 1800; ok('🍺 취권 각성!', '#ffd83d'); break;
      case 'rampage':
        setMod(e, 2.6, 700); ok('😤 폭주 본능!', '#ffd83d');
        setTimeout(function () { if (!e.finT) { setMod(e, 0.55, 800); bubble(e, '😮‍💨 탈진', '#ff5a6e'); } }, 780);
        break;
      case 'ninja': setMod(e, 1.5, 1000); e.immUntil = T + 2200; ok('🥷 은신 질주!', '#9b6bff'); break;
      case 'steady': e.p = clamp(e.p + 0.02, 0, 0.99); setMod(e, 1.25, 1500); ok('🐢 꾸준한 걸음', '#5dffa8'); break;
      case 'draft': {
        var a1 = aheadOf(e);
        if (!a1 || a1.p - e.p > 0.2) { e.cd = 0.9; return; }
        setMod(e, 2.0, 1000); ok('🌪️ 슬립스트림!', '#26e6d8'); break;
      }
      case 'magnet': { var ld = leaderOf(e); slow(ld, 0.45, 1400, '🧲 끌려간다'); ok('🧲 선두 견제!', '#ffd83d'); break; }
      case 'banana': { var ah = aheadOf(e); slow(ah, 0.28, 1200, '🍌 미끄덩'); ok('🍌 바나나 함정!', '#5dffa8'); break; }
      case 'warp': e.p = clamp(e.p + 0.05 + Math.random() * 0.1, 0, 0.99); ok('🌀 순간이동!', '#26e6d8'); break;
      case 'shield': setMod(e, 1.35, 900); ok('🛡️ 철벽 대시!', '#5dffa8'); break;
      case 'comeback':
        if ((e.rankNow || 1) > Math.ceil(n / 2)) { setMod(e, 2.2, 1100); ok('🔥 꼴찌의 반란!', '#ff9f43'); }
        else { e.cd = 1.2; return; }
        break;
      case 'steal': {
        var a2 = aheadOf(e);
        if (a2) slow(a2, 0.72, 1000, '🧛 빨려간다');
        setMod(e, 1.3, 1000); ok('🧛 속도 흡수!', '#d16bff'); break;
      }
      case 'freeze':
        RACE.entries.forEach(function (o) { if (o !== e) slow(o, 0.3, 800, '❄️ 얼음'); });
        ok('❄️ 얼음 정지!', '#7fd8ff'); break;
      case 'triple':
        setMod(e, 2.0, 450);
        setTimeout(function () { if (!e.finT) setMod(e, 2.0, 450); }, 320);
        setTimeout(function () { if (!e.finT) setMod(e, 2.0, 450); }, 640);
        ok('💥 3단 부스터!', '#8bd450'); break;
      case 'luck':
        if (Math.random() < 0.55) { e.p = clamp(e.p + 0.1 + Math.random() * 0.06, 0, 0.99); ok('🍀 행운 한방!', '#7dff9e'); }
        else { bubble(e, '🍀 꽝…', '#a094bf'); raceFeedLine('🟡 <b>' + esc(e.label) + '</b> 🍀 행운 꽝…', 'buff'); }
        break;
      case 'swap': {
        if (e.usedSwap) { e.cd = 1.4; return; }
        var ld2 = leaderOf(e);
        if (!ld2 || ld2.p - e.p < 0.08) { e.cd = 1.2; return; }
        e.usedSwap = true;
        var tmp = e.p; e.p = ld2.p; ld2.p = tmp;
        bubble(ld2, '🎭 자리 바꿈!', '#ff5ea8'); laneFX(ld2, 'debuff');
        ok('🔀 자리 바꾸기!', '#ff5ea8'); break;
      }
      case 'sleep':
        e.mod = 0.2; e.modUntil = T + 600; bubble(e, '😴 잠…', '#a9a4c9');
        setTimeout(function () { if (!e.finT) { setMod(e, 2.4, 900); bubble(e, '😳 기습!', '#ffd83d'); } }, 640);
        raceFeedLine('🟡 <b>' + esc(e.label) + '</b> 😴 잠깐 잠 — 곧 기습!', 'buff'); break;
      case 'sonic':
        RACE.entries.forEach(function (o) { if (o !== e && !o.finT) o.p = clamp(o.p + 0.02, 0, 1); });
        e.p = clamp(e.p + 0.06, 0, 0.99);
        ok('🎺 돌격 나팔!', '#ffc93c'); break;
    }
  }

  function applyEvent(e) {
    if (!e || e.finT) return;
    var T = now();
    if (e.immUntil > T || e.skill.k === 'shield') {
      if (e.skill.k === 'shield') { bubble(e, '🛡️ 방어!', '#5dffa8'); raceFeedLine('🟢 <b>' + esc(e.label) + '</b> 🛡️ 철벽 멘탈 — 방해 면역!', 'buff'); }
      return;
    }
    var pool = DEBUFFS.concat(MAPS[RACE.map].events);
    var d = pick(pool);
    e.mod = d.mod; e.modUntil = T + d.dur * 1000;
    if (d.back) e.p = clamp(e.p - d.back, 0, 1);
    bubble(e, d.n, d.color || '#ff5a6e');
    laneFX(e, d.good ? 'buff' : 'debuff');
    raceFeedLine((d.good ? '🟢 ' : '🔴 ') + '<b>' + esc(e.label) + '</b> ' + d.n, d.good ? 'buff' : 'debuff');
  }

  function raceLoop() {
    if (!RACE.running) return;
    var t = now();
    var dt = clamp((t - RACE.last) / 1000, 0, 0.06);
    RACE.last = t;
    var elapsed = (t - RACE.t0) / 1000;
    var rm = rankMap();

    RACE.entries.forEach(function (e) {
      e.rankNow = rm.map[e.hid];
      if (e.finT) return;
      var mod = 1;
      if (e.modUntil > t) mod = e.mod;
      if (e.skill.k === 'shield') mod *= 1.02;
      if (e.skill.k === 'comeback' && e.rankNow > Math.ceil(RACE.entries.length / 2)) mod *= 1.12;
      var lead = leaderOf(e);
      if (lead && lead.p - e.p > 0.2) mod *= 1.05;
      if (elapsed > 12) mod *= 1 + (elapsed - 12) * 0.12;
      e.p += e.v * mod * dt;
      if (e.p >= 1) {
        e.p = 1; e.finT = elapsed; RACE.done++;
        sfx('tick');
        raceFeedLine('🏁 <b>' + esc(e.label) + '</b> ' + RACE.done + '등으로 결승선!', 'buff');
      }
    });

    RACE.entries.forEach(function (e) {
      if (e.finT) return;
      e.cd -= dt;
      if (e.cd <= 0) {
        e.cd = 2.2 + Math.random() * 3.2;
        if (elapsed > 1.4 && Math.random() < 0.55) useSkill(e, elapsed);
      }
    });

    if (t > RACE.debuffAt) {
      RACE.debuffAt = t + 1300 + Math.random() * 1700;
      var pool = alive();
      if (pool.length) applyEvent(pick(pool));
    }

    rm = rankMap();
    RACE.entries.forEach(function (e) {
      if (!e.lane) return;
      e.lane.style.setProperty('--p', e.p.toFixed(4));
      var rk = rm.map[e.hid];
      e.posEl.textContent = rk;
      e.posEl.className = 'pos' + (rk === 1 ? ' m1' : rk === 2 ? ' m2' : rk === 3 ? ' m3' : '') +
        (!e.finT && rk === RACE.entries.length ? ' last' : '');
    });

    if (RACE.done >= RACE.entries.length || elapsed > 32) {
      RACE.entries.forEach(function (e) { if (!e.finT) { e.finT = elapsed + e.hid * 0.01; e.p = 1; RACE.done++; } });
      raceFinish();
      return;
    }
    RACE.raf = requestAnimationFrame(raceLoop);
  }

  function raceFinish() {
    RACE.running = false;
    cancelAnimationFrame(RACE.raf);
    $('#raceStart').textContent = '출발! 🏁';
    $('#raceStart').disabled = false;
    var ar = $('#raceAgainRow'); if (ar) ar.hidden = false;
    sfx('win');
    var lv = $('#raceStep3 .live');
    if (lv) { lv.classList.add('done'); lv.innerHTML = 'FINISH'; }
    var order = RACE.entries.slice().sort(function (a, b) { return a.finT - b.finT; });
    RACE.result = order;
    var html = '<h3 class="rankh">🏁 최종 순위 · ' + MAPS[RACE.map].emoji + ' ' + MAPS[RACE.map].name + '</h3><ol class="rlist">';
    order.forEach(function (e, i) {
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1) + '.';
      var cls = i === 0 ? 'first' : (i === order.length - 1 ? 'last' : '');
      html += '<li class="' + cls + '"><span class="rk">' + medal + '</span>' +
        '<span>' + esc(e.label) + ' <span style="font-size:10px;color:var(--dim)">' + esc(e.sub) + ' · ' + esc(e.skill.n) + '</span></span>' +
        '<span class="own">' + (i === order.length - 1 ? '😵 꼴찌' : '') + '</span></li>';
    });
    html += '</ol>';
    html += '<div class="btnrow"><button class="btn fail" data-pay="last">😵 꼴찌 원샷 · 🍺+1</button>' +
      '<button class="btn" data-pay="bottom">하위 3명 · 🍺+1</button></div>';
    html += '<button class="btn plain wide" data-pay="all">1등 빼고 전원 · 🍺+1</button>';
    html += '<button class="btn plain wide js-gorate" type="button">⭐ 오늘 술게임 어땠나요?</button>';
    var box = $('#raceResult');
    box.innerHTML = html;
    box.hidden = false;
    box.querySelector('[data-pay="last"]').onclick = function () { pay('last'); };
    box.querySelector('[data-pay="bottom"]').onclick = function () { pay('bottom'); };
    box.querySelector('[data-pay="all"]').onclick = function () { pay('all'); };
    raceFeedLine('🏁 전원 결승선 통과! 순위대로 정산하세요', 'buff');
  }
  function pay(kind) {
    var order = RACE.result, ids = [];
    function push(e) { if (e && e.ownerId && ids.indexOf(e.ownerId) < 0) ids.push(e.ownerId); }
    if (kind === 'last') push(order[order.length - 1]);
    else if (kind === 'bottom') order.slice(-3).forEach(push);
    else order.slice(0, -1).forEach(push);
    if (!ids.length) { toast('탑승자가 없어요 — 위에서 캐릭터를 골라 주세요'); return; }
    award(ids, 1, kind === 'last' ? '꼴찌 원샷' : kind === 'bottom' ? '하위 3명' : '1등 제외');
  }

  /* ============================= 8. 미션 젠가 ============================= */
  var JG = { levels: 12, per: 3, pulls: 0, strain: 0, limit: 0, collapsed: false, busy: false, deck: new Deck(DATA.missions), total: 0 };

  function jgBuild() {
    JG.pulls = 0; JG.strain = 0; JG.collapsed = false; JG.busy = false;
    JG.limit = 4 + rnd(6);
    var t = $('#jgTower');
    t.className = 'tower';
    t.style.setProperty('--tilt', '0');
    t.innerHTML = '';
    var n = 0;
    for (var L = 0; L < JG.levels; L++) {
      var lvl = document.createElement('div');
      lvl.className = 'lvl';
      for (var i = 0; i < JG.per; i++) {
        var b = document.createElement('button');
        b.className = 'blk'; b.type = 'button';
        b.setAttribute('aria-label', '젠가 블록');
        b.addEventListener('click', jgPull);
        lvl.appendChild(b); n++;
      }
      t.appendChild(lvl);
    }
    JG.total = n;
    $('#jgLeft').textContent = n;
    $('#jgPulls').textContent = '0';
    $('#jgFill').style.width = '0%';
    $('#jgPct').textContent = '0%';
    $('#jgMsg').innerHTML = '';
    $('#jgReset').textContent = '새 탑 쌓기';
  }

  function jgPull(ev) {
    if (JG.busy || JG.collapsed) return;
    var b = ev.currentTarget;
    if (b.classList.contains('gone')) return;
    JG.busy = true;
    b.classList.add('out');
    setTimeout(function () { b.classList.add('gone'); }, 300);
    JG.pulls++;
    JG.strain = Math.min(100, JG.strain + 7 + rnd(9));
    var tower = $('#jgTower');
    tower.style.setProperty('--tilt', Math.min(6.5, JG.strain * 0.085).toFixed(2));
    tower.classList.remove('wob'); void tower.offsetWidth; tower.classList.add('wob');
    $('#jgFill').style.width = JG.strain + '%';
    $('#jgPct').textContent = Math.round(JG.strain) + '%';
    $('#jgPulls').textContent = JG.pulls;
    $('#jgLeft').textContent = Math.max(0, JG.total - JG.pulls);
    sfx('click');

    var willFall = JG.pulls >= JG.limit ? Math.random() < 0.92 : (JG.pulls >= JG.limit - 1 && Math.random() < 0.22);
    if (willFall) { jgCollapse(); return; }

    jgMission();
    nextTurn();
    setTimeout(function () { JG.busy = false; }, 340);
  }

  function jgMission() {
    var m = JG.deck.next();
    var box = $('#jgMsg');
    box.innerHTML = '<div class="mission"><span class="mh">🎯 미션 · 남은 미션 ' + JG.deck.left() + '개</span>' +
      '<span class="mt">' + esc(m.t) + '</span></div>';
    if (m.all) {
      var btn = document.createElement('button');
      btn.className = 'btn wide';
      btn.textContent = '🍺 다 같이 +1잔';
      btn.onclick = function () { award(roster.map(function (p) { return p.id; }), 1, '다 같이 원샷'); };
      box.appendChild(btn);
    }
  }

  function jgCollapse() {
    JG.collapsed = true; JG.busy = true;
    var tower = $('#jgTower');
    tower.classList.add('fall');
    $$('.blk', tower).forEach(function (b, i) {
      setTimeout(function () {
        b.style.setProperty('--dx', (rnd(130) - 55) + 'px');
        b.style.setProperty('--dy', (45 + rnd(80)) + 'px');
        b.style.setProperty('--dr', (rnd(140) - 70) + 'deg');
        b.classList.add('collapsing');
      }, i * 14);
    });
    flash(true); sfx('boom'); buzz([100, 60, 180]);
    var p = curTurn();
    award(p.id, 1, '탑 붕괴');
    $('#jgMsg').innerHTML = '<div class="mission boom"><span class="mh">💥 탑 붕괴!</span>' +
      '<span class="mt">무너뜨린 사람은 <b style="color:#fff">' + esc(p.name) + '</b> — 🍺 +1잔!</span></div>' +
      '<button class="btn plain wide js-gorate" type="button">⭐ 오늘 술게임 어땠나요?</button>';
    $('#jgReset').textContent = '새 탑 쌓기';
  }

  function rosterFromTurn() {
    var i = -1;
    roster.forEach(function (p, k) { if (p.id === turn) i = k; });
    if (i < 0) i = 0;
    var ids = roster.map(function (p) { return p.id; });
    return ids.slice(i).concat(ids.slice(0, i));
  }

  /* ============================= 9. 조커 ============================= */
  var JK = { phase: 'idle', roles: {}, order: [], idx: 0, seen: {}, vote: null, left: 0, lim: 60, iv: 0 };

  function jkRoleOf(id) { return JK.roles[id] || 'citizen'; }
  function jkPeopleRoles() {
    var joker = null, king = null;
    JK.order.forEach(function (id) { if (jkRoleOf(id) === 'joker') joker = id; if (jkRoleOf(id) === 'king') king = id; });
    return { joker: joker, king: king };
  }
  function jkNeighbors(kingId) {
    var n = JK.order.length, i = JK.order.indexOf(kingId);
    if (i < 0 || n < 3) return [];
    return [JK.order[(i - 1 + n) % n], JK.order[(i + 1) % n]];
  }

  function jkDeal() {
    JK.order = rosterFromTurn();
    setTurn(JK.order[0]);
    JK.roles = {};
    JK.order.forEach(function (id) { JK.roles[id] = 'citizen'; });
    var joker = pick(JK.order);
    JK.roles[joker] = 'joker';
    if (JK.order.length >= 3) {
      var rest = JK.order.filter(function (id) { return id !== joker; });
      JK.roles[pick(rest)] = 'king';
    }
    JK.idx = 0; JK.seen = {}; JK.vote = null; JK.left = 0;
    JK.pair = pick(DATA.secrets);
    clearInterval(JK.iv);
    JK.phase = 'peek';
    track('game_play', { game_id: 'joker_round', players: JK.order.length });
    jkRender(); sfx('go');
  }

  function jkRender() {
    var st = $('#jkStage');
    if (!st) return;
    if (JK.phase === 'idle') {
      st.innerHTML = '<div class="jk-hand"><div class="jk-card"><span class="face">🍻<small>카드 ' + roster.length + '장</small></span></div>' +
        '<p class="jk-who">참가자 <b>' + roster.length + '명</b>' + (roster.length >= 3 ? ' <span>🃏1 + 👑K1 + 😇' + (roster.length - 2) + '</span>' : ' <span>🃏1 + 😇1</span>') + '</p></div>' +
        '<button class="btn primary wide" id="jkDealBtn">카드 나누어 주기</button>';
      $('#jkDealBtn').onclick = jkDeal;
      return;
    }
    if (JK.phase === 'peek') {
      var pid = JK.order[JK.idx], p = byId(pid);
      var chips = JK.order.map(function (id, i) {
        var cls = 'jk-mini' + (JK.seen[id] ? ' done' : '') + (i === JK.idx ? ' now' : '');
        return '<div class="' + cls + '">' + (JK.seen[id] ? '✓' : '?') + '<small>' + esc(pname(id)) + '</small></div>';
      }).join('');
      st.innerHTML = '<div class="jk-hand">' +
        '<p class="jk-who">차례 <b>' + esc(p.name) + '</b> <span>' + (JK.idx + 1) + '/' + JK.order.length + ' 확인</span></p>' +
        '<p class="jk-cat">[' + esc(JK.pair.cat) + '] 제시어 · K인 사람은 끝까지 비밀!</p>' +
        '<div class="jk-card" id="jkCard"><span class="face">🍻<small>아무도 안 볼 때 확인</small></span></div>' +
        '<div class="jk-hand-row">' + chips + '</div></div>' +
        '<div class="jk-act" id="jkAct"><button class="btn primary wide" id="jkPeek">내 카드 몰래 확인</button></div>';
      $('#jkPeek').onclick = jkPeek;
      $('#jkCard').onclick = jkPeek;
      updateTurnLabels();
      return;
    }
    if (JK.phase === 'talk') {
      st.innerHTML = '<p class="jk-cat">[' + esc(JK.pair.cat) + '] 내 제시어를 돌아가며 한 마디로 설명해요</p>' +
        '<p class="jk-talk">전원 확인 완료! 서로 눈치 보세요 👀<br>누가 조커 같아요?</p>' +
        '<div class="ring big" id="jkRing" style="--p:1"><span class="rn" id="jkNum">1:00</span></div>' +
        '<div class="seg mini" id="jkDur"><button data-s="30">30초</button><button class="on" data-s="60">60초</button><button data-s="0">무제한</button></div>' +
        '<div class="btnrow"><button class="btn primary" id="jkTimer">타이머 시작</button>' +
        '<button class="btn fail" id="jkReveal" disabled>정체 공개!</button></div>' +
        '<p class="who-h">조커라고 생각하는 사람 1명을 지목하세요</p><div class="who" id="jkWho"></div>';
      var who = $('#jkWho');
      roster.forEach(function (pl) {
        var b = document.createElement('button');
        b.className = 'whobtn'; b.type = 'button'; b.textContent = pl.name;
        b.onclick = function () {
          JK.vote = pl.id;
          $$('#jkWho .whobtn').forEach(function (x) { x.style.outline = ''; });
          b.style.outline = '2px solid var(--yellow)'; b.style.background = 'rgba(255,216,61,.2)';
          $('#jkReveal').disabled = false;
          sfx('click');
        };
        who.appendChild(b);
      });
      $$('#jkDur button').forEach(function (b) {
        b.onclick = function () {
          JK.lim = +b.getAttribute('data-s');
          JK.left = JK.lim;
          $$('#jkDur button').forEach(function (x) { x.classList.toggle('on', x === b); });
          clearInterval(JK.iv);
          $('#jkNum').textContent = JK.lim ? clock(JK.left) : '∞';
          $('#jkRing').style.setProperty('--p', '1');
          $('#jkTimer').textContent = '타이머 시작';
        };
      });
      $('#jkTimer').onclick = jkTimer;
      $('#jkReveal').onclick = jkReveal;
      return;
    }
    if (JK.phase === 'reveal') jkRevealRender();
  }

  function clock(s) { var m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }

  function jkPeek() {
    var pid = JK.order[JK.idx], role = jkRoleOf(pid);
    var word = role === 'joker' ? JK.pair.b : JK.pair.a;
    var card = $('#jkCard');
    if (!card) return;
    card.className = 'jk-card open flip' + (role === 'joker' ? ' joker' : role === 'king' ? ' king' : '');
    card.innerHTML = '<span class="face">' + (role === 'joker' ? '🃏' : role === 'king' ? '👑' : '😇') +
      '<small>' + (role === 'joker' ? '조커 (범인)' : role === 'king' ? 'K (킹)' : '선량한 시민') + '</small>' +
      '<b class="word">' + esc(word) + '</b>' +
      (role === 'king' ? '<em class="warn">K임을 밝히면 벌주!</em>' : '') + '</span>';
    sfx('card');   /* 역할(조커/시민/K)과 무관하게 동일한 소리 */
    $('#jkAct').innerHTML = '<button class="btn ok wide" id="jkHide">확인 완료 (가리기)</button>';
    $('#jkHide').onclick = jkHide;
  }

  function jkHide() {
    JK.seen[JK.order[JK.idx]] = 1;
    JK.idx++;
    if (JK.idx >= JK.order.length) {
      JK.phase = 'talk'; JK.left = JK.lim;
      jkRender(); sfx('go');
      return;
    }
    jkRender(); sfx('click');
  }

  function jkTimer() {
    if (!JK.lim) { $('#jkNum').textContent = '∞'; return; }
    if (JK.left <= 0) JK.left = JK.lim;
    clearInterval(JK.iv);
    $('#jkTimer').textContent = '일시정지';
    JK.iv = setInterval(function () {
      JK.left = Math.max(0, JK.left - 1);
      var el = $('#jkNum'); if (!el) { clearInterval(JK.iv); return; }
      el.textContent = clock(JK.left);
      $('#jkRing').style.setProperty('--p', (JK.left / JK.lim).toFixed(3));
      if (JK.left <= 5 && JK.left > 0) sfx('tick');
      if (JK.left <= 0) { clearInterval(JK.iv); sfx('fail'); $('#jkTimer').textContent = '타이머 시작'; }
    }, 1000);
  }

  function jkReveal() {
    if (!JK.vote) return;
    clearInterval(JK.iv);
    var r = jkPeopleRoles();
    var voted = JK.vote;
    var ids = [], outcome, head, icon, txt;
    if (voted === r.joker) {
      ids = [r.joker]; icon = '🃏'; head = '조커 검거 성공!';
      txt = '지목대로 <b class="hl">' + esc(pname(r.joker)) + '</b>가 조커! 혼자 🍺 +1잔.';
      outcome = 'caught';
    } else if (r.king && voted === r.king) {
      ids = []; icon = '👑'; head = '함정 발동! K를 지목했다';
      txt = '<b class="hl">' + esc(pname(r.king)) + '</b>는 K — 본인은 안 마시고, K가 마실 사람을 직접 지목!';
      outcome = 'trap';
      JK.picks = []; JK.settled = false;
    } else {
      ids = JK.order.filter(function (id) { return id !== r.joker; });
      icon = '😇'; head = '조커 생존!';
      txt = '지목한 사람은 시민… 진짜 조커는 <b class="hl">' + esc(pname(r.joker)) + '</b>. ' +
        '조커 빼고 <b class="hl">' + ids.length + '명</b>이 🍺 +1잔씩.';
      outcome = 'missed';
    }
    JK.outcome = outcome; JK.phase = 'reveal';
    if (ids.length) award(ids, 1, outcome === 'caught' ? '조커 검거' : '조커 생략');
    if (outcome === 'caught' || outcome === 'missed') JK.settled = true;
    sfx(outcome === 'caught' ? 'win' : outcome === 'trap' ? 'fail' : 'boom');
    jkRender();
  }

  function jkRevealRender() {
    var st = $('#jkStage');
    var r = jkPeopleRoles();
    var nb = r.king ? jkNeighbors(r.king) : [];
    var need = Math.min(2, roster.length - 1) < 1 ? 1 : Math.min(2, roster.length - 1);
    var icon = JK.outcome === 'caught' ? '🃏' : JK.outcome === 'trap' ? '👑' : '😇';
    var head = JK.outcome === 'caught' ? '조커 검거 성공!' : JK.outcome === 'trap' ? '함정 발동! K를 지목했다' : '조커 생존!';
    var txt;
    if (JK.outcome === 'caught') txt = '<b class="hl">' + esc(pname(r.joker)) + '</b> 혼자 🍺 +1잔!';
    else if (JK.outcome === 'trap') {
      if (JK.settled && JK.picks && JK.picks.length) {
        txt = 'K의 반격! <b class="hl">' + JK.picks.map(function (id) { return esc(pname(id)); }).join(' · ') + '</b>가 🍺 +1잔씩 마셔요.';
      } else {
        txt = '<b class="hl">' + esc(pname(r.king)) + '</b>는 K — 본인은 안 마시고, 마실 사람을 직접 지목해요.';
      }
    } else txt = '진짜 조커는 <b class="hl">' + esc(pname(r.joker)) + '</b> — 조커 빼고 전원 🍺 +1잔!';

    var chips = JK.order.map(function (id) {
      var rs = jkRoleOf(id);
      var cls = 'jk-role' + (rs === 'joker' ? ' joker' : rs === 'king' ? ' king' : '');
      var picked = JK.picks && JK.picks.indexOf(id) >= 0;
      if (picked) cls += ' edge';
      var tag = picked ? '<small>벌주</small>' : '';
      return '<span class="' + cls + '">' + (rs === 'joker' ? '🃏 ' : rs === 'king' ? '👑 ' : '😇 ') + esc(pname(id)) + tag + '</span>';
    }).join('');

    var picker = '';
    if (JK.outcome === 'trap' && !JK.settled) {
      picker = '<p class="who-h">👑 K의 반격! 벌주 마실 <b>' + need + '명</b>을 K가 직접 지목하세요</p>' +
        '<div class="who" id="jkPick"></div>' +
        '<button class="btn primary wide" id="jkSettle" disabled>🍺 ' + need + '명에게 +1잔</button>';
    }

    st.innerHTML = '<div class="jk-res"><div class="big">' + icon + '</div>' +
      '<h3>' + head + '</h3><p>' + txt + '</p>' +
      '<p class="jk-words">시민·K 제시어 <b>' + esc(JK.pair.a) + '</b> · 조커 제시어 <b>' + esc(JK.pair.b) + '</b></p>' +
      '<div class="jk-roles">' + chips + '</div>' + picker +
      '<div class="btnrow"><button class="btn primary" id="jkAgain">다시 나누기</button>' +
      '<button class="btn plain" id="jkBoard">벌주판</button></div></div>';
    $('#jkAgain').onclick = jkDeal;
    $('#jkBoard').onclick = openBoard;

    if (picker) {
      var box = $('#jkPick'), settle = $('#jkSettle');
      JK.picks = [];
      roster.forEach(function (pl) {
        var b = document.createElement('button');
        b.className = 'whobtn'; b.type = 'button'; b.textContent = pl.name;
        if (r.king === pl.id) { b.disabled = true; b.style.opacity = '.35'; b.title = 'K는 안 마셔요'; }
        b.onclick = function () {
          if (r.king === pl.id) return;
          var i = JK.picks.indexOf(pl.id);
          if (i >= 0) { JK.picks.splice(i, 1); b.style.outline = ''; }
          else {
            if (JK.picks.length >= need) { toast(need + '명까지만 고를 수 있어요'); return; }
            JK.picks.push(pl.id); b.style.outline = '2px solid var(--yellow)';
          }
          b.style.background = JK.picks.indexOf(pl.id) >= 0 ? 'rgba(255,216,61,.2)' : '';
          settle.disabled = JK.picks.length !== need;
          sfx('click');
        };
        box.appendChild(b);
      });
      settle.onclick = function () {
        if (JK.picks.length !== need) return;
        JK.settled = true;
        award(JK.picks.slice(), 1, 'K의 반격');
        jkRevealRender();
      };
    }
  }

  /* ============================= 별점 · 후기 ============================= */
  var FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSe92RZYUwNkQKtR25dh3NlZhuLqhcN7mDllv82dKnJD_lHKhg/viewform'; /* 별점·후기 구글 폼 */
  var RATE = { v: Number(read(K.rating, 0)) || 0 };
  var THANKS = ['', '😅 아쉬웠다면 알려주세요', '🙂 다음 판은 더 재밌게!', '👌 꽤 즐거웠죠?', '😄 최고였어요!', '🤩 오늘 밤 최고의 한 판!'];

  function paintStars() {
    $$('#stars button').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-v')) <= RATE.v);
    });
  }
  function loadReviews() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('napd.review.') === 0) {
          var v = read(k, null);
          if (v && v.t) out.push(v);
        }
      }
    } catch (e) { }
    return out.slice(-6).reverse();
  }
  function renderReviews() {
    var ul = $('#reviewList'); if (!ul) return;
    ul.innerHTML = '';
    loadReviews().forEach(function (r) {
      var li = document.createElement('li');
      li.innerHTML = '<b>★' + (r.r || '-') + '</b>' + esc(r.t);
      ul.appendChild(li);
    });
  }
  function initRate() {
    $$('#stars button').forEach(function (b) {
      b.addEventListener('click', function () {
        RATE.v = Number(b.getAttribute('data-v'));
        write(K.rating, RATE.v);
        paintStars();
        $('#rateDone').hidden = false;
        $('#rThanks').textContent = THANKS[RATE.v] || '고마워요!';
        track('game_rating', { rating: RATE.v, game_id: activeGame });
        sfx('ok'); renderReviews();
      });
    });
    $('#writeReview').addEventListener('click', function () {
      $('#reviewBox').hidden = !$('#reviewBox').hidden;
      if (!$('#reviewBox').hidden) $('#reviewText').focus();
    });
    $('#saveReview').addEventListener('click', function () {
      var t = $('#reviewText').value.trim();
      if (!t) { toast('한줄만 적어 주세요'); return; }
      write('napd.review.' + Date.now(), { r: RATE.v, t: t });
      $('#reviewText').value = ''; $('#reviewBox').hidden = true;
      toast('후기 저장! 고마워요 🍻'); sfx('ok'); renderReviews();
    });
    if (FORM_URL) { var a = $('#formLink'); a.href = FORM_URL; a.hidden = false; }
    paintStars();
    if (RATE.v) { $('#rateDone').hidden = false; $('#rThanks').textContent = THANKS[RATE.v] || '고마워요!'; }
    renderReviews();
  }


  /* ============================= 11. 왕게임 ============================= */
  var KG = { phase: 'idle', mode: 'cup', order: [], roles: [], drawn: {}, used: {}, idx: 0, pulled: null, cmd: null, cmdNums: [], settled: false };

  function kgShuffleRoles(n) {
    var arr = [];
    for (var i = 1; i < n; i++) arr.push(String(i));
    arr.push('K');
    return shuffle(arr);
  }
  function kgNumLabel(v) { return v === 'K' ? '👑 왕' : v + '번'; }

  function kgDeal() {
    var n = roster.length;
    KG.order = rosterFromTurn();
    setTurn(KG.order[0]);
    KG.roles = kgShuffleRoles(n);
    KG.drawn = {}; KG.used = {}; KG.idx = 0; KG.pulled = null; KG.cmd = null; KG.cmdNums = []; KG.settled = false;
    KG.phase = 'idle';
    track('game_play', { game_id: 'king_round', players: n });
    kgRender();
  }

  function kgCupHTML(active) {
    var n = roster.length, sticks = '';
    for (var i = 0; i < n; i++) {
      if (KG.used[i]) continue;
      var pulledCls = (KG.pulled === i) ? ' pulled' : '';
      var left = 24 + (i * (182 / Math.max(1, n - 1)));
      var rot = ((i % 3) - 1) * 4;
      sticks += '<button class="kgstick' + pulledCls + '" type="button" data-stick="' + i + '"' +
        ' style="left:' + left.toFixed(0) + 'px;transform:rotate(' + rot + 'deg)"' +
        (active ? '' : ' disabled') + ' aria-label="제비 막대 ' + (i + 1) + '"></button>';
    }
    return '<div class="kgcupwrap"><div class="kgcup' + (KG.phase === 'shake' ? ' shake' : '') + '" id="kgCup">' +
      '<div class="kgsticks" id="kgSticks">' + sticks + '</div>' +
      '<div class="kgcupbody"><span class="kgcuplbl">제비뽑기</span></div></div></div>';
  }

  function kgCardsHTML(active) {
    var n = roster.length, out = '';
    for (var i = 0; i < n; i++) {
      var used = !!KG.used[i];
      out += '<button class="kgcard' + (used ? ' done' : '') + '" type="button" data-card="' + i + '"' +
        (active && !used ? '' : ' disabled') + ' aria-label="카드 ' + (i + 1) + '">' +
        (used ? '✓' : '🍻') + '</button>';
    }
    return '<div class="kgcards" id="kgCards">' + out + '</div>';
  }

  function kgDrawnChips() {
    var out = '';
    KG.order.forEach(function (pid) {
      var v = KG.drawn[pid];
      if (v === undefined) return;
      out += '<span class="kg-dchip' + (v === 'K' ? ' king' : '') + '">' + esc(pname(pid)) + ' · ' + kgNumLabel(v) + '</span>';
    });
    return out ? '<div class="kg-drawn">' + out + '</div>' : '';
  }

  function kgRender() {
    var st = $('#kgStage');
    if (!st) return;
    var n = roster.length;

    if (KG.phase === 'idle') {
      st.innerHTML = '<div class="kg-king"><p class="jk-who">참가자 <b>' + n + '명</b> <span>👑 왕 1 + 번호 ' + (n - 1) + '개</span></p></div>' +
        '<div class="seg" id="kgMode"><button type="button" class="' + (KG.mode === 'cup' ? 'on' : '') + '" data-m="cup">🥢 제비뽑기 통</button>' +
        '<button type="button" class="' + (KG.mode === 'card' ? 'on' : '') + '" data-m="card">🃏 카드 셔플</button></div>' +
        (KG.mode === 'cup' ? kgCupHTML(false) : kgCardsHTML(false)) +
        '<button class="btn primary wide" id="kgShakeBtn">' + (KG.mode === 'cup' ? '🪵 통 흔들기!' : '🃏 카드 섞기!') + '</button>' +
        '<p class="tiny">' + (KG.mode === 'cup' ? '통을 흔든 뒤, 한 명씩 막대를 뽑아요' : '카드를 섞은 뒤, 한 명씩 한 장씩 뒤집어요') + '</p>';
      $('#kgShakeBtn').onclick = kgShake;
      $$('#kgMode button').forEach(function (b) {
        b.onclick = function () { KG.mode = b.getAttribute('data-m'); sfx('click'); kgRender(); };
      });
      return;
    }

    if (KG.phase === 'shake') {
      st.innerHTML = '<div class="kg-king"><p class="jk-who">' + (KG.mode === 'cup' ? '통을 흔드는 중…' : '카드를 섞는 중…') + '</p></div>' +
        (KG.mode === 'cup' ? kgCupHTML(true) : kgCardsHTML(false).replace('class="kgcards"', 'class="kgcards shuffling"'));
      return;
    }

    if (KG.phase === 'draw') {
      var pid = KG.order[KG.idx], p = byId(pid);
      if (KG.pulled !== null) {
        var role = KG.roles[KG.pulled];
        st.innerHTML = '<div class="jk-hand">' +
          '<p class="jk-who">차례 <b>' + esc(p.name) + '</b> <span>' + (KG.idx + 1) + '/' + n + ' 뽑기</span></p>' +
          '<div class="jk-card open flip' + (role === 'K' ? ' king' : '') + '"><span class="face">' +
          (role === 'K' ? '👑' : '🎟️') + '<small>' + (role === 'K' ? 'KING · 왕' : '비밀 번호') + '</small>' +
          '<b class="word">' + (role === 'K' ? '왕' : role + '번') + '</b></span></div>' +
          '</div>' +
          '<div class="jk-act"><button class="btn ok wide" id="kgHide">확인 완료 (덮기)</button></div>';
        $('#kgHide').onclick = kgHide;
        return;
      }
      st.innerHTML = '<div class="kg-king"><p class="jk-who">차례 <b>' + esc(p.name) + '</b> <span>' + (KG.idx + 1) + '/' + n + ' 뽑기</span></p>' +
        '<p class="tiny" style="margin:0">' + (KG.mode === 'cup' ? '막대 하나를 골라 뽑아 올려요' : '카드 한 장을 골라 뒤집어요') + '</p></div>' +
        (KG.mode === 'cup' ? kgCupHTML(true) : kgCardsHTML(true)) + kgDrawnChips() +
        '<button class="btn ghost wide" id="kgReshake">' + (KG.mode === 'cup' ? '🪵 다시 흔들기' : '🃏 다시 섞기') + '</button>';
      $$('#kgSticks .kgstick').forEach(function (b) {
        b.onclick = function () { kgPull(+b.getAttribute('data-stick')); };
      });
      $$('#kgCards .kgcard').forEach(function (b) {
        b.onclick = function () { kgPull(+b.getAttribute('data-card')); };
      });
      $('#kgReshake').onclick = kgShake;
      updateTurnLabels();
      return;
    }

    if (KG.phase === 'command') {
      var nums = '';
      for (var i = 1; i < n; i++) nums += '<button class="kgnum" type="button" data-num="' + i + '">' + i + '번 +1</button>';
      st.innerHTML = '<div class="jk-res" style="padding-top:0"><div class="big">👑</div>' +
        '<h3>왕의 명령 타임</h3><p>왕이 번호를 불러요 — 복종은 필수!</p></div>' +
        (KG.cmd ? '<div class="kg-cmd"><span class="lb">👑 왕의 명령</span>' + esc(KG.cmd) + '</div>' : '') +
        (KG.cmd ? '<button class="btn fail wide" id="kgCmdPay">🍺 ' + KG.cmdNums.join('·') + '번 +1잔 정산</button>' : '') +
        '<button class="btn primary wide" id="kgDraw">🎲 랜덤 왕명령 뽑기</button>' +
        '<p class="who-h">번호를 직접 불러도 돼요 — 누르면 바로 +1잔</p>' +
        '<div class="kgnums">' + nums + '</div>' +
        '<button class="btn wide" id="kgOpen">👀 번호 전체 공개!</button>';
      $('#kgDraw').onclick = kgCommand;
      $('#kgOpen').onclick = function () { KG.phase = 'reveal'; kgRender(); sfx('go'); };
      if (KG.cmd) {
        $('#kgCmdPay').onclick = function () {
          var ids = KG.cmdNums.map(function (num) { return kgPidOfNum(String(num)); }).filter(Boolean);
          if (ids.length) award(ids, 1, '왕의 명령'); else toast('해당 번호 참가자를 찾지 못했어요');
        };
      }
      $$('#kgStage .kgnum').forEach(function (b) {
        b.onclick = function () {
          var num = b.getAttribute('data-num');
          var pid = kgPidOfNum(num);
          if (pid) award([pid], 1, num + '번 지목');
        };
      });
      return;
    }

    if (KG.phase === 'reveal') {
      var chips = KG.order.map(function (id) {
        var v = KG.drawn[id];
        var isKing = v === 'K';
        return '<span class="kg-role' + (isKing ? ' king' : '') + '">' + esc(pname(id)) + ' · ' + kgNumLabel(v) + '</span>';
      }).join('');
      st.innerHTML = '<div class="jk-res"><div class="big">👀</div><h3>번호 전체 공개!</h3>' +
        '<p>이제 다 같이 짠 — 왕은 누구였을까요?</p>' +
        '<div class="jk-roles">' + chips + '</div>' +
        '<div class="btnrow"><button class="btn primary" id="kgAgain">다시 뽑기</button>' +
        '<button class="btn plain" id="kgBoard">벌주판</button></div></div>';
      $('#kgAgain').onclick = kgDeal;
      $('#kgBoard').onclick = openBoard;
      return;
    }
  }

  function kgPidOfNum(num) {
    for (var i = 0; i < KG.order.length; i++) {
      if (KG.drawn[KG.order[i]] === String(num)) return KG.order[i];
    }
    return null;
  }

  function kgShake() {
    var n = roster.length;
    if (KG.phase === 'idle') {
      KG.order = rosterFromTurn();
      setTurn(KG.order[0]);
      KG.roles = kgShuffleRoles(n);
      KG.drawn = {}; KG.used = {}; KG.idx = 0; KG.pulled = null;
    }
    KG.phase = 'shake';
    kgRender();
    sfx('go');
    var t = 0, iv = setInterval(function () { sfx('tick'); if (++t > 7) clearInterval(iv); }, 260);
    setTimeout(function () {
      if (KG.phase === 'shake') { KG.phase = 'draw'; kgRender(); sfx('ok'); }
    }, KG.mode === 'cup' ? 2400 : 1900);
  }

  function kgPull(i) {
    if (KG.phase !== 'draw' || KG.pulled !== null) return;
    if (KG.used[i]) return;
    if (KG.drawn[KG.order[KG.idx]] !== undefined) return;
    KG.pulled = i;
    sfx('card');   /* 왕/번호 구분 없이 동일한 소리 */
    kgRender();
  }

  function kgHide() {
    var pid = KG.order[KG.idx];
    KG.drawn[pid] = KG.roles[KG.pulled];
    KG.used[KG.pulled] = 1;
    KG.pulled = null;
    KG.idx++;
    if (KG.idx >= KG.order.length) {
      KG.phase = 'command';
      kgRender(); sfx('go');
      toast('👑 왕의 명령 타임!');
      return;
    }
    kgRender();
    nextTurn();
  }

  function kgCommand() {
    var n = roster.length;
    var deck = KG.deck || (KG.deck = new Deck(DATA.kingCmds));
    var c = deck.next();
    var a = 1 + rnd(Math.max(1, n - 1));
    var b = a;
    var guard = 0;
    while (b === a && n > 2 && guard++ < 20) b = 1 + rnd(Math.max(1, n - 1));
    var txt = c.t.replace(/\{a\}/g, a).replace(/\{b\}/g, n > 2 ? b : a);
    KG.cmd = txt;
    KG.cmdNums = (n > 2 && c.n === '2') ? [a, b] : [a];
    sfx('win');
    kgRender();
  }

  /* ============================= 14. 뭉치마블 ============================= */
  var MB_POS = (function () {
    var a = [], x, y;
    for (x = 6; x >= 1; x--) a.push([x, 6]);      /* 0~5  아래줄 (오른→왼) */
    for (y = 5; y >= 1; y--) a.push([1, y]);      /* 6~10 왼쪽줄 (아래→위) */
    for (x = 2; x <= 6; x++) a.push([x, 1]);      /* 11~15 윗줄 (왼→오) */
    for (y = 2; y <= 5; y++) a.push([6, y]);      /* 16~19 오른쪽줄 (위→아래) */
    return a;
  })();

  var MB_TILES = [
    { k: 'start', e: '🏁', n: '출발', act: 'all' },
    { k: 'key', e: '🔑', n: '열쇠', act: 'key' },
    { k: 'side', e: '🍻', n: '양옆', act: 'sides' },
    { k: 'all', e: '🍺', n: '다같이', act: 'all' },
    { k: 'pick', e: '🎯', n: '지목', act: 'pick' },
    { k: 'young', e: '🐣', n: '막내', act: 'youngest' },
    { k: 'pass', e: '🎫', n: '면제권', act: 'pass' },
    { k: 'rest', e: '🏝', n: '무인도', act: 'rest' },
    { k: 'key', e: '🔑', n: '열쇠', act: 'key' },
    { k: 'again', e: '🎲', n: '한번더', act: 'again' },
    { k: 'all', e: '🍺', n: '다같이', act: 'all' },
    { k: 'first', e: '👑', n: '첫째', act: 'first' },
    { k: 'side', e: '🍻', n: '양옆', act: 'sides' },
    { k: 'pick', e: '🎯', n: '지목', act: 'pick' },
    { k: 'key', e: '🔑', n: '열쇠', act: 'key' },
    { k: 'rest', e: '🏝', n: '무인도', act: 'rest' },
    { k: 'rand', e: '🎰', n: '랜덤', act: 'random' },
    { k: 'again', e: '🎲', n: '한번더', act: 'again' },
    { k: 'pass', e: '🎫', n: '면제권', act: 'pass' },
    { k: 'rand', e: '🎰', n: '랜덤', act: 'random' }
  ];

  var MB_KEYS = [
    { e: '🍺', n: '원샷 카드', d: '바로 한 잔!', act: 'self' },
    { e: '🎫', n: '면제권', d: '다음 벌칙 1회 면제', act: 'pass' },
    { e: '🎉', n: '건배 카드', d: '다 같이 한 잔', act: 'all' },
    { e: '😇', n: '통과 카드', d: '아무 일도 없어요', act: 'none' },
    { e: '🎲', n: '한 번 더', d: '주사위 한 번 더!', act: 'again' },
    { e: '🏝', n: '무인도 카드', d: '한 잔 마시고 1턴 쉼', act: 'rest' },
    { e: '🎯', n: '지목 카드', d: '원하는 사람 한 잔', act: 'pick' },
    { e: '💧', n: '물 타임', d: '물 한 잔 마시고 숨 고르기', act: 'none' },
    { e: '🔄', n: '출발 카드', d: '출발 칸으로 이동!', act: 'goto0' },
    { e: '🍀', n: '벌주 반납', d: '내 벌주 1잔 취소', act: 'refund' }
  ];

  var MB_RAND = [
    { e: '🍺', n: '랜덤 벌칙', d: '원샷! 한 잔', act: 'self' },
    { e: '🤝', n: '랜덤 벌칙', d: '옆 사람과 한 잔', act: 'sides' },
    { e: '🎯', n: '랜덤 벌칙', d: '지목 원샷 — 원하는 사람', act: 'pick' },
    { e: '🎉', n: '랜덤 벌칙', d: '다 같이 건배!', act: 'all' },
    { e: '💧', n: '랜덤 벌칙', d: '물 한 잔 마시고 쉬기', act: 'none' }
  ];

  var MB_COLORS = ['#ff5c9e', '#26e6d8', '#ffd83d', '#9b6bff', '#5dffa8', '#ff9b4a', '#7fd8ff', '#ff6b6b'];
  var MB = {
    order: [], idx: 0, pos: {}, pass: {}, skip: {}, dice: [1, 1],
    rolling: false, moving: false, again: 0, deck: null, gen: 0
  };

  var PIPS = {
    1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]],
    4: [[1, 1], [3, 1], [1, 3], [3, 3]], 5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]],
    6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]]
  };
  function dieHTML(n) {
    return (PIPS[n] || []).map(function (p) {
      return '<i style="grid-area:' + p[1] + '/' + p[0] + '"></i>';
    }).join('');
  }

  function mbCur() { return MB.order[MB.idx] || roster[0].id; }
  function mbFeed(txt) { var f = $('#mFeed'); if (f) f.textContent = txt; }

  function mbReset() {
    MB.order = rosterFromTurn();
    MB.idx = 0; MB.pos = {}; MB.pass = {}; MB.skip = {}; MB.again = 0;
    MB.rolling = false; MB.moving = false; MB.dice = [1, 1];
    MB.gen = (MB.gen || 0) + 1;
    MB.deck = new Deck(MB_KEYS);
    roster.forEach(function (p) { MB.pos[p.id] = 0; MB.pass[p.id] = 0; MB.skip[p.id] = 0; });
    mbBuild(); mbPaint();
    mbFeed('주사위를 굴려 20칸을 한 바퀴! 🍺');
  }

  function mbBuild() {
    var b = $('#mBoard'); if (!b) return;
    $$('.mtile', b).forEach(function (el) { el.parentNode.removeChild(el); });
    MB_TILES.forEach(function (t, i) {
      var p = MB_POS[i], d = document.createElement('div');
      d.className = 'mtile t-' + t.k;
      d.style.gridArea = p[1] + ' / ' + p[0];
      d.setAttribute('data-i', i);
      d.innerHTML = '<span class="ti">' + t.e + '</span><span class="tn">' + t.n + '</span>' +
        '<span class="tks" data-tok="' + i + '"></span>';
      b.appendChild(d);
    });
  }

  function mbPaint() {
    $$('#mBoard .tks').forEach(function (el) { el.innerHTML = ''; });
    var by = {};
    roster.forEach(function (p, i) {
      var k = MB.pos[p.id] || 0;
      (by[k] = by[k] || []).push({ p: p, i: i });
    });
    Object.keys(by).forEach(function (k) {
      var slot = $('.tks[data-tok="' + k + '"]');
      if (!slot) return;
      var arr = by[k];
      arr.slice(0, 3).forEach(function (o) {
        var s = document.createElement('span');
        s.className = 'tok' + (o.p.id === mbCur() ? ' now' : '');
        s.style.setProperty('--c', MB_COLORS[o.i % MB_COLORS.length]);
        s.title = o.p.name;
        slot.appendChild(s);
      });
      if (arr.length > 3) {
        var more = document.createElement('span');
        more.className = 'tokmore';
        more.textContent = '+' + (arr.length - 3);
        slot.appendChild(more);
      }
    });
    var c = byId(mbCur());
    var extra = MB.pass[mbCur()] ? ' · 🎫' + MB.pass[mbCur()] : '';
    $('#mTurn').textContent = '차례 ' + (c ? c.name : '') + extra;
    $('#mDie1').innerHTML = dieHTML(MB.dice[0]);
    $('#mDie2').innerHTML = dieHTML(MB.dice[1]);
    var lg = $('#mLegend');
    if (lg) {
      lg.innerHTML = '';
      roster.forEach(function (p, i) {
        var s2 = document.createElement('span');
        s2.className = 'mlg' + (p.id === mbCur() ? ' on' : '');
        s2.style.setProperty('--c', MB_COLORS[i % MB_COLORS.length]);
        s2.innerHTML = '<i></i>' + esc(p.name) + (MB.pass[p.id] ? ' 🎫' + MB.pass[p.id] : '') + (MB.skip[p.id] ? ' 🏝' : '');
        lg.appendChild(s2);
      });
    }
  }

  function mbRoll() {
    if (MB.rolling || MB.moving) return;
    MB.rolling = true;
    var gen = MB.gen;
    var d1 = $('#mDie1'), d2 = $('#mDie2');
    d1.classList.add('roll'); d2.classList.add('roll');
    var t = 0;
    var iv = setInterval(function () {
      if (gen !== MB.gen) { clearInterval(iv); return; }
      d1.innerHTML = dieHTML(1 + rnd(6));
      d2.innerHTML = dieHTML(1 + rnd(6));
      sfx('tick');
      if (++t > 9) {
        clearInterval(iv);
        var a = 1 + rnd(6), b = 1 + rnd(6);
        MB.dice = [a, b];
        d1.classList.remove('roll'); d2.classList.remove('roll');
        d1.classList.add('land'); d2.classList.add('land');
        setTimeout(function () { d1.classList.remove('land'); d2.classList.remove('land'); }, 430);
        d1.innerHTML = dieHTML(a); d2.innerHTML = dieHTML(b);
        sfx('go'); buzz(20);
        MB.rolling = false;
        mbMove(a + b, a === b);
      }
    }, 70);
  }

  function mbMove(steps, isDouble) {
    MB.moving = true;
    var pid = mbCur(), left = steps, gen = MB.gen;
    (function step() {
      if (gen !== MB.gen) { MB.moving = false; return; }
      if (left <= 0) { MB.moving = false; mbArrive(pid, isDouble); return; }
      MB.pos[pid] = ((MB.pos[pid] || 0) + 1) % 20;
      left--;
      mbPaint(); sfx('click'); buzz(6);
      setTimeout(step, 170);
    })();
  }

  function mbPassUse(ids) {
    var keep = [], used = [];
    [].concat(ids).forEach(function (id) {
      if (!id) return;
      if (MB.pass[id] > 0) { MB.pass[id]--; used.push(pname(id)); }
      else keep.push(id);
    });
    return { keep: keep, used: used };
  }
  function mbPay(ids, n, why) {
    var r = mbPassUse(ids);
    if (r.keep.length) award(r.keep, n, why);
    return r.used.length ? ' 🎫 ' + r.used.join('·') + ' 면제!' : '';
  }

  function mbSides(pid) {
    var n = MB.order.length, i = MB.order.indexOf(pid);
    if (n < 2) return [pid];
    var a = MB.order[(i - 1 + n) % n], b = MB.order[(i + 1) % n];
    return a === b ? [a] : [a, b];
  }

  function mbShowMission(o) {
    $('#mmIco').textContent = o.ico;
    $('#mmName').textContent = o.title;
    $('#mmDesc').innerHTML = o.desc;
    var pick = $('#mmPick'); pick.innerHTML = '';
    if (o.pick) {
      roster.forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'mmChip';
        b.textContent = p.name;
        b.onclick = function () {
          if (b.disabled) return;
          b.disabled = true;
          o.onPick(p.id);
        };
        pick.appendChild(b);
      });
    }
    $('#mMission').hidden = false;
    sfx('ok');
  }
  function mbCloseMission() {
    $('#mMission').hidden = true;
    mbNext();
  }

  function mbAct(act, pid, o) {
    /* 공통 처리 — 결과 문구 반환 */
    var note = '';
    switch (act) {
      case 'self': note = mbPay([pid], 1, '마블 벌칙'); o.desc = pname(pid) + ' 🍺 +1잔' + note; break;
      case 'all': note = mbPay(roster.map(function (p) { return p.id; }), 1, '다 같이 한 잔'); o.desc = '전원 🍺 +1잔' + note; break;
      case 'sides':
        var sd = mbSides(pid);
        note = mbPay(sd, 1, '양옆 한 잔');
        o.desc = sd.map(pname).join(' · ') + ' 🍺 +1잔' + note; break;
      case 'youngest':
        var yg = roster[roster.length - 1];
        note = mbPay([yg.id], 1, '막내 한 잔');
        o.desc = pname(yg.id) + ' 🍺 +1잔' + note; break;
      case 'first':
        var ft = roster[0];
        note = mbPay([ft.id], 1, '첫째 한 잔');
        o.desc = pname(ft.id) + ' 🍺 +1잔' + note; break;
      case 'pass':
        MB.pass[pid] = (MB.pass[pid] || 0) + 1;
        o.desc = pname(pid) + ' 면제권 🎫 획득 — 다음 벌칙 1회 패스!'; break;
      case 'rest':
        MB.skip[pid] = 1;
        note = mbPay([pid], 1, '무인도');
        o.desc = '한 잔 마시고 🏝 다음 턴은 쉽니다' + note; break;
      case 'again':
        MB.again = 1;
        o.desc = '🎲 한 번 더 굴려요!'; break;
      case 'pick':
        o.pick = true;
        o.desc = '원하는 사람을 눌러 한 잔!';
        o.onPick = function (id) {
          var nn = mbPay([id], 1, '지목 원샷');
          $('#mmDesc').innerHTML = pname(id) + ' 🍺 +1잔' + nn;
        };
        break;
      case 'refund':
        cups[pid] = Math.max(0, (cups[pid] || 0) - 1);
        write(K.cup(pid), cups[pid]);
        renderTotals(); renderRank();
        o.desc = pname(pid) + ' 벌주 1잔 반납 🍀'; break;
      case 'goto0':
        MB.pos[pid] = 0; mbPaint();
        o.desc = '출발 칸으로 이동! 🏁'; break;
      default:
        o.desc = '아무 일도 없어요 — 통과! 😇'; break;
    }
    mbPaint();
    return note;
  }

  function mbArrive(pid, isDouble) {
    MB.again = isDouble ? 1 : 0;
    var i = MB.pos[pid] || 0, t = MB_TILES[i];
    var o = { ico: t.e, title: t.n, desc: '', pick: false };
    var act = t.act;

    if (act === 'key') {
      var card = MB.deck.next();
      o.ico = card.e; o.title = '황금열쇠 · ' + card.n;
      act = card.act;
    } else if (act === 'random') {
      var r = pick(MB_RAND);
      o.ico = r.e; o.title = r.n;
      act = r.act;
    }

    if (act === 'key') act = 'none';
    o.title = o.title;   /* 칸 이름 그대로 */
    if (t.act !== 'key' && t.act !== 'random') o.title = pname(pid) + ' · ' + t.n;
    else o.title = pname(pid) + ' · ' + o.title;

    if (isDouble) o.desc = '더블! 이번 턴 끝나고 한 번 더 🎲';
    mbAct(act, pid, o);
    if (isDouble) o.desc += ' <span class="mmSub">+ 더블 한 번 더 🎲</span>';
    mbFeed(o.ico + ' ' + o.title);
    mbShowMission(o);
  }

  function mbNext() {
    if (MB.again) {
      MB.again = 0;
      mbPaint();
      mbFeed('🎲 더블! ' + pname(mbCur()) + ' 한 번 더');
      return;
    }
    var guard = 0;
    do {
      MB.idx = (MB.idx + 1) % MB.order.length;
      var pid = mbCur();
      if (MB.skip[pid] > 0) {
        MB.skip[pid]--;
        mbFeed('🏝 ' + pname(pid) + ' 무인도 — 이번 턴은 쉽니다');
        guard++;
        continue;
      }
      break;
    } while (guard < 12);
    mbPaint();
    mbFeed('▶ ' + pname(mbCur()) + ' 차례 — 주사위를 굴리세요');
  }

  /* ============================= games registry ============================= */
  var GAMES = {
    words: { show: function () { if (!W.cur) wNext(); } },
    ban: { show: function () { if (!B.cur) bNext(); } },
    frog: { show: function () { if (!F.cur) fNext(); } },
    cap: { show: function () { if (!QUIZGAMES.cap.cur) QUIZGAMES.cap.el('Q').innerHTML = '문제 내기를 눌러요 — 국기 보고 수도 맞히기'; } },
    hero: { show: function () { if (!QUIZGAMES.hero.cur) QUIZGAMES.hero.el('Q').innerHTML = '문제 내기를 눌러요 — 위인 맞히기'; } },
    cho: { show: function () { if (!QUIZGAMES.cho.cur) QUIZGAMES.cho.el('Q').innerHTML = '문제 내기를 눌러요 — 초성 맞히기'; } },
    lyr: { show: function () { if (!QUIZGAMES.lyr.cur) QUIZGAMES.lyr.el('Q').innerHTML = '문제 내기를 눌러요 — 가사 보고 노래 맞히기'; } },
    bomb: { show: function () { if (!ROU.cells.length) rouBuild(); } },
    rule: { show: function () { rUpdate(); } },
    race: { show: function () { if (!RACE.entries.length) raceSetup(); if (!RACE.running) raceStep(1); } },
    jenga: { show: function () { if (!JG.total) jgBuild(); } },
    joker: { show: function () { if (JK.order.length !== roster.length) JK.phase = 'idle'; jkRender(); } },
    king: { show: function () { if (KG.order.length !== roster.length) KG.phase = 'idle'; kgRender(); } },
    marble: { show: function () { if (!MB.order.length || MB.order.length !== roster.length) mbReset(); else mbPaint(); } }
  };

  /* ============================= wiring ============================= */
  function boot() {
    renderStrip(); updateTurnLabels(); syncMute();

    // 화면(홈 → 카테고리 → 게임) 준비
    renderCatCards();
    try { history.replaceState({ v: VIEW, c: catView, g: activeGame }, ''); } catch (e) { }
    window.addEventListener('popstate', onPop);
    nav('home', 'all', null, true);
    if ($('#backHome')) $('#backHome').addEventListener('click', goHome);
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('.js-gorate') : null;
      if (t) { e.preventDefault(); goHome(); }
    });
    if ($('#backCat')) $('#backCat').addEventListener('click', goBackToList);

    // header
    $$('.js-board').forEach(function (b) { b.addEventListener('click', openBoard); });
    $$('.js-mute').forEach(function (b) {
      b.addEventListener('click', function () { setSound(muted); });
    });
    $$('[data-close]').forEach(function (el) { el.addEventListener('click', closeBoard); });
    $('#addPlayer').addEventListener('click', addPlayer);
    $('#resetCups').addEventListener('click', resetCups);

    // words
    $('#wStart').addEventListener('click', wStart);
    $('#wReveal').addEventListener('click', wReveal);
    $('#wFail').addEventListener('click', wFail);
    $('#wPass').addEventListener('click', wPass);

    // ban
    $('#bStart').addEventListener('click', bStart);
    $('#bHit').addEventListener('click', bHit);
    $('#bFail').addEventListener('click', bFail);
    $('#bNext').addEventListener('click', function () { stopLive(); bNext(); });

    // frog
    $$('#frogMode button').forEach(function (b) {
      b.addEventListener('click', function () {
        F.mode = b.getAttribute('data-m');
        $$('#frogMode button').forEach(function (x) { x.classList.toggle('on', x === b); });
        fNext();
      });
    });
    $('#fStart').addEventListener('click', fStart);
    $('#fReveal').addEventListener('click', fReveal);
    $('#fFail').addEventListener('click', fFail);
    $('#fPass').addEventListener('click', fPass);

    // 3초 퀴즈 3종
    Object.keys(QUIZGAMES).forEach(function (k) { QUIZGAMES[k].bind(); });

    // bomb
    $$('#bombSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-t');
        $$('#bombSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
        $('#bombPane').hidden = t !== 'bomb';
        $('#rouPane').hidden = t !== 'rou';
        stopLive();
      });
    });
    $('#bombStart').addEventListener('click', bombStart);
    $('#bombPass').addEventListener('click', bombPass);
    $$('#rouN button').forEach(function (b) {
      b.addEventListener('click', function () {
        ROU.n = +b.getAttribute('data-n');
        $$('#rouN button').forEach(function (x) { x.classList.toggle('on', x === b); });
        rouBuild();
      });
    });
    $$('#rouK button').forEach(function (b) {
      b.addEventListener('click', function () {
        ROU.k = +b.getAttribute('data-k');
        $$('#rouK button').forEach(function (x) { x.classList.toggle('on', x === b); });
        rouBuild();
      });
    });
    $('#rouNew').addEventListener('click', function () { rouBuild(); sfx('go'); });

    // rule
    $$('#ruleSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        RULE.mode = b.getAttribute('data-m');
        $$('#ruleSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
        $('#ruleInfo').innerHTML = RULE_TEXT[RULE.mode];
      });
    });
    $$('#ruleDur button').forEach(function (b) {
      b.addEventListener('click', function () {
        RULE.dur = +b.getAttribute('data-d');
        $$('#ruleDur button').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (!RULE.running) { RULE.left = RULE.dur; rUpdate(); }
      });
    });
    $('#rStart').addEventListener('click', rStart);
    $('#rReset').addEventListener('click', rReset);
    $('#ruleInfo').innerHTML = RULE_TEXT.hmm;
    buildWho();

    // race
    $$('#raceMaps .mapchip').forEach(function (b) {
      b.addEventListener('click', function () {
        if (RACE.running) return;
        RACE.map = b.getAttribute('data-map');
        applyMap(); sfx('click');
        if ($('#raceMapName')) $('#raceMapName').textContent = MAPS[RACE.map].emoji + ' ' + MAPS[RACE.map].name;
      });
    });
    $('#raceRandom').addEventListener('click', raceRandom);
    $('#raceStart').addEventListener('click', raceStart);
    if ($('#raceNext')) $('#raceNext').addEventListener('click', function () { if (RACE.running) return; raceStep(2); sfx('click'); });
    if ($('#raceBack1')) $('#raceBack1').addEventListener('click', function () { if (RACE.running) return; raceStep(1); sfx('click'); });
    if ($('#raceAgain')) $('#raceAgain').addEventListener('click', function () { $('#raceAgainRow').hidden = true; raceStart(); });
    if ($('#mRoll')) $('#mRoll').addEventListener('click', mbRoll);
    if ($('#mmOk')) $('#mmOk').addEventListener('click', mbCloseMission);
    if ($('#raceReset')) $('#raceReset').addEventListener('click', function () { if (RACE.running) return; raceSetup(); raceStep(1); sfx('click'); });
    $$('[data-close2]').forEach(function (el) { el.addEventListener('click', closeCharSheet); });

    // jenga
    $('#jgReset').addEventListener('click', function () { jgBuild(); sfx('go'); });
    initRate();

    // seed first screens
    wNext(); bNext(); fNext();
    Object.keys(QUIZGAMES).forEach(function (k) { QUIZGAMES[k].el('Total').textContent = QUIZGAMES[k].deck.items.length; });
    $('#wTotal').textContent = W.deck.left();
    $('#bTotal').textContent = B.deck.left();
    rouBuild();
    raceSetup();
    rUpdate();
    jgBuild();
    kgDeal();

    // unlock audio on first tap
    document.addEventListener('pointerdown', function once() {
      AUDIO_READY = true;
      ac();
      if (BGM.on && !muted) bgmSet(true);
      document.removeEventListener('pointerdown', once);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { clearInterval(BGM.timer); BGM.timer = 0; }
      else if (BGM.on && !muted) bgmSet(true);
    });
    // stop live timers when the app is hidden
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stopLive(); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
