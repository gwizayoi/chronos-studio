/* ==========================================================================
   CHRONOS STUDIO — Ultimate Personal Productivity & 18-Month Film OS Engine
   ========================================================================== */

(function () {
  'use strict';

  const { STORAGE_KEY, formatDateISO, addDaysISO, createDefaultState } = window.CHRONOS_DATA;

  let state = loadState();
  const ui = {
    view: 'calendar',
    calSub: 'month',
    calAnchor: formatDateISO(new Date()),
    tasksSub: 'list',
    tasksFilterProj: 'all',
    tasksSearch: '',
    selectedTaskId: null,
    projectsSub: 'cards',
    kanbanProjFilter: 'all',
    roadmapSub: 'phases',
    shiftMonthAnchor: formatDateISO(new Date()),
    shiftBrush: 'sh_dy',
    isPaintingShifts: false,
    noteSearch: '',
    lastAiUndo: null,
    activeAlert: null,
    snoozedUntil: {},
    triggeredAlerts: {},
    cmdIndex: 0,
    cmdMatches: [],
    alertChimeInterval: null,
    lastFocusedEl: null
  };

  const focusTimer = {
    mode: 'pomodoro',
    running: false,
    durationSec: 25 * 60,
    remainingSec: 25 * 60,
    elapsedSec: 0,
    taskId: '',
    rhythmCategory: 'making',
    intervalId: null,
    sound: 'off',
    volume: 0.35
  };

  // Offline Web Audio Engine (Rain, Brown, White, Film Drone + Chimes)
  const audioEngine = {
    ctx: null,
    nodes: [],
    gain: null,
    ensureCtx() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    stopAmbient() {
      this.nodes.forEach((n) => { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch (e) {} });
      this.nodes = [];
      this.gain = null;
    },
    startAmbient(type, volume) {
      this.stopAmbient();
      if (type === 'off') return;
      const ctx = this.ensureCtx();
      if (!ctx) return;

      const master = ctx.createGain();
      master.gain.value = Math.max(0.01, Math.min(1, volume)) * 0.25;
      master.connect(ctx.destination);
      this.gain = master;

      if (type === 'drone') {
        [110, 164.81, 220].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = idx === 0 ? 'sine' : 'triangle';
          osc.frequency.value = freq;
          g.gain.value = idx === 0 ? 0.45 : 0.18;
          osc.connect(g);
          g.connect(master);
          osc.start();
          this.nodes.push(osc, g);
        });
        return;
      }

      const bufferSize = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (type === 'brown') {
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 3.2;
        } else if (type === 'rain') {
          data[i] = (lastOut + 0.08 * white) / 1.08;
          lastOut = data[i];
          data[i] *= 1.6;
        } else {
          data[i] = white * 0.55;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      if (type === 'rain') { filter.type = 'bandpass'; filter.frequency.value = 1100; filter.Q.value = 0.6; }
      else if (type === 'brown') { filter.type = 'lowpass'; filter.frequency.value = 420; }
      else { filter.type = 'lowpass'; filter.frequency.value = 3400; }

      src.connect(filter);
      filter.connect(master);
      src.start();
      this.nodes.push(src, filter, master);
    },
    setVolume(vol) {
      if (this.gain) this.gain.gain.value = Math.max(0.01, Math.min(1, vol)) * 0.25;
    },
    playChime(urgent) {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const notes = urgent ? [587.33, 880, 1174.66] : [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.14;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.48);
      });
    }
  };

  function mergeWithDefaults(parsed) {
    const def = createDefaultState();
    const p = parsed && typeof parsed === 'object' ? parsed : {};
    return {
      ...def,
      ...p,
      settings: { ...def.settings, ...(p.settings || {}) },
      calendars: Array.isArray(p.calendars) && p.calendars.length ? p.calendars : def.calendars,
      shiftTemplates: Array.isArray(p.shiftTemplates) && p.shiftTemplates.length ? p.shiftTemplates : def.shiftTemplates,
      shifts: p.shifts && typeof p.shifts === 'object' ? p.shifts : def.shifts,
      projects: Array.isArray(p.projects) && p.projects.length ? p.projects : def.projects,
      habits: Array.isArray(p.habits) ? p.habits : def.habits,
      notes: Array.isArray(p.notes) ? p.notes : def.notes,
      countdowns: Array.isArray(p.countdowns) ? p.countdowns : def.countdowns,
      focusLogs: Array.isArray(p.focusLogs) ? p.focusLogs : def.focusLogs,
      roadmap: {
        ...def.roadmap,
        ...(p.roadmap || {}),
        statusCard: { ...def.roadmap.statusCard, ...((p.roadmap && p.roadmap.statusCard) || {}) },
        rhythm: {
          ...def.roadmap.rhythm,
          ...((p.roadmap && p.roadmap.rhythm) || {}),
          drafts: { ...def.roadmap.rhythm.drafts, ...((p.roadmap && p.roadmap.rhythm && p.roadmap.rhythm.drafts) || {}) },
          rules: { ...def.roadmap.rhythm.rules, ...((p.roadmap && p.roadmap.rhythm && p.roadmap.rhythm.rules) || {}) }
        }
      }
    };
  }

  function loadState() {
    const def = createDefaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      return mergeWithDefaults(JSON.parse(raw));
    } catch (err) {
      return def;
    }
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { toast('Storage limit reached — export a JSON backup in Settings.', 'warn'); }
  }

  function applyTheme() {
    const root = document.documentElement;
    root.setAttribute('data-theme', state.settings.theme || 'obsidian');
    root.setAttribute('data-accent', state.settings.accent || 'indigo');
    const themeColorMap = { obsidian: '#0b0e13', oled: '#000000', light: '#f3f5f9' };
    const meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', themeColorMap[state.settings.theme] || '#0b0e13');
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; }
  function parseISO(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
  function todayStr() { return formatDateISO(new Date()); }
  function daysBetween(isoA, isoB) { return Math.round((parseISO(isoB) - parseISO(isoA)) / 86400000); }
  function slideDate(baseISO) { return addDaysISO(baseISO, state.roadmap.slideDays || 0); }
  function timeToMin(hhmm) { if (!hhmm) return 0; const [h, m] = hhmm.split(':').map(Number); return (h || 0) * 60 + (m || 0); }
  function minToTime(mins) { const w = ((mins % 1440) + 1440) % 1440; return `${String(Math.floor(w / 60)).padStart(2, '0')}:${String(w % 60).padStart(2, '0')}`; }

  function formatTime(hhmm) {
    if (!hhmm) return '';
    if (state.settings.timeFormat === '24h') return hhmm;
    const [h, m] = hhmm.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  }

  function formatReadableDate(iso) {
    return parseISO(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  function getTzParts(tz, dateObj) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(dateObj);
    const map = {};
    parts.forEach((p) => { if (p.type !== 'literal') map[p.type] = Number(p.value); });
    return map;
  }

  function getTzOffsetMinutes(tz, dateObj) {
    const p = getTzParts(tz, dateObj);
    const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
    return Math.round((asUTC - dateObj.getTime()) / 60000);
  }

  function getNowInPrimaryTz() {
    const now = new Date();
    try {
      const tz = state.settings.primaryTz || 'Europe/London';
      const p = getTzParts(tz, now);
      const hr = p.hour % 24;
      const dateISO = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
      return { dateISO, minutes: hr * 60 + p.minute };
    } catch (e) {
      return { dateISO: formatDateISO(now), minutes: now.getHours() * 60 + now.getMinutes() };
    }
  }

  function getSecondaryTzLabel(hour24, anchorISO) {
    try {
      const refISO = anchorISO || todayStr();
      const [y, m, d] = refISO.split('-').map(Number);
      const tz1 = state.settings.primaryTz || 'Europe/London';
      const tz2 = state.settings.secondaryTz || 'America/New_York';
      const utcGuess = new Date(Date.UTC(y, m - 1, d, hour24, 0, 0));
      const off1 = getTzOffsetMinutes(tz1, utcGuess);
      const exactUTC = new Date(utcGuess.getTime() - off1 * 60000);
      const p2 = getTzParts(tz2, exactUTC);
      const h2 = p2.hour % 24, min2 = p2.minute;
      if (state.settings.timeFormat === '24h') {
        return `${String(h2).padStart(2, '0')}:${String(min2).padStart(2, '0')}`;
      }
      const suf = h2 >= 12 ? 'p' : 'a';
      const h12 = h2 % 12 || 12;
      return min2 ? `${h12}:${String(min2).padStart(2, '0')}${suf}` : `${h12}${suf}`;
    } catch (e) { return ''; }
  }

  function getShiftForDate(iso) {
    const tplId = state.shifts[iso];
    return tplId ? (state.shiftTemplates.find((t) => t.id === tplId) || null) : null;
  }

  function getShiftIntervalsForDate(iso) {
    const intervals = [];
    const prev = getShiftForDate(addDaysISO(iso, -1));
    if (prev) {
      const ps = timeToMin(prev.start), pe = timeToMin(prev.end);
      if (pe <= ps && pe > 0) intervals.push({ shift: prev, startMin: 0, endMin: pe, isSpillover: true });
    }
    const sh = getShiftForDate(iso);
    if (sh) {
      const s = timeToMin(sh.start), e = timeToMin(sh.end);
      intervals.push({ shift: sh, startMin: s, endMin: e <= s ? 1440 : e, isSpillover: false });
    }
    return intervals;
  }

  function shiftDurationHours(tpl) {
    let start = timeToMin(tpl.start), end = timeToMin(tpl.end);
    if (end <= start) end += 1440;
    return Math.max(0, (end - start - (tpl.breakMin || 0)) / 60);
  }

  function checkShiftConflict(iso, startTime, endTime) {
    if (!startTime) return null;
    const intervals = getShiftIntervalsForDate(iso);
    if (!intervals.length) return null;
    const evS = timeToMin(startTime);
    let evE = endTime ? timeToMin(endTime) : evS + 60;
    if (evE <= evS) evE = 1440;
    const hit = intervals.find((iv) => evS < iv.endMin && evE > iv.startMin);
    return hit ? hit.shift : null;
  }

  function findFreeSlot(iso, durationMin) {
    const dur = durationMin || 60;
    const items = getCalendarItemsForDate(iso).filter((it) => it.startTime && !it.allDay);
    const busy = items.map((it) => {
      const s = timeToMin(it.startTime);
      let e = it.endTime ? timeToMin(it.endTime) : s + 60;
      if (e <= s) e = 1440;
      return [s, e];
    });
    getShiftIntervalsForDate(iso).forEach((iv) => busy.push([iv.startMin, iv.endMin]));
    for (let t = 6 * 60; t + dur <= 23 * 60; t += 30) {
      const end = t + dur;
      if (!busy.some(([bs, be]) => t < be && end > bs)) return { startTime: minToTime(t), endTime: minToTime(end), foundFree: true, conflict: false };
    }
    const fallbackStart = '19:00', fallbackEnd = minToTime(19 * 60 + dur);
    return { startTime: fallbackStart, endTime: fallbackEnd, foundFree: false, conflict: !!checkShiftConflict(iso, fallbackStart, fallbackEnd) };
  }

  function isCalendarVisible(calId) { const c = state.calendars.find((x) => x.id === calId); return c ? c.visible : true; }
  function getCalendarColor(calId) { const c = state.calendars.find((x) => x.id === calId); return c ? c.color : '#6366f1'; }

  function eventMatchesDate(ev, iso) {
    if (iso < ev.date) return false;
    if (ev.date === iso) return true;
    const rec = ev.recurrence || 'none';
    if (rec === 'none') return false;
    const d = parseISO(iso), start = parseISO(ev.date), dow = d.getDay();
    if (rec === 'daily') return true;
    if (rec === 'weekdays') return dow >= 1 && dow <= 5;
    if (rec === 'weekly') return (Array.isArray(ev.recurrenceDays) && ev.recurrenceDays.length) ? ev.recurrenceDays.includes(dow) : dow === start.getDay();
    if (rec === 'monthly') return d.getDate() === start.getDate();
    if (rec === 'yearly') return d.getDate() === start.getDate() && d.getMonth() === start.getMonth();
    return false;
  }

  function getCalendarItemsForDate(iso) {
    const items = [];
    state.events.forEach((ev) => {
      if (!isCalendarVisible(ev.calendarId)) return;
      if (eventMatchesDate(ev, iso)) {
        items.push({
          kind: 'event', id: ev.id, title: ev.title, date: iso,
          startTime: ev.startTime, endTime: ev.endTime,
          color: getCalendarColor(ev.calendarId), calendarId: ev.calendarId,
          conflict: !!checkShiftConflict(iso, ev.startTime, ev.endTime), raw: ev
        });
      }
    });
    state.tasks.forEach((t) => {
      if (t.scheduledDate !== iso || t.status === 'wont-do') return;
      const layerId = t.projectId === 'proj_life' ? 'cal_personal' : 'cal_film';
      if (!isCalendarVisible(layerId)) return;
      const st = t.scheduledStart || '18:00';
      const endT = minToTime(timeToMin(st) + (t.durationMin || 45));
      const proj = state.projects.find((p) => p.id === t.projectId);
      items.push({
        kind: 'task', id: t.id, title: `${t.status === 'done' ? '✓ ' : ''}${t.title}`,
        date: iso, startTime: st, endTime: endT,
        color: proj ? proj.color : '#6366f1',
        conflict: !!checkShiftConflict(iso, st, endT), raw: t
      });
    });
    if (isCalendarVisible('cal_gates')) {
      state.roadmap.phases.forEach((ph) => {
        if (slideDate(ph.gate.baseDate) === iso) {
          items.push({ kind: 'gate', id: ph.gate.id, title: `◆ ${ph.gate.title}`, date: iso, allDay: true, color: '#f59e0b', raw: ph.gate });
        }
      });
      state.roadmap.freezeDays.forEach((fr) => {
        if (slideDate(fr.baseDate) === iso) {
          items.push({ kind: 'freeze', id: fr.id, title: `❄ ${fr.title}`, date: iso, allDay: true, color: '#a855f7', raw: fr });
        }
      });
    }
    state.projects.forEach((p) => {
      const layerId = p.id === 'proj_life' ? 'cal_personal' : 'cal_film';
      if (!isCalendarVisible(layerId)) return;
      (p.milestones || []).forEach((ms) => {
        if (!ms.id.startsWith('ms_g') && ms.date === iso) {
          items.push({ kind: 'milestone', id: ms.id, title: `◆ ${ms.title} (${p.name})`, date: iso, allDay: true, color: p.color, raw: ms });
        }
      });
    });
    items.sort((a, b) => (a.allDay && !b.allDay ? -1 : !a.allDay && b.allDay ? 1 : timeToMin(a.startTime) - timeToMin(b.startTime)));
    return items;
  }

  function toast(msg, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    const dotColor = type === 'error' ? 'var(--red)' : type === 'warn' ? 'var(--amber)' : 'var(--green)';
    el.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${dotColor};flex-shrink:0"></span><span>${esc(msg)}</span>`;
    container.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; el.style.transition = 'all 0.2s ease'; setTimeout(() => el.remove(), 220); }, 3200);
  }

  const NAV_ITEMS = [
    { id: 'calendar',  label: 'Calendar',        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>' },
    { id: 'tasks',     label: 'Tasks & Matrix',  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
    { id: 'shifts',    label: 'Work Shifts',     icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>' },
    { id: 'projects',  label: 'Projects',        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>' },
    { id: 'roadmap',   label: '18-Month Plan',   icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>' },
    { id: 'focus',     label: 'Focus & Habits',  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4"/><path d="M12 18v4"/><path d="M4.93 4.93l2.83 2.83"/><path d="M16.24 16.24l2.83 2.83"/><path d="M2 12h4"/><path d="M18 12h4"/></svg>' },
    { id: 'notes',     label: 'Notes & Gates',   icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' },
    { id: 'analytics', label: 'Insights',        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>' },
    { id: 'settings',  label: 'Sync & Settings', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>' }
  ];

  function getNavBadge(id) {
    if (id === 'tasks') return state.tasks.filter((t) => t.status === 'todo' || t.status === 'in-progress').length;
    if (id === 'roadmap') return `${state.roadmap.phases.filter((p) => p.gate.passed).length}/7`;
    if (id === 'shifts') return Object.keys(state.shifts).filter((k) => k.startsWith(ui.shiftMonthAnchor.slice(0, 7))).length;
    return '';
  }

  function renderNav() {
    const sb = document.getElementById('sidebarNav');
    sb.innerHTML = NAV_ITEMS.map((item) => {
      const badge = getNavBadge(item.id);
      return `<button class="nav-item ${ui.view === item.id ? 'active' : ''}" data-view="${item.id}">${item.icon}<span class="nav-label">${item.label}</span>${badge !== '' ? `<span class="nav-badge">${badge}</span>` : ''}</button>`;
    }).join('');
    sb.querySelectorAll('.nav-item').forEach((btn) => { btn.onclick = () => setView(btn.dataset.view); });

    const layers = document.getElementById('calendarLayersList');
    layers.innerHTML = state.calendars.map((c) => `
      <div class="layer-toggle ${c.visible ? '' : 'off'}" data-cal-id="${c.id}">
        <span class="layer-dot" style="background:${c.color}"></span>
        <span class="truncate" style="flex:1">${esc(c.name)}</span>
        <span style="font-size:10px;color:var(--text-muted)">${esc(c.source)}</span>
      </div>`).join('');
    layers.querySelectorAll('.layer-toggle').forEach((el) => {
      el.onclick = () => { const cal = state.calendars.find((x) => x.id === el.dataset.calId); if (cal) { cal.visible = !cal.visible; saveState(); renderAll(); } };
    });

    const mnav = document.getElementById('mobileNav');
    const primaryMobile = ['calendar', 'tasks', 'shifts', 'roadmap'];
    const mobileLabels = { calendar: 'Calendar', tasks: 'Tasks', shifts: 'Shifts', roadmap: 'Roadmap' };
    mnav.innerHTML = primaryMobile.map((id) => {
      const it = NAV_ITEMS.find((x) => x.id === id);
      return `<button class="mnav-btn ${ui.view === id ? 'active' : ''}" data-view="${id}">${it.icon}<span>${mobileLabels[id]}</span></button>`;
    }).join('') + `<button class="mnav-btn ${!primaryMobile.includes(ui.view) ? 'active' : ''}" id="btnMobileMore"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg><span>More</span></button>`;
    mnav.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => setView(b.dataset.view); });
    const moreBtn = document.getElementById('btnMobileMore');
    if (moreBtn) moreBtn.onclick = openMoreSheet;
  }

  function renderCountdownRibbon() {
    const ribbon = document.getElementById('countdownRibbon');
    if (!state.settings.showCountdownRibbon) { ribbon.classList.add('hidden'); return; }
    ribbon.classList.remove('hidden');
    const today = todayStr(), list = [];
    state.roadmap.phases.forEach((ph) => {
      if (!ph.gate.passed) { const target = slideDate(ph.gate.baseDate); list.push({ id: ph.gate.id, title: ph.gate.title, date: target, days: daysBetween(today, target), isGate: true }); }
    });
    state.countdowns.filter((c) => c.pinned).forEach((c) => list.push({ id: c.id, title: c.title, date: c.date, days: daysBetween(today, c.date), isGate: false }));
    list.sort((a, b) => a.days - b.days);
    ribbon.innerHTML = `<span style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted);flex-shrink:0">Countdowns</span>` +
      list.slice(0, 6).map((it) => `<div class="cd-pill ${it.days <= 14 ? 'urgent' : ''}" data-cd-target="${it.isGate ? 'roadmap' : 'notes'}" title="${esc(it.title)} — ${it.date}"><span class="cd-pill-days">${it.days < 0 ? Math.abs(it.days) + 'd ago' : it.days === 0 ? 'TODAY' : it.days + 'd'}</span><span class="cd-pill-label">${it.isGate ? '◆ ' : ''}${esc(it.title)}</span></div>`).join('') +
      (state.roadmap.slideDays ? `<span class="badge badge-amber">Slide: +${state.roadmap.slideDays / 7}w</span>` : '');
    ribbon.querySelectorAll('.cd-pill').forEach((el) => { el.onclick = () => setView(el.dataset.cdTarget); });
  }

  function setView(v) { ui.view = v; closeMoreSheet(); renderAll(); }

  function renderAll() {
    applyTheme(); renderNav(); renderCountdownRibbon(); updateSidebarFocusUI();
    const main = document.getElementById('mainContent');
    if (ui.view === 'calendar') renderCalendarView(main);
    else if (ui.view === 'tasks') renderTasksView(main);
    else if (ui.view === 'shifts') renderShiftsView(main);
    else if (ui.view === 'projects') renderProjectsView(main);
    else if (ui.view === 'roadmap') renderRoadmapView(main);
    else if (ui.view === 'focus') renderFocusView(main);
    else if (ui.view === 'notes') renderNotesView(main);
    else if (ui.view === 'analytics') renderAnalyticsView(main);
    else if (ui.view === 'settings') renderSettingsView(main);
  }

  // ==================== VIEW 1: CALENDAR ====================
  function renderCalendarView(main) {
    const anchor = parseISO(ui.calAnchor);
    const titleLabel = ui.calSub === 'day'
      ? anchor.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : anchor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const showArrange = state.settings.showArrangeSidebar && (ui.calSub === 'week' || ui.calSub === 'day' || ui.calSub === 'month');

    let dayCmdHTML = '';
    if (ui.calSub === 'day') {
      const sh = isCalendarVisible('cal_shifts') ? getShiftForDate(ui.calAnchor) : null;
      const spillover = isCalendarVisible('cal_shifts') ? getShiftIntervalsForDate(ui.calAnchor).find((iv) => iv.isSpillover) : null;
      const dayItems = getCalendarItemsForDate(ui.calAnchor);
      const gatesFreeze = dayItems.filter((it) => it.kind === 'gate' || it.kind === 'freeze');
      const confCount = dayItems.filter((it) => it.conflict).length;
      dayCmdHTML = `<div class="day-cmd-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${sh ? `<span class="shift-chip" style="background:${sh.color}">${esc(sh.code)}</span><strong style="font-size:12.5px">${esc(sh.name)} (${sh.start}–${sh.end})</strong>` : `<span class="badge badge-green">Day Off — Open for Making</span>`}
          ${spillover ? `<span class="badge badge-purple">Overnight tail until ${minToTime(spillover.endMin)}</span>` : ''}
          <span class="badge">${dayItems.length} item${dayItems.length === 1 ? '' : 's'}</span>
          ${confCount ? `<span class="badge badge-p1">⚠ ${confCount} conflict${confCount === 1 ? '' : 's'}</span>` : ''}
          ${gatesFreeze.map((g) => `<span class="badge ${g.kind === 'gate' ? 'badge-amber' : 'badge-purple'}">${esc(g.title)}</span>`).join('')}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-xs btn-secondary" id="dayCmdPlan">Plan Day</button>
          <button class="btn btn-xs btn-primary" id="dayCmdSmart">Smart Plan</button>
        </div>
      </div>`;
    }

    main.innerHTML = `
      <div class="view-header">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="segmented"><button class="seg-btn" id="calPrev">&lsaquo;</button><button class="seg-btn" id="calToday">Today</button><button class="seg-btn" id="calNext">&rsaquo;</button></div>
          <h1 class="view-title">${esc(titleLabel)}</h1>
          <button class="btn btn-xs btn-ghost" id="calJump2027">Jan 2027</button>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="segmented">${[['month', 'Month'], ['week', 'Week'], ['day', 'Day Command'], ['agenda', 'Agenda']].map(([m, lbl]) => `<button class="seg-btn ${ui.calSub === m ? 'active' : ''}" data-csub="${m}">${lbl}</button>`).join('')}</div>
          <button class="btn btn-xs ${state.settings.showArrangeSidebar ? 'btn-primary' : 'btn-ghost'}" id="btnToggleArrange">Arrange Tasks</button>
          ${(ui.calSub === 'week' || ui.calSub === 'day') ? `<button class="btn btn-xs ${state.settings.showSecondaryTz ? 'btn-secondary' : 'btn-ghost'}" id="btnToggleTz">2nd TZ</button>` : ''}
        </div>
      </div>
      ${dayCmdHTML}
      <div class="cal-layout ${showArrange ? 'with-arrange' : ''}"><div id="calCanvas"></div>${showArrange ? renderArrangeSidebarHTML() : ''}</div>`;

    document.getElementById('calPrev').onclick = () => shiftCalAnchor(-1);
    document.getElementById('calNext').onclick = () => shiftCalAnchor(1);
    document.getElementById('calToday').onclick = () => { ui.calAnchor = todayStr(); renderAll(); };
    document.getElementById('calJump2027').onclick = () => { ui.calAnchor = '2027-01-01'; renderAll(); };
    document.querySelectorAll('[data-csub]').forEach((b) => { b.onclick = () => { ui.calSub = b.dataset.csub; renderAll(); }; });
    document.getElementById('btnToggleArrange').onclick = () => { state.settings.showArrangeSidebar = !state.settings.showArrangeSidebar; saveState(); renderAll(); };
    const tzBtn = document.getElementById('btnToggleTz');
    if (tzBtn) tzBtn.onclick = () => { state.settings.showSecondaryTz = !state.settings.showSecondaryTz; saveState(); renderAll(); };
    const dcp = document.getElementById('dayCmdPlan');
    if (dcp) dcp.onclick = openDailyReviewModal;
    const dcs = document.getElementById('dayCmdSmart');
    if (dcs) dcs.onclick = runSmartPlan;

    const canvas = document.getElementById('calCanvas');
    if (ui.calSub === 'month') renderMonthGrid(canvas);
    else if (ui.calSub === 'week') renderTimeGrid(canvas, 7);
    else if (ui.calSub === 'day') renderTimeGrid(canvas, 1);
    else renderAgendaList(canvas);
    if (showArrange) bindArrangeSidebarEvents();
  }

  function shiftCalAnchor(dir) {
    const d = parseISO(ui.calAnchor);
    if (ui.calSub === 'month') { d.setMonth(d.getMonth() + dir); ui.calAnchor = formatDateISO(d); }
    else if (ui.calSub === 'week') ui.calAnchor = addDaysISO(ui.calAnchor, dir * 7);
    else ui.calAnchor = addDaysISO(ui.calAnchor, dir);
    renderAll();
  }

  function renderArrangeSidebarHTML() {
    const unscheduled = state.tasks.filter((t) => (t.status === 'todo' || t.status === 'in-progress') && !t.scheduledDate);
    return `<aside class="arrange-panel">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div><div style="font-weight:700;font-size:13px">Arrange Tasks</div><div style="font-size:11px;color:var(--text-muted)">Drag onto a slot or tap Auto-Slot</div></div>
        <span class="badge">${unscheduled.length}</span>
      </div>
      ${unscheduled.length === 0 ? `<div class="muted" style="font-size:12px;padding:12px 0;text-align:center">All active tasks are scheduled!</div>` :
        unscheduled.map((t) => {
          const p = state.projects.find((x) => x.id === t.projectId);
          return `<div class="arrange-task-item" draggable="true" data-drag-task="${t.id}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span><span style="font-size:10.5px;color:var(--text-muted)">${t.durationMin || 45}m</span></div>
            <div style="font-size:12.5px;font-weight:600;line-height:1.3">${esc(t.title)}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px"><span style="font-size:10.5px;color:${p ? p.color : 'var(--text-muted)'}">${p ? esc(p.name) : ''}</span><button class="btn btn-xs btn-ghost" data-autoslot="${t.id}">Auto-Slot</button></div>
          </div>`;
        }).join('')}
    </aside>`;
  }

  function bindArrangeSidebarEvents() {
    document.querySelectorAll('[data-drag-task]').forEach((el) => {
      el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/chronos-task', el.dataset.dragTask); e.dataTransfer.effectAllowed = 'move'; });
    });
    document.querySelectorAll('[data-autoslot]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const t = state.tasks.find((x) => x.id === btn.dataset.autoslot);
        if (!t) return;
        const today = todayStr();
        let targetDate = ui.calAnchor;
        if (ui.calSub === 'month' && ui.calAnchor.slice(0, 7) === today.slice(0, 7)) targetDate = today;
        else if (ui.calSub === 'week' && getWeekStartISO(ui.calAnchor, state.settings.weekStart) === getWeekStartISO(today, state.settings.weekStart)) targetDate = today;
        const slot = findFreeSlot(targetDate, t.durationMin || 45);
        t.scheduledDate = targetDate; t.scheduledStart = slot.startTime;
        saveState();
        toast(slot.conflict ? `Scheduled "${t.title}" on ${targetDate} at ${formatTime(slot.startTime)} (⚠ overlaps shift)` : `Scheduled "${t.title}" on ${targetDate} at ${formatTime(slot.startTime)}`, slot.conflict ? 'warn' : 'ok');
        renderAll();
      };
    });
  }

  function handleCalendarMoveDrop(payloadStr, targetISO, targetTime) {
    try {
      const payload = JSON.parse(payloadStr);
      if (!payload || !payload.id) return false;
      if (payload.kind === 'event') {
        const ev = state.events.find((x) => x.id === payload.id);
        if (!ev) return false;
        let dur = timeToMin(ev.endTime) - timeToMin(ev.startTime);
        if (dur <= 0) dur += 1440;
        const startT = targetTime || ev.startTime || '18:00';
        const endT = minToTime(timeToMin(startT) + (dur || 60));
        ev.date = targetISO; ev.startTime = startT; ev.endTime = endT;
        const conf = checkShiftConflict(targetISO, startT, endT);
        saveState();
        toast(conf ? `Moved "${ev.title}" to ${targetISO} ${formatTime(startT)} (⚠ overlaps ${conf.name})` : `Moved "${ev.title}" to ${targetISO} ${formatTime(startT)}`, conf ? 'warn' : 'ok');
        renderAll();
        return true;
      }
      if (payload.kind === 'task') {
        const t = state.tasks.find((x) => x.id === payload.id);
        if (!t) return false;
        const startT = targetTime || findFreeSlot(targetISO, t.durationMin || 45).startTime;
        const endT = minToTime(timeToMin(startT) + (t.durationMin || 45));
        t.scheduledDate = targetISO; t.scheduledStart = startT;
        const conf = checkShiftConflict(targetISO, startT, endT);
        saveState();
        toast(conf ? `Moved "${t.title}" to ${targetISO} ${formatTime(startT)} (⚠ overlaps ${conf.name})` : `Moved "${t.title}" to ${targetISO} ${formatTime(startT)}`, conf ? 'warn' : 'ok');
        renderAll();
        return true;
      }
    } catch (e) {}
    return false;
  }

  function renderMonthGrid(canvas) {
    const anchor = parseISO(ui.calAnchor), year = anchor.getFullYear(), month = anchor.getMonth();
    const firstOfMonth = new Date(year, month, 1), ws = state.settings.weekStart;
    let offset = firstOfMonth.getDay() - ws; if (offset < 0) offset += 7;
    const startGrid = new Date(year, month, 1 - offset);
    const dows = ws === 1 ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const today = todayStr();

    let cellsHTML = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(startGrid.getFullYear(), startGrid.getMonth(), startGrid.getDate() + i);
      const iso = formatDateISO(d), isOther = d.getMonth() !== month, isToday = iso === today;
      const sh = isCalendarVisible('cal_shifts') ? getShiftForDate(iso) : null;
      const items = getCalendarItemsForDate(iso);
      cellsHTML += `<div class="month-cell ${isOther ? 'other-month' : ''} ${isToday ? 'today' : ''}" data-cal-day="${iso}">
        <div class="month-cell-top"><span class="day-num">${d.getDate()}</span>${sh ? `<span class="shift-chip" style="background:${sh.color}" title="${esc(sh.name)} ${sh.start}-${sh.end}">${esc(sh.code)}</span>` : ''}</div>
        ${items.slice(0, 3).map((it) => `<div class="cal-pill ${it.kind === 'gate' ? 'gate' : it.kind === 'freeze' ? 'freeze' : ''} ${it.conflict ? 'conflict' : ''}" style="border-left-color:${it.color}" ${(it.kind === 'event' || it.kind === 'task') ? 'draggable="true"' : ''} data-item-kind="${it.kind}" data-item-id="${it.id}" data-item-date="${iso}">${it.startTime && !it.allDay ? `<span class="tabular" style="opacity:0.75;margin-right:3px">${formatTime(it.startTime)}</span>` : ''}${esc(it.title)}</div>`).join('')}
        ${items.length > 3 ? `<div style="font-size:10px;color:var(--text-muted);padding-left:4px">+${items.length - 3} more</div>` : ''}
      </div>`;
    }
    canvas.innerHTML = `<div class="month-grid-head">${dows.map((w) => `<div class="month-dow">${w}</div>`).join('')}</div><div class="month-grid">${cellsHTML}</div>`;

    canvas.querySelectorAll('.cal-pill[draggable="true"]').forEach((pill) => {
      pill.addEventListener('dragstart', (e) => {
        e.stopPropagation();
        e.dataTransfer.setData('text/chronos-cal-move', JSON.stringify({ kind: pill.dataset.itemKind, id: pill.dataset.itemId }));
        e.dataTransfer.effectAllowed = 'move';
      });
    });
    canvas.querySelectorAll('.month-cell').forEach((cell) => {
      const iso = cell.dataset.calDay;
      cell.onclick = (e) => { if (!e.target.closest('.cal-pill')) { ui.calAnchor = iso; openEventModal(null, iso, '18:00'); } };
      cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('drag-over'); });
      cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
      cell.addEventListener('drop', (e) => {
        e.preventDefault(); cell.classList.remove('drag-over');
        const moveData = e.dataTransfer.getData('text/chronos-cal-move');
        if (moveData && handleCalendarMoveDrop(moveData, iso, null)) return;
        const taskId = e.dataTransfer.getData('text/chronos-task');
        const t = state.tasks.find((x) => x.id === taskId);
        if (!t) return;
        const slot = findFreeSlot(iso, t.durationMin || 45);
        t.scheduledDate = iso; t.scheduledStart = slot.startTime;
        saveState(); toast(slot.conflict ? `Dropped "${t.title}" onto ${iso} at ${formatTime(slot.startTime)} (⚠ overlaps shift)` : `Dropped "${t.title}" onto ${iso} at ${formatTime(slot.startTime)}`, slot.conflict ? 'warn' : 'ok'); renderAll();
      });
    });
    bindCalendarItemClicks(canvas);
  }

  function layoutTimedEvents(timedItems) {
    const sorted = timedItems.map((it) => {
      const s = timeToMin(it.startTime);
      let e = it.endTime ? timeToMin(it.endTime) : s + 60;
      if (e <= s) e = s + 60;
      return { it, s, e };
    }).sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s));

    const clusters = [];
    let current = [], clusterEnd = -1;
    sorted.forEach((entry) => {
      if (!current.length || entry.s < clusterEnd) {
        current.push(entry);
        clusterEnd = Math.max(clusterEnd, entry.e);
      } else {
        clusters.push(current);
        current = [entry];
        clusterEnd = entry.e;
      }
    });
    if (current.length) clusters.push(current);

    const laidOut = [];
    clusters.forEach((cluster) => {
      const colEnds = [];
      cluster.forEach((entry) => {
        let col = colEnds.findIndex((endT) => endT <= entry.s);
        if (col === -1) { col = colEnds.length; colEnds.push(entry.e); }
        else colEnds[col] = entry.e;
        entry.colIdx = col;
      });
      const colCount = Math.max(1, colEnds.length);
      cluster.forEach((entry) => laidOut.push({ ...entry, colCount }));
    });
    return laidOut;
  }

  function renderTimeGrid(canvas, numDays) {
    const startHour = 6, endHour = 23, hourH = 56, showTz2 = state.settings.showSecondaryTz, nowInfo = getNowInPrimaryTz(), today = nowInfo.dateISO;
    let startDate = parseISO(ui.calAnchor);
    if (numDays === 7) {
      let diff = startDate.getDay() - state.settings.weekStart; if (diff < 0) diff += 7;
      startDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() - diff);
    }
    const days = [];
    for (let i = 0; i < numDays; i++) { const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i); days.push({ date: d, iso: formatDateISO(d) }); }
    const colTemplate = `${showTz2 ? '64px ' : ''}58px repeat(${numDays}, minmax(${numDays === 1 ? '260px' : '125px'}, 1fr))`;

    const headCols = `${showTz2 ? `<div class="time-col-head dim" style="font-size:10px">${esc((state.settings.secondaryTz || '').split('/').pop().replace(/_/g, ' '))}</div>` : ''}<div class="time-col-head dim" style="font-size:10px">${esc((state.settings.primaryTz || 'Local').split('/').pop().replace(/_/g, ' '))}</div>` +
      days.map((dy) => {
        const sh = isCalendarVisible('cal_shifts') ? getShiftForDate(dy.iso) : null;
        const allDayItems = getCalendarItemsForDate(dy.iso).filter((it) => it.allDay);
        return `<div class="time-col-head ${dy.iso === today ? 'today' : ''}"><div style="font-size:11px;color:var(--text-muted)">${dy.date.toLocaleDateString('en-GB', { weekday: 'short' })}</div><div style="display:flex;align-items:center;justify-content:center;gap:5px;margin-top:2px"><strong class="tabular" style="font-size:15px">${dy.date.getDate()}</strong>${sh ? `<span class="shift-chip" style="background:${sh.color}">${esc(sh.code)}</span>` : ''}</div>${allDayItems.map((it) => `<div class="cal-pill ${it.kind === 'gate' ? 'gate' : it.kind === 'freeze' ? 'freeze' : ''}" style="margin-top:4px;font-size:10px" data-item-kind="${it.kind}" data-item-id="${it.id}" data-item-date="${dy.iso}">${esc(it.title)}</div>`).join('')}</div>`;
      }).join('');

    let tz2Col = '', tz1Col = '';
    for (let h = startHour; h <= endHour; h++) {
      if (showTz2) tz2Col += `<div class="hour-label">${esc(getSecondaryTzLabel(h, ui.calAnchor))}</div>`;
      tz1Col += `<div class="hour-label">${formatTime(`${String(h).padStart(2, '0')}:00`)}</div>`;
    }

    const nowMin = nowInfo.minutes, nowTop = ((nowMin - startHour * 60) / 60) * hourH;
    const dayColsHTML = days.map((dy) => {
      const intervals = isCalendarVisible('cal_shifts') ? getShiftIntervalsForDate(dy.iso) : [];
      const shiftBg = intervals.map((iv) => {
        const sM = Math.max(startHour * 60, iv.startMin);
        const eM = Math.min((endHour + 1) * 60, iv.endMin);
        if (eM <= sM) return '';
        const lbl = iv.isSpillover ? `SHIFT TAIL: ${esc(iv.shift.name)} (until ${minToTime(iv.endMin)})` : `WORK SHIFT: ${esc(iv.shift.name)} (${iv.shift.start}-${iv.shift.end})`;
        return `<div class="shift-bg-block" style="top:${((sM - startHour * 60) / 60) * hourH}px;height:${((eM - sM) / 60) * hourH}px;background:${iv.shift.color};color:#fff">${lbl}</div>`;
      }).join('');
      const timedItems = getCalendarItemsForDate(dy.iso).filter((it) => !it.allDay && it.startTime);
      const blocksHTML = layoutTimedEvents(timedItems).map(({ it, s: sM, e: eM, colIdx, colCount }) => {
        const clampedS = Math.max(startHour * 60, sM), dur = Math.max(30, eM - clampedS);
        const widthPct = 100 / colCount, leftPct = colIdx * widthPct;
        return `<div class="time-event-block ${it.conflict ? 'conflict' : ''}" draggable="true" style="top:${((clampedS - startHour * 60) / 60) * hourH}px;height:${Math.max(26, (dur / 60) * hourH - 2)}px;left:calc(${leftPct}% + 3px);width:calc(${widthPct}% - 6px);right:auto;border-left-color:${it.color}" data-item-kind="${it.kind}" data-item-id="${it.id}" data-item-date="${dy.iso}"><div style="font-weight:700;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.title)}</div><div style="font-size:10px;color:var(--text-secondary)" class="tabular">${formatTime(it.startTime)}–${formatTime(it.endTime)}${it.conflict ? ' · ⚠ Conflict' : ''}</div></div>`;
      }).join('');
      let slotsHTML = '';
      for (let h = startHour; h <= endHour; h++) slotsHTML += `<div class="hour-slot" data-slot-date="${dy.iso}" data-slot-time="${String(h).padStart(2, '0')}:00"></div>`;
      const showNow = dy.iso === today && nowMin >= startHour * 60 && nowMin <= (endHour + 1) * 60;
      return `<div class="day-column">${slotsHTML}${shiftBg}${blocksHTML}${showNow ? `<div class="now-line" style="top:${nowTop}px"></div>` : ''}</div>`;
    }).join('');

    canvas.innerHTML = `<div class="time-grid-wrap"><div class="time-grid-header" style="grid-template-columns:${colTemplate}">${headCols}</div><div class="time-grid-body" style="grid-template-columns:${colTemplate}">${showTz2 ? `<div>${tz2Col}</div>` : ''}<div>${tz1Col}</div>${dayColsHTML}</div></div>`;

    canvas.querySelectorAll('.time-event-block[draggable="true"]').forEach((blk) => {
      blk.addEventListener('dragstart', (e) => {
        e.stopPropagation();
        e.dataTransfer.setData('text/chronos-cal-move', JSON.stringify({ kind: blk.dataset.itemKind, id: blk.dataset.itemId }));
        e.dataTransfer.effectAllowed = 'move';
      });
    });
    canvas.querySelectorAll('.hour-slot').forEach((slot) => {
      slot.onclick = () => openEventModal(null, slot.dataset.slotDate, slot.dataset.slotTime);
      slot.addEventListener('dragover', (e) => { e.preventDefault(); slot.classList.add('drag-over'); });
      slot.addEventListener('dragleave', () => slot.classList.remove('drag-over'));
      slot.addEventListener('drop', (e) => {
        e.preventDefault(); slot.classList.remove('drag-over');
        const iso = slot.dataset.slotDate, tm = slot.dataset.slotTime;
        const moveData = e.dataTransfer.getData('text/chronos-cal-move');
        if (moveData && handleCalendarMoveDrop(moveData, iso, tm)) return;
        const t = state.tasks.find((x) => x.id === e.dataTransfer.getData('text/chronos-task'));
        if (!t) return;
        const conf = checkShiftConflict(iso, tm, minToTime(timeToMin(tm) + (t.durationMin || 45)));
        t.scheduledDate = iso; t.scheduledStart = tm;
        saveState(); toast(conf ? `Scheduled "${t.title}" at ${formatTime(tm)} (⚠ overlaps ${conf.name})` : `Scheduled "${t.title}" on ${iso} at ${formatTime(tm)}`, conf ? 'warn' : 'ok'); renderAll();
      });
    });
    bindCalendarItemClicks(canvas);
  }

  function renderAgendaList(canvas) {
    let rows = '';
    for (let i = 0; i < 45; i++) {
      const iso = addDaysISO(ui.calAnchor, i);
      const sh = isCalendarVisible('cal_shifts') ? getShiftForDate(iso) : null;
      const items = getCalendarItemsForDate(iso);
      if (!sh && !items.length) continue;
      rows += `<div class="card" style="margin-bottom:10px"><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px"><strong>${formatReadableDate(iso)} ${iso === todayStr() ? '<span class="badge badge-p3">TODAY</span>' : ''}</strong>${sh ? `<span class="shift-chip" style="background:${sh.color}">${esc(sh.code)} · ${esc(sh.name)} (${sh.start}-${sh.end})</span>` : ''}</div>${items.length === 0 ? `<div class="muted" style="font-size:12px">Shift scheduled — open slots available.</div>` : items.map((it) => `<div style="display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:7px;background:var(--bg-elevated);margin-bottom:5px;border-left:3px solid ${it.color};cursor:pointer" data-item-kind="${it.kind}" data-item-id="${it.id}" data-item-date="${iso}"><span class="tabular muted" style="width:92px;font-size:12px">${it.allDay ? 'All Day' : `${formatTime(it.startTime)}–${formatTime(it.endTime)}`}</span><span style="flex:1;font-weight:600">${esc(it.title)}</span>${it.conflict ? '<span class="badge badge-p1">Shift Conflict</span>' : ''}</div>`).join('')}</div>`;
    }
    canvas.innerHTML = rows || `<div class="card muted">No events, shifts, or milestones in the next 45 days.</div>`;
    bindCalendarItemClicks(canvas);
  }

  function bindCalendarItemClicks(container) {
    container.querySelectorAll('[data-item-kind]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        const kind = el.dataset.itemKind, id = el.dataset.itemId;
        if (kind === 'event') {
          const ev = state.events.find((x) => x.id === id);
          if (ev && ev.linkToStatusCard) { ui.view = 'roadmap'; ui.roadmapSub = 'status'; renderAll(); toast('Opened STATUS_CARD.md for Sunday Check-In!'); }
          else if (ev) openEventModal(ev);
        } else if (kind === 'task') { ui.view = 'tasks'; ui.tasksSub = 'list'; ui.selectedTaskId = id; renderAll(); }
        else if (kind === 'gate' || kind === 'freeze') { ui.view = 'roadmap'; ui.roadmapSub = 'phases'; renderAll(); }
        else if (kind === 'milestone') { ui.view = 'projects'; renderAll(); }
      };
    });
  }

  // ==================== VIEW 2: TASKS & EISENHOWER MATRIX ====================
  function renderTasksView(main) {
    const openCount = state.tasks.filter((t) => t.status === 'todo' || t.status === 'in-progress').length;
    const wontDoCount = state.tasks.filter((t) => t.status === 'wont-do').length;
    main.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">Tasks &amp; Eisenhower Matrix</h1><div class="view-subtitle">3-pane task manager, 2×2 Urgent/Important Matrix, inline checklists &amp; honest Won't Do scope cutting.</div></div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="segmented"><button class="seg-btn ${ui.tasksSub === 'list' ? 'active' : ''}" data-tsub="list">List (${openCount})</button><button class="seg-btn ${ui.tasksSub === 'matrix' ? 'active' : ''}" data-tsub="matrix">Eisenhower 2×2</button><button class="seg-btn ${ui.tasksSub === 'wontdo' ? 'active' : ''}" data-tsub="wontdo">Won't Do (${wontDoCount})</button></div>
          <button class="btn btn-sm btn-primary" id="btnNewTask">+ Task</button>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <input class="input" id="taskSearchInput" style="max-width:260px" placeholder="Filter tasks..." value="${esc(ui.tasksSearch)}">
        <select class="select" id="taskProjFilter" style="max-width:220px"><option value="all">All Projects</option>${state.projects.map((p) => `<option value="${p.id}" ${ui.tasksFilterProj === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      </div>
      <div id="tasksWorkspace"></div>`;

    document.querySelectorAll('[data-tsub]').forEach((b) => { b.onclick = () => { ui.tasksSub = b.dataset.tsub; renderAll(); }; });
    document.getElementById('btnNewTask').onclick = () => openTaskModal();
    document.getElementById('taskSearchInput').oninput = (e) => { ui.tasksSearch = e.target.value; renderTasksWorkspace(document.getElementById('tasksWorkspace')); };
    document.getElementById('taskProjFilter').onchange = (e) => { ui.tasksFilterProj = e.target.value; renderAll(); };
    renderTasksWorkspace(document.getElementById('tasksWorkspace'));
  }

  function renderTasksWorkspace(container) {
    const filtered = state.tasks.filter((t) => (ui.tasksFilterProj === 'all' || t.projectId === ui.tasksFilterProj) && (!ui.tasksSearch || t.title.toLowerCase().includes(ui.tasksSearch.toLowerCase())));
    if (ui.tasksSub === 'matrix') { renderEisenhowerMatrix(container, filtered.filter((t) => t.status !== 'wont-do')); return; }
    if (ui.tasksSub === 'wontdo') {
      const dropped = filtered.filter((t) => t.status === 'wont-do');
      container.innerHTML = dropped.length === 0 ? `<div class="card muted">No tasks marked "Won't Do" yet. On Monthly Freeze Days, use "Won't Do" to cut scope honestly.</div>` :
        dropped.map((t) => `<div class="task-row wont-do"><span class="check-circle wont-do">×</span><div style="flex:1"><div class="task-row-title" style="font-weight:600">${esc(t.title)}</div><div class="muted" style="font-size:12px;margin-top:2px">${esc(t.notes || 'Scope intentionally cut.')}</div></div><button class="btn btn-xs btn-secondary" data-restore-task="${t.id}">Restore</button><button class="btn btn-xs btn-danger" data-del-task="${t.id}">Delete</button></div>`).join('');
      container.querySelectorAll('[data-restore-task]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.restoreTask); if (t) { t.status = 'todo'; saveState(); renderAll(); } }; });
      container.querySelectorAll('[data-del-task]').forEach((b) => { b.onclick = () => { state.tasks = state.tasks.filter((x) => x.id !== b.dataset.delTask); saveState(); renderAll(); }; });
      return;
    }

    const visible = filtered.filter((t) => t.status !== 'wont-do');
    const open = visible.filter((t) => t.status !== 'done'), done = visible.filter((t) => t.status === 'done');
    if (!ui.selectedTaskId && open.length) ui.selectedTaskId = open[0].id;
    const selected = state.tasks.find((t) => t.id === ui.selectedTaskId) || null;

    container.innerHTML = `<div class="tasks-3pane"><div><form id="inlineAddTaskForm" style="display:flex;gap:8px;margin-bottom:12px"><input class="input" id="inlineTaskInput" placeholder="Quick add task (Enter to save)..."><button class="btn btn-secondary" type="submit">Add</button></form>${open.length === 0 ? `<div class="card muted" style="margin-bottom:12px">Zero open tasks!</div>` : open.map(renderTaskRowHTML).join('')}${done.length ? `<div class="sidebar-section-title" style="margin:14px 0 6px">Completed (${done.length})</div>${done.map(renderTaskRowHTML).join('')}` : ''}</div><div class="card" id="taskInspectorCard">${selected ? renderTaskInspectorHTML(selected) : `<div class="muted" style="text-align:center;padding:30px 10px">Select any task to inspect details, checklists &amp; reminders.</div>`}</div></div>`;

    document.getElementById('inlineAddTaskForm').onsubmit = (e) => {
      e.preventDefault();
      const val = document.getElementById('inlineTaskInput').value.trim();
      if (!val) return;
      const nt = { id: uid('t'), title: val, projectId: ui.tasksFilterProj !== 'all' ? ui.tasksFilterProj : 'proj_f1', priority: 'p2', quadrant: 'q2', status: 'todo', dueDate: todayStr(), scheduledDate: '', scheduledStart: '', durationMin: 45, tags: [], constantReminder: false, notes: '', checklist: [] };
      state.tasks.unshift(nt); ui.selectedTaskId = nt.id; saveState(); renderAll();
    };
    container.querySelectorAll('.task-row').forEach((row) => { row.onclick = (e) => { if (!e.target.closest('.check-circle')) { ui.selectedTaskId = row.dataset.taskId; renderTasksWorkspace(container); } }; });
    container.querySelectorAll('[data-toggle-task]').forEach((btn) => { btn.onclick = (e) => { e.stopPropagation(); const t = state.tasks.find((x) => x.id === btn.dataset.toggleTask); if (t) { t.status = t.status === 'done' ? 'todo' : 'done'; saveState(); renderAll(); } }; });
    if (selected) bindTaskInspectorEvents(selected);
  }

  function renderTaskRowHTML(t) {
    const p = state.projects.find((x) => x.id === t.projectId);
    const chkDone = (t.checklist || []).filter((c) => c.done).length, chkTot = (t.checklist || []).length;
    return `<div class="task-row ${t.status === 'done' ? 'done' : ''} ${ui.selectedTaskId === t.id ? 'selected' : ''}" data-task-id="${t.id}"><button class="check-circle ${t.priority} ${t.status === 'done' ? 'checked' : ''}" data-toggle-task="${t.id}">${t.status === 'done' ? '✓' : ''}</button><div style="flex:1;min-width:0"><div class="task-row-title" style="font-weight:600;font-size:13.5px">${esc(t.title)}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;align-items:center"><span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span>${p ? `<span style="font-size:11px;color:${p.color};font-weight:600">${esc(p.name)}</span>` : ''}${t.dueDate ? `<span class="muted tabular" style="font-size:11px">Due ${t.dueDate}</span>` : ''}${t.scheduledDate ? `<span class="badge badge-cyan">⏱ ${t.scheduledDate} ${formatTime(t.scheduledStart)}</span>` : ''}${chkTot ? `<span class="badge">${chkDone}/${chkTot} steps</span>` : ''}${t.constantReminder ? `<span class="badge badge-p1">🔔 Constant</span>` : ''}</div></div></div>`;
  }

  function renderTaskInspectorHTML(t) {
    const qLabels = { q1: 'Q1: Do First (Urgent & Important)', q2: 'Q2: Schedule (Important)', q3: 'Q3: Batch / Delegate', q4: 'Q4: Eliminate / Cut' };
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-bottom:10px;gap:6px"><span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span><div style="display:flex;gap:5px;flex-wrap:wrap"><button class="btn btn-xs btn-primary" id="insFocusBtn">▶ Focus</button><button class="btn btn-xs btn-secondary" id="insBlockBtn">⏱ Time-Block</button><button class="btn btn-xs btn-ghost" id="insWontDoBtn">Won't Do</button><button class="btn btn-xs btn-danger" id="insDelBtn">Del</button></div></div>
      ${t.scheduledDate ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:10px;border-radius:8px;background:var(--cyan-soft);border:1px solid rgba(6,182,212,0.3);font-size:12px"><span>⏱ Scheduled: <strong class="tabular">${t.scheduledDate} · ${formatTime(t.scheduledStart)}</strong></span><button class="btn btn-xs btn-ghost" id="insUnblockBtn">&times; Unschedule</button></div>` : ''}
      <div class="field" style="margin-bottom:10px"><label>Task Title</label><input class="input" id="insTitle" value="${esc(t.title)}"></div>
      <div class="form-grid" style="margin-bottom:10px">
        <div class="field"><label>Project</label><select class="select" id="insProj">${state.projects.map((p) => `<option value="${p.id}" ${t.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Status</label><select class="select" id="insStatus"><option value="todo" ${t.status === 'todo' ? 'selected' : ''}>To Do</option><option value="in-progress" ${t.status === 'in-progress' ? 'selected' : ''}>In Progress</option><option value="done" ${t.status === 'done' ? 'selected' : ''}>Done</option><option value="wont-do" ${t.status === 'wont-do' ? 'selected' : ''}>Won't Do</option></select></div>
        <div class="field"><label>Priority</label><select class="select" id="insPrio"><option value="p1" ${t.priority === 'p1' ? 'selected' : ''}>P1 — Critical</option><option value="p2" ${t.priority === 'p2' ? 'selected' : ''}>P2 — High</option><option value="p3" ${t.priority === 'p3' ? 'selected' : ''}>P3 — Normal</option><option value="p4" ${t.priority === 'p4' ? 'selected' : ''}>P4 — Low</option></select></div>
        <div class="field"><label>Eisenhower Quadrant</label><select class="select" id="insQuad">${Object.entries(qLabels).map(([k, v]) => `<option value="${k}" ${t.quadrant === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label>Due Date</label><input class="input" type="date" id="insDue" value="${esc(t.dueDate || '')}"></div>
        <div class="field"><label>Est. Duration (min)</label><input class="input" type="number" min="5" max="480" id="insDur" value="${t.durationMin || 45}"></div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:10px;cursor:pointer"><input type="checkbox" id="insConstRem" ${t.constantReminder ? 'checked' : ''}><span><strong>Constant Reminder</strong> (persistent banner + chime)</span></label>
      <div class="field" style="margin-bottom:12px"><label>Notes &amp; Details</label><textarea class="textarea" id="insNotes">${esc(t.notes || '')}</textarea></div>
      <div><div style="font-size:11.5px;font-weight:700;color:var(--text-secondary);margin-bottom:6px">Inline Checklist / Subtasks</div>${(t.checklist || []).map((c) => `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--border-subtle)"><input type="checkbox" data-chk-id="${c.id}" ${c.done ? 'checked' : ''}><span style="flex:1;font-size:12.5px;${c.done ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(c.text)}</span><button class="btn btn-xs btn-ghost" data-del-chk="${c.id}">&times;</button></div>`).join('')}<form id="addChkForm" style="display:flex;gap:6px;margin-top:8px"><input class="input" id="newChkInput" placeholder="Add step..."><button class="btn btn-xs btn-secondary" type="submit">Add</button></form></div>`;
  }

  function bindTaskInspectorEvents(t) {
    document.getElementById('insTitle').oninput = (e) => {
      t.title = e.target.value;
      const rowTitle = document.querySelector(`.task-row[data-task-id="${t.id}"] .task-row-title`);
      if (rowTitle) rowTitle.textContent = t.title;
      saveState();
      renderNav();
    };
    document.getElementById('insProj').onchange = (e) => { t.projectId = e.target.value; saveState(); renderAll(); };
    document.getElementById('insStatus').onchange = (e) => { t.status = e.target.value; saveState(); renderAll(); };
    document.getElementById('insPrio').onchange = (e) => { t.priority = e.target.value; saveState(); renderAll(); };
    document.getElementById('insQuad').onchange = (e) => { t.quadrant = e.target.value; saveState(); renderAll(); };
    document.getElementById('insDue').onchange = (e) => { t.dueDate = e.target.value; saveState(); renderAll(); };
    document.getElementById('insDur').onchange = (e) => { t.durationMin = Number(e.target.value) || 45; saveState(); };
    document.getElementById('insConstRem').onchange = (e) => { t.constantReminder = e.target.checked; saveState(); renderAll(); };
    document.getElementById('insNotes').oninput = (e) => { t.notes = e.target.value; saveState(); };
    document.getElementById('insFocusBtn').onclick = () => startFocusForTask(t);
    document.getElementById('insBlockBtn').onclick = () => {
      const target = t.dueDate && t.dueDate >= todayStr() ? t.dueDate : todayStr();
      const slot = findFreeSlot(target, t.durationMin || 45);
      t.scheduledDate = target; t.scheduledStart = slot.startTime;
      saveState(); toast(slot.conflict ? `Time-blocked "${t.title}" at ${formatTime(slot.startTime)} (⚠ overlaps shift)` : `Time-blocked "${t.title}" on ${target} at ${formatTime(slot.startTime)}`, slot.conflict ? 'warn' : 'ok'); renderAll();
    };
    const unblockBtn = document.getElementById('insUnblockBtn');
    if (unblockBtn) unblockBtn.onclick = () => { t.scheduledDate = ''; t.scheduledStart = ''; saveState(); toast('Removed scheduled time-block.'); renderAll(); };
    document.getElementById('insWontDoBtn').onclick = () => { t.status = 'wont-do'; ui.selectedTaskId = null; saveState(); toast(`Moved "${t.title}" to Won't Do.`); renderAll(); };
    document.getElementById('insDelBtn').onclick = () => { state.tasks = state.tasks.filter((x) => x.id !== t.id); ui.selectedTaskId = null; saveState(); renderAll(); };
    document.querySelectorAll('[data-chk-id]').forEach((cb) => { cb.onchange = () => { const it = (t.checklist || []).find((x) => x.id === cb.dataset.chkId); if (it) { it.done = cb.checked; saveState(); renderAll(); } }; });
    document.querySelectorAll('[data-del-chk]').forEach((btn) => { btn.onclick = () => { t.checklist = (t.checklist || []).filter((x) => x.id !== btn.dataset.delChk); saveState(); renderAll(); }; });
    document.getElementById('addChkForm').onsubmit = (e) => { e.preventDefault(); const val = document.getElementById('newChkInput').value.trim(); if (!val) return; t.checklist = t.checklist || []; t.checklist.push({ id: uid('c'), text: val, done: false }); saveState(); renderAll(); };
  }

  function renderEisenhowerMatrix(container, list) {
    const quads = [
      { id: 'q1', cls: 'quad-q1', title: 'I. Do First', sub: 'Urgent & Important', short: 'Q1' },
      { id: 'q2', cls: 'quad-q2', title: 'II. Schedule', sub: 'Not Urgent & Important', short: 'Q2' },
      { id: 'q3', cls: 'quad-q3', title: 'III. Batch / Delegate', sub: 'Urgent & Less Important', short: 'Q3' },
      { id: 'q4', cls: 'quad-q4', title: 'IV. Eliminate / Cut', sub: 'Not Urgent & Not Important', short: 'Q4' }
    ];
    container.innerHTML = `<div class="eisenhower-grid">${quads.map((q) => {
      const qTasks = list.filter((t) => (t.quadrant || 'q2') === q.id && t.status !== 'done');
      return `<div class="quadrant-card ${q.cls}" data-drop-quad="${q.id}">
        <div class="quad-head"><div><div class="quad-title" style="font-weight:700;font-size:14px">${q.title}</div><div style="font-size:11px;color:var(--text-muted)">${q.sub}</div></div><button class="btn btn-xs btn-ghost" data-add-quad="${q.id}">+ Full</button></div>
        <form data-quad-form="${q.id}" style="display:flex;gap:6px"><input class="input" style="padding:6px 9px;font-size:12.5px" placeholder="Quick add to ${q.title}..."><button class="btn btn-xs btn-secondary" type="submit">Add</button></form>
        ${qTasks.length === 0 ? `<div class="dim" style="font-size:12px;padding:14px 0;text-align:center">Drop tasks here</div>` : qTasks.map((t) => `<div class="arrange-task-item" draggable="true" data-m-task="${t.id}">
          <div style="display:flex;align-items:center;gap:8px"><button class="check-circle ${t.priority}" data-m-done="${t.id}" aria-label="Complete task"></button><span style="flex:1;font-size:12.5px;font-weight:600;cursor:pointer" data-m-open="${t.id}">${esc(t.title)}</span><span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:var(--text-muted)"><span>${t.dueDate ? 'Due ' + t.dueDate : 'No due date'}</span><div style="display:flex;align-items:center;gap:4px"><select class="select" data-m-move="${t.id}" aria-label="Move quadrant" style="padding:2px 4px;font-size:11px;width:auto">${quads.map((opt) => `<option value="${opt.id}" ${(t.quadrant || 'q2') === opt.id ? 'selected' : ''}>${opt.short}</option>`).join('')}</select><button class="btn btn-xs btn-ghost" data-m-focus="${t.id}" title="Start Focus">▶</button><button class="btn btn-xs btn-ghost" data-m-wontdo="${t.id}" title="Won't Do">×</button></div></div>
        </div>`).join('')}
      </div>`;
    }).join('')}</div>`;

    container.querySelectorAll('[data-quad-form]').forEach((form) => {
      form.onsubmit = (e) => {
        e.preventDefault();
        const inp = form.querySelector('input');
        const val = inp.value.trim();
        if (!val) return;
        const qId = form.dataset.quadForm;
        state.tasks.unshift({ id: uid('t'), title: val, projectId: ui.tasksFilterProj !== 'all' ? ui.tasksFilterProj : 'proj_f1', priority: qId === 'q1' ? 'p1' : qId === 'q2' ? 'p2' : qId === 'q3' ? 'p3' : 'p4', quadrant: qId, status: 'todo', dueDate: todayStr(), scheduledDate: '', scheduledStart: '', durationMin: 45, tags: [], constantReminder: false, notes: '', checklist: [] });
        saveState(); renderAll();
      };
    });
    container.querySelectorAll('[data-m-task]').forEach((el) => { el.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/matrix-task', el.dataset.mTask)); });
    container.querySelectorAll('[data-drop-quad]').forEach((box) => {
      box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('drag-over'); });
      box.addEventListener('dragleave', () => box.classList.remove('drag-over'));
      box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('drag-over'); const t = state.tasks.find((x) => x.id === e.dataTransfer.getData('text/matrix-task')); if (t) { t.quadrant = box.dataset.dropQuad; saveState(); renderAll(); } });
    });
    container.querySelectorAll('[data-m-move]').forEach((sel) => { sel.onchange = () => { const t = state.tasks.find((x) => x.id === sel.dataset.mMove); if (t) { t.quadrant = sel.value; saveState(); renderAll(); } }; });
    container.querySelectorAll('[data-m-open]').forEach((sp) => { sp.onclick = () => { ui.selectedTaskId = sp.dataset.mOpen; ui.tasksSub = 'list'; renderAll(); }; });
    container.querySelectorAll('[data-add-quad]').forEach((b) => { b.onclick = () => openTaskModal(null, b.dataset.addQuad); });
    container.querySelectorAll('[data-m-done]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.mDone); if (t) { t.status = 'done'; saveState(); renderAll(); } }; });
    container.querySelectorAll('[data-m-wontdo]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.mWontdo); if (t) { t.status = 'wont-do'; saveState(); renderAll(); } }; });
    container.querySelectorAll('[data-m-focus]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.mFocus); if (t) startFocusForTask(t); }; });
  }

  // ==================== VIEW 3: WORK SHIFTS HUB ====================
  function getWeekStartISO(iso, weekStart) {
    const d = parseISO(iso);
    let diff = d.getDay() - weekStart;
    if (diff < 0) diff += 7;
    return formatDateISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff));
  }

  function computeShiftStatsForMonth(ym) {
    let totalHours = 0, totalPay = 0, shiftDays = 0;
    const weekHours = {}, conflicts = [];
    const [yr, mo] = ym.split('-').map(Number);
    const daysInMonth = new Date(yr, mo, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${ym}-${String(day).padStart(2, '0')}`;
      const tpl = getShiftForDate(iso);
      if (tpl) {
        shiftDays++;
        const hrs = shiftDurationHours(tpl);
        totalHours += hrs; totalPay += hrs * (tpl.rate || 15) * (tpl.mult || 1);
        const wkKey = getWeekStartISO(iso, state.settings.weekStart);
        weekHours[wkKey] = (weekHours[wkKey] || 0) + hrs;
      }
      if (getShiftIntervalsForDate(iso).length) {
        getCalendarItemsForDate(iso).filter((it) => !it.allDay && it.conflict).forEach((it) => {
          const confShift = checkShiftConflict(iso, it.startTime, it.endTime) || tpl;
          if (confShift) conflicts.push({ iso, shift: confShift, item: it });
        });
      }
    }
    let overtimeHours = 0;
    const thresh = state.settings.overtimeThreshold || 40;
    Object.values(weekHours).forEach((h) => { if (h > thresh) overtimeHours += (h - thresh); });
    return { totalHours, totalPay, shiftDays, overtimeHours, conflicts };
  }

  function renderShiftsView(main) {
    const anchor = parseISO(ui.shiftMonthAnchor), ym = ui.shiftMonthAnchor.slice(0, 7);
    const monthTitle = anchor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const stats = computeShiftStatsForMonth(ym), cur = state.settings.currency || '£';
    const year = anchor.getFullYear(), month = anchor.getMonth(), first = new Date(year, month, 1);
    let offset = first.getDay() - state.settings.weekStart; if (offset < 0) offset += 7;
    const gridStart = new Date(year, month, 1 - offset);
    const dows = state.settings.weekStart === 1 ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    let gridCells = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = formatDateISO(d), other = d.getMonth() !== month, sh = getShiftForDate(iso);
      const hasConf = stats.conflicts.some((c) => c.iso === iso);
      gridCells += `<div class="painter-cell ${other ? 'other' : ''} ${hasConf ? 'has-conflict' : ''}" data-paint-day="${iso}" data-day-num="${d.getDate()}" data-has-conf="${hasConf ? '1' : '0'}" style="${sh ? `background:${sh.color}22;border-color:${sh.color}88` : ''}"><div style="display:flex;justify-content:space-between;align-items:center"><span class="tabular" style="font-size:12px;font-weight:700">${d.getDate()}</span>${hasConf ? '<span style="color:var(--red);font-size:11px">⚠</span>' : ''}</div>${sh ? `<div><span class="shift-chip" style="background:${sh.color}">${esc(sh.code)}</span><div class="tabular" style="font-size:10px;color:var(--text-secondary);margin-top:3px">${sh.start}–${sh.end}</div></div>` : `<div style="font-size:10px;color:var(--text-muted)">Off</div>`}</div>`;
    }

    main.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">Work Shifts Hub</h1><div class="view-subtitle">Click or drag to paint shifts, generate repeating rotations, and spot film-plan overlaps.</div></div>
        <div style="display:flex;gap:8px;align-items:center">
          <div class="segmented"><button class="seg-btn" id="shPrev">&lsaquo;</button><button class="seg-btn" id="shNow">${esc(monthTitle)}</button><button class="seg-btn" id="shNext">&rsaquo;</button></div>
          <button class="btn btn-sm btn-primary" id="btnNewShiftTpl">+ Shift Type</button>
        </div>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Scheduled Hours</div><div class="kpi-val">${stats.totalHours.toFixed(1)}h</div><div class="kpi-sub">${stats.shiftDays} shifts</div></div>
        <div class="kpi-card"><div class="kpi-label">Weekly Overtime (&gt;${state.settings.overtimeThreshold}h)</div><div class="kpi-val" style="color:${stats.overtimeHours > 0 ? 'var(--amber)' : 'var(--green)'}">${stats.overtimeHours.toFixed(1)}h</div><div class="kpi-sub">Protected film hours check</div></div>
        <div class="kpi-card"><div class="kpi-label">Estimated Gross Pay</div><div class="kpi-val" style="color:var(--green)">${cur}${stats.totalPay.toFixed(0)}</div><div class="kpi-sub">Includes multipliers &amp; breaks</div></div>
        <div class="kpi-card"><div class="kpi-label">Shift Conflicts</div><div class="kpi-val" style="color:${stats.conflicts.length ? 'var(--red)' : 'var(--green)'}">${stats.conflicts.length}</div><div class="kpi-sub">${stats.conflicts.length ? 'Resolve below' : 'All film blocks clear'}</div></div>
      </div>
      <div class="shifts-layout">
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card"><div class="card-header"><h3 class="card-title">Shift Painter Brush</h3></div><div style="display:flex;flex-direction:column;gap:6px">${state.shiftTemplates.map((t) => `<button class="shift-brush-btn ${ui.shiftBrush === t.id ? 'active' : ''}" data-brush="${t.id}"><div style="display:flex;align-items:center;gap:8px"><span class="shift-chip" style="background:${t.color}">${esc(t.code)}</span><div><div style="font-size:12.5px;font-weight:600">${esc(t.name)}</div><div style="font-size:10.5px;color:var(--text-muted)" class="tabular">${t.start}–${t.end} · ${cur}${t.rate}/h ×${t.mult}</div></div></div><span class="btn btn-xs btn-ghost" data-edit-tpl="${t.id}">Edit</span></button>`).join('')}<button class="shift-brush-btn ${ui.shiftBrush === 'erase' ? 'active' : ''}" data-brush="erase"><span>⌫ Eraser (Clear Day Off)</span></button></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">Rotation Generator</h3></div><div class="field" style="margin-bottom:8px"><label>Preset Pattern</label><select class="select" id="rotPreset"><option value="DY,DY,DY,DY,OFF,OFF,OFF,OFF">4-On / 4-Off (Day)</option><option value="DY,DY,NT,NT,OFF,OFF,OFF,OFF">2 Day / 2 Night / 4 Off</option><option value="DY,DY,OFF,OFF,DY,DY,DY,OFF,OFF,DY,DY,OFF,OFF,OFF">Pitman 2-2-3</option><option value="DY,DY,DY,DY,DY,OFF,OFF">Mon–Fri Standard</option><option value="custom">Custom Cycle Below</option></select></div><div class="field" style="margin-bottom:8px"><label>Cycle Codes</label><input class="input mono" id="rotCycle" value="DY,DY,DY,DY,OFF,OFF,OFF,OFF"></div><div class="form-grid" style="margin-bottom:10px"><div class="field"><label>Start Date</label><input class="input" type="date" id="rotStart" value="${todayStr()}"></div><div class="field"><label>Weeks</label><input class="input" type="number" min="1" max="24" id="rotWeeks" value="4"></div></div><button class="btn btn-sm btn-primary" style="width:100%" id="btnApplyRotation">Apply Rotation</button></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="card"><div class="month-grid-head">${dows.map((w) => `<div class="month-dow">${w}</div>`).join('')}</div><div class="shift-painter-grid" id="shiftPainterGrid">${gridCells}</div></div>
          ${stats.conflicts.length ? `<div class="card" style="border-color:rgba(239,68,68,0.4)"><div class="card-header"><h3 class="card-title" style="color:var(--red)">⚠ Shift Conflicts (${stats.conflicts.length})</h3></div>${stats.conflicts.map((c) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px;background:var(--bg-elevated);border-radius:8px;margin-bottom:6px"><div><div style="font-weight:600;font-size:13px">${esc(c.item.title)}</div><div class="muted" style="font-size:11.5px">${c.iso} · ${formatTime(c.item.startTime)}–${formatTime(c.item.endTime)} overlaps ${esc(c.shift.name)}</div></div><button class="btn btn-xs btn-secondary" data-fix-conf-kind="${c.item.kind}" data-fix-conf-id="${c.item.id}" data-fix-conf-date="${c.iso}">Auto-Move</button></div>`).join('')}</div>` : ''}
        </div>
      </div>`;

    document.getElementById('shPrev').onclick = () => { const d = parseISO(ui.shiftMonthAnchor); d.setMonth(d.getMonth() - 1); ui.shiftMonthAnchor = formatDateISO(d); renderAll(); };
    document.getElementById('shNext').onclick = () => { const d = parseISO(ui.shiftMonthAnchor); d.setMonth(d.getMonth() + 1); ui.shiftMonthAnchor = formatDateISO(d); renderAll(); };
    document.getElementById('shNow').onclick = () => { ui.shiftMonthAnchor = todayStr(); renderAll(); };
    document.getElementById('btnNewShiftTpl').onclick = () => openShiftTemplateModal();
    document.querySelectorAll('[data-brush]').forEach((b) => { b.onclick = (e) => { if (!e.target.closest('[data-edit-tpl]')) { ui.shiftBrush = b.dataset.brush; renderAll(); } }; });
    document.querySelectorAll('[data-edit-tpl]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const tpl = state.shiftTemplates.find((x) => x.id === b.dataset.editTpl); if (tpl) openShiftTemplateModal(tpl); }; });

    const paintCellDOM = (cell) => {
      const iso = cell.dataset.paintDay;
      if (ui.shiftBrush === 'erase') delete state.shifts[iso];
      else state.shifts[iso] = ui.shiftBrush;
      const sh = getShiftForDate(iso);
      cell.style.background = sh ? `${sh.color}22` : '';
      cell.style.borderColor = sh ? `${sh.color}88` : '';
      const confBadge = cell.dataset.hasConf === '1' ? '<span style="color:var(--red);font-size:11px">⚠</span>' : '';
      cell.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span class="tabular" style="font-size:12px;font-weight:700">${cell.dataset.dayNum}</span>${confBadge}</div>${sh ? `<div><span class="shift-chip" style="background:${sh.color}">${esc(sh.code)}</span><div class="tabular" style="font-size:10px;color:var(--text-secondary);margin-top:3px">${sh.start}–${sh.end}</div></div>` : `<div style="font-size:10px;color:var(--text-muted)">Off</div>`}`;
    };
    const gridEl = document.getElementById('shiftPainterGrid');
    gridEl.addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('[data-paint-day]');
      if (!cell) return;
      e.preventDefault();
      ui.isPaintingShifts = true;
      paintCellDOM(cell);
    });
    gridEl.addEventListener('pointermove', (e) => {
      if (!ui.isPaintingShifts) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el && el.closest('[data-paint-day]');
      if (cell && gridEl.contains(cell)) {
        const iso = cell.dataset.paintDay;
        const target = ui.shiftBrush === 'erase' ? undefined : ui.shiftBrush;
        if (state.shifts[iso] !== target) paintCellDOM(cell);
      }
    });

    document.getElementById('rotPreset').onchange = (e) => { if (e.target.value !== 'custom') document.getElementById('rotCycle').value = e.target.value; };
    document.getElementById('btnApplyRotation').onclick = () => {
      const codes = document.getElementById('rotCycle').value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      const start = document.getElementById('rotStart').value || todayStr(), weeks = Math.max(1, Math.min(26, Number(document.getElementById('rotWeeks').value) || 4));
      if (!codes.length) return;
      for (let i = 0; i < weeks * 7; i++) {
        const iso = addDaysISO(start, i), code = codes[i % codes.length];
        if (code === 'OFF' || code === '-') delete state.shifts[iso];
        else { const tpl = state.shiftTemplates.find((t) => t.code.toUpperCase() === code); if (tpl) state.shifts[iso] = tpl.id; }
      }
      saveState(); toast(`Applied ${weeks}-week rotation starting ${start}`); renderAll();
    };
    document.querySelectorAll('[data-fix-conf-id]').forEach((btn) => {
      btn.onclick = () => {
        const kind = btn.dataset.fixConfKind, id = btn.dataset.fixConfId, iso = btn.dataset.fixConfDate;
        if (kind === 'event') {
          const ev = state.events.find((x) => x.id === id);
          if (!ev) return;
          let dur = timeToMin(ev.endTime) - timeToMin(ev.startTime);
          if (dur <= 0) dur += 1440;
          const slot = findFreeSlot(iso, dur || 60);
          ev.startTime = slot.startTime; ev.endTime = slot.endTime;
          saveState(); toast(slot.conflict ? `Moved to ${formatTime(slot.startTime)} (day still tight)` : `Moved to shift-free slot ${formatTime(slot.startTime)}`, slot.conflict ? 'warn' : 'ok');
        } else if (kind === 'task') {
          const t = state.tasks.find((x) => x.id === id);
          if (!t) return;
          const slot = findFreeSlot(iso, t.durationMin || 45);
          t.scheduledStart = slot.startTime;
          saveState(); toast(slot.conflict ? `Moved to ${formatTime(slot.startTime)} (day still tight)` : `Moved to shift-free slot ${formatTime(slot.startTime)}`, slot.conflict ? 'warn' : 'ok');
        }
        renderAll();
      };
    });
  }

  // ==================== VIEW 4: PROJECTS, KANBAN & TIMELINE ====================
  function renderProjectsView(main) {
    main.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">Projects &amp; Milestones</h1><div class="view-subtitle">Manage your 4 linked short films and personal projects via Cards, Kanban Board, or Timeline.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <div class="segmented"><button class="seg-btn ${ui.projectsSub === 'cards' ? 'active' : ''}" data-psub="cards">Cards</button><button class="seg-btn ${ui.projectsSub === 'kanban' ? 'active' : ''}" data-psub="kanban">Kanban</button><button class="seg-btn ${ui.projectsSub === 'timeline' ? 'active' : ''}" data-psub="timeline">Timeline</button></div>
          <button class="btn btn-sm btn-primary" id="btnNewProject">+ Project</button>
        </div>
      </div>
      <div id="projectsCanvas"></div>`;

    document.querySelectorAll('[data-psub]').forEach((b) => { b.onclick = () => { ui.projectsSub = b.dataset.psub; renderAll(); }; });
    document.getElementById('btnNewProject').onclick = () => openProjectModal();
    const canvas = document.getElementById('projectsCanvas');
    if (ui.projectsSub === 'cards') renderProjectCards(canvas);
    else if (ui.projectsSub === 'kanban') renderKanbanBoard(canvas);
    else renderProjectsTimeline(canvas);
  }

  function renderProjectCards(canvas) {
    canvas.innerHTML = `<div class="project-cards-grid">${state.projects.map((p) => {
      const pTasks = state.tasks.filter((t) => t.projectId === p.id && t.status !== 'wont-do');
      const doneCount = pTasks.filter((t) => t.status === 'done').length;
      const pct = pTasks.length ? Math.round((doneCount / pTasks.length) * 100) : 0;
      return `<div class="card" style="border-top:3px solid ${p.color};display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
          <div><div style="font-weight:700;font-size:15px">${esc(p.name)}</div><div class="muted tabular" style="font-size:11px;margin-top:2px">${p.startDate || ''} → ${p.endDate || ''}</div></div>
          <button class="btn btn-xs btn-ghost" data-edit-proj="${p.id}">Edit</button>
        </div>
        <div class="muted" style="font-size:12.5px">${esc(p.description || '')}</div>
        <div><div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px"><span class="muted">Tasks Progress</span><strong class="tabular">${doneCount}/${pTasks.length} (${pct}%)</strong></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${p.color}"></div></div></div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-muted)">Milestones (◆ Calendar)</span><button class="btn btn-xs btn-ghost" data-add-ms="${p.id}">+ Milestone</button></div>
          ${(p.milestones || []).length === 0 ? `<div class="dim" style="font-size:11.5px">No custom milestones</div>` : p.milestones.map((m) => {
            const msDate = m.id.startsWith('ms_g') ? slideDate(m.date) : m.date;
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;font-size:12px"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;min-width:0;flex:1"><input type="checkbox" data-ms-proj="${p.id}" data-ms-id="${m.id}" ${m.done ? 'checked' : ''}><span class="truncate" style="${m.done ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">◆ ${esc(m.title)}</span></label><div style="display:flex;align-items:center;gap:4px;flex-shrink:0"><span class="tabular muted" style="font-size:11px">${msDate}</span>${!m.id.startsWith('ms_g') ? `<button class="btn btn-xs btn-ghost" style="padding:1px 5px" data-del-ms-proj="${p.id}" data-del-ms-id="${m.id}" aria-label="Delete milestone">&times;</button>` : ''}</div></div>`;
          }).join('')}
        </div>
        <div style="display:flex;gap:6px;margin-top:auto;padding-top:6px;border-top:1px solid var(--border-subtle)"><button class="btn btn-xs btn-secondary" style="flex:1" data-proj-tasks="${p.id}">View Tasks</button><button class="btn btn-xs btn-primary" data-proj-addtask="${p.id}">+ Task</button></div>
      </div>`;
    }).join('')}</div>`;

    canvas.querySelectorAll('[data-edit-proj]').forEach((b) => { b.onclick = () => openProjectModal(state.projects.find((x) => x.id === b.dataset.editProj)); });
    canvas.querySelectorAll('[data-add-ms]').forEach((b) => { b.onclick = () => openMilestoneModal(b.dataset.addMs); });
    canvas.querySelectorAll('[data-ms-id]').forEach((cb) => { cb.onchange = () => { const p = state.projects.find((x) => x.id === cb.dataset.msProj); const m = p && p.milestones.find((x) => x.id === cb.dataset.msId); if (m) { m.done = cb.checked; saveState(); renderAll(); } }; });
    canvas.querySelectorAll('[data-del-ms-id]').forEach((b) => { b.onclick = () => { const p = state.projects.find((x) => x.id === b.dataset.delMsProj); if (p) { p.milestones = (p.milestones || []).filter((x) => x.id !== b.dataset.delMsId); saveState(); renderAll(); } }; });
    canvas.querySelectorAll('[data-proj-tasks]').forEach((b) => { b.onclick = () => { ui.tasksFilterProj = b.dataset.projTasks; ui.view = 'tasks'; ui.tasksSub = 'list'; renderAll(); }; });
    canvas.querySelectorAll('[data-proj-addtask]').forEach((b) => { b.onclick = () => openTaskModal(null, 'q2', b.dataset.projAddtask); });
  }

  function renderKanbanBoard(canvas) {
    const cols = [
      { id: 'todo', title: 'To Do', color: 'var(--text-secondary)' },
      { id: 'in-progress', title: 'In Progress', color: 'var(--accent)' },
      { id: 'done', title: 'Done', color: 'var(--green)' },
      { id: 'wont-do', title: "Won't Do", color: 'var(--text-muted)' }
    ];
    const tasks = state.tasks.filter((t) => ui.kanbanProjFilter === 'all' || t.projectId === ui.kanbanProjFilter);
    canvas.innerHTML = `<div style="margin-bottom:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select class="select" id="kbProjFilter" style="max-width:240px"><option value="all">All Projects</option>${state.projects.map((p) => `<option value="${p.id}" ${ui.kanbanProjFilter === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select><span class="muted" style="font-size:12px">Drag cards or use selector to update status</span></div>
      <div class="kanban-board">${cols.map((col) => {
        const items = tasks.filter((t) => t.status === col.id);
        return `<div class="kanban-col" data-kb-col="${col.id}"><div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:6px;border-bottom:1px solid var(--border-subtle)"><strong style="color:${col.color};font-size:13px">${col.title}</strong><span class="badge">${items.length}</span></div>${items.map((t) => { const p = state.projects.find((x) => x.id === t.projectId); return `<div class="kanban-card" draggable="true" data-kb-task="${t.id}"><div style="display:flex;justify-content:space-between;align-items:center;gap:4px"><span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span><span style="font-size:10.5px;color:${p ? p.color : 'var(--text-muted)'}" class="truncate">${p ? esc(p.name.slice(0, 18)) : ''}</span></div><div style="font-size:12.5px;font-weight:600;cursor:pointer" data-kb-open="${t.id}">${esc(t.title)}</div><div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:11px;color:var(--text-muted)"><select class="select" data-kb-move="${t.id}" aria-label="Change status" style="padding:2px 4px;font-size:11px;width:auto">${cols.map((c) => `<option value="${c.id}" ${t.status === c.id ? 'selected' : ''}>${c.title}</option>`).join('')}</select><button class="btn btn-xs btn-ghost" data-kb-focus="${t.id}">▶</button></div></div>`; }).join('')}</div>`;
      }).join('')}</div>`;

    document.getElementById('kbProjFilter').onchange = (e) => { ui.kanbanProjFilter = e.target.value; renderAll(); };
    canvas.querySelectorAll('[data-kb-task]').forEach((card) => { card.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/kb-task', card.dataset.kbTask)); });
    canvas.querySelectorAll('[data-kb-col]').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
      col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
      col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('drag-over'); const t = state.tasks.find((x) => x.id === e.dataTransfer.getData('text/kb-task')); if (t) { t.status = col.dataset.kbCol; saveState(); renderAll(); } });
    });
    canvas.querySelectorAll('[data-kb-move]').forEach((sel) => { sel.onchange = (e) => { e.stopPropagation(); const t = state.tasks.find((x) => x.id === sel.dataset.kbMove); if (t) { t.status = sel.value; saveState(); renderAll(); } }; });
    canvas.querySelectorAll('[data-kb-open]').forEach((el) => { el.onclick = (e) => { e.stopPropagation(); ui.selectedTaskId = el.dataset.kbOpen; ui.tasksSub = 'list'; setView('tasks'); }; });
    canvas.querySelectorAll('[data-kb-focus]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const t = state.tasks.find((x) => x.id === b.dataset.kbFocus); if (t) startFocusForTask(t); }; });
  }

  function renderProjectsTimeline(canvas) {
    const tlStart = parseISO('2026-12-01').getTime(), tlEnd = parseISO('2028-07-01').getTime(), span = tlEnd - tlStart;
    const todayMs = parseISO(todayStr()).getTime();
    const todayPct = ((todayMs - tlStart) / span) * 100;
    const showToday = todayPct >= 0 && todayPct <= 100;
    const months = ['Dec 26', 'Mar 27', 'Jun 27', 'Sep 27', 'Dec 27', 'Mar 28', 'Jun 28'];
    canvas.innerHTML = `<div class="card gantt-wrap"><div class="gantt-row" style="border-bottom:1px solid var(--border)"><div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-muted)">Project / Film Arc</div><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted)">${months.map((m) => `<span>${m}</span>`).join('')}</div></div>${state.projects.map((p) => {
      const s = Math.max(tlStart, parseISO(p.startDate || '2026-12-27').getTime()), e = Math.min(tlEnd, parseISO(p.endDate || '2028-06-30').getTime());
      const left = ((s - tlStart) / span) * 100, width = Math.max(4, ((e - s) / span) * 100);
      const dots = (p.milestones || []).map((m) => {
        const md = m.id.startsWith('ms_g') ? slideDate(m.date) : m.date;
        const pct = ((parseISO(md).getTime() - tlStart) / span) * 100;
        if (pct < 0 || pct > 100) return '';
        return `<span title="◆ ${esc(m.title)} (${md})" style="position:absolute;left:${pct.toFixed(1)}%;top:50%;transform:translate(-50%,-50%);font-size:12px;color:${m.done ? 'var(--green)' : 'var(--amber)'};text-shadow:0 1px 4px rgba(0,0,0,0.8);z-index:4;pointer-events:auto">◆</span>`;
      }).join('');
      return `<div class="gantt-row"><div><div style="font-weight:700;font-size:13px">${esc(p.name)}</div><div class="muted tabular" style="font-size:11px">${p.startDate} → ${p.endDate}</div></div><div class="gantt-track">${showToday ? `<div title="Today (${todayStr()})" style="position:absolute;left:${todayPct.toFixed(1)}%;top:-4px;bottom:-4px;width:2px;background:var(--red);opacity:0.75;z-index:3"></div>` : ''}<div class="gantt-bar" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%;background:${p.color}">${esc(p.name)}</div>${dots}</div></div>`;
    }).join('')}</div>`;
  }

  // ==================== VIEW 5: 18-MONTH FILM ROADMAP ====================
  function getRoadmapStats() {
    let total = state.roadmap.kickoffChecklist.length, done = state.roadmap.kickoffChecklist.filter((x) => x.done).length;
    state.roadmap.phases.forEach((ph) => { ph.months.forEach((m) => { total += m.deliverables.length; done += m.deliverables.filter((d) => d.done).length; }); });
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0, gatesPassed: state.roadmap.phases.filter((p) => p.gate.passed).length };
  }

  function renderRoadmapView(main) {
    const rStats = getRoadmapStats(), slideWks = Math.round((state.roadmap.slideDays || 0) / 7);
    main.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">18-Month Linked Short Film Roadmap</h1><div class="view-subtitle">1. Letters Never Sent → 2. Fall Into Place → 3. Sliding Doors → 4. The Loops · Dec 27, 2026 – Jun 30, 2028 (${rStats.done}/${rStats.total} deliverables · ${rStats.gatesPassed}/7 Gates)</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <div class="segmented"><button class="seg-btn" id="btnSlide2w">+2 Wks</button><button class="seg-btn" id="btnSlide4w">+4 Wks</button><button class="seg-btn ${slideWks ? 'active' : ''}" id="btnSlideReset" ${slideWks ? '' : 'disabled style="opacity:0.5;cursor:default"'}>${slideWks ? `Reset (+${slideWks}w)` : 'Reset'}</button></div>
          <button class="btn btn-sm btn-primary" id="btnExportFilmIcs">Export Film .ics</button>
        </div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px">
        <div class="segmented"><button class="seg-btn ${ui.roadmapSub === 'phases' ? 'active' : ''}" data-rsub="phases">Roadmap &amp; Gates</button><button class="seg-btn ${ui.roadmapSub === 'continuity' ? 'active' : ''}" data-rsub="continuity">Continuity &amp; Variants</button><button class="seg-btn ${ui.roadmapSub === 'status' ? 'active' : ''}" data-rsub="status">STATUS_CARD.md</button><button class="seg-btn ${ui.roadmapSub === 'rhythm' ? 'active' : ''}" data-rsub="rhythm">Rhythm &amp; Guardrails</button></div>
        <div style="display:flex;align-items:center;gap:10px;min-width:220px"><div class="progress-track" style="flex:1"><div class="progress-fill" style="width:${rStats.pct}%"></div></div><strong class="tabular" style="font-size:12.5px">${rStats.pct}%</strong></div>
      </div>
      <div id="roadmapCanvas"></div>`;

    document.querySelectorAll('[data-rsub]').forEach((b) => { b.onclick = () => { ui.roadmapSub = b.dataset.rsub; renderAll(); }; });
    document.getElementById('btnSlide2w').onclick = () => { state.roadmap.slideDays = (state.roadmap.slideDays || 0) + 14; saveState(); toast('Slid Hard Gates & Freeze Days +2 weeks.'); renderAll(); };
    document.getElementById('btnSlide4w').onclick = () => { state.roadmap.slideDays = (state.roadmap.slideDays || 0) + 28; saveState(); toast('Slid Hard Gates & Freeze Days +4 weeks.'); renderAll(); };
    document.getElementById('btnSlideReset').onclick = () => { if (!state.roadmap.slideDays) return; state.roadmap.slideDays = 0; saveState(); toast('Reset Roadmap dates.'); renderAll(); };
    document.getElementById('btnExportFilmIcs').onclick = () => exportICS({ events: true, shifts: false, gates: true, freeze: true, milestones: true });

    const canvas = document.getElementById('roadmapCanvas');
    if (ui.roadmapSub === 'phases') renderRoadmapPhases(canvas);
    else if (ui.roadmapSub === 'continuity') renderRoadmapContinuity(canvas);
    else if (ui.roadmapSub === 'status') renderRoadmapStatusCard(canvas);
    else renderRoadmapRhythm(canvas);
  }

  function renderRoadmapPhases(canvas) {
    const koDone = state.roadmap.kickoffChecklist.filter((x) => x.done).length;
    canvas.innerHTML = `
      <div class="phase-card" style="border-color:rgba(6,182,212,0.35)">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px"><div><span class="badge badge-cyan">KICKOFF WEEK · DEC 27, 2026 – JAN 3, 2027</span><h3 style="margin:6px 0 0;font-size:15.5px">Kickoff Week Setup Checklist</h3></div><strong class="tabular">${koDone}/${state.roadmap.kickoffChecklist.length} Complete</strong></div>
        ${state.roadmap.kickoffChecklist.map((item) => `<label style="display:flex;align-items:flex-start;gap:10px;padding:7px 0;border-bottom:1px solid var(--border-subtle);cursor:pointer;font-size:13px"><input type="checkbox" data-ko-id="${item.id}" ${item.done ? 'checked' : ''} style="margin-top:3px"><span style="${item.done ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(item.text)}</span></label>`).join('')}
      </div>
      ${state.roadmap.phases.map((ph) => {
        const gDate = slideDate(ph.gate.baseDate), daysLeft = daysBetween(todayStr(), gDate);
        return `<div class="phase-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><div><h3 style="margin:0;font-size:15.5px">${esc(ph.title)}</h3><div class="muted" style="font-size:12px;margin-top:2px">${esc(ph.span)}</div></div><span class="badge ${ph.gate.passed ? 'badge-green' : 'badge-amber'}">◆ Gate ${ph.gate.num} · ${gDate} (${daysLeft >= 0 ? daysLeft + 'd' : 'passed'})</span></div>
          ${ph.months.map((m) => {
            const freeze = (state.roadmap.freezeDays || []).find((fr) => fr.monthNum === m.monthNum);
            const freezeDate = freeze ? slideDate(freeze.baseDate) : '';
            return `<div class="month-entry"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><strong style="font-size:13.5px">Month ${m.monthNum}: ${esc(m.label)}</strong>${freezeDate ? `<span class="badge badge-purple tabular" title="${freeze ? esc(freeze.note) : ''}">❄ Freeze: ${freezeDate}</span>` : ''}</div><button class="btn btn-xs btn-secondary" data-block-month="${m.id}">+ Time-Block</button></div><div class="muted" style="font-size:12px;margin-bottom:4px"><strong style="color:var(--text-primary)">Study (~2h/wk):</strong> ${esc(m.study)}</div><div class="muted" style="font-size:12px;margin-bottom:8px"><strong style="color:var(--text-primary)">Acting / Drill (~1h/wk):</strong> ${esc(m.drill)}</div>${m.deliverables.map((d) => `<label style="display:flex;align-items:flex-start;gap:8px;padding:5px 0;font-size:12.5px;cursor:pointer"><input type="checkbox" data-del-ph="${ph.id}" data-del-m="${m.id}" data-del-id="${d.id}" ${d.done ? 'checked' : ''} style="margin-top:2px"><span style="${d.done ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(d.text)}</span></label>`).join('')}</div>`;
          }).join('')}
          <div class="gate-banner ${ph.gate.passed ? 'passed' : ''}"><div style="flex:1;min-width:220px"><strong style="font-size:13px">◆ HARD GATE ${ph.gate.num} (${gDate}): ${esc(ph.gate.title)}</strong><div style="font-size:12px;opacity:0.9;margin-top:2px">${esc(ph.gate.criteria)}</div></div><button class="btn btn-xs ${ph.gate.passed ? 'btn-success' : 'btn-primary'}" data-toggle-gate="${ph.id}">${ph.gate.passed ? '✓ Gate Passed' : 'Mark Gate Passed'}</button></div>
        </div>`;
      }).join('')}`;

    canvas.querySelectorAll('[data-ko-id]').forEach((cb) => { cb.onchange = () => { const it = state.roadmap.kickoffChecklist.find((x) => x.id === cb.dataset.koId); if (it) { it.done = cb.checked; saveState(); renderAll(); } }; });
    canvas.querySelectorAll('[data-del-id]').forEach((cb) => { cb.onchange = () => { const ph = state.roadmap.phases.find((x) => x.id === cb.dataset.delPh); const m = ph && ph.months.find((x) => x.id === cb.dataset.delM); const d = m && m.deliverables.find((x) => x.id === cb.dataset.delId); if (d) { d.done = cb.checked; saveState(); renderAll(); } }; });
    canvas.querySelectorAll('[data-toggle-gate]').forEach((b) => { b.onclick = () => { const ph = state.roadmap.phases.find((x) => x.id === b.dataset.toggleGate); if (ph) { ph.gate.passed = !ph.gate.passed; saveState(); toast(ph.gate.passed ? `Locked ${ph.gate.title}!` : `Reopened ${ph.gate.title}`); renderAll(); } }; });
    canvas.querySelectorAll('[data-block-month]').forEach((b) => {
      b.onclick = () => {
        let foundMonth = null, foundPhase = null;
        state.roadmap.phases.forEach((ph) => { ph.months.forEach((m) => { if (m.id === b.dataset.blockMonth) { foundMonth = m; foundPhase = ph; } }); });
        if (!foundMonth) return;
        const target = todayStr(), slot = findFreeSlot(target, 90);
        state.events.push({ id: uid('ev'), title: `Film Block — ${foundMonth.label}`, date: target, startTime: slot.startTime, endTime: slot.endTime, calendarId: 'cal_film', recurrence: 'none', reminderMin: 15, constantReminder: false, projectId: foundPhase.projectId, notes: `Study: ${foundMonth.study}\nDrill: ${foundMonth.drill}` });
        saveState(); toast(slot.conflict ? `Time-blocked 90m for "${foundMonth.label}" at ${formatTime(slot.startTime)} (⚠ overlaps shift)` : `Time-blocked 90m for "${foundMonth.label}" today at ${formatTime(slot.startTime)}`, slot.conflict ? 'warn' : 'ok'); renderAll();
      };
    });
  }

  function renderRoadmapContinuity(canvas) {
    canvas.innerHTML = `<div class="card" style="overflow-x:auto"><div class="card-header"><h3 class="card-title">Series Continuity &amp; Variant Blueprint (4-Film Arc)</h3><span class="badge badge-purple">Auto-Saves Locked Notes</span></div><table class="continuity-table"><thead><tr><th>Film</th><th>Variant Styling</th><th>Camera &amp; Color</th><th>Sound Signature</th><th>Hidden "She Knows" Clue</th><th>Locked Production Notes</th></tr></thead><tbody>${state.roadmap.continuity.map((row) => `<tr><td><strong>${esc(row.film)}</strong></td><td>${esc(row.styling)}</td><td>${esc(row.cameraColor)}</td><td>${esc(row.sound)}</td><td style="color:var(--amber)">${esc(row.clue)}</td><td style="min-width:210px"><textarea class="textarea" style="min-height:64px;font-size:12px" data-cont-id="${row.id}">${esc(row.lockedNotes || '')}</textarea></td></tr>`).join('')}</tbody></table></div>`;
    canvas.querySelectorAll('[data-cont-id]').forEach((ta) => { ta.oninput = () => { const r = state.roadmap.continuity.find((x) => x.id === ta.dataset.contId); if (r) { r.lockedNotes = ta.value; saveState(); } }; });
  }

  function buildStatusCardMarkdown() {
    const s = state.roadmap.statusCard;
    return [`PROJECT: ${s.project}`, `DATE / MONTH #: ${s.dateMonth}`, `CURRENT PHASE & HARD GATE: ${s.phaseGate}`, `HOURS AVAILABLE THIS WEEK: ${s.hoursAvailable}`, `SHIPPED SINCE LAST CHECK-IN:\n${s.shipped}`, `ONE PRIMARY GOAL FOR NEXT WEEK: ${s.nextGoal}`, `CURRENT BLOCKER / QUESTION: ${s.blocker}`, `PARKING LOT (post-June 2028 ideas): ${s.parkingLot}`, `LOCKED CONTINUITY DECISIONS: ${s.lockedContinuity}`].join('\n\n');
  }

  function renderRoadmapStatusCard(canvas) {
    const s = state.roadmap.statusCard;
    canvas.innerHTML = `<div class="tasks-3pane"><div class="card"><div class="card-header"><h3 class="card-title">STATUS_CARD.md (Folder 00)</h3><button class="btn btn-xs btn-primary" id="btnLogCheckin">Log Sunday Check-In</button></div><div class="form-grid"><div class="field"><label>Active Film</label><select class="select" id="scProject">${['1. Letters Never Sent', '2. Fall Into Place', '3. Sliding Doors', '4. The Loops'].map((f) => `<option value="${f}" ${s.project === f ? 'selected' : ''}>${f}</option>`).join('')}</select></div><div class="field"><label>Date / Month #</label><input class="input" id="scDateMonth" value="${esc(s.dateMonth)}"></div><div class="field"><label>Current Phase &amp; Gate</label><input class="input" id="scPhaseGate" value="${esc(s.phaseGate)}"></div><div class="field"><label>Hours Available</label><input class="input" id="scHours" value="${esc(s.hoursAvailable)}"></div><div class="field full"><label>Shipped Since Last Check-In</label><textarea class="textarea" id="scShipped">${esc(s.shipped)}</textarea></div><div class="field full"><label>ONE Primary Goal for Next Week</label><input class="input" id="scNextGoal" value="${esc(s.nextGoal)}"></div><div class="field full"><label>Current Blocker / Question</label><input class="input" id="scBlocker" value="${esc(s.blocker)}"></div><div class="field full"><label>Parking Lot (Post-June 2028)</label><input class="input" id="scParking" value="${esc(s.parkingLot)}"></div><div class="field full"><label>Locked Continuity Decisions</label><input class="input" id="scCont" value="${esc(s.lockedContinuity)}"></div></div></div>
      <div style="display:flex;flex-direction:column;gap:12px"><div class="card"><div class="card-header"><h3 class="card-title">Live Markdown Output</h3><div style="display:flex;gap:6px"><button class="btn btn-xs btn-secondary" id="btnCopySc">Copy MD</button><button class="btn btn-xs btn-primary" id="btnDlSc">Download .md</button></div></div><pre id="scPreview" class="mono" style="margin:0;white-space:pre-wrap;font-size:11.5px;background:var(--bg-input);padding:12px;border-radius:8px;border:1px solid var(--border);color:var(--text-secondary)">${esc(buildStatusCardMarkdown())}</pre></div><div class="card"><div class="card-header"><h3 class="card-title">Check-In History (${(s.history || []).length})</h3></div>${(s.history || []).length === 0 ? `<div class="muted" style="font-size:12px">Click "Log Sunday Check-In" each Sunday to archive progress.</div>` : s.history.slice(0, 8).map((h, idx) => `<div style="padding:8px;background:var(--bg-elevated);border-radius:8px;margin-bottom:6px;font-size:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><strong class="tabular">${esc(h.date)}</strong><div style="display:flex;align-items:center;gap:6px"><span class="muted">${esc(h.project)}</span><button class="btn btn-xs btn-ghost" data-view-sc="${idx}">View</button></div></div><div class="muted" style="margin-top:3px">Goal: ${esc(h.nextGoal)}</div></div>`).join('')}</div></div></div>`;

    [['scProject', 'project'], ['scDateMonth', 'dateMonth'], ['scPhaseGate', 'phaseGate'], ['scHours', 'hoursAvailable'], ['scShipped', 'shipped'], ['scNextGoal', 'nextGoal'], ['scBlocker', 'blocker'], ['scParking', 'parkingLot'], ['scCont', 'lockedContinuity']].forEach(([id, key]) => {
      const el = document.getElementById(id);
      const sync = (e) => { state.roadmap.statusCard[key] = e.target.value; saveState(); document.getElementById('scPreview').textContent = buildStatusCardMarkdown(); };
      el.oninput = sync;
      el.onchange = sync;
    });
    document.getElementById('btnCopySc').onclick = () => {
      const md = buildStatusCardMarkdown();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(md).then(() => toast('Copied STATUS_CARD.md!')).catch(() => toast('Copy failed — use Download .md', 'warn'));
      else toast('Clipboard unavailable — use Download .md', 'warn');
    };
    document.getElementById('btnDlSc').onclick = () => { downloadFile('STATUS_CARD.md', buildStatusCardMarkdown(), 'text/markdown'); toast('Downloaded STATUS_CARD.md'); };
    document.getElementById('btnLogCheckin').onclick = () => {
      const now = new Date();
      const stamp = `${todayStr()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      state.roadmap.statusCard.history = state.roadmap.statusCard.history || [];
      state.roadmap.statusCard.history.unshift({
        date: stamp,
        project: s.project,
        nextGoal: s.nextGoal,
        snapshot: buildStatusCardMarkdown(),
        fields: { project: s.project, dateMonth: s.dateMonth, phaseGate: s.phaseGate, hoursAvailable: s.hoursAvailable, shipped: s.shipped, nextGoal: s.nextGoal, blocker: s.blocker, parkingLot: s.parkingLot, lockedContinuity: s.lockedContinuity }
      });
      saveState(); toast('Logged Sunday Status Check-In!'); renderAll();
    };
    canvas.querySelectorAll('[data-view-sc]').forEach((b) => {
      b.onclick = () => {
        const entry = (s.history || [])[Number(b.dataset.viewSc)];
        if (!entry) return;
        openModal(`Check-In Snapshot — ${entry.date}`, `<pre class="mono" style="margin:0;white-space:pre-wrap;font-size:12px;background:var(--bg-input);padding:12px;border-radius:8px;border:1px solid var(--border)">${esc(entry.snapshot || '')}</pre>`, `${entry.fields ? `<button class="btn btn-sm btn-secondary" id="scRestoreSnap">Restore to Editor</button>` : ''}<button class="btn btn-sm btn-primary" id="mCancel">Close</button>`);
        document.getElementById('mCancel').onclick = closeModal;
        const rb = document.getElementById('scRestoreSnap');
        if (rb) rb.onclick = () => { Object.assign(state.roadmap.statusCard, entry.fields); saveState(); closeModal(); renderAll(); toast('Restored check-in snapshot.'); };
      };
    });
  }

  function renderRoadmapRhythm(canvas) {
    const r = state.roadmap.rhythm;
    const totalWk = (r.studyHours || 0) + (r.actingHours || 0) + (r.makingHours || 0) + (r.checkinHours || 0);
    const ratio = r.studyHours > 0 ? (r.makingHours / r.studyHours) : (r.makingHours > 0 ? r.makingHours : 0);
    const pacePct = Math.min(100, Math.round((totalWk / 10) * 100));
    const ratioPct = Math.min(100, Math.round((ratio / 3) * 100));
    const blocks = [
      { key: 'studyHours', label: 'Targeted Study', target: '~2 hrs/wk', hint: 'Only learn craft needed this month; pause tutorials once ready.' },
      { key: 'actingHours', label: 'Acting & Drills', target: '~1 hr/wk', hint: 'Phone monologues, eye-line drills, lighting or Foley. Review muted once.' },
      { key: 'makingHours', label: 'Active Making', target: '3–6 hrs/wk', hint: 'Writing, props, shooting, editing. Target 2:1 to 3:1 over tutorials.' },
      { key: 'checkinHours', label: 'Weekly Check-In', target: '0.5 hr/wk', hint: 'Every Sunday: update STATUS_CARD.md & lock one target.' }
    ];
    const films = [{ key: 'f1', name: '1. Letters Never Sent (3-4p)' }, { key: 'f2', name: '2. Fall Into Place (3-4p)' }, { key: 'f3', name: '3. Sliding Doors (3-4p)' }, { key: 'f4', name: '4. The Loops (10-15p)' }];

    canvas.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Weekly Pace (Target 6-10h)</div><div class="kpi-val" style="color:${totalWk >= 6 && totalWk <= 11 ? 'var(--green)' : 'var(--amber)'}">${totalWk.toFixed(1)}h</div><div class="progress-track" style="margin:6px 0"><div class="progress-fill" style="width:${pacePct}%;background:${totalWk >= 6 && totalWk <= 11 ? 'var(--green)' : 'var(--amber)'}"></div></div><div class="kpi-sub">Sustainable cadence</div></div>
        <div class="kpi-card"><div class="kpi-label">Making : Study Ratio</div><div class="kpi-val" style="color:${ratio >= 2 ? 'var(--green)' : 'var(--red)'}">${ratio.toFixed(1)} : 1</div><div class="progress-track" style="margin:6px 0"><div class="progress-fill" style="width:${ratioPct}%;background:${ratio >= 2 ? 'var(--green)' : 'var(--red)'}"></div></div><div class="kpi-sub">${ratio >= 2 ? 'Healthy ≥ 2:1 making lead' : 'Too many tutorials — go shoot/write!'}</div></div>
      </div>
      <div class="tasks-3pane">
        <div class="card"><div class="card-header"><h3 class="card-title">Weekly Rhythm Tracker</h3><button class="btn btn-xs btn-ghost" id="btnResetRhythm">New Week (0h)</button></div>${blocks.map((b) => `<div style="padding:10px;background:var(--bg-elevated);border-radius:8px;margin-bottom:8px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><strong>${b.label}</strong> <span class="badge">${b.target}</span><div class="muted" style="font-size:11.5px;margin-top:2px">${b.hint}</div></div><div style="display:flex;align-items:center;gap:6px"><button class="btn btn-xs btn-ghost" data-rh-key="${b.key}" data-rh-delta="-0.5">-0.5</button><strong class="tabular" style="min-width:42px;text-align:center">${(r[b.key] || 0).toFixed(1)}h</strong><button class="btn btn-xs btn-primary" data-rh-key="${b.key}" data-rh-delta="0.5">+0.5</button></div></div></div>`).join('')}</div>
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card"><div class="card-header"><h3 class="card-title">Max 3 Script Drafts Cap</h3></div>${films.map((f) => { const val = r.drafts[f.key] || 0; return `<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border-subtle)"><span style="font-size:12.5px;font-weight:600">${f.name}</span><div style="display:flex;align-items:center;gap:6px"><button class="btn btn-xs btn-ghost" data-dr-key="${f.key}" data-dr-delta="-1">-</button><span class="badge ${val >= 3 ? 'badge-amber' : 'badge-p3'} tabular">${val}/3 ${val >= 3 ? 'LOCKED' : ''}</span><button class="btn btn-xs btn-secondary" data-dr-key="${f.key}" data-dr-delta="1">+</button></div></div>`; }).join('')}</div>
          <div class="card"><div class="card-header"><h3 class="card-title">Non-Negotiable Production Rules</h3></div>${[['backup321', '3-2-1 Backup Rule: 3 copies, 2 media types, 1 off-site before wiping cards'], ['clearedMusic', 'Cleared Music Only: royalty-free, public-domain, or original score'], ['writtenReleases', 'Written Actor & Location Releases filed in folder 00'], ['trafficSafety', 'Street & Transit Safety: zero filming near live traffic without buffers/permission']].map(([k, txt]) => `<label style="display:flex;align-items:flex-start;gap:8px;padding:6px 0;font-size:12.5px;cursor:pointer"><input type="checkbox" data-rule-key="${k}" ${r.rules[k] ? 'checked' : ''} style="margin-top:2px"><span>${txt}</span></label>`).join('')}</div>
        </div>
      </div>`;

    document.getElementById('btnResetRhythm').onclick = () => { r.studyHours = 0; r.actingHours = 0; r.makingHours = 0; r.checkinHours = 0; saveState(); renderAll(); };
    canvas.querySelectorAll('[data-rh-key]').forEach((b) => { b.onclick = () => { const k = b.dataset.rhKey; r[k] = Math.max(0, Math.round(((r[k] || 0) + Number(b.dataset.rhDelta)) * 100) / 100); saveState(); renderAll(); }; });
    canvas.querySelectorAll('[data-dr-key]').forEach((b) => { b.onclick = () => { const k = b.dataset.drKey; r.drafts[k] = Math.max(0, Math.min(3, (r.drafts[k] || 0) + Number(b.dataset.drDelta))); saveState(); renderAll(); }; });
    canvas.querySelectorAll('[data-rule-key]').forEach((cb) => { cb.onchange = () => { r.rules[cb.dataset.ruleKey] = cb.checked; saveState(); }; });
  }

  // ==================== VIEW 6: FOCUS STUDIO & HABITS ====================
  function formatClock(sec) { const s = Math.max(0, Math.floor(sec)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

  function setFocusMode(mode) {
    focusTimer.running = false; clearInterval(focusTimer.intervalId); focusTimer.mode = mode;
    if (mode === 'pomodoro') { focusTimer.durationSec = 1500; focusTimer.remainingSec = 1500; }
    else if (mode === 'deep') { focusTimer.durationSec = 3000; focusTimer.remainingSec = 3000; }
    else if (mode === 'break') { focusTimer.durationSec = 300; focusTimer.remainingSec = 300; }
    else { focusTimer.durationSec = 0; focusTimer.elapsedSec = 0; }
    updateSidebarFocusUI(); if (ui.view === 'focus') renderAll();
  }

  function toggleFocusTimer() {
    if (focusTimer.running) { focusTimer.running = false; clearInterval(focusTimer.intervalId); audioEngine.stopAmbient(); }
    else {
      focusTimer.running = true;
      if (focusTimer.sound !== 'off') audioEngine.startAmbient(focusTimer.sound, focusTimer.volume);
      focusTimer.intervalId = setInterval(() => {
        if (focusTimer.mode === 'stopwatch') focusTimer.elapsedSec++;
        else { focusTimer.remainingSec--; if (focusTimer.remainingSec <= 0) completeFocusSession(); }
        updateFocusDigitsOnly();
      }, 1000);
    }
    updateSidebarFocusUI(); if (ui.view === 'focus') renderAll();
  }

  function completeFocusSession(manualLog) {
    focusTimer.running = false; clearInterval(focusTimer.intervalId); audioEngine.stopAmbient(); audioEngine.playChime(false);
    const mins = focusTimer.mode === 'stopwatch' ? Math.max(1, Math.round(focusTimer.elapsedSec / 60)) : Math.max(1, Math.round((focusTimer.durationSec - focusTimer.remainingSec) / 60) || Math.round(focusTimer.durationSec / 60));
    const task = state.tasks.find((t) => t.id === focusTimer.taskId);
    if (focusTimer.mode !== 'break') {
      state.focusLogs.push({ id: uid('fl'), date: todayStr(), minutes: mins, taskTitle: task ? task.title : `${focusTimer.rhythmCategory} block`, category: focusTimer.rhythmCategory });
      const key = { making: 'makingHours', study: 'studyHours', acting: 'actingHours', checkin: 'checkinHours' }[focusTimer.rhythmCategory];
      if (key) state.roadmap.rhythm[key] = Math.round(((state.roadmap.rhythm[key] || 0) + mins / 60) * 100) / 100;
      saveState(); toast(`Logged ${mins}m focus session (${focusTimer.rhythmCategory})!`);
    } else if (!manualLog) toast('Break complete!');
    setFocusMode(focusTimer.mode); renderAll();
  }

  function startFocusForTask(t) { focusTimer.taskId = t.id; ui.view = 'focus'; renderAll(); if (!focusTimer.running) toggleFocusTimer(); }

  function updateFocusDigitsOnly() {
    const txt = focusTimer.mode === 'stopwatch' ? formatClock(focusTimer.elapsedSec) : formatClock(focusTimer.remainingSec);
    const sb = document.getElementById('sbFocusTime'); if (sb) sb.textContent = txt;
    const big = document.getElementById('bigFocusDigits'); if (big) big.textContent = txt;
    const ring = document.getElementById('focusRingFg');
    if (ring && focusTimer.durationSec > 0) { const circ = 2 * Math.PI * 96; ring.style.strokeDashoffset = (circ * (1 - focusTimer.remainingSec / focusTimer.durationSec)).toFixed(1); }
  }

  function updateSidebarFocusUI() {
    const modeEl = document.getElementById('sbFocusMode'); if (!modeEl) return;
    modeEl.textContent = focusTimer.mode.toUpperCase();
    document.getElementById('sbFocusSound').textContent = focusTimer.sound === 'off' ? 'Silent' : focusTimer.sound.toUpperCase();
    document.getElementById('sbFocusTime').textContent = focusTimer.mode === 'stopwatch' ? formatClock(focusTimer.elapsedSec) : formatClock(focusTimer.remainingSec);
    const task = state.tasks.find((t) => t.id === focusTimer.taskId);
    document.getElementById('sbFocusTask').textContent = task ? task.title : 'No active task linked';
    document.getElementById('sbFocusToggle').textContent = focusTimer.running ? 'Pause' : 'Start';
  }

  function calcHabitStreak(habit) {
    let streak = 0; const today = todayStr();
    for (let i = 0; i < 365; i++) { if (habit.history && habit.history[addDaysISO(today, -i)]) streak++; else if (i > 0) break; }
    return streak;
  }

  function renderFocusView(main) {
    const circ = 2 * Math.PI * 96, frac = focusTimer.mode === 'stopwatch' ? 1 : (focusTimer.durationSec ? focusTimer.remainingSec / focusTimer.durationSec : 1);
    const today = todayStr(), todayDone = state.habits.filter((h) => h.history && h.history[today]).length;
    const habitPct = state.habits.length ? Math.round((todayDone / state.habits.length) * 100) : 0;
    const last14 = []; for (let i = 13; i >= 0; i--) last14.push(addDaysISO(today, -i));

    main.innerHTML = `
      <div class="view-header"><div><h1 class="view-title">Focus Studio &amp; Habits</h1><div class="view-subtitle">Pomodoro/Stopwatch with offline Web Audio ambient noise + 14-day Habit Heatmap.</div></div><button class="btn btn-sm btn-primary" id="btnAddHabit">+ New Habit</button></div>
      <div class="focus-grid">
        <div class="card" style="text-align:center">
          <div class="segmented" style="margin-bottom:10px">${[['pomodoro', '25m Focus'], ['deep', '50m Deep'], ['break', '5m Break'], ['stopwatch', 'Stopwatch']].map(([m, lbl]) => `<button class="seg-btn ${focusTimer.mode === m ? 'active' : ''}" data-fmode="${m}">${lbl}</button>`).join('')}</div>
          <div class="timer-ring-wrap"><svg viewBox="0 0 220 220"><circle class="timer-ring-bg" cx="110" cy="110" r="96"></circle><circle id="focusRingFg" class="timer-ring-fg" cx="110" cy="110" r="96" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - frac)).toFixed(1)}"></circle></svg><div class="timer-center"><div class="timer-digits" id="bigFocusDigits">${focusTimer.mode === 'stopwatch' ? formatClock(focusTimer.elapsedSec) : formatClock(focusTimer.remainingSec)}</div><div class="muted" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.08em">${focusTimer.mode}</div></div></div>
          <div style="display:flex;justify-content:center;gap:8px;margin-bottom:14px"><button class="btn btn-primary" id="btnBigFocusToggle" style="min-width:110px">${focusTimer.running ? 'Pause' : 'Start Focus'}</button><button class="btn btn-secondary" id="btnBigFocusReset">Reset</button><button class="btn btn-success" id="btnLogFocusNow">Log Session</button></div>
          <div class="form-grid" style="text-align:left;margin-bottom:12px">
            <div class="field"><label>Linked Task</label><select class="select" id="focusTaskSel"><option value="">General Focus Block</option>${state.tasks.filter((t) => t.status !== 'done' && t.status !== 'wont-do').map((t) => `<option value="${t.id}" ${focusTimer.taskId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select></div>
            <div class="field"><label>Credit Film Rhythm</label><select class="select" id="focusCatSel"><option value="making" ${focusTimer.rhythmCategory === 'making' ? 'selected' : ''}>Active Making</option><option value="study" ${focusTimer.rhythmCategory === 'study' ? 'selected' : ''}>Targeted Study</option><option value="acting" ${focusTimer.rhythmCategory === 'acting' ? 'selected' : ''}>Acting &amp; Drills</option><option value="checkin" ${focusTimer.rhythmCategory === 'checkin' ? 'selected' : ''}>Weekly Check-In</option></select></div>
          </div>
          <div style="text-align:left;padding-top:10px;border-top:1px solid var(--border-subtle)"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:12px;font-weight:700">Offline Ambient Soundscape</span><input type="range" id="ambientVol" min="0.05" max="1" step="0.05" value="${focusTimer.volume}" style="width:100px"></div><div class="sound-pills">${[['off', 'Silent'], ['rain', '🌧 Rain'], ['brown', '🌊 Brown Noise'], ['white', '☁ White Noise'], ['drone', '🎬 Film Drone']].map(([s, lbl]) => `<button class="sound-pill ${focusTimer.sound === s ? 'active' : ''}" data-sound="${s}">${lbl}</button>`).join('')}</div></div>
        </div>
        <div class="card"><div class="card-header"><div><h3 class="card-title">Daily Habits &amp; 14-Day Heatmap</h3><div class="muted" style="font-size:11.5px">Today: ${todayDone}/${state.habits.length} (${habitPct}%) · Tap any cell</div></div><span class="badge badge-green tabular">${habitPct}% Today</span></div><div class="progress-track" style="margin-bottom:12px"><div class="progress-fill" style="width:${habitPct}%"></div></div>${state.habits.map((h) => `<div class="habit-row"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="display:flex;align-items:center;gap:8px"><span style="width:10px;height:10px;border-radius:50%;background:${h.color}"></span><strong style="font-size:13px">${esc(h.name)}</strong></div><div style="display:flex;align-items:center;gap:6px"><span class="badge badge-amber tabular">🔥 ${calcHabitStreak(h)}d</span><button class="btn btn-xs btn-ghost" data-del-habit="${h.id}">&times;</button></div></div><div class="heatmap-14">${last14.map((d) => { const done = !!(h.history && h.history[d]); return `<div class="heat-cell ${done ? 'done' : ''}" style="${done ? `background:${h.color};border-color:${h.color}` : ''}" data-hab-id="${h.id}" data-hab-date="${d}" title="${d}">${Number(d.slice(8, 10))}</div>`; }).join('')}</div></div>`).join('')}</div>
      </div>`;

    document.querySelectorAll('[data-fmode]').forEach((b) => { b.onclick = () => setFocusMode(b.dataset.fmode); });
    document.getElementById('btnBigFocusToggle').onclick = toggleFocusTimer;
    document.getElementById('btnBigFocusReset').onclick = () => setFocusMode(focusTimer.mode);
    document.getElementById('btnLogFocusNow').onclick = () => completeFocusSession(true);
    document.getElementById('focusTaskSel').onchange = (e) => { focusTimer.taskId = e.target.value; updateSidebarFocusUI(); };
    document.getElementById('focusCatSel').onchange = (e) => { focusTimer.rhythmCategory = e.target.value; };
    document.querySelectorAll('[data-sound]').forEach((b) => { b.onclick = () => { focusTimer.sound = b.dataset.sound; if (focusTimer.sound === 'off') audioEngine.stopAmbient(); else audioEngine.startAmbient(focusTimer.sound, focusTimer.volume); updateSidebarFocusUI(); renderAll(); }; });
    document.getElementById('ambientVol').oninput = (e) => { focusTimer.volume = Number(e.target.value); audioEngine.setVolume(focusTimer.volume); };
    document.getElementById('btnAddHabit').onclick = () => openHabitModal();
    document.querySelectorAll('[data-hab-id]').forEach((cell) => { cell.onclick = () => { const h = state.habits.find((x) => x.id === cell.dataset.habId); if (h) { h.history = h.history || {}; h.history[cell.dataset.habDate] = !h.history[cell.dataset.habDate]; saveState(); renderAll(); } }; });
    document.querySelectorAll('[data-del-habit]').forEach((b) => { b.onclick = () => { state.habits = state.habits.filter((x) => x.id !== b.dataset.delHabit); saveState(); renderAll(); }; });
  }

  // ==================== VIEW 7: NOTES & COUNTDOWNS ====================
  function renderNotesView(main) {
    const today = todayStr();
    main.innerHTML = `
      <div class="view-header"><div><h1 class="view-title">Notes &amp; Countdowns</h1><div class="view-subtitle">Pin Hard Gate &amp; custom countdowns to the top ribbon, and capture film sparks &amp; Parking Lot notes.</div></div><div style="display:flex;gap:8px"><button class="btn btn-sm btn-secondary" id="btnAddCountdown">+ Countdown</button><button class="btn btn-sm btn-primary" id="btnAddNote">+ Note</button></div></div>
      <div class="card" style="margin-bottom:16px"><div class="card-header"><h3 class="card-title">Live Countdowns (Hard Gates + Custom)</h3><span class="badge badge-amber">${state.roadmap.phases.filter((p) => !p.gate.passed).length} Active Gates</span></div><div class="kpi-grid" style="margin-bottom:0">${state.roadmap.phases.map((ph) => { const d = slideDate(ph.gate.baseDate), diff = daysBetween(today, d); return `<div class="kpi-card" style="border-left:3px solid ${ph.gate.passed ? 'var(--green)' : 'var(--amber)'}"><div class="kpi-label">◆ Gate ${ph.gate.num} · ${d}</div><div class="kpi-val" style="font-size:20px;color:${ph.gate.passed ? 'var(--green)' : diff <= 30 ? 'var(--red)' : 'var(--amber)'}">${ph.gate.passed ? 'PASSED' : diff === 0 ? 'TODAY' : diff > 0 ? diff + ' days' : Math.abs(diff) + 'd overdue'}</div><div class="kpi-sub">${esc(ph.gate.title)}</div></div>`; }).join('')}${state.countdowns.map((c) => { const diff = daysBetween(today, c.date); return `<div class="kpi-card" style="border-left:3px solid ${c.color || 'var(--cyan)'}"><div style="display:flex;justify-content:space-between;align-items:center"><span class="kpi-label">${c.date}</span><div style="display:flex;gap:4px"><button class="btn btn-xs btn-ghost" data-pin-cd="${c.id}">${c.pinned ? '📌' : 'Pin'}</button><button class="btn btn-xs btn-ghost" data-del-cd="${c.id}">&times;</button></div></div><div class="kpi-val" style="font-size:20px;color:${c.color || 'var(--cyan)'}">${diff >= 0 ? diff + ' days' : Math.abs(diff) + 'd ago'}</div><div class="kpi-sub">${esc(c.title)}</div></div>`; }).join('')}</div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px"><input class="input" id="noteSearchInput" style="max-width:300px" placeholder="Search notes or #tags..." value="${esc(ui.noteSearch)}"><span class="muted" style="font-size:12px" id="notesCountLabel"></span></div>
      <div id="notesGridWrap"></div>`;

    document.getElementById('btnAddCountdown').onclick = () => openCountdownModal();
    document.getElementById('btnAddNote').onclick = () => openNoteModal();
    document.getElementById('noteSearchInput').oninput = (e) => { ui.noteSearch = e.target.value; renderNotesGridOnly(); };
    main.querySelectorAll('[data-pin-cd]').forEach((b) => { b.onclick = () => { const c = state.countdowns.find((x) => x.id === b.dataset.pinCd); if (c) { c.pinned = !c.pinned; saveState(); renderAll(); } }; });
    main.querySelectorAll('[data-del-cd]').forEach((b) => { b.onclick = () => { state.countdowns = state.countdowns.filter((x) => x.id !== b.dataset.delCd); saveState(); renderAll(); }; });
    renderNotesGridOnly();
  }

  function renderNotesGridOnly() {
    const wrap = document.getElementById('notesGridWrap');
    if (!wrap) return;
    const q = (ui.noteSearch || '').toLowerCase();
    const filteredNotes = state.notes
      .filter((n) => !q || (n.title + ' ' + n.body + ' ' + n.tag).toLowerCase().includes(q))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    const countEl = document.getElementById('notesCountLabel');
    if (countEl) countEl.textContent = `${filteredNotes.length} note${filteredNotes.length === 1 ? '' : 's'}`;
    wrap.innerHTML = filteredNotes.length === 0
      ? `<div class="card muted">No notes match "${esc(ui.noteSearch)}".</div>`
      : `<div class="notes-grid">${filteredNotes.map((n) => `<div class="note-card" style="border-top-color:${n.color || 'var(--accent)'}"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px"><strong style="font-size:14px">${n.pinned ? '📌 ' : ''}${esc(n.title)}</strong><div style="display:flex;align-items:center;gap:4px;flex-shrink:0"><span class="badge">#${esc(n.tag || 'note')}</span><button class="btn btn-xs btn-ghost" data-pin-note="${n.id}" title="${n.pinned ? 'Unpin note' : 'Pin note'}">${n.pinned ? 'Unpin' : 'Pin'}</button></div></div><div style="font-size:12.5px;color:var(--text-secondary);white-space:pre-wrap;flex:1">${esc(n.body)}</div><div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--border-subtle)"><span class="dim" style="font-size:11px">${n.updatedAt || ''}</span><div style="display:flex;gap:4px"><button class="btn btn-xs btn-ghost" data-note-totask="${n.id}">→ Task</button><button class="btn btn-xs btn-secondary" data-edit-note="${n.id}">Edit</button><button class="btn btn-xs btn-ghost" data-del-note="${n.id}">&times;</button></div></div></div>`).join('')}</div>`;

    wrap.querySelectorAll('[data-pin-note]').forEach((b) => { b.onclick = () => { const n = state.notes.find((x) => x.id === b.dataset.pinNote); if (n) { n.pinned = !n.pinned; saveState(); renderNotesGridOnly(); } }; });
    wrap.querySelectorAll('[data-edit-note]').forEach((b) => { b.onclick = () => openNoteModal(state.notes.find((x) => x.id === b.dataset.editNote)); });
    wrap.querySelectorAll('[data-del-note]').forEach((b) => { b.onclick = () => { state.notes = state.notes.filter((x) => x.id !== b.dataset.delNote); saveState(); renderNotesGridOnly(); }; });
    wrap.querySelectorAll('[data-note-totask]').forEach((b) => { b.onclick = () => { const n = state.notes.find((x) => x.id === b.dataset.noteTotask); if (!n) return; state.tasks.unshift({ id: uid('t'), title: n.title, projectId: 'proj_f1', priority: 'p2', quadrant: 'q2', status: 'todo', dueDate: todayStr(), scheduledDate: '', scheduledStart: '', durationMin: 45, tags: [n.tag || 'note'], constantReminder: false, notes: n.body, checklist: [] }); saveState(); toast(`Created task from "${n.title}"`); renderNav(); }; });
  }

  // ==================== VIEW 8: INSIGHTS & ANALYTICS ====================
  function renderAnalyticsView(main) {
    const today = todayStr(), last7 = [];
    for (let i = 6; i >= 0; i--) { const d = addDaysISO(today, -i); last7.push({ date: d, label: parseISO(d).toLocaleDateString('en-GB', { weekday: 'short' }), mins: state.focusLogs.filter((l) => l.date === d).reduce((a, b) => a + (b.minutes || 0), 0) }); }
    const maxMin = Math.max(60, ...last7.map((x) => x.mins)), totalFocus7 = last7.reduce((a, b) => a + b.mins, 0);
    const doneTasks = state.tasks.filter((t) => t.status === 'done').length, wontDoTasks = state.tasks.filter((t) => t.status === 'wont-do').length, openTasks = state.tasks.length - doneTasks - wontDoTasks;
    const rStats = getRoadmapStats(), shStats = computeShiftStatsForMonth(today.slice(0, 7));
    let habHits = 0; state.habits.forEach((h) => { last7.forEach((d) => { if (h.history && h.history[d.date]) habHits++; }); });
    const habPossible = state.habits.length * 7, habScore = habPossible ? Math.round((habHits / habPossible) * 100) : 0;

    main.innerHTML = `
      <div class="view-header"><div><h1 class="view-title">Productivity &amp; Production Insights</h1><div class="view-subtitle">Live telemetry across Focus sessions, Eisenhower tasks, Work Shifts, Habits, and your 18-Month Film Roadmap.</div></div></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Focus Time (Last 7d)</div><div class="kpi-val" style="color:var(--accent)">${(totalFocus7 / 60).toFixed(1)}h</div><div class="kpi-sub">${totalFocus7} minutes logged</div></div>
        <div class="kpi-card"><div class="kpi-label">Tasks Done / Won't Do</div><div class="kpi-val">${doneTasks} <span class="muted" style="font-size:15px">/ ${wontDoTasks} cut</span></div><div class="kpi-sub">${openTasks} active tasks remaining</div></div>
        <div class="kpi-card"><div class="kpi-label">18-Month Roadmap</div><div class="kpi-val" style="color:var(--amber)">${rStats.pct}%</div><div class="kpi-sub">${rStats.gatesPassed}/7 Hard Gates passed</div></div>
        <div class="kpi-card"><div class="kpi-label">7-Day Habit Consistency</div><div class="kpi-val" style="color:var(--green)">${habScore}%</div><div class="kpi-sub">${habHits}/${habPossible} check-ins</div></div>
      </div>
      <div class="tasks-3pane">
        <div class="card"><div class="card-header"><h3 class="card-title">Focus Minutes — Last 7 Days</h3><span class="badge badge-cyan tabular">${totalFocus7} min</span></div><div class="bar-chart">${last7.map((d) => `<div class="bar-col"><span class="tabular muted" style="font-size:11px">${d.mins}m</span><div class="bar-fill" style="height:${Math.max(4, Math.round((d.mins / maxMin) * 100))}%"></div><span class="muted" style="font-size:11px">${d.label}</span></div>`).join('')}</div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">18-Month Phase Progress</h3></div>${state.roadmap.phases.map((ph) => { const dels = ph.months.flatMap((m) => m.deliverables); const pct = dels.length ? Math.round((dels.filter((x) => x.done).length / dels.length) * 100) : 0; return `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span class="truncate" style="max-width:75%">${esc(ph.title)}</span><strong class="tabular">${pct}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div></div>`; }).join('')}</div>
      </div>
      <div class="card" style="margin-top:14px"><div class="card-header"><h3 class="card-title">Current Month Work Shift Summary</h3><span class="badge badge-green">${state.settings.currency}${shStats.totalPay.toFixed(0)} est.</span></div><div class="muted" style="font-size:13px">${shStats.shiftDays} shifts scheduled (${shStats.totalHours.toFixed(1)}h total, ${shStats.overtimeHours.toFixed(1)}h weekly overtime) with ${shStats.conflicts.length} conflicts.</div></div>`;
  }

  // ==================== VIEW 9: SYNC (.ICS), BACKUP & SETTINGS ====================
  function renderSettingsView(main) {
    const s = state.settings;
    const tzList = ['Europe/London', 'America/New_York', 'America/Los_Angeles', 'America/Chicago', 'Europe/Paris', 'Asia/Tokyo', 'Asia/Kolkata', 'Australia/Sydney', 'UTC'];
    main.innerHTML = `
      <div class="view-header"><div><h1 class="view-title">Sync, Export &amp; Settings</h1><div class="view-subtitle">Export/import real .ics calendar files for Apple/Google/Outlook, back up as JSON, and tune appearance.</div></div><button class="btn btn-sm btn-secondary" id="btnTestConstantAlert">🔔 Test Constant Reminder</button></div>
      <div class="tasks-3pane">
        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="card"><div class="card-header"><h3 class="card-title">Apple / Google / Outlook Sync (.ics)</h3></div><div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;font-size:12.5px"><label><input type="checkbox" id="icsEv" checked> Calendar Events &amp; Sunday Check-Ins</label><label><input type="checkbox" id="icsSh" checked> Work Shifts</label><label><input type="checkbox" id="icsGa" checked> 7 Hard Gates (18-Month Film Plan)</label><label><input type="checkbox" id="icsFr" checked> 18 Monthly Freeze Days</label><label><input type="checkbox" id="icsMs" checked> Project Milestones</label></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm btn-primary" id="btnExportIcs">Download .ics File</button><label class="btn btn-sm btn-secondary" style="cursor:pointer">Import .ics File<input type="file" id="inputImportIcs" accept=".ics,text/calendar" class="hidden"></label></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">Cross-Device JSON Backup (Laptop ↔ iPhone)</h3></div><div class="muted" style="font-size:12px;margin-bottom:10px">Export a JSON snapshot anytime to move your shifts, tasks, and 18-month progress between devices.</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm btn-secondary" id="btnExportJson">Export JSON Backup</button><label class="btn btn-sm btn-secondary" style="cursor:pointer">Restore JSON<input type="file" id="inputImportJson" accept=".json,application/json" class="hidden"></label><button class="btn btn-sm btn-danger" id="btnResetFactory">Reset Demo Data</button></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">AI Quick Add (Optional Gemini API Key)</h3></div><div class="muted" style="font-size:12px;margin-bottom:8px">Works 100% offline with built-in NLP. Paste a Google AI Studio key below for live Gemini parsing.</div><div class="field"><label>Gemini API Key (stored only in your browser)</label><input class="input mono" type="password" id="setGeminiKey" value="${esc(s.geminiApiKey || '')}" placeholder="AIza..."></div></div>
        </div>
        <div class="card"><div class="card-header"><h3 class="card-title">Appearance &amp; Time Preferences</h3></div><div class="form-grid">
          <div class="field"><label>Theme Surface</label><select class="select" id="setTheme"><option value="obsidian" ${s.theme === 'obsidian' ? 'selected' : ''}>Obsidian Dark</option><option value="oled" ${s.theme === 'oled' ? 'selected' : ''}>Pure OLED Black</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Soft Daylight</option></select></div>
          <div class="field"><label>Accent Palette</label><select class="select" id="setAccent"><option value="indigo" ${s.accent === 'indigo' ? 'selected' : ''}>Indigo / Cyan</option><option value="cyan" ${s.accent === 'cyan' ? 'selected' : ''}>Electric Cyan</option><option value="emerald" ${s.accent === 'emerald' ? 'selected' : ''}>Emerald</option><option value="amber" ${s.accent === 'amber' ? 'selected' : ''}>Cinema Amber</option><option value="rose" ${s.accent === 'rose' ? 'selected' : ''}>Crimson Rose</option></select></div>
          <div class="field"><label>Clock Format</label><select class="select" id="setClock"><option value="24h" ${s.timeFormat === '24h' ? 'selected' : ''}>24-Hour (18:00)</option><option value="12h" ${s.timeFormat === '12h' ? 'selected' : ''}>12-Hour (6:00 PM)</option></select></div>
          <div class="field"><label>Week Starts On</label><select class="select" id="setWeekStart"><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStart === 0 ? 'selected' : ''}>Sunday</option></select></div>
          <div class="field"><label>Primary Time Zone</label><select class="select" id="setTz1">${tzList.map((z) => `<option value="${z}" ${s.primaryTz === z ? 'selected' : ''}>${z}</option>`).join('')}</select></div>
          <div class="field"><label>Secondary Time Zone</label><select class="select" id="setTz2">${tzList.map((z) => `<option value="${z}" ${s.secondaryTz === z ? 'selected' : ''}>${z}</option>`).join('')}</select></div>
          <div class="field"><label>Pay Currency</label><select class="select" id="setCurr"><option value="£" ${s.currency === '£' ? 'selected' : ''}>£ (GBP)</option><option value="$" ${s.currency === '$' ? 'selected' : ''}>$ (USD)</option><option value="€" ${s.currency === '€' ? 'selected' : ''}>€ (EUR)</option></select></div>
          <div class="field"><label>Overtime Threshold (hrs)</label><input class="input" type="number" id="setOt" value="${s.overtimeThreshold || 40}"></div>
          <div class="field full"><label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="setShowRibbon" ${s.showCountdownRibbon ? 'checked' : ''}><span>Pin Live Hard Gate Countdowns Ribbon at top</span></label></div>
        </div></div>
      </div>`;

    document.getElementById('btnTestConstantAlert').onclick = () => triggerPersistentAlert({ id: 'test_alert', title: 'Weekly Status Check-In — Update STATUS_CARD.md', meta: 'Constant Reminder Test · Rings until Snoozed or Done' });
    document.getElementById('btnExportIcs').onclick = () => exportICS({ events: document.getElementById('icsEv').checked, shifts: document.getElementById('icsSh').checked, gates: document.getElementById('icsGa').checked, freeze: document.getElementById('icsFr').checked, milestones: document.getElementById('icsMs').checked });
    document.getElementById('inputImportIcs').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => importICS(r.result); r.readAsText(f); };
    document.getElementById('btnExportJson').onclick = () => { downloadFile(`chronos-studio-backup-${todayStr()}.json`, JSON.stringify(state, null, 2), 'application/json'); toast('Downloaded JSON backup!'); };
    document.getElementById('inputImportJson').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const p = JSON.parse(r.result); if (!p || !Array.isArray(p.events) || !Array.isArray(p.tasks)) throw new Error(); state = mergeWithDefaults(p); saveState(); toast('Restored workspace!'); renderAll(); } catch (err) { toast('Invalid JSON backup.', 'error'); } }; r.readAsText(f); };
    document.getElementById('btnResetFactory').onclick = () => { if (!confirm('Reset Chronos Studio to default 18-Month Film Plan data?')) return; state = createDefaultState(); saveState(); toast('Workspace reset.'); renderAll(); };
    [['setTheme', 'theme'], ['setAccent', 'accent'], ['setClock', 'timeFormat'], ['setWeekStart', 'weekStart', (el) => Number(el.value)], ['setTz1', 'primaryTz'], ['setTz2', 'secondaryTz'], ['setCurr', 'currency'], ['setOt', 'overtimeThreshold', (el) => Number(el.value) || 40], ['setShowRibbon', 'showCountdownRibbon', (el) => el.checked], ['setGeminiKey', 'geminiApiKey']].forEach(([id, key, fn]) => {
      const el = document.getElementById(id); if (el) el.onchange = () => { state.settings[key] = fn ? fn(el) : el.value; saveState(); renderAll(); };
    });
  }

  // ==================== .ICS EXPORT & IMPORT ====================
  function icsDate(iso, hhmm) { const clean = iso.replace(/-/g, ''); return hhmm ? `${clean}T${hhmm.replace(':', '')}00` : clean; }
  function icsEsc(str) { return String(str || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function downloadFile(filename, content, mime) { const blob = new Blob([content], { type: mime }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 300); }

  function exportICS(opts) {
    const tzName = state.settings.primaryTz || 'Europe/London';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chronos Studio//Ultimate PWA//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Chronos Studio Schedule', `X-WR-TIMEZONE:${tzName}`];
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const byDayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const pushEv = ({ uidStr, summary, desc, date, start, end, rrule }) => {
      lines.push('BEGIN:VEVENT', `UID:${uidStr}@chronos-studio`, `DTSTAMP:${stamp}`);
      if (start) {
        const endTime = end || minToTime(timeToMin(start) + 60);
        const endDate = timeToMin(endTime) <= timeToMin(start) ? addDaysISO(date, 1) : date;
        lines.push(`DTSTART:${icsDate(date, start)}`, `DTEND:${icsDate(endDate, endTime)}`);
      } else {
        lines.push(`DTSTART;VALUE=DATE:${icsDate(date)}`, `DTEND;VALUE=DATE:${icsDate(addDaysISO(date, 1))}`);
      }
      if (rrule) lines.push(`RRULE:${rrule}`);
      lines.push(`SUMMARY:${icsEsc(summary)}`);
      if (desc) lines.push(`DESCRIPTION:${icsEsc(desc)}`);
      lines.push('END:VEVENT');
    };
    if (opts.events) {
      const rMap = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
      state.events.forEach((ev) => {
        let rrule = rMap[ev.recurrence] || '';
        if (ev.recurrence === 'weekly' && Array.isArray(ev.recurrenceDays) && ev.recurrenceDays.length) {
          rrule = `FREQ=WEEKLY;BYDAY=${ev.recurrenceDays.map((d) => byDayCodes[d]).filter(Boolean).join(',')}`;
        }
        pushEv({ uidStr: ev.id, summary: ev.title, desc: ev.notes, date: ev.date, start: ev.startTime, end: ev.endTime, rrule });
      });
    }
    if (opts.shifts) Object.entries(state.shifts).forEach(([iso, tplId]) => { const tpl = state.shiftTemplates.find((x) => x.id === tplId); if (tpl) pushEv({ uidStr: `sh_${iso}`, summary: `[SHIFT ${tpl.code}] ${tpl.name}`, desc: `${tpl.start}-${tpl.end}`, date: iso, start: tpl.start, end: tpl.end }); });
    if (opts.gates) state.roadmap.phases.forEach((ph) => pushEv({ uidStr: ph.gate.id, summary: `◆ ${ph.gate.title}`, desc: ph.gate.criteria, date: slideDate(ph.gate.baseDate) }));
    if (opts.freeze) state.roadmap.freezeDays.forEach((fr) => pushEv({ uidStr: fr.id, summary: `❄ ${fr.title}`, desc: fr.note, date: slideDate(fr.baseDate) }));
    if (opts.milestones) state.projects.forEach((p) => (p.milestones || []).forEach((ms) => { if (!ms.id.startsWith('ms_g')) pushEv({ uidStr: ms.id, summary: `◆ ${ms.title} (${p.name})`, desc: p.description, date: ms.date }); }));
    lines.push('END:VCALENDAR');
    downloadFile(`chronos-studio-${todayStr()}.ics`, lines.join('\r\n'), 'text/calendar;charset=utf-8');
    toast('Exported .ics file! Open on iPhone to add to Apple Calendar.');
  }

  function importICS(text) {
    const unfolded = String(text || '').replace(/\r?\n[ \t]/g, '');
    const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
    let added = 0;
    blocks.forEach((blk) => {
      const getVal = (key) => { const m = blk.match(new RegExp(`^${key}(?:;[^:]*)?:([^\\r\\n]+)`, 'm')); return m ? m[1].trim() : ''; };
      const summary = getVal('SUMMARY').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').replace(/\\\\/g, '\\');
      const dtStart = getVal('DTSTART'), dtEnd = getVal('DTEND');
      if (!summary || dtStart.length < 8) return;
      const iso = `${dtStart.slice(0, 4)}-${dtStart.slice(4, 6)}-${dtStart.slice(6, 8)}`;
      const startTime = dtStart.includes('T') && dtStart.length >= 13 ? `${dtStart.slice(9, 11)}:${dtStart.slice(11, 13)}` : '09:00';
      const endTime = dtEnd.includes('T') && dtEnd.length >= 13 ? `${dtEnd.slice(9, 11)}:${dtEnd.slice(11, 13)}` : minToTime(timeToMin(startTime) + 60);
      state.events.push({ id: uid('ics'), title: summary, date: iso, startTime, endTime, calendarId: 'cal_apple', recurrence: 'none', reminderMin: 15, constantReminder: false, notes: getVal('DESCRIPTION').replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\') });
      added++;
    });
    saveState(); toast(added ? `Imported ${added} event(s)!` : 'No VEVENT entries found.', added ? 'ok' : 'warn'); renderAll();
  }

  // ==================== MODALS & DAILY REVIEW ====================
  function openModal(title, bodyHTML, footerHTML) {
    ui.lastFocusedEl = document.activeElement;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHTML;
    document.getElementById('modalFooter').innerHTML = footerHTML;
    document.getElementById('modalOverlay').classList.remove('hidden');
    setTimeout(() => {
      const firstInput = document.querySelector('#modalBody input:not([type="checkbox"]), #modalBody textarea, #modalBody select, #modalFooter button');
      if (firstInput) firstInput.focus();
    }, 20);
  }
  function closeModal() {
    const ov = document.getElementById('modalOverlay');
    if (ov.classList.contains('hidden')) return;
    ov.classList.add('hidden');
    if (ui.lastFocusedEl && typeof ui.lastFocusedEl.focus === 'function') {
      try { ui.lastFocusedEl.focus(); } catch (e) {}
    }
  }

  function openEventModal(ev, defaultDate, defaultStart) {
    const isEdit = !!ev, d = ev ? ev.date : (defaultDate || todayStr()), st = ev ? ev.startTime : (defaultStart || '18:00'), en = ev ? ev.endTime : minToTime(timeToMin(st) + 60);
    const initialRecDays = (ev && Array.isArray(ev.recurrenceDays) && ev.recurrenceDays.length) ? [...ev.recurrenceDays] : [parseISO(d).getDay()];
    const dayOpts = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
    openModal(isEdit ? 'Edit Calendar Event' : 'New Calendar Event', `
      <div id="evConflictBox" class="hidden" style="padding:8px 10px;border-radius:8px;background:var(--red-soft);color:var(--red);font-size:12px;font-weight:600"></div>
      <div class="field"><label>Title</label><input class="input" id="mEvTitle" value="${esc(ev ? ev.title : '')}" placeholder="e.g., Indoor Lighting + POV Test"></div>
      <div class="form-grid">
        <div class="field"><label>Date</label><input class="input" type="date" id="mEvDate" value="${d}"></div>
        <div class="field"><label>Calendar Layer</label><select class="select" id="mEvCal">${state.calendars.map((c) => `<option value="${c.id}" ${(ev ? ev.calendarId : 'cal_film') === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Start Time</label><input class="input" type="time" id="mEvStart" value="${st}"></div>
        <div class="field"><label>End Time</label><input class="input" type="time" id="mEvEnd" value="${en}"></div>
        <div class="field"><label>Recurrence</label><select class="select" id="mEvRec">${[['none', 'Does not repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly (Custom Days)'], ['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([k, l]) => `<option value="${k}" ${(ev ? ev.recurrence : 'none') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Linked Project</label><select class="select" id="mEvProj"><option value="">None</option>${state.projects.map((p) => `<option value="${p.id}" ${(ev && ev.projectId === p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      </div>
      <div class="field ${(ev && ev.recurrence === 'weekly') ? '' : 'hidden'}" id="mEvWeekDaysRow">
        <label>Repeat on Days</label>
        <div class="dow-pills">${dayOpts.map(([num, lbl]) => `<button type="button" class="dow-pill ${initialRecDays.includes(num) ? 'active' : ''}" data-rec-dow="${num}">${lbl}</button>`).join('')}</div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="mEvConst" ${ev && ev.constantReminder ? 'checked' : ''}><span><strong>Constant Reminder</strong></span></label>
      <div class="field"><label>Notes</label><textarea class="textarea" id="mEvNotes">${esc(ev ? ev.notes : '')}</textarea></div>`,
      `${isEdit ? `<button class="btn btn-sm btn-danger" id="mEvDel" style="margin-right:auto">Delete</button>` : ''}<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mEvSave">${isEdit ? 'Save Changes' : 'Create Event'}</button>`);

    const checkConf = () => {
      const c = checkShiftConflict(document.getElementById('mEvDate').value, document.getElementById('mEvStart').value, document.getElementById('mEvEnd').value);
      const box = document.getElementById('evConflictBox');
      if (c) { box.classList.remove('hidden'); box.textContent = `⚠ Shift Conflict: overlaps ${c.name} (${c.start}-${c.end})`; } else box.classList.add('hidden');
    };
    checkConf();
    ['mEvDate', 'mEvStart', 'mEvEnd'].forEach((id) => {
      const el = document.getElementById(id);
      el.onchange = checkConf;
      el.oninput = checkConf;
    });
    const recSel = document.getElementById('mEvRec');
    const wkRow = document.getElementById('mEvWeekDaysRow');
    recSel.onchange = () => { wkRow.classList.toggle('hidden', recSel.value !== 'weekly'); };
    const selectedDays = new Set(initialRecDays);
    wkRow.querySelectorAll('[data-rec-dow]').forEach((btn) => {
      btn.onclick = () => {
        const dNum = Number(btn.dataset.recDow);
        if (selectedDays.has(dNum) && selectedDays.size > 1) selectedDays.delete(dNum);
        else selectedDays.add(dNum);
        btn.classList.toggle('active', selectedDays.has(dNum));
      };
    });
    document.getElementById('mCancel').onclick = closeModal;
    if (isEdit) document.getElementById('mEvDel').onclick = () => { state.events = state.events.filter((x) => x.id !== ev.id); saveState(); closeModal(); renderAll(); };
    document.getElementById('mEvSave').onclick = () => {
      const title = document.getElementById('mEvTitle').value.trim(); if (!title) return toast('Enter an event title.', 'warn');
      const rec = recSel.value;
      const obj = {
        id: isEdit ? ev.id : uid('ev'),
        title,
        date: document.getElementById('mEvDate').value,
        startTime: document.getElementById('mEvStart').value,
        endTime: document.getElementById('mEvEnd').value,
        calendarId: document.getElementById('mEvCal').value,
        recurrence: rec,
        recurrenceDays: rec === 'weekly' ? Array.from(selectedDays).sort((a, b) => a - b) : undefined,
        projectId: document.getElementById('mEvProj').value,
        constantReminder: document.getElementById('mEvConst').checked,
        notes: document.getElementById('mEvNotes').value,
        reminderMin: 15,
        linkToStatusCard: ev ? !!ev.linkToStatusCard : false
      };
      if (isEdit) state.events = state.events.map((x) => x.id === ev.id ? obj : x); else state.events.push(obj);
      saveState(); closeModal(); renderAll(); toast(isEdit ? 'Updated event.' : 'Event created.');
    };
  }

  function openTaskModal(task, defaultQuad, defaultProj) {
    openModal('New Task', `
      <div class="field"><label>Task Title</label><input class="input" id="mTTitle" placeholder="e.g., Lock Draft 2 of Letters Never Sent"></div>
      <div class="form-grid">
        <div class="field"><label>Project</label><select class="select" id="mTProj">${state.projects.map((p) => `<option value="${p.id}" ${(defaultProj || 'proj_f1') === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Priority</label><select class="select" id="mTPrio"><option value="p1">P1 — Critical</option><option value="p2" selected>P2 — High</option><option value="p3">P3 — Normal</option><option value="p4">P4 — Low</option></select></div>
        <div class="field"><label>Eisenhower Quadrant</label><select class="select" id="mTQuad"><option value="q1" ${defaultQuad === 'q1' ? 'selected' : ''}>Q1: Do First</option><option value="q2" ${(!defaultQuad || defaultQuad === 'q2') ? 'selected' : ''}>Q2: Schedule</option><option value="q3" ${defaultQuad === 'q3' ? 'selected' : ''}>Q3: Batch</option><option value="q4" ${defaultQuad === 'q4' ? 'selected' : ''}>Q4: Cut</option></select></div>
        <div class="field"><label>Due Date</label><input class="input" type="date" id="mTDue" value="${todayStr()}"></div>
        <div class="field"><label>Duration (min)</label><input class="input" type="number" id="mTDur" value="45"></div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:12.5px"><input type="checkbox" id="mTConst"><span><strong>Constant Reminder</strong></span></label>
      <div class="field"><label>Notes</label><textarea class="textarea" id="mTNotes"></textarea></div>`,
      `<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mTSave">Create Task</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mTSave').onclick = () => {
      const title = document.getElementById('mTTitle').value.trim(); if (!title) return toast('Enter a task title.', 'warn');
      const nt = { id: uid('t'), title, projectId: document.getElementById('mTProj').value, priority: document.getElementById('mTPrio').value, quadrant: document.getElementById('mTQuad').value, status: 'todo', dueDate: document.getElementById('mTDue').value, scheduledDate: '', scheduledStart: '', durationMin: Number(document.getElementById('mTDur').value) || 45, tags: [], constantReminder: document.getElementById('mTConst').checked, notes: document.getElementById('mTNotes').value, checklist: [] };
      state.tasks.unshift(nt); ui.selectedTaskId = nt.id; saveState(); closeModal(); renderAll(); toast('Task created.');
    };
  }

  function openProjectModal(proj) {
    const isEdit = !!proj;
    openModal(isEdit ? 'Edit Project' : 'New Project', `
      <div class="field"><label>Project Name</label><input class="input" id="mPName" value="${esc(proj ? proj.name : '')}"></div>
      <div class="form-grid"><div class="field"><label>Start Date</label><input class="input" type="date" id="mPStart" value="${proj ? proj.startDate : todayStr()}"></div><div class="field"><label>Target End Date</label><input class="input" type="date" id="mPEnd" value="${proj ? proj.endDate : '2027-06-30'}"></div><div class="field"><label>Color</label><input class="input" type="color" id="mPCol" value="${proj ? proj.color : '#6366f1'}" style="height:38px;padding:3px"></div></div>
      <div class="field"><label>Description</label><textarea class="textarea" id="mPDesc">${esc(proj ? proj.description : '')}</textarea></div>`,
      `${isEdit ? `<button class="btn btn-sm btn-danger" id="mPDel" style="margin-right:auto">Delete</button>` : ''}<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mPSave">Save Project</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    if (isEdit) document.getElementById('mPDel').onclick = () => { state.projects = state.projects.filter((x) => x.id !== proj.id); saveState(); closeModal(); renderAll(); };
    document.getElementById('mPSave').onclick = () => {
      const name = document.getElementById('mPName').value.trim(); if (!name) return;
      const obj = { id: isEdit ? proj.id : uid('proj'), name, startDate: document.getElementById('mPStart').value, endDate: document.getElementById('mPEnd').value, color: document.getElementById('mPCol').value, description: document.getElementById('mPDesc').value, status: 'active', milestones: isEdit ? proj.milestones : [] };
      if (isEdit) state.projects = state.projects.map((x) => x.id === proj.id ? obj : x); else state.projects.push(obj);
      saveState(); closeModal(); renderAll();
    };
  }

  function openMilestoneModal(projId) {
    openModal('Add Calendar Milestone (◆)', `<div class="field"><label>Title</label><input class="input" id="mMsTitle" placeholder="e.g., Camera Test Approved"></div><div class="field"><label>Date</label><input class="input" type="date" id="mMsDate" value="${todayStr()}"></div>`, `<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mMsSave">Add</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mMsSave').onclick = () => { const title = document.getElementById('mMsTitle').value.trim(); const p = state.projects.find((x) => x.id === projId); if (!title || !p) return; p.milestones = p.milestones || []; p.milestones.push({ id: uid('ms'), title, date: document.getElementById('mMsDate').value, done: false }); saveState(); closeModal(); renderAll(); toast('Milestone synced!'); };
  }

  function openShiftTemplateModal(tpl) {
    const isEdit = !!tpl;
    openModal(isEdit ? 'Edit Shift Type' : 'New Shift Type', `
      <div class="form-grid">
        <div class="field"><label>Code</label><input class="input mono" id="mShCode" maxlength="4" value="${esc(tpl ? tpl.code : 'LN')}"></div>
        <div class="field"><label>Name</label><input class="input" id="mShName" value="${esc(tpl ? tpl.name : 'Late Shift')}"></div>
        <div class="field"><label>Start</label><input class="input" type="time" id="mShStart" value="${tpl ? tpl.start : '12:00'}"></div>
        <div class="field"><label>End</label><input class="input" type="time" id="mShEnd" value="${tpl ? tpl.end : '20:00'}"></div>
        <div class="field"><label>Break (min)</label><input class="input" type="number" id="mShBreak" value="${tpl ? tpl.breakMin : 30}"></div>
        <div class="field"><label>Rate (${state.settings.currency})</label><input class="input" type="number" step="0.25" id="mShRate" value="${tpl ? tpl.rate : 15.5}"></div>
        <div class="field"><label>Multiplier</label><input class="input" type="number" step="0.05" id="mShMult" value="${tpl ? tpl.mult : 1.0}"></div>
        <div class="field"><label>Color</label><input class="input" type="color" id="mShCol" value="${tpl ? tpl.color : '#06b6d4'}" style="height:38px;padding:3px"></div>
      </div>`, `${isEdit ? `<button class="btn btn-sm btn-danger" id="mShDel" style="margin-right:auto">Delete</button>` : ''}<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mShSave">Save</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    if (isEdit) document.getElementById('mShDel').onclick = () => {
      state.shiftTemplates = state.shiftTemplates.filter((x) => x.id !== tpl.id);
      Object.keys(state.shifts).forEach((iso) => { if (state.shifts[iso] === tpl.id) delete state.shifts[iso]; });
      if (ui.shiftBrush === tpl.id) ui.shiftBrush = (state.shiftTemplates[0] && state.shiftTemplates[0].id) || 'erase';
      saveState(); closeModal(); renderAll();
    };
    document.getElementById('mShSave').onclick = () => {
      const obj = { id: isEdit ? tpl.id : uid('sh'), code: (document.getElementById('mShCode').value.trim() || 'SH').toUpperCase(), name: document.getElementById('mShName').value.trim() || 'Shift', start: document.getElementById('mShStart').value, end: document.getElementById('mShEnd').value, breakMin: Number(document.getElementById('mShBreak').value) || 0, rate: Number(document.getElementById('mShRate').value) || 15, mult: Number(document.getElementById('mShMult').value) || 1, color: document.getElementById('mShCol').value };
      if (isEdit) state.shiftTemplates = state.shiftTemplates.map((x) => x.id === tpl.id ? obj : x); else state.shiftTemplates.push(obj);
      ui.shiftBrush = obj.id; saveState(); closeModal(); renderAll();
    };
  }

  function openHabitModal() {
    openModal('New Daily Habit', `<div class="field"><label>Habit Name</label><input class="input" id="mHName" placeholder="e.g., 15m DaVinci Resolve Drill"></div><div class="form-grid"><div class="field"><label>Target Days / Week</label><input class="input" type="number" min="1" max="7" id="mHTarget" value="5"></div><div class="field"><label>Color</label><input class="input" type="color" id="mHCol" value="#10b981" style="height:38px;padding:3px"></div></div>`, `<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mHSave">Add Habit</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mHSave').onclick = () => { const name = document.getElementById('mHName').value.trim(); if (!name) return; state.habits.push({ id: uid('hab'), name, color: document.getElementById('mHCol').value, targetPerWeek: Number(document.getElementById('mHTarget').value) || 5, history: {} }); saveState(); closeModal(); renderAll(); };
  }

  function openNoteModal(note) {
    const isEdit = !!note;
    openModal(isEdit ? 'Edit Sticky Note' : 'New Sticky Note', `<div class="field"><label>Title</label><input class="input" id="mNTitle" value="${esc(note ? note.title : '')}"></div><div class="form-grid"><div class="field"><label>Tag</label><input class="input" id="mNTag" value="${esc(note ? note.tag : 'film')}"></div><div class="field"><label>Color</label><input class="input" type="color" id="mNCol" value="${note ? note.color : '#6366f1'}" style="height:38px;padding:3px"></div></div><label style="display:flex;align-items:center;gap:8px;font-size:12.5px"><input type="checkbox" id="mNPin" ${note && note.pinned ? 'checked' : ''}> Pin note</label><div class="field"><label>Content</label><textarea class="textarea" style="min-height:140px" id="mNBody">${esc(note ? note.body : '')}</textarea></div>`, `<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mNSave">Save</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mNSave').onclick = () => {
      const title = document.getElementById('mNTitle').value.trim(); if (!title) return;
      const obj = { id: isEdit ? note.id : uid('note'), title, tag: (document.getElementById('mNTag').value.trim() || 'note').replace(/^#/, ''), color: document.getElementById('mNCol').value, pinned: document.getElementById('mNPin').checked, body: document.getElementById('mNBody').value, updatedAt: todayStr() };
      if (isEdit) state.notes = state.notes.map((x) => x.id === note.id ? obj : x); else state.notes.unshift(obj);
      saveState(); closeModal(); renderAll();
    };
  }

  function openCountdownModal() {
    openModal('New Live Countdown', `<div class="field"><label>Title</label><input class="input" id="mCdTitle" placeholder="e.g., Short #1 Shoot Night"></div><div class="form-grid"><div class="field"><label>Target Date</label><input class="input" type="date" id="mCdDate" value="${addDaysISO(todayStr(), 14)}"></div><div class="field"><label>Color</label><input class="input" type="color" id="mCdCol" value="#06b6d4" style="height:38px;padding:3px"></div></div><label style="display:flex;align-items:center;gap:8px;font-size:12.5px"><input type="checkbox" id="mCdPin" checked> Pin to top ribbon</label>`, `<button class="btn btn-sm btn-ghost" id="mCancel">Cancel</button><button class="btn btn-sm btn-primary" id="mCdSave">Add</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mCdSave').onclick = () => { const title = document.getElementById('mCdTitle').value.trim(); if (!title) return; state.countdowns.push({ id: uid('cd'), title, date: document.getElementById('mCdDate').value, color: document.getElementById('mCdCol').value, pinned: document.getElementById('mCdPin').checked, isGate: false }); saveState(); closeModal(); renderAll(); };
  }

  function openDailyReviewModal() {
    const today = todayStr(), sh = getShiftForDate(today);
    const overdue = state.tasks.filter((t) => (t.status === 'todo' || t.status === 'in-progress') && t.dueDate && t.dueDate < today);
    const dueToday = state.tasks.filter((t) => (t.status === 'todo' || t.status === 'in-progress') && (!t.dueDate || t.dueDate === today));
    openModal(`Plan Your Day — ${formatReadableDate(today)}`, `
      <div class="card card-elevated" style="display:flex;justify-content:space-between;align-items:center"><div><div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-muted)">Today's Work Shift</div><div style="font-weight:700;margin-top:2px">${sh ? `${esc(sh.name)} (${sh.start}-${sh.end})` : 'Day Off — Wide Open for Active Making!'}</div></div>${sh ? `<span class="shift-chip" style="background:${sh.color}">${esc(sh.code)}</span>` : '<span class="badge badge-green">OFF</span>'}</div>
      ${overdue.length ? `<div><div style="font-size:12px;font-weight:700;color:var(--red);margin-bottom:6px">Overdue (${overdue.length})</div>${overdue.map((t) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;background:var(--bg-elevated);border-radius:8px;margin-bottom:5px"><span class="truncate" style="flex:1;font-size:12.5px">${esc(t.title)}</span><button class="btn btn-xs btn-secondary" data-rev-today="${t.id}">Today</button><button class="btn btn-xs btn-ghost" data-rev-wont="${t.id}">Won't Do</button></div>`).join('')}</div>` : ''}
      <div><div style="font-size:12px;font-weight:700;color:var(--accent);margin-bottom:6px">Focus Candidates Today (${dueToday.length})</div>${dueToday.length === 0 ? `<div class="muted" style="font-size:12px">No open tasks due today.</div>` : dueToday.slice(0, 6).map((t) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;background:var(--bg-elevated);border-radius:8px;margin-bottom:5px"><span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span><span class="truncate" style="flex:1;font-size:12.5px">${esc(t.title)}</span><button class="btn btn-xs btn-primary" data-rev-slot="${t.id}">${t.scheduledDate === today ? formatTime(t.scheduledStart) : '+ Slot'}</button></div>`).join('')}</div>`,
      `<button class="btn btn-sm btn-secondary" id="revSmartAll">Auto-Slot All Free Gaps</button><button class="btn btn-sm btn-primary" id="mCancel">Done Planning</button>`);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('revSmartAll').onclick = () => { closeModal(); runSmartPlan(); };
    document.querySelectorAll('[data-rev-today]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.revToday); if (t) { t.dueDate = today; saveState(); openDailyReviewModal(); renderAll(); } }; });
    document.querySelectorAll('[data-rev-wont]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.revWont); if (t) { t.status = 'wont-do'; saveState(); openDailyReviewModal(); renderAll(); } }; });
    document.querySelectorAll('[data-rev-slot]').forEach((b) => { b.onclick = () => { const t = state.tasks.find((x) => x.id === b.dataset.revSlot); if (!t) return; const slot = findFreeSlot(today, t.durationMin || 45); t.scheduledDate = today; t.scheduledStart = slot.startTime; saveState(); toast(`Slotted at ${formatTime(slot.startTime)}`); openDailyReviewModal(); renderAll(); }; });
  }

  // ==================== AI QUICK ADD & SMART PLAN ====================
  async function handleAiQuickAdd(raw) {
    const text = raw.trim(); if (!text) return;
    if (state.settings.geminiApiKey && navigator.onLine) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.settings.geminiApiKey)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: `Today is ${todayStr()}. Parse into JSON ONLY: {"kind":"event|task|shift|habit|note","title":"string","date":"YYYY-MM-DD","startTime":"HH:MM","durationMin":60,"priority":"p1|p2|p3|p4","quadrant":"q1|q2|q3|q4","recurrence":"none|daily|weekdays|weekly|monthly","shiftCode":"AM|DY|PM|NT|OC"}. Input: ${text}` }] }] })
        });
        if (res.ok) {
          const data = await res.json();
          const m = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').match(/\{[\s\S]*\}/);
          if (m) { applyQuickAddResult(JSON.parse(m[0])); return; }
        }
      } catch (e) {}
    }

    const lower = text.toLowerCase();
    let kind = 'event', clean = text;
    if (/^task:/i.test(clean)) { kind = 'task'; clean = clean.replace(/^task:\s*/i, ''); }
    else if (/^shift:/i.test(clean)) { kind = 'shift'; clean = clean.replace(/^shift:\s*/i, ''); }
    else if (/^habit:/i.test(clean)) { kind = 'habit'; clean = clean.replace(/^habit:\s*/i, ''); }
    else if (/^note:/i.test(clean)) { kind = 'note'; clean = clean.replace(/^note:\s*/i, ''); }

    let date = todayStr();
    if (/\btomorrow\b/i.test(clean)) { date = addDaysISO(todayStr(), 1); clean = clean.replace(/\btomorrow\b/i, ''); }
    else if (/\btoday\b/i.test(clean)) { clean = clean.replace(/\btoday\b/i, ''); }
    else {
      const isoM = clean.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoM) { date = isoM[1]; clean = clean.replace(isoM[0], ''); }
      else {
        const dows = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
        const dowM = clean.match(/\b(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i);
        if (dowM) {
          const idx = dows.indexOf(dowM[2].slice(0, 3).toLowerCase());
          let diff = (idx - parseISO(todayStr()).getDay() + 7) % 7;
          if (diff === 0 && dowM[1]) diff = 7;
          else if (diff === 0) diff = 7;
          date = addDaysISO(todayStr(), diff);
          clean = clean.replace(dowM[0], '');
        }
      }
    }

    let startTime = '';
    const tmM = clean.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
    if (tmM && (tmM[2] || tmM[3] || /\bat\b/i.test(tmM[0]))) {
      let h = Number(tmM[1]); const m = Number(tmM[2] || 0), ap = (tmM[3] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) { startTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; clean = clean.replace(tmM[0], ''); }
    }

    let priority = 'p2';
    const pM = clean.match(/!(p[1-4])/i); if (pM) { priority = pM[1].toLowerCase(); clean = clean.replace(pM[0], ''); }
    let recurrence = 'none';
    if (/\bevery\s+day|daily\b/i.test(clean)) { recurrence = 'daily'; clean = clean.replace(/\bevery\s+day|daily\b/i, ''); }
    else if (/\bweekdays\b/i.test(clean)) { recurrence = 'weekdays'; clean = clean.replace(/\bweekdays\b/i, ''); }
    else if (/\bevery\s+(week|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.test(clean)) { recurrence = 'weekly'; clean = clean.replace(/\bevery\s+(week|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i, ''); }
    if (kind === 'event' && !startTime && !/meeting|shoot|call|check-in/i.test(lower)) kind = 'task';
    let shiftCode = '';
    if (kind === 'shift') {
      const codes = state.shiftTemplates.map((t) => t.code.toUpperCase()).sort((a, b) => b.length - a.length);
      const escCode = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const codeRe = codes.length ? new RegExp(`\\b(${codes.map(escCode).join('|')})\\b`, 'i') : null;
      const cm = codeRe ? clean.match(codeRe) : null;
      if (cm) shiftCode = cm[1].toUpperCase();
      else if (/\bmorning\b/i.test(clean)) shiftCode = 'AM';
      else if (/\bevening\b/i.test(clean)) shiftCode = 'PM';
      else if (/\bnight\b/i.test(clean)) shiftCode = 'NT';
      else if (/\bon[-\s]?call\b/i.test(clean)) shiftCode = 'OC';
      else shiftCode = codes[0] || 'DY';
    }

    applyQuickAddResult({ kind, title: clean.replace(/\s+/g, ' ').trim() || text, date, startTime: startTime || '18:00', durationMin: 60, priority, quadrant: priority === 'p1' ? 'q1' : 'q2', recurrence, shiftCode });
  }

  function applyQuickAddResult(res) {
    if (res.kind === 'shift') {
      const tpl = state.shiftTemplates.find((x) => x.code.toUpperCase() === (res.shiftCode || 'DY').toUpperCase()) || state.shiftTemplates[1] || state.shiftTemplates[0];
      if (!tpl) return toast('No shift templates defined.', 'warn');
      const prev = state.shifts[res.date]; state.shifts[res.date] = tpl.id;
      ui.lastAiUndo = () => { if (prev) state.shifts[res.date] = prev; else delete state.shifts[res.date]; };
      toast(`Assigned ${tpl.name} (${tpl.code}) on ${res.date}`);
    } else if (res.kind === 'habit') {
      const id = uid('hab'); state.habits.push({ id, name: res.title, color: '#10b981', targetPerWeek: 5, history: {} });
      ui.lastAiUndo = () => { state.habits = state.habits.filter((x) => x.id !== id); };
      toast(`Added habit "${res.title}"`);
    } else if (res.kind === 'note') {
      const id = uid('note'); state.notes.unshift({ id, title: res.title, tag: 'quick', color: '#a855f7', pinned: false, body: res.title, updatedAt: todayStr() });
      ui.lastAiUndo = () => { state.notes = state.notes.filter((x) => x.id !== id); };
      toast(`Saved quick note "${res.title}"`);
    } else if (res.kind === 'task') {
      const id = uid('t'); state.tasks.unshift({ id, title: res.title, projectId: 'proj_f1', priority: res.priority || 'p2', quadrant: res.quadrant || 'q2', status: 'todo', dueDate: res.date || todayStr(), scheduledDate: '', scheduledStart: '', durationMin: res.durationMin || 45, tags: [], constantReminder: res.priority === 'p1', notes: '', checklist: [] });
      ui.lastAiUndo = () => { state.tasks = state.tasks.filter((x) => x.id !== id); };
      toast(`Added task "${res.title}"`);
    } else {
      const id = uid('ev'), endT = minToTime(timeToMin(res.startTime || '18:00') + (res.durationMin || 60));
      state.events.push({ id, title: res.title, date: res.date || todayStr(), startTime: res.startTime || '18:00', endTime: endT, calendarId: 'cal_film', recurrence: res.recurrence || 'none', reminderMin: 15, constantReminder: false, notes: '' });
      ui.lastAiUndo = () => { state.events = state.events.filter((x) => x.id !== id); };
      toast(`Scheduled "${res.title}" on ${res.date} at ${formatTime(res.startTime || '18:00')}`);
    }
    document.getElementById('btnUndoAi').classList.remove('hidden');
    saveState(); renderAll();
  }

  function runSmartPlan() {
    const today = todayStr();
    const candidates = state.tasks
      .filter((t) => (t.status === 'todo' || t.status === 'in-progress') && !t.scheduledDate)
      .sort((a, b) => (a.priority || 'p3').localeCompare(b.priority || 'p3'))
      .slice(0, 4);
    if (!candidates.length) return toast('No unscheduled open tasks to Smart Plan!');
    let slotted = 0, skipped = 0;
    candidates.forEach((t) => {
      const slot = findFreeSlot(today, t.durationMin || 45);
      if (slot.foundFree) {
        t.scheduledDate = today;
        t.scheduledStart = slot.startTime;
        slotted++;
      } else {
        skipped++;
      }
    });
    saveState();
    ui.view = 'calendar'; ui.calSub = 'day'; ui.calAnchor = today;
    if (slotted && !skipped) toast(`Smart Plan slotted ${slotted} priority task${slotted === 1 ? '' : 's'} around today's Work Shift!`);
    else if (slotted && skipped) toast(`Slotted ${slotted} task${slotted === 1 ? '' : 's'}; ${skipped} left unscheduled (no more shift-free gaps today).`, 'warn');
    else toast('No shift-free time gaps left today to slot tasks.', 'warn');
    renderAll();
  }

  // ==================== COMMAND PALETTE & PERSISTENT REMINDERS ====================
  function fuzzyScore(query, text) {
    if (!query) return 1;
    const t = String(text || '').toLowerCase();
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    let score = 0;
    for (const tok of tokens) {
      const idx = t.indexOf(tok);
      if (idx !== -1) {
        score += (idx === 0 ? 12 : 6) + tok.length;
        continue;
      }
      // Subsequence fuzzy fallback
      let ti = 0, matched = 0, first = -1, last = -1;
      for (let i = 0; i < t.length && ti < tok.length; i++) {
        if (t[i] === tok[ti]) {
          if (first === -1) first = i;
          last = i;
          ti++;
          matched++;
        }
      }
      if (matched < tok.length) return 0;
      score += Math.max(1, 4 - (last - first - tok.length) * 0.1);
    }
    return score;
  }

  function openCommandPalette() {
    ui.lastFocusedEl = document.activeElement;
    document.getElementById('cmdOverlay').classList.remove('hidden');
    const inp = document.getElementById('cmdSearchInput');
    inp.value = '';
    ui.cmdIndex = 0;
    renderCmdResults('');
    setTimeout(() => inp.focus(), 30);
  }
  function closeCommandPalette() {
    const ov = document.getElementById('cmdOverlay');
    if (ov.classList.contains('hidden')) return;
    ov.classList.add('hidden');
    if (ui.lastFocusedEl && typeof ui.lastFocusedEl.focus === 'function') {
      try { ui.lastFocusedEl.focus(); } catch (e) {}
    }
  }

  function renderCmdResults(q) {
    const query = q.trim(), list = [];
    NAV_ITEMS.forEach((n) => list.push({ label: `Go to ${n.label}`, meta: 'View', run: () => setView(n.id) }));
    list.push({ label: 'New Calendar Event', meta: 'Action', run: () => openEventModal() });
    list.push({ label: 'New Task', meta: 'Action', run: () => openTaskModal() });
    list.push({ label: 'Plan Your Day (Daily Review)', meta: 'Action', run: openDailyReviewModal });
    list.push({ label: 'Smart Plan Today Around Shifts', meta: 'Action', run: runSmartPlan });
    list.push({ label: 'Open STATUS_CARD.md', meta: 'Film Plan', run: () => { ui.roadmapSub = 'status'; setView('roadmap'); } });
    list.push({ label: 'Open Weekly Rhythm & Guardrails', meta: 'Film Plan', run: () => { ui.roadmapSub = 'rhythm'; setView('roadmap'); } });
    list.push({ label: 'Open Continuity & Variants Blueprint', meta: 'Film Plan', run: () => { ui.roadmapSub = 'continuity'; setView('roadmap'); } });
    list.push({ label: 'Export Full Schedule (.ics)', meta: 'Sync', run: () => exportICS({ events: true, shifts: true, gates: true, freeze: true, milestones: true }) });
    state.projects.forEach((p) => list.push({ label: p.name, meta: 'Project', run: () => { ui.tasksFilterProj = p.id; ui.tasksSub = 'list'; setView('tasks'); } }));
    state.tasks.forEach((t) => list.push({ label: t.title, meta: `Task · ${t.priority.toUpperCase()}${t.status === 'wont-do' ? " · Won't Do" : ''}`, run: () => { ui.selectedTaskId = t.id; ui.tasksSub = t.status === 'wont-do' ? 'wontdo' : 'list'; setView('tasks'); } }));
    state.roadmap.phases.forEach((ph) => {
      list.push({ label: `◆ ${ph.gate.title} (${slideDate(ph.gate.baseDate)})`, meta: 'Hard Gate', run: () => { ui.roadmapSub = 'phases'; setView('roadmap'); } });
      ph.months.forEach((m) => list.push({ label: `Month ${m.monthNum}: ${m.label}`, meta: '18-Month Plan', run: () => { ui.roadmapSub = 'phases'; setView('roadmap'); } }));
    });
    state.notes.forEach((n) => list.push({ label: n.title, meta: `Note · #${n.tag || 'note'}`, run: () => { ui.noteSearch = ''; setView('notes'); } }));

    const matches = list
      .map((it) => ({ item: it, score: fuzzyScore(query, `${it.label} ${it.meta}`) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 14)
      .map((x) => x.item);
    ui.cmdMatches = matches;
    if (ui.cmdIndex >= matches.length) ui.cmdIndex = Math.max(0, matches.length - 1);

    const box = document.getElementById('cmdResults');
    box.innerHTML = matches.length === 0
      ? `<div class="muted" style="padding:16px;text-align:center">No matches for "${esc(q)}"</div>`
      : matches.map((m, idx) => `<div class="cmd-item ${idx === ui.cmdIndex ? 'active' : ''}" data-cmd-idx="${idx}"><span>${esc(m.label)}</span><span class="badge">${esc(m.meta)}</span></div>`).join('');
    box.querySelectorAll('.cmd-item').forEach((el) => {
      el.onclick = () => {
        const idx = Number(el.dataset.cmdIdx);
        closeCommandPalette();
        if (matches[idx]) matches[idx].run();
      };
    });
  }

  function updateCmdActiveVisual() {
    const box = document.getElementById('cmdResults');
    if (!box) return;
    box.querySelectorAll('.cmd-item').forEach((el) => {
      const active = Number(el.dataset.cmdIdx) === ui.cmdIndex;
      el.classList.toggle('active', active);
      if (active) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function stopPersistentAlert() {
    if (ui.alertChimeInterval) {
      clearInterval(ui.alertChimeInterval);
      ui.alertChimeInterval = null;
    }
    const banner = document.getElementById('persistentAlertBanner');
    if (banner) banner.classList.add('hidden');
  }

  function triggerPersistentAlert(alertObj) {
    stopPersistentAlert();
    ui.activeAlert = alertObj;
    document.getElementById('alertBannerTitle').textContent = alertObj.title;
    document.getElementById('alertBannerMeta').textContent = alertObj.meta || 'Constant Reminder';
    document.getElementById('persistentAlertBanner').classList.remove('hidden');
    audioEngine.playChime(true);
    ui.alertChimeInterval = setInterval(() => {
      if (!document.getElementById('persistentAlertBanner').classList.contains('hidden')) {
        audioEngine.playChime(true);
      } else {
        stopPersistentAlert();
      }
    }, 12000);
  }

  function checkDueReminders() {
    const nowInfo = getNowInPrimaryTz();
    const today = nowInfo.dateISO, nowM = nowInfo.minutes;
    state.events.forEach((ev) => {
      if (!ev.constantReminder || !eventMatchesDate(ev, today)) return;
      const key = `ev_${ev.id}_${today}`;
      if (ui.triggeredAlerts[key] || (ui.snoozedUntil[key] && Date.now() < ui.snoozedUntil[key])) return;
      if (Math.abs(nowM - timeToMin(ev.startTime)) <= 1) {
        ui.triggeredAlerts[key] = true;
        triggerPersistentAlert({ id: ev.id, key, title: ev.title, meta: `Starts at ${formatTime(ev.startTime)} · Constant Reminder` });
      }
    });
    state.tasks.forEach((t) => {
      if (!t.constantReminder || t.status === 'done' || t.status === 'wont-do') return;
      const key = `task_${t.id}_${today}`;
      if (ui.triggeredAlerts[key] || (ui.snoozedUntil[key] && Date.now() < ui.snoozedUntil[key])) return;
      if (t.scheduledDate === today && t.scheduledStart) {
        if (Math.abs(nowM - timeToMin(t.scheduledStart)) <= 1) {
          ui.triggeredAlerts[key] = true;
          triggerPersistentAlert({ id: t.id, taskId: t.id, key, title: t.title, meta: `Scheduled task at ${formatTime(t.scheduledStart)} · Constant Reminder` });
        }
      } else if (!t.scheduledDate && t.dueDate && t.dueDate <= today) {
        ui.triggeredAlerts[key] = true;
        triggerPersistentAlert({ id: t.id, taskId: t.id, key, title: t.title, meta: `${t.dueDate < today ? 'Overdue' : 'Due today'} · Constant Reminder` });
      }
    });
  }

  function openMoreSheet() {
    const grid = document.getElementById('moreSheetGrid');
    grid.innerHTML = NAV_ITEMS.map((n) => `<button class="more-tile" data-ms-view="${n.id}">${n.icon}<span>${n.label}</span></button>`).join('');
    grid.querySelectorAll('[data-ms-view]').forEach((b) => { b.onclick = () => setView(b.dataset.msView); });
    const layersWrap = document.getElementById('moreSheetLayers');
    if (layersWrap) {
      layersWrap.innerHTML = state.calendars.map((c) => `
        <div class="layer-toggle ${c.visible ? '' : 'off'}" data-ms-cal-id="${c.id}">
          <span class="layer-dot" style="background:${c.color}"></span>
          <span class="truncate" style="flex:1">${esc(c.name)}</span>
        </div>`).join('');
      layersWrap.querySelectorAll('[data-ms-cal-id]').forEach((el) => {
        el.onclick = () => {
          const cal = state.calendars.find((x) => x.id === el.dataset.msCalId);
          if (cal) {
            cal.visible = !cal.visible;
            saveState();
            el.classList.toggle('off', !cal.visible);
            renderAll();
          }
        };
      });
    }
    document.getElementById('moreSheetOverlay').classList.remove('hidden');
  }
  function closeMoreSheet() { document.getElementById('moreSheetOverlay').classList.add('hidden'); }

  // ==================== BOOTSTRAP ====================
  function init() {
    const finishShiftPaint = () => {
      if (ui.isPaintingShifts) {
        ui.isPaintingShifts = false;
        saveState();
        renderAll();
      }
    };
    window.addEventListener('pointerup', finishShiftPaint);
    window.addEventListener('pointercancel', finishShiftPaint);
    document.getElementById('btnCollapseSidebar').onclick = () => document.getElementById('sidebar').classList.toggle('collapsed');
    document.getElementById('btnOpenCmd').onclick = openCommandPalette;
    document.getElementById('btnOpenCmdTop').onclick = openCommandPalette;
    document.getElementById('btnMobileBrand').onclick = openMoreSheet;
    document.getElementById('btnDailyReview').onclick = openDailyReviewModal;
    document.getElementById('btnSmartPlan').onclick = runSmartPlan;
    document.getElementById('btnSheetPlanDay').onclick = () => { closeMoreSheet(); openDailyReviewModal(); };
    document.getElementById('btnSheetSmartPlan').onclick = () => { closeMoreSheet(); runSmartPlan(); };
    document.getElementById('btnCloseMoreSheet').onclick = closeMoreSheet;
    document.getElementById('moreSheetOverlay').onclick = (e) => { if (e.target.id === 'moreSheetOverlay') closeMoreSheet(); };
    document.getElementById('btnQuickNew').onclick = () => {
      if (ui.view === 'tasks') openTaskModal();
      else if (ui.view === 'projects') openProjectModal();
      else if (ui.view === 'notes') openNoteModal();
      else if (ui.view === 'shifts') openShiftTemplateModal();
      else openEventModal();
    };
    document.getElementById('sbFocusToggle').onclick = toggleFocusTimer;
    document.getElementById('sbFocusReset').onclick = () => setFocusMode(focusTimer.mode);
    document.getElementById('sbFocusOpen').onclick = () => setView('focus');
    document.getElementById('aiQuickAddForm').onsubmit = (e) => { e.preventDefault(); const inp = document.getElementById('aiQuickAddInput'); const val = inp.value; inp.value = ''; handleAiQuickAdd(val); };
    document.getElementById('btnUndoAi').onclick = () => { if (ui.lastAiUndo) { ui.lastAiUndo(); ui.lastAiUndo = null; document.getElementById('btnUndoAi').classList.add('hidden'); saveState(); renderAll(); toast('Undid last Quick Add.'); } };
    document.getElementById('btnCloseModal').onclick = closeModal;
    document.getElementById('modalOverlay').onclick = (e) => { if (e.target.id === 'modalOverlay') closeModal(); };
    document.getElementById('cmdOverlay').onclick = (e) => { if (e.target.id === 'cmdOverlay') closeCommandPalette(); };
    const cmdInput = document.getElementById('cmdSearchInput');
    cmdInput.oninput = (e) => { ui.cmdIndex = 0; renderCmdResults(e.target.value); };
    cmdInput.onkeydown = (e) => {
      const len = (ui.cmdMatches || []).length;
      if (e.key === 'ArrowDown' && len) { e.preventDefault(); ui.cmdIndex = (ui.cmdIndex + 1) % len; updateCmdActiveVisual(); }
      else if (e.key === 'ArrowUp' && len) { e.preventDefault(); ui.cmdIndex = (ui.cmdIndex - 1 + len) % len; updateCmdActiveVisual(); }
      else if (e.key === 'Enter' && len) {
        e.preventDefault();
        const chosen = ui.cmdMatches[ui.cmdIndex];
        closeCommandPalette();
        if (chosen) chosen.run();
      }
    };
    document.getElementById('btnSnoozeAlert').onclick = () => {
      if (ui.activeAlert && ui.activeAlert.key) {
        ui.snoozedUntil[ui.activeAlert.key] = Date.now() + 600000;
        delete ui.triggeredAlerts[ui.activeAlert.key];
      }
      stopPersistentAlert();
      toast('Snoozed 10 minutes.');
    };
    document.getElementById('btnCompleteAlert').onclick = () => {
      if (ui.activeAlert && ui.activeAlert.taskId) {
        const t = state.tasks.find((x) => x.id === ui.activeAlert.taskId);
        if (t) { t.status = 'done'; saveState(); renderAll(); }
      }
      stopPersistentAlert();
      toast('Reminder completed!');
    };
    document.getElementById('btnDismissAlert').onclick = () => { stopPersistentAlert(); };

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCommandPalette(); return; }
      if (e.key === 'Escape') { closeModal(); closeCommandPalette(); closeMoreSheet(); return; }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (e.key.toLowerCase() === 'n') openEventModal();
      else if (e.key.toLowerCase() === 't') { ui.calAnchor = todayStr(); setView('calendar'); }
      else if (e.key >= '1' && e.key <= '9') { const target = NAV_ITEMS[Number(e.key) - 1]; if (target) setView(target.id); }
    });

    setInterval(checkDueReminders, 30000);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
