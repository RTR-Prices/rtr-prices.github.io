// Rags to Riches price page. Copyright (c) 2026 Goldwhisperer. All Rights Reserved.
'use strict';
const $ = id => document.getElementById(id);
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const COLOR = { Alliance: '#4f8fe0', Horde: '#e0605a', Blackwater: '#1fa588' };
const TABS = ['overview', 'best', 'days'];
const STEP = 60;
const phone = matchMedia('(max-width: 760px)');
const S = { tab: 'overview', ruleset: '', faction: '', q: '', sort: 'gain', n: STEP, job: 'All items', all25: false };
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
  try { localStorage.setItem('rtr-page', pick.page); sessionStorage.setItem('rtr-find', S.q); sessionStorage.setItem('rtr-sort', S.sort); } catch { /* private mode */ }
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
  draw();
}
function draw() {
  hideTip();
  if (S.tab === 'overview') drawOverview(); else drawList();
}

// ---- charts ------------------------------------------------------------
function tip(ev, title, lines) {
  const t = $('tip');
  t.replaceChildren(el('b', null, title), ...lines.map(([c, s]) => el('div', null, el('i', { style: 'background:' + c }), s)));
  t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.max(6, Math.min(innerWidth - w - 6, ev.clientX + 14)) + 'px';
  t.style.top = Math.max(6, ev.clientY - h - 12) + 'px';
}
function hideTip() { $('tip').hidden = true; }
function niceStep(range, count) {
  const raw = range / count, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map(m => m * p).find(s => s >= raw * 0.999);
}
// series: [{name, vals}], cats: labels along the bottom.
function chart(kind, title, cats, series, fmt, note, wide) {
  const small = phone.matches, W = small ? 360 : wide ? 1200 : 590, H = small ? 215 : 250;
  const L = 50, R = 10, T = 10, B = 26, all = series.flatMap(s => s.vals).filter(v => v != null);
  let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  if (hi === lo) hi = lo + 0.01;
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
  const mark = el('line', { y1: T, y2: H - B, stroke: '#a3a6b3', visibility: 'hidden' });
  if (kind === 'line') svg.append(mark);
  const bw = Math.min(24, Math.max(3, (band * 0.72 - 2 * (series.length - 1)) / series.length));
  series.forEach((s, k) => {
    const c = COLOR[s.name];
    if (kind === 'line') {
      let d = '', pen = false;
      s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
      svg.append(el('path', { d, fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      s.vals.forEach((v, i) => { if (v != null && (i === s.vals.length - 1 || cats.length < 8)) svg.append(el('circle', { cx: x(i), cy: y(v), r: 4, fill: c, stroke: '#24252e', 'stroke-width': 2 })); });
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
    tip(ev, cats[i], series.filter(s => s.vals[i] != null).map(s => [COLOR[s.name], `${s.name}  ${fmt(s.vals[i], 1)}`]));
  };
  svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', () => { hideTip(); mark.setAttribute('visibility', 'hidden'); });
  return el('figure', { class: 'chart' + (wide ? ' wide' : '') }, el('h3', null, title), svg,
    note ? el('p', { class: 'muted' }, note) : null,
    series.length > 1 || kind === 'bar' ? el('div', { class: 'legend' }, series.map(s => el('span', null, el('i', { style: 'background:' + COLOR[s.name] }), s.name))) : null);
}
function sparkline(p, w = 130, h = 26) {
  const v = p.slice(0, 14).reverse(), have = v.filter(x => x != null);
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

// ---- overview ------------------------------------------------------------
// Timing: null = more days needed, 0 = no clear pattern, else [best, %, cheapest, %, how sure].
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
  const [text, first, second] = h, on = S.sort === first || S.sort === second;
  const up = ['name', 'low', 'todaylow', 'down'].includes(S.sort);
  const b = el('button', { type: 'button', class: 'sort' }, text, el('span', { class: 'arrow', 'aria-hidden': 'true' }, on ? (up ? '\u25b2' : '\u25bc') : '\u2195'));
  b.addEventListener('click', () => sortBy(S.sort === first ? second : first, first));
  return el('th', { scope: 'col', 'aria-sort': on ? (up ? 'ascending' : 'descending') : 'none' }, b);
}
function table(id, heads, rows) {
  return el('div', { class: 'scroll' }, el('table', { id }, el('thead', null, el('tr', null, heads.map(heading))), el('tbody', null, rows)));
}
// The items whose price rose the most, out of those that rose steadily.
function rising() {
  const head = el('h2', null, 'Top 25 trending up'), days = house().days;
  if (!anyTrend) return [head, el('p', { class: 'note' }, `Trends show up after about 12 days of prices. ${days} ${days === 1 ? 'day' : 'days'} so far.`)];
  const pick = el('select', { 'aria-label': 'Profession' }, ['All items', ...Object.keys(PROFESSIONS)].map(p => el('option', { value: p, selected: S.job === p ? '' : null }, p === 'All items' ? p : p + ' materials')));
  const list = el('div');
  const fill = () => {
    const only = PROFESSIONS[S.job] ? materialsFor(S.job) : null;
    const found = O.rows.filter(r => r[1] >= 10 && TREND.get(r)?.steady === 1 && (!only || only.has(r[0]))).sort(byTrend(1)).slice(0, 25);
    const some = S.all25 ? found : found.slice(0, 10);
    const price = r => money(r[8].find(v => v != null));
    const up = r => span('sell', pct(TREND.get(r).change));
    if (!found.length) { list.replaceChildren(el('p', { class: 'note' }, 'Nothing here is rising steadily right now.')); return; }
    const out = [phone.matches
      ? el('div', { class: 'cards' }, some.map((r, i) => el('div', { class: 'card' }, el('div', { style: 'padding: 11px 13px' },
        el('div', { class: 'top' }, item('span', r[0], r[9], `${i + 1}. ${r[0]}`), el('span', null, price(r))), el('div', { class: 'sub' }, span('muted', 'Up from last week'), sparkline(r[8], 90, 22), up(r))))))
      : table('rising', ['', 'Item', 'Latest price', 'Last two weeks', 'Week\u00a0vs last\u00a0week'], some.map((r, i) => el('tr', null, el('td', null, String(i + 1)), item('td', r[0], r[9]), el('td', { class: 'money' }, price(r)), el('td', null, sparkline(r[8])), el('td', null, up(r)))))];
    if (found.length > some.length) {
      const more = el('button', { type: 'button', class: 'more' }, `Show all ${found.length}`);
      more.addEventListener('click', () => { S.all25 = true; fill(); });
      out.push(more);
    }
    list.replaceChildren(...out);
  };
  pick.addEventListener('change', () => { S.job = pick.value; S.all25 = false; fill(); });
  fill();
  return [head, el('p', { class: 'muted' }, 'Prices clearly above last week, not just one odd day. A rise can stop at any time.'), el('div', { class: 'tools' }, pick), list];
}
function drawOverview() {
  const box = $('overview'), mine = O.houses.filter(h => h.ruleset === S.ruleset), out = [];
  const anyDay = O.houses.some(h => h.day !== null), anyHour = O.houses.some(h => h.time !== null), anyMarket = O.houses.some(h => h.market != null);
  const heads = ['Auction house', 'Items', 'Days of prices'];
  if (anyDay) heads.push('Best day to sell', 'Cheapest day to buy');
  if (anyHour) heads.push('Best time to sell', 'Cheapest time to buy');
  if (anyMarket) heads.push('Market this week');
  const go = h => {      // to that auction house's price list
    if (h !== house()) { choose(h.ruleset, h.faction, 'days'); return; }
    openTab('days', true); scrollTo(0, 0);
  };
  const facts = h => {
    const c = [];
    if (anyDay) c.push(['Best day to sell', h.day ? el('span', null, span('sell', DAY[h.day[0]]), badge(h.day[4])) : unclear(h.day)], ['Cheapest day to buy', h.day ? span('buy', DAY[h.day[2]]) : '']);
    if (anyHour) c.push(['Best time to sell', h.time ? el('span', null, span('sell', hourName(h.time[0])), badge(h.time[4])) : unclear(h.time)], ['Cheapest time to buy', h.time ? span('buy', hourName(h.time[2])) : '']);
    if (anyMarket) c.push(['Market this week', marketText(h.market)]);
    return c;
  };
  out.push(el('h2', null, 'At a glance'));
  if (phone.matches) {
    const h = house();
    const card = el('div', { class: 'card', id: 'glance' }, el('div', { style: 'padding: 12px 13px' },
      el('div', { class: 'top' }, el('button', { type: 'button', class: 'name' }, `${label(h.ruleset)} ${h.faction}`), el('span', null, h.items.toLocaleString('en-US') + ' items')),
      el('div', { class: 'pair' }, [['Days of prices', String(h.days)], ...facts(h)].map(([a, b]) => el('div', null, el('small', null, a), b)))));
    card.addEventListener('click', () => go(h));
    out.push(card);
  } else {
    out.push(table('glance', heads, O.houses.map(h => {
      const b = el('button', { type: 'button' }, `${label(h.ruleset)} ${h.faction}`);
      const tr = el('tr', { class: h === house() ? 'on' : null }, el('td', null, b), el('td', null, h.items.toLocaleString('en-US')), el('td', null, String(h.days)), facts(h).map(f => el('td', null, f[1])));
      tr.addEventListener('click', () => go(h));
      return tr;
    })));
  }

  out.push(...rising());

  // Charts sit two by two; a last one on its own gets the full width.
  const charts = [], keys = [...new Set(mine.flatMap(h => Object.keys(h.level)))].sort();
  if (keys.length >= 2) charts.push(['line', `Market prices compared with usual: ${label(S.ruleset)}`, keys.map(k => dayName(k)), mine.map(h => ({ name: h.faction, vals: keys.map(k => h.level[k] ?? null) })), pct, null]);
  const rs = [...new Set(O.houses.map(h => h.ruleset))], fs = [...new Set(O.houses.map(h => h.faction))];
  const week = mine.filter(h => h.week), hours = mine.filter(h => h.hour);
  const rough = 'No clear pattern so far, so take this as a rough picture.';
  charts.push(['bar', 'Items for sale today', rs.map(label), fs.map(f => ({ name: f, vals: rs.map(r => (O.houses.find(h => h.ruleset === r && h.faction === f) || {}).listed ?? null) })), v => Math.round(v).toLocaleString('en-US'), null]);
  if (week.length) charts.push(['bar', `Which weekday sells highest: ${label(S.ruleset)}`, DAY.map(d => d.slice(0, 3)), week.map(h => ({ name: h.faction, vals: h.week })), pct, week.some(h => h.day) ? null : rough]);
  if (hours.length) charts.push(['line', `Best time of day to sell: ${label(S.ruleset)}`, [...Array(24).keys()].map(hourName), hours.map(h => ({ name: h.faction, vals: h.hour })), pct, hours.some(h => h.time) ? null : rough]);
  out.push(el('h2', null, 'Charts'), el('div', { class: 'charts' }, charts.map((c, i) => chart(...c, i === charts.length - 1 && i % 2 === 0))));
  if (!week.length || !hours.length) out.push(el('p', { class: 'muted' }, 'More charts appear as prices build up: time of day after about a week, weekdays after about three weeks.'));

  const top = O.top;
  if (top.length) {
    out.push(el('h2', null, `Where timing pays the most: ${label(S.ruleset)} ${S.faction}`));
    if (phone.matches) out.push(el('div', { class: 'cards' }, top.map(([name, usual, d, t, gain, rarity]) => el('div', { class: 'card' }, el('div', { style: 'padding: 11px 13px' },
      el('div', { class: 'top' }, item('span', name, rarity), span('sell', '+' + money(gain))), el('p', { class: 'muted' }, 'Usually ' + money(usual)), timing(d, t))))));
    else out.push(table('top', ['Item', 'Usual price', 'Best day to sell', 'Cheapest day to buy', 'Best time to sell', 'Cheapest time to buy', 'Extra per sale'], top.map(([name, usual, d, t, gain, rarity]) =>
      el('tr', null, item('td', name, rarity), el('td', { class: 'money' }, money(usual)), timingCells(d, t, true, true), el('td', { class: 'money' }, money(gain))))));
  }
  box.replaceChildren(...out);
}
function timingCells(d, t, days, hours) {
  const two = (a, name) => a ? [el('td', null, span('sell', `${name(a[0])} ${pct(a[1])}`), badge(a[4])), el('td', { class: 'buy' }, `${name(a[2])} ${pct(a[3])}`)] : [el('td', null, unclear(a)), el('td')];
  return [...(days ? two(d, i => DAY[i]) : []), ...(hours ? two(t, hourName) : [])];
}
// The phone version. Shows a short grey line where nothing can be said yet.
function timing(d, t) {
  const c = [], add = (a, what, name) => {
    if (a) c.push([`Best ${what} to sell`, el('span', null, span('sell', `${name(a[0])} ${pct(a[1])}`), badge(a[4]))], [`Cheapest ${what} to buy`, span('buy', `${name(a[2])} ${pct(a[3])}`)]);
    else c.push([`Best ${what} to sell`, unclear(a)], ['', '']);
  };
  if (!d && !t && d === t) return el('div', { class: 'pair' }, unclear(d));
  add(d, 'day', i => DAY[i]); add(t, 'time', hourName);
  return el('div', { class: 'pair' }, c.map(([a, b]) => el('div', null, el('small', null, a), b)));
}

// ---- the two item lists ------------------------------------------------------
// A trend compares the last seven days with the seven before. It needs 5 days of prices
// in each, and only counts as steady when nearly every day of one week beats the other.
function trend(r) {
  const now = r[8].slice(0, 7).filter(v => v != null), old = r[8].slice(7, 14).filter(v => v != null);
  if (now.length < 5 || old.length < 5) return null;
  // The middle price of each week, so one silly listing doesn't make a trend.
  const middle = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const change = middle(now) / middle(old) - 1;
  const higher = now.flatMap(a => old.map(b => a > b ? 1 : a < b ? 0 : 0.5)), share = higher.reduce((x, y) => x + y, 0) / higher.length;
  return { change, steady: change >= 0.05 && share >= 0.96 ? 1 : change <= -0.05 && share <= 0.04 ? -1 : 0 };
}
// Materials by kind, and the professions that gather or use them.
const MATERIALS = {
  herbs: `Peacebloom, Silverleaf, Earthroot, Mageroyal, Swiftthistle, Briarthorn, Stranglekelp, Bruiseweed, Wild Steelbloom, Grave Moss, Kingsblood,
    Liferoot, Fadeleaf, Goldthorn, Khadgar's Whisker, Wintersbite, Firebloom, Purple Lotus, Arthas' Tears, Sungrass, Blindweed, Ghost Mushroom,
    Gromsblood, Golden Sansam, Dreamfoil, Mountain Silversage, Plaguebloom, Icecap, Black Lotus`,
  ore: `Copper Ore, Tin Ore, Silver Ore, Iron Ore, Gold Ore, Mithril Ore, Truesilver Ore, Thorium Ore, Dark Iron Ore, Rough Stone, Coarse Stone,
    Heavy Stone, Solid Stone, Dense Stone`,
  bars: `Copper Bar, Tin Bar, Bronze Bar, Silver Bar, Iron Bar, Steel Bar, Gold Bar, Mithril Bar, Truesilver Bar, Thorium Bar, Dark Iron Bar`,
  gems: `Tigerseye, Malachite, Shadowgem, Moss Agate, Lesser Moonstone, Jade, Citrine, Aquamarine, Star Ruby, Blue Sapphire, Large Opal,
    Azerothian Diamond, Huge Emerald, Arcane Crystal`,
  leather: `Ruined Leather Scraps, Light Leather, Medium Leather, Heavy Leather, Thick Leather, Rugged Leather, Light Hide, Medium Hide, Heavy Hide,
    Thick Hide, Rugged Hide, Turtle Scale, Scorpid Scale, Heavy Scorpid Scale, Devilsaur Leather, Warbear Leather, Chimera Leather, Frostsaber Leather,
    Black Whelp Scale, Red Whelp Scale, Green Whelp Scale`,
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
    Raw Whitescale Salmon, Raw Winter Squid, Raw Sagefish, Raw Greater Sagefish, Raw Rainbow Fin Albacore, Raw Spinefin Halibut, Large Raw Mightfish`,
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
const materialsFor = p => new Set(PROFESSIONS[p].split(' ').flatMap(k => MATERIALS[k].split(',').map(n => n.trim())));
const TREND = new Map(O.rows.map(r => [r, trend(r)]));
const anyTrend = O.rows.some(r => TREND.get(r));
const byName = (a, b) => a[0].localeCompare(b[0]);
// Items without a price today go last, whichever way the list is sorted.
const byToday = way => (a, b) => (a[8][0] == null) - (b[8][0] == null) || way * (a[8][0] - b[8][0]) || byName(a, b);
// Steady trends first, the biggest change on top. Then everything else.
const byTrend = way => (a, b) => {
  const x = TREND.get(a), y = TREND.get(b), rank = t => !t ? 2 : t.steady === way ? 0 : 1;
  return rank(x) - rank(y) || (x && y ? way * (y.change - x.change) : 0) || byName(a, b);
};
const SORTS = {
  gain: null,             // the order the rows come in
  high: (a, b) => b[1] - a[1], low: (a, b) => a[1] - b[1], name: byName, nameback: (a, b) => byName(b, a),
  today: byToday(-1), todaylow: byToday(1), up: byTrend(1), down: byTrend(-1),
};
let sortBy = () => {};
// A row: [name, usual, days, vendor, day timing, weekdays, hour timing, week change, prices newest first]
function drawList() {
  const box = $(S.tab), tab = S.tab;
  const q = el('input', { type: 'search', placeholder: 'Find an item...', 'aria-label': 'Find an item', value: S.q });
  const timed = O.rows.some(r => r[4] || r[6]);
  const opts = { ...(timed ? { gain: 'Timing pays most' } : {}), high: 'Highest price', low: 'Lowest price',
    ...(tab === 'days' ? { today: 'Highest today', todaylow: 'Lowest today', ...(anyTrend ? { up: 'Trending up', down: 'Trending down' } : {}) } : {}), name: 'Name A to Z', nameback: 'Name Z to A' };
  if (!opts[S.sort]) S.sort = timed ? 'gain' : 'name';
  const sort = el('select', { 'aria-label': 'Sort by' }, Object.entries(opts).map(([k, v]) => el('option', { value: k, selected: S.sort === k ? '' : null }, v)));
  const count = span('muted', ''), list = el('div'), rows = O.rows;
  const fill = () => {
    const words = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    const found = rows.filter(r => words.every(w => r[0].toLowerCase().includes(w)));
    if (SORTS[S.sort]) found.sort(SORTS[S.sort]);
    count.textContent = found.length === 1 ? '1 item' : found.length.toLocaleString('en-US') + ' items';
    const some = found.slice(0, S.n), out = [found.length ? (tab === 'best' ? bestList : dayList)(some, rows) : el('p', { class: 'note' }, 'No items match. Try fewer letters.')];
    if (found.length > S.n) {
      const more = el('button', { type: 'button', class: 'more' }, 'Show more');
      more.addEventListener('click', () => { S.n += STEP; const at = list.querySelector('.scroll')?.scrollLeft; fill(); if (at) list.querySelector('.scroll').scrollLeft = at; });
      out.push(more);
    }
    list.replaceChildren(...out);
  };
  q.addEventListener('input', () => { S.q = q.value; S.n = STEP; fill(); });
  sortBy = (key, first) => {
    S.sort = key; S.n = STEP; sort.value = key;
    const at = list.querySelector('.scroll')?.scrollLeft;
    fill();
    if (at) list.querySelector('.scroll').scrollLeft = at;
    if (first) list.querySelector(`th[aria-sort$=ending] button`)?.focus({ preventScroll: true });
  };
  sort.addEventListener('change', () => sortBy(sort.value));
  const days = house().days, notes = [];
  if (tab === 'best' && !rows.some(r => r[4] !== null)) {
    notes.push(el('p', { class: 'note' }, `Best days show up after about three weeks of prices. ${days} ${days === 1 ? 'day' : 'days'} so far.` + (rows.some(r => r[6] !== null) ? '' : ' Best times of day come sooner, after about a week.')));
  } else if (tab === 'best') notes.push(el('p', { class: 'muted', style: 'margin-top: 14px' }, 'Green says when to sell, purple when to buy. Strong means the pattern shows up very steadily, fair means it probably holds. Without one, the price moves too randomly to say.'));
  else {
    notes.push(el('p', { class: 'muted', style: 'margin-top: 14px' }, 'Average lowest price each day, newest first.' + (phone.matches ? ' Tap an item for every day.' : ' Click a heading to sort.')));
    notes.push(anyTrend ? el('p', { class: 'muted' }, 'Steady means this week\'s prices are clearly above or below last week\'s, not just one odd day.')
      : el('p', { class: 'note' }, `Trends show up after about 12 days of prices. ${days} ${days === 1 ? 'day' : 'days'} so far.`));
  }
  box.replaceChildren(...notes, el('div', { class: 'tools' }, q, sort, count), O.rows.some(r => RARITY[r[9]]) ? el('p', { class: 'key' }, 'Item rarity: ', RARITY.map((name, i) => span('name q' + i, name))) : '', list);
  fill();
}
function bestList(some, rows) {
  const anyDay = rows.some(r => r[4] !== null), anyHour = rows.some(r => r[6] !== null);
  if (phone.matches) return el('div', { class: 'cards' }, some.map(r => {
    const top = [el('div', { class: 'top' }, item('span', r[0], r[9]), el('span', null, money(r[1]))), anyDay || anyHour ? timing(r[4], r[6]) : null];
    const more = el('div', { class: 'more-in' }, r[5] ? el('div', { class: 'wk' }, r[5].map((v, i) => el('div', { style: r[4] ? heat(v) : null }, el('small', null, DAY[i].slice(0, 3)), v == null ? '-' : pct(v)))) : null,
      el('p', null, `Vendor pays ${r[3] ? money(r[3]) : 'nothing'}. ${r[2]} ${r[2] === 1 ? 'day' : 'days'} of prices.`));
    return el('details', { class: 'card' }, el('summary', null, top), more);
  }));
  const heads = [['Item', 'name', 'nameback'], ['Usual price', 'high', 'low']];
  if (anyDay) heads.push('Best day to sell', 'Cheapest day to buy');
  if (anyHour) heads.push('Best time to sell', 'Cheapest time to buy');
  if (anyDay) heads.push(...DAY.map(d => d.slice(0, 3)));
  heads.push('Vendor pays', 'Days of prices');
  const t = table(null, heads, some.map(r => el('tr', null, item('td', r[0], r[9]), el('td', { class: 'money' }, money(r[1])), timingCells(r[4], r[6], anyDay, anyHour),
    anyDay ? DAY.map((_, i) => el('td', { style: r[4] ? heat(r[5][i]) : null }, r[5] && r[5][i] != null ? pct(r[5][i]) : '')) : null,
    el('td', { class: 'money' }, r[3] ? money(r[3]) : ''), el('td', null, String(r[2])))));
  t.classList.add('list');
  return t;
}
function trendText(r) {
  const t = TREND.get(r);
  if (!t) return null;
  return t.steady ? el('span', null, span(t.steady > 0 ? 'sell' : 'down', pct(t.change)), el('span', { class: 'sure' }, 'steady')) : span('wait', pct(t.change));
}
function dayList(some, rows) {
  const wide = Math.max(1, ...rows.map(r => r[8].length)), shown = O.shown.slice(0, wide);
  if (phone.matches) return el('div', { class: 'cards' }, some.map(r => el('details', { class: 'card' },
    el('summary', null, el('div', { class: 'top' }, item('span', r[0], r[9]), el('span', null, r[8][0] == null ? span('wait', 'none today') : money(r[8][0]))),
      el('div', { class: 'sub' }, span('muted', 'Usually ' + money(r[1])), sparkline(r[8], 90, 22), trendText(r))),
    el('div', { class: 'more-in' }, el('div', { class: 'dl' }, shown.flatMap((d, i) => r[8][i] == null ? [] : [el('span', null, dayName(d, { weekday: 'short' })), el('span', null, money(r[8][i]))]))))));
  const line = rows.some(r => r[8].length > 1), change = anyTrend;
  const heads = [['Item', 'name', 'nameback'], ['Usual price', 'high', 'low'], ...(line ? ['Last two weeks'] : []), ...(change ? [['Week\u00a0vs last\u00a0week', 'up', 'down']] : []), ...shown.map((d, i) => i ? dayName(d, { weekday: 'short' }) : ['Today', 'today', 'todaylow'])];
  const t = table(null, heads, some.map(r => el('tr', null, item('td', r[0], r[9]), el('td', { class: 'money' }, money(r[1])),
    line ? el('td', null, sparkline(r[8])) : null, change ? el('td', null, trendText(r)) : null, shown.map((_, i) => el('td', { class: 'money' }, money(r[8][i]))))));
  t.classList.add('list');
  return t;
}

// ---- start ---------------------------------------------------------------------
// Copying a name or a few rows is fine. A big copy still works, with a friendly reminder.
document.addEventListener('copy', () => {
  const lines = String(getSelection()).split('\n').filter(s => s.trim()).length;
  if (lines >= (phone.matches ? 60 : 15)) $('note').hidden = false;
});
$('note-ok').addEventListener('click', () => { $('note').hidden = true; });

const here = O.houses.find(h => h.page === O.page);
S.ruleset = here.ruleset; S.faction = here.faction;
try { localStorage.setItem('rtr-page', O.page); S.q = sessionStorage.getItem('rtr-find') || ''; sessionStorage.removeItem('rtr-find'); S.sort = sessionStorage.getItem('rtr-sort') || S.sort; sessionStorage.removeItem('rtr-sort'); } catch { /* private mode */ }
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
openTab(TABS.includes(asked) ? asked : 'overview');
phone.addEventListener('change', draw);
