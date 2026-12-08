/* Gym Tracker – standalone module, no dependencies.
 *
 *   const gym = GymTracker.mount(document.getElementById('gym'), {
 *     storageKey: 'mainquest.gym',            // optional
 *     storage: { get(key), set(key, value) },  // optional, defaults to localStorage
 *     onEvent(type, payload) {}                // 'workout:finish' | 'set:done' | 'pr'
 *   });
 *   gym.getStats(); gym.getState(); gym.destroy();
 *
 * The same events are dispatched on the mount element as CustomEvents
 * ("gymtracker:workout:finish" etc., payload in event.detail).
 */
(function (root) {
  'use strict';

  var ex = function (name, sets, reps, rest, bar, note, power) {
    return { id: uid(), name: name, sets: sets, reps: reps, rest: rest, bar: !!bar, note: note || '', power: !!power };
  };
  var PLAN_VERSION = 5;
  var OLD_LATER = 'Erst ab Woche 3 und nur, wenn der Rücken ruhig bleibt';
  var LATER = 'Nur, wenn der Rücken dabei ruhig bleibt';
  var RULES = [
    'Woche 1–2: 2 Sätze, 3 Wdh. Reserve, ohne Sprünge und Würfe',
    'Woche 3–4: 3 Sätze, 1–2 Wdh. Reserve',
    'Pausen: 2–3 Min bei Grundübungen, 1–2 Min bei Isolation',
    'Schaffst du in allen Sätzen die obere Wiederholungszahl, erhöhst du das Gewicht.'
  ];
  function dayB() {
    return [
      ex('Schrägbankdrücken Kurzhanteln', 3, '8-10', 150),
      ex('Klimmzüge', 3, '6-10', 150),
      ex('Beinstrecker', 3, '10-12', 90),
      ex('Dips', 2, '8-12', 150),
      ex('Schrägbank-Curls', 3, '10-12', 90),
      ex('Face Pulls', 3, '12-15', 75)];
  }
  function defaultPlan() {
    return [
      { id: uid(), name: 'Tag A', exercises: [
        ex('Seitliche Sprünge', 3, '5', 90, false, LATER, true),
        ex('Medizinball-Würfe rotatorisch', 3, '5/Seite', 90, false, LATER, true),
        ex('Bankdrücken', 3, '6-8', 150, true),
        ex('Brustgestütztes Rudern', 3, '8-10', 150),
        ex('Beinbeuger Maschine', 3, '10-12', 90, false, 'Ersetzt vorerst Rumänisches Kreuzheben'),
        ex('Kabel-Flys', 2, '12-15', 90),
        ex('Seitheben', 3, '12-20', 75),
        ex('Trizeps über Kopf am Kabel', 3, '10-15', 90)] },
      { id: uid(), name: 'Tag B', exercises: dayB() },
      { id: uid(), name: 'Tag C', exercises: [
        ex('Box Jumps', 3, '5', 90, false, LATER, true),
        ex('10-m-Sprints mit Richtungswechsel', 4, '1', 90, false, LATER, true),
        ex('Brustpresse Maschine', 3, '8-12', 150),
        ex('Latzug', 3, '10-12', 150),
        ex('Beinpresse', 3, '8-10', 150, false, 'Ersetzt vorerst Kniebeugen'),
        ex('Butterfly', 2, '12-15', 90),
        ex('Seitheben am Kabel', 3, '15', 75),
        ex('Hammer-Curls', 3, '10-12', 90),
        ex('Trizepsdrücken am Kabel', 3, '12-15', 90),
        ex('Pallof Press', 3, '10/Seite', 75, false, 'Ersetzt vorerst hängendes Beinheben')] }
    ];
  }

  // Brings stored data of any earlier version up to the current shape.
  function normalize(s) {
    if (!s || !Array.isArray(s.plan)) s = { v: 1, planV: PLAN_VERSION, plan: defaultPlan(), sessions: [], active: null };
    if (s.planV === 2) s.plan.forEach(function (w) { w.exercises.forEach(function (x) { x.power = x.note === OLD_LATER; }); });
    else if (s.planV !== 3 && s.planV !== 4 && s.planV !== PLAN_VERSION) s.plan = defaultPlan();
    // v4: new Tag B; the rest of the plan and any own edits stay as they are
    if (s.planV === 2 || s.planV === 3) s.plan.forEach(function (w) { if (w.name === 'Tag B') w.exercises = dayB(); });
    // v5: plan names match what is logged, so "Letztes Mal" and progress carry over
    if (s.planV === 4) {
      var rename = { 'Beinstrecker Maschine': 'Beinstrecker', 'Kurzhantel-Curls': 'Schrägbank-Curls' };
      s.plan.forEach(function (w) { w.exercises.forEach(function (x) { if (rename[x.name]) x.name = rename[x.name]; }); });
    }
    s.planV = PLAN_VERSION;
    s.plan.forEach(function (w) { w.exercises.forEach(function (x) { if (x.note === OLD_LATER) x.note = LATER; }); });
    s.sessions = s.sessions || [];
    if (s.ramp === undefined) s.ramp = true;
    if (s.setModal === undefined) s.setModal = true;
    if (!s.planStart && s.sessions.length) s.planStart = weekStart(s.sessions[0].start);
    return s;
  }

  var ICON = {
    left: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    hist: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><path d="M4 19V5M4 19h16M8 15l4-5 3 3 4-6"/></svg>',
    plan: '<svg viewBox="0 0 24 24"><path d="M2 12h2M20 12h2M6 7v10M18 7v10M6 12h12M9.5 9v6M14.5 9v6"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
  };
  // Own lines (no attributions), short enough to read in one breath at the end of the celebration.
  var QUOTES = {
    base: [
      'Disziplin ist, das zu tun, was du dir vorgenommen hast, auch wenn die Lust schon gegangen ist.',
      'Niemand sieht die frühen Morgen. Alle sehen irgendwann das Ergebnis.',
      'Du musst nicht motiviert sein. Du musst nur auftauchen. Heute bist du aufgetaucht.',
      'Jeder Satz ist eine Stimme für die Person, die du werden willst.',
      'Stärke wird nicht geschenkt. Sie wird Wiederholung für Wiederholung abgeholt.',
      'Der schwerste Satz war der Weg ins Gym. Den hast du schon geschafft.',
      'Kleine Fortschritte sind auch Fortschritte. Sie addieren sich leise.',
      'Du hast heute etwas getan, für das dein Ich in einem Jahr dankbar ist.',
      'Konstanz schlägt Intensität. Immer.',
      'Ein gutes Training ist ein Versprechen an dich selbst, das du gehalten hast.',
      'Die Hantel lügt nicht. Sie zeigt dir genau, wer du heute warst.',
      'Müde rausgehen, stärker wiederkommen. So funktioniert das.',
      'Was heute schwer war, ist in ein paar Wochen dein Aufwärmen.',
      'Du baust gerade mehr als Muskeln. Du baust Vertrauen in dich selbst.',
      'Ausreden waren da. Du warst trotzdem da.',
      'Nicht perfekt, aber erledigt. Genau so entstehen Ergebnisse.',
      'Der Körper folgt dem, was du regelmäßig tust, nicht dem, was du dir wünschst.',
      'Jede Einheit ist ein Ziegelstein. Du baust gerade ein Haus.',
      'Heute hast du gewonnen, bevor der Tag richtig angefangen hat.',
      'Gewohnheiten sind langweilig. Ihre Ergebnisse nicht.',
      'Du warst stärker als die Stimme, die liegen bleiben wollte.',
      'Fortschritt ist leise. Bleib dran, irgendwann wird er laut.'
    ],
    pr: [
      'Neuer Rekord. Dein altes Limit ist ab heute nur noch eine Zahl im Verlauf.',
      'Das war mehr als je zuvor. Merk dir das Gefühl.',
      'Grenzen verschieben sich nicht von allein. Du hast gerade nachgeholfen.',
      'Rekord. Die Arbeit der letzten Wochen hat sich heute gezeigt.',
      'Gestern wäre das zu schwer gewesen. Heute nicht mehr.'
    ],
    backfill: [
      'Auch nachgetragen zählt. Die Arbeit war echt.',
      'Sauber dokumentiert ist halb gewonnen. Jetzt siehst du deinen Weg.',
      'Jede eingetragene Einheit macht deinen Fortschritt sichtbar.',
      'Du hast es gemacht. Jetzt steht es auch da.'
    ]
  };
  // Short lines for the moment right after a set.
  var SET_QUOTES = {
    base: [
      'Ein Satz mehr, als die meisten heute machen.',
      'Sauber. Genau so.',
      'Wiederholung für Wiederholung wirst du der, der du sein willst.',
      'Das Gewicht wird nicht leichter. Du wirst stärker.',
      'Atmen, trinken, nächster Satz.',
      'Jeder Satz zahlt auf dein Konto ein.',
      'Du bist hier. Das ist schon der halbe Sieg.',
      'Kurz durchschnaufen. Dann wieder voll da.',
      'Disziplin sieht genau so aus.',
      'Dein Körper merkt sich jeden dieser Sätze.',
      'Nicht nachlassen. Du bist mitten drin.',
      'Stark gemacht. Der nächste wird auch gut.',
      'Fokus halten. Du hast das im Griff.',
      'Kleine Schritte, großer Unterschied.',
      'Das war Arbeit. Gute Arbeit.',
      'Die Ausrede hat verloren. Du hast gewonnen.',
      'Konstanz baut den Körper, nicht der eine perfekte Tag.',
      'Heute investiert, in ein paar Wochen sichtbar.',
      'Saubere Technik ist die halbe Kraft.',
      'Weitermachen ist die ganze Kunst.'
    ],
    last: [
      'Übung erledigt. Abhaken und weiter.',
      'Die ist durch. Auf zur nächsten.',
      'Komplett. Genau so sieht ein guter Tag aus.',
      'Fertig mit der Übung. Du bist auf Kurs.'
    ],
    pr: [
      'Neuer Bestwert. So fühlt sich Fortschritt an.',
      'Das war mehr als je zuvor. Stark.',
      'Rekord! Die Arbeit zahlt sich aus.',
      'Grenze verschoben. Merk dir dieses Gefühl.'
    ]
  };
  var PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
  var DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  /* ---------- helpers ---------- */
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return isFinite(n) && n >= 0 ? n : 0;
  }
  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('de-DE'); }
  function fmtVol(kg) { return kg >= 10000 ? fmt(Math.round(kg / 100) / 10) + ' t' : fmt(Math.round(kg)) + ' kg'; }
  // "3 × 8–12"; a rep count of 1 (sprints, single efforts) shows as "4 ×"
  function target(sets, reps) {
    reps = String(reps || '').replace('-', '–');
    return sets + ' ×' + (reps && reps !== '1' ? ' ' + reps : '');
  }
  function topReps(reps) { var m = String(reps || '').match(/(\d+)(?:\/[^\d]*)?$/); return m ? +m[1] : 0; }
  function key(name) { return String(name).trim().toLowerCase(); }
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dayStart(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function dateLabel(t, long) { return new Date(t).toLocaleDateString('de-DE', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }); }
  function weekStart(t) {
    var d = new Date(t); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime();
  }
  function clock(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  // Epley estimate; bodyweight sets (0 kg) are scored by reps
  function score(set) { var w = num(set.w), r = num(set.r); return w > 0 ? (r > 1 ? w * (1 + r / 30) : w) : r; }
  function volume(session) {
    var v = 0;
    session.entries.forEach(function (e) { e.sets.forEach(function (s) { if (s.done) v += num(s.w) * num(s.r); }); });
    return v;
  }
  function doneSets(session) {
    var n = 0;
    session.entries.forEach(function (e) { e.sets.forEach(function (s) { if (s.done) n++; }); });
    return n;
  }
  function platesFor(w) {
    var side = (num(w) - 20) / 2, out = [];
    if (side <= 0) return out;
    PLATES.forEach(function (p) { while (side >= p - 1e-9) { out.push(p); side -= p; } });
    return out;
  }
  // Text → plan. Headings start a workout, "Name 3x8-12" lines add exercises.
  function parsePlan(text) {
    var plan = [], cur = null;
    String(text).split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/[*_#`|]/g, ' ').trim();
      if (!line) return;
      var m = line.match(/^[-•–\s]*(?:\d+[.)]\s*)?(.+?)[\s:,–-]+(\d+)\s*[x×]\s*(\d+(?:\s*[-–]\s*\d+)?(?:\s*\/\s*[A-Za-zäöüÄÖÜ]+)?)?/i);
      if (m) {
        if (!cur) { cur = { id: uid(), name: 'Training ' + (plan.length + 1), exercises: [] }; plan.push(cur); }
        cur.exercises.push(ex(m[1].trim(), Math.min(10, +m[2] || 3), (m[3] || '1').replace(/\s/g, '').replace('–', '-'), 120,
          /langhantel|bankdr|kniebeuge|kreuzheben|squat|bench|deadlift/i.test(m[1])));
      } else {
        cur = { id: uid(), name: line.replace(/[:\s]+$/, '').slice(0, 40), exercises: [] }; plan.push(cur);
      }
    });
    return plan.filter(function (w) { return w.exercises.length; });
  }

  /* ---------- mount ---------- */
  function mount(el, opts) {
    opts = opts || {};
    var KEY = opts.storageKey || 'gymtracker.v1';
    var store = opts.storage || {
      get: function (k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
    };
    var state = load();
    var ui = { weekOff: 0, day: null, exOpen: {}, tab: 'home', workoutOpen: !!state.active, open: {}, edit: null, progKey: null, sheet: null, summary: null, toast: null };
    var toastTimer = null, wakeLock = null;

    function load() {
      var s = null;
      try { s = JSON.parse(store.get(KEY) || 'null'); } catch (e) { s = null; }
      return normalize(s);
    }
    function save() { store.set(KEY, JSON.stringify(state)); }
    function emit(type, payload) {
      if (typeof opts.onEvent === 'function') { try { opts.onEvent(type, payload); } catch (e) { console.error(e); } }
      el.dispatchEvent(new CustomEvent('gymtracker:' + type, { detail: payload, bubbles: true }));
    }
    function toast(msg) {
      ui.toast = msg; clearTimeout(toastTimer); renderToast();
      toastTimer = setTimeout(function () { ui.toast = null; renderToast(); }, 2400);
    }

    /* ---------- derived data ---------- */
    function lastEntry(k, before) {
      for (var i = state.sessions.length - 1; i >= 0; i--) {
        if (before && state.sessions[i].start >= before) continue;
        var e = state.sessions[i].entries.filter(function (x) { return key(x.name) === k; })[0];
        if (e && e.sets.length) return e;
      }
      return null;
    }
    function bestBefore(k, before) {
      var best = 0;
      state.sessions.forEach(function (s) {
        if (before && s.start >= before) return;
        s.entries.forEach(function (e) { if (key(e.name) === k) e.sets.forEach(function (x) { best = Math.max(best, score(x)); }); });
      });
      return best;
    }
    // Plan week, counted from the week of the first workout.
    function week(at) {
      return state.planStart ? Math.max(1, Math.round((weekStart(at || Date.now()) - state.planStart) / 6048e5) + 1) : 1;
    }
    // Weeks 1–2 run a lighter version: 2 sets, no jumps or throws.
    function effective(w, at) {
      var easy = state.ramp && week(at) <= 2;
      return w.exercises.filter(function (x) { return !(easy && x.power); }).map(function (x) {
        return Object.assign({}, x, { sets: easy ? Math.min(2, x.sets) : x.sets });
      });
    }
    function phaseHtml() {
      if (!state.ramp) return '';
      var wk = week();
      return '<p class="gt-phase"><b>Woche ' + wk + '</b> · ' + (wk <= 2 ? '2 Sätze, 3 Wdh. Reserve, ohne Sprünge und Würfe' : '3 Sätze, 1–2 Wdh. Reserve') + '</p>';
    }
    function nextWorkout() {
      if (!state.plan.length) return null;
      var last = state.sessions[state.sessions.length - 1];
      var i = last ? state.plan.findIndex(function (w) { return w.id === last.workoutId; }) : -1;
      return state.plan[(i + 1) % state.plan.length];
    }
    function getStats() {
      var now = Date.now(), ws = weekStart(now), weeks = {};
      var inWeek = state.sessions.filter(function (s) { return s.start >= ws; });
      state.sessions.forEach(function (s) { weeks[weekStart(s.start)] = 1; });
      var streak = 0, w = new Date(ws);
      if (!weeks[ws]) w.setDate(w.getDate() - 7);
      while (weeks[weekStart(w.getTime())]) { streak++; w.setDate(w.getDate() - 7); }
      return {
        totalSessions: state.sessions.length, weekSessions: inWeek.length, streakWeeks: streak,
        week: week(),
        weekVolume: inWeek.reduce(function (a, s) { return a + volume(s); }, 0),
        lastWorkoutAt: state.sessions.length ? state.sessions[state.sessions.length - 1].end : null
      };
    }

    /* ---------- actions ---------- */
    // `at` (a past day) logs the workout afterwards: no timers, dated to that day.
    function startWorkout(wid, at, minutes) {
      var w = state.plan.filter(function (x) { return x.id === wid; })[0];
      if (!w) return;
      if (state.active) { ui.workoutOpen = true; return render(); }
      var start = at || Date.now();
      if (!state.planStart || weekStart(start) < state.planStart) state.planStart = weekStart(start);
      state.active = {
        id: uid(), workoutId: w.id, name: w.name, start: start, restEnd: 0, restTotal: 0,
        entries: effective(w, start).map(function (x) { return newEntry(x.name, x.sets, x.reps, x.rest, x.bar, x.note, x.power, start); })
      };
      if (at) { state.active.backfill = true; state.active.minutes = minutes || 60; }
      ui.workoutOpen = true; ui.exOpen = {}; ui.sheet = null; save(); render();
      if (!at) keepAwake();
    }
    function newEntry(name, sets, reps, rest, bar, note, noLoad, before) {
      var prev = lastEntry(key(name), before), out = [];
      for (var i = 0; i < sets; i++) {
        var p = prev && (prev.sets[i] || prev.sets[prev.sets.length - 1]);
        out.push({ w: p && !noLoad ? p.w : '', r: p ? p.r : (noLoad ? parseInt(reps, 10) || '' : ''), done: false });
      }
      return { name: name, reps: reps, rest: rest, bar: !!bar, note: note || '', noLoad: !!noLoad, sets: out };
    }
    function toggleSet(ei, si) {
      var a = state.active, e = a.entries[ei], s = e.sets[si];
      if (!s.done && !num(s.r)) return toast('Wiederholungen eintragen');
      s.done = !s.done; ui.exOpen[ei] = false;
      if (s.done) {
        if (!a.backfill) {
          prime();
          var rest = +e.rest || 120;
          a.restEnd = Date.now() + rest * 1000; a.restTotal = rest;
        }
        var before = bestBefore(key(e.name), a.start), sc = score(s);
        s.pr = before > 0 && sc > before && !e.sets.some(function (o, i) { return i !== si && o.done && score(o) >= sc; });
        emit('set:done', { exercise: e.name, weight: num(s.w), reps: num(s.r), pr: !!s.pr });
        if (s.pr) emit('pr', { exercise: e.name, weight: num(s.w), reps: num(s.r) });
        if (!a.backfill && state.setModal) {
          var exDone = e.sets.every(function (o) { return o.done; });
          var pool = s.pr ? SET_QUOTES.pr : exDone ? SET_QUOTES.last : SET_QUOTES.base, qi = Math.floor(Math.random() * pool.length);
          if (pool.length > 1 && pool[qi] === ui.lastSetQuote) qi = (qi + 1) % pool.length;
          ui.lastSetQuote = pool[qi];
          ui.setWin = { name: e.name, n: si + 1, of: e.sets.length, w: num(s.w), r: num(s.r), pr: !!s.pr, exDone: exDone, quote: pool[qi], played: false };
          try { if (navigator.vibrate) navigator.vibrate(s.pr ? [30, 50, 30, 50, 60] : 30); } catch (err) { /* optional */ }
        }
      } else { s.pr = false; a.restEnd = 0; }
      save(); render();
    }
    function finishWorkout() {
      var a = state.active;
      if (!doneSets(a)) return toast('Noch kein Satz abgehakt');
      var prs = [];
      a.entries.forEach(function (e) {
        e.sets = e.sets.filter(function (s) { return s.done; });
        if (e.sets.some(function (s) { return s.pr; })) prs.push(e.name);
      });
      a.entries = a.entries.filter(function (e) { return e.sets.length; });
      a.end = a.backfill ? a.start + a.minutes * 60000 : Date.now();
      delete a.restEnd; delete a.restTotal; delete a.minutes;
      state.sessions.push(a);
      state.sessions.sort(function (x, y) { return x.start - y.start; });
      state.active = null; save();
      var payload = {
        session: a, name: a.name, durationMin: Math.max(1, Math.round((a.end - a.start) / 60000)),
        volume: volume(a), sets: doneSets(a), prs: prs, stats: getStats(), backfilled: !!a.backfill
      };
      var pool = a.backfill ? QUOTES.backfill : prs.length ? QUOTES.pr : QUOTES.base, qi = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && pool[qi] === state.lastQuote) qi = (qi + 1) % pool.length;
      payload.quote = pool[qi]; state.lastQuote = payload.quote; save();
      ui.workoutOpen = false; ui.summary = payload; ui.setWin = null; releaseAwake(); render();
      try { if (navigator.vibrate) navigator.vibrate([30, 60, 30, 60, 90]); } catch (e) { /* optional */ }
      emit('workout:finish', payload);
    }
    // Short double beep when the rest is over. The audio context is unlocked on the first tick of a set.
    var audio = null;
    function prime() {
      try {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!audio && AC) audio = new AC();
        if (audio && audio.state === 'suspended') audio.resume();
      } catch (e) { /* optional */ }
    }
    function beep() {
      if (!audio) return;
      try {
        [0, 0.22].forEach(function (at) {
          var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
          o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          o.start(t); o.stop(t + 0.18);
        });
      } catch (e) { /* optional */ }
    }
    function onVisible() { if (document.visibilityState === 'visible' && state.active && ui.workoutOpen) keepAwake(); tick(); }
    function onFocus(e) { if (e.target.classList && e.target.classList.contains('gt-in')) { try { e.target.select(); } catch (err) { /* optional */ } } }
    function keepAwake() {
      try {
        if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }, function () {});
      } catch (e) { /* optional */ }
    }
    function releaseAwake() { try { if (wakeLock) wakeLock.release(); } catch (e) { /* optional */ } wakeLock = null; }
    function findW(id) { return state.plan.filter(function (w) { return w.id === id; })[0]; }

    var actions = {
      tab: function (d) { ui.tab = d.tab; render(true); },
      start: function (d) { startWorkout(d.wid); },
      resume: function () { ui.workoutOpen = true; ui.sheet = null; render(); if (!state.active.backfill) keepAwake(); },
      minimize: function () { ui.workoutOpen = false; render(); },
      'toggle-set': function (d) { toggleSet(+d.ei, +d.si); },
      'setwin-close': function () { ui.setWin = null; render(); },
      'setmodal-toggle': function () {
        state.setModal = !state.setModal; save();
        if (ui.setWin && !state.setModal) { ui.setWin = null; render(); toast('Ausgeschaltet. Wieder einschalten im Tab „Plan“.'); }
        else render();
      },
      'week-shift': function (d) { ui.weekOff = Math.min(0, ui.weekOff + +d.dir); render(); },
      day: function (d) { ui.day = +d.t; ui.sheet = 'day'; render(); },
      backfill: function (d) {
        var inp = el.querySelector('.js-bf-min'), min = Math.max(1, Math.min(300, Math.round(num(inp && inp.value)) || 60));
        var today = ui.day === dayStart(Date.now());
        startWorkout(d.wid, today ? 0 : ui.day + 18 * 36e5, min);
      },
      'open-session': function (d) { ui.sheet = null; ui.tab = 'history'; ui.open[d.id] = true; render(true); },
      'ex-toggle': function (d) { ui.exOpen[d.ei] = !ui.exOpen[d.ei]; render(); },
      'add-set': function (d) {
        var sets = state.active.entries[+d.ei].sets, l = sets[sets.length - 1];
        sets.push({ w: l ? l.w : '', r: l ? l.r : '', done: false }); save(); render();
      },
      'ex-remove': function (d) {
        var name = state.active.entries[+d.ei].name;
        state.active.entries.splice(+d.ei, 1); ui.exOpen = {}; save(); render();
        toast(name + ' für heute entfernt');
      },
      'del-set': function (d) {
        var e = state.active.entries[+d.ei];
        if (e.sets.length > 1) e.sets.pop(); else { state.active.entries.splice(+d.ei, 1); ui.exOpen = {}; }
        save(); render();
      },
      'add-ex': function () {
        var inp = el.querySelector('.js-new-ex'), name = inp.value.trim();
        if (!name) return inp.focus();
        state.active.entries.push(newEntry(name, 3, '', 120, false)); save(); render();
      },
      finish: finishWorkout,
      discard: function () { ui.setWin = null; state.active = null; ui.workoutOpen = false; releaseAwake(); save(); render(); toast('Training verworfen'); },
      'rest-add': function () { var a = state.active; a.restEnd += 15000; a.restTotal += 15; save(); tick(); },
      'rest-skip': function () { state.active.restEnd = 0; save(); tick(); },
      'close-sheet': function () { ui.sheet = null; ui.summary = null; ui.day = null; render(); },
      'hist-toggle': function (d) { ui.open[d.id] = !ui.open[d.id]; render(); },
      'hist-del': function (d) {
        state.sessions = state.sessions.filter(function (s) { return s.id !== d.id; }); save(); render();
      },
      'prog-ex': function (d) { ui.progKey = d.k; render(); },
      'w-edit': function (d) { ui.edit = ui.edit === d.wid ? null : d.wid; render(); },
      'w-add': function () {
        var w = { id: uid(), name: 'Neues Training', exercises: [] };
        state.plan.push(w); ui.edit = w.id; save(); render();
      },
      'w-del': function (d) { state.plan = state.plan.filter(function (w) { return w.id !== d.wid; }); ui.edit = null; save(); render(); },
      'ex-add': function (d) { findW(d.wid).exercises.push(ex('Neue Übung', 3, '8-12', 120)); save(); render(); },
      'ex-del': function (d) { findW(d.wid).exercises.splice(+d.i, 1); save(); render(); },
      'ex-move': function (d) {
        var list = findW(d.wid).exercises, i = +d.i, j = i + +d.dir;
        if (j < 0 || j >= list.length) return;
        list.splice(j, 0, list.splice(i, 1)[0]); save(); render();
      },
      sheet: function (d) { ui.sheet = d.sheet; render(); },
      'week-reset': function () { state.planStart = weekStart(Date.now()); save(); render(); toast('Plan läuft wieder ab Woche 1'); },
      'plan-apply': function () {
        var plan = parsePlan(el.querySelector('.js-plan-text').value);
        if (!plan.length) return toast('Keine Übungen erkannt (Format: Name 3x10)');
        state.plan = plan; state.ramp = false; ui.sheet = null; ui.edit = null; save(); render();
        toast(plan.length + ' Trainings übernommen');
      },
      'data-copy': function () {
        var ta = el.querySelector('.js-data-text'); ta.value = JSON.stringify(state);
        var done = function () { toast('Backup kopiert'); };
        try { navigator.clipboard.writeText(ta.value).then(done, function () { ta.select(); toast('Text markiert – jetzt kopieren'); }); }
        catch (e) { ta.select(); toast('Text markiert – jetzt kopieren'); }
      },
      'data-apply': function () {
        try {
          var s = JSON.parse(el.querySelector('.js-data-text').value);
          if (!Array.isArray(s.plan) || !Array.isArray(s.sessions)) throw 0;
          state = normalize(s); ui.sheet = null; save(); render(); toast('Backup eingespielt');
        } catch (e) { toast('Das ist kein gültiges Backup'); }
      }
    };

    function onClick(e) {
      var t = e.target.closest('[data-act]');
      if (e.target.classList && e.target.classList.contains('gt-setwin')) { actions['setwin-close'](); return; }
      var win = e.target.closest('.gt-win');
      if (win && !t && !win.classList.contains('is-skip')) { win.classList.add('is-skip'); return; }
      if (!t || !el.contains(t)) {
        if (e.target.classList && e.target.classList.contains('gt-scrim')) actions['close-sheet']();
        return;
      }
      if (t.hasAttribute('data-confirm') && !t.classList.contains('is-armed')) {
        var html = t.innerHTML;
        t.classList.add('is-armed');
        if (!t.classList.contains('gt-icon-btn')) t.textContent = 'Sicher?';
        setTimeout(function () { if (t.isConnected) { t.classList.remove('is-armed'); t.innerHTML = html; } }, 3000);
        return;
      }
      var fn = actions[t.dataset.act];
      if (fn) fn(t.dataset, t);
    }
    // Field edits save straight to state without re-rendering, so focus is never lost.
    function onInput(e) {
      var t = e.target, d = t.dataset;
      if (!d.f) return;
      if (d.f === 'w' || d.f === 'r') {
        if (!state.active) return;
        state.active.entries[+d.ei].sets[+d.si][d.f] = t.value.trim() === '' ? '' : num(t.value);
        var p = el.querySelector('.js-plates[data-ei="' + d.ei + '"]');
        if (p) p.innerHTML = platesHtml(state.active.entries[+d.ei]);
      } else {
        var w = findW(d.wid); if (!w) return;
        if (d.f === 'w-name') w.name = t.value;
        else {
          var x = w.exercises[+d.i];
          if (d.f === 'name') x.name = t.value;
          if (d.f === 'sets') x.sets = Math.max(1, Math.min(10, Math.round(num(t.value)) || 1));
          if (d.f === 'reps') x.reps = t.value.trim();
          if (d.f === 'rest') x.rest = Math.max(0, Math.round(num(t.value)));
          if (d.f === 'bar') x.bar = t.checked;
          if (d.f === 'power') x.power = t.checked;
        }
      }
      save();
    }
    function onKey(e) {
      if (e.key === 'Enter' && e.target.classList.contains('js-new-ex')) actions['add-ex']();
      else if (e.key === 'Enter' && e.target.classList.contains('gt-in')) e.target.blur();
    }

    /* ---------- views ---------- */
    function viewHome() {
      var st = getStats(), now = Date.now(), next = nextWorkout();
      var ws = weekStart(now) + ui.weekOff * 6048e5, today = dayStart(now);
      var trained = {};
      state.sessions.forEach(function (s) { trained[dayKey(s.start)] = (trained[dayKey(s.start)] || 0) + 1; });
      var days = DAYS.map(function (n, i) {
        var d = new Date(ws); d.setDate(d.getDate() + i);
        var t = d.getTime(), k = dayKey(t), future = t > today;
        return '<button class="gt-day' + (trained[k] ? ' is-done' : '') + (t === today ? ' is-today' : '') + '"' +
          (future ? ' disabled' : ' data-act="day" data-t="' + t + '"') + ' aria-label="' + esc(dateLabel(t, true)) + (trained[k] ? ', trainiert' : '') + '">' +
          '<i>' + (trained[k] ? ICON.check : '<em>' + d.getDate() + '</em>') + '</i>' + n + '</button>';
      }).join('');
      var we = new Date(ws); we.setDate(we.getDate() + 6);
      var weekLabel = ui.weekOff === 0 ? 'Diese Woche' : ui.weekOff === -1 ? 'Letzte Woche' :
        new Date(ws).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) + ' – ' + we.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
      var h = '<header><p class="gt-eyebrow">' + esc(new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })) +
        '</p><h1 class="gt-h1">Training</h1></header>';
      if (state.active && !ui.workoutOpen) {
        h += '<button class="gt-resume" data-act="resume"><span class="gt-pulse"></span><span class="gt-grow"><span class="gt-item-title">' +
          esc(state.active.name) + (state.active.backfill ? ' wird nachgetragen' : ' läuft') + '</span><br><span class="gt-item-sub' + (state.active.backfill ? '">' + esc(dateLabel(state.active.start)) : ' js-elapsed">' + clock((now - state.active.start) / 1000)) +
          '</span></span>' + ICON.right + '</button>';
      }
      h += '<section class="gt-weekbox"><div class="gt-weeknav"><button class="gt-icon-btn" data-act="week-shift" data-dir="-1" aria-label="Woche zurück">' + ICON.left +
        '</button><span class="gt-weeklabel">' + esc(weekLabel) + '</span><button class="gt-icon-btn" data-act="week-shift" data-dir="1" aria-label="Woche vor"' +
        (ui.weekOff === 0 ? ' disabled' : '') + '>' + ICON.right + '</button></div><div class="gt-week">' + days + '</div>' +
        '<p class="gt-weekhint">Tippe auf einen Tag, um ein Training nachzutragen.</p></section>';
      h += '<div class="gt-stats"><div class="gt-stat"><b>' + st.weekSessions + '</b><span>Einheiten</span></div>' +
        '<div class="gt-stat"><b>' + st.streakWeeks + '</b><span>Wochen in Folge</span></div>' +
        '<div class="gt-stat"><b>' + fmtVol(st.weekVolume) + '</b><span>Wochenvolumen</span></div></div>';
      if (!next) {
        return h + '<div class="gt-empty"><b>Kein Plan</b>Lege im Tab „Plan“ dein erstes Training an.</div>';
      }
      if (!state.active) {
        h += '<section class="gt-hero"><div><p class="gt-eyebrow">Als Nächstes dran</p><h2 class="gt-hero-title">' + esc(next.name) + '</h2>' + phaseHtml() + '</div>' +
          '<button class="gt-btn gt-btn-accent gt-btn-big" data-act="start" data-wid="' + next.id + '">' + ICON.play + 'Training starten</button>' +
          '<ul class="gt-exlist">' + effective(next).map(function (x) {
            return '<li><span>' + esc(x.name) + '</span><span>' + esc(target(x.sets, x.reps)) + '</span></li>';
          }).join('') + '</ul></section>';
      }
      var others = state.plan.filter(function (w) { return state.active || w.id !== next.id; });
      if (others.length) {
        h += '<section class="gt-section"><h2 class="gt-h2">' + (state.active ? 'Dein Plan' : 'Oder heute lieber') + '</h2><div class="gt-list">' +
          others.map(function (w) {
            return '<button class="gt-item" data-act="start" data-wid="' + w.id + '"><span class="gt-grow"><span class="gt-item-title">' + esc(w.name) +
              '</span><br><span class="gt-item-sub">' + effective(w).length + ' Übungen</span></span><span class="gt-icon-btn">' + ICON.right + '</span></button>';
          }).join('') + '</div></section>';
      }
      return h;
    }

    function platesHtml(e) {
      var s = e.sets.filter(function (x) { return !x.done; })[0] || e.sets[e.sets.length - 1];
      var p = s ? platesFor(s.w) : [];
      if (!p.length) return 'Stange 20 kg';
      return 'Pro Seite ' + p.map(function (x) { return '<span class="gt-plate" data-p="' + x + '">' + fmt(x) + '</span>'; }).join('');
    }

    function viewWorkout() {
      var a = state.active, total = 0, done = 0;
      a.entries.forEach(function (e) { total += e.sets.length; e.sets.forEach(function (s) { if (s.done) done++; }); });
      var h = '<div class="gt-wo"><header class="gt-wo-head"><button class="gt-icon-btn" data-act="minimize" aria-label="Training minimieren">' + ICON.down +
        '</button><div class="gt-grow"><div class="gt-wo-name">' + esc(a.name) + '</div><div class="gt-wo-time">' + (a.backfill ? '<span class="gt-tag">Nachtrag</span> ' + esc(dateLabel(a.start)) :
        '<span class="js-elapsed">' + clock((Date.now() - a.start) / 1000) + '</span>') + ' · ' + done + ' von ' + total + ' Sätzen</div></div>' +
        '<button class="gt-btn gt-btn-accent" data-act="finish">' + (a.backfill ? 'Speichern' : 'Beenden') + '</button></header>' +
        '<div class="gt-bar"><i style="width:' + (total ? done / total * 100 : 0) + '%"></i></div><div class="gt-wo-body">';
      a.entries.forEach(function (e, ei) {
        var prev = lastEntry(key(e.name), a.start);
        var allDone = e.sets.length && e.sets.every(function (s) { return s.done; });
        var setText = function (x) { return (num(x.w) ? fmt(num(x.w)) + ' × ' : '') + fmt(num(x.r)); };
        if (allDone && !ui.exOpen[ei]) {
          h += '<button class="gt-ex gt-ex-done" data-act="ex-toggle" data-ei="' + ei + '" aria-expanded="false"><span class="gt-ex-tick">' + ICON.check +
            '</span><span class="gt-grow"><span class="gt-item-title">' + esc(e.name) + '</span><br><span class="gt-item-sub">' + e.sets.map(setText).join(' · ') +
            (e.sets.some(function (s) { return s.pr; }) ? ' <span class="gt-badge">REKORD</span>' : '') + '</span></span>' + ICON.down + '</button>';
          return;
        }
        var top = topReps(e.reps), hint = '';
        if (prev && top && !e.noLoad && prev.sets.length >= Math.min(2, e.sets.length) &&
            prev.sets.every(function (x) { return num(x.r) >= top && num(x.w) > 0; })) {
          hint = '<div class="gt-hint">' + ICON.up + 'Letztes Mal alle Sätze mit ' + top + ' Wdh. geschafft. Heute mehr Gewicht.</div>';
        }
        h += '<section class="gt-ex' + (e.noLoad ? ' is-noload' : '') + '"><div class="gt-ex-head"><div class="gt-grow"><h3 class="gt-ex-name">' + esc(e.name) + '</h3><div class="gt-ex-meta">' +
          (e.reps ? 'Ziel ' + esc(target(e.sets.length, e.reps)) + ' · ' : '') + 'Pause ' + clock(e.rest || 120) + (e.note ? '<br>' + esc(e.note) : '') + '</div></div>' +
          '<button class="gt-icon-btn gt-ex-del" data-act="ex-remove" data-ei="' + ei + '" data-confirm aria-label="' + esc(e.name) + ' heute weglassen">' + ICON.trash + '</button></div>' + hint +
          (e.bar ? '<div class="gt-plates js-plates" data-ei="' + ei + '">' + platesHtml(e) + '</div>' : '') +
          '<div class="gt-sets"><div class="gt-set-head"><span>#</span><span>Letztes Mal</span><span>' + (e.noLoad ? '' : 'kg') + '</span><span>Wdh</span><span></span></div>';
        e.sets.forEach(function (s, si) {
          var p = prev && prev.sets[si];
          h += '<div class="gt-set' + (s.done ? ' is-done' : '') + '"><span class="gt-set-n">' + (si + 1) + '</span>' +
            '<span class="gt-set-prev">' + (s.pr ? '<span class="gt-badge">REKORD</span>' : p ? setText(p) : '–') + '</span>' +
            (e.noLoad ? '<span></span>' : '<input class="gt-in" id="gt-w-' + ei + '-' + si + '" inputmode="decimal" enterkeyhint="done" aria-label="Gewicht in kg, Satz ' + (si + 1) +
            '" placeholder="kg" data-f="w" data-ei="' + ei + '" data-si="' + si + '" value="' + (s.w === '' ? '' : fmt(num(s.w))) + '">') +
            '<input class="gt-in" id="gt-r-' + ei + '-' + si + '" inputmode="numeric" enterkeyhint="done" aria-label="Wiederholungen, Satz ' + (si + 1) +
            '" placeholder="' + (parseInt(e.reps, 10) || 0) + '" data-f="r" data-ei="' + ei + '" data-si="' + si + '" value="' + (s.r === '' ? '' : fmt(num(s.r))) + '">' +
            '<button class="gt-check" data-act="toggle-set" data-ei="' + ei + '" data-si="' + si + '" aria-label="Satz ' + (si + 1) + (s.done ? ' zurücknehmen' : ' abhaken') + '" aria-pressed="' + !!s.done + '">' + ICON.check + '</button></div>';
        });
        h += '</div><div class="gt-ex-foot"><button class="gt-btn gt-btn-ghost gt-btn-sm" data-act="add-set" data-ei="' + ei + '">+ Satz</button>' +
          '<button class="gt-btn gt-btn-ghost gt-btn-sm" data-act="del-set" data-ei="' + ei + '">− Satz</button>' +
          (allDone ? '<button class="gt-btn gt-btn-ghost gt-btn-sm" data-act="ex-toggle" data-ei="' + ei + '">Einklappen</button>' : '') + '</div></section>';
      });
      h += '<div class="gt-addrow"><input class="gt-text js-new-ex" id="gt-new-ex" placeholder="Weitere Übung" aria-label="Weitere Übung hinzufügen" enterkeyhint="done">' +
        '<button class="gt-btn" data-act="add-ex">Hinzufügen</button></div>' +
        '<button class="gt-btn gt-btn-danger" data-act="discard" data-confirm>Training verwerfen</button></div>' +
        '<div class="gt-rest js-rest" hidden><i class="gt-rest-fill js-rest-fill"></i><div class="gt-grow"><div class="gt-rest-label">Pause</div>' +
        '<div class="gt-rest-time js-rest-time">0:00</div></div><button class="gt-btn gt-btn-sm" data-act="rest-add">+15 s</button>' +
        '<button class="gt-btn gt-btn-sm" data-act="rest-skip">Weiter</button></div>' + setWinHtml() + '</div>';
      return h;
    }

    function setWinHtml() {
      var w = ui.setWin;
      if (!w) return '';
      var burst = '', words = w.quote.split(' ');
      for (var i = 0; i < 10; i++) burst += '<i style="--a:' + (i * 36) + 'deg;--d:' + (54 + (i % 2) * 18) + 'px;--c:var(--gt-' + ['p25', 'p20', 'p15', 'p10', 'accent'][i % 5] + ')"></i>';
      var title = w.pr ? 'Rekord!' : w.exDone ? 'Übung geschafft' : 'Satz ' + w.n + ' von ' + w.of;
      var played = w.played; w.played = true;
      return '<div class="gt-setwin' + (played ? ' is-skip' : '') + (w.pr ? ' is-pr' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
        '<div class="gt-setwin-card">' +
        '<div class="gt-setwin-mark"><div class="gt-win-burst" aria-hidden="true">' + burst + '</div>' +
        '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="gt-win-ring" cx="60" cy="60" r="52"/><path class="gt-win-tick" d="M38 62l15 15 30-32"/></svg></div>' +
        '<h2 class="gt-setwin-title">' + esc(title) + '</h2>' +
        '<p class="gt-setwin-sub">' + esc(w.name) + ' · ' + (w.w ? fmt(w.w) + ' kg × ' : '') + fmt(w.r) + ' Wdh</p>' +
        '<blockquote class="gt-win-quote gt-setwin-quote">' + words.map(function (x, k) {
          return '<span style="animation-delay:' + (0.55 + k * 0.06).toFixed(2) + 's">' + esc(x) + '</span>';
        }).join(' ') + '</blockquote>' +
        (state.active && state.active.restEnd ? '<p class="gt-setwin-rest">Pause <b class="js-setwin-rest">' + clock((state.active.restEnd - Date.now()) / 1000) + '</b></p>' : '') +
        '<button class="gt-btn gt-btn-accent gt-btn-big" data-act="setwin-close">Weiter</button>' +
        '<button class="gt-switchrow" data-act="setmodal-toggle" role="switch" aria-checked="true"><span>Nach jedem Satz anzeigen</span><i class="gt-switch"></i></button>' +
        '</div></div>';
    }

    function viewHistory() {
      var h = '<header><h1 class="gt-h1">Verlauf</h1></header>';
      if (!state.sessions.length) return h + '<div class="gt-empty"><b>Noch nichts geloggt</b>Abgeschlossene Trainings erscheinen hier mit allen Sätzen.</div>';
      var month = '';
      state.sessions.slice().reverse().forEach(function (s) {
        var m = new Date(s.start).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
        if (m !== month) { h += '<h2 class="gt-h2">' + esc(m) + '</h2>'; month = m; }
        var open = ui.open[s.id];
        h += '<article class="gt-card"><button class="gt-item" data-act="hist-toggle" data-id="' + s.id + '" aria-expanded="' + !!open + '"><span class="gt-grow"><span class="gt-item-title">' +
          esc(s.name) + '</span><br><span class="gt-item-sub">' + esc(new Date(s.start).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })) +
          ' · ' + Math.max(1, Math.round((s.end - s.start) / 60000)) + ' min · ' + fmtVol(volume(s)) + '</span></span><span class="gt-icon-btn">' + (open ? ICON.up : ICON.down) + '</span></button>';
        if (open) {
          h += '<div class="gt-hist-body">' + s.entries.map(function (e) {
            return '<div class="gt-hist-ex"><b>' + esc(e.name) + '</b><span>' + e.sets.map(function (x) {
              return (num(x.w) ? fmt(num(x.w)) + ' × ' : '') + fmt(num(x.r));
            }).join('  ·  ') + '</span></div>';
          }).join('') + '<button class="gt-btn gt-btn-danger gt-btn-sm" data-act="hist-del" data-id="' + s.id + '" data-confirm>Eintrag löschen</button></div>';
        }
        h += '</article>';
      });
      return h;
    }

    function chart(pts, unit) {
      var W = 320, H = 150, L = 34, R = 12, T = 12, B = 22;
      var vals = pts.map(function (p) { return p.v; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
      if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); }
      var x = function (i) { return pts.length === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (pts.length - 1); };
      var y = function (v) { return T + (hi - v) * (H - T - B) / (hi - lo); };
      var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Verlauf in ' + unit + '">';
      [lo, (lo + hi) / 2, hi].forEach(function (v) {
        s += '<line class="g" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + fmt(Math.round(v * 10) / 10) + '</text>';
      });
      var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1); }).join(' ');
      if (pts.length > 1) {
        s += '<path class="a" d="' + line + ' L' + x(pts.length - 1) + ' ' + (H - B) + ' L' + x(0) + ' ' + (H - B) + ' Z"/><path class="l" d="' + line + '"/>';
      }
      pts.forEach(function (p, i) {
        var last = i === pts.length - 1;
        if (pts.length <= 16 || last) s += '<circle class="' + (last ? 'e' : 'd') + '" cx="' + x(i) + '" cy="' + y(p.v) + '" r="' + (last ? 5 : 3) + '"/>';
      });
      var dl = function (t) { return new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }); };
      s += '<text x="' + L + '" y="' + (H - 6) + '">' + dl(pts[0].t) + '</text>';
      if (pts.length > 1) s += '<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + dl(pts[pts.length - 1].t) + '</text>';
      return s + '</svg>';
    }

    function viewProgress() {
      var h = '<header><h1 class="gt-h1">Fortschritt</h1></header>', names = {}, order = [];
      state.sessions.forEach(function (s) { s.entries.forEach(function (e) { var k = key(e.name); if (!names[k]) order.push(k); names[k] = e.name; }); });
      if (!order.length) return h + '<div class="gt-empty"><b>Noch keine Daten</b>Nach deinem ersten Training siehst du hier pro Übung, wie deine Kraft sich entwickelt.</div>';
      var k = names[ui.progKey] ? ui.progKey : order[0];
      h += '<div class="gt-chips">' + order.map(function (o) {
        return '<button class="gt-chip' + (o === k ? ' is-on' : '') + '" data-act="prog-ex" data-k="' + esc(o) + '">' + esc(names[o]) + '</button>';
      }).join('') + '</div>';
      var pts = [], topW = 0, topSet = null, count = 0, weighted = false;
      state.sessions.forEach(function (s) {
        s.entries.forEach(function (e) {
          if (key(e.name) !== k) return;
          count++;
          e.sets.forEach(function (x) { if (num(x.w) > 0) weighted = true; if (num(x.w) > topW || !topSet) { if (num(x.w) >= topW) { topW = num(x.w); topSet = x; } } });
          pts.push({ t: s.start, v: Math.max.apply(null, e.sets.map(score)), sets: e.sets });
        });
      });
      var unit = weighted ? 'kg' : 'Wdh', best = Math.max.apply(null, pts.map(function (p) { return p.v; }));
      var delta = pts.length > 1 ? pts[pts.length - 1].v - pts[0].v : 0;
      h += '<div class="gt-stats"><div class="gt-stat"><b>' + fmt(Math.round(best * 10) / 10) + '</b><span>' + (weighted ? 'kg 1RM geschätzt' : 'Wdh Bestwert') + '</span></div>' +
        '<div class="gt-stat"><b>' + (weighted ? fmt(topW) + ' × ' + fmt(num(topSet.r)) : count) + '</b><span>' + (weighted ? 'schwerster Satz' : 'Einheiten') + '</span></div>' +
        '<div class="gt-stat"><b>' + (delta > 0 ? '+' : '') + fmt(Math.round(delta * 10) / 10) + '</b><span>' + unit + ' seit Start</span></div></div>';
      h += '<section class="gt-section"><h2 class="gt-h2">' + (weighted ? 'Geschätztes 1RM pro Einheit (kg)' : 'Beste Wiederholungen pro Einheit') + '</h2><div class="gt-chart">' + chart(pts, unit) + '</div></section>';
      h += '<section class="gt-section"><h2 class="gt-h2">Letzte Einheiten</h2><div class="gt-list">' + pts.slice(-5).reverse().map(function (p) {
        return '<div class="gt-item gt-item-static"><span class="gt-grow"><span class="gt-item-title">' + esc(new Date(p.t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })) +
          '</span><br><span class="gt-item-sub">' + p.sets.map(function (x) { return (num(x.w) ? fmt(num(x.w)) + ' × ' : '') + fmt(num(x.r)); }).join(' · ') + '</span></span></div>';
      }).join('') + '</div></section>';
      return h;
    }

    function viewPlan() {
      var h = '<header><h1 class="gt-h1">Plan</h1></header>';
      state.plan.forEach(function (w) {
        var edit = ui.edit === w.id;
        h += '<article class="gt-card"><div class="gt-plan-head"><div class="gt-grow"><div class="gt-plan-title">' + esc(w.name || 'Ohne Namen') + '</div><div class="gt-item-sub">' +
          w.exercises.length + ' Übungen</div></div><button class="gt-btn gt-btn-sm' + (edit ? ' gt-btn-accent' : '') + '" data-act="w-edit" data-wid="' + w.id + '">' + (edit ? 'Fertig' : 'Bearbeiten') + '</button></div>';
        if (!edit) {
          h += '<ul class="gt-exlist" style="padding:0 16px 8px">' + w.exercises.map(function (x) {
            return '<li><span>' + esc(x.name) + '</span><span>' + esc(target(x.sets, x.reps)) + '</span></li>';
          }).join('') + '</ul>';
        } else {
          var a = ' data-wid="' + w.id + '"';
          h += '<div class="gt-edit"><label class="gt-field">Name<input class="gt-text" id="gt-wn-' + w.id + '" data-f="w-name"' + a + ' value="' + esc(w.name) + '"></label>';
          w.exercises.forEach(function (x, i) {
            var b = a + ' data-i="' + i + '"', id = 'gt-e-' + x.id;
            h += '<div class="gt-edit-ex"><div class="gt-row"><input class="gt-text gt-grow" id="' + id + '-n" aria-label="Name der Übung" data-f="name"' + b + ' value="' + esc(x.name) + '">' +
              '<button class="gt-icon-btn" data-act="ex-move" data-dir="-1"' + b + ' aria-label="Nach oben">' + ICON.up + '</button>' +
              '<button class="gt-icon-btn" data-act="ex-move" data-dir="1"' + b + ' aria-label="Nach unten">' + ICON.down + '</button></div>' +
              '<div class="gt-edit-grid"><label class="gt-field">Sätze<input class="gt-text" id="' + id + '-s" inputmode="numeric" data-f="sets"' + b + ' value="' + x.sets + '"></label>' +
              '<label class="gt-field">Wdh<input class="gt-text" id="' + id + '-r" data-f="reps"' + b + ' value="' + esc(x.reps) + '"></label>' +
              '<label class="gt-field">Pause (s)<input class="gt-text" id="' + id + '-p" inputmode="numeric" data-f="rest"' + b + ' value="' + x.rest + '"></label></div>' +
              '<label class="gt-toggle"><input type="checkbox" id="' + id + '-x" data-f="power"' + b + (x.power ? ' checked' : '') + '>Sprung oder Wurf (erst ab Woche 3)</label>' +
              '<div class="gt-row"><label class="gt-toggle gt-grow"><input type="checkbox" id="' + id + '-b" data-f="bar"' + b + (x.bar ? ' checked' : '') + '>Langhantel (Scheiben anzeigen)</label>' +
              '<button class="gt-icon-btn" data-act="ex-del"' + b + ' data-confirm aria-label="Übung löschen">' + ICON.trash + '</button></div></div>';
          });
          h += '<div class="gt-tools"><button class="gt-btn gt-btn-sm" data-act="ex-add"' + a + '>+ Übung</button>' +
            '<button class="gt-btn gt-btn-danger gt-btn-sm" data-act="w-del"' + a + ' data-confirm>Training löschen</button></div></div>';
        }
        h += '</article>';
      });
      h += '<section class="gt-section"><h2 class="gt-h2">Regeln</h2><ul class="gt-rules">' + RULES.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></section>';
      var row = function (attrs, title, sub) {
        return '<button class="gt-item" ' + attrs + '><span class="gt-grow"><span class="gt-item-title">' + title + '</span><br><span class="gt-item-sub">' + sub +
          '</span></span><span class="gt-icon-btn">' + ICON.right + '</span></button>';
      };
      h += '<button class="gt-btn" data-act="w-add">+ Training hinzufügen</button>';
      h += '<section class="gt-section"><h2 class="gt-h2">Einstellungen</h2><div class="gt-list">' +
        '<button class="gt-switchrow gt-switchrow-list" data-act="setmodal-toggle" role="switch" aria-checked="' + !!state.setModal + '"><span class="gt-grow"><span class="gt-item-title">Motivation nach jedem Satz</span><br>' +
        '<span class="gt-item-sub">Animation und Spruch nach jedem abgehakten Satz</span></span><i class="gt-switch"></i></button></div></section>';
      h += '<section class="gt-section"><h2 class="gt-h2">Verwalten</h2><div class="gt-list">' +
        row('data-act="sheet" data-sheet="plan"', 'Plan aus Text einfügen', 'Ersetzt den aktuellen Plan') +
        row('data-act="sheet" data-sheet="data"', 'Backup', 'Daten kopieren oder zurückspielen') +
        (state.ramp ? row('data-act="week-reset" data-confirm', 'Wieder bei Woche 1 starten', 'Aktuell Woche ' + week()) : '') + '</div>' +
        (opts.getStatus ? '<p class="gt-status js-status">' + esc(opts.getStatus()) + '</p>' : '') + '</section>';
      return h;
    }

    function viewSheet() {
      var h = '';
      if (ui.summary) {
        var s = ui.summary, burst = '', words = String(s.quote || '').split(' ');
        for (var i = 0; i < 14; i++) burst += '<i style="--a:' + (i * 360 / 14) + 'deg;--d:' + (70 + (i % 3) * 22) + 'px;--c:var(--gt-' + ['p25', 'p20', 'p15', 'p10', 'good', 'accent', 'pr'][i % 7] + ')"></i>';
        return '<div class="gt-win' + (s.played ? ' is-skip' : '') + '" role="dialog" aria-modal="true" aria-label="Training gespeichert">' +
          '<div class="gt-win-in">' +
          '<div class="gt-win-mark"><div class="gt-win-burst" aria-hidden="true">' + burst + '</div>' +
          '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="gt-win-ring" cx="60" cy="60" r="52"/><path class="gt-win-tick" d="M38 62l15 15 30-32"/></svg></div>' +
          '<p class="gt-eyebrow gt-win-a1">' + esc(s.name) + (s.backfilled ? ' für ' + esc(dateLabel(s.session.start)) + ' nachgetragen' : ' abgeschlossen') + '</p>' +
          '<h2 class="gt-win-title gt-win-a1">' + (s.backfilled ? 'Eingetragen.' : s.prs.length ? 'Rekord!' : 'Stark.') + '</h2>' +
          '<div class="gt-sum gt-win-a2"><div><b data-to="' + s.durationMin + '">' + s.durationMin + '</b><span>Min</span></div><div><b data-to="' + s.sets + '">' + s.sets +
          '</b><span>Sätze</span></div><div><b data-to="' + Math.round(s.volume) + '" data-vol>' + fmtVol(s.volume) + '</b><span>bewegt</span></div></div>' +
          (s.prs.length ? '<div class="gt-prlist gt-win-a3">' + s.prs.map(function (n, k) {
            return '<span class="gt-badge" style="animation-delay:' + (1.6 + k * 0.12).toFixed(2) + 's">' + esc(n) + '</span>';
          }).join('') + '</div>' : '') +
          '<blockquote class="gt-win-quote">' + words.map(function (w, k) {
            return '<span style="animation-delay:' + (2.1 + k * 0.07).toFixed(2) + 's">' + esc(w) + '</span>';
          }).join(' ') + '</blockquote>' +
          '<button class="gt-btn gt-btn-accent gt-btn-big gt-win-btn" data-act="close-sheet" style="animation-delay:' + (2.4 + words.length * 0.07).toFixed(2) + 's">Weiter</button>' +
          '</div></div>';
      } else if (ui.sheet === 'day' && ui.day != null) {
        var dayEnd = ui.day + 864e5, isToday = ui.day === dayStart(Date.now());
        var onDay = state.sessions.filter(function (x) { return x.start >= ui.day && x.start < dayEnd; });
        h = '<div><p class="gt-eyebrow">' + (isToday ? 'Heute' : 'Nachtragen') + '</p><h2 class="gt-h1">' + esc(dateLabel(ui.day, true)) + '</h2></div>';
        if (onDay.length) {
          h += '<div class="gt-section"><h3 class="gt-h2">Eingetragen</h3><div class="gt-list gt-list-sunk">' + onDay.map(function (x) {
            return '<button class="gt-item" data-act="open-session" data-id="' + x.id + '"><span class="gt-ex-tick">' + ICON.check + '</span><span class="gt-grow"><span class="gt-item-title">' + esc(x.name) +
              '</span><br><span class="gt-item-sub">' + doneSets(x) + ' Sätze · ' + fmtVol(volume(x)) + '</span></span><span class="gt-icon-btn">' + ICON.right + '</span></button>';
          }).join('') + '</div></div>';
        }
        if (state.active) {
          h += '<p class="gt-muted">' + esc(state.active.name) + ' ist noch offen. Beende oder verwirf es zuerst, dann kannst du hier etwas eintragen.</p>' +
            '<button class="gt-btn gt-btn-accent" data-act="resume">Zum offenen Training</button>';
        } else if (state.plan.length) {
          var wk = week(isToday ? 0 : ui.day);
          h += '<div class="gt-section"><h3 class="gt-h2">' + (onDay.length ? 'Weiteres Training' : 'Welches Training?') +
            (state.ramp ? ' · Woche ' + wk : '') + '</h3><div class="gt-list gt-list-sunk">' + state.plan.map(function (w) {
            return '<button class="gt-item" data-act="backfill" data-wid="' + w.id + '"><span class="gt-grow"><span class="gt-item-title">' + esc(w.name) +
              '</span><br><span class="gt-item-sub">' + effective(w, isToday ? 0 : ui.day).length + ' Übungen</span></span><span class="gt-icon-btn">' + (isToday ? ICON.play : ICON.plus) + '</span></button>';
          }).join('') + '</div></div>' +
            (isToday ? '' : '<label class="gt-field gt-field-inline">Dauer in Minuten<input class="gt-text js-bf-min" id="gt-bf-min" inputmode="numeric" value="60"></label>');
        }
        h += '<button class="gt-btn gt-btn-ghost" data-act="close-sheet">Schließen</button>';
      } else if (ui.sheet === 'plan') {
        h = '<div><h2 class="gt-h1">Plan einfügen</h2><p class="gt-muted">Eine Zeile pro Übung im Format „Name 3x8-12“. Eine Zeile ohne Sätze beginnt ein neues Training.</p></div>' +
          '<textarea class="gt-text js-plan-text" id="gt-plan-text" aria-label="Trainingsplan als Text" placeholder="Push\nBankdrücken 3x6-10\nSeitheben 3x12-15\n\nPull\nKlimmzüge 3x6-10"></textarea>' +
          '<div class="gt-tools"><button class="gt-btn gt-btn-accent" data-act="plan-apply" data-confirm>Aktuellen Plan ersetzen</button>' +
          '<button class="gt-btn gt-btn-ghost" data-act="close-sheet">Abbrechen</button></div>';
      } else if (ui.sheet === 'data') {
        h = '<div><h2 class="gt-h1">Backup</h2><p class="gt-muted">Deine Daten liegen nur in diesem Browser. Kopiere das Backup an einen sicheren Ort, oder füge ein früheres Backup ein und spiele es zurück.</p></div>' +
          '<textarea class="gt-text js-data-text" id="gt-data-text" aria-label="Backup-Daten" placeholder="Backup hier einfügen"></textarea>' +
          '<div class="gt-tools"><button class="gt-btn gt-btn-accent" data-act="data-copy">Backup kopieren</button>' +
          '<button class="gt-btn" data-act="data-apply" data-confirm>Eingefügtes Backup einspielen</button>' +
          '<button class="gt-btn gt-btn-ghost" data-act="close-sheet">Schließen</button></div>';
      }
      return h ? '<div class="gt-scrim"><div class="gt-sheet" role="dialog" aria-modal="true">' + h + '</div></div>' : '';
    }

    /* ---------- render ---------- */
    var TABS = [['home', 'Heute', ICON.home], ['history', 'Verlauf', ICON.hist], ['progress', 'Fortschritt', ICON.chart], ['plan', 'Plan', ICON.plan]];
    var VIEWS = { home: viewHome, history: viewHistory, progress: viewProgress, plan: viewPlan };
    el.innerHTML = '<div class="gt"><main class="gt-view"></main><nav class="gt-tabs" aria-label="Bereiche"></nav>' +
      '<div class="js-wo"></div><div class="js-sheet"></div><div class="js-toast" aria-live="polite"></div></div>';
    var $view = el.querySelector('.gt-view'), $tabs = el.querySelector('.gt-tabs'), $wo = el.querySelector('.js-wo'),
      $sheet = el.querySelector('.js-sheet'), $toast = el.querySelector('.js-toast');

    function render(resetScroll) {
      var top = $view.scrollTop, body = $wo.querySelector('.gt-wo-body'), wtop = body ? body.scrollTop : 0;
      $view.innerHTML = VIEWS[ui.tab]();
      $view.scrollTop = resetScroll ? 0 : top;
      $tabs.innerHTML = TABS.map(function (t) {
        return '<button class="gt-tab' + (ui.tab === t[0] ? ' is-on' : '') + '" data-act="tab" data-tab="' + t[0] + '"' + (ui.tab === t[0] ? ' aria-current="page"' : '') + '>' + t[2] + t[1] + '</button>';
      }).join('');
      var showWo = !!(state.active && ui.workoutOpen);
      if (showWo) {
        var had = !!body;
        $wo.innerHTML = viewWorkout();
        if (had) { $wo.firstChild.style.animation = 'none'; $wo.querySelector('.gt-wo-body').scrollTop = wtop; }
      } else $wo.innerHTML = '';
      $sheet.innerHTML = viewSheet();
      if (ui.summary && !ui.summary.played) { ui.summary.played = true; countUp(); }
      tick();
    }
    function countUp() {
      var win = el.querySelector('.gt-win'); if (!win) return;
      var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var nums = win.querySelectorAll('[data-to]'), t0 = 0, delay = 900, dur = 900;
      var show = function (k) {
        for (var i = 0; i < nums.length; i++) {
          var n = nums[i], v = +n.getAttribute('data-to') * k;
          n.textContent = n.hasAttribute('data-vol') ? fmtVol(v) : String(Math.round(v));
        }
      };
      if (reduce) return show(1);
      show(0);
      var step = function (now) {
        if (!win.isConnected) return;
        if (win.classList.contains('is-skip')) return show(1);
        if (!t0) t0 = now;
        var k = Math.min(1, Math.max(0, (now - t0 - delay) / dur));
        show(1 - Math.pow(1 - k, 3));
        if (k < 1) root.requestAnimationFrame(step);
      };
      root.requestAnimationFrame(step);
    }
    function renderToast() { $toast.innerHTML = ui.toast ? '<div class="gt-toast">' + esc(ui.toast) + '</div>' : ''; }
    function tick() {
      var a = state.active;
      if (!a) return;
      var now = Date.now(), els = el.querySelectorAll('.js-elapsed');
      for (var i = 0; i < els.length; i++) els[i].textContent = clock((now - a.start) / 1000);
      var rest = el.querySelector('.js-rest');
      if (!rest) return;
      var left = (a.restEnd - now) / 1000;
      if (a.restEnd && left <= 0) {
        a.restEnd = 0; save();
        try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* optional */ }
        beep();
      }
      rest.hidden = !a.restEnd;
      if (a.restEnd) {
        rest.querySelector('.js-rest-time').textContent = clock(left);
        var sr = el.querySelector('.js-setwin-rest'); if (sr) sr.textContent = clock(left);
        rest.querySelector('.js-rest-fill').style.width = Math.max(0, Math.min(100, (1 - left / a.restTotal) * 100)) + '%';
      }
    }

    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('keydown', onKey);
    el.addEventListener('focusin', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    var timer = setInterval(tick, 1000);
    render();

    return {
      getState: function () { return JSON.parse(JSON.stringify(state)); },
      getStats: getStats,
      refreshStatus: function () { var s = el.querySelector('.js-status'); if (s && opts.getStatus) s.textContent = opts.getStatus(); },
      reload: function () { state = load(); if (!state.active) ui.workoutOpen = false; render(); },
      setPlanFromText: function (text) { var p = parsePlan(text); if (p.length) { state.plan = p; save(); render(); } return p.length; },
      destroy: function () {
        clearInterval(timer); releaseAwake();
        el.removeEventListener('click', onClick); el.removeEventListener('input', onInput); el.removeEventListener('keydown', onKey);
        el.removeEventListener('focusin', onFocus); document.removeEventListener('visibilitychange', onVisible);
        el.innerHTML = '';
      }
    };
  }

  var api = { mount: mount, parsePlan: parsePlan, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GymTracker = api;
})(typeof window !== 'undefined' ? window : globalThis);
