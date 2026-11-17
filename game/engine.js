/* Independent, local five-player draft. No network or browser dependencies. */
(function (root) {
  'use strict';
  const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'];
  const statKeys = ['PPG', 'RPG', 'APG', 'SPG', 'BPG'];
  const strength = p => p.stats[0] * .85 + p.stats[1] * .9 + p.stats[2] * 1.15 + p.stats[3] * 3 + p.stats[4] * 3.5;
  class Engine {
    constructor(data, random = Math.random) {
      this.data = data;
      this.random = random;
      this.byId = new Map(data.players.map(p => [p.id, p]));
      this.pools = new Map();
      data.players.forEach(p => {
        const key = p.team + ':' + p.era;
        if (!this.pools.has(key)) this.pools.set(key, []);
        this.pools.get(key).push(p);
      });
      this.reset();
    }
    reset() {
      this.state = {screen: 'menu', mode: null, roster: {}, selected: null, moveFrom: null, round: 1, team: '', era: 0, skips: {team: 2, era: 2}, result: null};
    }
    start(mode) {
      if (!['classic', 'hoopiq'].includes(mode)) return false;
      this.reset();
      Object.assign(this.state, {screen: 'draft', mode});
      this.roll();
      return true;
    }
    openSlots() { return SLOTS.filter(s => !this.state.roster[s]); }
    available(player) {
      return !Object.values(this.state.roster).some(p => p.name === player.name) && this.openSlots().some(s => player.positions.includes(s));
    }
    combinations() {
      return [...this.pools.entries()].filter(([, players]) => players.some(p => this.available(p))).map(([key]) => {
        const [team, era] = key.split(':');
        return {team, era: Number(era)};
      });
    }
    pick(items) { return items[Math.min(items.length - 1, Math.floor(this.random() * items.length))]; }
    roll(kind) {
      if (this.state.screen !== 'draft') return false;
      let options = this.combinations();
      if (kind) {
        if (!this.state.skips[kind]) return false;
        options = options.filter(p => kind === 'team' ? p.era === this.state.era && p.team !== this.state.team : p.team === this.state.team && p.era !== this.state.era);
      }
      if (!options.length) return false;
      const chosen = this.pick(options);
      if (kind) this.state.skips[kind]--;
      Object.assign(this.state, chosen, {selected: null, moveFrom: null});
      return true;
    }
    canRespin(kind) {
      return this.state.screen === 'draft' && this.state.skips[kind] > 0 && this.combinations().some(p => kind === 'team' ? p.era === this.state.era && p.team !== this.state.team : p.team === this.state.team && p.era !== this.state.era);
    }
    candidates(query = '', filter = 'ALL', sort = 0) {
      const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const q = normalize(query.trim());
      return (this.pools.get(this.state.team + ':' + this.state.era) || [])
        .filter(p => !Object.values(this.state.roster).some(t => t.name === p.name))
        .filter(p => !q || normalize(p.name).includes(q))
        .filter(p => filter === 'ALL' || p.positions.some(s => filter === 'G' ? ['PG', 'SG'].includes(s) : filter === 'F' ? ['SF', 'PF'].includes(s) : s === 'C'))
        .sort((a, b) => this.state.mode === 'hoopiq' ? a.name.localeCompare(b.name) : b.stats[sort] - a.stats[sort] || a.name.localeCompare(b.name));
    }
    select(id) {
      if (this.state.screen !== 'draft') return false;
      const p = this.byId.get(id);
      if (!p || p.team !== this.state.team || p.era !== this.state.era || !this.available(p)) return false;
      this.state.selected = this.state.selected === id ? null : id;
      this.state.moveFrom = null;
      return true;
    }
    cancel() { this.state.selected = null; this.state.moveFrom = null; }
    place(slot) {
      if (!SLOTS.includes(slot) || this.state.screen !== 'draft') return false;
      const {selected, moveFrom, roster} = this.state;
      if (selected !== null) {
        const player = this.byId.get(selected);
        if (roster[slot] || !player.positions.includes(slot) || !this.available(player)) return false;
        roster[slot] = player;
        this.cancel();
        this.state.round = Object.keys(roster).length + 1;
        if (this.state.round > 5) {
          this.state.screen = 'result';
          this.state.result = this.simulate();
        } else this.roll();
        return true;
      }
      if (moveFrom) {
        if (moveFrom === slot) { this.cancel(); return true; }
        const moving = roster[moveFrom];
        const other = roster[slot];
        if (!moving.positions.includes(slot) || (other && !other.positions.includes(moveFrom))) return false;
        roster[slot] = moving;
        if (other) roster[moveFrom] = other;
        else delete roster[moveFrom];
        this.cancel();
        // Moving into an empty slot changes which positions remain open.
        // Keep a legal pick available even if the old draw no longer fits.
        if (!this.candidates().some(p => this.available(p))) this.roll();
        return true;
      }
      if (roster[slot]) { this.state.moveFrom = slot; return true; }
      return false;
    }
    simulate() {
      const players = SLOTS.map(s => this.state.roster[s]);
      if (players.some(p => !p)) return null;
      const totals = statKeys.map((_, i) => Math.round(players.reduce((n, p) => n + p.stats[i], 0) * 10) / 10);
      const power = players.reduce((n, p) => n + strength(p), 0);
      const probability = power >= 285 ? 1 : 1 / (1 + Math.exp(-(power - 160) / 30));
      // A roster has a repeatable season: reloading cannot reroll its result.
      let seed = 2166136261;
      players.map(p => p.id).join(':').split('').forEach(c => { seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0; });
      const random = () => { seed += 0x6D2B79F5; let t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const games = Array.from({length: 82}, () => random() < probability);
      const wins = games.filter(Boolean).length;
      const grade = wins === 82 ? 'S · UNDEFEATED' : wins >= 74 ? 'A+ · LEGENDARY' : wins >= 65 ? 'A · CONTENDER' : wins >= 55 ? 'B · PLAYOFF TEAM' : wins >= 41 ? 'C · SOLID' : 'D · KEEP BUILDING';
      return {wins, losses: 82 - wins, games, totals, grade, power};
    }
  }
  const api = {Engine, SLOTS, statKeys, strength};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NBA82 = api;
})(typeof window === 'undefined' ? globalThis : window);
