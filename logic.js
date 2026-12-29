/*
 * Field Chicken Tracker: shared data rules.
 *
 * Every change to the data goes through applyAction(), which validates the change,
 * applies it to a copy of the data and records it in the history log.
 * Loaded by the main process with require() and by the window with a <script> tag.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const APP_ID = 'field-chicken-tracker';
  // Raise only when old versions could misread the data. New optional fields don't need it:
  // older versions keep working and newer versions fill in defaults for anything missing.
  // A data file normally has schema 1. Once its data moves to the cloud the file gets schema 2,
  // which version 1.1 and older refuse to open, so they can't keep changing the old copy.
  const FILE_SCHEMA = 1;
  const CLOUD_SCHEMA = 2;
  const SCHEMA_VERSION = 2; // the highest this version reads
  const DEFAULT_ROWS = 2;
  const DEFAULT_COLS = 3;
  const MAX_BAND = 30;
  const MAX_NAME = 60;
  const MAX_UNIT = 20;
  const MAX_NOTES = 2000;
  const MAX_SHORT_NOTE = 300;
  const MAX_QTY = 1000000;
  const RATE_WINDOW_DAYS = 56;
  const RATE_MIN_DAYS = 7;

  const DEFAULT_STATUSES = [
    { id: 'new', label: 'New', color: '#2F7CC0' },
    { id: 'baselined', label: 'Baselined', color: '#2F8550' },
    { id: 'sick', label: 'Sick', color: '#C8372D' },
    { id: 'skipped', label: 'Skipped', color: '#E5A11C' },
  ];

  // Colors offered when someone adds a status of their own.
  const EXTRA_STATUS_COLORS = ['#7B4FA6', '#0F8A8A', '#C2547F', '#6B7A8C', '#8C5A2B', '#3D5A99'];

  const REMOVE_REASONS = ['Died', 'Tested positive', 'Missing', 'Other'];

  const FOOD_KINDS = {
    received: { label: 'Delivery', verb: 'Record delivery' },
    used: { label: 'Used', verb: 'Record use' },
    count: { label: 'Count', verb: 'Record count' },
  };

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // The sites from the ELISA plate key, in route order, with their plate colors.
  const SITE_PRESETS = [
    { number: '017', name: 'Ryall', area: 'North', color: '#C1E4F5' },
    { number: '016', name: 'Fellsmere', area: 'North', color: '#F1A983' },
    { number: '015', name: 'Cypress Bend', area: 'North', color: '#FFFF66' },
    { number: '018', name: 'Fairgrounds', area: 'North', color: '#84E290' },
    { number: '001', name: 'Lockwood', area: 'South', color: '#E59EDC' },
    { number: '014', name: 'Float On', area: 'South', color: '#6BE3FB' },
    { number: '012', name: 'Youth Ranch', area: 'South', color: '#CCFF99' },
    { number: '007', name: 'IRMC', area: 'South', color: '#CCCCFF' },
  ];

  // Plate colors for sites that are not in the list above.
  const PLATE_COLORS = ['#FFD966', '#B4C7E7', '#F8CBAD', '#A9D18E', '#D9D9D9', '#FFC7CE', '#9DC3E6', '#E2B0FF', '#C6E0B4', '#F4B183'];
  const AREAS = ['North', 'South'];
  const PLATE_CONTROLS = ['PC1', 'PC2', 'NC1', 'NC2'];
  const PLATE_ROWS = 8;
  const PLATE_MAX_WELLS = 96;

  // The flock on the 10/27/2026 bleed tube labels. A * means the label said SKIP.
  const STARTER_FLOCK = {
    source: '10/27 bleed tube labels',
    date: '2026-10-27',
    sites: [
      ['017', ['1758*', '1759*', '1760*', '1761*', '1733', '1742']],
      ['016', ['1743', '1762*', '1763*', '1754', '1695', '1696']],
      ['015', ['1697', '1757*', '1765*', '1747', '1764*', '1702']],
      ['018', ['1703', '1766*', '1767*', '1706', '1707', '1708']],
      ['001', ['1748', '1710', '1711', '1712', '1713', '1768*']],
      ['014', ['1769*', '1745', '1753', '1718', '1755', '1770*']],
      ['012', ['1749', '1756', '1723', '1738', '1750', '1751']],
      ['007', ['1739', '1752', '1771*', '1741', '1740', '1732']],
    ],
  };

  const WEEKLY_DOCS = {
    bleed: { title: 'Bleed tube labels', file: 'BLEED_TUBE_LABELS' },
    testtube: { title: 'Test tube labels', file: 'TEST_TUBE_LABELS' },
    plate: { title: 'ELISA plate layout', file: 'ELISA_PLATE_LAYOUT' },
  };

  class UserError extends Error {
    constructor(message) {
      super(message);
      this.name = 'UserError';
      this.userFacing = true;
    }
  }

  // ---------- small helpers ----------

  // While a change is applied with meta.idSeed, new ids come from the seed. The same change applied
  // on a phone and again on the cloud then creates the same bird, entry and history ids.
  let seededIds = null;

  function newId(prefix) {
    if (seededIds) return prefix + '_' + seededIds.seed + '_' + (seededIds.n++).toString(36);
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /** A random id for one change, used as its seed and to recognize it when it is sent twice. */
  function newChangeId() {
    let s = Date.now().toString(36);
    for (let i = 0; i < 3; i++) s += Math.random().toString(36).slice(2, 7);
    return s;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  /** Today's date on this computer as YYYY-MM-DD (local time, not UTC). */
  function localDate(d) {
    const dt = d || new Date();
    return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
  }

  function isDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function daysBetween(a, b) {
    const [y1, m1, d1] = a.split('-').map(Number);
    const [y2, m2, d2] = b.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }

  function addDays(s, n) {
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function str(v) {
    return v == null ? '' : String(v);
  }

  function oneLine(v) {
    return str(v).replace(/\s+/g, ' ').trim();
  }

  // ---------- formatting (used by the window and the Excel export) ----------

  function fmtDate(s) {
    if (!isDate(s)) return '';
    const [y, m, d] = s.split('-').map(Number);
    return MONTHS[m - 1] + ' ' + d + ', ' + y;
  }

  function fmtDateShort(s, today) {
    if (!isDate(s)) return '';
    const [y, m, d] = s.split('-').map(Number);
    const thisYear = Number((today || localDate()).slice(0, 4));
    return y === thisYear ? MONTHS[m - 1] + ' ' + d : MONTHS[m - 1] + ' ' + d + ', ' + y;
  }

  function fmtQty(n) {
    if (!Number.isFinite(n)) return '';
    return round2(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  /** "1 bag", "2 bags", "1.5 bags", "3 lb". */
  function qtyWithUnit(n, unit) {
    const u = str(unit).trim();
    if (!u) return fmtQty(n);
    const singular = Math.abs(n) === 1 && u.length > 2 && /[^s]s$/i.test(u) ? u.slice(0, -1) : u;
    return fmtQty(n) + ' ' + singular;
  }

  /** 2026-10-27 to 10/27 */
  function fmtMonthDay(day) {
    const [, m, d] = day.split('-');
    return m + '/' + d;
  }

  /** 2026-10-27 to 10/27/2026 */
  function fmtSlashDate(day) {
    const [y, m, d] = day.split('-');
    return m + '/' + d + '/' + y;
  }

  function isHex(v) {
    return /^#[0-9a-f]{6}$/i.test(str(v));
  }

  // ---------- sites ----------

  /** "017 Ryall" or "017-RYALL" gives { number: '017', label: 'Ryall' }. Names without a number keep it blank. */
  function parseSiteName(name) {
    const s = oneLine(name);
    const m = /^(\d{1,4})(?:\s*[-:.]\s*|\s+)(.+)$/.exec(s);
    if (m) return { number: m[1], label: m[2].trim() };
    if (/^\d{1,4}$/.test(s)) return { number: s, label: s };
    return { number: '', label: s };
  }

  function presetFor(number) {
    if (!number) return null;
    return SITE_PRESETS.find((p) => Number(p.number) === Number(number)) || null;
  }

  /**
   * What the weekly docs need to know about a site: its number, name, area and plate color.
   * Area and color come from the site when set, otherwise from the plate key.
   */
  function siteInfo(site, index) {
    const { number, label } = parseSiteName(site.name);
    const preset = presetFor(number);
    const area = typeof site.area === 'string' ? site.area : preset ? preset.area : '';
    const color = isHex(site.color) ? site.color.toUpperCase() : preset ? preset.color : PLATE_COLORS[(index || 0) % PLATE_COLORS.length];
    return { number, short: number ? String(Number(number)) : '', label, name: site.name, area, color };
  }

  // ---------- creating and checking data ----------

  function makeSite(name, rows, cols) {
    const r = rows || DEFAULT_ROWS;
    const c = cols || DEFAULT_COLS;
    return { id: newId('site'), name, rows: r, cols: c, slots: new Array(r * c).fill(null) };
  }

  function presetName(p) {
    return p.number + ' ' + p.name;
  }

  function createInitialData(nowIso) {
    const now = nowIso || new Date().toISOString();
    const sites = SITE_PRESETS.map((p) => makeSite(presetName(p)));
    return {
      app: APP_ID,
      schema: FILE_SCHEMA,
      revision: 0,
      createdAt: now,
      updatedAt: now,
      updatedBy: '',
      sites,
      statuses: clone(DEFAULT_STATUSES),
      food: { items: [], entries: [] },
      history: [],
    };
  }

  const NOT_OUR_FILE = 'This file is not Field Chicken Tracker data.';

  /**
   * Checks data read from disk and fills in anything missing. Throws a UserError if it is not ours.
   * Fields this version doesn't know about are kept, so saving here never strips what a newer
   * version added.
   */
  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new UserError(NOT_OUR_FILE);
    if (raw.app !== undefined && raw.app !== APP_ID) throw new UserError(NOT_OUR_FILE);
    if (!Array.isArray(raw.sites) || !Array.isArray(raw.statuses)) throw new UserError(NOT_OUR_FILE);
    if (Number(raw.schema) > SCHEMA_VERSION) {
      const err = new UserError('This data was saved by a newer version of Field Chicken Tracker. Install the newer version on this computer to open it.');
      err.code = 'NEWER_VERSION';
      throw err;
    }

    const statuses = [];
    const seenStatus = new Set();
    for (const s of raw.statuses) {
      if (!s || typeof s.id !== 'string' || seenStatus.has(s.id)) continue;
      seenStatus.add(s.id);
      const st = Object.assign({}, s, {
        id: s.id,
        label: oneLine(s.label) || s.id,
        color: isHex(s.color) ? s.color.toUpperCase() : '#6B7A8C',
      });
      if (typeof st.skip !== 'boolean') delete st.skip;
      statuses.push(st);
    }
    if (!statuses.length) statuses.push(...clone(DEFAULT_STATUSES));

    const sites = [];
    for (const s of raw.sites) {
      if (!s || typeof s.id !== 'string') continue;
      const rows = Number.isInteger(s.rows) && s.rows > 0 && s.rows <= 10 ? s.rows : DEFAULT_ROWS;
      const cols = Number.isInteger(s.cols) && s.cols > 0 && s.cols <= 10 ? s.cols : DEFAULT_COLS;
      const slots = new Array(rows * cols).fill(null);
      const rawSlots = Array.isArray(s.slots) ? s.slots : [];
      for (let i = 0; i < slots.length; i++) {
        const b = rawSlots[i];
        if (b && typeof b === 'object' && oneLine(b.band)) {
          slots[i] = Object.assign({}, b, {
            id: typeof b.id === 'string' ? b.id : newId('b'),
            band: oneLine(b.band),
            status: typeof b.status === 'string' ? b.status : statuses[0].id,
            statusSince: isDate(b.statusSince) ? b.statusSince : '',
            placed: isDate(b.placed) ? b.placed : '',
            notes: str(b.notes),
          });
        }
      }
      const site = Object.assign({}, s, { id: s.id, name: oneLine(s.name) || 'Site', rows, cols, slots });
      if (typeof site.area === 'string') site.area = oneLine(site.area).slice(0, 30);
      else delete site.area;
      if (isHex(site.color)) site.color = site.color.toUpperCase();
      else delete site.color;
      sites.push(site);
    }

    const food = raw.food && typeof raw.food === 'object' ? raw.food : {};
    const items = (Array.isArray(food.items) ? food.items : [])
      .filter((it) => it && typeof it.id === 'string')
      .map((it) =>
        Object.assign({}, it, {
          id: it.id,
          name: oneLine(it.name) || 'Food',
          unit: oneLine(it.unit),
          lowAt: Number.isFinite(it.lowAt) ? it.lowAt : null,
        })
      );
    const itemIds = new Set(items.map((it) => it.id));
    const entries = (Array.isArray(food.entries) ? food.entries : [])
      .filter((e) => e && typeof e.id === 'string' && itemIds.has(e.itemId) && FOOD_KINDS[e.kind] && Number.isFinite(e.qty) && isDate(e.date))
      .map((e) => Object.assign({}, e, { id: e.id, itemId: e.itemId, kind: e.kind, qty: e.qty, date: e.date, note: str(e.note), by: str(e.by), ts: str(e.ts) }));

    const history = (Array.isArray(raw.history) ? raw.history : []).filter((h) => h && typeof h === 'object' && typeof h.kind === 'string');

    const out = Object.assign({}, raw, {
      app: APP_ID,
      schema: Number(raw.schema) === CLOUD_SCHEMA ? CLOUD_SCHEMA : FILE_SCHEMA,
      revision: Number.isFinite(raw.revision) ? raw.revision : 0,
      createdAt: str(raw.createdAt),
      updatedAt: str(raw.updatedAt),
      updatedBy: str(raw.updatedBy),
      sites,
      statuses,
      food: Object.assign({}, food, { items, entries }),
      history,
    });
    const song = cleanSong(raw.song);
    if (song) out.song = song;
    else delete out.song;
    return out;
  }

  /** The team's chicken song: which sound file the phones play. The file itself is kept elsewhere. */
  function cleanSong(v) {
    if (!v || typeof v !== 'object' || !str(v.version)) return null;
    return { name: oneLine(v.name).slice(0, 120) || 'Chicken song', version: str(v.version), size: Math.max(0, Number(v.size) || 0), type: str(v.type) || 'audio/mpeg' };
  }

  // ---------- lookups ----------

  function statusById(data, id) {
    return data.statuses.find((s) => s.id === id) || null;
  }

  /** Birds with this status are not bled: SKIP on the bleed labels and an empty well on the plate. */
  function statusSkips(status) {
    if (!status) return false;
    return typeof status.skip === 'boolean' ? status.skip : status.id === 'skipped';
  }

  function statusLabel(data, id) {
    const s = statusById(data, id);
    return s ? s.label : 'Unknown';
  }

  function defaultStatusId(data) {
    return statusById(data, 'new') ? 'new' : data.statuses[0].id;
  }

  function spotLabel(site, slot) {
    return 'Row ' + (Math.floor(slot / site.cols) + 1) + ', spot ' + ((slot % site.cols) + 1);
  }

  function normBand(s) {
    return oneLine(s).toLowerCase();
  }

  /** Finds a current bird with this band number (ignoring case and extra spaces). */
  function findBand(data, band, exceptBirdId) {
    const key = normBand(band);
    if (!key) return null;
    for (const site of data.sites) {
      for (let i = 0; i < site.slots.length; i++) {
        const b = site.slots[i];
        if (b && b.id !== exceptBirdId && normBand(b.band) === key) return { site, slot: i, bird: b };
      }
    }
    return null;
  }

  function nextEmptySpot(data, siteId, slot) {
    const order = [];
    for (const site of data.sites) for (let i = 0; i < site.slots.length; i++) order.push({ site, slot: i });
    const start = order.findIndex((o) => o.site.id === siteId && o.slot === slot);
    for (let k = 1; k <= order.length; k++) {
      const o = order[(start + k) % order.length];
      if (!o.site.slots[o.slot]) return { siteId: o.site.id, slot: o.slot };
    }
    return null;
  }

  // ---------- input cleaning ----------

  function cleanName(v, emptyMessage) {
    const s = oneLine(v);
    if (!s) throw new UserError(emptyMessage || 'Enter a name.');
    if (s.length > MAX_NAME) throw new UserError('Names can be up to ' + MAX_NAME + ' characters.');
    return s;
  }

  function cleanBand(v) {
    const s = oneLine(v);
    if (!s) throw new UserError('Enter a band number.');
    if (s.length > MAX_BAND) throw new UserError('Band numbers can be up to ' + MAX_BAND + ' characters.');
    return s;
  }

  function cleanNotes(v, max) {
    const s = str(v).replace(/\r\n/g, '\n').trim();
    const limit = max || MAX_NOTES;
    if (s.length > limit) throw new UserError('Notes can be up to ' + limit + ' characters.');
    return s;
  }

  function cleanDate(v, today) {
    if (v == null || v === '') return today;
    if (!isDate(v)) throw new UserError('Enter a valid date.');
    if (v > today) throw new UserError('Pick today or an earlier date.');
    return v;
  }

  function cleanColor(v) {
    const s = str(v).trim();
    if (!/^#[0-9a-f]{6}$/i.test(s)) throw new UserError('Pick a color.');
    return s.toUpperCase();
  }

  function cleanUnit(v) {
    const s = oneLine(v);
    if (s.length > MAX_UNIT) throw new UserError('Units can be up to ' + MAX_UNIT + ' characters.');
    return s || 'bags';
  }

  function parseQty(v) {
    if (typeof v === 'number') return v;
    const s = str(v).trim().replace(/,/g, '');
    if (!/^\d*\.?\d+$/.test(s)) return NaN;
    return Number(s);
  }

  function cleanQty(v, allowZero) {
    const n = parseQty(v);
    if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) {
      throw new UserError(allowZero ? 'Enter an amount of 0 or more.' : 'Enter an amount greater than 0.');
    }
    if (n > MAX_QTY) throw new UserError('That amount is too large.');
    return round2(n);
  }

  function cleanOptionalQty(v) {
    if (v == null || str(v).trim() === '') return null;
    return cleanQty(v, true);
  }

  function cleanBy(v) {
    return oneLine(v).slice(0, 20);
  }

  // ---------- applying changes ----------

  function log(d, ctx, entry) {
    const e = Object.assign({ id: newId('h'), ts: ctx.now, date: ctx.today, by: ctx.by }, entry);
    d.history.push(e);
    return e;
  }

  function getSite(d, siteId) {
    const site = d.sites.find((s) => s.id === siteId);
    if (!site) throw new UserError('That site no longer exists.');
    return site;
  }

  function checkSlot(site, slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= site.slots.length) throw new UserError('That spot does not exist.');
  }

  /** Finds the bird an action is about, and makes sure it is still the same bird. */
  function needBird(d, a) {
    const site = getSite(d, a.siteId);
    checkSlot(site, a.slot);
    const bird = site.slots[a.slot];
    if (!bird || (a.birdId && bird.id !== a.birdId)) {
      throw new UserError('This spot was changed on another computer. The latest information is showing now.');
    }
    return { site, bird };
  }

  function getStatus(d, id) {
    const s = statusById(d, id);
    if (!s) throw new UserError('That status no longer exists.');
    return s;
  }

  function getItem(d, id) {
    const it = d.food.items.find((x) => x.id === id);
    if (!it) throw new UserError('That food item no longer exists.');
    return it;
  }

  function bandTaken(dupe) {
    return 'Band ' + dupe.bird.band + ' is already at ' + dupe.site.name + ', ' + spotLabel(dupe.site, dupe.slot).toLowerCase() + '.';
  }

  function foodEntryText(item, e) {
    const amount = qtyWithUnit(e.qty, item.unit);
    if (e.kind === 'received') return 'Delivery of ' + amount + ' of ' + item.name;
    if (e.kind === 'used') return 'Used ' + amount + ' of ' + item.name;
    return 'Counted ' + amount + ' of ' + item.name + ' on hand';
  }

  function nextSiteName(d) {
    let n = d.sites.length + 1;
    const taken = new Set(d.sites.map((s) => s.name.toLowerCase()));
    while (taken.has(('site ' + n).toLowerCase())) n++;
    return 'Site ' + n;
  }

  function checkSiteNumber(d, name, exceptId) {
    const { number } = parseSiteName(name);
    if (!number) return;
    const other = d.sites.find((s) => s.id !== exceptId && Number(parseSiteName(s.name).number) === Number(number) && parseSiteName(s.name).number);
    if (other) throw new UserError('Site number ' + number + ' is already used by ' + other.name + '.');
  }

  /** A plate color no other site is using, for a newly added site. */
  function unusedPlateColor(d) {
    const used = new Set(d.sites.map((s, i) => siteInfo(s, i).color.toUpperCase()));
    return PLATE_COLORS.find((c) => !used.has(c)) || PLATE_COLORS[d.sites.length % PLATE_COLORS.length];
  }

  /** Sites still named "Site 1" to "Site 8" get the names from the plate key, by position. */
  function presetRenames(d) {
    const out = [];
    const taken = new Set(d.sites.map((s) => s.name.toLowerCase()));
    const takenNumbers = new Set(d.sites.map((s) => parseSiteName(s.name).number).filter(Boolean).map(Number));
    d.sites.forEach((site, i) => {
      const m = /^site (\d+)$/i.exec(site.name);
      if (!m || Number(m[1]) !== i + 1 || i >= SITE_PRESETS.length) return;
      const p = SITE_PRESETS[i];
      const name = presetName(p);
      if (taken.has(name.toLowerCase()) || takenNumbers.has(Number(p.number))) return;
      taken.add(name.toLowerCase());
      takenNumbers.add(Number(p.number));
      out.push({ site, name });
    });
    return out;
  }

  const HANDLERS = {
    /** Sets (or with song: null, removes) the song the phones play with the chicken. */
    'team.setSong'(d, a, ctx) {
      if (a.song == null) {
        if (!d.song) return { noop: true };
        d.song = null;
        log(d, ctx, { kind: 'data', text: 'Removed the chicken song' });
        return {};
      }
      const song = cleanSong(a.song);
      if (!song) throw new UserError('The song is missing some details. Try choosing the file again.');
      d.song = song;
      log(d, ctx, { kind: 'data', text: 'Changed the chicken song to ' + song.name });
      return {};
    },

    'site.rename'(d, a, ctx) {
      const site = getSite(d, a.siteId);
      const name = cleanName(a.name, 'Enter a site name.');
      if (name === site.name) return { noop: true };
      if (d.sites.some((s) => s.id !== site.id && s.name.toLowerCase() === name.toLowerCase())) {
        throw new UserError('Another site is already named ' + name + '.');
      }
      checkSiteNumber(d, name, site.id);
      const old = site.name;
      site.name = name;
      log(d, ctx, { kind: 'site', siteId: site.id, siteName: name, text: 'Renamed ' + old + ' to ' + name });
      return {};
    },

    'site.add'(d, a, ctx) {
      const name = oneLine(a.name) ? cleanName(a.name) : nextSiteName(d);
      if (d.sites.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
        throw new UserError('Another site is already named ' + name + '.');
      }
      checkSiteNumber(d, name);
      if (d.sites.length >= 40) throw new UserError('You can have up to 40 sites.');
      const site = makeSite(name);
      site.color = unusedPlateColor(d);
      d.sites.push(site);
      log(d, ctx, { kind: 'site', siteId: site.id, siteName: name, text: 'Added ' + name });
      return { siteId: site.id };
    },

    /** Area (North or South) and plate color. */
    'site.update'(d, a) {
      const site = getSite(d, a.siteId);
      const index = d.sites.indexOf(site);
      const before = siteInfo(site, index);
      let changed = false;
      if (a.area !== undefined) {
        const area = oneLine(a.area).slice(0, 30);
        if (area !== before.area) {
          site.area = area;
          changed = true;
        }
      }
      if (a.color !== undefined) {
        const color = cleanColor(a.color);
        if (color !== before.color) {
          site.color = color;
          changed = true;
        }
      }
      return changed ? {} : { noop: true };
    },

    'sites.applyPreset'(d, a, ctx) {
      const renames = presetRenames(d);
      if (!renames.length) return { noop: true };
      for (const r of renames) r.site.name = r.name;
      log(d, ctx, { kind: 'site', text: 'Named ' + renames.length + (renames.length === 1 ? ' site' : ' sites') + ' from the ELISA plate key' });
      return { renamed: renames.length };
    },

    /** Fills an empty board with the birds from the 10/27 bleed tube labels. */
    'flock.loadStarter'(d, a, ctx) {
      if (d.sites.some((s) => s.slots.some(Boolean))) {
        throw new UserError('Birds can only be loaded this way while the board is empty.');
      }
      const byNumber = new Map();
      for (const s of d.sites) {
        const n = parseSiteName(s.name).number;
        if (n) byNumber.set(Number(n), s);
      }
      const missing = STARTER_FLOCK.sites.filter(([n]) => !byNumber.has(Number(n))).map(([n]) => n);
      if (missing.length) {
        throw new UserError('No site is numbered ' + missing.join(', ') + '. Check the site names in Settings.');
      }
      const skipStatus = statusById(d, 'skipped') || d.statuses.find(statusSkips) || statusById(d, defaultStatusId(d));
      const baseStatus = statusById(d, 'baselined') || statusById(d, defaultStatusId(d));
      let count = 0;
      for (const [n, codes] of STARTER_FLOCK.sites) {
        const site = byNumber.get(Number(n));
        codes.forEach((code, slot) => {
          if (slot >= site.slots.length) return;
          const band = code.replace('*', '');
          const st = code.endsWith('*') ? skipStatus : baseStatus;
          const bird = { id: newId('b'), band, status: st.id, statusSince: STARTER_FLOCK.date, placed: '', notes: '' };
          site.slots[slot] = bird;
          count++;
          log(d, ctx, {
            kind: 'added', siteId: site.id, siteName: site.name, slot, spot: spotLabel(site, slot), birdId: bird.id, band,
            to: st.id, toLabel: st.label, text: 'Added bird ' + band + ' as ' + st.label + ' from the ' + STARTER_FLOCK.source,
          });
        });
      }
      return { count };
    },

    'site.remove'(d, a, ctx) {
      const site = getSite(d, a.siteId);
      if (site.slots.some(Boolean)) throw new UserError('Remove the birds at ' + site.name + ' before removing the site.');
      if (d.sites.length <= 1) throw new UserError('Keep at least one site.');
      d.sites = d.sites.filter((s) => s !== site);
      log(d, ctx, { kind: 'site', siteId: site.id, siteName: site.name, text: 'Removed ' + site.name });
      return {};
    },

    'site.move'(d, a) {
      const i = d.sites.findIndex((s) => s.id === a.siteId);
      if (i < 0) throw new UserError('That site no longer exists.');
      const j = i + (a.dir < 0 ? -1 : 1);
      if (j < 0 || j >= d.sites.length) return { noop: true };
      const tmp = d.sites[i];
      d.sites[i] = d.sites[j];
      d.sites[j] = tmp;
      return {};
    },

    'bird.add'(d, a, ctx) {
      const site = getSite(d, a.siteId);
      checkSlot(site, a.slot);
      const existing = site.slots[a.slot];
      if (existing) throw new UserError('That spot already has bird ' + existing.band + '.');
      const band = cleanBand(a.band);
      const dupe = findBand(d, band);
      if (dupe) throw new UserError(bandTaken(dupe));
      const status = a.status ? getStatus(d, a.status).id : defaultStatusId(d);
      const date = cleanDate(a.date, ctx.today);
      const bird = { id: newId('b'), band, status, statusSince: date, placed: date, notes: cleanNotes(a.notes) };
      site.slots[a.slot] = bird;
      const label = statusLabel(d, status);
      log(d, ctx, {
        kind: 'added', date, siteId: site.id, siteName: site.name, slot: a.slot, spot: spotLabel(site, a.slot),
        birdId: bird.id, band, to: status, toLabel: label, text: 'Added bird ' + band + ' as ' + label,
      });
      return { birdId: bird.id };
    },

    'bird.setBand'(d, a, ctx) {
      const { site, bird } = needBird(d, a);
      const band = cleanBand(a.band);
      if (band === bird.band) return { noop: true };
      const dupe = findBand(d, band, bird.id);
      if (dupe) throw new UserError(bandTaken(dupe));
      const old = bird.band;
      bird.band = band;
      log(d, ctx, {
        kind: 'band', siteId: site.id, siteName: site.name, slot: a.slot, spot: spotLabel(site, a.slot),
        birdId: bird.id, band, from: old, to: band, text: 'Band number changed from ' + old + ' to ' + band,
      });
      return {};
    },

    'bird.setStatus'(d, a, ctx) {
      const { site, bird } = needBird(d, a);
      const st = getStatus(d, a.status);
      if (bird.status === st.id) return { noop: true };
      const date = cleanDate(a.date, ctx.today);
      const from = bird.status;
      const fromLabel = statusLabel(d, from);
      bird.status = st.id;
      bird.statusSince = date;
      log(d, ctx, {
        kind: 'status', date, siteId: site.id, siteName: site.name, slot: a.slot, spot: spotLabel(site, a.slot),
        birdId: bird.id, band: bird.band, from, fromLabel, to: st.id, toLabel: st.label,
        text: fromLabel + ' to ' + st.label,
      });
      return {};
    },

    'bird.setNotes'(d, a, ctx) {
      const { site, bird } = needBird(d, a);
      const notes = cleanNotes(a.notes);
      if (notes === bird.notes) return { noop: true };
      bird.notes = notes;
      log(d, ctx, {
        kind: 'notes', siteId: site.id, siteName: site.name, slot: a.slot, spot: spotLabel(site, a.slot),
        birdId: bird.id, band: bird.band, text: notes ? 'Notes: ' + notes : 'Cleared notes',
      });
      return {};
    },

    'bird.remove'(d, a, ctx) {
      const { site, bird } = needBird(d, a);
      const reason = oneLine(a.reason).slice(0, 60) || 'Other';
      const note = cleanNotes(a.note, MAX_SHORT_NOTE);
      const date = cleanDate(a.date, ctx.today);
      site.slots[a.slot] = null;
      const e = log(d, ctx, {
        kind: 'removed', date, siteId: site.id, siteName: site.name, slot: a.slot, spot: spotLabel(site, a.slot),
        birdId: bird.id, band: bird.band, reason, note, bird: clone(bird),
        text: 'Removed bird ' + bird.band + ' (' + reason + (note ? ': ' + note : '') + ')',
      });
      return { historyId: e.id, band: bird.band };
    },

    /** Undo for a removal made a moment ago: puts the bird back and drops that history entry. */
    'bird.restore'(d, a) {
      const e = d.history.find((h) => h.id === a.historyId && h.kind === 'removed');
      if (!e || !e.bird) throw new UserError('That removal can no longer be undone.');
      const site = getSite(d, e.siteId);
      checkSlot(site, e.slot);
      if (site.slots[e.slot]) throw new UserError('That spot has a bird in it now, so the removal can’t be undone.');
      const dupe = findBand(d, e.bird.band);
      if (dupe) throw new UserError(bandTaken(dupe));
      const b = e.bird;
      site.slots[e.slot] = {
        id: b.id, band: b.band, status: statusById(d, b.status) ? b.status : defaultStatusId(d),
        statusSince: str(b.statusSince), placed: str(b.placed), notes: str(b.notes),
      };
      d.history = d.history.filter((h) => h !== e);
      return { siteId: site.id, slot: e.slot };
    },

    'status.update'(d, a) {
      const st = getStatus(d, a.id);
      const label = a.label !== undefined ? cleanName(a.label, 'Enter a status name.') : st.label;
      const color = a.color !== undefined ? cleanColor(a.color) : st.color;
      const skip = a.skip !== undefined ? !!a.skip : statusSkips(st);
      if (label === st.label && color === st.color && skip === statusSkips(st)) return { noop: true };
      if (d.statuses.some((s) => s.id !== st.id && s.label.toLowerCase() === label.toLowerCase())) {
        throw new UserError('Another status is already named ' + label + '.');
      }
      st.label = label;
      st.color = color;
      if (a.skip !== undefined) st.skip = skip;
      return {};
    },

    'status.add'(d, a) {
      if (d.statuses.length >= 12) throw new UserError('You can have up to 12 statuses.');
      let label = oneLine(a.label);
      if (!label) {
        let n = 1;
        const taken = new Set(d.statuses.map((s) => s.label.toLowerCase()));
        while (taken.has(('status ' + n).toLowerCase())) n++;
        label = 'Status ' + n;
      }
      label = cleanName(label);
      if (d.statuses.some((s) => s.label.toLowerCase() === label.toLowerCase())) {
        throw new UserError('Another status is already named ' + label + '.');
      }
      const used = new Set(d.statuses.map((s) => s.color.toUpperCase()));
      const color = a.color ? cleanColor(a.color) : EXTRA_STATUS_COLORS.find((c) => !used.has(c)) || '#6B7A8C';
      const st = { id: newId('st'), label, color };
      d.statuses.push(st);
      return { statusId: st.id };
    },

    'status.remove'(d, a) {
      const st = getStatus(d, a.id);
      let inUse = 0;
      for (const site of d.sites) for (const b of site.slots) if (b && b.status === st.id) inUse++;
      if (inUse) throw new UserError(inUse + (inUse === 1 ? ' bird is' : ' birds are') + ' marked ' + st.label + '. Change ' + (inUse === 1 ? 'it' : 'them') + ' first.');
      if (d.statuses.length <= 1) throw new UserError('Keep at least one status.');
      d.statuses = d.statuses.filter((s) => s !== st);
      return {};
    },

    'status.move'(d, a) {
      const i = d.statuses.findIndex((s) => s.id === a.id);
      if (i < 0) throw new UserError('That status no longer exists.');
      const j = i + (a.dir < 0 ? -1 : 1);
      if (j < 0 || j >= d.statuses.length) return { noop: true };
      const tmp = d.statuses[i];
      d.statuses[i] = d.statuses[j];
      d.statuses[j] = tmp;
      return {};
    },

    'food.addItem'(d, a, ctx) {
      const name = cleanName(a.name, 'Enter a name for this food.');
      if (d.food.items.some((it) => it.name.toLowerCase() === name.toLowerCase())) {
        throw new UserError('You already have a food item named ' + name + '.');
      }
      const item = { id: newId('food'), name, unit: cleanUnit(a.unit), lowAt: cleanOptionalQty(a.lowAt) };
      const start = cleanOptionalQty(a.startQty);
      d.food.items.push(item);
      let text = 'Added food item ' + name;
      if (start !== null) {
        const date = cleanDate(a.date, ctx.today);
        d.food.entries.push({ id: newId('fe'), itemId: item.id, kind: 'count', qty: start, date, note: 'Starting amount', by: ctx.by, ts: ctx.now });
        text += ' with ' + qtyWithUnit(start, item.unit) + ' on hand';
      }
      log(d, ctx, { kind: 'food', itemId: item.id, itemName: name, text });
      return { itemId: item.id };
    },

    'food.updateItem'(d, a, ctx) {
      const item = getItem(d, a.id);
      const name = a.name !== undefined ? cleanName(a.name, 'Enter a name for this food.') : item.name;
      const unit = a.unit !== undefined ? cleanUnit(a.unit) : item.unit;
      const lowAt = a.lowAt !== undefined ? cleanOptionalQty(a.lowAt) : item.lowAt;
      if (name === item.name && unit === item.unit && lowAt === item.lowAt) return { noop: true };
      if (d.food.items.some((it) => it.id !== item.id && it.name.toLowerCase() === name.toLowerCase())) {
        throw new UserError('You already have a food item named ' + name + '.');
      }
      const old = item.name;
      item.name = name;
      item.unit = unit;
      item.lowAt = lowAt;
      log(d, ctx, { kind: 'food', itemId: item.id, itemName: name, text: old === name ? 'Edited food item ' + name : 'Renamed food item ' + old + ' to ' + name });
      return {};
    },

    'food.removeItem'(d, a, ctx) {
      const item = getItem(d, a.id);
      d.food.items = d.food.items.filter((it) => it !== item);
      d.food.entries = d.food.entries.filter((e) => e.itemId !== item.id);
      log(d, ctx, { kind: 'food', itemId: item.id, itemName: item.name, text: 'Removed food item ' + item.name });
      return {};
    },

    'food.addEntry'(d, a, ctx) {
      const item = getItem(d, a.itemId);
      if (!FOOD_KINDS[a.kind]) throw new UserError('Choose delivery, use or count.');
      const qty = cleanQty(a.qty, a.kind === 'count');
      const date = cleanDate(a.date, ctx.today);
      const note = cleanNotes(a.note, MAX_SHORT_NOTE);
      const e = { id: newId('fe'), itemId: item.id, kind: a.kind, qty, date, note, by: ctx.by, ts: ctx.now };
      d.food.entries.push(e);
      log(d, ctx, { kind: 'food', date, itemId: item.id, itemName: item.name, entryId: e.id, text: foodEntryText(item, e) + (note ? ' (' + note + ')' : '') });
      return { entryId: e.id };
    },

    'food.removeEntry'(d, a, ctx) {
      const e = d.food.entries.find((x) => x.id === a.id);
      if (!e) throw new UserError('That entry was already deleted.');
      const item = getItem(d, e.itemId);
      d.food.entries = d.food.entries.filter((x) => x !== e);
      log(d, ctx, { kind: 'food', itemId: item.id, itemName: item.name, text: 'Deleted entry: ' + foodEntryText(item, e) + ' on ' + fmtDate(e.date) });
      return {};
    },
  };

  /**
   * Applies one change. Returns { data, info, changed }. The input data is never modified.
   * meta: { by: initials, now: ISO timestamp, today: YYYY-MM-DD, idSeed?: makes new ids repeatable }
   */
  function applyAction(data, action, meta) {
    if (!action || typeof action.type !== 'string' || !Object.prototype.hasOwnProperty.call(HANDLERS, action.type)) {
      throw new UserError('That change is not recognized.');
    }
    const m = meta || {};
    const ctx = { by: cleanBy(m.by), now: m.now || new Date().toISOString(), today: m.today || localDate() };
    const d = clone(data);
    seededIds = typeof m.idSeed === 'string' && m.idSeed ? { seed: m.idSeed, n: 0 } : null;
    let info;
    try {
      info = HANDLERS[action.type](d, action, ctx) || {};
    } finally {
      seededIds = null;
    }
    if (info.noop) return { data, info, changed: false };
    d.revision = (Number(d.revision) || 0) + 1;
    // A change saved late (made without signal) must not make the data look older.
    d.updatedAt = str(d.updatedAt) > ctx.now ? d.updatedAt : ctx.now;
    d.updatedBy = ctx.by;
    return { data: d, info, changed: true };
  }

  // ---------- summaries ----------

  function flockCounts(data) {
    const byStatus = {};
    for (const s of data.statuses) byStatus[s.id] = 0;
    let empty = 0;
    let birds = 0;
    for (const site of data.sites) {
      for (const b of site.slots) {
        if (!b) empty++;
        else {
          birds++;
          byStatus[b.status] = (byStatus[b.status] || 0) + 1;
        }
      }
    }
    return { byStatus, empty, birds, spots: empty + birds };
  }

  function compareEntries(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  /**
   * Stock on hand for each food item, plus the amount on hand after each entry
   * and a usage rate from the last 8 weeks (deliveries, use and counts).
   */
  function foodSummary(data, today) {
    const day = today || localDate();
    const windowStart = addDays(day, -RATE_WINDOW_DAYS);
    const byItem = new Map(data.food.items.map((it) => [it.id, []]));
    for (const e of data.food.entries) if (byItem.has(e.itemId)) byItem.get(e.itemId).push(e);

    const out = {};
    for (const item of data.food.items) {
      const list = byItem.get(item.id).slice().sort(compareEntries);
      let level = 0;
      let consumed = 0;
      let lastDelivery = null;
      let lastCount = null;
      const after = {};
      list.forEach((e, idx) => {
        const before = level;
        if (e.kind === 'received') level += e.qty;
        else if (e.kind === 'used') level -= e.qty;
        else level = e.qty;
        level = round2(level);
        after[e.id] = level;
        if (e.kind === 'received') lastDelivery = e;
        if (e.kind === 'count') lastCount = e;
        if (e.date >= windowStart && e.date <= day) {
          if (e.kind === 'used') consumed += e.qty;
          else if (e.kind === 'count' && idx > 0) consumed += before - e.qty;
        }
      });

      let perWeek = null;
      let weeksLeft = null;
      if (list.length) {
        const first = list[0].date;
        const start = first > windowStart ? first : windowStart;
        const days = daysBetween(start, day);
        if (days >= RATE_MIN_DAYS && consumed > 0) {
          perWeek = (consumed / days) * 7;
          weeksLeft = level > 0 ? level / perWeek : 0;
        }
      }
      const state = level <= 0 ? 'out' : item.lowAt !== null && level <= item.lowAt ? 'low' : 'ok';
      out[item.id] = { level, state, after, lastDelivery, lastCount, perWeek, weeksLeft, entries: list.length };
    }
    return out;
  }

  // ---------- weekly docs ----------

  /** Every spot at every site, in site order (the route order), with what the weekly docs need. */
  function weeklyRoster(data) {
    const out = [];
    data.sites.forEach((site, si) => {
      const info = siteInfo(site, si);
      site.slots.forEach((bird, slot) => {
        out.push({ site, info, slot, bird, skip: !!bird && statusSkips(statusById(data, bird.status)) });
      });
    });
    return out;
  }

  /** One label per bird. Birds that aren't bled get a third line: SKIP and the date. */
  function bleedLabels(data, day) {
    return weeklyRoster(data)
      .filter((r) => r.bird)
      .map((r) => ({ site: r.site.name, band: r.bird.band, skip: r.skip, skipText: r.skip ? 'SKIP ' + fmtMonthDay(day) : '' }));
  }

  /** One label per bird, like "Bird #: 1733  Site #: 017  Date: 10/20/2026". */
  function testTubeLabels(data, day) {
    return weeklyRoster(data)
      .filter((r) => r.bird)
      .map((r) => ({ band: r.bird.band, siteNumber: r.info.number || r.info.label, date: fmtSlashDate(day) }));
  }

  /**
   * The ELISA plate: controls in A1 to D1, then every spot at every site, filled down each
   * column. Birds that aren't bled, and empty spots, keep their well with just the site, like "17-".
   */
  function plateLayout(data) {
    const wells = PLATE_CONTROLS.map((text) => ({ kind: 'control', text, color: '' }));
    for (const r of weeklyRoster(data)) {
      const prefix = r.info.short ? r.info.short + '-' : '';
      const sample = !!r.bird && !r.skip;
      wells.push({
        kind: sample ? 'sample' : 'blank',
        text: sample ? prefix + r.bird.band : prefix,
        color: r.info.color,
        siteId: r.site.id,
        band: r.bird ? r.bird.band : '',
        skip: r.skip,
      });
    }
    wells.forEach((w, i) => {
      w.row = i % PLATE_ROWS;
      w.col = Math.floor(i / PLATE_ROWS);
      w.well = 'ABCDEFGH'[w.row] + (w.col + 1);
    });
    const cols = Math.max(1, Math.ceil(wells.length / PLATE_ROWS));
    return { wells, cols, rows: PLATE_ROWS, overflow: wells.length > PLATE_MAX_WELLS };
  }

  /** The key under the plate: sites grouped by area, like "NORTH:" then "017-RYALL". */
  function plateKey(data) {
    const groups = [];
    data.sites.forEach((site, i) => {
      const info = siteInfo(site, i);
      const key = info.area.toLowerCase();
      let g = groups.find((x) => x.key === key);
      if (!g) {
        g = { key, area: info.area, sites: [] };
        groups.push(g);
      }
      const label = info.label.toUpperCase();
      g.sites.push({ text: info.number ? info.number + '-' + label : label, color: info.color, siteId: site.id });
    });
    for (const g of groups) g.heading = g.area ? g.area.toUpperCase() + ':' : groups.length > 1 ? 'OTHER:' : 'SITES:';
    return groups;
  }

  /** BLEED_TUBE_LABELS_10-27.docx and so on, named like the team's own files. */
  function weeklyDocName(kind, day) {
    const [, m, d] = day.split('-');
    return WEEKLY_DOCS[kind].file + '_' + m + '-' + d + '.docx';
  }

  return {
    APP_ID,
    SCHEMA_VERSION,
    FILE_SCHEMA,
    CLOUD_SCHEMA,
    newChangeId,
    DEFAULT_STATUSES,
    SITE_PRESETS,
    AREAS,
    PLATE_CONTROLS,
    PLATE_ROWS,
    PLATE_MAX_WELLS,
    STARTER_FLOCK,
    WEEKLY_DOCS,
    REMOVE_REASONS,
    FOOD_KINDS,
    MAX_BAND,
    MAX_NAME,
    MAX_NOTES,
    UserError,
    newId,
    clone,
    localDate,
    isDate,
    daysBetween,
    addDays,
    fmtDate,
    fmtDateShort,
    fmtQty,
    qtyWithUnit,
    createInitialData,
    normalizeData,
    statusById,
    statusLabel,
    defaultStatusId,
    spotLabel,
    findBand,
    normBand,
    nextEmptySpot,
    parseQty,
    applyAction,
    flockCounts,
    foodSummary,
    compareEntries,
    isHex,
    fmtMonthDay,
    fmtSlashDate,
    parseSiteName,
    siteInfo,
    statusSkips,
    presetRenames,
    weeklyRoster,
    bleedLabels,
    testTubeLabels,
    plateLayout,
    plateKey,
    weeklyDocName,
  };
});
