(function () {
  'use strict';
  const API = window.NBA82;
  const C = {ink: '#f3f6fb', muted: '#9da9bc', blue: '#69bff2', orange: '#ff8912', purple: '#a938ef', line: '#344663'};
  API.mount = function ({mount, status, mode}) {
    const engine = new API.Engine(window.NBA82_DATA);
    const root = document.createElement('div');
    root.className = 'nba82-root';
    root.id = 'local82Game';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', '82-0 local basketball draft game');
    const canvas = document.createElement('canvas');
    canvas.className = 'nba82-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const controls = document.createElement('div');
    controls.className = 'nba82-controls';
    const search = document.createElement('input');
    search.className = 'nba82-native';
    search.type = 'search';
    search.placeholder = 'Search players…';
    search.setAttribute('aria-label', 'Search the current player pool');
    search.autocomplete = 'off';
    const sort = document.createElement('select');
    sort.className = 'nba82-native';
    sort.setAttribute('aria-label', 'Sort players by statistic');
    API.statKeys.forEach((label, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = label + ' ↓'; sort.appendChild(o); });
    const summary = document.createElement('p');
    summary.className = 'nba82-sr';
    root.append(canvas, controls, search, sort, summary);
    mount.appendChild(root);
    const ctx = canvas.getContext('2d');
    if (!ctx) { root.remove(); throw new Error('Canvas is unavailable in this browser'); }
    const hits = new Map();
    let W = 0, H = 0, filter = 'ALL', scroll = 0, list = null, busy = false, spinTimer = null, modal = false, listMax = 0;
    let used = new Set();
    let pointerStart = null, suppressClick = false;
    let message = 'Choose a mode to start your draft.';
    const eraLabel = era => String(era).slice(2) + "'s";
    const modeLabel = () => engine.state.mode === 'hoopiq' ? 'HOOP IQ' : 'CLASSIC';
    const announce = text => { message = text; status.textContent = text; };
    const bestKey = mode => 'nba82-local-best-' + mode;
    function best(mode) { try { return Number(localStorage.getItem(bestKey(mode))) || 0; } catch (_) { return 0; } }
    function saveBest() { try { const n = engine.state.result.wins; if (n > best(engine.state.mode)) localStorage.setItem(bestKey(engine.state.mode), String(n)); } catch (_) {} }
    function text(value, x, y, size = 13, color = C.ink, align = 'left', bold = false, italic = false) {
      ctx.font = `${italic ? 'italic ' : ''}${bold ? '800' : '400'} ${size}px Arial,Helvetica,sans-serif`;
      ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(String(value), x, y);
    }
    function trim(value, maxWidth, size = 12, bold = false) {
      ctx.font = `${bold ? '800' : '400'} ${size}px Arial,Helvetica,sans-serif`;
      let s = String(value);
      if (ctx.measureText(s).width <= maxWidth) return s;
      while (s.length && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
      return s + '…';
    }
    function path(x, y, w, h, r = 9) { ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); }
    function box(x, y, w, h, fill, stroke, r = 9) {
      path(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.lineWidth = 1; ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    function gradient(x, y, h, top, bottom) { const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, top); g.addColorStop(1, bottom); return g; }
    function action(id, label, x, y, w, h, fn, disabled = false) {
      used.add(id);
      let b = hits.get(id);
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'nba82-hit'; controls.appendChild(b); hits.set(id, b); }
      b.setAttribute('aria-label', label); b.title = label; b.disabled = disabled;
      Object.assign(b.style, {left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px'});
      b.onclick = event => { if (suppressClick) { event.preventDefault(); return; } if (!disabled) fn(); };
      return b;
    }
    function button(id, label, x, y, w, h, fn, kind = 'orange', disabled = false, accessibleLabel = label) {
      const colors = kind === 'purple' ? ['#bf5aff', '#7413bd', '#d9a1ff'] : kind === 'dark' ? ['#25334b', '#0c1627', '#566c8c'] : ['#ffad33', '#f16a00', '#ffd984'];
      ctx.save(); ctx.globalAlpha = disabled ? .32 : 1;
      box(x, y, w, h, gradient(x, y, h, colors[0], colors[1]), colors[2], 7);
      box(x + 2, y + 2, w - 4, h - 4, '#00000000', '#ffffff20', 5);
      text(label, x + w / 2, y + h / 2, h < 32 ? 11 : 13, '#fff', 'center', true);
      ctx.restore(); action(id, accessibleLabel, x, y, w, h, fn, disabled || busy);
    }
    function native(el, x, y, w, h) { Object.assign(el.style, {left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px'}); el.hidden = false; }
    function background() {
      ctx.fillStyle = gradient(0, 0, H, '#091326', '#030a13'); ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W * .5, H * .42, 5, W * .5, H * .42, W * .7);
      g.addColorStop(0, '#6176941c'); g.addColorStop(1, '#07101a00'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.strokeStyle = '#e4edf315'; ctx.lineWidth = 1;
      for (let i = 0; i < 11; i++) { const y = H * .70 + (i / 10) ** 1.7 * H * .3; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      for (let i = -5; i <= 5; i++) { ctx.beginPath(); ctx.moveTo(W * .5 + i * W * .07, H * .68); ctx.lineTo(W * .5 + i * W * .29, H); ctx.stroke(); }
      ctx.restore();
    }
    function start(mode) {
      modal = false; engine.start(mode); filter = 'ALL'; search.value = ''; sort.value = '0'; scroll = 0;
      announce('Round 1 of 5. Select a player, then choose a highlighted position.'); draw();
    }
    function menu() {
      const small = W < 500;
      text('Can you go', W / 2 - (small ? 35 : 47), H * .14, small ? 28 : 41, '#fff', 'center', true, true);
      text('82-0?', W / 2 + (small ? 90 : 131), H * .14, small ? 29 : 42, C.orange, 'center', true, true);
      text('Build your all-time starting five.', W / 2, H * .14 + 35, small ? 12 : 14, '#b1bccb', 'center');
      text('CHOOSE YOUR MODE', W / 2, H * .14 + 65, 10, C.orange, 'center', true);
      const cardW = Math.min(254, (W - 42) / 2), gap = 16;
      const cardH = Math.min(274, H * .54), top = H * .33;
      const x0 = (W - cardW * 2 - gap) / 2;
      [['classic', 'CLASSIC', 'Build your all-time roster', '100'], ['hoopiq', 'HOOP IQ', 'Draft without the numbers', '🧠']].forEach(([mode, name, desc, icon], i) => {
        const x = x0 + i * (cardW + gap);
        box(x, top, cardW, cardH, gradient(x, top, cardH, '#ffffff0f', '#ffffff04'), '#ffffff55', 13);
        if (mode === 'classic') text(icon, x + cardW / 2, top + cardH * .25, small ? 48 : 65, '#ff4c36', 'center', true, true);
        else {
          ctx.save();
          const bx = x + cardW / 2, by = top + cardH * .25, scale = small ? .72 : 1;
          ctx.translate(bx, by); ctx.scale(scale, scale);
          ctx.fillStyle = '#ff999b'; ctx.strokeStyle = '#d96674'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(0, -33); ctx.bezierCurveTo(-22, -44, -46, -21, -42, 5); ctx.bezierCurveTo(-54, 26, -25, 46, -5, 28); ctx.bezierCurveTo(4, 42, 33, 39, 37, 20); ctx.bezierCurveTo(57, 7, 35, -40, 12, -34); ctx.quadraticCurveTo(5, -37, 0, -33); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, -30); ctx.bezierCurveTo(-7, -8, 8, 0, -3, 28); ctx.moveTo(-20, -21); ctx.bezierCurveTo(-35, -17, -13, 2, -28, 10); ctx.moveTo(16, -22); ctx.bezierCurveTo(4, -13, 31, -2, 17, 6); ctx.moveTo(3, 11); ctx.bezierCurveTo(21, 7, 13, 26, 29, 24); ctx.moveTo(-35, 20); ctx.quadraticCurveTo(-13, 13, -12, 28); ctx.stroke();
          ctx.restore();
        }
        if (mode === 'classic') { ctx.strokeStyle = '#ff4c36'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + cardW * .32, top + cardH * .39); ctx.lineTo(x + cardW * .69, top + cardH * .36); ctx.stroke(); }
        text(name, x + cardW / 2, top + cardH * .56, small ? 20 : 26, '#fff', 'center', true);
        text(small ? (i ? 'Know your players.' : 'See every statistic.') : desc, x + cardW / 2, top + cardH * .67, small ? 10 : 12, '#b8c1ce', 'center');
        button('start-' + mode, 'PLAY', x + 13, top + cardH - 49, cardW - 26, 35, () => start(mode), 'orange', false, mode === 'classic' ? 'Play Classic' : 'Play HoopIQ');
        const record = best(mode);
        if (record) text('BEST ' + record + '–' + (82 - record), x + cardW / 2, top + cardH + 18, 10, C.muted, 'center');
      });
      action('howto', 'How to play', W / 2 - 80, H - 31, 160, 24, () => { modal = true; draw(); });
      text('HOW TO PLAY  ⓘ', W / 2, H - 19, 11, C.muted, 'center', true);
      summary.textContent = 'Choose Classic to draft with statistics or Hoop IQ to draft with hidden statistics.';
    }
    function spinner(x, y, w, label, value, purple) {
      const color = purple ? '#b84cff' : '#ff9c20';
      box(x, y, w, 53, gradient(x, y, 53, color, purple ? '#501074' : '#894411'), purple ? '#de9dff' : '#ffd687', 11);
      text(label, x + w / 2, y + 9, 9, '#181423', 'center', true);
      box(x + 6, y + 17, w - 12, 31, gradient(x, y + 17, 31, '#080d17', '#354053'), '#778290', 5);
      ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 5;
      text(busy ? '···' : value, x + w / 2, y + 33, 23, '#e6e9eb', 'center', true); ctx.restore();
      [9, w - 13].forEach(dx => box(x + dx, y + 18, 4, 29, gradient(x, y, 29, '#bfc3c8', '#303849'), null, 2));
    }
    function respin(kind) {
      if (busy || !engine.canRespin(kind)) return;
      busy = true; announce('Spinning ' + kind + '…'); draw();
      spinTimer = setTimeout(() => {
        engine.roll(kind); busy = false; spinTimer = null; scroll = 0; search.value = ''; filter = 'ALL';
        announce('New pool: ' + engine.state.team + ', ' + eraLabel(engine.state.era) + '. Select a player.'); draw();
      }, 280);
    }
    function header() {
      button('menu', '‹ MODES', 10, 9, 70, 23, () => { modal = 'leave'; draw(); }, 'dark');
      text('ROUND ' + engine.state.round + ' / 5 · ' + modeLabel(), W / 2, 16, W < 400 ? 11 : 13, '#fff', 'center', true);
      for (let i = 0; i < 5; i++) box(W / 2 - 47 + i * 20, 29, 15, 3, i < engine.state.round ? C.orange : '#243042', null, 2);
      action('draft-help', 'How to play', W - 41, 8, 30, 25, () => { modal = true; draw(); }); text('ⓘ', W - 26, 20, 18, C.muted, 'center');
      const sw = Math.min(188, (W - 62) / 2), sx = (W - 2 * sw - 14) / 2;
      spinner(sx, 42, sw, 'TEAM', engine.state.team, false); spinner(sx + sw + 14, 42, sw, 'ERA', eraLabel(engine.state.era), true);
      button('team-respin', '↻ TEAM · ' + engine.state.skips.team + ' LEFT', sx + 9, 101, sw - 18, 26, () => respin('team'), 'orange', !engine.canRespin('team'));
      button('era-respin', '↻ ERA · ' + engine.state.skips.era + ' LEFT', sx + sw + 23, 101, sw - 18, 26, () => respin('era'), 'purple', !engine.canRespin('era'));
    }
    function court(x, y, w, h) {
      box(x, y, w, h, gradient(x, y, h, '#08111d', '#122035'), '#25364f', 7);
      text('YOUR STARTING FIVE', x + 12, y + 15, 9, '#95a6be', 'left', true);
      ctx.save(); ctx.beginPath(); ctx.rect(x + 1, y + 27, w - 2, h - 28); ctx.clip();
      ctx.strokeStyle = '#b5c7d43f'; ctx.lineWidth = 1;
      const cx = x + w / 2;
      ctx.strokeRect(x + 8, y + 41, w - 16, h - 55);
      ctx.strokeRect(cx - w * .2, y + 41, w * .4, h * .39);
      ctx.beginPath(); ctx.ellipse(cx, y + h * .46, w * .20, h * .075, 0, 0, Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, y + 50, w * .43, h * .51, 0, 0, Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, y + h - 15, w * .22, h * .10, 0, Math.PI, Math.PI * 2); ctx.stroke();
      box(cx - 22, y + 32, 44, 19, '#182738', '#70808d', 1);
      ctx.strokeStyle = '#e1e5e2'; ctx.strokeRect(cx - 10, y + 37, 20, 12);
      ctx.strokeStyle = '#ef7717'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, y + 53, 9, 3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#c7cfda70'; ctx.lineWidth = 1; for (let i = -2; i < 3; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 3, y + 54); ctx.lineTo(cx + i * 2, y + 65); ctx.stroke(); }
      ctx.restore();
      const small = h < 215, shirtH = Math.min(small ? 39 : 59, h * .22), shirtW = shirtH * .76;
      const places = small ? {C: [.33, .24], PF: [.68, .24], SF: [.12, .59], SG: [.88, .59], PG: [.50, .82]} : {C: [.32, .28], PF: [.70, .28], SF: [.20, .58], SG: [.81, .58], PG: [.50, .80]};
      API.SLOTS.forEach(slot => {
        const [rx, ry] = places[slot], px = x + w * rx, py = y + 24 + (h - 40) * ry;
        const player = engine.state.roster[slot];
        const selected = engine.byId.get(engine.state.selected);
        const moving = engine.state.moveFrom && engine.state.roster[engine.state.moveFrom];
        const lit = selected ? !player && selected.positions.includes(slot) : moving ? moving.positions.includes(slot) && (!player || player.positions.includes(engine.state.moveFrom)) : false;
        const focused = engine.state.moveFrom === slot;
        ctx.save(); ctx.translate(px - shirtW / 2, py - shirtH / 2);
        if (lit || focused) { ctx.shadowColor = lit ? '#ff9d16' : C.blue; ctx.shadowBlur = 19; }
        ctx.beginPath(); ctx.moveTo(shirtW * .27, 0); ctx.quadraticCurveTo(shirtW / 2, shirtH * .2, shirtW * .73, 0); ctx.lineTo(shirtW, shirtH * .13); ctx.lineTo(shirtW * .86, shirtH * .34); ctx.lineTo(shirtW * .84, shirtH); ctx.quadraticCurveTo(shirtW / 2, shirtH * 1.05, shirtW * .16, shirtH); ctx.lineTo(shirtW * .14, shirtH * .34); ctx.lineTo(0, shirtH * .13); ctx.closePath();
        ctx.fillStyle = gradient(0, 0, shirtH, lit ? '#ffbd45' : player ? '#326397' : '#44505d', lit ? '#a85405' : player ? '#16304e' : '#1a2532'); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = lit ? '#ffd88c' : focused ? '#91d5ff' : '#758498'; ctx.stroke();
        text(player ? player.name.split(' ').map(s => s[0]).slice(0, 2).join('') : '+', shirtW / 2, shirtH * .52, small ? 16 : 21, lit ? '#fff7d3' : '#dfe7f2', 'center', true);
        ctx.restore();
        const surname = player && (player.name.split(' ').slice(1).join(' ') || player.name);
        text(small && player ? slot + ' · ' + trim(surname, w * .21, 8, true) : slot, px, py + shirtH / 2 + 10, small && player ? 8 : 10, lit ? '#ffd085' : '#e2ebf6', 'center', true);
        if (player && !small) text(trim(surname, w * .31, 10, true), px, py + shirtH / 2 + 23, 10, '#bbcde1', 'center', true);
        const label = selected ? 'Place ' + selected.name + ' at ' + slot : player ? slot + ': ' + player.name + '. Select to move.' : slot + ', empty position';
        const disabled = busy || (selected ? !lit : moving ? !lit && !focused : !player);
        action('slot-' + slot, label, px - Math.max(shirtW, 52) / 2, py - shirtH / 2 - 5, Math.max(shirtW, 52), shirtH + (player ? 32 : 23), () => place(slot), disabled);
      });
    }
    function choose(id) {
      if (!engine.select(id)) { announce('That player has no compatible open position. Choose another player.'); return; }
      const player = engine.byId.get(engine.state.selected);
      announce(player ? player.name + ' selected. Choose ' + engine.openSlots().filter(s => player.positions.includes(s)).join(' or ') + ' on the court.' : 'Selection cleared.'); draw();
    }
    function place(slot) {
      const before = Object.keys(engine.state.roster).length;
      const oldPool = engine.state.team + ':' + engine.state.era;
      if (!engine.place(slot)) { announce('That position is unavailable for this player. Choose a highlighted jersey.'); return; }
      if (engine.state.screen === 'result') { saveBest(); announce('Season complete: ' + engine.state.result.wins + ' wins, ' + engine.state.result.losses + ' losses.'); }
      else if (Object.keys(engine.state.roster).length > before) { search.value = ''; filter = 'ALL'; scroll = 0; announce('Round ' + engine.state.round + ' of 5. ' + engine.state.team + ', ' + eraLabel(engine.state.era) + '. Select your next player.'); }
      else {
        if (oldPool !== engine.state.team + ':' + engine.state.era) { search.value = ''; filter = 'ALL'; scroll = 0; }
        announce(engine.state.moveFrom ? 'Choose a compatible position to move or swap this player.' : 'Roster updated. Current pool: ' + engine.state.team + ', ' + eraLabel(engine.state.era) + '.');
      }
      draw();
    }
    function pool(x, y, w, h) {
      box(x, y, w, h, '#0b1426', '#34496e', 7);
      ctx.strokeStyle = '#6194d5'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 1, y + 10); ctx.lineTo(x + 12, y + 1); ctx.lineTo(x + w * .43, y + 1); ctx.lineTo(x + w * .46, y - 5); ctx.lineTo(x + w * .58, y - 5); ctx.lineTo(x + w * .61, y + 1); ctx.lineTo(x + w - 12, y + 1); ctx.lineTo(x + w - 1, y + 10); ctx.stroke();
      const players = engine.candidates(search.value, filter, Number(sort.value));
      text(engine.state.team + ' · ' + eraLabel(engine.state.era), x + 12, y + 19, 12, '#e6ecf5', 'left', true, true);
      text(players.length + ' PLAYERS', x + w - 12, y + 19, 8, '#7f90a8', 'right', true);
      const searchW = w < 350 ? w * .38 : w * .42;
      native(search, x + 10, y + 34, searchW, 25);
      const fw = Math.max(23, Math.min(32, (w - searchW - 85) / 4));
      ['ALL', 'G', 'F', 'C'].forEach((f, i) => {
        const fx = x + searchW + 16 + i * (fw + 3);
        box(fx, y + 34, fw, 25, gradient(fx, y + 34, 25, filter === f ? '#294b76' : '#263147', '#101a2b'), filter === f ? '#6db2ff' : '#38455d', 4);
        text(f, fx + fw / 2, y + 46.5, 10, filter === f ? '#a9d4ff' : '#abb9cc', 'center', true, true);
        const b = action('filter-' + f, 'Filter positions: ' + f, fx, y + 34, fw, 25, () => { filter = f; scroll = 0; draw(); }); b.setAttribute('aria-pressed', String(filter === f));
      });
      const sortX = x + searchW + 16 + 4 * (fw + 3);
      if (engine.state.mode === 'classic') native(sort, sortX, y + 34, Math.max(52, x + w - 9 - sortX), 25);
      else { sort.hidden = true; text('HIDDEN', sortX + 24, y + 46, 8, C.muted, 'center', true); }
      const rowH = W < 500 ? 43 : 48;
      list = {x: x + 9, y: y + 68, w: w - 18, h: Math.max(0, h - 77)};
      listMax = Math.max(0, players.length * rowH - list.h);
      scroll = Math.max(0, Math.min(scroll, listMax));
      if (!players.length) { text('No matching players.', x + w / 2, y + 91, 12, '#bdc8d7', 'center'); text('Clear search or choose ALL.', x + w / 2, y + 110, 10, C.muted, 'center'); }
      ctx.save(); ctx.beginPath(); ctx.rect(list.x, list.y, list.w, list.h); ctx.clip();
      const nameW = engine.state.mode === 'classic' ? list.w * .47 : list.w - 26;
      players.forEach((p, i) => {
        const ry = list.y + i * rowH - scroll;
        if (ry + rowH <= list.y || ry >= list.y + list.h) return;
        const active = engine.state.selected === p.id, eligible = engine.available(p);
        ctx.save(); ctx.globalAlpha = eligible ? 1 : .38;
        box(list.x, ry + 1, list.w - 5, rowH - 5, gradient(list.x, ry, rowH, active ? '#263d59' : '#17243b', active ? '#182d45' : '#101b30'), active ? '#ff9d33' : '#2b3b56', 9);
        text(trim(p.name, nameW - 13, 11, true), list.x + 10, ry + rowH * .36, 11, '#f5f6fa', 'left', true);
        text(p.positions.join(' · ') + (p.estimated.length ? '  *' : ''), list.x + 10, ry + rowH * .72, 9, '#91a2bb');
        if (engine.state.mode === 'classic') p.stats.forEach((n, j) => {
          const sx = list.x + nameW + (list.w - nameW - 9) * (j + .5) / 5;
          text(API.statKeys[j], sx, ry + rowH * .28, 7, '#879ab5', 'center'); text(n.toFixed(1), sx, ry + rowH * .66, 10, '#f2f6fc', 'center', true);
        });
        else text(active ? '✓' : '›', list.x + list.w - 20, ry + rowH / 2, 19, active ? C.orange : '#748eaf', 'center');
        ctx.restore();
        const top = Math.max(ry, list.y), bottom = Math.min(ry + rowH - 4, list.y + list.h);
        if (bottom > top) {
          const label = p.name + ', ' + p.positions.join(', ') + (engine.state.mode === 'classic' ? '. ' + p.stats.map((n,j) => API.statKeys[j] + ' ' + n).join(', ') : '') + (eligible ? '' : '. No open compatible position');
          const b = action('player-' + p.id, label, list.x, top, list.w - 5, bottom - top, () => choose(p.id), !eligible || busy); b.setAttribute('aria-pressed', String(active)); b.setAttribute('data-player', '');
        }
      });
      ctx.restore();
      if (listMax > 0 && list.h > 0) {
        const th = Math.max(17, list.h ** 2 / (players.length * rowH));
        box(x + w - 5, list.y + scroll / listMax * (list.h - th), 2, th, '#6883a9', null, 1);
      }
    }
    function draft() {
      header();
      const portrait = W < 620 && H >= 410;
      const top = 145, bottom = H - 27;
      if (portrait) {
        const ch = Math.max(151, Math.min(255, (H - top - 27) * .48));
        court(9, 136, W - 18, ch);
        pool(9, 146 + ch, W - 18, Math.max(104, bottom - ch - 146));
      } else {
        const cw = Math.min(410, W * .43);
        court(10, top, cw, bottom - top);
        pool(22 + cw, top, W - cw - 32, bottom - top);
      }
      const selected = engine.byId.get(engine.state.selected);
      const hint = selected ? 'CHOOSE A GLOWING POSITION FOR ' + selected.name.toUpperCase() : engine.state.moveFrom ? 'CHOOSE A POSITION TO MOVE OR SWAP' : 'SELECT A PLAYER, THEN A POSITION  ·  * EARLY DEFENSE ESTIMATED';
      text(trim(hint, W - 20, W < 500 ? 8 : 9), W / 2, H - 12, W < 500 ? 8 : 9, selected ? '#ffbd63' : '#8295af', 'center', true);
      summary.textContent = 'Round ' + engine.state.round + ' of 5. Mode ' + modeLabel() + '. Team ' + engine.state.team + '. Era ' + eraLabel(engine.state.era) + '. Roster: ' + API.SLOTS.map(s => s + ': ' + (engine.state.roster[s]?.name || 'empty')).join('; ') + '. ' + message;
    }
    function results() {
      const r = engine.state.result, small = W < 620;
      const maxWidth = Math.min(560, W - 30), x = (W - maxWidth) / 2;
      const headerH = H < 400 ? 85 : 106, rowsY = headerH + 15, rowH = Math.min(49, Math.max(25, (H - 235) / 5));
      text(r.wins, W / 2 - 55, 40, 49, '#fff', 'center', true, true); text('–', W / 2, 40, 44, C.orange, 'center', true); text(r.losses, W / 2 + 58, 40, 49, '#fff', 'center', true, true);
      text(r.grade, W / 2, 80, 12, '#ffb94f', 'center', true);
      text(modeLabel() + '  ·  YOUR FINAL FIVE', W / 2, H < 400 ? 92 : 104, 9, '#92a6bf', 'center', true);
      API.SLOTS.forEach((slot, i) => {
        const p = engine.state.roster[slot], y = rowsY + i * rowH;
        box(x, y, maxWidth, rowH - 4, gradient(x, y, rowH, '#152640', '#08121f'), '#315277', 5);
        text(slot, x + 20, y + (rowH - 4) / 2, 17, '#fff', 'center', true, true);
        text(trim(p.name, maxWidth * .46 - 42, 11, true), x + 40, y + rowH * .31, 11, '#e8f0fc', 'left', true, true);
        text(p.team + ' · ' + eraLabel(p.era), x + 40, y + rowH * .69, 8, '#95aecb');
        p.stats.forEach((n, j) => {
          const sx = x + maxWidth * .50 + (maxWidth * .49) * (j + .5) / 5;
          text(n.toFixed(1), sx, y + rowH * .31, small ? 10 : 12, '#fff', 'center', true); text(API.statKeys[j], sx, y + rowH * .69, 7, '#8da5c1', 'center');
        });
      });
      const totalY = rowsY + 5 * rowH + 3;
      box(x, totalY, maxWidth, 33, '#ffffff07', '#ffffff19', 5);
      r.totals.forEach((n, j) => { const tx = x + maxWidth * (j + .5) / 5; text(n.toFixed(1), tx, totalY + 11, 11, '#fff', 'center', true); text(API.statKeys[j], tx, totalY + 25, 7, '#8fa2b8', 'center'); });
      const barY = totalY + 42, gap = 1, cellW = (maxWidth - 81 * gap) / 82;
      r.games.forEach((win, i) => box(x + i * (cellW + gap), barY, cellW, 7, win ? C.orange : '#2b3a50', null, 1));
      const by = Math.min(H - 49, barY + 22), bw = (maxWidth - 10) / 2;
      button('again', 'PLAY AGAIN', x, by, bw, 32, () => start(engine.state.mode));
      button('result-menu', 'CHOOSE MODE', x + bw + 10, by, bw, 32, reset, 'dark');
      text('Season simulation · ' + (r.wins === 82 ? 'A perfect season!' : 'Five new picks. Another shot at 82–0.'), W / 2, H - 9, 8, C.muted, 'center');
      summary.textContent = modeLabel() + ' season complete. ' + r.wins + ' wins and ' + r.losses + ' losses. ' + r.grade + '. Final roster: ' + API.SLOTS.map(s => s + ': ' + engine.state.roster[s].name).join('; ');
    }
    function overlay() {
      ctx.fillStyle = '#000c'; ctx.fillRect(0, 0, W, H);
      const w = Math.min(420, W - 26), x = (W - w) / 2, h = modal === 'leave' ? 155 : Math.min(310, H - 30), y = (H - h) / 2;
      box(x, y, w, h, gradient(x, y, h, '#172a44', '#071222'), '#728eb5', 12);
      if (modal === 'leave') {
        text('Start a new draft?', W / 2, y + 32, 21, '#fff', 'center', true);
        text('Your current five will be cleared.', W / 2, y + 64, 12, C.muted, 'center');
        button('leave-yes', 'NEW DRAFT', x + 15, y + 99, (w - 40) / 2, 33, reset);
        button('leave-no', 'KEEP PLAYING', x + (w + 10) / 2, y + 99, (w - 40) / 2, 33, () => { modal = false; draw(); }, 'dark');
      } else {
        text('FIVE PICKS. ONE SEASON.', W / 2, y + 30, w < 330 ? 18 : 21, '#fff', 'center', true, true);
        const lines = ['1. TEAM and ERA set your player pool.', '2. Choose a player, then a glowing position.', '3. Fill PG, SG, SF, PF and C with five names.', '4. TEAM and ERA each have two respins.', '5. Classic shows stats. Hoop IQ hides them.', 'Tap a filled jersey to move or swap players.', '* Early defensive numbers are estimated.', 'Season results use this game’s own simulation.'];
        lines.forEach((line, i) => text(line, x + 18, y + 65 + i * 23, w < 330 ? 10 : 12, i > 5 ? '#8199b7' : '#c5d2e2'));
        button('close-help', 'LET’S PLAY', x + 18, y + h - 46, w - 36, 31, () => { modal = false; draw(); });
      }
      root.querySelectorAll('.nba82-hit').forEach(b => { if (!['leave-yes', 'leave-no', 'close-help'].some(id => hits.get(id) === b)) b.disabled = true; });
    }
    function draw() {
      if (!W || !H) return;
      used = new Set(); list = null;
      search.hidden = engine.state.screen !== 'draft' || !!modal;
      sort.hidden = search.hidden || engine.state.mode !== 'classic';
      background();
      if (engine.state.screen === 'menu') menu(); else if (engine.state.screen === 'draft') draft(); else results();
      if (modal) { search.hidden = true; sort.hidden = true; overlay(); }
      for (const [id, b] of hits) if (!used.has(id)) { b.remove(); hits.delete(id); }
    }
    function reset() {
      clearTimeout(spinTimer); spinTimer = null; busy = false; modal = false; scroll = 0; filter = 'ALL'; search.value = ''; engine.reset(); announce('Choose Classic or Hoop IQ to start a new draft.'); draw();
    }
    function resize() {
      const rect = root.getBoundingClientRect();
      W = rect.width; H = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
    }
    search.addEventListener('input', () => { scroll = 0; draw(); });
    sort.addEventListener('change', () => { scroll = 0; draw(); });
    function inList(event) { if (!list || modal) return false; const b = root.getBoundingClientRect(), x = event.clientX - b.left, y = event.clientY - b.top; return x >= list.x && x <= list.x + list.w && y >= list.y && y <= list.y + list.h; }
    root.addEventListener('wheel', event => { if (!inList(event) || !listMax) return; event.preventDefault(); scroll += event.deltaY; draw(); }, {passive: false});
    root.addEventListener('pointerdown', event => { suppressClick = false; if (inList(event) && event.pointerType !== 'mouse') pointerStart = {y: event.clientY, scroll, moved: false}; });
    root.addEventListener('pointermove', event => { if (!pointerStart) return; const dy = event.clientY - pointerStart.y; if (Math.abs(dy) > 7) pointerStart.moved = true; if (pointerStart.moved) { if (event.cancelable) event.preventDefault(); suppressClick = true; scroll = pointerStart.scroll - dy; draw(); } }, {passive: false});
    root.addEventListener('pointerup', () => { pointerStart = null; });
    root.addEventListener('pointercancel', () => { pointerStart = null; });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape') { if (modal) modal = false; else engine.cancel(); draw(); }
      if (event.target === search || event.target === sort) return;
      if (engine.state.screen === 'draft' && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(event.key) && listMax) { event.preventDefault(); scroll += (event.key.includes('Down') ? 1 : -1) * (event.key.includes('Page') ? 140 : 44); draw(); }
    });
    const observer = window.ResizeObserver ? new ResizeObserver(resize) : null;
    function destroy() {
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', resize);
      clearTimeout(spinTimer);
      root.remove();
    }
    try {
      if (observer) observer.observe(root);
      else window.addEventListener('resize', resize);
      resize();
      if (mode) start(mode);
      else announce('Choose Classic or HoopIQ to start your draft.');
    } catch (error) {
      destroy();
      throw error;
    }
    return {reset, focus() { root.querySelector('button:not(:disabled)')?.focus({preventScroll: true}); }, destroy};
  };
})();
