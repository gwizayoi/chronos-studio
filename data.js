/* ==========================================================================
   CHRONOS STUDIO — Default State & 18-Month Linked Short Film Roadmap Dataset
   ========================================================================== */

window.CHRONOS_DATA = (function () {
  const STORAGE_KEY = 'chronos_studio_ultimate_v1';

  function formatDateISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addDaysISO(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + days);
    return formatDateISO(dt);
  }

  const todayISO = formatDateISO(new Date());

  function buildFreezeDays() {
    const list = [];
    for (let i = 0; i < 18; i++) {
      const year = 2027 + Math.floor(i / 12);
      const monthIdx = i % 12;
      const lastDay = new Date(year, monthIdx + 1, 0);
      const iso = formatDateISO(lastDay);
      const label = lastDay.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
      list.push({
        id: `freeze_${i + 1}`,
        monthNum: i + 1,
        baseDate: iso,
        title: `Monthly Freeze Day (${i + 1}/18) — ${label}`,
        note: "Audit progress bluntly: did you hit the monthly deliverable or polish sideways? Adjust scope early and use Won't Do to cut bloat."
      });
    }
    return list;
  }

  function createDefaultState() {
    const d0 = todayISO;
    const d1 = addDaysISO(d0, 1);
    const d2 = addDaysISO(d0, 2);
    const d3 = addDaysISO(d0, 3);
    const d4 = addDaysISO(d0, 4);
    const d5 = addDaysISO(d0, 5);
    const dm1 = addDaysISO(d0, -1);
    const dm2 = addDaysISO(d0, -2);
    const dm3 = addDaysISO(d0, -3);
    const dm4 = addDaysISO(d0, -4);
    const dm5 = addDaysISO(d0, -5);

    return {
      version: 1,
      settings: {
        theme: 'obsidian',
        accent: 'indigo',
        timeFormat: '24h',
        weekStart: 1,
        primaryTz: 'Europe/London',
        secondaryTz: 'America/New_York',
        showSecondaryTz: true,
        showArrangeSidebar: true,
        currency: '£',
        overtimeThreshold: 40,
        geminiApiKey: '',
        showCountdownRibbon: true
      },

      calendars: [
        { id: 'cal_film',     name: '18-Month Film Plan',   color: '#6366f1', source: 'Local',   visible: true },
        { id: 'cal_gates',    name: 'Hard Gates & Freeze',  color: '#f59e0b', source: 'Local',   visible: true },
        { id: 'cal_shifts',   name: 'Work Shifts',          color: '#06b6d4', source: 'Local',   visible: true },
        { id: 'cal_personal', name: 'Personal & Life Ops',  color: '#10b981', source: 'Local',   visible: true },
        { id: 'cal_google',   name: 'Google Calendar',      color: '#3b82f6', source: 'Google',  visible: true },
        { id: 'cal_apple',    name: 'Apple iCloud',         color: '#ec4899', source: 'Apple',   visible: true },
        { id: 'cal_outlook',  name: 'Outlook',              color: '#8b5cf6', source: 'Outlook', visible: false }
      ],

      events: [
        {
          id: 'ev_sunday_checkin',
          title: 'Weekly Status Check-In (STATUS_CARD.md)',
          date: '2026-12-27',
          startTime: '18:00',
          endTime: '18:30',
          calendarId: 'cal_film',
          recurrence: 'weekly',
          recurrenceDays: [0],
          reminderMin: 15,
          constantReminder: true,
          projectId: 'proj_f1',
          notes: 'Update STATUS_CARD.md, log shipped work, and lock ONE primary goal for next week.',
          linkToStatusCard: true
        },
        {
          id: 'ev_kickoff_setup',
          title: 'Kickoff Week: Folder Tree & Baseline Acting Test',
          date: '2026-12-27',
          startTime: '10:00',
          endTime: '12:00',
          calendarId: 'cal_film',
          recurrence: 'none',
          reminderMin: 15,
          constantReminder: false,
          projectId: 'proj_f1',
          notes: 'Build cloud folders 00-99, place STATUS_CARD.md, record 5-min baseline acting video, pick Tier 0 gear.'
        },
        {
          id: 'ev_craft_study',
          title: 'Targeted Film Study: Three-Act & Subtext',
          date: d1,
          startTime: '19:00',
          endTime: '20:30',
          calendarId: 'cal_film',
          recurrence: 'none',
          reminderMin: 10,
          constantReminder: false,
          projectId: 'proj_f1',
          notes: 'Keep making 2:1 or 3:1 over tutorials. Pause videos once ready to test.'
        },
        {
          id: 'ev_acting_drill',
          title: 'On-Camera Acting Drill (Review Muted First)',
          date: d3,
          startTime: '18:30',
          endTime: '19:30',
          calendarId: 'cal_film',
          recurrence: 'none',
          reminderMin: 15,
          constantReminder: false,
          projectId: 'proj_f1',
          notes: 'Read short scene aloud on camera focusing on listening and pauses.'
        },
        {
          id: 'ev_personal_gym',
          title: 'Strength & Mobility Session',
          date: d2,
          startTime: '07:30',
          endTime: '08:30',
          calendarId: 'cal_personal',
          recurrence: 'weekdays',
          reminderMin: 15,
          constantReminder: false,
          projectId: 'proj_life',
          notes: 'Keep energy high for shoots and work shifts.'
        }
      ],

      shiftTemplates: [
        { id: 'sh_am', code: 'AM', name: 'Morning Shift', start: '06:00', end: '14:00', breakMin: 30, rate: 15.5, mult: 1.0,  color: '#0ea5e9' },
        { id: 'sh_dy', code: 'DY', name: 'Day Shift',     start: '09:00', end: '17:30', breakMin: 30, rate: 15.5, mult: 1.0,  color: '#6366f1' },
        { id: 'sh_pm', code: 'PM', name: 'Evening Shift', start: '14:00', end: '22:00', breakMin: 30, rate: 15.5, mult: 1.15, color: '#f59e0b' },
        { id: 'sh_nt', code: 'NT', name: 'Night Shift',   start: '22:00', end: '06:00', breakMin: 45, rate: 15.5, mult: 1.35, color: '#a855f7' },
        { id: 'sh_oc', code: 'OC', name: 'On-Call / OT',  start: '08:00', end: '18:00', breakMin: 45, rate: 15.5, mult: 1.5,  color: '#10b981' }
      ],

      shifts: {
        [d1]: 'sh_dy',
        [d2]: 'sh_dy',
        [d4]: 'sh_pm',
        [d5]: 'sh_pm'
      },

      projects: [
        {
          id: 'proj_f1',
          name: '1. Letters Never Sent',
          color: '#6366f1',
          status: 'active',
          startDate: '2026-12-27',
          endDate: '2027-06-30',
          description: 'Short #1 (Indoors): First-person POV, warm memories shifting cold blue/grey. Hair low over brows, darker clothes, rain & paper folds.',
          milestones: [
            { id: 'ms_g1', title: 'Gate 1: Foundation Lock', date: '2027-02-28', done: false },
            { id: 'ms_g2', title: 'Gate 2: Short #1 Ready', date: '2027-04-30', done: false },
            { id: 'ms_g3', title: 'Gate 3: Letters Never Sent Exported', date: '2027-06-30', done: false }
          ]
        },
        {
          id: 'proj_f2',
          name: '2. Fall Into Place',
          color: '#06b6d4',
          status: 'planned',
          startDate: '2027-07-01',
          endDate: '2027-08-31',
          description: 'Short #2 (Single Room + VFX Lab): Locked tripods, top-down macro puzzle inserts, split-screen double & clean-plate disappearance VFX.',
          milestones: [
            { id: 'ms_g4', title: 'Gate 4: Short #2 + 2 VFX Tests', date: '2027-08-31', done: false }
          ]
        },
        {
          id: 'proj_f3',
          name: '3. Sliding Doors',
          color: '#10b981',
          status: 'planned',
          startDate: '2027-09-01',
          endDate: '2027-10-31',
          description: 'Short #3 (Exteriors & Timing): Handheld third-person street framing, missed bus reset anchor, trilogy continuity watchdown.',
          milestones: [
            { id: 'ms_g5', title: 'Gate 5: Short #3 + Continuity Audit', date: '2027-10-31', done: false }
          ]
        },
        {
          id: 'proj_f4',
          name: '4. The Loops (Finale)',
          color: '#f59e0b',
          status: 'planned',
          startDate: '2027-11-01',
          endDate: '2028-06-30',
          description: 'Multi-Variant Finale (10-15 pages) fusing all 3 styling kits, camera grammars & sound motifs into one 2-second loop reset reveal, plus 4-film release.',
          milestones: [
            { id: 'ms_g6', title: 'Gate 6: The Loops Picture Lock', date: '2028-02-29', done: false },
            { id: 'ms_g7', title: 'Gate 7: 4-Film Release & Debrief', date: '2028-06-30', done: false }
          ]
        },
        {
          id: 'proj_life',
          name: 'Personal & Work Ops',
          color: '#ec4899',
          status: 'active',
          startDate: '2026-12-27',
          endDate: '2028-06-30',
          description: 'Day-to-day errands, shift balance, backups, health, and personal routines.',
          milestones: []
        }
      ],

      tasks: [
        {
          id: 't_1',
          title: 'Create cloud folder tree (00-99) & place STATUS_CARD.md',
          projectId: 'proj_f1',
          priority: 'p1',
          quadrant: 'q1',
          status: 'in-progress',
          dueDate: d0,
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 45,
          tags: ['kickoff', 'setup'],
          constantReminder: true,
          notes: 'Folders: 00_Series_Bible_and_Tracker, 01_Letters_Never_Sent, 02_Fall_Into_Place, 03_Sliding_Doors, 04_The_Loops, 05_Shared_Assets, 99_Backups.',
          checklist: [
            { id: 'c1', text: 'Create 00-05 and 99_Backups in Drive/Cloud', done: true },
            { id: 'c2', text: 'Save STATUS_CARD.md into folder 00', done: false }
          ]
        },
        {
          id: 't_2',
          title: 'Record 5-min baseline acting video (review muted)',
          projectId: 'proj_f1',
          priority: 'p1',
          quadrant: 'q1',
          status: 'todo',
          dueDate: d1,
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 30,
          tags: ['acting', 'kickoff'],
          constantReminder: false,
          notes: 'Phone across room, look slightly off-lens, recall a bittersweet memory silently for 30 sec, save in 05_Shared_Assets.',
          checklist: [
            { id: 'c3', text: 'Set phone across room at eye level', done: false },
            { id: 'c4', text: 'Record 30s silent memory recall + review muted', done: false }
          ]
        },
        {
          id: 't_3',
          title: 'Draft 1-page Series Bible (loop rules & variant blind spots)',
          projectId: 'proj_f1',
          priority: 'p2',
          quadrant: 'q2',
          status: 'todo',
          dueDate: '2027-01-31',
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 90,
          tags: ['writing', 'bible'],
          constantReminder: false,
          notes: 'Define loop trigger, reset rules, variant blind spots, and her secret awareness across all 4 films.',
          checklist: []
        },
        {
          id: 't_4',
          title: 'Shoot three 60-second silent phone camera exercises',
          projectId: 'proj_f1',
          priority: 'p2',
          quadrant: 'q2',
          status: 'todo',
          dueDate: '2027-01-24',
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 60,
          tags: ['camera', 'drill'],
          constantReminder: false,
          notes: '1) Wide-only, 2) Close-ups only, 3) Light/shadow mood shift.',
          checklist: [
            { id: 'c5', text: '60s wide-only exercise', done: false },
            { id: 'c6', text: '60s close-ups only exercise', done: false },
            { id: 'c7', text: '60s light/shadow mood shift', done: false }
          ]
        },
        {
          id: 't_5',
          title: 'Install free DaVinci Resolve & verify Tier 0 phone manual video app',
          projectId: 'proj_f1',
          priority: 'p3',
          quadrant: 'q3',
          status: 'todo',
          dueDate: d3,
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 30,
          tags: ['gear', 'tier0'],
          constantReminder: false,
          notes: 'Pause all gear shopping until lighting/audio/POV tests are complete.',
          checklist: []
        },
        {
          id: 't_6',
          title: 'Research cinema cameras & cinema lenses before finishing Short #1',
          projectId: 'proj_f1',
          priority: 'p4',
          quadrant: 'q4',
          status: 'wont-do',
          dueDate: d0,
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 60,
          tags: ['scope-cut', 'gear'],
          constantReminder: false,
          notes: "Explicitly marked Won't Do per Kickoff rule: use Tier 0 gear (smartphone + household lamps + free Resolve) and pause gear shopping.",
          checklist: []
        },
        {
          id: 't_7',
          title: 'Sync next 2 weeks of Work Shifts into Shift Painter',
          projectId: 'proj_life',
          priority: 'p2',
          quadrant: 'q1',
          status: 'todo',
          dueDate: d0,
          scheduledDate: '',
          scheduledStart: '',
          durationMin: 15,
          tags: ['shifts', 'ops'],
          constantReminder: false,
          notes: 'Ensure film blocks never collide with work shifts.',
          checklist: []
        }
      ],

      habits: [
        { id: 'hab_1', name: 'Film Craft Study (20m focused)', color: '#6366f1', targetPerWeek: 5, history: { [dm5]: true, [dm4]: true, [dm2]: true, [dm1]: true } },
        { id: 'hab_2', name: 'Acting / Eye-Line Drill (10m)',  color: '#06b6d4', targetPerWeek: 4, history: { [dm4]: true, [dm2]: true, [dm1]: true } },
        { id: 'hab_3', name: 'Active Making Block (45m+)',     color: '#10b981', targetPerWeek: 5, history: { [dm5]: true, [dm3]: true, [dm1]: true } },
        { id: 'hab_4', name: '3-2-1 Footage & Notes Backup',   color: '#f59e0b', targetPerWeek: 7, history: { [dm3]: true, [dm2]: true, [dm1]: true, [d0]: true } },
        { id: 'hab_5', name: 'Lights-Out Wind Down',           color: '#a855f7', targetPerWeek: 6, history: { [dm5]: true, [dm4]: true, [dm3]: true, [dm1]: true } }
      ],

      notes: [
        {
          id: 'note_1',
          title: 'Parking Lot (Post-June 2028 Ideas)',
          tag: 'parking-lot',
          color: '#a855f7',
          pinned: true,
          updatedAt: d0,
          body: '• Feature-length expansion of The Loops universe\n• Behind-the-scenes mini-doc from 18 months of STATUS_CARD logs\n• Experimental silent noir shot solely on vintage 50mm'
        },
        {
          id: 'note_2',
          title: 'Tier 0 Starting Kit',
          tag: 'gear',
          color: '#06b6d4',
          pinned: true,
          updatedAt: d0,
          body: '• Smartphone + manual video app (lock 24fps, 1/48 shutter, WB)\n• Household lamps + DIY diffusion / dark blanket for negative fill\n• Closet with hanging clothes for dry VO recording\n• Free DaVinci Resolve (Edit + Color + Fusion VFX)'
        },
        {
          id: 'note_3',
          title: 'Dialogue & Motif Sparks',
          tag: 'story',
          color: '#f59e0b',
          pinned: false,
          updatedAt: d0,
          body: '• Bus-door pneumatic hiss becomes the 2-second acoustic reset cue.\n• Puzzle piece tucked in the crease of the worn envelope links Short #1 and Short #2.'
        }
      ],

      countdowns: [
        { id: 'cd_custom_1', title: 'Kickoff Week Finish', date: '2027-01-03', color: '#06b6d4', pinned: true, isGate: false }
      ],

      focusLogs: [
        { id: 'fl_1', date: dm5, minutes: 50, taskTitle: 'Story structure notes', category: 'study' },
        { id: 'fl_2', date: dm4, minutes: 75, taskTitle: 'Series Bible outline', category: 'making' },
        { id: 'fl_3', date: dm3, minutes: 30, taskTitle: 'Off-camera reaction drill', category: 'acting' },
        { id: 'fl_4', date: dm2, minutes: 90, taskTitle: 'Folder tree & tracker design', category: 'making' },
        { id: 'fl_5', date: dm1, minutes: 45, taskTitle: 'Exposure triangle study', category: 'study' },
        { id: 'fl_6', date: d0,  minutes: 25, taskTitle: 'Kickoff Week checklist', category: 'making' }
      ],

      roadmap: {
        slideDays: 0,
        kickoffRange: { start: '2026-12-27', end: '2027-01-03' },
        kickoffChecklist: [
          { id: 'ko_1', text: 'Create cloud-synced Project Hub folders: 00_Series_Bible_and_Tracker, 01_Letters_Never_Sent, 02_Fall_Into_Place, 03_Sliding_Doors, 04_The_Loops, 05_Shared_Assets, 99_Backups.', done: false },
          { id: 'ko_2', text: 'Paste the STATUS_CARD.md template into folder 00_Series_Bible_and_Tracker.', done: false },
          { id: 'ko_3', text: 'Enter all 7 Hard Gates, weekly Sunday reviews, and 18 Monthly Freeze Days into your calendar (pre-loaded in Chronos — export .ics to Apple/Google).', done: true },
          { id: 'ko_4', text: 'Record a 5-minute baseline acting test (phone across room, look slightly off-lens, recall a bittersweet memory silently for 30 sec, review muted) and save inside 05_Shared_Assets.', done: false },
          { id: 'ko_5', text: 'Choose starting equipment tier (default: smartphone + manual video app, household lamps, free DaVinci Resolve) and pause gear shopping until tests are complete.', done: false }
        ],
        freezeDays: buildFreezeDays(),
        phases: [
          {
            id: 'ph_1',
            title: 'Months 1–2: Foundations, Acting Basics & Series Bible',
            span: 'Jan 1 – Feb 28, 2027',
            projectId: 'proj_f1',
            gate: {
              id: 'gate_1', num: 1, title: 'Gate 1: Foundation Lock', baseDate: '2027-02-28',
              criteria: '1-page Series Bible locked, 3 silent camera exercises shot, Letters Never Sent Draft 2 done.',
              passed: false
            },
            months: [
              {
                id: 'm_1', monthNum: 1, label: 'Jan 2027 — Story & Grammar', baseStart: '2027-01-01',
                study: 'Three-act structure, wants vs. needs, subtext, screenplay format, and shot psychology.',
                drill: 'Read one short scene aloud twice a week on camera (focus on listening and pauses).',
                deliverables: [
                  { id: 'del_1a', text: 'Shoot 3 × 60-sec silent phone exercises (wide-only, close-ups only, light/shadow mood shift)', done: false },
                  { id: 'del_1b', text: 'Draft 1-page Series Bible defining loop trigger, reset rules, variant blind spots & her secret awareness', done: false }
                ]
              },
              {
                id: 'm_2', monthNum: 2, label: 'Feb 2027 — Camera & Drafts', baseStart: '2027-02-01',
                study: 'Exposure triangle (180-degree shutter rule, aperture, ISO), 24 fps, white balance, focal lengths, rule of thirds, eye-lines, 180-degree axis rule.',
                drill: 'Record a 1-minute first-person monologue reacting off-camera and review muted.',
                deliverables: [
                  { id: 'del_2a', text: 'Write Draft 1 & Draft 2 of Letters Never Sent (3–4 pages)', done: false },
                  { id: 'del_2b', text: 'Lock the one concrete mistake he made in Letters Never Sent', done: false }
                ]
              }
            ]
          },
          {
            id: 'ph_2',
            title: 'Months 3–4: Pre-Production, Indoor Lighting, Sound & POV',
            span: 'Mar 1 – Apr 30, 2027',
            projectId: 'proj_f1',
            gate: {
              id: 'gate_2', num: 2, title: 'Gate 2: Short #1 Ready', baseDate: '2027-04-30',
              criteria: 'Shooting script locked, hero props built & photographed, lighting/audio/POV test approved.',
              passed: false
            },
            months: [
              {
                id: 'm_3', monthNum: 3, label: 'Mar 2027 — Producing & Props', baseStart: '2027-03-01',
                study: 'Script breakdowns, shot lists, overhead blocking diagrams, basic budgets, call sheets, color palettes.',
                drill: 'Rehearse physical beats (unfolding letters, hesitating at doors).',
                deliverables: [
                  { id: 'del_3a', text: 'Lock Draft 3 (shooting script) of Letters Never Sent', done: false },
                  { id: 'del_3b', text: 'Build & photograph shared hero props: worn letter/envelope, ink style & loose puzzle piece', done: false }
                ]
              },
              {
                id: 'm_4', monthNum: 4, label: 'Apr 2027 — Lighting, Audio & POV', baseStart: '2027-04-01',
                study: 'Soft/hard light, warm vs. cool color temp, three-point lighting, negative fill, shotgun vs. lav mics, gain staging, room tone (30–60s), slating, chest/chin-level POV rigging.',
                drill: 'Record a scratch voiceover in a blanketed closet.',
                deliverables: [
                  { id: 'del_4a', text: 'Run a 1-evening lighting + audio + POV test in shooting rooms', done: false },
                  { id: 'del_4b', text: 'Finalize shot list, storyboards, and shooting schedule', done: false }
                ]
              }
            ]
          },
          {
            id: 'ph_3',
            title: 'Months 5–6: Short #1 — Letters Never Sent (Indoors)',
            span: 'May 1 – Jun 30, 2027',
            projectId: 'proj_f1',
            gate: {
              id: 'gate_3', num: 3, title: 'Gate 3: Short #1 Exported', baseDate: '2027-06-30',
              criteria: 'Letters Never Sent filmed indoors, match-cut edited, sound-designed, graded, and backed up.',
              passed: false
            },
            months: [
              {
                id: 'm_5', monthNum: 5, label: 'May 2027 — Indoor Shoot', baseStart: '2027-05-01',
                study: 'Playable acting actions (verbs, not vague feelings), continuity logging, manual exposure/focus locking, 3-2-1 backups.',
                drill: 'Capture room tone & Foley (paper folds, rain taps) cleanly.',
                deliverables: [
                  { id: 'del_5a', text: 'Shoot over 2–3 evenings grouped by room/lighting (warm memories first, then colder uncropped reveals from identical POV positions)', done: false },
                  { id: 'del_5b', text: 'Style hair low over brows, darker clothes & heavier shadows; run 3-2-1 backup immediately on wrap', done: false }
                ]
              },
              {
                id: 'm_6', monthNum: 6, label: 'Jun 2027 — Post-Production', baseStart: '2027-06-01',
                study: 'Assembly cuts, J/L cuts, match cuts, rhythm/silence, noise reduction, EQ/compression, handwritten overlays, color correction, music licensing.',
                drill: 'Review cut muted once and audio-only once for rhythm.',
                deliverables: [
                  { id: 'del_6a', text: 'Edit, add crossed-out text overlays, record final VO, mix sparse piano/silence, grade warm-to-cold shifts', done: false },
                  { id: 'del_6b', text: 'Export master + phone copy; screen for 3–5 honest viewers and apply one polish pass', done: false }
                ]
              }
            ]
          },
          {
            id: 'ph_4',
            title: 'Months 7–8: Short #2 — Fall Into Place (Single Room + VFX Lab)',
            span: 'Jul 1 – Aug 31, 2027',
            projectId: 'proj_f2',
            gate: {
              id: 'gate_4', num: 4, title: 'Gate 4: Short #2 + VFX', baseDate: '2027-08-31',
              criteria: 'Fall Into Place exported + 2 locked-tripod VFX tests (split-screen double & disappearance).',
              passed: false
            },
            months: [
              {
                id: 'm_7', monthNum: 7, label: 'Jul 2027 — Design & Shoot', baseStart: '2027-07-01',
                study: 'Art direction, set dressing, locked-off tripod discipline, overhead/top-down rigs, macro inserts, clean plates.',
                drill: 'Practice locked-off tripod frame matching & clean plate capture.',
                deliverables: [
                  { id: 'del_7a', text: 'Write & lock Fall Into Place (3–4 pages, max 3 drafts)', done: false },
                  { id: 'del_7b', text: 'Build custom puzzle (assembled image differs from box cover; plant clue she left it outside) & shoot 2 days in one moving-out apartment', done: false }
                ]
              },
              {
                id: 'm_8', monthNum: 8, label: 'Aug 2027 — Color & Mandatory VFX Lab', baseStart: '2027-08-01',
                study: 'Waveform/parade/vectorscope, contrast curves, skin-tone isolation, node grading, 2D split-screen masking in Fusion/Resolve.',
                drill: 'Composite lighting-matched masked edges.',
                deliverables: [
                  { id: 'del_8a', text: 'Mandatory VFX Lab: (1) split-screen double sitting left then right, (2) clean-plate disappearance cut', done: false },
                  { id: 'del_8b', text: 'Finish editing, cardboard-click Foley mix, grading, and export Short #2', done: false }
                ]
              }
            ]
          },
          {
            id: 'ph_5',
            title: 'Months 9–10: Short #3 — Sliding Doors (Exteriors & Timing)',
            span: 'Sep 1 – Oct 31, 2027',
            projectId: 'proj_f3',
            gate: {
              id: 'gate_5', num: 5, title: 'Gate 5: Short #3 + Audit', baseDate: '2027-10-31',
              criteria: 'Sliding Doors exported + back-to-back continuity watchdown of Shorts 1–3 completed.',
              passed: false
            },
            months: [
              {
                id: 'm_9', monthNum: 9, label: 'Sep 2027 — Outdoor Shoot', baseStart: '2027-09-01',
                study: 'Shifting daylight (ND filters, bounce cards, overcast light), wind protection (windjammers), safe blocking near streets/transit, local permissions.',
                drill: 'Rehearse street timing & staggered glance safely off live roadways.',
                deliverables: [
                  { id: 'del_9a', text: 'Lock Sliding Doors (3–4 pages, max 3 drafts) with missed bus, staggered glance & clue she braced for the miss', done: false },
                  { id: 'del_9b', text: 'Shoot 2–3 days outdoors (hair brushed off brows, lighter coat, soft daylight)', done: false }
                ]
              },
              {
                id: 'm_10', monthNum: 10, label: 'Oct 2027 — Exterior Mix & Trilogy Audit', baseStart: '2027-10-01',
                study: 'Street ambience blending, ADR basics, daylight color matching.',
                drill: 'Match outdoor dialogue tone with clean room-tone / street beds.',
                deliverables: [
                  { id: 'del_10a', text: 'Export Short #3 (Sliding Doors)', done: false },
                  { id: 'del_10b', text: 'Watch Shorts 1, 2 & 3 back-to-back and log every prop, audio cue & hidden clue paying off in The Loops', done: false }
                ]
              }
            ]
          },
          {
            id: 'ph_6',
            title: 'Months 11–14: Final Movie — The Loops (Multi-Variant Finale)',
            span: 'Nov 1, 2027 – Feb 29, 2028',
            projectId: 'proj_f4',
            gate: {
              id: 'gate_6', num: 6, title: 'Gate 6: Picture Lock', baseDate: '2028-02-29',
              criteria: 'The Loops filmed, composited, mixed, unified-graded, and picture-locked on dual backups.',
              passed: false
            },
            months: [
              {
                id: 'm_11', monthNum: 11, label: 'Nov 2027 — Prep & Rehearsals', baseStart: '2027-11-01',
                study: 'Multi-timeline scheduling, script supervising, eye-line tape marks, written actor/location release forms.',
                drill: 'Timed costume/hair swap rehearsals & eye-line tape mark tests.',
                deliverables: [
                  { id: 'del_11a', text: 'Lock The Loops (10–15 pages, max 3 drafts) anchored on one 2-sec visual/audio reset trigger revealing she remembers every reset', done: false },
                  { id: 'del_11b', text: 'Complete table reads, blocking walkthroughs, and signed actor/location releases', done: false }
                ]
              },
              {
                id: 'm_12', monthNum: 12, label: 'Dec 2027 — Principal Photography', baseStart: '2027-12-01',
                study: 'Location/lighting batching, winter daylight management, strict variant continuity.',
                drill: 'Shoot clean plates first on every VFX setup.',
                deliverables: [
                  { id: 'del_12a', text: 'Shoot 4–6 days (front-load daylight exteriors early; preserve 2-week holiday buffer)', done: false },
                  { id: 'del_12b', text: 'Use labeled Variant 1/2/3 costume bags, strict continuity logs & nightly 3-2-1 wrap backups', done: false }
                ]
              },
              {
                id: 'm_13', monthNum: 13, label: 'Jan 2028 — Pickups & Multi-Variant VFX', baseStart: '2028-01-01',
                study: 'Rotoscoping, stabilizing/grain matching, feathered masks, rhythmic reset cuts.',
                drill: 'Refine split-screen edge feathering and grain matching.',
                deliverables: [
                  { id: 'del_13a', text: 'Shoot minor pickups and complete full assembly cut', done: false },
                  { id: 'del_13b', text: 'Complete all multi-variant split-screen composites', done: false }
                ]
              },
              {
                id: 'm_14', monthNum: 14, label: 'Feb 2028 — Mix, Unified Grade & Picture Lock', baseStart: '2028-02-01',
                study: 'Motif scoring, loudness normalization (-14 LUFS web / festival spec), unifying color grade.',
                drill: 'Full uninterrupted watchdown on headphones & speakers.',
                deliverables: [
                  { id: 'del_14a', text: 'Weave musical motifs from Shorts 1–3 into one score, normalize loudness & apply unifying color grade', done: false },
                  { id: 'del_14b', text: 'Declare Picture Lock (no further timeline cuts) on dual backups', done: false }
                ]
              }
            ]
          },
          {
            id: 'ph_7',
            title: 'Months 15–18: Finishing, Test Screenings & Release',
            span: 'Mar 1 – Jun 30, 2028',
            projectId: 'proj_f4',
            gate: {
              id: 'gate_7', num: 7, title: 'Gate 7: Release & Debrief', baseDate: '2028-06-30',
              criteria: 'All 4 films released in 1→2→3→4 order with captions, posters, releases, and 2-page post-mortem.',
              passed: false
            },
            months: [
              {
                id: 'm_15', monthNum: 15, label: 'Mar 2028 — QC & Test Screenings', baseStart: '2028-03-01',
                study: 'Multi-device QC (sync drift, audio pops, clipping, readability on phone/laptop/headphones/TV).',
                drill: 'Record repeated audience feedback silently without defending choices.',
                deliverables: [
                  { id: 'del_15a', text: 'Complete full technical QC across phone, laptop, headphones & TV', done: false },
                  { id: 'del_15b', text: 'Run 1–2 small test screenings with fresh viewers and log repeated notes', done: false }
                ]
              },
              {
                id: 'm_16', monthNum: 16, label: 'Apr 2028 — Final Polish & Accessibility', baseStart: '2028-04-01',
                study: 'Series-wide color/loudness matching, SRT closed captions, credit formatting.',
                drill: 'Proofread subtitles on mobile screen size.',
                deliverables: [
                  { id: 'del_16a', text: 'Apply targeted test-screening fixes & run series-wide color/loudness pass', done: false },
                  { id: 'del_16b', text: 'Build closed captions/subtitles & finalize accurate end credits for helpers and cleared assets', done: false }
                ]
              },
              {
                id: 'm_17', monthNum: 17, label: 'May 2028 — Packaging & Festival Strategy', baseStart: '2028-05-01',
                study: 'Loglines/synopses, festival premiere rules before public upload, key art & teaser pacing.',
                drill: 'Cut a punchy 45–60 sec series teaser trailer.',
                deliverables: [
                  { id: 'del_17a', text: 'Write loglines/synopses, check festival premiere rules, pull press stills & design 4 matching posters', done: false },
                  { id: 'del_17b', text: 'Cut 45–60 sec teaser trailer & file all releases/licenses in folder 00', done: false }
                ]
              },
              {
                id: 'm_18', monthNum: 18, label: 'Jun 2028 — Release & Post-Mortem', baseStart: '2028-06-01',
                study: 'Release cadence & honest creative post-mortem analysis.',
                drill: 'Archive final masters & project files on dual storage.',
                deliverables: [
                  { id: 'del_18a', text: 'Release all 4 films in 1 → 2 → 3 → 4 order (weekly or premiere drop)', done: false },
                  { id: 'del_18b', text: 'Write 2-page post-mortem (5 wins, 5 mistakes to skip, total hours spent, favorite shots)', done: false }
                ]
              }
            ]
          }
        ],

        continuity: [
          { id: 'cont_1', film: '1. Letters Never Sent', styling: 'Hair low over brows; dark shirt/hoodie; heavier shadows', cameraColor: 'First-person POV; warm memories shifting cold blue/grey', sound: 'Muffled rain, paper folds, sparse piano → silence', clue: 'Brief flashback looks where she tries to steady him before cuts', lockedNotes: 'Envelope crease hides loose puzzle piece; match-cut eye level locked.' },
          { id: 'cont_2', film: '2. Fall Into Place', styling: 'Messier hair; rolled sleeves; tired moving-out look', cameraColor: 'Locked tripods, top-down macro inserts; stark indoor tones', sound: 'Cardboard piece clicks, empty room tone, quiet VO', clue: 'She intentionally left the puzzle box & letter outside for him', lockedNotes: 'Assembled puzzle image differs from box cover.' },
          { id: 'cont_3', film: '3. Sliding Doors', styling: 'Hair brushed off brows; lighter coat; open posture', cameraColor: 'Handheld third-person street framing; soft daylight', sound: 'Traffic, footsteps, bus-door hiss (reset anchor)', clue: 'Braces just before the miss; delays glancing back on purpose', lockedNotes: 'Bus-door hiss = exact 2-sec acoustic anchor into The Loops.' },
          { id: 'cont_4', film: '4. The Loops', styling: 'All 3 labeled hair & wardrobe kits on set', cameraColor: 'Flickers POV / locked / wide on every loop reset', sound: 'Motifs from 1–3 fused into one 2-sec trigger', clue: 'Full reveal; loop breaks when both look back at same second', lockedNotes: 'Clean plates shot before every variant swap.' }
        ],

        statusCard: {
          project: '1. Letters Never Sent',
          dateMonth: 'Kickoff Week (Dec 27, 2026) — Pre-Month 1 of 18',
          phaseGate: 'Kickoff → Gate 1: Foundation Lock (Feb 28, 2027)',
          hoursAvailable: '8 hrs',
          shipped: '- Set up Chronos Studio OS with 18-Month Roadmap\n- Reviewed full 4-film Continuity & Variant Blueprint',
          nextGoal: 'Build folders 00-99 & shoot 5-minute baseline acting test',
          blocker: 'Balancing evening film study around Day/Evening work shifts',
          parkingLot: 'Feature expansion & behind-the-scenes mini-doc after Jun 2028',
          lockedContinuity: 'Puzzle piece tucked in envelope crease; bus-door hiss = 2-sec reset cue',
          history: []
        },

        rhythm: {
          studyHours: 1.5,
          actingHours: 0.5,
          makingHours: 3.5,
          checkinHours: 0.5,
          drafts: { f1: 0, f2: 0, f3: 0, f4: 0 },
          rules: { backup321: true, max3Drafts: true, clearedMusic: true, writtenReleases: false, trafficSafety: true }
        }
      }
    };
  }

  return { STORAGE_KEY, formatDateISO, addDaysISO, createDefaultState };
})();
