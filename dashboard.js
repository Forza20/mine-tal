// Copied from the "Mine tal" artifact page. Only aiSave differs: ticks are kept on the phone.
const day = d3.utcFormat('%Y-%m-%d'), parseDay = d3.utcParse('%Y-%m-%d'), short = d3.utcFormat('%d.%m');
const fmt = (v) => v == null ? '—' : Number(v).toLocaleString('da-DK');
const COLORS = {web: '#338ced', game: '#d28e05'};

dash.loader('game_daily', {description: 'Finder rækkerne i svaret fra Supabase.', fn: ({answer}) => {
  const text = typeof answer === 'string' ? answer : (answer && answer.result);
  if (typeof text !== 'string') throw new Error((answer && answer.error && answer.error.message) || 'Uventet svar fra Supabase');
  const m = text.match(/<untrusted-data-[^>]*>\s*(\[[\s\S]*?\])\s*<\/untrusted-data/);
  if (!m) throw new Error(text.slice(0, 200));
  return JSON.parse(m[1]).map((r) => ({day: r.day, sessions: Number(r.sessions), answers: Number(r.answers)}));
}});

dash.loader('game_topics', {description: 'Finder rækkerne i svaret fra Supabase.', fn: ({answer}) => {
  const text = typeof answer === 'string' ? answer : (answer && answer.result);
  if (typeof text !== 'string') throw new Error((answer && answer.error && answer.error.message) || 'Uventet svar fra Supabase');
  const m = text.match(/<untrusted-data-[^>]*>\s*(\[[\s\S]*?\])\s*<\/untrusted-data/);
  if (!m) throw new Error(text.slice(0, 200));
  return JSON.parse(m[1]).map((r) => ({day: r.day, topic: r.topic, sessions: Number(r.sessions)}));
}});

dash.loader('proevespil', {description: 'Finder rækken i svaret fra Supabase.', fn: ({answer}) => {
  const text = typeof answer === 'string' ? answer : (answer && answer.result);
  if (typeof text !== 'string') throw new Error((answer && answer.error && answer.error.message) || 'Uventet svar fra Supabase');
  const m = text.match(/<untrusted-data-[^>]*>\s*(\[[\s\S]*?\])\s*<\/untrusted-data/);
  if (!m) throw new Error(text.slice(0, 200));
  return JSON.parse(m[1]).map((r) => ({venner: Number(r.venner), alene: Number(r.alene), draft: Number(r.draft)}));
}});
[['proeve-venner', 'venner'], ['proeve-alene', 'alene'], ['proeve-draft', 'draft']].forEach(([name, key]) => dash.draw(name, (el) => {
  const d = dash.data('proevespil');
  el.textContent = d.status === 'ok' && d.data[0] ? fmt(d.data[0][key]) : '—';
}));

dash.calc('web_daily', {title: 'Besøg pr. dag', description: 'De seneste 30 hele kalenderdage fra GoatCounter, dage uden besøg er 0. Dagen for seneste indsamling er ikke med.', inputs: ['daily'], fn: (daily) => {
  const f = d3.utcFormat('%Y-%m-%d'), p = d3.utcParse('%Y-%m-%d');
  const by = new Map(daily.filter((r) => r.metric === 'page_visits').map((r) => [r.date, Number(r.value)]));
  if (!by.size) return [];
  const collected = daily.map((r) => r.date).sort().pop(), end = d3.utcDay.offset(p(collected), -1);
  const first = [...by.keys()].sort()[0], from = d3.max([d3.utcDay.offset(end, -29), p(first)]);
  return d3.utcDay.range(from, d3.utcDay.offset(end, 1)).map((t) => ({day: f(t), visits: by.get(f(t)) || 0}));
}});

dash.calc('game_days', {title: 'Sessioner pr. dag', description: 'Sessioner pr. dag, dage uden sessioner er 0. Slutter ved seneste hele dag eller seneste dag med sessioner.', inputs: ['daily', 'game_daily'], fn: (daily, game) => {
  const f = d3.utcFormat('%Y-%m-%d'), p = d3.utcParse('%Y-%m-%d');
  if (!game.length) return [];
  const by = new Map(game.map((r) => [r.day, r.sessions])), days = [...by.keys()].sort();
  const collected = daily.map((r) => r.date).sort().pop();
  const end = d3.max([p(days[days.length - 1]), collected ? d3.utcDay.offset(p(collected), -1) : p(days[0])]);
  return d3.utcDay.range(p(days[0]), d3.utcDay.offset(end, 1)).map((t) => ({day: f(t), sessions: by.get(f(t)) || 0}));
}});

dash.loader('game_quality', {description: 'Finder rækkerne i svaret fra Supabase.', fn: ({answer}) => {
  const text = typeof answer === 'string' ? answer : (answer && answer.result);
  if (typeof text !== 'string') throw new Error((answer && answer.error && answer.error.message) || 'Uventet svar fra Supabase');
  const m = text.match(/<untrusted-data-[^>]*>\s*(\[[\s\S]*?\])\s*<\/untrusted-data/);
  if (!m) throw new Error(text.slice(0, 200));
  return JSON.parse(m[1]).map((r) => ({day: r.day, answers: Number(r.answers), correct: Number(r.correct), sessions: Number(r.sessions), sum_ms: Number(r.sum_ms)}));
}});

dash.calc('quality', {title: 'Spilkvalitet', description: 'Rigtige svar i procent (sprungne spørgsmål tæller som ikke rigtige), gennemsnitlig svartid og svar pr. session, alle rigtige spillere.', inputs: ['game_quality'], fn: (q) => {
  const s = (k) => q.reduce((a, r) => a + r[k], 0), n = s('answers');
  if (!n) return [];
  return [{correctPct: Math.round(s('correct') / n * 100), secPerAnswer: Math.round(s('sum_ms') / n / 100) / 10, answersPerSession: Math.round(n / s('sessions') * 10) / 10}];
}});

dash.calc('clicks', {title: 'Klik på hjemmesiden', description: 'Klik pr. handling fra GoatCounter. Tom, når handlingen aldrig er målt. LinkedIn tælles fra 30. nov. 2026.', inputs: ['daily'], fn: (daily) => {
  const names = {cv_downloads: 'CV hentet', github_clicks: 'GitHub-links', data_runner_clicks: 'Data Runner', phone_clicks: 'Telefon', linkedin_clicks: 'LinkedIn'};
  const f = d3.utcFormat('%Y-%m-%d'), p = d3.utcParse('%Y-%m-%d'), collected = daily.map((r) => r.date).sort().pop();
  if (!collected) return [];
  const end = d3.utcDay.offset(p(collected), -1), from = f(d3.utcDay.offset(end, -6)), to = f(end);
  return Object.entries(names).map(([metric, title]) => {
    const rows = daily.filter((r) => r.metric === metric), sum = (list) => list.reduce((a, r) => a + Number(r.value), 0);
    const seen = rows.length > 0 || metric === 'linkedin_clicks';
    return {title, week: seen ? sum(rows.filter((r) => r.date >= from && r.date <= to)) : null, total: seen ? sum(rows) : null};
  });
}});

dash.calc('refs', {title: 'Trafikkilder', description: 'Besøg pr. kilde fra GoatCounter (toprefs), seneste 30 hele dage. Beslægtede navne er samlet. Højst 10 kilder.', inputs: ['daily'], fn: (daily) => {
  const f = d3.utcFormat('%Y-%m-%d'), p = d3.utcParse('%Y-%m-%d'), collected = daily.map((r) => r.date).sort().pop();
  const rows = daily.filter((r) => r.source === 'goatcounter_refs');
  if (!collected || !rows.length) return [];
  const end = d3.utcDay.offset(p(collected), -1), from30 = f(d3.utcDay.offset(end, -29)), from7 = f(d3.utcDay.offset(end, -6)), to = f(end);
  const name = (n) => n === '(direct)' ? 'Direkte eller ukendt' : /linkedin/i.test(n) ? 'LinkedIn' : /facebook/i.test(n) ? 'Facebook' : /google/i.test(n) ? 'Google' : /bing/i.test(n) ? 'Bing' : /github/i.test(n) ? 'GitHub' : n.replace(/^www\./, '');
  const out = new Map();
  rows.filter((r) => r.date >= from30 && r.date <= to).forEach((r) => {
    const k = name(r.metric.slice(4)), o = out.get(k) || {kilde: k, week: 0, total: 0};
    o.total += Number(r.value);
    if (r.date >= from7) o.week += Number(r.value);
    out.set(k, o);
  });
  return [...out.values()].sort((a, b) => b.total - a.total).slice(0, 10);
}});

dash.calc('traffic', {title: 'Trafik pr. repo', description: 'Visninger og kloner pr. repo fra GitHub, seneste 14 hele dage.', inputs: ['daily'], fn: (daily) => {
  const f = d3.utcFormat('%Y-%m-%d'), p = d3.utcParse('%Y-%m-%d'), rows = daily.filter((r) => r.source === 'github_traffic');
  if (!rows.length) return [];
  const collected = daily.map((r) => r.date).sort().pop(), end = d3.utcDay.offset(p(collected), -1), from = f(d3.utcDay.offset(end, -13)), to = f(end), out = {};
  rows.filter((r) => r.date >= from && r.date <= to).forEach((r) => {
    const [kind, repo] = r.metric.slice(5).split(':');
    out[repo] = out[repo] || {repo, views: 0, clones: 0};
    out[repo][kind] += Number(r.value);
  });
  return Object.values(out).sort((a, b) => b.views - a.views);
}});

dash.calc('skills', {title: 'Forks og stjerner pr. repo', description: 'Seneste tal pr. repo.', inputs: ['daily'], fn: (daily) => {
  const out = {};
  [...daily].filter((r) => r.source === 'github').sort((a, b) => a.date < b.date ? -1 : 1).forEach((r) => {
    const [kind, repo] = r.metric.split(':');
    out[repo] = out[repo] || {repo, forks: null, stars: null};
    out[repo][kind] = Number(r.value);
  });
  return Object.values(out).sort((a, b) => b.forks - a.forks || (a.repo < b.repo ? -1 : 1));
}});

dash.calc('kpis', {title: 'Nøgletal', description: 'Totaler pr. kilde og de seneste 7 hele dage mod de 7 før. Samme vindue for besøg og sessioner, dagen for seneste indsamling er ikke med. Ugen før er tom, når målingen ikke dækker alle 7 dage. Tom, når kilden ikke er koblet på.', inputs: ['daily', 'game_daily'], fn: (daily, game) => {
  const sum = (m) => daily.filter((r) => r.metric === m).reduce((a, r) => a + Number(r.value), 0);
  const gc = daily.some((r) => r.source === 'goatcounter');
  const lastOf = (test) => { const d = {}; daily.filter(test).forEach((r) => { if (!d[r.metric] || d[r.metric].date < r.date) d[r.metric] = r; }); return Object.values(d); };
  const forks = lastOf((r) => r.metric.startsWith('forks:'));
  const stars = lastOf((r) => r.metric.startsWith('stars:'));
  const yt = lastOf((r) => r.source === 'youtube' && r.metric === 'views');
  const win = (rows, dateKey, valKey, from, to) => rows.filter((r) => r[dateKey] >= from && r[dateKey] <= to).reduce((a, r) => a + Number(r[valKey]), 0);
  const collected = daily.map((r) => r.date).sort().pop() || null;
  const ymd = d3.utcFormat('%Y-%m-%d'), toDay = d3.utcParse('%Y-%m-%d');
  const weekEnd = collected ? ymd(d3.utcDay.offset(toDay(collected), -1)) : null;
  const subs = lastOf((r) => r.source === 'youtube' && r.metric === 'subscribers');
  const weekPair = (rows, dateKey, valKey, last) => {
    if (!last) return [null, null];
    const at = (n) => ymd(d3.utcDay.offset(toDay(last), n)), first = rows.map((r) => r[dateKey]).sort()[0];
    return [win(rows, dateKey, valKey, at(-6), at(0)), first && first <= at(-13) ? win(rows, dateKey, valKey, at(-13), at(-7)) : null];
  };
  const [v7, vPrev] = gc ? weekPair(daily.filter((r) => r.metric === 'page_visits'), 'date', 'value', weekEnd) : [null, null];
  const [s7, sPrev] = weekPair(game, 'day', 'sessions', weekEnd);
  return [{
    collected, weekEnd,
    visits: gc ? sum('page_visits') : null,
    installs: gc ? sum('game_installs') : null,
    linkedin: gc ? sum('linkedin_clicks') : null,
    forks: forks.length ? forks.reduce((a, r) => a + Number(r.value), 0) : null,
    stars: stars.length ? stars.reduce((a, r) => a + Number(r.value), 0) : null,
    youtube: yt.length ? Number(yt[0].value) : null,
    subscribers: subs.length ? Number(subs[0].value) : null,
    sessions: game.reduce((a, r) => a + r.sessions, 0),
    visits7: v7, visitsPrev7: vPrev, sessions7: s7, sessionsPrev7: sPrev
  }];
}});

const kpi = (key) => { const t = dash.data('kpis'); return t.status === 'ok' && t.data[0] ? t.data[0][key] : null; };
['visits', 'sessions', 'installs', 'forks', 'youtube', 'linkedin', 'stars'].forEach((k) => dash.draw(k, (el) => { el.textContent = fmt(kpi(k)); }));
dash.draw('lead-visits', (el) => { el.textContent = fmt(kpi('visits7')); });
dash.draw('lead-sessions', (el) => { el.textContent = fmt(kpi('sessions7')); });
dash.draw('hero-visits', (el) => { el.textContent = fmt(kpi('visits7')); });
dash.draw('hero-sessions', (el) => { el.textContent = fmt(kpi('sessions7')); });
dash.draw('week-end', (el) => { const a = kpi('weekEnd'); el.textContent = a ? d3.utcFormat('%d.%m.')(parseDay(a)) : '—'; });
dash.draw('subs', (el) => { el.textContent = fmt(kpi('subscribers')); });
const qual = (k) => { const t = dash.data('quality'); return t.status === 'ok' && t.data[0] ? t.data[0][k] : null; };
['q-pct', 'q-sec', 'q-aps'].forEach((n, i) => dash.draw(n, (el) => { el.textContent = fmt(qual(['correctPct', 'secPerAnswer', 'answersPerSession'][i])); }));
// Mål for hjemmesiden: besøg pr. uge.
const GOAL_VISITS = 20;
dash.draw('goal-visits', (el) => { el.textContent = fmt(GOAL_VISITS); });
dash.draw('goal-bar', (el) => {
  const v = kpi('visits7'), bar = document.createElement('i');
  bar.style.width = v == null ? '0' : Math.min(100, v / GOAL_VISITS * 100) + '%';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', v == null ? 'Mål ikke opgjort' : `${fmt(v)} af ${fmt(GOAL_VISITS)} besøg`);
  el.replaceChildren(bar);
});
dash.draw('stamp', (el) => { const a = kpi('collected'); el.textContent = a ? d3.utcFormat('%d.%m.%Y')(parseDay(a)) : '—'; });

function chip(el, now, prev) {
  // Procent vises kun mod mindst 10 i ugen før.
  if (now == null || prev == null || (prev > 0 && prev < 10)) { el.hidden = true; return; }
  el.hidden = false;
  if (prev === 0) { el.dataset.dir = now > 0 ? 'up' : 'flat'; el.textContent = now > 0 ? 'Ny aktivitet' : 'Uændret'; return; }
  const p = Math.round((now - prev) / prev * 100);
  el.dataset.dir = p > 0 ? 'up' : p < 0 ? 'down' : 'flat';
  el.textContent = (p > 0 ? '▲ +' : p < 0 ? '▼ ' : '● ') + p + ' % mod ugen før';
}
dash.draw('chip-visits', (el) => chip(el, kpi('visits7'), kpi('visitsPrev7')));
dash.draw('chip-sessions', (el) => chip(el, kpi('sessions7'), kpi('sessionsPrev7')));

dash.onData(() => {
  const c = kpi('collected'), age = c ? d3.utcDay.count(parseDay(c), parseDay(d3.timeFormat('%Y-%m-%d')(new Date()))) : null;
  const state = age == null ? 'none' : age > 2 ? 'old' : age > 1 ? 'late' : '';
  document.querySelectorAll('.mt-dot').forEach((el) => { el.className = ('mt-dot ' + state).trim(); });
  document.querySelectorAll('[data-fresh]').forEach((el) => { el.hidden = el.dataset.fresh !== state; });
});
dash.onData(() => {
  const ok = dash.data('kpis').status === 'ok';
  document.querySelectorAll('[data-needs]').forEach((el) => { el.hidden = !ok || kpi(el.dataset.needs) != null; });
});

function series(d, key) {
  const byDay = new Map(d.data.map((r) => [r.day, r[key]]));
  const days = d3.utcDay.range(parseDay(d.data[0].day), d3.utcDay.offset(parseDay(d.data[d.data.length - 1].day), 1));
  return days.map((t) => ({t, v: byDay.get(day(t)) || 0}));
}

function spark(el, id, key, color) {
  const d = dash.data(id);
  el.replaceChildren();
  if (d.status !== 'ok' || !d.data.length) return;
  const rows = series(d, key), w = el.clientWidth || 200, h = 40;
  const x = d3.scaleLinear().domain([0, Math.max(1, rows.length - 1)]).range([2, w - 2]);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(rows, (r) => r.v))]).range([h - 3, 4]);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', `Udvikling, ${rows.length} dage`);
  const area = d3.area().x((r, i) => x(i)).y0(h).y1((r) => y(r.v));
  const line = d3.line().x((r, i) => x(i)).y((r) => y(r.v));
  svg.append('path').attr('d', area(rows)).style('fill', color).style('opacity', 0.16);
  svg.append('path').attr('d', line(rows)).style('fill', 'none').style('stroke', color).style('stroke-width', 2).style('stroke-linejoin', 'round');
  const last = rows[rows.length - 1];
  svg.append('circle').attr('cx', x(rows.length - 1)).attr('cy', y(last.v)).attr('r', 3.5).style('fill', color).style('stroke', '#131a22').style('stroke-width', 2);
}
dash.draw('spark-visits', (el) => spark(el, 'web_daily', 'visits', COLORS.web));
dash.draw('spark-sessions', (el) => spark(el, 'game_days', 'sessions', COLORS.game));

// Piletaster flytter gennem søjlerne, Esc lukker.
function keyNav(svg, n, show, hide) {
  let i = n - 1;
  svg.attr('tabindex', 0).on('focus', () => { i = n - 1; show(i); }).on('blur', hide).on('keydown', (e) => {
    if (e.key === 'Escape') { hide(); return; }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault(); i = Math.max(0, Math.min(n - 1, i + step)); show(i);
  });
}

function bars(el, id, key, color, empty) {
  const d = dash.data(id);
  if (d.status !== 'ok' || !d.data.length) {
    el.replaceChildren();
    const p = document.createElement('p');
    p.className = d.status === 'error' ? 'mt-err' : 'mt-cap';
    p.textContent = d.status === 'ok' ? empty : d.status === 'error' ? 'Tallene kunne ikke hentes.' : d.status === 'loading' ? '—' : 'Venter på tilladelse til at hente tallene.';
    el.append(p);
    return;
  }
  const rows = series(d, key);
  const w = el.clientWidth || 360, h = 220, m = {t: 12, r: 8, b: 26, l: 34};
  const x = d3.scaleBand().domain(rows.map((r) => +r.t)).range([m.l, w - m.r]).paddingInner(0.22);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(rows, (r) => r.v))]).nice(4).range([h - m.b, m.t]);
  const step = Math.ceil(rows.length / Math.max(2, Math.floor((w - m.l) / 56)));
  el.replaceChildren();
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', `Søjler pr. dag, ${rows.length} dage, højeste ${d3.max(rows, (r) => r.v)}`);
  const ticks = y.ticks(4).filter(Number.isInteger);
  svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y).attr('y2', y).style('stroke', '#243140').style('stroke-width', 1);
  svg.append('g').selectAll('text').data(ticks).join('text').attr('x', m.l - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text(fmt);
  svg.append('g').selectAll('text').data(rows.filter((r, i) => i % step === 0)).join('text').attr('x', (r) => x(+r.t) + x.bandwidth() / 2).attr('y', h - 7).attr('text-anchor', 'middle').text((r) => short(r.t));
  const bar = svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(+r.t)).attr('width', x.bandwidth()).attr('y', (r) => y(r.v)).attr('height', (r) => Math.max(0, y(0) - y(r.v))).attr('rx', Math.min(4, x.bandwidth() / 2)).style('fill', color);
  const avg = rows.map((r, i) => ({t: r.t, v: d3.mean(rows.slice(Math.max(0, i - 6), i + 1), (q) => q.v)}));
  if (rows.length > 7) svg.append('path').attr('d', d3.line().x((r) => x(+r.t) + x.bandwidth() / 2).y((r) => y(r.v)).curve(d3.curveMonotoneX)(avg)).style('fill', 'none').style('stroke', '#e8eef4').style('stroke-width', 1.5).style('stroke-dasharray', '4 3').style('opacity', 0.75);
  const tip = d3.select(el).append('div').attr('class', 'mt-tip').property('hidden', true);
  const show = (r) => {
    bar.style('opacity', (b) => b === r ? 1 : 0.55);
    tip.property('hidden', false).text(`${short(r.t)}: ${fmt(r.v)}`);
    const tw = tip.node().offsetWidth, k = el.clientWidth / w;
    tip.style('left', Math.max(0, Math.min(el.clientWidth - tw, (x(+r.t) + x.bandwidth() / 2) * k - tw / 2)) + 'px');
  };
  const hide = () => { bar.style('opacity', 1); tip.property('hidden', true); };
  keyNav(svg, rows.length, (i) => show(rows[i]), hide);
  svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(+r.t) - (x.step() - x.bandwidth()) / 2).attr('width', x.step()).attr('y', 0).attr('height', h - m.b).style('fill', 'transparent')
    .on('pointerenter', (e, r) => show(r)).on('pointerleave', hide);
}
dash.draw('chart-game', (el) => bars(el, 'game_days', 'sessions', COLORS.game, 'Ingen sessioner endnu.'));
dash.draw('chart-web', (el) => bars(el, 'web_daily', 'visits', COLORS.web, 'Kommer, når GoatCounter-nøglen er lagt ind.'));

dash.draw('skills-chart', (el) => {
  const d = dash.data('skills');
  if (d.status !== 'ok' || !d.data.length) {
    const p = document.createElement('p');
    p.className = d.status === 'error' ? 'mt-err' : 'mt-cap';
    p.textContent = d.status === 'error' ? 'Tallene kunne ikke hentes.' : d.status === 'ok' ? 'Ingen målinger endnu.' : '—';
    el.replaceChildren(p); return;
  }
  if (d.data.every((r) => !r.forks && !r.stars)) {
    const p = document.createElement('p');
    p.className = 'mt-cap'; p.textContent = 'Ingen forks eller stjerner endnu: ' + d.data.map((r) => r.repo).join(', ');
    el.replaceChildren(p); return;
  }
  const max = Math.max(1, d3.max(d.data, (r) => Math.max(r.forks || 0, r.stars || 0)));
  el.replaceChildren(...d.data.map((r) => {
    const box = document.createElement('div'), h = document.createElement('h3');
    h.textContent = r.repo; box.append(h);
    [['forks', 'Forks', 'var(--git)'], ['stars', 'Stjerner', 'var(--star)']].forEach(([k, label, color]) => {
      const row = document.createElement('div'), track = document.createElement('span'), bar = document.createElement('i'), n = document.createElement('b');
      row.className = 'mt-hbar'; track.setAttribute('role', 'img'); track.setAttribute('aria-label', `${r.repo}, ${label}: ${fmt(r[k])}`);
      bar.style.width = (100 * (r[k] || 0) / max) + '%'; bar.style.background = color;
      n.textContent = fmt(r[k]); n.dataset.source = 'skills'; n.dataset.field = k; n.dataset.where = `repo=${encodeURIComponent(r.repo)}`;
      track.append(bar); row.append(track, n); box.append(row);
    });
    return box;
  }));
});

const tableRows = (name, id, fields, empty) => dash.draw(name, (el) => {
  const d = dash.data(id);
  if (d.status !== 'ok' || !d.data.length) {
    const tr = document.createElement('tr'), td = document.createElement('td');
    td.colSpan = fields.length; td.className = d.status === 'error' ? 'mt-err' : 'mt-cap';
    td.textContent = d.status === 'error' ? 'Tallene kunne ikke hentes.' : d.status === 'ok' ? empty : '—';
    tr.append(td); el.replaceChildren(tr); return;
  }
  el.replaceChildren(...d.data.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = String(r[fields[0]]);
    fields.forEach((f, i) => { const td = document.createElement('td'); if (i) td.className = 'n'; td.textContent = i ? fmt(r[f]) : r[f]; tr.append(td); });
    return tr;
  }));
});
tableRows('clicks-rows', 'clicks', ['title', 'week', 'total'], 'Ingen klik målt endnu.');
tableRows('refs-rows', 'refs', ['kilde', 'week', 'total'], 'Ingen trafikkilder målt endnu. De kommer med den næste indsamling.');
tableRows('traffic-rows', 'traffic', ['repo', 'views', 'clones'], 'Ingen trafik i perioden.');
// Paneler uden tal er skjult, til der er noget at vise.
dash.onData(() => {
  const t = dash.data('traffic'), k = dash.data('skills');
  document.querySelectorAll('#traffic-panel').forEach((el) => { el.hidden = !(t.status === 'ok' && t.data.length); });
  document.querySelectorAll('#skills-panel').forEach((el) => { el.hidden = !(k.status === 'ok' && k.data.some((r) => r.forks || r.stars)); });
});
let tab = 'tal';
function openTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  document.querySelectorAll('[data-page]').forEach((el) => { el.hidden = name !== 'all' && el.dataset.page !== name; });
}
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; openTab(tab); dash.setLink('tab-' + tab); }));
if (location.hash === '#tab-ai') { tab = 'ai'; openTab(tab); }
window.addEventListener('beforeprint', () => openTab('all'));
window.addEventListener('afterprint', () => openTab(tab));

dash.calc('yt_videos', {title: 'YouTube-visninger pr. video', description: 'Nye visninger pr. ISO-uge ud fra daglige totaler. "before" er visninger fra før de viste uger. Uger uden måling er tomme.', inputs: ['daily'], fn: (daily) => {
  const weeksShown = 12, ytDay = d3.utcFormat('%Y-%m-%d'), ytParse = d3.utcParse('%Y-%m-%d');
  const monday = (s) => ytDay(d3.utcMonday.floor(ytParse(s)));
  const pick = (kind) => new Map(daily.filter((r) => r.metric.startsWith(kind + ':')).map((r) => [r.metric.slice(kind.length + 1), r.value]));
  const titles = pick('video_title'), published = pick('video_published'), snaps = new Map();
  daily.filter((r) => r.metric.startsWith('video_views:')).forEach((r) => {
    const id = r.metric.slice('video_views:'.length);
    if (!snaps.has(id)) snaps.set(id, []);
    snaps.get(id).push({date: r.date, week: monday(r.date), v: Number(r.value)});
  });
  const all = [...snaps.values()].flat().map((r) => r.date).sort();
  if (!all.length) return [];
  const since = all[0], first = monday(since);
  const weeks = d3.utcMonday.range(ytParse(first), d3.utcDay.offset(ytParse(monday(all[all.length - 1])), 1)).map(ytDay);
  const shown = weeks.slice(-weeksShown);
  const rows = [...snaps].map(([id, list]) => {
    list.sort((a, b) => a.date < b.date ? -1 : 1);
    const pub = published.get(id);
    let prev = pub && monday(pub) >= first ? 0 : list[0].v;
    const row = {id, title: titles.get(id) || id, published: pub || null, since, total: list[list.length - 1].v, before: prev};
    weeks.forEach((w) => {
      const inWeek = list.filter((r) => r.week === w);
      const n = inWeek.length ? inWeek[inWeek.length - 1].v - prev : null;
      if (inWeek.length) prev = inWeek[inWeek.length - 1].v;
      if (shown.includes(w)) row[w] = n; else row.before += n || 0;
    });
    return row;
  }).sort((a, b) => b.total - a.total);
  const add = (k) => rows.some((r) => r[k] != null) ? rows.reduce((a, r) => a + (r[k] || 0), 0) : null;
  const sum = {id: 'alle', title: 'Alle videoer', published: null, since, total: add('total'), before: add('before')};
  shown.forEach((w) => { sum[w] = add(w); });
  return [...rows, sum];
}});
const ytWeeks = (rows) => rows.length ? Object.keys(rows[0]).filter((k) => /^\d{4}-\d\d-\d\d$/.test(k)).sort() : [];
const weekNo = (w) => Number(d3.utcFormat('%V')(parseDay(w)));
dash.draw('yt-since', (el) => { const d = dash.data('yt_videos'); el.textContent = d.status === 'ok' && d.data.length ? d3.utcFormat('%d.%m.%Y')(parseDay(d.data[0].since)) : '—'; });
dash.calc('web_pages', {title: 'Besøg pr. side', description: 'Besøg pr. ISO-uge og side fra GoatCounter. De seneste 12 uger vises; "before" er besøg fra før dem.', inputs: ['daily'], fn: (daily) => {
  const weeksShown = 12, wDay = d3.utcFormat('%Y-%m-%d'), wParse = d3.utcParse('%Y-%m-%d');
  const monday = (s) => wDay(d3.utcMonday.floor(wParse(s)));
  const hits = daily.filter((r) => r.metric.startsWith('page_visits:')).map((r) => ({path: r.metric.slice('page_visits:'.length), week: monday(r.date), v: Number(r.value)}));
  if (!hits.length) return [];
  const lastDate = daily.map((r) => r.date).sort().pop(), firstWeek = hits.map((r) => r.week).sort()[0];
  const weeks = d3.utcMonday.range(wParse(firstWeek), d3.utcDay.offset(wParse(monday(lastDate)), 1)).map(wDay);
  const shown = weeks.slice(-weeksShown);
  const row = (path, title, list) => {
    const out = {path, title, total: list.reduce((a, r) => a + r.v, 0), before: list.filter((r) => r.week < shown[0]).reduce((a, r) => a + r.v, 0)};
    shown.forEach((w) => { out[w] = list.filter((r) => r.week === w).reduce((a, r) => a + r.v, 0); });
    return out;
  };
  const paths = [...new Set(hits.map((r) => r.path))];
  const rows = paths.map((p) => row(p, p === '/' ? 'Forside (/)' : p, hits.filter((r) => r.path === p))).sort((a, b) => b.total - a.total);
  return [...rows, row('alle', 'Alle sider', hits)];
}});
dash.calc('forks_weekly', {title: 'Nye forks pr. repo', description: 'Ændring i forks pr. ISO-uge ud fra daglige totaler. De seneste 12 uger vises; "before" er forks fra før dem. Uger uden måling er tomme.', inputs: ['daily'], fn: (daily) => {
  const weeksShown = 12, gDay = d3.utcFormat('%Y-%m-%d'), gParse = d3.utcParse('%Y-%m-%d');
  const monday = (s) => gDay(d3.utcMonday.floor(gParse(s)));
  const snaps = new Map();
  daily.filter((r) => r.metric.startsWith('forks:')).forEach((r) => {
    const repo = r.metric.slice('forks:'.length);
    if (!snaps.has(repo)) snaps.set(repo, []);
    snaps.get(repo).push({date: r.date, week: monday(r.date), v: Number(r.value)});
  });
  const all = [...snaps.values()].flat().map((r) => r.date).sort();
  if (!all.length) return [];
  const since = all[0];
  const weeks = d3.utcMonday.range(gParse(monday(since)), d3.utcDay.offset(gParse(monday(all[all.length - 1])), 1)).map(gDay);
  const shown = weeks.slice(-weeksShown);
  const rows = [...snaps].map(([repo, list]) => {
    list.sort((a, b) => a.date < b.date ? -1 : 1);
    let prev = list[0].v;
    const row = {repo, title: repo, since, total: list[list.length - 1].v, before: prev};
    weeks.forEach((w) => {
      const inWeek = list.filter((r) => r.week === w);
      const n = inWeek.length ? inWeek[inWeek.length - 1].v - prev : null;
      if (inWeek.length) prev = inWeek[inWeek.length - 1].v;
      if (shown.includes(w)) row[w] = n; else row.before += n || 0;
    });
    return row;
  }).sort((a, b) => b.total - a.total || (a.repo < b.repo ? -1 : 1));
  const add = (k) => rows.some((r) => r[k] != null) ? rows.reduce((a, r) => a + (r[k] || 0), 0) : null;
  const sum = {repo: 'alle', title: 'Alle repos', since, total: add('total'), before: add('before')};
  shown.forEach((w) => { sum[w] = add(w); });
  return [...rows, sum];
}});
dash.draw('git-since', (el) => { const d = dash.data('forks_weekly'); el.textContent = d.status === 'ok' && d.data.length ? d3.utcFormat('%d.%m.%Y')(parseDay(d.data[0].since)) : '—'; });
dash.calc('linkedin_weekly', {title: 'LinkedIn-klik pr. placering', description: 'Klik pr. ISO-uge og link fra GoatCounter, talt fra 30. nov. 2026. De seneste 12 uger vises; "before" er klik fra før dem.', inputs: ['daily'], fn: (daily) => {
  const weeksShown = 12, start = '2026-11-30', names = {top: 'Øverst på siden', contact: 'Kontakt', footer: 'Footer', linkedin: 'Ikke opdelt'};
  const lDay = d3.utcFormat('%Y-%m-%d'), lParse = d3.utcParse('%Y-%m-%d');
  const monday = (s) => lDay(d3.utcMonday.floor(lParse(s)));
  if (!daily.some((r) => r.source === 'goatcounter')) return [];
  const read = (test) => daily.filter(test).map((r) => ({metric: r.metric, week: monday(r.date), v: Number(r.value)}));
  const parts = read((r) => r.metric.startsWith('linkedin_clicks:')), totals = read((r) => r.metric === 'linkedin_clicks');
  const lastDate = daily.map((r) => r.date).concat(start).sort().pop();
  const weeks = d3.utcMonday.range(lParse(start), d3.utcDay.offset(lParse(monday(lastDate)), 1)).map(lDay);
  const shown = weeks.slice(-weeksShown);
  const sumOf = (list) => list.reduce((a, r) => a + r.v, 0);
  const row = (place, title, list) => {
    const out = {place, title, total: sumOf(list), before: sumOf(list.filter((r) => r.week < shown[0]))};
    shown.forEach((w) => { out[w] = sumOf(list.filter((r) => r.week === w)); });
    return out;
  };
  const places = [...new Set(['top', 'contact', 'footer', ...parts.map((r) => r.metric.split(':')[1])])];
  const rows = places.map((p) => row(p, names[p] || p, parts.filter((r) => r.metric === 'linkedin_clicks:' + p)));
  return [...rows.sort((a, b) => b.total - a.total), row('alle', 'Alle klik', totals)];
}});
dash.calc('topics_weekly', {title: 'Sessioner pr. emne', description: 'Summen af sessioner pr. dag, samlet pr. ISO-uge og emne. De seneste 12 uger vises; "before" er sessioner fra før dem.', inputs: ['game_topics'], fn: (topics) => {
  const weeksShown = 12, names = {addition: 'Plus', subtraction: 'Minus', multiplication: 'Gange', division: 'Division', mixed: 'Blandet', spelling: 'Stavning'};
  const tDay = d3.utcFormat('%Y-%m-%d'), tParse = d3.utcParse('%Y-%m-%d');
  const monday = (s) => tDay(d3.utcMonday.floor(tParse(s)));
  if (!topics.length) return [];
  const list = topics.map((r) => ({topic: r.topic, week: monday(r.day), v: r.sessions}));
  const sorted = list.map((r) => r.week).sort();
  const today = tDay(new Date()), last = monday(today) > sorted[sorted.length - 1] ? monday(today) : sorted[sorted.length - 1];
  const weeks = d3.utcMonday.range(tParse(sorted[0]), d3.utcDay.offset(tParse(last), 1)).map(tDay);
  const shown = weeks.slice(-weeksShown);
  const sumOf = (rows) => rows.reduce((a, r) => a + r.v, 0);
  const row = (topic, title) => {
    const mine = list.filter((r) => r.topic === topic);
    const out = {topic, title, total: sumOf(mine), before: sumOf(mine.filter((r) => r.week < shown[0]))};
    shown.forEach((w) => { out[w] = sumOf(mine.filter((r) => r.week === w)); });
    return out;
  };
  const keys = [...new Set(list.map((r) => r.topic))].filter((k) => k !== 'alle');
  return [...keys.map((k) => row(k, names[k] || k)).sort((a, b) => b.total - a.total), row('alle', 'Alle sessioner')];
}});
dash.calc('installs_weekly', {title: 'Installationer pr. enhed', description: 'Installationer pr. ISO-uge og enhed fra GoatCounter, talt fra 30. nov. 2026. De seneste 12 uger vises; "before" er installationer fra før dem.', inputs: ['daily'], fn: (daily) => {
  const weeksShown = 12, start = '2026-11-30', iDay = d3.utcFormat('%Y-%m-%d'), iParse = d3.utcParse('%Y-%m-%d');
  const monday = (s) => iDay(d3.utcMonday.floor(iParse(s)));
  if (!daily.some((r) => r.source === 'goatcounter')) return [];
  const read = (metric) => daily.filter((r) => r.metric === metric).map((r) => ({week: monday(r.date), v: Number(r.value)}));
  const lastDate = daily.map((r) => r.date).concat(start).sort().pop();
  const weeks = d3.utcMonday.range(iParse(start), d3.utcDay.offset(iParse(monday(lastDate)), 1)).map(iDay);
  const shown = weeks.slice(-weeksShown);
  const sumOf = (rows) => rows.reduce((a, r) => a + r.v, 0);
  const row = (item, title, list) => {
    const out = {item, title, total: sumOf(list), before: sumOf(list.filter((r) => r.week < shown[0]))};
    shown.forEach((w) => { out[w] = sumOf(list.filter((r) => r.week === w)); });
    return out;
  };
  const names = {mobile: 'Mobil', desktop: 'Computer', 'math-trail-install': 'Ikke opdelt'};
  const keys = [...new Set(['mobile', 'desktop', ...daily.filter((r) => r.metric.startsWith('game_installs:')).map((r) => r.metric.slice('game_installs:'.length))])];
  return [...keys.map((k) => row(k, names[k] || k, read('game_installs:' + k))).sort((x, y) => y.total - x.total), row('alle', 'Alle installationer', read('game_installs'))];
}});
// Én søjlegraf pr. række. Alle emner har samme skala, totalen sin egen.
function weekCharts(el, id, key, color, empty) {
  const d = dash.data(id);
  el.replaceChildren();
  const weeks = d.status === 'ok' ? ytWeeks(d.data) : [];
  if (!weeks.length) {
    const p = document.createElement('p');
    p.className = d.status === 'error' ? 'mt-err' : 'mt-cap';
    p.textContent = d.status === 'ok' ? empty : d.status === 'error' ? 'Tallene kunne ikke hentes.' : d.status === 'loading' ? '—' : 'Venter på tilladelse til at hente tallene.';
    el.append(p);
    return;
  }
  const now = d3.timeFormat('%Y-%m-%d')(d3.timeMonday.floor(new Date()));
  const total = d.data.filter((r) => r[key] === 'alle'), items = d.data.filter((r) => r[key] !== 'alle');
  const cell = (r, field) => {
    const s = document.createElement('b');
    s.dataset.source = id; s.dataset.field = field; s.dataset.where = `${key}=${encodeURIComponent(r[key])}`; s.textContent = fmt(r[field]);
    return s;
  };
  const quiet = (r) => weeks.every((k) => !r[k]), rest = items.filter(quiet);
  const boxes = [...total, ...items].filter((r) => !quiet(r)).map((r) => {
    const box = document.createElement('div'), h = document.createElement('h3'), cap = document.createElement('p'), chart = document.createElement('div');
    const all = r[key] === 'alle', mark = (field) => cell(r, field);
    box.className = all ? 'mt-mini all' : 'mt-mini'; h.textContent = r.title; cap.className = 'mt-cap'; chart.className = 'mt-chart';
    cap.append('I alt ', mark('total'));
    if (r.before) cap.append(` · før uge ${weekNo(weeks[0])}: `, mark('before'));
    box.append(h, cap, chart); el.append(box);
    return {r, all, chart};
  });
  el.classList.toggle('quiet', !boxes.length);
  if (rest.length) {
    const p = document.createElement('p');
    p.className = 'mt-cap mt-rest';
    const some = d.data.some((r) => r.total);
    p.append(some ? (boxes.length ? 'Intet i de viste uger: ' : 'Intet nyt i de viste uger. I alt: ') : 'Ingen endnu: ');
    rest.forEach((r, i) => { p.append((i ? ', ' : '') + r.title); if (some) p.append(' (', cell(r, 'total'), ')'); });
    el.append(p);
  }
  boxes.forEach(({r, all, chart}) => {
    const vals = (all ? total : items).flatMap((q) => weeks.map((k) => q[k] || 0));
    const w = chart.clientWidth || 300, h = all ? 190 : 150, m = {t: 18, r: 8, b: 36, l: 34};
    const x = d3.scaleBand().domain(weeks).range([m.l, w - m.r]).paddingInner(0.22).paddingOuter(0.11);
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(vals)), Math.max(1, d3.max(vals))]).nice(3).range([h - m.b, m.t]);
    const bw = Math.min(64, x.bandwidth()), mid = (k) => x(k) + x.bandwidth() / 2;
    const step = Math.ceil(weeks.length / Math.max(1, Math.floor((w - m.l) / 48)));
    const svg = d3.select(chart).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', `${r.title}, pr. uge: ${weeks.map((k) => `uge ${weekNo(k)}${k === now ? ' (i gang)' : ''} ${r[k] == null ? 'ikke målt' : fmt(r[k])}`).join(', ')}`);
    const ticks = y.ticks(3).filter(Number.isInteger), data = weeks.map((k) => ({k, v: r[k]}));
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y).attr('y2', y).style('stroke', '#243140');
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', m.l - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text(fmt);
    svg.append('g').selectAll('text').data(weeks.filter((k, i) => (weeks.length - 1 - i) % step === 0)).join('text').attr('x', mid).attr('y', h - 19).attr('text-anchor', 'middle').text((k) => `Uge ${weekNo(k)}`);
    svg.append('g').selectAll('text').data(weeks.filter((k) => k === now)).join('text').attr('x', mid).attr('y', h - 6).attr('text-anchor', 'middle').text('i gang');
    const bar = svg.append('g').selectAll('rect').data(data).join('rect').attr('x', (p) => mid(p.k) - bw / 2).attr('width', bw).attr('y', (p) => y(Math.max(0, p.v || 0))).attr('height', (p) => Math.abs(y(0) - y(p.v || 0))).attr('rx', Math.min(4, bw / 2)).style('fill', color).style('fill-opacity', (p) => p.k === now ? 0.45 : 1);
    svg.append('g').selectAll('text').data(data.filter((p) => p.v != null)).join('text').attr('x', (p) => mid(p.k)).attr('y', (p) => y(Math.max(0, p.v)) - 5).attr('text-anchor', 'middle').style('fill', '#e8eef4').text((p) => fmt(p.v));
    const tip = d3.select(chart).append('div').attr('class', 'mt-tip').property('hidden', true);
    const show = (p) => {
      bar.style('opacity', (b) => b === p ? 1 : 0.55);
      tip.property('hidden', false).text(`Uge ${weekNo(p.k)}${p.k === now ? ' (i gang)' : ''}: ${p.v == null ? 'ikke målt' : fmt(p.v)}`);
      const tw = tip.node().offsetWidth;
      tip.style('left', Math.max(0, Math.min(chart.clientWidth - tw, mid(p.k) * chart.clientWidth / w - tw / 2)) + 'px');
    };
    const hide = () => { bar.style('opacity', 1); tip.property('hidden', true); };
    keyNav(svg, data.length, (i) => show(data[i]), hide);
    svg.append('g').selectAll('rect').data(data).join('rect').attr('x', (p) => mid(p.k) - x.step() / 2).attr('width', x.step()).attr('y', 0).attr('height', h).style('fill', 'transparent')
      .on('pointerenter', (e, p) => show(p)).on('pointerleave', hide);
  });
}
dash.draw('web-chart', (el) => weekCharts(el, 'web_pages', 'path', 'var(--web)', 'Ingen målinger endnu.'));
dash.draw('git-chart', (el) => weekCharts(el, 'forks_weekly', 'repo', 'var(--git)', 'Ingen målinger endnu.'));
dash.draw('li-chart', (el) => weekCharts(el, 'linkedin_weekly', 'place', 'var(--li)', 'Ingen målinger endnu.'));
dash.draw('game-chart', (el) => weekCharts(el, 'topics_weekly', 'topic', 'var(--game)', 'Ingen sessioner endnu.'));
dash.draw('inst-chart', (el) => weekCharts(el, 'installs_weekly', 'item', 'var(--inst)', 'Ingen målinger endnu.'));
dash.draw('yt-chart', (el) => weekCharts(el, 'yt_videos', 'id', 'var(--yt)', 'Ingen målinger pr. video endnu.'));
document.querySelectorAll('[data-toggle]').forEach((card) => card.addEventListener('click', () => {
  const opening = [...document.querySelectorAll('#' + card.dataset.toggle)].some((panel) => panel.hidden);
  document.querySelectorAll('[data-toggle]').forEach((c) => {
    const open = c === card && opening;
    c.classList.toggle('open', open);
    c.querySelectorAll('.mt-more').forEach((btn) => btn.setAttribute('aria-expanded', String(open)));
    document.querySelectorAll('#' + c.dataset.toggle).forEach((panel) => {
      panel.hidden = !open;
      if (open) panel.scrollIntoView({block: 'nearest'});
    });
  });
}));
dash.calc('ai_progress', {title: 'AI-noter i tal', description: 'Antal billeder, antal anbefalinger med en prompt og hvor mange der er krydset af.', inputs: ['ai_recs', 'ai_photos', 'ai_done'], fn: (recs, photos, done) => {
  const todo = recs.filter((r) => r.prompt), ticked = new Set(done.filter((r) => r.done).map((r) => r.id));
  return [{photos: photos.length, total: todo.length, done: todo.filter((r) => ticked.has(r.id)).length}];
}});
const aiNum = (k) => { const c = dash.data('ai_progress'); return c.status === 'ok' && c.data[0] ? fmt(c.data[0][k]) : '—'; };
dash.draw('ai-count', (el) => { el.textContent = aiNum('photos'); });
dash.draw('ai-done-n', (el) => { el.textContent = aiNum('done'); });
dash.draw('ai-total', (el) => { el.textContent = aiNum('total'); });
let aiGroup = 'Gør nu';
const aiOpen = new Set();
async function aiSave(id, done) {
  let ok = true;
  try { app.saveDone(id, done); } catch (e) { ok = false; }
  document.querySelectorAll('[data-ai-unsaved]').forEach((p) => { p.hidden = ok; });
  if (!ok) dash.draw('ai-recs');
}
dash.draw('ai-recs', (el) => {
  const d = dash.data('ai_recs'), s = dash.data('ai_done');
  if (d.status !== 'ok') {
    const p = document.createElement('p'); p.className = d.status === 'error' ? 'mt-err' : 'mt-cap';
    p.textContent = d.status === 'error' ? 'Noterne kunne ikke hentes.' : '—';
    el.replaceChildren(p); return;
  }
  const ticked = new Set((s.status === 'ok' ? s.data : []).filter((r) => r.done).map((r) => r.id));
  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  el.replaceChildren(...d.data.filter((r) => r.group !== 'Har du allerede' && !ticked.has(r.id) && (!aiGroup || r.group === aiGroup)).map((r) => {
    const card = make('article', 'mt-rec'); card.dataset.done = ticked.has(r.id) ? '1' : '0';
    const tag = make('div', 'mt-rec-tag');
    tag.append(make('b', '', r.group));
    if (r.effect) tag.append(make('span', '', 'Effekt: ' + r.effect));
    if (r.effort) tag.append(make('span', '', 'Tid (skøn): ' + r.effort));
    tag.append(make('span', '', 'Billede ' + r.photos));
    card.append(tag, make('h3', '', r.title));
    [['Idé: ', r.idea], ['I dag: ', r.have], [r.prompt ? 'Gevinst: ' : 'Vurdering: ', r.gain]].forEach(([label, text]) => {
      const p = make('p'); p.append(make('b', '', label), text); card.append(p);
    });
    if (r.prompt) {
      const det = make('details'); det.open = aiOpen.has(r.id);
      det.addEventListener('toggle', () => { if (det.open) aiOpen.add(r.id); else aiOpen.delete(r.id); });
      det.append(make('summary', '', 'Prompt til Claude'), make('pre', '', r.prompt));
      const lab = make('label'), box = make('input'); box.type = 'checkbox'; box.checked = ticked.has(r.id);
      box.addEventListener('change', () => aiSave(r.id, box.checked));
      lab.append(box, 'Gjort'); card.append(det, lab);
    }
    return card;
  }));
});
dash.draw('ai-photos', (el) => {
  const d = dash.data('ai_photos');
  el.replaceChildren(...(d.status === 'ok' ? d.data : []).map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = String(r.nr);
    ['nr', 'date', 'topic', 'source', 'note'].forEach((k) => { const td = document.createElement('td'); td.textContent = r[k]; tr.append(td); });
    return tr;
  }));
});
document.querySelectorAll('[data-aigroup]').forEach((b) => b.addEventListener('click', () => {
  aiGroup = b.dataset.aigroup;
  document.querySelectorAll('[data-aigroup]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  dash.draw('ai-recs');
}));
