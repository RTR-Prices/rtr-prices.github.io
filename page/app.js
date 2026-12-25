// Rags to Riches price page. Copyright (c) 2026 Goldwhisperer. All Rights Reserved.
'use strict';
const $ = id => document.getElementById(id);
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const COLOR = { Alliance: '#4f8fe0', Horde: '#e0605a', Blackwater: '#1fa588' };
const TABS = ['overview', 'gather', 'craft', 'compare', 'best', 'days'];
const STEP = 60;
const phone = matchMedia('(max-width: 760px)');
const S = { tab: 'overview', ruleset: '', faction: '', q: '', sort: 'high', n: STEP, job: 'All items', all25: false, kind: 'all', craft: 'all', skill: '',
  cmp: { kind: 'all', sort: 'gap', fees: false } };
// Everything this page shows is written into the page itself.
const O = JSON.parse(document.getElementById('prices').textContent);

// ---- small helpers -------------------------------------------------
// el('td', {class: 'x'}, 'text', node...): text is always added as text, never as HTML.
function el(tag, attrs, ...kids) {
  const svg = ['svg', 'path', 'line', 'circle', 'rect', 'text', 'g'].includes(tag);
  const e = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const k in attrs || {}) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
}
function money(c) {
  if (c == null) return '';
  const g = Math.floor(c / 10000), s = Math.floor(c / 100) % 100, k = c % 100, two = x => String(x).padStart(2, '0');
  if (g) return `${g.toLocaleString('en-US')}g ${two(s)}s ${two(k)}c`;
  return s ? `${s}s ${two(k)}c` : `${k}c`;
}
function pct(x, places = 0) {
  const v = +(x * 100).toFixed(places);
  return (v > 0 ? '+' : '') + (v || 0) + '%';
}
const hourName = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
const parse = d => new Date(d + 'T12:00:00Z');
const dayName = (d, o) => parse(d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...o });
function heat(x) {
  if (x == null) return null;
  const t = Math.min(1, Math.abs(x) / 0.15), a = [30, 31, 38], b = x > 0 ? [47, 94, 60] : [107, 52, 56];
  return `background: rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t))})`;
}
function span(cls, text) { return el('span', { class: cls }, text); }
// Item names wear the color of their rarity. The mouse-over says it in words.
const RARITY = ['Poor', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
function item(tag, name, rarity, text = name) {
  const known = RARITY[rarity];
  return el(tag, { class: 'name' + (known ? ' q' + rarity : ''), title: known }, text);
}
const wait = () => span('wait', 'more days needed');
// What visitors read; page addresses and saved prices keep the short name.
const label = ruleset => ruleset === 'Normal' ? 'Normal (PvE)' : ruleset;
const house = () => O.houses.find(h => h.ruleset === S.ruleset && h.faction === S.faction);

// ---- header, choices -------------------------------------------------
function showUpdated() {
  const mins = Math.max(0, Math.round((Date.now() / 1000 - O.updated) / 60)), late = mins > 180;
  const ago = mins < 2 ? 'just now' : mins < 90 ? `${mins} minutes ago` : mins < 2880 ? `${Math.round(mins / 60)} hours ago` : `${Math.round(mins / 1440)} days ago`;
  const at = new Date(O.updated * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('updated').textContent = `WoW Forever, US auction houses. Updated ${ago} (${at} Eastern).` + (late ? ' New prices are running late.' : ' Refreshes about every hour.');
  $('updated').className = late ? 'late' : 'muted';
}
function choices() {
  const rulesets = [...new Set(O.houses.map(h => h.ruleset))];
  const factions = O.houses.filter(h => h.ruleset === S.ruleset).map(h => h.faction);
  const make = (list, key) => list.map(v => {
    const b = el('button', { type: 'button', 'aria-pressed': S[key] === v }, label(v));
    b.addEventListener('click', () => { choose(key === 'ruleset' ? v : S.ruleset, key === 'faction' ? v : S.faction); });
    return b;
  });
  $('rulesets').replaceChildren(...make(rulesets, 'ruleset'));
  $('factions').replaceChildren(...make(factions, 'faction'));
}
function choose(ruleset, faction, tab = S.tab) {
  const here = O.houses.filter(h => h.ruleset === ruleset);
  const pick = here.find(h => h.faction === faction) || here[0] || O.houses[0];
  if (pick.page === O.page) return;
  try { localStorage.setItem('rtr-page', pick.page); sessionStorage.setItem('rtr-find', S.q); sessionStorage.setItem('rtr-sort', S.sort); sessionStorage.setItem('rtr-kind', S.kind); sessionStorage.setItem('rtr-craft', S.craft); sessionStorage.setItem('rtr-skill', S.skill); } catch { /* private mode */ }
  location.href = pick.page + '#tab-is-' + tab;
}
function openTab(tab, focus) {
  S.tab = tab; S.n = STEP;
  for (const t of TABS) {
    $(t).hidden = t !== tab;
    $('tab-' + t).setAttribute('aria-selected', t === tab);
    $('tab-' + t).tabIndex = t === tab ? 0 : -1;
  }
  if (focus) $('tab-' + tab).focus();
  history.replaceState(null, '', '#tab-is-' + tab);
  try { localStorage.setItem('rtr-tab', tab); } catch { /* private mode */ }
  draw();
}
function draw() {
  hideTip();
  $('factions').hidden = S.tab === 'compare';      // Compare shows all of them
  if (S.tab === 'overview') drawOverview(); else if (S.tab === 'compare') drawCompare(); else drawList();
}

// ---- charts ------------------------------------------------------------
function tip(ev, title, lines) {
  const t = $('tip');
  t.replaceChildren(el('b', null, title), ...lines.map(([c, s]) => el('div', null, el('i', { style: 'background:' + c }), s)));
  place(ev);
}
function place(ev) {
  const t = $('tip');
  ($('item').open ? $('item') : document.body).append(t);      // an open window covers everything outside it
  t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight, above = ev.clientY - h - 12;
  t.style.left = Math.max(6, Math.min(innerWidth - w - 6, ev.clientX + 14)) + 'px';
  t.style.top = (above < 6 ? Math.min(innerHeight - h - 6, ev.clientY + 18) : above) + 'px';
}
function hideTip() { $('tip').hidden = true; if ($('tip').parentNode !== document.body) document.body.append($('tip')); }
function niceStep(range, count) {
  const raw = range / count, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map(m => m * p).find(s => s >= raw * 0.999);
}
// series: [{name, vals}], cats: labels along the bottom.
// more: {usual: price} draws one item's prices, zoomed in, with a dashed line at the usual price.
function chart(kind, title, cats, series, fmt, note, wide, more) {
  const color = s => s.color || COLOR[s.name];
  const small = phone.matches, W = small ? 360 : wide ? 1200 : 590, H = small ? 215 : 250;
  const L = 50, R = 10, T = 10, B = 26, all = series.flatMap(s => s.vals).filter(v => v != null);
  let lo = Math.min(more ? more.usual : 0, ...all), hi = Math.max(more ? more.usual : 0, ...all);
  if (hi === lo) { if (more) { lo = Math.floor(lo * 0.9); hi = Math.ceil(hi * 1.1); } else hi = lo + 0.01; }
  const step = Math.max(fmt === pct ? 0.01 : 1, niceStep(hi - lo, 4));
  lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step;
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B), band = (W - L - R) / cats.length, x = i => L + band * (i + 0.5);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': title });
  for (let v = lo; v <= hi + step / 2; v += step) {
    svg.append(el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: Math.abs(v) < step / 9 ? '#6e717e' : '#33343f' }),
      el('text', { x: L - 7, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v)));
  }
  const every = Math.ceil(cats.length / (small ? 6 : wide ? 24 : 9));
  cats.forEach((c, i) => { if (i % every === 0) svg.append(el('text', { x: x(i), y: H - 7, 'text-anchor': 'middle' }, c)); });
  if (more) svg.append(el('line', { x1: L, x2: W - R, y1: y(more.usual), y2: y(more.usual), stroke: '#a3a6b3', 'stroke-dasharray': '5 5' }));
  const mark = el('line', { y1: T, y2: H - B, stroke: '#a3a6b3', visibility: 'hidden' });
  if (kind === 'line') svg.append(mark);
  const bw = Math.min(24, Math.max(3, (band * 0.72 - 2 * (series.length - 1)) / series.length));
  series.forEach((s, k) => {
    const c = color(s);
    if (kind === 'line') {
      let d = '', pen = false;
      s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
      svg.append(el('path', { d, fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      s.vals.forEach((v, i) => { if (v != null && (i === s.vals.length - 1 || cats.length < 8 || more && s.vals[i - 1] == null && s.vals[i + 1] == null)) svg.append(el('circle', { cx: x(i), cy: y(v), r: 4, fill: c, stroke: '#24252e', 'stroke-width': 2 })); });
    } else {
      s.vals.forEach((v, i) => {
        if (v == null) return;
        const x0 = x(i) + (k - (series.length - 1) / 2) * (bw + 2) - bw / 2, h = Math.abs(y(v) - y(0)), r = Math.min(4, h, bw / 2), z = y(0), e = y(v), q = v < 0 ? -r : r;
        svg.append(el('path', { fill: c, d: `M${x0} ${z}V${e + q}Q${x0} ${e} ${x0 + r} ${e}H${x0 + bw - r}Q${x0 + bw} ${e} ${x0 + bw} ${e + q}V${z}Z` }));
      });
    }
  });
  const show = ev => {
    const b = svg.getBoundingClientRect(), i = Math.floor(((ev.clientX - b.left) / b.width * W - L) / band);
    if (i < 0 || i >= cats.length) { hideTip(); return; }
    mark.setAttribute('x1', x(i)); mark.setAttribute('x2', x(i)); mark.setAttribute('visibility', 'visible');
    tip(ev, cats[i], series.filter(s => s.vals[i] != null).map(s => [color(s), `${s.name}  ${(more ? money : fmt)(s.vals[i], 1)}`]));
  };
  svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', () => { hideTip(); mark.setAttribute('visibility', 'hidden'); });
  return el('figure', { class: 'chart' + (wide ? ' wide' : '') }, el('h3', null, title), svg,
    note ? el('p', { class: 'muted' }, note) : null,
    series.length > 1 || kind === 'bar' ? el('div', { class: 'legend' }, series.map(s => el('span', null, el('i', { style: 'background:' + COLOR[s.name] }), s.name))) : null);
}
function sparkline(p, w = 130, h = 26, days = 14) {
  const v = p.slice(0, days).reverse(), have = v.filter(x => x != null);
  if (have.length < 2) return null;
  const lo = Math.min(...have), hi = Math.max(...have), n = v.length - 1;
  const X = i => 4 + i / n * (w - 8), Y = c => hi === lo ? h / 2 : 4 + (hi - c) / (hi - lo) * (h - 8);
  let d = '', pen = false;
  v.forEach((c, i) => { if (c == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(c).toFixed(1); pen = true; });
  const last = v.findLastIndex(c => c != null);
  return el('svg', { width: w, height: h, class: 'spark', 'aria-hidden': 'true' },
    el('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
    el('circle', { cx: X(last), cy: Y(v[last]), r: 2.5, fill: 'currentColor' }));
}

// ---- one item's price history ----------------------------------------------
const DAYS = Math.max(1, ...O.rows.map(r => r[8].length));      // days of prices this auction house has
const shortMoney = c => c >= 10000 ? (+(c / 10000).toFixed(2)).toLocaleString('en-US') + 'g' : c >= 100 ? +(c / 100).toFixed(2) + 's' : c + 'c';
const priceNow = r => r[12] == null ? span('wait', 'none now') : money(r[12]);
// The daily prices for a small line, ending at the price now.
const recent = r => r[12] == null ? r[8] : [r[12], ...r[8].slice(1)];
// The changes in price that we know, with their names.
const changes = r => [['Since last hour', changeText(HOUR.get(r))], [TREND_NAME, changeText(TREND.get(r))]].filter(c => c[1]);
function facts(r) {
  const p = r[8].map((v, i) => [v, O.shown[i]]).filter(a => a[0] != null), by = [...p].sort((a, b) => a[0] - b[0]);
  const on = a => el('span', null, money(a[0]), span('when', dayName(a[1])));
  return [['Now', priceNow(r)], ['Usual price', money(r[1])],
    ...(p.length > 1 ? [['Lowest day', on(by[0])], ['Highest day', on(by.at(-1))]] : [])];
}
// The skill a crafted item needs and what its recipe costs here, when a recipe for it has been sold here.
function learn(r) {
  const c = RECIPES.get(r[0]);
  return c ? [...(c.skill ? [['Skill needed', `${c.job} ${c.skill}`]] : []), ['Recipe price', recipePrice(c)]] : [];
}
// Plain links to the item's and its recipe's own pages, which can show where they come from.
function wowhead(r) {
  const to = (row, text) => row?.[11] ? el('a', { href: 'https://www.wowhead.com/forever/item=' + row[11], target: '_blank', rel: 'noopener noreferrer' }, text) : null;
  const links = [to(r, 'Item on Wowhead'), to(RECIPES.get(r[0])?.row, 'Recipe on Wowhead')].filter(Boolean);
  return links.length ? el('p', { class: 'links' }, links) : null;
}
const recipePrice = c => priceNow(c.row);
// What the game shows about the item, from Blizzard's item list. Empty when Blizzard has nothing on it.
function gameInfo(r) {
  const lines = (r[10] || []).map(i => O.lines[i]);
  if (!lines.length) return null;
  return el('div', { class: 'game' }, lines.map(t => {
    const [left, right] = t.slice(1).split('\t');
    return el('div', { class: 'l' + t[0] }, el('span', null, left), right ? el('span', null, right) : null);
  }));
}
function itemChart(r) {
  const vals = [...Array(DAYS)].map((_, i) => r[8][i] ?? null).reverse();
  if (vals.filter(v => v != null).length < 2) return el('p', { class: 'muted' }, 'The chart needs at least two days of prices for this item.');
  return chart('line', 'Price history', O.shown.slice(0, DAYS).reverse().map(d => dayName(d)), [{ name: 'Price', vals, color: '#7db4f7' }], shortMoney,
    'The average lowest price for each day. The dashed line is the usual price.' + (vals.slice(vals.findIndex(v => v != null)).includes(null) ? ' A gap means no price that day.' : ''), false, { usual: r[1] });
}
const pairs = list => el('div', { class: 'pair' }, list.map(([a, b]) => el('div', null, el('small', null, a), b)));
// On a computer: point at a name for a small chart, click it for the full one.
function openItem(r) {
  hideTip();
  const close = el('button', { type: 'button', class: 'close', 'aria-label': 'Close' }, '\u00d7');
  close.addEventListener('click', () => $('item').close());
  const list = facts(r), sell = (a, name) => el('span', null, span('sell', name(a[0])), badge(a[4]));
  list.splice(2, 0, ...changes(r));
  list.push(...learn(r));
  if (r[4]) list.push(['Highest price day', sell(r[4], i => DAY[i])]);
  if (r[6]) list.push(['Highest price time', sell(r[6], hourName)]);
  $('item').replaceChildren(el('div', { class: 'top' }, item('h2', r[0], r[9]), close), el('div', { class: 'about' }, gameInfo(r) || el('p', { class: 'muted' }, 'No item details available.'), pairs(list)), wowhead(r) || '', S.tab === 'compare' ? el('p', { class: 'muted' }, `Prices at ${label(S.ruleset)} ${S.faction}:`) : '', itemChart(r));
  $('item').showModal();
}
function peek(ev, r) {
  const small = sparkline(recent(r), 230, 70, DAYS);
  $('tip').replaceChildren(item('b', r[0], r[9]), ...(RARITY[r[9]] ? [span('when', RARITY[r[9]])] : []), gameInfo(r) || '', small || '',
    ...facts(r).slice(0, 2).map(([a, b]) => el('div', { class: 'fact' }, span('muted', a), b)));
  place(ev);
}
let soon = 0;
function linked(tag, r) {
  const b = el('button', { type: 'button', class: 'open', 'aria-haspopup': 'dialog' }, r[0]), stop = () => { clearTimeout(soon); hideTip(); };
  b.addEventListener('click', () => { stop(); openItem(r); });
  b.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse') { clearTimeout(soon); soon = setTimeout(() => b.isConnected && peek(ev, r), 200); } });
  b.addEventListener('pointerleave', stop);
  return el(tag, { class: 'name' + (RARITY[r[9]] ? ' q' + r[9] : '') }, b);
}
// On a phone: tap a card to open it, with the chart inside.
function card(r, head, inside = []) {
  const body = el('div', { class: 'more-in' }), c = el('details', { class: 'card' }, el('summary', null, head), body);
  c.addEventListener('toggle', () => { if (c.open && !body.firstChild) body.append(...[gameInfo(r)].filter(Boolean), pairs([...facts(r).slice(2), ...learn(r)]), wowhead(r) || '', itemChart(r), ...inside.filter(Boolean)); });
  return c;
}

// ---- overview ------------------------------------------------------------
// Timing: null = more days needed, 0 = no clear pattern, else [highest, %, lowest, %, how sure].
const unclear = t => span('wait', t === 0 ? 'no clear pattern' : 'more days needed');
const SURE = ['', 'fair', 'strong'];
const badge = n => el('span', { class: 'sure s' + n }, SURE[n]);
function marketText(m) {
  if (m == null) return wait();
  if (m > 0.01) return span('sell', 'pricier ' + pct(m));
  if (m < -0.01) return span('buy', 'cheaper ' + pct(m));
  return 'steady';
}
// A heading is plain text, or [text, first sort, second sort] for one that sorts the list.
function heading(h) {
  if (!Array.isArray(h)) return el('th', { scope: 'col' }, h);
  const [text, first, second] = h, sort = S.tab === 'compare' ? S.cmp.sort : S.sort, on = sort === first || sort === second;
  const up = ['name', 'low', 'nowlow', 'down', 'hourdown', 'skill', 'recipe', 'gaplow', 'Alliancelow', 'Hordelow', 'Blackwaterlow'].includes(sort);
  const b = el('button', { type: 'button', class: 'sort' }, text, el('span', { class: 'arrow', 'aria-hidden': 'true' }, on ? (up ? '\u25b2' : '\u25bc') : '\u2195'));
  b.addEventListener('click', () => sortBy(sort === first ? second : first, first));
  return el('th', { scope: 'col', 'aria-sort': on ? (up ? 'ascending' : 'descending') : 'none' }, b);
}
function table(id, heads, rows) {
  return el('div', { class: 'scroll' }, el('table', { id }, el('thead', null, el('tr', null, heads.map(heading))), el('tbody', null, rows)));
}
// The items whose price rose the most, out of those that rose steadily.
function rising() {
  const head = el('h2', null, 'Top 25 trending up'), days = house().days;
  if (!anyTrend) return [head, el('p', { class: 'note' }, `Trends need two weeks of prices. We have ${days} so far.`)];
  const pick = el('select', { 'aria-label': 'Profession' }, ['All items', ...Object.keys(PROFESSIONS)].map(p => el('option', { value: p, selected: S.job === p ? '' : null }, p === 'All items' ? p : p + ' materials')));
  const list = el('div');
  const fill = () => {
    const only = PROFESSIONS[S.job] ? materialsFor(S.job) : null;
    const found = O.rows.filter(r => r[1] >= 10 && TREND.get(r)?.clear === 1 && (!only || only.has(r[0]))).sort(byTrend(1)).slice(0, 25);
    const some = S.all25 ? found : found.slice(0, 10);
    const price = r => money(r[12] ?? r[8].find(v => v != null));
    const up = r => span('sell', pct(TREND.get(r).change));
    if (!found.length) { list.replaceChildren(el('p', { class: 'note' }, 'Nothing is clearly going up right now.')); return; }
    const out = [phone.matches
      ? el('div', { class: 'cards' }, some.map((r, i) => card(r, [
        el('div', { class: 'top' }, item('span', r[0], r[9], `${i + 1}. ${r[0]}`), el('span', null, price(r))), el('div', { class: 'sub' }, span('muted', 'Up from last week'), sparkline(recent(r), 90, 22), up(r))])))
      : table('rising', ['', 'Item', 'Latest price', 'Last two weeks'], some.map((r, i) => el('tr', null, el('td', null, String(i + 1)), linked('td', r), el('td', { class: 'money' }, price(r)), lineCell(r))))];
    if (found.length > some.length) {
      const more = el('button', { type: 'button', class: 'more' }, `Show all ${found.length}`);
      more.addEventListener('click', () => { S.all25 = true; fill(); });
      out.push(more);
    }
    list.replaceChildren(...out);
  };
  pick.addEventListener('change', () => { S.job = pick.value; S.all25 = false; fill(); });
  fill();
  return [head, el('p', { class: 'muted' }, 'Items that clearly cost more than last week.'), el('div', { class: 'tools' }, pick), list];
}
function drawOverview() {
  const box = $('overview'), mine = O.houses.filter(h => h.ruleset === S.ruleset), out = [];
  const anyDay = O.houses.some(h => h.day !== null), anyHour = O.houses.some(h => h.time !== null), anyMarket = O.houses.some(h => h.market != null);
  const heads = ['Auction house', 'Items', 'Days of prices'];
  if (anyDay) heads.push('Highest price day', 'Lowest price day');
  if (anyHour) heads.push('Highest price time', 'Lowest price time');
  if (anyMarket) heads.push('Market this week');
  const go = h => {      // to that auction house's price list
    if (h !== house()) { choose(h.ruleset, h.faction, 'days'); return; }
    openTab('days', true); scrollTo(0, 0);
  };
  const about = h => {
    const c = [];
    if (anyDay) c.push(['Highest price day', h.day ? el('span', null, span('sell', DAY[h.day[0]]), badge(h.day[4])) : unclear(h.day)], ['Lowest price day', h.day ? span('buy', DAY[h.day[2]]) : '']);
    if (anyHour) c.push(['Highest price time', h.time ? el('span', null, span('sell', hourName(h.time[0])), badge(h.time[4])) : unclear(h.time)], ['Lowest price time', h.time ? span('buy', hourName(h.time[2])) : '']);
    if (anyMarket) c.push(['Market this week', marketText(h.market)]);
    return c;
  };
  out.push(el('h2', null, 'At a glance'));
  if (anyDay || anyHour) out.push(el('p', { class: 'muted', style: 'margin-bottom: 10px' }, SURE_TEXT));
  if (phone.matches) {
    const h = house();
    const card = el('div', { class: 'card', id: 'glance' }, el('div', { style: 'padding: 12px 13px' },
      el('div', { class: 'top' }, el('button', { type: 'button', class: 'name' }, `${label(h.ruleset)} ${h.faction}`), el('span', null, h.items.toLocaleString('en-US') + ' items')),
      el('div', { class: 'pair' }, [['Days of prices', String(h.days)], ...about(h)].map(([a, b]) => el('div', null, el('small', null, a), b)))));
    card.addEventListener('click', () => go(h));
    out.push(card);
  } else {
    out.push(table('glance', heads, O.houses.map(h => {
      const b = el('button', { type: 'button' }, `${label(h.ruleset)} ${h.faction}`);
      const tr = el('tr', { class: h === house() ? 'on' : null }, el('td', null, b), el('td', null, h.items.toLocaleString('en-US')), el('td', null, String(h.days)), about(h).map(f => el('td', null, f[1])));
      tr.addEventListener('click', () => go(h));
      return tr;
    })));
  }

  out.push(...rising());

  // Charts sit two by two; a last one on its own gets the full width.
  const charts = [], keys = [...new Set(mine.flatMap(h => Object.keys(h.level)))].sort();
  if (keys.length >= 2) charts.push(['line', `Prices compared with usual: ${label(S.ruleset)}`, keys.map(k => dayName(k)), mine.map(h => ({ name: h.faction, vals: keys.map(k => h.level[k] ?? null) })), pct, null]);
  const rs = [...new Set(O.houses.map(h => h.ruleset))], fs = [...new Set(O.houses.map(h => h.faction))];
  const week = mine.filter(h => h.week), hours = mine.filter(h => h.hour);
  const rough = 'No clear pattern yet.';
  charts.push(['bar', 'Items for sale today', rs.map(label), fs.map(f => ({ name: f, vals: rs.map(r => (O.houses.find(h => h.ruleset === r && h.faction === f) || {}).listed ?? null) })), v => Math.round(v).toLocaleString('en-US'), null]);
  if (week.length) charts.push(['bar', `Prices by weekday: ${label(S.ruleset)}`, DAY.map(d => d.slice(0, 3)), week.map(h => ({ name: h.faction, vals: h.week })), pct, week.some(h => h.day) ? null : rough]);
  if (hours.length) charts.push(['line', `Prices by time of day: ${label(S.ruleset)}`, [...Array(24).keys()].map(hourName), hours.map(h => ({ name: h.faction, vals: h.hour })), pct, hours.some(h => h.time) ? null : rough]);
  out.push(el('h2', null, 'Charts'), el('div', { class: 'charts' }, charts.map((c, i) => chart(...c, i === charts.length - 1 && i % 2 === 0))));
  if (!week.length || !hours.length) out.push(el('p', { class: 'muted' }, 'More charts are coming: time of day after about a week of prices, and weekdays after about three weeks.'));
  box.replaceChildren(...out);
}
function timingCells(d, t, days, hours) {
  const two = (a, name) => a ? [el('td', null, span('sell', `${name(a[0])} ${pct(a[1])}`), badge(a[4])), el('td', { class: 'buy' }, `${name(a[2])} ${pct(a[3])}`)] : [el('td', null, unclear(a)), el('td')];
  return [...(days ? two(d, i => DAY[i]) : []), ...(hours ? two(t, hourName) : [])];
}
// The phone version. Shows a short grey line where nothing can be said yet.
function timing(d, t) {
  const c = [], add = (a, what, name) => {
    if (a) c.push([`Highest price ${what}`, el('span', null, span('sell', `${name(a[0])} ${pct(a[1])}`), badge(a[4]))], [`Lowest price ${what}`, span('buy', `${name(a[2])} ${pct(a[3])}`)]);
    else c.push([`Highest price ${what}`, unclear(a)], ['', '']);
  };
  if (!d && !t && d === t) return el('div', { class: 'pair' }, unclear(d));
  add(d, 'day', i => DAY[i]); add(t, 'time', hourName);
  return el('div', { class: 'pair' }, c.map(([a, b]) => el('div', null, el('small', null, a), b)));
}

// ---- the two item lists ------------------------------------------------------
// The change in price: now against yesterday's average, and once there are two weeks of prices,
// the last seven days against the seven before.
// null = not enough prices. Jumpy = odd listings swing the price too much for a fair percent.
// Clear changes, once there are two weeks: nearly every newer day beats the older ones.
const WEEKS = DAYS >= 14;
const TREND_NAME = WEEKS ? 'Since last week' : 'Since yesterday';
const far = (a, b) => Math.max(a, b) > 2 * Math.min(a, b);
const since = (r, old) => r[1] < 10 || r[12] == null || old == null ? null : { change: r[12] / old - 1, jumpy: far(r[12], old), clear: 0 };
function trend(r) {
  if (!WEEKS) return since(r, r[8][1]);
  if (r[1] < 10) return null;
  const some = a => a.filter(v => v != null), now = some(r[8].slice(0, 7)), old = some(r[8].slice(7, 14));
  if (now.length < 5 || old.length < 5) return null;
  // The middle price of each week, so one silly listing doesn't make a trend.
  const middle = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const odd = a => a.filter(v => far(v, middle(a))).length > a.length / 4;
  const change = middle(now) / middle(old) - 1;
  if (odd(now) || odd(old)) return { change, jumpy: true, clear: 0 };
  const higher = now.flatMap(a => old.map(b => a > b ? 1 : a < b ? 0 : 0.5)), share = higher.reduce((x, y) => x + y, 0) / higher.length;
  return { change, clear: change >= 0.05 && share >= 0.96 ? 1 : change <= -0.05 && share <= 0.04 ? -1 : 0 };
}
// Materials by kind, and the professions that gather or use them.
const MATERIALS = {
  herbs: `Peacebloom, Silverleaf, Earthroot, Mageroyal, Swiftthistle, Briarthorn, Stranglekelp, Bruiseweed, Wild Steelbloom, Grave Moss, Kingsblood,
    Liferoot, Fadeleaf, Goldthorn, Khadgar's Whisker, Wintersbite, Firebloom, Purple Lotus, Arthas' Tears, Sungrass, Blindweed, Ghost Mushroom,
    Gromsblood, Golden Sansam, Dreamfoil, Mountain Silversage, Plaguebloom, Icecap, Black Lotus, Wildvine,
    Frilled Lichen, Rosecap, Stranglevine, Marefoil, Demonsage, Death Lotus, Commonplace Herb Seeds, Uncommon Herb Seeds, Unusual Herb Seeds, Scarce Herb Seeds`,
  ore: `Copper Ore, Tin Ore, Silver Ore, Iron Ore, Gold Ore, Mithril Ore, Truesilver Ore, Thorium Ore, Dark Iron Ore, Rough Stone, Coarse Stone,
    Heavy Stone, Solid Stone, Dense Stone, Heavy Thorium Ore, Pyrite, Bauxite, Pitchblende, Incendicite Ore, Indurium Ore, Lesser Bloodstone Ore`,
  bars: `Copper Bar, Tin Bar, Bronze Bar, Silver Bar, Iron Bar, Steel Bar, Gold Bar, Mithril Bar, Truesilver Bar, Thorium Bar, Dark Iron Bar, Heavy Thorium Bar, Azerothium Bar`,
  gems: `Tigerseye, Malachite, Shadowgem, Moss Agate, Lesser Moonstone, Jade, Citrine, Aquamarine, Star Ruby, Blue Sapphire, Large Opal,
    Azerothian Diamond, Huge Emerald, Arcane Crystal, Torbernite, Blood of the Mountain, Black Vitriol`,
  leather: `Ruined Leather Scraps, Light Leather, Medium Leather, Heavy Leather, Thick Leather, Rugged Leather, Light Hide, Medium Hide, Heavy Hide,
    Thick Hide, Rugged Hide, Turtle Scale, Scorpid Scale, Heavy Scorpid Scale, Devilsaur Leather, Warbear Leather, Chimera Leather, Frostsaber Leather,
    Black Whelp Scale, Red Whelp Scale, Green Whelp Scale, Pristine Leather, Pristine Hide, Pristine Scale, Fel Leather, Fel Hide, Shadowcat Hide,
    Thick Wolfhide, Deviate Scale, Perfect Deviate Scale, Worn Dragonscale, Green Dragonscale, Blue Dragonscale, Red Dragonscale, Black Dragonscale,
    Scale of Onyxia, Core Leather`,
  cloth: `Linen Cloth, Wool Cloth, Silk Cloth, Mageweave Cloth, Runecloth, Felcloth, Mooncloth`,
  tailoring: `Bolt of Linen Cloth, Bolt of Woolen Cloth, Bolt of Silk Cloth, Bolt of Mageweave, Bolt of Runecloth, Spider's Silk, Thick Spider's Silk,
    Shadow Silk, Ironweb Spider Silk`,
  dust: `Strange Dust, Soul Dust, Vision Dust, Dream Dust, Illusion Dust, Lesser Magic Essence, Greater Magic Essence, Lesser Astral Essence,
    Greater Astral Essence, Lesser Mystic Essence, Greater Mystic Essence, Lesser Nether Essence, Greater Nether Essence, Lesser Eternal Essence,
    Greater Eternal Essence, Small Glimmering Shard, Large Glimmering Shard, Small Glowing Shard, Large Glowing Shard, Small Radiant Shard,
    Large Radiant Shard, Small Brilliant Shard, Large Brilliant Shard, Nexus Crystal`,
  elements: `Elemental Air, Elemental Earth, Elemental Fire, Elemental Water, Essence of Air, Essence of Earth, Essence of Fire, Essence of Water,
    Essence of Undeath, Living Essence`,
  powder: `Rough Blasting Powder, Coarse Blasting Powder, Heavy Blasting Powder, Solid Blasting Powder, Dense Blasting Powder`,
  fish: `Raw Brilliant Smallfish, Raw Slitherskin Mackerel, Raw Longjaw Mud Snapper, Raw Bristle Whisker Catfish, Raw Mithril Head Trout, Raw Redgill,
    Raw Rockscale Cod, Raw Spotted Yellowtail, Raw Glossy Mightfish, Raw Nightfin Snapper, Raw Plated Armorfish, Raw Sunscale Salmon,
    Raw Whitescale Salmon, Raw Winter Squid, Raw Sagefish, Raw Greater Sagefish, Raw Rainbow Fin Albacore, Raw Spinefin Halibut, Large Raw Mightfish, Raw Loch Frenzy, Raw Summer Bass,
    Darkclaw Lobster, Lightning Eel, Deviate Fish, Whimsyfin`,
  oilfish: `Oily Blackmouth, Firefin Snapper, Stonescale Eel`,
  meat: `Bear Meat, Big Bear Meat, Chunk of Boar Meat, Clam Meat, Tangy Clam Meat, Zesty Clam Meat, Coyote Meat, Crawler Meat, Crocolisk Meat,
    Tender Crocolisk Meat, Tender Crab Meat, Giant Egg, Small Egg, Raptor Egg, Heavy Kodo Meat, Kodo Meat, Lean Wolf Flank, Stringy Wolf Meat, Tender Wolf Meat,
    Lion Meat, Mystery Meat, Red Wolf Meat, Sandworm Meat, Stag Meat, Strider Meat, Stringy Vulture Meat, Tiger Meat, Turtle Meat, White Spider Meat,
    Boar Ribs, Crag Boar Rib, Haunch of Meat, Giant Clam Meat, Goretusk Liver, Goretusk Snout`,
};
const PROFESSIONS = {
  Alchemy: 'herbs oilfish elements', Blacksmithing: 'ore bars gems elements', Cooking: 'fish meat', Enchanting: 'dust elements', Engineering: 'ore bars gems powder',
  'First Aid': 'cloth', Fishing: 'fish oilfish', Herbalism: 'herbs', Leatherworking: 'leather', Mining: 'ore bars gems', Skinning: 'leather', Tailoring: 'cloth tailoring',
};
// The Gathering tab, by profession. Trophy catches like "15 Pound Salmon" count as fish.
const GATHERED = { herbs: ['Herbalism', 'herbs'], ore: ['Mining', 'ore gems bars'], leather: ['Skinning', 'leather'], fish: ['Fishing', 'fish oilfish'] };
GATHERED.all = ['All gathering', Object.values(GATHERED).map(g => g[1]).join(' ')];
const namesOf = kinds => new Set(kinds.split(' ').flatMap(k => MATERIALS[k].split(',').map(n => n.trim())));
const materialsFor = p => namesOf(PROFESSIONS[p]);
// Typing a kind works in the Gathering search too, such as "gems" or "bars".
const KINDS = { herbs: 'herb herbs', ore: 'ore ores', gems: 'gem gems', bars: 'bar bars', leather: 'leather hide hides scale scales', fish: 'fish', oilfish: 'fish' };
const kindWords = new Map(Object.keys(KINDS).flatMap(k => [...namesOf(k)].map(n => [n, (/ Stone$/.test(n) ? 'stone stones' : KINDS[k]).split(' ')])));
const allKinds = new Set([...kindWords.values()].flat());
function gatherMatch(name, word) {
  if (!allKinds.has(word)) return plain(name, word);
  return (kindWords.get(name) || ['fish']).includes(word) || (' ' + name.toLowerCase()).includes(' ' + word);
}
function gathered(kind) {
  const names = namesOf(GATHERED[kind][1]), trophies = kind === 'fish' || kind === 'all';
  return r => names.has(r[0]) || trophies && /^\d+ Pound /.test(r[0]);
}
// The Professions tab: what each profession makes. Enchanting also gets its dusts, essences and shards.
const CRAFTED = {
  'Alchemy': `Alchemy Laboratory | Arcane Elixir | Arcanite Bar | Blackmouth Oil | Catseye Draught | Caustic Smog Potion | Cerulean Dye | Cleric's Elixir |
    Discolored Healing Potion | Distilled Firewater | Dragonfire Potion | Draught of Detect Demon | Draught of Detect Lesser Invisibility | Draught of
    Detect Undead | Draught of Dream Vision | Draught of Greater Water Breathing | Draught of Water Breathing | Draught of Water Walking | Dreamless Sleep
    Potion | Elixir of Agility | Elixir of Brute Force | Elixir of Cunning | Elixir of Defense | Elixir of Ferocity | Elixir of Fire Power | Elixir of
    Fortitude | Elixir of Frost Power | Elixir of Giant Growth | Elixir of Greater Agility | Elixir of Greater Defense | Elixir of Greater Fortitude |
    Elixir of Greater Intellect | Elixir of Greater Spirit | Elixir of Greater Strength | Elixir of Holy Power | Elixir of Intellect | Elixir of Lesser
    Agility | Elixir of Lesser Defense | Elixir of Lesser Fortitude | Elixir of Lesser Intellect | Elixir of Lesser Spirit | Elixir of Minor Agility |
    Elixir of Minor Defense | Elixir of Minor Force | Elixir of Minor Fortitude | Elixir of Minor Spirit | Elixir of Minor Strength | Elixir of Nature
    Power | Elixir of Sages | Elixir of Shadow Power | Elixir of Spirit | Elixir of Strength | Elixir of Wicked Regeneration | Elixir of Wisdom | Elixir
    of the Grizzly | Elixir of the Mongoose | Elixir of the Owl | Elixir of the Phalanx | Elixir of the Sages | Elixir of the Whale | Fermenter | Fire Oil
    | Fire Protection Potion | Flask of Chromatic Resistance | Flask of Distilled Wisdom | Flask of Natural Accuracy | Flask of Natural Aggression | Flask
    of Natural Precision | Flask of Natural Swiftness | Flask of Petrification | Flask of Supreme Power | Flask of the Titans | Free Action Potion |
    Frenzy Potion | Frost Oil | Frost Protection Potion | Ghost Dye | Gift of Arthas | Goblin Rocket Fuel | Great Rage Potion | Greater Arcane Elixir |
    Greater Arcane Protection Potion | Greater Cleric's Elixir | Greater Discolored Healing Potion | Greater Fire Protection Potion | Greater Frenzy
    Potion | Greater Frost Protection Potion | Greater Mageblood Elixir | Greater Mana Potion | Greater Mender's Potion | Greater Nature Protection Potion
    | Greater Shadow Protection Potion | Greater Spellblasting Potion | Greater Stoneshield Potion | Holy Protection Potion | Invisibility Potion |
    Legionite Bar | Lesser Arcane Elixir | Lesser Cleric's Elixir | Lesser Discolored Healing Potion | Lesser Frenzy Potion | Lesser Invisibility Potion |
    Lesser Mageblood Elixir | Lesser Mana Potion | Lesser Mender's Potion | Lesser Spellblasting Potion | Lesser Stoneshield Potion | Lesser Troll's Blood
    Elixir | Limited Invulnerability Potion | Magenta Dye | Magic Resistance Potion | Major Discolored Healing Potion | Major Frenzy Potion | Major Mana
    Potion | Major Mender's Potion | Major Rejuvenation Potion | Major Spellblasting Potion | Mana Potion | Mana Well | Mender's Potion | Mighty Rage
    Potion | Minor Arcane Elixir | Minor Cleric's Elixir | Minor Discolored Healing Potion | Minor Frenzy Potion | Minor Mageblood Elixir | Minor Magic
    Resistance Potion | Minor Mana Potion | Minor Mender's Potion | Minor Rejuvenation Potion | Minor Spellblasting Potion | Minor Troll's Blood Elixir |
    Nature Protection Potion | Oil of Immolation | Potion of Beast Slaying | Potion of Elemental Purging | Potion of Predatory Senses | Potion of Venomous
    Blood | Rage Potion | Shadow Oil | Shadow Protection Potion | Spellblasting Potion | Stonescale Oil | Sulfuric Acid | Superior Discolored Healing
    Potion | Superior Frenzy Potion | Superior Mana Potion | Superior Mender's Potion | Superior Spellblasting Potion | Swiftness Potion | Swim Speed
    Potion | Troll's Blood Elixir | Viridian Dye | Wildvine Potion`,
  'Blacksmithing': `Anvil | Arcanite Champion | Arcanite Reaper | Arcanite Rod | Arcanite Skeleton Key | Azure Skyforged Chain | Azure Skyforged Chainmail | Azure
    Skyforged Gauntlets | Azure Skyforged Greaves | Azure Skyforged Helm | Azure Skyforged Legguards | Azure Skyforged Pauldrons | Azure Skyforged
    Wristguards | Barbaric Iron Boots | Barbaric Iron Breastplate | Barbaric Iron Gloves | Barbaric Iron Helm | Barbaric Iron Shoulders | Big Black Mace |
    Big Bronze Knife | Blazing Rapier | Blessed Plate Belt | Blessed Plate Boots | Blessed Plate Bracers | Blessed Plate Chest | Blessed Plate Gauntlet |
    Blessed Plate Helm | Blessed Plate Leggings | Blessed Plate Pauldrons | Blight | Blue Glittering Axe | Bold Dirk | Brass Knuckles | Bronze Axe |
    Bronze Battle Axe | Bronze Dory | Bronze Greatsword | Bronze Mace | Bronze Shortsword | Bronze Warhammer | Charged Mithril Battleaxe | Cloudy
    Skyforged Chain | Cloudy Skyforged Chainmail | Cloudy Skyforged Gauntlets | Cloudy Skyforged Greaves | Cloudy Skyforged Helm | Cloudy Skyforged
    Legguards | Cloudy Skyforged Pauldrons | Cloudy Skyforged Wristguards | Clutchlord's Grips | Coarse Grinding Stone | Coarse Sharpening Stone | Coarse
    Weightstone | Copper Axe | Copper Battle Axe | Copper Bracers | Copper Chain Belt | Copper Chain Boots | Copper Chain Pants | Copper Chain Vest |
    Copper Claymore | Copper Dagger | Copper Mace | Copper Rod | Copper Shortsword | Crusader's Boots | Dark Iron Pulverizer | Dark Iron Shoulders | Dark
    Iron Sunderer | Darkrune Breastplate | Darkrune Gauntlets | Darkrune Helm | Dawn's Edge | Dazzling Mithril Rapier | Deadly Bronze Poniard | Demon
    Forged Breastplate | Dense Grinding Stone | Dense Sharpening Stone | Dense Weightstone | Depleted Thorium Sabatons | Ebon Shiv | Edge of Winter |
    Elemental Sharpening Stone | Enchanted Battlehammer | Enchanted Thorium Breastplate | Enchanted Thorium Helm | Enchanted Thorium Leggings | Evergreen
    Shield | Fiery Plate Gauntlets | Forest Defender's Axe | Frost Tiger Blade | Frostguard | Gauntlets of Glory | Gemmed Copper Gauntlets | Girdle of the
    Dawn | Glinting Steel Dagger | Gloves of the Dawn | Golden Iron Destroyer | Golden Rod | Golden Scale Boots | Golden Scale Bracers | Golden Scale Coif
    | Golden Scale Cuirass | Golden Scale Gauntlets | Golden Scale Leggings | Golden Scale Shoulders | Golden Skeleton Key | Goregasher Grips | Greaves of
    Glory | Green Iron Boots | Green Iron Bracers | Green Iron Gauntlets | Green Iron Hauberk | Green Iron Helm | Green Iron Leggings | Green Iron
    Shoulders | Greenhammer | Handguards of Glory | Hard Gold Boots | Hard Gold Bracers | Hard Gold Coif | Hard Gold Cuirass | Hard Gold Gauntlet | Hard
    Gold Leggings | Hard Gold Pauldrons | Hardened Iron Shortsword | Heartseeker | Heavy Bronze Mace | Heavy Copper Broadsword | Heavy Copper Maul | Heavy
    Grinding Stone | Heavy Mithril Axe | Heavy Mithril Boots | Heavy Mithril Breastplate | Heavy Mithril Gauntlet | Heavy Mithril Helm | Heavy Mithril
    Pants | Heavy Mithril Shoulder | Heavy Sharpening Stone | Heavy Thorium Gauntlets | Heavy Timbermaw Belt | Heavy Weightstone | Huge Thorium Battleaxe
    | Imperial Plate Belt | Imperial Plate Boots | Imperial Plate Bracers | Imperial Plate Chest | Imperial Plate Gauntlets | Imperial Plate Helm |
    Imperial Plate Leggings | Imperial Plate Shoulders | Inlaid Mithril Cylinder | Iridescent Hammer | Iron Buckle | Iron Counterweight | Iron Fists |
    Iron Morningstar | Iron Shield Spike | Ironforge Breastplate | Ironwood Blade | Jade Serpentblade | Justice Epaulets | Justice Gauntlets | Justice
    Greaves | Justice Leggings | Justice Legguards | Justice Legplates | Justice Pauldrons | Justice Sabatons | Justice Spaulders | Legguards of Glory |
    Legplates of Glory | Lionheart Helm | Martyr's Legplates | Massive Iron Axe | Master Forge | Masterwork Stormhammer | Mighty Iron Hammer | Mithril
    Claws | Mithril Claymore | Mithril Coif | Mithril Plate Bracers | Mithril Plate Pants | Mithril Plate Shoulders | Mithril Shield Spike | Mithril
    Shortsword | Mithril Spurs | Mithril Stiletto | Mithril Warhammer | Moonsteel Broadsword | Orcish War Leggings | Ornate Mithril Boots | Ornate Mithril
    Breastplate | Ornate Mithril Gloves | Ornate Mithril Helm | Ornate Mithril Pants | Ornate Mithril Shoulders | Patterned Bronze Bracers | Pauldrons of
    Glory | Pearl-handled Dagger | Persuader | Phantom Blade | Polished Steel Boots | Radiant Belt | Radiant Boots | Radiant Breastplate | Radiant Circlet
    | Radiant Gloves | Radiant Leggings | Rough Bronze Boots | Rough Bronze Cuirass | Rough Bronze Leggings | Rough Bronze Shoulders | Rough Copper Chain
    Boots | Rough Copper Vest | Rough Grinding Stone | Rough Sharpening Stone | Rough Weightstone | Runed Copper Belt | Runed Copper Bracers | Runed
    Copper Breastplate | Runed Copper Gauntlets | Runed Copper Pants | Runed Mithril Hammer | Runic Plate Helm | Runic Plate Leggings | Sabatons of Glory
    | Sageblade | Searing Golden Blade | Serenity | Shadow Crescent Axe | Sharpening Wheel | Shining Mithril Boots | Shining Mithril Breastplate | Shining
    Mithril Gauntlet | Shining Mithril Helm | Shining Mithril Pants | Shining Mithril Pauldrons | Shining Silver Breastplate | Shoulders of Glory | Silver
    Rod | Silver Skeleton Key | Silvered Bronze Boots | Silvered Bronze Breastplate | Silvered Bronze Gauntlets | Silvered Bronze Leggings | Silvered
    Bronze Shoulders | Solid Grinding Stone | Solid Iron Maul | Solid Sharpening Stone | Solid Weightstone | Stalwart Helm | Steel Breastplate | Steel
    Plate Helm | Steel Spear | Steel Weapon Chain | Sterling Silver Boots | Sterling Silver Breastplate | Sterling Silver Gauntlet | Sterling Silver
    Leggings | Sterling Silver Shoulders | Stronghold Gauntlets | The Shatterer | Thick War Axe | Thorium Armor | Thorium Belt | Thorium Boots | Thorium
    Bracers | Thorium Helm | Thorium Leggings | Thorium Poleaxe | Thorium Shield Spike | Truesilver Breastplate | Truesilver Champion | Truesilver
    Gauntlets | Truesilver Rod | Truesilver Skeleton Key | Volcanic Hammer | Whitesoul Helm | Wicked Mithril Blade`,
  'Cooking': `Baked Salmon | Barbecued Buzzard Wing | Basic Campfire Kit | Bat Hachee | Bear Brisket | Bear Bruscitti | Beer Basted Boar Ribs | Big Bear Steak |
    Blood Sausage | Boiled Clams | Breakfast Omelette | Brilliant Smallfish | Briny Seafood Stew | Bristle Whisker Catfish | Calcified Smoothie | Carrion
    Surprise | Charred Wolf Meat | Clam Chowder | Clam Linguine | Clamlette Surprise | Cooked Crab Claw | Cooked Glossy Mightfish | Cookie's Feast |
    Coyote Steak | Crab Cake | Crispy Bat Wing | Crispy Lizard Tail | Crocolisk Gumbo | Crocolisk Steak | Curiously Tasty Omelet | Dig Rat Stew |
    Dragonbreath Chili | Dry Pork Ribs | Egg Nog | Expert Campfire Kit | Filet of Redgill | Fillet of Frenzy | Flank au Poivre | Giant Clam Scorcho |
    Giant Scrambled Eggs | Gingerbread Cookie | Goblin Deviled Clams | Goldthorn Tea | Gooey Spider Cake | Goretusk Liver Pie | Grilled Squid | Heavy
    Crocolisk Stew | Heavy Kodo Stew | Herb Baked Egg | Hot Lion Chops | Hot Wolf Ribs | Iron Oven | Journeyman Campfire Kit | Jungle Stew | Kaldorei
    Spider Kabob | Lean Venison | Lean Wolf Steak | Lobster Stew | Loch Frenzy Delight | Longjaw Mud Snapper | Mightfish Steak | Mithril Head Trout |
    Monster Omelet | Mrrggl Smrrthle | Murloc Fin Soup | Mystery Stew | Nightfin Soup | Peace Tea | Pincer Bites | Plain Ol' Paletusk | Plated Armorfish |
    Poached Sunscale Salmon | Prehistoric Pulled Raptor | Raging Raptor Ribs | Rainbow Fin Albacore | Raptor Rouladen | Redridge Goulash | Roast Raptor |
    Roasted Boar Meat | Roasted Kodo Meat | Rockscale Cod | Root Tea | Royal Tea | Runn Tum Tuber Surprise | Sage's Tea | Sagefish Delight | Savory
    Deviate Delight | Savory Stag Sliders | Savory Turtle Stew | Savory Whimsyfin Delight | Scorpid Surprise | Seasoned Wolf Kabob | Skywall Souffle |
    Slimy Smoothie | Slitherskin Mackerel | Smoked Bear Meat | Smoked Desert Dumplings | Smoked Sagefish | Soothing Turtle Bisque | Spiced Chili Crab |
    Spiced Wolf Meat | Spicy Smoothie | Spider Sausage | Spinefin Halibut | Spotted Yellowtail | Steaming Stag Steak | Strider Stew | Succulent Pork Ribs
    | Sunny Tea | Sweetpaw Jam | Swiftstrike Steak | Tasty Lion Steak | Tasty Raptor Bites | Tender Wolf Steak | Thistle Tea | Triage Tea | Twice-Spiced
    Raptor Slice | Undermine Clam Chowder | Venomous Smoothie | Westfall Stew | Wicked Smoothie`,
  'Enchanting': `Arcane Forge | Arcane Salvager | Dreambough Wand | Enchanted Leather | Enchanted Lute | Enchanted Thorium Bar | Greater Eternal Wand | Greater Magic
    Wand | Greater Mystic Wand | Idol of Swiftness | Idol of the Ursine Twins | Lesser Eternal Wand | Lesser Magic Wand | Lesser Mana Oil | Lesser Mystic
    Wand | Lesser Wizard Oil | Libram of Infusion | Minor Mana Oil | Minor Wizard Oil | Mote of Magic | Novice's Practice Wand | Steadfast Libram | Torch
    of Light | Totem of Urgency | Twisted Nether Wand | Wizard Oil`,
  'Engineering': `9-60 Battery Pack | Accurate Scope | Advanced Target Dummy | Anarchist's Workbench | Aquadynamic Fish Attractor | Aquadynamic Fish Lens | Arcane Bomb
    | Arcanite Dragonling | Arclight Spanner | Big Bronze Bomb | Big Iron Bomb | Blue Firework | Bright-Eye Goggles | Bronze Framework | Bronze Tube |
    Catseye Ultra Goggles | Centaur Banner Deployment Device | Coarse Blasting Powder | Coarse Dynamite | Compact Critter Carrier | Compact Harvest Reaper
    Kit | Copper Modulator | Copper Tube | Crafted Heavy Shot | Crafted Light Shot | Crafted Solid Shot | Craftsman's Monocle | Crude Scope | Dark Iron
    Bomb | Dark Iron Rifle | Deadly Blunderbuss | Deadly Scope | Deepdive Helmet | Delicate Arcanite Converter | Dense Blasting Powder | Dense Dynamite |
    Dimensional Ripper - Everlook | Dimensional Transporter - Mt. Hyjal | Discombobulator Ray | EZ and SAF Field Transporter: Mt. Hyjal | EZ-Thro Bronze
    Mortar | EZ-Thro Copper Bomb XL | EZ-Thro Dark Bomb | EZ-Thro Field Transporter: Gadgetzan | EZ-Thro Fireproof Fuse | EZ-Thro Grenade | EZ-Thro Mana
    Bomb | EZ-Thro Shell | EZ-Thro Thorium Grenade | EZ-Thro Tru-Trigger | EZ-Thro Wrap | Explosive Sheep | Field Repair Bot 74A | Fire Goggles | Flame
    Deflector | Flash Bomb | Flying Tiger Goggles | Force Reactive Disk | Gnomish Alarm-O-Bot | Gnomish Cloaking Device | Gnomish Harm Prevention Belt |
    Gnomish Mind Control Cap | Gnomish Net-o-Matic Projector | Gnomish Rocket Boots | Gnomish Shrink Ray | Gnomish Universal Remote | Goblin Jumper Cables
    | Goblin Jumper Cables XL | Goblin Land Mine | Goblin Mortar | Goblin Rocket Boots | Goblin Rocket Helmet | Goblin Sapper Charge | Gold Power Core |
    Green Firework | Green Lens | Green Tinted Goggles | Gyrochronatom | Gyrofreeze Ice Reflector | Gyromatic Micro-Adjustor | Handful of Copper Bolts |
    Heavy Blasting Powder | Heavy Dynamite | Hi-Explosive Bomb | Hi-Impact Mithril Slugs | Hoof-Shaped Foot Pedal | Hyper Deluxe Sniper Rifle Mk XVII |
    Hyper-Radiant Flame Reflector | Ice Deflector | Iron Grenade | Iron Strut | Large Copper Bomb | Large Seaforium Charge | Lifelike Mechanical Toad |
    Lil' Smoky | Lovingly Crafted Boomstick | Major Recombobulator | Master Engineer's Goggles | Masterwork Target Dummy | Mechanical Dragonling |
    Mechanical Repair Kit | Mechanical Squirrel Box | Minor Recombobulator | Mithril Blunderbuss | Mithril Casing | Mithril Frag Bomb | Mithril Gyro-Shot
    | Mithril Heavy-bore Rifle | Mithril Mechanical Dragonling | Mithril Tube | Moonsight Rifle | No Slip SAF-T Padding | Ornate Spyglass | Parachute
    Cloak | Pet Bombling | Portable Bronze Mortar | Powerful Seaforium Charge | Practice Lock | Reagent Bot | Red Firework | Repair Bot | Rose Colored
    Goggles | Rough Blasting Powder | Rough Boomstick | Rough Copper Bomb | Rough Dynamite | SAF-T Bell | SAF-T Bomb | SAF-T Bronze Bomb | SAF-T Casing |
    SAF-T Clever Dynamite | SAF-T Copper Bomb | SAF-T Disposable Parachute | SAF-T Dynamite | SAF-T Emergency Ripper: Everlook | SAF-T Jumbo Dynamite |
    SAF-T Tabs | SAF-T Tube | SAF-T Ultra Precision Scope | Salt Shaker | Sandpaper | Shadow Goggles | Shafety Sheep | Silver Contact | Silver-plated
    Shotgun | Small Bronze Bomb | Small Seaforium Charge | Snake Burst Firework | Sniper Scope | Snowmaster 9000 | Solid Blasting Powder | Solid Dynamite
    | Spellpower Goggles Xtreme | Spellpower Goggles Xtreme Plus | Standard Scope | Stealthman 52 | Steam Tonk Controller | Swiftfeather Arrow |
    Swiftstrike Shot | Target Dummy | The Big One | Thorium Grenade | Thorium Rifle | Thorium Shells | Thorium Tube | Thorium Widget | Tranquil Mechanical
    Yeti | Tru-Trigger Frag Bomb | Truesilver Transformer | Ultra-Flash Shadow Reflector | Ultralight Goblin Glider | Ultrasafe Rechargeable Battery |
    Unsanctified Grenade | Unstable Trigger | Whirring Bronze Gizmo | World Enlarger`,
  'First Aid': `Anti-Venom | Clever Poultice | First Aid Kit | Greater Healing Potion | Healing Potion | Heavy Linen Bandage | Heavy Mageweave Bandage | Heavy
    Runecloth Bandage | Heavy Silk Bandage | Heavy Wool Bandage | Leather Tourniquet | Lesser Healing Potion | Linen Bandage | Mageweave Bandage | Major
    Healing Potion | Minor Healing Potion | Plague Doctor's Laboratory | Potent Anti-Venom | Powerful Anti-Venom | Powerful Poultice | Runecloth Bandage |
    Silk Bandage | Simple Poultice | Strong Anti-Venom | Superior Healing Potion | Superior Poultice | Surgical Tourniquet | Toxin Study | Wool Bandage |
    Woolen Tourniquet`,
  'Leatherworking': `Azure Gustwoven Belt | Azure Gustwoven Boots | Azure Gustwoven Bracers | Azure Gustwoven Gloves | Azure Gustwoven Harness | Azure Gustwoven Hood |
    Azure Gustwoven Spaulders | Azure Gustwoven Trousers | Azure Windraveled Armguards | Azure Windraveled Cover | Azure Windraveled Drapes | Azure
    Windraveled Footwraps | Azure Windraveled Jerkin | Azure Windraveled Mitts | Azure Windraveled Pants | Azure Windraveled Strap | Barbaric Belt |
    Barbaric Bracers | Barbaric Gloves | Barbaric Harness | Barbaric Leggings | Barbaric Shoulders | Big Voodoo Cloak | Big Voodoo Mask | Big Voodoo Pants
    | Big Voodoo Robe | Bileblister Boots | Black Dragonscale Breastplate | Black Dragonscale Helm | Black Dragonscale Leggings | Black Dragonscale
    Shoulders | Black Whelp Cloak | Black Whelp Tunic | Blue Dragonscale Breastplate | Blue Dragonscale Helm | Blue Dragonscale Leggings | Blue
    Dragonscale Shoulders | Blue Suede Armor | Blue Suede Belt | Blue Suede Bracers | Blue Suede Gloves | Blue Suede Hat | Blue Suede Pants | Blue Suede
    Shoes | Blue Suede Shoulders | Broodwatcher's Treaders | Camp Tent | Charged Scorpid Belt | Charged Scorpid Boots | Charged Scorpid Bracers | Charged
    Scorpid Gauntlets | Charged Scorpid Helm | Charged Scorpid Leggings | Charged Scorpid Shoulders | Charged Scorpid Vest | Chimeric Boots | Chimeric
    Gloves | Chimeric Leggings | Chimeric Vest | Chromatic Cloak | Cloudy Gustwoven Belt | Cloudy Gustwoven Boots | Cloudy Gustwoven Bracers | Cloudy
    Gustwoven Gloves | Cloudy Gustwoven Harness | Cloudy Gustwoven Hood | Cloudy Gustwoven Spaulders | Cloudy Gustwoven Trousers | Cloudy Windraveled
    Armguards | Cloudy Windraveled Cover | Cloudy Windraveled Drapes | Cloudy Windraveled Footwraps | Cloudy Windraveled Jerkin | Cloudy Windraveled Mitts
    | Cloudy Windraveled Pants | Cloudy Windraveled Strap | Comfortable Leather Hat | Cured Heavy Hide | Cured Light Hide | Cured Medium Hide | Cured
    Rugged Hide | Cured Thick Hide | Dark Leather Belt | Dark Leather Cloak | Dark Leather Gloves | Dark Leather Pants | Dark Leather Shoulders | Dark
    Leather Tunic | Dawn Armor | Dawn Treaders | Deviate Scale Belt | Deviate Scale Cloak | Deviate Scale Gloves | Devilsaur Gauntlets | Devilsaur
    Leggings | Dragonscale Breastplate | Dragonscale Gauntlets | Dusky Belt | Dusky Boots | Dusky Bracers | Dusky Leather Armor | Dusky Leather Leggings |
    Earthen Leather Shoulders | Embossed Leather Boots | Embossed Leather Cloak | Embossed Leather Gloves | Embossed Leather Pants | Embossed Leather Vest
    | Feathered Breastplate | Fine Leather Belt | Fine Leather Boots | Fine Leather Cloak | Fine Leather Gloves | Fine Leather Pants | Fine Leather Tunic
    | Fletcher's Gloves | Forceful Heavy Armor Kit | Forceful Medium Armor Kit | Forceful Rugged Armor Kit | Forceful Thick Armor Kit | Frost Leather
    Cloak | Frostsaber Boots | Frostsaber Gloves | Frostsaber Leggings | Frostsaber Tunic | Gauntlets of the Sea | Gem-studded Leather Belt | Gloves of
    the Greatfather | Golden Mantle of the Dawn | Gray Leather Boots | Green Dragonscale Breastplate | Green Dragonscale Gauntlets | Green Dragonscale
    Leggings | Green Leather Armor | Green Leather Belt | Green Leather Bracers | Green Whelp Armor | Green Whelp Bracers | Grimstitch Boots | Grimstitch
    Gloves | Grimstitch Pants | Grimstitch Spaulders | Grovekeeper Boots | Grovekeeper Kilt | Grovekeeper Leggings | Grovekeeper Legguards | Grovekeeper
    Pauldrons | Grovekeeper Sandals | Grovekeeper Spaulders | Grovekeeper Stompers | Grovekeeper Treads | Grovekeeper Trousers | Guardian Armor | Guardian
    Belt | Guardian Cloak | Guardian Gloves | Guardian Leather Bracers | Guardian Pants | Handstitched Leather Belt | Handstitched Leather Boots |
    Handstitched Leather Bracers | Handstitched Leather Cloak | Handstitched Leather Pants | Handstitched Leather Vest | Heavy Armor Kit | Heavy Earthen
    Gloves | Heavy Leather | Heavy Leather Ammo Pouch | Heavy Leather Ball | Heavy Quiver | Heavy Scorpid Belt | Heavy Scorpid Boots | Heavy Scorpid
    Bracers | Heavy Scorpid Helm | Heavy Scorpid Leggings | Heavy Scorpid Shoulders | Heavy Scorpid Vest | Heavy Timbermaw Boots | Helm of Fire | Helm of
    the Great Chief | Herbalist's Gloves | Hide of the Wild | Hillman's Belt | Hillman's Cloak | Hillman's Leather Boots | Hillman's Leather Gloves |
    Hillman's Leather Vest | Hillman's Shoulders | Hivethrasher's Boots | Invulnerable Mail | Ironfeather Breastplate | Ironfeather Leggings | Ironfeather
    Shoulders | Kodo Hide Bag | Light Armor Kit | Light Leather | Light Leather Bracers | Light Leather Pants | Light Leather Quiver | Light Leather
    Reagent Bag | Living Breastplate | Living Crown | Living Leggings | Living Shoulders | Medium Armor Kit | Medium Leather | Might of the Timbermaw |
    Mongoose Boots | Moonglow Vest | Murloc Scale Belt | Murloc Scale Bracers | Murloc Scale Breastplate | Mystic Heavy Armor Kit | Mystic Medium Armor
    Kit | Mystic Rugged Armor Kit | Mystic Thick Armor Kit | Nightscape Boots | Nightscape Cloak | Nightscape Headband | Nightscape Pants | Nightscape
    Shoulders | Nightscape Tunic | Nimble Leather Gloves | Onyxia Scale Cloak | Pilferer's Gloves | Pristine Scorpid Leggings | Quickdraw Quiver | Raptor
    Hide Belt | Raptor Hide Harness | Red Dragonscale Breastplate | Red Dragonscale Leggings | Red Whelp Gloves | Rugged Armor Kit | Rugged Leather |
    Rugged Leather Pants | Runic Leather Armor | Runic Leather Belt | Runic Leather Bracers | Runic Leather Gauntlets | Runic Leather Headband | Runic
    Leather Pants | Runic Leather Shoulders | Scalegut Treaders | Shadowskin Gloves | Shifting Cloak | Small Leather Ammo Pouch | Spiritcaller Boots |
    Spiritcaller Greaves | Spiritcaller Grips | Spiritcaller Kilt | Spiritcaller Leggings | Spiritcaller Pants | Spiritcaller Spaulders | Spiritcaller
    Treads | Storm Gauntlets | Stormshroud Armor | Stormshroud Gloves | Stormshroud Pants | Stormshroud Shoulders | Supple Scorpid Belt | Supple Scorpid
    Boots | Supple Scorpid Bracers | Supple Scorpid Helm | Supple Scorpid Leggings | Supple Scorpid Sabatons | Supple Scorpid Shoulders | Supple Scorpid
    Vest | Swift Boots | Tanning Rack | Thick Armor Kit | Thick Leather | Thick Leather Ammo Pouch | Thick Murloc Armor | Timbermaw Brawlers | Timbermaw
    Tunic | Tooled Leather Armor | Tooled Leather Belt | Tooled Leather Boots | Tooled Leather Bracers | Tooled Leather Crown | Tooled Leather Epaulets |
    Tooled Leather Gauntlets | Tooled Leather Pants | Tough Scorpid Boots | Tough Scorpid Bracers | Tough Scorpid Breastplate | Tough Scorpid Gloves |
    Tough Scorpid Helm | Tough Scorpid Leggings | Tough Scorpid Shoulders | Toughened Leather Armor | Toughened Leather Gloves | Trapper's Workbench |
    Turtle Scale Bracers | Turtle Scale Breastplate | Turtle Scale Gloves | Turtle Scale Helm | Turtle Scale Leggings | Volcanic Breastplate | Volcanic
    Leggings | Volcanic Shoulders | Warbear Harness | Warbear Helm | Warbear Woolies | White Leather Jerkin | Wicked Leather Armor | Wicked Leather Belt |
    Wicked Leather Boots | Wicked Leather Bracers | Wicked Leather Gauntlets | Wicked Leather Headband | Wicked Leather Pants | Wicked Leather Shoulders |
    Wild Leather Armor Kit | Wild Leather Boots | Wild Leather Cloak | Wild Leather Helmet | Wild Leather Leggings | Wild Leather Shoulders | Wild Leather
    Vest | Wildstalker's Greaves | Wildstalker's Legguards | Wildstalker's Spaulders | Wildthorn Mail | Wolfshead Helm`,
  'Tailoring': `Admiral's Hat | Argent Boots | Argent Shoulders | Azure Shoulders | Azure Silk Belt | Azure Silk Cloak | Azure Silk Gloves | Azure Silk Hood | Azure
    Silk Pants | Azure Silk Vest | Azure Stormsewn Cord | Azure Stormsewn Cowl | Azure Stormsewn Cuffs | Azure Stormsewn Epaulets | Azure Stormsewn
    Handwraps | Azure Stormsewn Leggings | Azure Stormsewn Shoes | Azure Stormsewn Vest | Barbaric Linen Vest | Belt of the Archmage | Big Bag of
    Enchantment | Black Mageweave Boots | Black Mageweave Gloves | Black Mageweave Headband | Black Mageweave Leggings | Black Mageweave Robe | Black
    Mageweave Shoulders | Black Mageweave Vest | Black Silk Pack | Black Swashbuckler's Shirt | Blue Linen Robe | Blue Linen Shirt | Blue Linen Vest |
    Blue Overalls | Bolt of Linen Cloth | Bolt of Mageweave | Bolt of Runecloth | Bolt of Silk Cloth | Bolt of Woolen Cloth | Boots of the Enchanter |
    Bottomless Bag | Bottomless Reagent Bag | Bright Yellow Shirt | Brightcloth Cloak | Brightcloth Gloves | Brightcloth Pants | Brightcloth Robe | Brown
    Linen Pants | Brown Linen Robe | Brown Linen Shirt | Brown Linen Vest | Cenarion Herb Bag | Cindercloth Boots | Cindercloth Cloak | Cindercloth Gloves
    | Cindercloth Pants | Cindercloth Robe | Cindercloth Vest | Cloak of Earth and Sky | Cloak of Fire | Cloak of Warding | Cloudy Stormsewn Cord | Cloudy
    Stormsewn Cowl | Cloudy Stormsewn Cuffs | Cloudy Stormsewn Epaulets | Cloudy Stormsewn Handwraps | Cloudy Stormsewn Leggings | Cloudy Stormsewn Shoes
    | Cloudy Stormsewn Vest | Colorful Kilt | Crimson Silk Belt | Crimson Silk Cloak | Crimson Silk Gloves | Crimson Silk Pantaloons | Crimson Silk Robe |
    Crimson Silk Shoulders | Crimson Silk Vest | Dark Silk Shirt | Demonheart Boots | Demonheart Leggings | Demonheart Spaulders | Dreamweave Circlet |
    Dreamweave Gloves | Dreamweave Vest | Earthen Leggings | Earthen Silk Belt | Earthen Silk Cuffs | Earthen Silk Gloves | Earthen Silk Hood | Earthen
    Silk Shoulders | Earthen Silk Slippers | Earthen Vest | Earthenweave Boots | Earthenweave Cord | Earthenweave Crown | Earthenweave Cuffs |
    Earthenweave Gloves | Earthenweave Leggings | Earthenweave Mantle | Earthenweave Vest | Enchanted Mageweave Pouch | Enchanted Runecloth Bag |
    Enchanter's Cowl | Faction Banner | Fel Cape | Felcloth Boots | Felcloth Gloves | Felcloth Hood | Felcloth Pants | Felcloth Robe | Felcloth Shoulders
    | Formal White Shirt | Frostweave Gloves | Frostweave Pants | Frostweave Robe | Frostweave Tunic | Ghostweave Belt | Ghostweave Boots | Ghostweave
    Cord | Ghostweave Gloves | Ghostweave Hood | Ghostweave Mantle | Ghostweave Pants | Ghostweave Vest | Gilded Handwraps | Gloves of Meditation | Gloves
    of Spell Mastery | Gordok Ogre Suit | Gray Woolen Robe | Gray Woolen Shirt | Greater Adept's Robe | Green Holiday Shirt | Green Linen Bracers | Green
    Linen Shirt | Green Silk Armor | Green Silk Pack | Green Silken Shoulders | Green Winter Clothes | Green Woolen Bag | Green Woolen Vest | Hands of
    Darkness | Handstitched Linen Britches | Heavy Linen Gloves | Heavy Woolen Cloak | Heavy Woolen Gloves | Heavy Woolen Pants | Icy Cloak | Inferno
    Gloves | Invoker's Cord | Invoker's Mantle | Lavender Mageweave Shirt | Leggings of Conviction | Lesser Wizard's Robe | Linen Bag | Linen Belt | Linen
    Boots | Linen Cloak | Linen Reagent Bag | Long Silken Cloak | Loom | Mageweave Bag | Mageweave Reagent Bag | Manaflare Boots | Manaflare Mantle |
    Manaflare Pants | Mantle of the Timbermaw | Mooncloth | Mooncloth Bag | Mooncloth Circlet | Mooncloth Gloves | Mooncloth Leggings | Mooncloth Reagent
    Bag | Mooncloth Robe | Mooncloth Shoulders | Mooncloth Vest | Orange Mageweave Shirt | Orange Martial Shirt | Pants of Conviction | Pauldrons of
    Conviction | Pearl-clasped Cloak | Phoenix Bindings | Phoenix Gloves | Phoenix Pants | Pink Mageweave Shirt | Radiant Gloves | Red Linen Bag | Red
    Linen Robe | Red Linen Shirt | Red Linen Vest | Red Mageweave Bag | Red Mageweave Gloves | Red Mageweave Headband | Red Mageweave Pants | Red
    Mageweave Shoulders | Red Mageweave Vest | Red Swashbuckler's Shirt | Red Winter Clothes | Red Woolen Bag | Red Woolen Boots | Reinforced Linen Cape |
    Reinforced Woolen Shoulders | Rich Purple Silk Shirt | Robe of Winter Night | Robes of Arcana | Runecloth Bag | Runecloth Belt | Runecloth Boots |
    Runecloth Cloak | Runecloth Cuffs | Runecloth Gloves | Runecloth Headband | Runecloth Pants | Runecloth Reagent Bag | Runecloth Robe | Runecloth
    Shoulders | Runecloth Tunic | Runed Stygian Belt | Runed Stygian Boots | Runed Stygian Leggings | Sewing Machine | Shadow Hood | Shadoweave Boots |
    Shadoweave Gloves | Shadoweave Mask | Shadoweave Pants | Shadoweave Robe | Shadoweave Shoulders | Silk Headband | Silk Reagent Bag | Simple Black
    Dress | Simple Dress | Simple Kilt | Simple Linen Boots | Simple Linen Pants | Small Silk Pack | Soft-soled Linen Boots | Soul Pouch | Spider Belt |
    Spider Silk Slippers | Spidersilk Boots | Spinning Wheel | Star Belt | Stormcloth Boots | Stormcloth Gloves | Stormcloth Headband | Stormcloth Pants |
    Stormcloth Shoulders | Stylish Blue Shirt | Stylish Green Shirt | Stylish Red Shirt | Truefaith Gloves | Tuxedo Jacket | Tuxedo Pants | Tuxedo Shirt |
    White Bandit Mask | White Linen Robe | White Linen Shirt | White Swashbuckler's Shirt | White Wedding Dress | White Woolen Dress | Wisdom of the
    Timbermaw | Wizardweave Leggings | Wizardweave Robe | Wizardweave Turban | Woolen Bag | Woolen Boots | Woolen Cape | Woolen Reagent Bag`,
};
const craftedBy = p => new Set([...CRAFTED[p].split('|').map(n => n.trim()), ...(p === 'Enchanting' ? namesOf('dust') : [])]);
// Crafted item: its recipe's row, and the skill from the recipe's own "Requires Leatherworking (135)" line.
const RECIPES = new Map();
for (const row of O.rows) {
  const name = /^(?:Pattern|Plans|Recipe|Schematic|Formula|Manual): (.+)/.exec(row[0])?.[1];
  if (!name) continue;
  const need = (row[10] || []).map(i => /^wRequires ([A-Z][A-Za-z ]+) \((\d+)\)$/.exec(O.lines[i])).find(m => m && CRAFTED[m[1]]);
  const old = RECIPES.get(name), now = { row, job: need?.[1], skill: need ? +need[2] : 0 }, cost = c => c.row[12] ?? Infinity;
  if (!old || cost(now) < cost(old)) RECIPES.set(name, now);      // two recipes for one item: the cheaper one
}
function crafted(p) {
  const names = p === 'all' ? new Set(Object.keys(CRAFTED).flatMap(k => [...craftedBy(k)])) : craftedBy(p);
  return r => names.has(r[0]) || (c => c?.job && (p === 'all' || c.job === p))(RECIPES.get(r[0]));
}
const skillOf = r => RECIPES.get(r[0])?.skill || 0, recipeCost = r => RECIPES.get(r[0])?.row[12] ?? 0;
// Lowest or highest first. Items without a number go last either way.
const byNumber = (get, way) => (a, b) => !get(a) - !get(b) || way * (get(a) - get(b)) || byName(a, b);
// "potions" finds potions, and "bags" finds bags.
const plain = (name, word) => { const n = name.toLowerCase(); return n.includes(word) || word.length > 3 && /[^s]s$/.test(word) && n.includes(word.slice(0, -1)); };
// The two tabs with a profession menu: [what S remembers, its label, choices, which rows, search box hint].
const MENUS = {
  gather: ['kind', 'Gathering profession', ['all', 'herbs', 'ore', 'leather', 'fish'].map(k => [k, GATHERED[k][0]]), gathered, 'Find an item, gems, bars...'],
  craft: ['craft', 'Profession', [['all', 'All professions'], ...Object.keys(CRAFTED).map(p => [p, p])], crafted, 'Find an item, potions, bags...'],
};
const SURE_TEXT = 'Strong or fair shows how reliable that day or time has been.';
const TREND = new Map(O.rows.map(r => [r, trend(r)])), HOUR = new Map(O.rows.map(r => [r, since(r, r[13])]));
const anyChange = O.rows.some(r => TREND.get(r)), anyTrend = anyChange && WEEKS, anyHourly = O.rows.some(r => HOUR.get(r));
const byName = (a, b) => a[0].localeCompare(b[0]);
// Items without a price now go last, whichever way the list is sorted.
const byNow = way => (a, b) => (a[12] == null) - (b[12] == null) || way * (a[12] - b[12]) || byName(a, b);
// The biggest change first. Items without a fair percent go last.
const byChange = map => way => (a, b) => {
  const x = map.get(a), y = map.get(b), none = t => !t ? 2 : t.jumpy ? 1 : 0;
  return none(x) - none(y) || (x && y && !x.jumpy ? way * (y.change - x.change) : 0) || byName(a, b);
};
const byTrend = byChange(TREND);
const SORTS = {
  high: (a, b) => b[1] - a[1], low: (a, b) => a[1] - b[1], name: byName, nameback: (a, b) => byName(b, a),
  skill: byNumber(skillOf, 1), skillback: byNumber(skillOf, -1), recipe: byNumber(recipeCost, 1), recipeback: byNumber(recipeCost, -1),
  now: byNow(-1), nowlow: byNow(1), up: byTrend(1), down: byTrend(-1), hourup: byChange(HOUR)(1), hourdown: byChange(HOUR)(-1),
};
let sortBy = () => {};
// A row: [name, usual, days, vendor, day timing, weekdays, hour timing, week change, prices newest first, rarity, game info lines, item number, price now, price an hour ago]
function drawList() {
  const box = $(S.tab), tab = S.tab, menu = MENUS[tab];
  const q = el('input', { type: 'search', placeholder: menu ? menu[4] : 'Find an item...', 'aria-label': 'Find an item', value: S.q });
  const opts = { high: 'Highest price', low: 'Lowest price',
    now: 'Highest now', nowlow: 'Lowest now',
    ...(anyChange ? { up: 'Trending up', down: 'Trending down' } : {}), ...(anyHourly ? { hourup: 'Up since last hour', hourdown: 'Down since last hour' } : {}), name: 'Name A to Z', nameback: 'Name Z to A',
    ...(tab === 'craft' ? { skill: 'Lowest skill', skillback: 'Highest skill', recipe: 'Lowest recipe price', recipeback: 'Highest recipe price' } : {}) };
  if (!opts[S.sort]) S.sort = 'high';
  const sort = el('select', { 'aria-label': 'Sort by' }, Object.entries(opts).map(([k, v]) => el('option', { value: k, selected: S.sort === k ? '' : null }, v)));
  const kind = menu ? el('select', { 'aria-label': menu[1] }, menu[2].map(([k, name]) => el('option', { value: k, selected: S[menu[0]] === k ? '' : null }, name))) : '';
  const skill = tab === 'craft' ? el('input', { type: 'number', class: 'skill', min: '1', max: '300', inputmode: 'numeric', placeholder: 'Your skill level', 'aria-label': 'Your skill level', value: S.skill }) : '';
  const count = span('muted', ''), list = el('div');
  let rows = menu ? O.rows.filter(menu[3](S[menu[0]])) : O.rows;
  const fill = () => {
    const words = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    const most = tab === 'craft' ? +S.skill : 0;
    const found = rows.filter(r => (!most || skillOf(r) && skillOf(r) <= most) && words.every(w => tab === 'gather' ? gatherMatch(r[0], w) : plain(r[0], w)));
    found.sort(SORTS[S.sort]);
    if (tab === 'gather' && S.sort === 'name') found.sort((a, b) => /^\d/.test(a[0]) - /^\d/.test(b[0]));   // trophy fish last
    count.textContent = found.length === 1 ? '1 item' : found.length.toLocaleString('en-US') + ' items';
    const some = found.slice(0, S.n), out = [found.length ? ({ gather: sellList, craft: sellList, best: bestList, days: dayList })[tab](some, rows) : el('p', { class: 'note' }, 'No items match. Try fewer letters' + (menu ? ' or another profession.' : '.'))];
    if (found.length > S.n) {
      const more = el('button', { type: 'button', class: 'more' }, 'Show more');
      more.addEventListener('click', () => { S.n += STEP; const at = list.querySelector('.scroll')?.scrollLeft; fill(); if (at) list.querySelector('.scroll').scrollLeft = at; });
      out.push(more);
    }
    list.replaceChildren(...out);
  };
  q.addEventListener('input', () => { S.q = q.value; S.n = STEP; fill(); });
  if (skill) skill.addEventListener('input', () => { S.skill = skill.value; S.n = STEP; fill(); });
  if (kind) kind.addEventListener('change', () => { S[menu[0]] = kind.value; S.n = STEP; rows = O.rows.filter(menu[3](kind.value)); fill(); });
  sortBy = (key, first) => {
    S.sort = key; S.n = STEP; sort.value = key;
    const at = list.querySelector('.scroll')?.scrollLeft;
    fill();
    if (at) list.querySelector('.scroll').scrollLeft = at;
    if (first) list.querySelector(`th[aria-sort$=ending] button`)?.focus({ preventScroll: true });
  };
  sort.addEventListener('change', () => sortBy(sort.value));
  const days = house().days, notes = [];
  if (tab !== 'days' && !O.rows.some(r => r[4] !== null)) {
    notes.push(el('p', { class: 'note' }, (O.rows.some(r => r[6] !== null) ? 'Weekdays need about three weeks of prices.' : 'Times of day need about a week of prices, and weekdays about three weeks.') + ` We have ${days} ${days === 1 ? 'day' : 'days'} so far.`));
  } else if (tab !== 'days') notes.push(el('p', { class: 'muted', style: 'margin-top: 14px' }, SURE_TEXT));
  else {
    notes.push(el('p', { class: 'muted', style: 'margin-top: 14px' }, 'The average lowest price for each day.' + (phone.matches ? '' : ' Click a heading to sort.')));
    notes.push(anyTrend ? el('p', { class: 'muted' }, 'Rising or falling means the price has clearly changed since last week.')
      : el('p', { class: 'note' }, `Rising and falling labels need two weeks of prices. We have ${days} ${days === 1 ? 'day' : 'days'} so far.`));
  }
  box.replaceChildren(...notes, el('div', { class: 'tools' }, q, kind, skill, sort, count), tab === 'craft' ? el('p', { class: 'hint' }, 'Skill and recipe price come from recipes sold at this auction house. Enter your skill level to show only items at or below it.') : '', el('p', { class: 'hint' }, (phone.matches ? 'Tap' : 'Click') + ' an item to see its price history.' + ' Now is the latest hourly price.' + (!anyChange ? '' : WEEKS ? ' Last two weeks compares the last 7 days with the 7 before.' : " Since yesterday compares it with yesterday's average.")), O.rows.some(r => RARITY[r[9]]) ? el('p', { class: 'key' }, 'Item rarity: ', RARITY.map((name, i) => span('name q' + i, name))) : '', list);
  fill();
}
// The top of an item's card on a phone.
const cardTop = r => [el('div', { class: 'top' }, item('span', r[0], r[9]), el('span', null, priceNow(r))),
  el('div', { class: 'sub' }, span('muted', 'Usually ' + money(r[1])), sparkline(recent(r), 90, 22)),
  changes(r).length ? el('div', { class: 'sub changes' }, changes(r).map(([name, text]) => el('span', null, span('muted', name + ' '), text))) : null];
// For gatherers and crafters: the price now, where it's heading, and when it's highest.
function sellList(some) {
  const anyDay = O.rows.some(r => r[4] !== null), anyHour = O.rows.some(r => r[6] !== null), line = O.rows.some(r => r[8].length > 1);
  const sell = (a, name) => a ? el('span', null, span('sell', `${name(a[0])} ${pct(a[1])}`), badge(a[4])) : unclear(a);
  const day = i => DAY[i];
  const craft = S.tab === 'craft', cost = r => RECIPES.has(r[0]) ? recipePrice(RECIPES.get(r[0])) : '';
  if (phone.matches) return el('div', { class: 'cards' }, some.map(r => card(r, [
    ...cardTop(r),
    craft && RECIPES.has(r[0]) ? el('div', { class: 'sub' }, span('muted', skillOf(r) ? 'Skill ' + skillOf(r) : ''), el('span', null, span('muted', 'Recipe '), cost(r))) : null,
    anyDay || anyHour ? el('div', { class: 'pair' }, anyDay ? el('div', null, el('small', null, 'Highest price day'), sell(r[4], day)) : null, anyHour ? el('div', null, el('small', null, 'Highest price time'), sell(r[6], hourName)) : null) : null])));
  const heads = [...HEADS(), ...(line ? [LINE_HEAD] : []), ...(craft ? [['Skill', 'skill', 'skillback'], ['Recipe price', 'recipe', 'recipeback']] : []),
    ...(anyDay ? ['Highest price day'] : []), ...(anyHour ? ['Highest price time'] : [])];
  const t = table(null, heads, some.map(r => el('tr', null, firstCells(r), line ? lineCell(r) : null,
    craft ? [el('td', null, skillOf(r) ? String(skillOf(r)) : ''), el('td', { class: 'money' }, cost(r))] : null,
    anyDay ? el('td', null, sell(r[4], day)) : null, anyHour ? el('td', null, sell(r[6], hourName)) : null)));
  t.classList.add('list');
  return t;
}
function bestList(some, rows) {
  const anyDay = rows.some(r => r[4] !== null), anyHour = rows.some(r => r[6] !== null), line = rows.some(r => r[8].length > 1);
  if (phone.matches) return el('div', { class: 'cards' }, some.map(r => {
    const top = [...cardTop(r), anyDay || anyHour ? timing(r[4], r[6]) : null];
    return card(r, top, [r[5] ? el('div', { class: 'wk' }, r[5].map((v, i) => el('div', { style: r[4] ? heat(v) : null }, el('small', null, DAY[i].slice(0, 3)), v == null ? '-' : pct(v)))) : null,
      el('p', null, `Vendor pays ${r[3] ? money(r[3]) : 'nothing'}. ${r[2]} ${r[2] === 1 ? 'day' : 'days'} of prices.`)]);
  }));
  const heads = [...HEADS(), ...(line ? [LINE_HEAD] : [])];
  if (anyDay) heads.push('Highest price day', 'Lowest price day');
  if (anyHour) heads.push('Highest price time', 'Lowest price time');
  if (anyDay) heads.push(...DAY.map(d => d.slice(0, 3)));
  heads.push('Vendor pays', 'Days of prices');
  const t = table(null, heads, some.map(r => el('tr', null, firstCells(r), line ? lineCell(r) : null, timingCells(r[4], r[6], anyDay, anyHour),
    anyDay ? DAY.map((_, i) => el('td', { style: r[4] ? heat(r[5][i]) : null }, r[5] && r[5][i] != null ? pct(r[5][i]) : '')) : null,
    el('td', { class: 'money' }, r[3] ? money(r[3]) : ''), el('td', null, String(r[2])))));
  t.classList.add('list');
  return t;
}
// The line with its percent, in one cell.
const lineCell = r => el('td', null, el('div', { class: 'line' }, sparkline(recent(r)) || el('span'), changeText(TREND.get(r)) || el('span')));
// The columns every item list starts with.
const HEADS = () => [['Item', 'name', 'nameback'], ['Now', 'now', 'nowlow'], ['Usual price', 'high', 'low'], ...(anyHourly ? [['Since last hour', 'hourup', 'hourdown']] : [])];
const firstCells = r => [linked('td', r), el('td', { class: 'money' }, priceNow(r)), el('td', { class: 'money' }, money(r[1])), anyHourly ? el('td', null, changeText(HOUR.get(r))) : null];
const LINE_NAME = WEEKS ? 'Last two weeks' : 'Since yesterday', LINE_HEAD = anyChange ? [LINE_NAME, 'up', 'down'] : LINE_NAME;
function changeText(t) {
  if (!t) return null;
  if (t.jumpy) return span('wait', 'jumpy');
  const way = +t.change.toFixed(2);
  return el('span', null, way ? span(way > 0 ? 'sell' : 'down', pct(t.change)) : pct(t.change), t.clear ? el('span', { class: 'sure' }, t.clear > 0 ? 'rising' : 'falling') : null);
}
function dayList(some, rows) {
  const shown = O.shown.slice(0, Math.min(21, DAYS));
  if (phone.matches) return el('div', { class: 'cards' }, some.map(r => card(r, cardTop(r),
    [el('div', { class: 'dl' }, shown.flatMap((d, i) => r[8][i] == null ? [] : [el('span', null, dayName(d, { weekday: 'short' })), el('span', null, money(r[8][i]))]))])));
  const line = rows.some(r => r[8].length > 1);
  const heads = [...HEADS(), ...(line ? [LINE_HEAD] : []), ...shown.map((d, i) => i ? dayName(d, { weekday: 'short' }) : 'Today')];
  const t = table(null, heads, some.map(r => el('tr', null, firstCells(r),
    line ? lineCell(r) : null, shown.map((_, i) => el('td', { class: 'money' }, money(r[8][i]))))));
  t.classList.add('list');
  return t;
}

// ---- the auction houses side by side ------------------------------------------
const AH = ['Alliance', 'Horde', 'Blackwater'].filter(f => O.compare?.now[f]);
// What the auction house keeps from a sale. The deposit isn't part of it.
const CUT = { Alliance: 0.05, Horde: 0.05, Blackwater: 0.15 };
const FEW = 5;      // fewer auctions than this, and the Blackwater price is grayed out
function drawCompare() {
  const C = O.compare, odd = new Set(C.odd), my = S.cmp;
  const save = () => { try { localStorage.setItem('rtr-compare', JSON.stringify(my)); } catch { /* private mode */ } };
  const all = [...O.rows, ...C.more.map(([name, rarity, id]) => Object.assign([name], { 8: [], 9: rarity, 11: id, extra: true }))]
    .map((r, i) => {
      const price = {}, count = {};
      for (const f of AH) { const p = C.now[f][i]; price[f] = p == null ? null : my.fees ? Math.floor(p * (1 - CUT[f]) + 1e-6) : p; count[f] = C.listed[f][i]; }
      const a = price.Alliance, b = price.Horde, both = a != null && b != null;
      return { r, price, count, odd: odd.has(i), gap: both ? Math.abs(a - b) : null, pct: both ? Math.max(a, b) / Math.max(1, Math.min(a, b)) - 1 : null, high: both && a !== b ? (a > b ? 'Alliance' : 'Horde') : null };
    }).filter(x => AH.some(f => x.price[f] != null));
  const kinds = { all: ['All items', () => true], ...Object.fromEntries(['herbs', 'ore', 'leather', 'fish'].map(k => [k, [GATHERED[k][0], gathered(k)]])), craft: ['Crafted items', crafted('all')] };
  const sorts = { gap: 'Biggest difference', gaplow: 'Smallest difference', pct: 'Biggest % difference', name: 'Name A to Z', nameback: 'Name Z to A',
    ...Object.fromEntries(AH.flatMap(f => [[f, `Highest ${f} price`], [f + 'low', `Lowest ${f} price`]])) };
  if (!kinds[my.kind]) my.kind = 'all';
  if (!sorts[my.sort]) my.sort = 'gap';
  const choice = (name, list, now) => el('select', { 'aria-label': name }, list.map(([k, v]) => el('option', { value: k, selected: k === now ? '' : null }, v)));
  const q = el('input', { type: 'search', placeholder: 'Find an item...', 'aria-label': 'Find an item', value: S.q });
  const kind = choice('Items', Object.entries(kinds).map(([k, v]) => [k, v[0]]), my.kind), sort = choice('Sort by', Object.entries(sorts), my.sort);
  const fees = el('div', { class: 'pick', role: 'group', 'aria-label': 'Price or after fees' }, [['Price', false], ['After fees', true]].map(([text, on]) => {
    const b = el('button', { type: 'button', 'aria-pressed': my.fees === on }, text);
    b.addEventListener('click', () => { my.fees = on; save(); drawCompare(); $('compare').querySelector('.pick [aria-pressed=true]').focus(); });
    return b;
  }));
  const count = span('muted', ''), list = el('div');
  // Items that can't be sorted fairly go last: no price on one side, or one odd listing.
  const order = () => {
    const back = my.sort.endsWith('low') ? 1 : -1, key = my.sort.replace(/low$/, ''), get = x => key in x ? x[key] : x.price[key];
    if (key.startsWith('name')) return (a, b) => SORTS[key](a.r, b.r);
    const last = x => get(x) == null ? 2 : x.odd && (key === 'gap' || key === 'pct') ? 1 : 0;
    return (a, b) => last(a) - last(b) || back * (get(a) - get(b)) || byName(a.r, b.r);
  };
  const price = (x, f) => {
    if (x.price[f] == null) return span('wait', 'none now');
    const few = f === 'Blackwater' && x.count[f] != null && x.count[f] < FEW;
    return el('span', null, few ? span('wait', money(x.price[f])) : x.high === f && !x.odd ? span('sell', money(x.price[f])) : money(x.price[f]),
      x.count[f] == null ? null : el('small', { class: 'listed' }, `${x.count[f].toLocaleString('en-US')} listed`));
  };
  const gap = x => x.gap == null ? '' : x.odd ? span('wait', 'jumpy') : el('span', null, x.gap ? money(x.gap) : 'none', x.gap ? span('when', pct(x.pct).slice(1)) : null);
  const name = x => x.r.extra ? el('td', { class: 'name' + (RARITY[x.r[9]] ? ' q' + x.r[9] : '') }, x.r[0]) : linked('td', x.r);
  const fill = () => {
    const words = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    const found = all.filter(x => kinds[my.kind][1](x.r) && words.every(w => gatherMatch(x.r[0], w))).sort(order());
    count.textContent = found.length === 1 ? '1 item' : found.length.toLocaleString('en-US') + ' items';
    const some = found.slice(0, S.n);
    const out = [!found.length ? el('p', { class: 'note' }, 'No items match. Try fewer letters or other items.')
      : phone.matches ? el('div', { class: 'cards' }, some.map(x => el('div', { class: 'card flat' },
        el('div', { class: 'top' }, item('span', x.r[0], x.r[9]), x.gap == null ? el('span') : el('span', null, span('muted', 'Difference '), gap(x))),
        el('div', { class: 'pair three' }, AH.map(f => el('div', null, el('small', null, f), price(x, f)))))))
      : table(null, [['Item', 'name', 'nameback'], ...AH.slice(0, 2).map(f => [f, f, f + 'low']), ['Difference', 'gap', 'gaplow'], ...AH.slice(2).map(f => [f, f, f + 'low'])],
        some.map(x => el('tr', null, name(x), AH.slice(0, 2).map(f => el('td', { class: 'money' }, price(x, f))), el('td', { class: 'money' }, gap(x)), AH.slice(2).map(f => el('td', { class: 'money side' }, price(x, f))))))];
    out[0].querySelector('table')?.classList.add('list');
    if (found.length > S.n) {
      const more = el('button', { type: 'button', class: 'more' }, 'Show more');
      more.addEventListener('click', () => { S.n += STEP; fill(); });
      out.push(more);
    }
    list.replaceChildren(...out);
  };
  sortBy = (key, first) => { my.sort = key; S.n = STEP; sort.value = key; save(); fill(); if (first) list.querySelector('th[aria-sort$=ending] button')?.focus({ preventScroll: true }); };
  q.addEventListener('input', () => { S.q = q.value; S.n = STEP; fill(); });
  kind.addEventListener('change', () => { my.kind = kind.value; S.n = STEP; save(); fill(); });
  sort.addEventListener('change', () => sortBy(sort.value));
  $('compare').replaceChildren(
    el('p', { class: 'muted', style: 'margin-top: 14px' }, `The latest hourly prices at the ${label(S.ruleset)} auction houses. Green is the higher of Alliance and Horde, and Difference compares those two.`),
    el('p', { class: 'hint' }, my.fees ? 'After fees takes off the auction house cut: 5% on Alliance and Horde, 15% on Blackwater, going by player reports. Deposits are not included.' : 'Blackwater is for reference. Its price is gray when only a few are listed.'),
    el('p', { class: 'hint' }, 'Prices are for informational purposes only.'),
    el('div', { class: 'tools' }, q, kind, sort, fees, count), list);
  fill();
}

// ---- start ---------------------------------------------------------------------
// Copying a name or a few rows is fine. A big copy still works, with a friendly reminder.
document.addEventListener('copy', () => {
  const lines = String(getSelection()).split('\n').filter(s => s.trim()).length;
  if (lines >= (phone.matches ? 60 : 15)) $('note').hidden = false;
});
$('item').addEventListener('click', ev => { if (ev.target === $('item')) $('item').close(); });      // a click beside the window
$('item').addEventListener('close', hideTip);
$('note-ok').addEventListener('click', () => { $('note').hidden = true; });

const here = O.houses.find(h => h.page === O.page);
S.ruleset = here.ruleset; S.faction = here.faction;
try { localStorage.setItem('rtr-page', O.page); S.q = sessionStorage.getItem('rtr-find') || ''; sessionStorage.removeItem('rtr-find'); S.sort = sessionStorage.getItem('rtr-sort') || S.sort; sessionStorage.removeItem('rtr-sort'); S.kind = sessionStorage.getItem('rtr-kind') || S.kind; sessionStorage.removeItem('rtr-kind'); S.craft = sessionStorage.getItem('rtr-craft') || S.craft; sessionStorage.removeItem('rtr-craft'); S.skill = sessionStorage.getItem('rtr-skill') || ''; sessionStorage.removeItem('rtr-skill');
  const c = JSON.parse(localStorage.getItem('rtr-compare') || '{}');
  Object.assign(S.cmp, { kind: c.kind || 'all', sort: c.sort || 'gap', fees: c.fees === true }); } catch { /* private mode */ }
showUpdated(); setInterval(showUpdated, 60000);
choices();
$('bar').hidden = false;
TABS.forEach((t, i) => {
  $('tab-' + t).addEventListener('click', () => openTab(t));
  $('tab-' + t).addEventListener('keydown', e => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (by) openTab(TABS[(i + by + TABS.length) % TABS.length], true);
  });
});
const asked = location.hash.replace('#tab-is-', '');      // not a plain id, so the browser doesn't scroll to it
let first = 'overview';
try { if (localStorage.getItem('rtr-tab') === 'compare') first = 'compare'; } catch { /* private mode */ }      // back to Compare if it was open last
openTab(TABS.includes(asked) ? asked : first);
phone.addEventListener('change', draw);
