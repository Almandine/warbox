/**
 * Battle Map — client side. Browse-only: every WDS scenario that could be tied to a real battle,
 * on a world map and a timeline, filtered by war (and its phases), years and games.
 *
 * Data (all static, under public/battle-map/, produced in the WDS repo by tools/battle_map/):
 *   battles.json  wars, games and battles with their scenarios
 *   descriptions/ one file per game: scenario number -> its description, fetched when one is opened
 *   labels.json   river, lake and sea label anchors
 *   map-*.svg     the map: a base layer plus three river layers that appear as you zoom in
 *
 * Map space is equirectangular: a view is {x0 (west lon), y0 (north lat), w (degrees wide)}.
 * Its height in degrees follows the map box's own shape: w * ar, where ar = box height / width.
 */

import { SERIES_ICONS } from './battle-map-icons';

type Row = [number, string, string, string | null, number | null, string | null];
/** A phase, campaign or theatre of a bigger war ("Swedish phase", "Eastern Front"); may be split further. */
interface Phase { id: string; name: string; start: number; end: number; phases?: Phase[] }
interface War { id: string; name: string; short: string; start: number; end: number; color: string; phases?: Phase[] }
interface Battle {
  id: string; name: string; place: string; lat: number; lon: number; start: string; end: string;
  war: string; phase: string | null; naval: boolean; hypothetical: boolean; wikipedia?: string[]; games: [string, Row[]][];
  year: number; n: number; hay: string; phases: string[];
}
interface Game { title: string; series: string; is_demo: boolean; is_mod: boolean; descriptions?: string | null }
/** A game's scenario descriptions by scenario number, or where fetching them stands. */
type Texts = Record<string, string> | 'loading' | 'failed';
interface Data { generated: string; wars: War[]; games: Record<string, Game>; battles: Battle[] }
interface Labels {
  names: string[];
  /** [name index, lon, lat, angle, tier, is lake], the ones to place first in front. */
  anchors: [number, number, number, number, number, number][];
  /** [name, widest view in degrees on a 1000 px map, points (best first)] */
  seas?: [string, number, [number, number][]][];
}
interface View { x0: number; y0: number; w: number }

const root = document.querySelector<HTMLElement>('[data-battle-map]');
if (root) start(root);

async function start(root: HTMLElement) {
  const base = root.dataset.base ?? '/battle-map/';
  let data: Data;
  let labels: Labels = { names: [], anchors: [] };
  try {
    const [d, l] = await Promise.all([
      fetch(base + 'battles.json').then((r) => r.json()),
      fetch(base + 'labels.json').then((r) => (r.ok ? r.json() : labels)).catch(() => labels),
    ]);
    data = d;
    labels = l;
  } catch {
    root.querySelector('[data-status]')!.textContent = 'The battle data could not be loaded.';
    return;
  }
  new BattleMap(root, base, data, labels);
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (d: string) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
function fmtRange(a: string, b: string) {
  if (a === b) return fmtDay(a);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8, 10)}–${fmtDay(b)}`;
  if (a.slice(0, 4) === b.slice(0, 4)) return `${+a.slice(8, 10)} ${MONTHS[+a.slice(5, 7) - 1]} – ${fmtDay(b)}`;
  return `${fmtDay(a)} – ${fmtDay(b)}`;
}
const yearFrac = (d: string) => +d.slice(0, 4) + (+d.slice(5, 7) - 1 + (+d.slice(8, 10) - 1) / 31) / 12;

/** Display name of a game inside its series group: the series prefix is already the heading. */
const SERIES_ORDER = [
  'Sword & Siege', 'Musket & Pike', 'Napoleonic Battles', 'Civil War Battles', 'First World War Campaigns',
  'Panzer Campaigns', 'Panzer Battles', 'Squad Battles', 'Naval Campaigns', 'Modern Campaigns',
  'Modern Air Power', 'Strategic War',
];

const VIEWS: Record<string, View & { label: string }> = {
  world: { x0: -180, y0: 84, w: 360, label: 'World' },
  europe: { x0: -14, y0: 64, w: 64, label: 'Europe' },
  america: { x0: -104, y0: 50, w: 42, label: 'N. America' },
  mideast: { x0: 14, y0: 42, w: 36, label: 'Middle East' },
  pacific: { x0: 100, y0: 50, w: 100, label: 'Asia-Pacific' },
};
const RIVER_MAXW = [150, 90, 50, 25, 14];
/** The great lakes of the world are named from further out than a river of their tier. */
const BIG_LAKE_MAXW = 150;
const MIN_W = 1.5;
const PAGE = 12; // scenarios shown per game before "Show all"
/** How far beyond the map box pins are drawn, as a share of it: what a drag can slide into view before a redraw. */
const MARGIN = 0.25;
/** The widest view, in degrees, at which each map layer shows (base, then the river layers). */
const LAYER_MAXW = [Infinity, 120, 60, 28];
/**
 * What a change makes stale. Each redraw does only its own part, because rebuilding everything on every
 * pointer move is what made the map slow:
 *   list   the war, games or search filter: everything
 *   years  the year range: count, map, which ticks are faded
 *   sel    the selected battle: map, ticks, panel
 *   view   pan or zoom: the map only
 *   panel  the detail panel only
 */
type Part = 'list' | 'years' | 'sel' | 'view' | 'panel';

/** The phases leading to `id`, outermost first: [Eastern Front, Battle of Kursk]. Empty if not found. */
const phasePath = (x: { phases?: Phase[] }, id: string | null): Phase[] => {
  for (const p of x.phases ?? []) {
    if (p.id === id) return [p];
    const sub = phasePath(p, id);
    if (sub.length) return [p, ...sub];
  }
  return [];
};

/** The series' icon, drawn from the sprite the constructor puts in the page. Empty for an unknown series. */
const iconId = (series: string) => `bm-i-${series.toLowerCase().replace(/[^a-z]+/g, '-')}`;
const seriesIcon = (series: string | null | undefined) =>
  series && SERIES_ICONS[series] ? `<svg class="bm-ico" viewBox="0 0 512 512" aria-hidden="true"><use href="#${iconId(series)}"/></svg>` : '';

class BattleMap {
  private wars: Map<string, War>;
  private battles: Battle[];
  private byId: Map<string, Battle>;
  private view: View = { ...VIEWS.europe };
  private war: string | null = null;
  private phase: string | null = null;
  /** Open rows of the Wars list: a war id, or "war/phase" for a phase that is split further. */
  private openWars = new Set<string>();
  private tab: 'wars' | 'games' = 'wars';
  /** Scenario and battle counts, keyed by war id and by "war/phase". */
  private tally = new Map<string, { n: number; b: number }>();
  private y0: number;
  private y1: number;
  private yMin: number;
  private yMax: number;
  private games = new Set<string>();
  private openSeries = new Set<string>();
  private q = '';
  private sel: string | null = null;
  private expanded = new Set<string>();
  /** The scenario whose description is open, as "game id|number". */
  private scen: string | null = null;
  private texts = new Map<string, Texts>();
  private frame = 0;
  private stale = new Set<Part>(['list']);
  /** Battles passing the filters, and those also inside the year range; refreshed by render(). */
  private all: Battle[] = [];
  private vis: Battle[] = [];
  /** The view the map was last drawn for; while dragging, the drawing is slid from there. */
  private drawn: View | null = null;
  private dragging = false;
  private ticks = new Map<string, HTMLElement>();
  private tickX: (b: Battle) => number = () => 0;
  private seriesMemo = new Map<Battle, string | null>();
  private el: Record<string, HTMLElement>;
  private layers: { img: HTMLImageElement; src: string }[];

  constructor(private root: HTMLElement, private dir: string, private data: Data, private labels: Labels) {
    this.wars = new Map(data.wars.map((w) => [w.id, w]));
    this.battles = data.battles.map((b) => ({
      ...b,
      year: +b.start.slice(0, 4),
      phases: phasePath(this.wars.get(b.war)!, b.phase).map((p) => p.id),
      n: b.games.reduce((a, g) => a + g[1].length, 0),
      hay: fold(`${b.name} ${b.place} ${b.games.map((g) => data.games[g[0]]?.title ?? '').join(' ')}`),
    }));
    for (const b of this.battles) {
      for (const k of [b.war, ...b.phases.map((p) => `${b.war}/${p}`)]) {
        const c = this.tally.get(k) ?? { n: 0, b: 0 };
        this.tally.set(k, { n: c.n + b.n, b: c.b + 1 });
      }
    }
    this.byId = new Map(this.battles.map((b) => [b.id, b]));
    this.yMin = Math.floor(Math.min(...this.battles.map((b) => b.year)) / 10) * 10;
    this.yMax = Math.ceil((Math.max(...this.battles.map((b) => b.year)) + 1) / 10) * 10;
    this.y0 = this.yMin;
    this.y1 = this.yMax;

    const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(`[data-${s}]`)!;
    this.el = {
      status: q('status'), search: q('search'), results: q('results'), tree: q('tree'), warList: q('wars'), tabs: q('tabs'),
      map: q('map'), stage: q('stage'), markers: q('markers'), rivers: q('rivers'), presets: q('presets'), seas: q('seas'), note: q('note'),
      tlTitle: q('tl-title'), tlHint: q('tl-hint'), track: q('track'), from: q('from'), to: q('to'),
      fromOut: q('from-out'), toOut: q('to-out'), panel: q('panel'),
    };
    root.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${
      Object.entries(SERIES_ICONS).map(([s, d]) => `<symbol id="${iconId(s)}" viewBox="0 0 512 512">${d}</symbol>`).join('')}</svg>`);
    this.layers = ['base', 'r1', 'r2', 'r3'].map((n) => {
      const img = document.createElement('img');
      img.alt = '';
      img.className = 'bm-layer';
      img.draggable = false;
      img.decoding = 'async';
      this.el.stage.insertBefore(img, this.el.seas);
      return { img, src: `${dir}map-${n}.svg` }; // fetched once the view comes near needing it
    });

    const fromUrl = new URLSearchParams(location.search).get('battle');
    if (fromUrl && this.byId.has(fromUrl)) {
      this.select(fromUrl, true);
    }
    this.wire();
    this.renderTree();
    this.renderWars();
    this.renderTabs();
    this.render();
    this.el.status.textContent = '';
  }

  // ------------------------------------------------------------ state helpers

  private schedule(...parts: Part[]) {
    for (const p of parts) this.stale.add(p);
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  /** Height / width of the map box; the view's height in degrees is w * ar. */
  private ar = 0.5;
  private maxW() { return Math.min(360, 180 / this.ar); }
  private vh(w: number) { return w * this.ar; }

  private setView(v: View) {
    const w = Math.min(this.maxW(), Math.max(MIN_W, v.w));
    const x0 = Math.max(-180, Math.min(180 - w, v.x0));
    const y0 = Math.min(90, Math.max(-90 + this.vh(w), v.y0));
    this.view = { x0, y0, w };
    this.schedule('view');
  }

  private zoom(f: number, lon?: number, lat?: number) {
    const v = this.view;
    const cx = lon ?? v.x0 + v.w / 2;
    const cy = lat ?? v.y0 - this.vh(v.w) / 2;
    const nw = Math.min(this.maxW(), Math.max(MIN_W, v.w * f));
    // keep the point under the cursor where it is
    const kx = (cx - v.x0) / v.w;
    const ky = (v.y0 - cy) / this.vh(v.w);
    this.setView({ x0: cx - kx * nw, y0: cy + ky * this.vh(nw), w: nw });
  }

  private fitTo(list: Battle[]) {
    if (!list.length) return;
    const lons = list.map((b) => b.lon);
    const lats = list.map((b) => b.lat);
    const [a, b, c, d] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
    const w = Math.max(6, (b - a) * 1.25, ((d - c) / this.ar) * 1.3);
    this.setView({ x0: (a + b) / 2 - w / 2, y0: (c + d) / 2 + this.vh(w) / 2, w });
  }

  private select(id: string | null, quiet = false) {
    if (id !== this.sel) this.scen = null;
    this.sel = id;
    const url = new URL(location.href);
    if (id) url.searchParams.set('battle', id);
    else url.searchParams.delete('battle');
    history.replaceState(null, '', url);
    if (id && !quiet) {
      const b = this.byId.get(id)!;
      // bring it into the filter and the view if it is outside them
      if (this.war && (this.war !== b.war || (this.phase && !b.phases.includes(this.phase)))) {
        this.phase = null;
        if (this.war !== b.war) this.war = null;
        this.renderWars();
      }
      if (b.year < this.y0) this.y0 = Math.floor(b.year / 10) * 10;
      if (b.year >= this.y1) this.y1 = b.year + 1;
      const p = this.pos(b);
      if (p.l < 3 || p.l > 97 || p.t < 3 || p.t > 97) {
        const v = this.view;
        this.setView({ x0: b.lon - v.w / 2, y0: b.lat + this.vh(v.w) / 2, w: v.w });
      }
    }
    this.schedule('sel', 'years');
    if (id && !quiet) {
      // In the narrow layouts the panel sits under the map: show it.
      requestAnimationFrame(() => {
        const r = this.el.panel.getBoundingClientRect();
        if (r.top > innerHeight - 80) this.el.panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  private pos(b: { lon: number; lat: number }) {
    const v = this.view;
    return { l: ((b.lon - v.x0) / v.w) * 100, t: ((v.y0 - b.lat) / this.vh(v.w)) * 100 };
  }

  /** Battles passing the war, games and search filters — the timeline shows these. */
  private base(): Battle[] {
    const q = fold(this.q.trim());
    return this.battles.filter(
      (b) =>
        (!this.war || b.war === this.war) &&
        (!this.phase || b.phases.includes(this.phase)) &&
        (!this.games.size || b.games.some((g) => this.games.has(g[0]))) &&
        (!q || b.hay.includes(q)),
    );
  }

  /** …and inside the year range: the map shows these. */
  private visible(list: Battle[]) {
    return list.filter((b) => b.year >= this.y0 && b.year < this.y1);
  }

  /** The series a battle's pin stands for: the one with most scenarios there, among the picked games if any. */
  private seriesOf(b: Battle): string | null {
    let s = this.seriesMemo.get(b);
    if (s === undefined) this.seriesMemo.set(b, (s = this.findSeries(b)));
    return s;
  }

  private findSeries(b: Battle): string | null {
    const n = new Map<string, number>();
    for (const [gid, rows] of b.games) {
      const s = this.data.games[gid]?.series;
      if (s && (!this.games.size || this.games.has(gid))) n.set(s, (n.get(s) ?? 0) + rows.length);
    }
    const rank = (s: string) => SERIES_ORDER.indexOf(s);
    return [...n].sort((x, y) => y[1] - x[1] || rank(x[0]) - rank(y[0]))[0]?.[0] ?? null;
  }

  private range() {
    const w = this.picked();
    if (!w) return { lo: this.yMin, hi: this.yMax };
    // a what-if can lie outside the war's own years: keep it in reach
    const ys = this.battles.filter((b) => b.war === this.war && (!this.phase || b.phases.includes(this.phase))).map((b) => b.year);
    return { lo: Math.min(w.start, ...ys), hi: Math.max(w.end, ...ys) + 1 };
  }

  /** The war or phase the map is filtered to, if any. */
  private picked(): War | Phase | null {
    const w = this.war ? this.wars.get(this.war)! : null;
    return (w && phasePath(w, this.phase).at(-1)) ?? w;
  }

  /** Filter to a war, one phase of it, or (null) all history. */
  private pickWar(war: string | null, phase: string | null = null) {
    this.war = war;
    this.phase = phase;
    // a war and a game selection override each other: a war shows every game's scenarios
    if (war) {
      this.games.clear();
      this.openWars = new Set([war, ...phasePath(this.wars.get(war)!, phase).map((p) => `${war}/${p.id}`)]);
      this.renderTree();
    }
    const r = this.range();
    this.y0 = r.lo;
    this.y1 = r.hi;
    this.renderWars();
    this.renderTabs();
    this.fitTo(this.visible(this.base()));
    this.schedule('list');
  }

  /** Back to the page as first opened: no filter, search or selected battle, all years, the starting view. */
  private reset() {
    this.war = null;
    this.phase = null;
    this.openWars.clear();
    this.games.clear();
    this.openSeries.clear();
    this.expanded.clear();
    this.q = '';
    (this.el.search as HTMLInputElement).value = '';
    this.y0 = this.yMin;
    this.y1 = this.yMax;
    this.select(null);
    this.renderWars();
    this.renderTree();
    this.renderTabs();
    this.setView(VIEWS.europe);
    this.schedule('list');
  }

  // ------------------------------------------------------------ events

  private wire() {
    const { map, search, results, warList, tabs, presets, tree, track, from, to, panel } = this.el;
    // pan
    let drag: { x: number; y: number; v: View; W: number; moved: boolean } | null = null;
    map.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      drag = { x: e.clientX, y: e.clientY, v: { ...this.view }, W: map.clientWidth || 1, moved: false };
      map.setPointerCapture(e.pointerId);
    });
    map.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      drag.moved = true;
      this.dragging = true;
      map.classList.add('is-dragging');
      const k = drag.v.w / drag.W;
      this.setView({ x0: drag.v.x0 - dx * k, y0: drag.v.y0 + dy * k, w: drag.v.w });
    });
    const end = () => {
      drag = null;
      map.classList.remove('is-dragging');
      if (this.dragging) { this.dragging = false; this.schedule('view'); } // draw it properly where it came to rest
    };
    map.addEventListener('pointerup', end);
    map.addEventListener('pointercancel', end);
    // wheel zoom around the cursor
    map.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = map.getBoundingClientRect();
      const v = this.view;
      const lon = v.x0 + ((e.clientX - r.left) / r.width) * v.w;
      const lat = v.y0 - ((e.clientY - r.top) / r.height) * this.vh(v.w);
      this.zoom(e.deltaY > 0 ? 1.25 : 1 / 1.25, lon, lat);
    }, { passive: false });
    map.addEventListener('keydown', (e) => {
      const v = this.view;
      const step = v.w / 8;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (moves[e.key]) { e.preventDefault(); this.setView({ x0: v.x0 + moves[e.key][0], y0: v.y0 + moves[e.key][1], w: v.w }); }
      if (e.key === '+' || e.key === '=') this.zoom(1 / 1.6);
      if (e.key === '-') this.zoom(1.6);
    });
    map.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      if (btn.dataset.zoom === 'in') this.zoom(1 / 1.8);
      else if (btn.dataset.zoom === 'out') this.zoom(1.8);
      else if (btn.dataset.fit !== undefined) this.fitTo(this.visible(this.base()));
      else if (btn.dataset.resetMap !== undefined) this.reset();
      else if (btn.dataset.view) this.setView(VIEWS[btn.dataset.view]);
      else if (btn.dataset.cluster) {
        const [lon, lat] = btn.dataset.cluster.split(',').map(Number);
        this.zoom(1 / 3, lon, lat);
      } else if (btn.dataset.battle) this.select(btn.dataset.battle);
    });
    presets.innerHTML =
      Object.entries(VIEWS).map(([k, v]) => `<button type="button" data-view="${k}">${esc(v.label)}</button>`).join('') +
      '<button type="button" data-fit>Fit to filter</button>' +
      '<button type="button" data-reset-map title="Clear every filter and go back to the starting view">Reset map</button>';

    // search: filters the map and lists matching battles
    search.addEventListener('input', () => { this.q = (search as HTMLInputElement).value; this.schedule('list'); });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') results.querySelector<HTMLButtonElement>('button')?.click();
      if (e.key === 'Escape') { (search as HTMLInputElement).value = ''; this.q = ''; this.schedule('list'); }
    });
    results.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.battle;
      if (!id) return;
      const b = this.byId.get(id)!;
      this.select(id);
      this.setView({ x0: b.lon - 6, y0: b.lat + 3, w: 12 });
    });

    // wars
    warList.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      const { toggle, war, phase } = btn.dataset;
      if (toggle) {
        if (!this.openWars.delete(toggle)) this.openWars.add(toggle);
        this.renderWars();
      } else if (phase) this.pickWar(war!, this.war === war && this.phase === phase ? null : phase);
      else this.pickWar(war && !(this.war === war && !this.phase) ? war : null);
    });

    // Wars | Games
    const showTab = (tab: string | undefined) => {
      if (tab !== 'wars' && tab !== 'games') return;
      this.tab = tab;
      this.renderTabs();
    };
    tabs.addEventListener('click', (e) => showTab((e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.tab));
    tabs.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      showTab(this.tab === 'wars' ? 'games' : 'wars');
      tabs.querySelector<HTMLButtonElement>('[aria-selected="true"]')!.focus();
    });

    // games tree
    tree.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.dataset.game) {
        if (box.checked) this.games.add(box.dataset.game);
        else this.games.delete(box.dataset.game);
      } else if (box.dataset.series) {
        const ids = this.gamesOf(box.dataset.series);
        const all = ids.every((id) => this.games.has(id));
        ids.forEach((id) => (all ? this.games.delete(id) : this.games.add(id)));
      }
      this.dropWar();
      this.renderTree();
      this.renderTabs();
      this.schedule('list');
    });
    tree.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      if (btn.dataset.clear !== undefined) this.games.clear();
      else if (btn.dataset.open) {
        const s = btn.dataset.open;
        if (this.openSeries.has(s)) this.openSeries.delete(s);
        else this.openSeries.add(s);
      }
      this.renderTree();
      this.renderTabs();
      this.schedule('list');
    });

    // timeline
    track.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.battle;
      if (id) this.select(id);
    });
    from.addEventListener('input', () => { this.y0 = Math.min(+(from as HTMLInputElement).value, this.y1 - 1); this.schedule('years'); });
    to.addEventListener('input', () => { this.y1 = Math.max(+(to as HTMLInputElement).value, this.y0 + 1); this.schedule('years'); });
    this.root.querySelector('[data-reset]')!.addEventListener('click', () => {
      const r = this.range();
      this.y0 = r.lo;
      this.y1 = r.hi;
      this.schedule('years');
    });

    // panel
    panel.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      if (btn.dataset.battle) this.select(btn.dataset.battle);
      else if (btn.dataset.more) {
        this.expanded.add(btn.dataset.more);
        this.schedule('panel');
      } else if (btn.dataset.scen) this.toggleScenario(btn.dataset.scen);
      else if (btn.dataset.close !== undefined) this.select(null);
    });

    // The map box's shape sets how many degrees of latitude are in view.
    const measure = () => {
      const ar = map.clientWidth ? map.clientHeight / map.clientWidth : 0.5;
      if (Math.abs(ar - this.ar) > 0.001) { this.ar = ar; this.setView(this.view); }
      this.schedule('view');
    };
    measure();
    new ResizeObserver(measure).observe(map);
  }

  // ------------------------------------------------------------ rendering

  /** Picking games overrides the war filter: every war of those games shows, over all years. */
  private dropWar() {
    if (!this.war || !this.games.size) return;
    this.war = null;
    this.phase = null;
    this.y0 = this.yMin;
    this.y1 = this.yMax;
    this.renderWars();
  }

  private gamesOf(series: string) {
    return Object.keys(this.data.games).filter((id) => this.data.games[id].series === series);
  }

  private renderTree() {
    const series = [...new Set(Object.values(this.data.games).map((g) => g.series))].sort(
      (a, b) => (SERIES_ORDER.indexOf(a) + 99) % 99 - (SERIES_ORDER.indexOf(b) + 99) % 99 || a.localeCompare(b),
    );
    const html = series.map((s) => {
      const ids = this.gamesOf(s).sort((a, b) => this.data.games[a].title.localeCompare(this.data.games[b].title));
      const on = ids.filter((id) => this.games.has(id)).length;
      const open = this.openSeries.has(s);
      const rows = open
        ? ids.map((id) => `<label class="bm-tree__game"><input type="checkbox" data-game="${esc(id)}" ${this.games.has(id) ? 'checked' : ''}> <span>${esc(this.data.games[id].title)}</span></label>`).join('')
        : '';
      return `<div class="bm-tree__series">
        <div class="bm-tree__head">
          <button type="button" class="bm-tree__toggle" data-open="${esc(s)}" aria-expanded="${open}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(s)}">${open ? '▾' : '▸'}</button>
          <label><input type="checkbox" data-series="${esc(s)}" ${on && on === ids.length ? 'checked' : ''} ${on && on < ids.length ? 'data-mixed' : ''}> ${seriesIcon(s)}<span class="bm-tree__name">${esc(s)}</span></label>
          <span class="bm-tree__count">${on ? `${on} of ${ids.length}` : ids.length}</span>
        </div>${rows}</div>`;
    }).join('');
    this.el.tree.innerHTML =
      `<div class="bm-side__head"><h2 class="bm-h">Games</h2><button type="button" class="bm-link" data-clear ${this.games.size ? '' : 'hidden'}>Clear</button></div>` +
      `<p class="bm-fine">${this.games.size ? `${this.games.size} selected` : 'All games'}</p>` + html;
    this.el.tree.querySelectorAll<HTMLInputElement>('[data-mixed]').forEach((b) => (b.indeterminate = true));
  }

  private render() {
    const { stale } = this;
    const has = (...parts: Part[]) => parts.some((p) => stale.has(p));
    if (has('list')) {
      this.all = this.base();
      this.seriesMemo.clear();
      this.renderResults(this.all);
      this.renderTimeline(this.all);
    }
    if (has('list', 'years')) {
      this.vis = this.visible(this.all);
      const nScen = this.vis.reduce((a, b) => a + b.n, 0);
      this.root.querySelector('[data-count]')!.textContent =
        `${this.vis.length.toLocaleString('en')} of ${this.battles.length.toLocaleString('en')} battles · ${nScen.toLocaleString('en')} scenarios`;
    }
    if (has('list', 'years', 'sel')) this.markTimeline();
    if (has('list', 'years', 'sel') || !this.slide()) this.renderMap(this.vis);
    if (has('list', 'sel', 'panel')) this.renderPanel();
    stale.clear();
  }

  /** While dragging, move the map as drawn instead of redrawing it. False when a redraw is due. */
  private slide(): boolean {
    const { view: v, drawn: d } = this;
    if (!this.dragging || !d || d.w !== v.w) return false;
    const x = (d.x0 - v.x0) / v.w;
    const y = (v.y0 - d.y0) / this.vh(v.w);
    if (Math.abs(x) > MARGIN || Math.abs(y) > MARGIN) return false;
    const { map, stage } = this.el;
    stage.style.transform = `translate(${x * map.clientWidth}px,${y * map.clientHeight}px)`;
    return true;
  }

  private renderTabs() {
    this.el.tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const on = b.dataset.tab === this.tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (b.dataset.tab === 'games') b.textContent = this.games.size ? `Games (${this.games.size})` : 'Games';
    });
    this.el.warList.hidden = this.tab !== 'wars';
    this.el.tree.hidden = this.tab !== 'games';
  }

  /** The wars in time order: years, a circle whose area follows the scenario count, name, count. */
  private renderWars() {
    const list = this.data.wars.filter((w) => this.tally.has(w.id)).sort((a, b) => a.start - b.start || a.end - b.end);
    const max = Math.max(...list.map((w) => this.tally.get(w.id)!.n));
    const num = (n: number) => n.toLocaleString('en');
    const years = (x: { start: number; end: number }) => (x.start === x.end ? `${x.start}` : `${x.start}–${x.end}`);
    const row = (x: War | Phase, key: string, attrs: string, cls: string, on: boolean) => {
      const c = this.tally.get(key) ?? { n: 0, b: 0 };
      const tip = `${x.name}, ${years(x)}: ${num(c.n)} ${c.n === 1 ? 'scenario' : 'scenarios'}, ${num(c.b)} ${c.b === 1 ? 'battle' : 'battles'}`;
      return `<button type="button" class="bm-war ${cls}" ${attrs} aria-pressed="${on}" title="${esc(tip)}">
        <span class="bm-war__years">${years(x)}</span><span class="bm-war__dot"><i style="--d:${(5 + Math.sqrt(c.n / max) * 17).toFixed(1)}px"></i></span>
        <span class="bm-war__name">${esc(x.name)}</span><span class="bm-war__n">${num(c.n)}</span></button>`;
    };
    const century = (w: War) => Math.floor((w.start + 6) / 100);
    const html = list.map((w, i) => {
      const mine = this.war === w.id;
      const open = this.openWars.has(w.id);
      const path = mine ? phasePath(w, this.phase).map((p) => p.id) : [];
      const toggle = (key: string, name: string, isOpen: boolean) =>
        `<button type="button" class="bm-wars__toggle" data-toggle="${key}" aria-expanded="${isOpen}" aria-label="${isOpen ? 'Collapse' : 'Expand'} ${esc(name)}">${isOpen ? '▾' : '▸'}</button>`;
      const sub = (list: Phase[]): string => `<div class="bm-wars__sub">${list.map((p) => {
        const key = `${w.id}/${p.id}`;
        const cls = `bm-war--phase${p.phases ? ' is-group' : ''}${path.includes(p.id) && p.id !== this.phase ? ' is-parent' : ''}`;
        const isOpen = this.openWars.has(key);
        return `<div class="bm-wars__item">${p.phases ? toggle(key, p.name, isOpen) : ''}
          ${row(p, key, `data-war="${w.id}" data-phase="${p.id}"`, cls, mine && this.phase === p.id)}
          ${p.phases && isOpen ? sub(p.phases) : ''}</div>`;
      }).join('')}</div>`;
      return `<div class="bm-wars__item${i && century(list[i - 1]) !== century(w) ? ' is-gap' : ''}" style="--war:${w.color}">
        ${w.phases ? toggle(w.id, w.name, open) : ''}
        ${row(w, w.id, `data-war="${w.id}"`, `${w.phases ? 'is-group' : ''}${mine && this.phase ? ' is-parent' : ''}`, mine && !this.phase)}
        ${w.phases && open ? sub(w.phases) : ''}
      </div>`;
    }).join('');
    // the list is redrawn whole: put the keyboard focus back on the row it was on
    const { warList } = this.el;
    const f = warList.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null;
    const total = this.battles.reduce((a, b) => a + b.n, 0);
    warList.innerHTML = `<div class="bm-wars__head bm-fine"><span>Years</span><span>Scenarios</span></div>
      <button type="button" class="bm-war bm-war--all" data-war="" aria-pressed="${!this.war}">
        <span class="bm-war__years">${this.battles[0].year}–${this.battles[this.battles.length - 1].year}</span>
        <span class="bm-war__name">All history</span><span class="bm-war__n">${num(total)}</span></button>
      <div class="bm-wars">${html}</div>`;
    if (f) {
      [...warList.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.dataset.toggle === f.toggle && b.dataset.war === f.war && b.dataset.phase === f.phase)
        ?.focus({ preventScroll: true });
    }
  }

  private renderResults(all: Battle[]) {
    const q = this.q.trim();
    if (!q) { this.el.results.hidden = true; return; }
    // names that match first, then the battles with the most scenarios
    const fq = fold(q);
    const rank = (b: Battle) => (fold(b.name).startsWith(fq) ? 0 : fold(b.name).includes(fq) ? 1 : 2);
    const hits = all.slice().sort((a, b) => rank(a) - rank(b) || b.n - a.n).slice(0, 8);
    this.el.results.hidden = false;
    this.el.results.innerHTML = hits.length
      ? hits.map((b) => `<li><button type="button" data-battle="${b.id}"><span class="bm-dot" style="--war:${this.wars.get(b.war)!.color}"></span>${esc(b.name)} <span class="bm-fine">${b.year} · ${esc(b.place)}</span></button></li>`).join('') +
        (all.length > hits.length ? `<li class="bm-fine">…and ${all.length - hits.length} more on the map</li>` : '')
      : '<li class="bm-fine">No battle matches.</li>';
  }

  private renderMap(vis: Battle[]) {
    const v = this.view;
    const { map, markers, presets, note } = this.el;
    const W = map.clientWidth || 800;
    const H = map.clientHeight || W / 2;
    // layers
    const style = `width:${(360 / v.w) * 100}%;left:${(-(v.x0 + 180) / v.w) * 100}%;top:${(-(90 - v.y0) / this.vh(v.w)) * 100}%`;
    this.layers.forEach(({ img, src }, i) => {
      if (v.w <= LAYER_MAXW[i] * 1.6 && !img.hasAttribute('src')) img.src = src;
      img.hidden = v.w > LAYER_MAXW[i];
      if (!img.hidden) img.setAttribute('style', style);
    });
    this.el.stage.style.transform = '';
    this.drawn = v;
    presets.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => {
      const p = VIEWS[b.dataset.view!];
      b.setAttribute('aria-pressed', String(Math.abs(Math.min(p.w, this.maxW()) - v.w) < 0.01 && Math.abs(p.x0 - v.x0) < 0.01));
    });

    // markers: greedy pixel clustering of what is in view, and of the margin a drag can bring in
    const R = 16;
    const m = MARGIN * 100;
    const near = vis
      .map((b) => ({ b, ...this.pos(b) }))
      .filter((p) => p.l > -m && p.l < 100 + m && p.t > -m && p.t < 100 + m)
      .sort((a, b) => (b.b.id === this.sel ? 1 : 0) - (a.b.id === this.sel ? 1 : 0) || b.b.n - a.b.n);
    const cl: { x: number; y: number; items: Battle[] }[] = [];
    for (const p of near) {
      const x = (p.l / 100) * W;
      const y = (p.t / 100) * H;
      const c = cl.find((c) => Math.hypot(c.x - x, c.y - y) < R * 2.2);
      if (c) c.items.push(p.b);
      else cl.push({ x, y, items: [p.b] });
    }
    this.renderWater(W, H, cl);
    const placed: [number, number, number][] = [];
    const html = cl.map((c) => {
      const l = (c.x / W) * 100;
      const t = (c.y / H) * 100;
      const first = c.items[0];
      const isSel = c.items.some((b) => b.id === this.sel);
      if (c.items.length > 1) {
        const sameSpot = c.items.every((b) => Math.abs(b.lat - first.lat) < 0.05 && Math.abs(b.lon - first.lon) < 0.05);
        const lon = v.x0 + (l / 100) * v.w;
        const lat = v.y0 - (t / 100) * this.vh(v.w);
        const canZoom = !sameSpot && v.w > MIN_W * 1.5;
        // a group of one series' battles carries its icon above the number
        const series = this.seriesOf(first);
        const icon = c.items.every((b) => this.seriesOf(b) === series) ? seriesIcon(series) : '';
        const size = Math.max(icon ? 32 : 0, Math.min(40, 24 + Math.log2(c.items.length) * 4));
        const names = c.items.slice(0, 6).map((b) => `${b.name} ${b.year}`).join(', ') + (c.items.length > 6 ? ', …' : '');
        return `<button type="button" class="bm-mk bm-mk--cluster${icon ? ' has-ico' : ''}${isSel ? ' is-sel' : ''}" style="left:${l}%;top:${t}%;--s:${size}px"
          ${canZoom ? `data-cluster="${lon},${lat}"` : `data-battle="${(isSel ? this.sel : first.id) ?? first.id}"`}
          aria-label="${c.items.length} battles: ${esc(names)}${canZoom ? '. Zoom in' : ''}" title="${esc(names)}">${icon}<span>${c.items.length}</span></button>`;
      }
      let label = '';
      if (v.w <= 40) {
        const lw = (first.name.length + 5) * 6.5 + 12; // name, a space and the year
        const clash = placed.some(([x, y, w]) => c.x + 16 < x + w && x < c.x + 16 + lw && Math.abs(y - c.y) < 16)
          || cl.some((o) => o !== c && o.x + 13 > c.x + 16 && o.x - 13 < c.x + 16 + lw && Math.abs(o.y - c.y) < 21); // another pin in the way
        if (!clash || isSel) {
          placed.push([c.x + 16, c.y, lw]);
          label = `<button type="button" class="bm-mk__label" style="left:${l}%;top:${t}%" data-battle="${first.id}" tabindex="-1">${esc(first.name)} <span class="bm-mk__year">${first.year}</span></button>`;
        }
      }
      const series = this.seriesOf(first);
      const tip = `${first.name}, ${first.year}${series ? ` (${series})` : ''}`;
      return `<button type="button" class="bm-mk${isSel ? ' is-sel' : ''}${first.hypothetical ? ' is-hyp' : ''}" style="left:${l}%;top:${t}%;--war:${this.wars.get(first.war)!.color}"
        data-battle="${first.id}" aria-label="${esc(tip)}" title="${esc(tip)}">${seriesIcon(series)}</button>${label}`;
    }).join('');
    markers.innerHTML = html;
    const inView = near.filter((p) => p.l > -1 && p.l < 101 && p.t > -1 && p.t < 101).length;
    note.textContent = `${inView} battles in view · ${v.w > 30 ? 'click a number to zoom in' : 'drag to pan, scroll to zoom'}`;
  }

  /** Names on the water: oceans and seas first, then lakes and rivers where they keep clear of them. */
  private renderWater(W: number, H: number, pins: { x: number; y: number }[]) {
    const v = this.view;
    const { seas, rivers } = this.el;
    const at = (lon: number, lat: number) => [((lon - v.x0) / v.w) * 100, ((v.y0 - lat) / this.vh(v.w)) * 100];
    // seas: [centre x, centre y, half width, half height] in px
    const boxes: [number, number, number, number][] = [];
    let html = '';
    for (const [name, maxw, points] of this.labels.seas ?? []) {
      if ((v.w * 1000) / W > maxw) continue;
      const ocean = maxw >= 999;
      const hw = (name.length * (ocean ? 11 : maxw >= 100 ? 8.5 : 7.5)) / 2 + 4;
      const own: [number, number][] = [];
      // the spot with the fewest pins on it, a little above or below its point if need be
      const spots = points.flatMap(([lon, lat]) => {
        const [l, t] = at(lon, lat);
        return [0, -14, 14].map((dy) => {
          const x = (l / 100) * W;
          const y = (t / 100) * H + dy;
          return { x, y, hidden: pins.filter((p) => Math.abs(p.x - x) < hw + 12 && Math.abs(p.y - y) < 22).length };
        });
      }).sort((p, q) => p.hidden - q.hidden);
      for (const { x, y } of spots) {
        // whole name in view, and below the row of view buttons
        if (x < hw || x > W - hw || y < 56 || y > H - 12) continue;
        if (own.some((p) => Math.hypot(p[0] - x, p[1] - y) < 420)) continue;
        if (boxes.some((b) => Math.abs(b[0] - x) < b[2] + hw && Math.abs(b[1] - y) < b[3] + 10)) continue;
        boxes.push([x, y, hw, 10]);
        own.push([x, y]);
        html += `<span class="bm-sea${ocean ? ' is-ocean' : maxw >= 100 ? ' is-big' : ''}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px">${esc(name)}</span>`;
      }
    }
    seas.innerHTML = html;

    const placed: [number, number, number][] = [];
    let out = '';
    let n = 0;
    for (const r of this.labels.anchors) {
      const lake = r[5] === 1;
      if (v.w > (lake && r[4] < 2 ? BIG_LAKE_MAXW : RIVER_MAXW[r[4]])) continue;
      const [l, t] = at(r[1], r[2]);
      if (l < 3 || l > 97 || t < 3 || t > 97) continue;
      if (placed.some((p) => Math.abs(p[0] - l) < 8 && Math.abs(p[1] - t) < 4.5)) continue;
      if (placed.some((p) => p[2] === r[0] && Math.hypot(p[0] - l, (p[1] - t) / 2) < 22)) continue;
      const name = this.labels.names[r[0]];
      if (boxes.some((b) => Math.abs(b[0] - (l / 100) * W) < b[2] + name.length * 3.5 && Math.abs(b[1] - (t / 100) * H) < b[3] + 8)) continue;
      placed.push([l, t, r[0]]);
      const tr = lake && r[4] >= 2 ? 'translate(12px,-50%)' : `translate(-50%,-50%) rotate(${r[3]}deg)`;
      out += `<span class="bm-river${lake ? ' is-lake' : ''}${r[4] < 2 ? ' is-big' : ''}" style="left:${l}%;top:${t}%;transform:${tr}">${esc(name)}</span>`;
      if (++n >= 60) break;
    }
    rivers.innerHTML = out;
  }

  private renderTimeline(all: Battle[]) {
    const { track, tlTitle, tlHint } = this.el;
    const r = this.range();
    const w = this.picked();
    const war = this.war ? this.wars.get(this.war)! : null;
    tlTitle.textContent = w ? `${w === war ? '' : `${war!.name}: `}${w.name}, ${w.start === w.end ? w.start : `${w.start}–${w.end}`}` : 'All history';
    tlHint.textContent = w ? 'Drawn to scale. Pick a tick to open the battle.' : 'Each war gets room for its battles, not its years.';
    const sorted = all.slice().sort((a, b) => a.start.localeCompare(b.start));
    let xOf: (b: Battle) => number;
    let axis = '';
    if (!w) {
      // proportional to battle count, so the 17th century and 1943 both get room
      const groups = this.data.wars.map((wr) => ({ wr, bs: sorted.filter((b) => b.war === wr.id) })).filter((g) => g.bs.length);
      const tot = groups.reduce((a, g) => a + g.bs.length + 1.5, 0);
      const X = new Map<string, number>();
      let acc = 0;
      for (const g of groups) {
        const a = (acc / tot) * 100;
        const wd = ((g.bs.length + 1.5) / tot) * 100;
        g.bs.forEach((b, i) => X.set(b.id, a + ((i + 0.75) / (g.bs.length + 1.5)) * wd));
        axis += `<div class="bm-seg" style="left:${a}%;width:${wd}%;--war:${g.wr.color}" title="${esc(g.wr.name)}"><span>${esc(g.wr.short)}</span></div>`;
        acc += g.bs.length + 1.5;
      }
      xOf = (b) => X.get(b.id)!;
    } else {
      const span = r.hi - r.lo;
      xOf = (b) => 1 + ((yearFrac(b.start) - r.lo) / span) * 98;
      const step = span > 60 ? 10 : span > 20 ? 5 : span > 8 ? 2 : 1;
      for (let y = Math.ceil(r.lo / step) * step; y <= r.hi; y += step) {
        axis += `<div class="bm-year" style="left:${1 + ((y - r.lo) / span) * 98}%"><span>${y}</span></div>`;
      }
    }
    const ticks = sorted.map((b) => {
      const h = Math.min(56, 14 + Math.sqrt(b.n) * 5);
      return `<button type="button" class="bm-tick" data-battle="${b.id}"
        style="left:${xOf(b)}%;--h:${h}px;--war:${this.wars.get(b.war)!.color}" aria-label="${esc(b.name)}, ${b.year}, ${b.n} scenarios" title="${esc(b.name)} ${b.year} · ${b.n} scen."></button>`;
    }).join('');
    track.innerHTML = `<div class="bm-axis">${axis}</div>${ticks}`;
    this.tickX = xOf;
    this.ticks = new Map([...track.querySelectorAll<HTMLElement>('.bm-tick')].map((t) => [t.dataset.battle!, t]));
  }

  /** The year range and the selected battle, marked on the ticks already drawn. */
  private markTimeline() {
    const { track, from, to, fromOut, toOut } = this.el;
    const r = this.range();
    for (const b of this.all) {
      const { classList } = this.ticks.get(b.id)!;
      classList.toggle('is-out', b.year < this.y0 || b.year >= this.y1);
      classList.toggle('is-sel', b.id === this.sel);
    }
    track.querySelector('.bm-flag')?.remove();
    const sel = this.sel ? this.byId.get(this.sel)! : null;
    if (sel && this.ticks.has(sel.id)) {
      const x = this.tickX(sel);
      track.insertAdjacentHTML('beforeend', `<span class="bm-flag" style="left:${x}%" data-right="${x > 80}">${esc(sel.name)} ${sel.year}</span>`);
    }
    for (const [inp, val] of [[from, this.y0], [to, this.y1]] as [HTMLInputElement, number][]) {
      inp.min = String(r.lo);
      inp.max = String(r.hi);
      inp.value = String(val);
    }
    fromOut.textContent = String(this.y0);
    toOut.textContent = String(this.y1 - 1);
  }

  /** Open a scenario's description, or close it if it is the open one. */
  private toggleScenario(key: string) {
    this.scen = this.scen === key ? null : key;
    if (this.scen) void this.loadTexts(key.slice(0, key.lastIndexOf('|')));
    this.showScenario();
  }

  /** Fetch a game's descriptions once; a failed fetch is tried again the next time one is opened. */
  private async loadTexts(gid: string) {
    const known = this.texts.get(gid);
    if (known && known !== 'failed') return;
    const file = this.data.games[gid]?.descriptions;
    this.texts.set(gid, file ? 'loading' : {});
    if (!file) return;
    try {
      const r = await fetch(`${this.dir}descriptions/${file}`);
      if (!r.ok) throw new Error(String(r.status));
      this.texts.set(gid, await r.json());
    } catch {
      this.texts.set(gid, 'failed');
    }
    this.showScenario();
  }

  /** Bring the scenario rows in line with `scen` in place, so the clicked row keeps the focus. */
  private showScenario() {
    for (const btn of this.el.panel.querySelectorAll<HTMLElement>('[data-scen]')) {
      const key = btn.dataset.scen!;
      btn.setAttribute('aria-expanded', String(key === this.scen));
      btn.parentElement!.querySelector('.bm-scen__text')?.remove();
      btn.insertAdjacentHTML('afterend', this.scenarioText(key));
    }
  }

  /** The description under a scenario row; empty unless that scenario is the open one. */
  private scenarioText(key: string) {
    if (key !== this.scen) return '';
    const cut = key.lastIndexOf('|');
    const texts = this.texts.get(key.slice(0, cut));
    const note = (s: string) => `<p class="bm-scen__text bm-fine">${s}</p>`;
    if (!texts || texts === 'loading') return note('Loading the description…');
    if (texts === 'failed') return note('The description could not be loaded.');
    const text = texts[key.slice(cut + 1)];
    return text ? `<p class="bm-scen__text">${esc(text)}</p>` : note('This scenario has no description.');
  }

  private renderPanel() {
    const { panel } = this.el;
    const b = this.sel ? this.byId.get(this.sel) : null;
    if (!b) {
      panel.innerHTML = `<div class="bm-empty"><h2 class="bm-h">No battle selected</h2>
        <p>Pick a pin on the map, a tick on the timeline or a search result to see which scenarios of which games are set there.</p>
        <p class="bm-fine">Only scenarios whose battle could be identified are shown. Hypothetical battles have a hollow pin.</p>
        <h2 class="bm-h">Pins</h2>
        <p class="bm-fine">The icon is the game series with the most scenarios there, the colour is the war.</p>
        <ul class="bm-legend">${SERIES_ORDER.filter((s) => SERIES_ICONS[s]).map((s) => `<li>${seriesIcon(s)}${esc(s)}</li>`).join('')}</ul></div>`;
      return;
    }
    const war = this.wars.get(b.war)!;
    const phase = phasePath(war, b.phase).map((p) => p.name).join(', ');
    const near = this.battles.filter((o) => o.id !== b.id && Math.abs(o.lat - b.lat) < 0.15 && Math.abs(o.lon - b.lon) < 0.15);
    const filtered = this.games.size ? b.games.filter((g) => this.games.has(g[0])) : b.games;
    const others = b.games.length - filtered.length;
    const games = filtered.map(([gid, rows]) => {
      const g = this.data.games[gid];
      const open = this.expanded.has(`${b.id}|${gid}`);
      const shown = open ? rows : rows.slice(0, PAGE);
      return `<section class="bm-game">
        <div class="bm-game__head"><h3>${esc(g?.title ?? gid)}</h3><span class="bm-fine">${seriesIcon(g?.series)}${esc(g?.series ?? '')} · ${rows.length} scen.</span></div>
        <ul class="bm-scen">${shown.map((r) => {
          const key = `${gid}|${r[0]}`;
          return `<li><button type="button" class="bm-scen__row" data-scen="${esc(key)}" aria-expanded="${key === this.scen}"><span class="bm-scen__title">${esc(r[1])}</span>
          <span class="bm-fine">${[fmtDay(r[2]), r[3], r[4] == null ? '' : `${r[4]} turns`].filter(Boolean).map(esc).join(' · ')}</span></button>${this.scenarioText(key)}</li>`;
        }).join('')}</ul>
        ${rows.length > shown.length ? `<button type="button" class="bm-link" data-more="${esc(`${b.id}|${gid}`)}">Show all ${rows.length}</button>` : ''}
      </section>`;
    }).join('');
    // Wikipedia: the battle's own article first, then the campaign / war it was part of
    const wiki = (b.wikipedia ?? []).filter((u) => u.startsWith('https://en.wikipedia.org/wiki/'));
    const wikiTitle = (u: string) => {
      try { return decodeURIComponent(u.slice(30)).replace(/_/g, ' '); } catch { return u.slice(30).replace(/_/g, ' '); }
    };
    const wikiHtml = wiki.length
      ? `<div class="bm-wiki"><span class="bm-fine">Wikipedia</span>${wiki.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(wikiTitle(u))}</a>`).join('')}</div>`
      : '';
    panel.innerHTML = `
      <div class="bm-sel">
        <button type="button" class="bm-close" data-close aria-label="Close">×</button>
        <p class="bm-sel__war"><span class="bm-dot" style="--war:${war.color}"></span>${esc(war.name)}${phase ? `: ${esc(phase)}` : ''} · ${fmtRange(b.start, b.end)}</p>
        <h2 class="bm-sel__name">${esc(b.name)}</h2>
        <p class="bm-sel__place">${esc(b.place)}${b.hypothetical ? ' · <em>hypothetical</em>' : ''}${b.naval ? ' · at sea' : ''}</p>
        <div class="bm-stats"><div><b>${b.games.length}</b><span>${b.games.length === 1 ? 'game' : 'games'}</span></div><div><b>${b.n}</b><span>scenarios</span></div></div>
        ${wikiHtml}
      </div>
      ${near.length ? `<div class="bm-near"><p class="bm-fine">Same ground, another time</p>${near.map((o) => `<button type="button" data-battle="${o.id}">${esc(o.name)} ${o.year}</button>`).join('')}</div>` : ''}
      ${games ? '<p class="bm-fine">Pick a scenario to read its description.</p>' : ''}
      ${games}
      ${others ? `<p class="bm-fine">Also in ${others} more ${others === 1 ? 'game' : 'games'} outside your game filter.</p>` : ''}
      <p class="bm-note">Browse only. The free <a href="/picker/">WDS Scenario Picker</a> finds and launches these scenarios in the games you own.</p>`;
  }
}
