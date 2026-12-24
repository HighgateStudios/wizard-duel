// All on-screen text and menus. Plain DOM over the canvas.
import type { GameEvent } from '../sim/events';
import { SPELLS, WIN_SCORE, type Game, type Kind, type WizardState } from '../sim/game';

const ICONS: Record<string, string> = {
  bolt: `<svg viewBox="0 0 48 48"><rect width="48" height="48" fill="#123a86"/><path d="M40 8C22 12 12 20 9 31c-1 6 3 10 8 9 11-3 19-13 23-32z" fill="#4fc0ff"/><path d="M34 14c-10 4-16 10-18 17-1 4 2 5 5 3 7-4 11-11 13-20z" fill="#d6f4ff"/></svg>`,
  wave: `<svg viewBox="0 0 48 48"><rect width="48" height="48" fill="#0f3270"/><path d="M4 42C6 22 16 8 30 8c9 0 14 6 13 13-1-4-5-6-9-5 5 2 7 7 5 11-3-5-9-6-12-2-4 5 1 12 9 17z" fill="#3f9fee"/><path d="M30 8c9 0 14 6 13 13-1-4-5-6-9-5-6-3-13-1-17 4 2-7 7-12 13-12z" fill="#e6f8ff"/></svg>`,
  fireball: `<svg viewBox="0 0 48 48"><rect width="48" height="48" fill="#5e1412"/><path d="M42 6C28 8 18 12 11 20c-7 8-5 19 4 21 9 3 18-3 20-12-3 2-6 2-7 0 6-5 11-13 14-23z" fill="#ff7a26"/><circle cx="18" cy="30" r="8" fill="#ffd65a"/><circle cx="17" cy="31" r="4" fill="#fff6d0"/></svg>`,
  flame: `<svg viewBox="0 0 48 48"><rect width="48" height="48" fill="#4a0f10"/><path d="M24 4c2 9 13 14 13 26 0 9-6 14-13 14S11 39 11 30c0-6 4-9 5-14 4 2 5 5 5 8 4-5 5-12 3-20z" fill="#ff6a1e"/><path d="M25 22c1 5 6 7 6 13 0 4-3 7-7 7s-7-3-7-7c0-5 6-7 8-13z" fill="#ffdc6a"/></svg>`,
};
const NAMES = { bolt: 'Water bolt', wave: 'Tidal wave', fireball: 'Fireball', flame: 'Flame stream' };
const KEYS = `<span><kbd>W A S D</kbd>move</span><span><kbd>Shift</kbd>sprint</span><span><kbd>Space</kbd>jump</span><span><kbd>Left click</kbd>main spell</span><span><kbd>Right click</kbd>second spell</span><span><kbd>P</kbd>pixel mode</span><span><kbd>M</kbd>sound</span><span><kbd>- +</kbd>mouse speed</span><span><kbd>F3</kbd>stats</span><span><kbd>Esc</kbd>pause</span>`;

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private note = false; private toastT = 0; private hitT = 0; private bigT = 0; private arrowT = 0; private last = '';
  onPick: (k: Kind) => void = () => {};
  onResume: () => void = () => {};
  onQuit: () => void = () => {};
  onInvite: (k: Kind) => void = () => {};

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="load" data-e="load">Raising the village…</div>
      <div data-e="game" class="hide">
        <div class="arrow" data-e="arrow"></div>
        <div class="cross" data-e="cross"><svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M15 3v6M15 21v6M3 15h6M21 15h6"/><circle cx="15" cy="15" r="1.4" fill="#fff" stroke="none"/></svg></div>
        <div class="speed" data-e="speed"></div>
        <div class="score"><span class="b" data-e="sb">0</span><small>first to ${WIN_SCORE}<br><span data-e="vs"></span></small><span class="r" data-e="sr">0</span></div>
        <div class="plate l" data-e="hpp"><div class="num" data-e="hp">100</div><div><div class="lab">Health</div><div class="bar"><i data-e="hpb" style="background:#d8402f"></i></div></div></div>
        <div class="plate r"><div class="num" data-e="mp">100</div><div><div class="lab">Mana</div><div class="bar"><i data-e="mpb"></i></div></div></div>
        <div class="spells"><div class="spell" data-e="s1"></div><div class="spell" data-e="s2"></div></div>
        <div class="feed" data-e="feed"></div>
        <div class="big" data-e="big"></div>
      </div>
      <div class="toast" data-e="toast"></div>
      <div class="stats hide" data-e="stats"></div>
      <div class="menu hide" data-e="menu">
        <header><h1><span class="b">Wizard</span> <span class="r">Duel</span></h1><p>Two wizards. One village. It will not survive.</p></header>
        <div class="pick b" data-e="pb"><h2>Blue wizard</h2><p>Fast water bolts, and a tidal wave that knocks enemies flying. Puts out fires.</p><div class="do"><button>Play water</button><button class="alt" data-e="ib">Invite a friend</button></div></div>
        <div class="pick r" data-e="pr"><h2>Red wizard</h2><p>Fireballs with splash damage, and a flame stream that sets the village alight.</p><div class="do"><button>Play fire</button><button class="alt" data-e="ir">Invite a friend</button></div></div>
        <div class="keys">${KEYS}</div>
      </div>
      <div class="pause hide" data-e="pause"><h2>Paused</h2><p>Click to return to the duel</p><div class="keys">${KEYS}</div><button data-e="quit">Choose another wizard</button></div>
      <div class="pause panel hide" data-e="panel" role="dialog"><h2 data-e="pt"></h2><p data-e="pp"></p>
        <div class="link" data-e="pl"><input readonly aria-label="Invite link" data-e="url"><button data-e="copy">Copy link</button></div>
        <p class="note" data-e="pn"></p><button class="go" data-e="go"></button><button data-e="no"></button></div>
      <div class="notice hide" data-e="notice" role="status"><div><b data-e="nt"></b> <span data-e="nx"></span></div><button data-e="nb">Hide</button></div>`;
    root.querySelectorAll<HTMLElement>('[data-e]').forEach((e) => (this.el[e.dataset.e!] = e));
    this.el.pb.onclick = () => this.onPick('blue');
    this.el.pr.onclick = () => this.onPick('red');
    this.el.ib.onclick = (e) => { e.stopPropagation(); this.onInvite('blue'); };
    this.el.ir.onclick = (e) => { e.stopPropagation(); this.onInvite('red'); };
    this.el.copy.onclick = () => { // the modern clipboard is not available over plain http
      (this.el.url as HTMLInputElement).select();
      this.el.copy.textContent = document.execCommand('copy') ? 'Copied' : 'Press Ctrl+C';
    };
    this.el.pause.onclick = () => this.onResume();
    this.el.nb.onclick = () => this.notice(null);
    new ResizeObserver(() => root.style.setProperty('--notice', `${this.el.notice.offsetHeight}px`)).observe(this.el.notice);
    this.el.quit.onclick = (e) => { e.stopPropagation(); this.onQuit(); };
  }

  screen(s: 'load' | 'menu' | 'game' | 'pause' | 'none') {
    this.el.load.classList.toggle('hide', s !== 'load');
    this.el.menu.classList.toggle('hide', s !== 'menu');
    this.el.game.classList.toggle('hide', s !== 'game' && s !== 'pause');
    this.el.pause.classList.toggle('hide', s !== 'pause');
    this.place();
  }
  /** Advice that stays at the top of every menu until it is hidden. Never shown over the game itself. */
  notice(o: { title: string; text: string } | null) { this.note = !!o; if (o) { this.el.nt.textContent = o.title + '.'; this.el.nx.textContent = o.text; } this.place(); }
  private place() { const on = (k: string) => !this.el[k].classList.contains('hide'); this.el.notice.classList.toggle('hide', !this.note || !(on('menu') || on('pause') || on('panel'))); }
  /** A message over everything, with up to two answers and an invite link. Null closes it. */
  panel(o: { title: string; text?: string; link?: string; note?: string; go?: string; onGo?: () => void; no?: string; onNo?: () => void } | null) {
    const E = this.el;
    E.panel.classList.toggle('hide', !o);
    this.place();
    if (!o) return;
    E.pt.textContent = o.title;
    for (const [k, v] of [['pp', o.text], ['pn', o.note], ['go', o.go], ['no', o.no]] as const) { E[k].textContent = v ?? ''; E[k].classList.toggle('hide', !v); }
    E.pl.classList.toggle('hide', !o.link); (E.url as HTMLInputElement).value = o.link ?? ''; E.copy.textContent = 'Copy link';
    E.go.onclick = () => o.onGo?.(); E.no.onclick = () => o.onNo?.();
  }
  versus(t: string) { this.el.vs.textContent = t; }
  loading(t: string) { this.el.load.textContent = t; }
  setKind(k: Kind) {
    const [a, b] = k === 'blue' ? (['bolt', 'wave'] as const) : (['fireball', 'flame'] as const);
    this.el.s1.innerHTML = ICONS[a] + '<b></b>'; this.el.s1.title = NAMES[a];
    this.el.s2.innerHTML = ICONS[b] + `<b></b>${k === 'blue' ? `<em>${SPELLS.wave.mana}</em>` : ''}`; this.el.s2.title = NAMES[b];
    this.el.mpb.style.background = k === 'blue' ? '#3a9cf0' : '#f08a2a';
    this.el.sb.toggleAttribute('data-you', k === 'blue'); this.el.sr.toggleAttribute('data-you', k === 'red');
  }
  toast(t: string, s = 1.8) { this.el.toast.textContent = t; this.el.toast.style.opacity = '1'; this.toastT = s; }
  stats(t: string | null) { this.el.stats.classList.toggle('hide', t === null); if (t !== null) this.el.stats.textContent = t; }
  private big(t: string, sub: string, s: number) { this.el.big.innerHTML = ''; this.el.big.append(t); const m = document.createElement('small'); m.textContent = sub; this.el.big.append(m); this.bigT = s; }

  event(e: GameEvent, me: number, game: Game) {
    const w = game.wizards[me], who = (i: number) => (game.wizards[i].kind === 'blue' ? 'Blue wizard' : 'Red wizard');
    if (e.t === 'hurt' && e.who !== me && e.by === me) { this.hitT = 0.12; }
    if (e.t === 'hurt' && e.who === me && e.by !== me && (e.kind !== 'burn' && e.kind !== 'debris')) {
      const f = game.wizards[e.by], a = Math.atan2(-(f.pos.x - w.pos.x), -(f.pos.z - w.pos.z)) - w.yaw;
      this.el.arrow.style.transform = `rotate(${-a}rad)`; this.arrowT = 0.9;
    }
    if (e.t === 'empty' && e.who === me) this.toast('Not enough mana', 0.9);
    if (e.t === 'die') {
      const how = { burn: 'burned', debris: 'flattened', bolt: 'soaked', wave: 'washed away', fireball: 'blasted', flame: 'roasted' }[e.kind];
      const d = document.createElement('div');
      d.textContent = e.by === e.who ? `${who(e.who)} took their own life` : `${who(e.by)} ${how} ${who(e.who)}`;
      if (e.by === e.who) d.textContent = `${who(e.who)} ${how} themselves`;
      this.el.feed.append(d);
      setTimeout(() => d.remove(), 5200);
      if (e.who === me) this.big(`You were ${how}`, 'Back in a moment', 2.8); else if (e.by === me) this.big(`Enemy ${how}`, '', 1.4);
    }
    if (e.t === 'match') this.big(e.winner === me ? 'Victory' : 'Defeat', 'The village rebuilds itself for the next duel', 7);
    if (e.t === 'reset') this.bigT = 0;
  }

  update(dt: number, w: WizardState, g: Game) {
    const E = this.el, hp = Math.ceil(w.hp), mp = Math.floor(w.mana), sp = Math.hypot(w.vel.x, w.vel.z);
    const cd1 = w.cool1 / (w.kind === 'blue' ? SPELLS.bolt.cool : SPELLS.fireball.cool), cd2 = w.kind === 'blue' ? w.cool2 / SPELLS.wave.cool : 0, no2 = w.kind === 'blue' ? w.mana < SPELLS.wave.mana : w.mana < 12 && !w.flaming;
    const key = [hp, mp, sp.toFixed(1), cd1.toFixed(2), cd2.toFixed(2), no2, g.wizards.map((k) => k.score + k.kind).join()].join('|');
    if (key !== this.last) {
      this.last = key;
      E.hp.textContent = String(hp); E.hpb.style.transform = `scaleX(${w.hp / 100})`; E.hpp.classList.toggle('low', hp <= 25 && w.alive);
      E.mp.textContent = String(mp); E.mpb.style.transform = `scaleX(${w.mana / 100})`;
      E.speed.textContent = sp > 0.4 ? sp.toFixed(1) + ' m/s' : ''; E.speed.classList.toggle('fast', sp > 9.4);
      const b = g.wizards.find((k) => k.kind === 'blue')!, r = g.wizards.find((k) => k.kind === 'red')!;
      E.sb.textContent = String(b.score); E.sr.textContent = String(r.score);
      (E.s1.querySelector('b') as HTMLElement).style.height = `${cd1 * 100}%`; (E.s2.querySelector('b') as HTMLElement).style.height = `${cd2 * 100}%`;
      E.s2.classList.toggle('no', no2);
    }
    this.hitT -= dt; E.cross.classList.toggle('hit', this.hitT > 0);
    this.arrowT = Math.max(0, this.arrowT - dt); E.arrow.style.opacity = String(Math.min(1, this.arrowT * 2));
    if (this.bigT > 0 && (this.bigT -= dt) <= 0) E.big.textContent = ''; else if (this.bigT <= 0 && E.big.textContent) E.big.textContent = '';
    this.tick(dt);
  }
  tick(dt: number) { if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.el.toast.style.opacity = '0'; }
}
