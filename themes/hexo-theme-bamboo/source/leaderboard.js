(() => {
  const root = document.querySelector('.leaderboard');
  if (!root) return;

  const TOP = 15;
  const SVG = 'http://www.w3.org/2000/svg';
  const arena = (id, label) => ({ id, label, key: 'elo', better: 'high', note: 'Arena Elo score from blind human preference votes' });
  const TABS = [
    { id: 'language', label: 'Language', views: [
      { id: 'intelligence', label: 'Intelligence', key: 'intelligence', better: 'high', note: 'Artificial Analysis Intelligence Index' },
      { id: 'cost', label: 'Cost', key: 'cost_per_task', better: 'low', money: true, scoped: true, scatter: true,
        note: 'Average USD cost per Intelligence Index task' },
      { id: 'speed', label: 'Speed', key: 'speed', better: 'high', unit: ' tok/s', scoped: true, note: 'Output tokens per second' }
    ] },
    { id: 'image', label: 'Image', views: [arena('text_to_image', 'Text to Image'), arena('image_editing', 'Image Editing')] },
    { id: 'video', label: 'Video', views: [
      arena('text_to_video', 'Text to Video'),
      arena('image_to_video', 'Image to Video'),
      arena('text_to_video_audio', 'Text to Video + Audio'),
      arena('image_to_video_audio', 'Image to Video + Audio')
    ] },
    { id: 'speech', label: 'Speech', views: [
      arena('text_to_speech', 'Text to Speech'),
      { id: 'speech_to_text', label: 'Speech to Text', key: 'wer', better: 'low', note: 'Word error rate index' }
    ] }
  ];
  const LANGUAGE_COLUMNS = [
    ['intelligence', 'Intelligence'], ['cost_per_task', 'Cost/Task', true], ['speed', 'Tokens/s'], ['ttft', 'TTFT (s)'],
    ['price_input', 'Input $/1M', true], ['price_output', 'Output $/1M', true],
    ['engineering', 'Engineering'], ['finance', 'Finance'], ['economics', 'Economics'],
    ['legal', 'Legal'], ['healthcare', 'Healthcare'], ['strategy', 'Strategy & Ops']
  ];
  const INTELLIGENCE = TABS[0].views[0];

  const tabsEl = root.querySelector('.lb-tabs');
  const viewsEl = root.querySelector('.lb-views');
  const body = root.querySelector('.lb-body');
  const state = { tab: TABS[0], view: INTELLIGENCE, sort: null, desc: true, filter: '', all: false, variants: false };
  let data;
  let scored = [];
  let families = [];

  const el = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (name === 'class') node.className = value;
      else if (name === 'text') node.textContent = value;
      else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value);
    }
    node.append(...children.filter(child => child != null));
    return node;
  };
  const svg = (tag, attrs = {}, text) => {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text != null) node.textContent = text;
    return node;
  };
  const isNum = value => typeof value === 'number' && Number.isFinite(value);
  const format = (value, money) => {
    if (!isNum(value)) return '\u2013';
    if (money) return '$' + (value > 0 && value < 0.1 ? value.toFixed(3) : value.toFixed(2));
    const digits = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2;
    return value.toLocaleString('en-US', { maximumFractionDigits: digits });
  };
  const rgb = color => {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(color || '');
    if (!match) return null;
    const hex = match[1].length === 3 ? [...match[1]].map(c => c + c).join('') : match[1];
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  };
  const luminance = channels => {
    const [r, g, b] = channels.map(c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // Creator brand colors (for example OpenAI's near-black) can vanish against a theme's
  // background, so each color is mixed toward white or black until it is clearly visible.
  const THEMES = {
    c: { bg: [241, 246, 255], toward: [0, 0, 0], min: 3 },
    cd: { bg: [24, 41, 48], toward: [255, 255, 255], min: 4 }
  };
  const paint = (node, color) => {
    const base = rgb(color);
    if (!base) return;
    for (const [name, { bg, toward, min }] of Object.entries(THEMES)) {
      let mixed = base;
      for (let step = 1; step <= 10 && contrast(mixed, bg) < min; step++) {
        mixed = base.map((c, i) => Math.round(c + (toward[i] - c) * step / 10));
      }
      node.style.setProperty(`--${name}`, `rgb(${mixed.join(' ')})`);
    }
  };
  const language = () => state.tab.id === 'language';
  const ranked = (view, rows) => rows
    .filter(row => isNum(row[view.key]))
    .sort((a, b) => (view.better === 'high' ? b[view.key] - a[view.key] : a[view.key] - b[view.key]));

  // "Claude Opus 5.6 (Max, Default Fallback)" -> base "Claude Opus 5.6", tier "Max".
  function prepareLanguage() {
    scored = (data.language?.models || []).filter(row => isNum(row.intelligence)).map(row => {
      const match = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(row.name);
      return { ...row, base: match ? match[1] : row.name, tier: match ? match[2].split(',')[0].trim() : '' };
    });
    const best = new Map();
    for (const row of ranked(INTELLIGENCE, scored)) {
      const key = `${row.creator}|${row.base}`;
      if (!best.has(key)) best.set(key, row);
    }
    families = [...best.values()];
  }

  const pool = () => (language() ? (state.variants ? scored : families) : data.media?.[state.view.id] || []);
  // Cost and speed rank the top models by intelligence, so cheap or fast but weak models do not dominate.
  const featured = view => (view.scoped
    ? ranked(INTELLIGENCE, pool()).slice(0, TOP)
    : ranked(view, pool()).slice(0, TOP));
  const label = row => ({ name: row.base || row.name, detail: [row.creator, row.tier].filter(Boolean).join(' \u00b7 ') });

  function select(tab, view, push = true) {
    state.tab = tab;
    state.view = view;
    state.sort = view.key;
    state.desc = view.better === 'high';
    state.filter = '';
    state.all = false;
    if (push) history.replaceState(null, '', `#${tab.id}/${view.id}`);
    render();
  }

  function renderNav() {
    tabsEl.replaceChildren(...TABS.map(tab => el('button', {
      role: 'tab', 'aria-selected': String(tab === state.tab), text: tab.label, onclick: () => select(tab, tab.views[0])
    })));
    viewsEl.replaceChildren(...state.tab.views.map(view => el('button', {
      'aria-pressed': String(view === state.view), text: view.label, onclick: () => select(state.tab, view)
    })));
  }

  function chart(view) {
    const rows = ranked(view, featured(view));
    if (!rows.length) return el('p', { class: 'lb-empty', text: 'No data is available for this benchmark yet.' });
    const values = rows.map(row => row[view.key]);
    const max = Math.max(...values);
    const min = Math.min(...values);
    // Elo scores cluster far from zero, so start their axis just below the lowest score.
    const floor = view.key === 'elo' ? min - (max - min) * 0.15 - 1 : 0;
    const scope = view.scoped ? `among the top ${TOP} by Intelligence` : `top ${rows.length}`;
    return el('div', { class: 'lb-chart' },
      el('p', { class: 'lb-note', text: `${view.note} \u00b7 ${view.better === 'high' ? 'higher' : 'lower'} is better \u00b7 ${scope}` }),
      el('ol', {}, ...rows.map(row => {
        const width = max > floor ? ((row[view.key] - floor) / (max - floor)) * 100 : 100;
        const bar = el('span', { class: 'lb-bar' });
        bar.style.width = Math.max(width, 1.5) + '%';
        paint(bar, row.color);
        const { name, detail } = label(row);
        return el('li', {},
          el('span', { class: 'lb-name', title: row.name }, el('strong', { text: name }), el('small', { text: detail })),
          el('span', { class: 'lb-track' }, bar),
          el('span', { class: 'lb-value', text: format(row[view.key], view.money) + (view.unit || '') }));
      })));
  }

  function ticks(min, max, count) {
    const raw = (max - min) / count;
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map(n => n * power).find(n => n >= raw);
    const result = [];
    for (let value = Math.ceil(min / step) * step; value <= max; value += step) result.push(+value.toFixed(6));
    return result;
  }

  function scatter(rows) {
    const points = rows.filter(row => isNum(row.intelligence) && isNum(row.cost_per_task) && row.cost_per_task > 0);
    if (points.length < 2) return null;
    const [W, H, L, R, T, B] = [760, 400, 48, 24, 16, 44];
    const logs = points.map(row => Math.log10(row.cost_per_task));
    const scores = points.map(row => row.intelligence);
    const pad = (lo, hi, by) => (hi - lo < by ? [lo - by, hi + by] : [lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.06]);
    const [x0, x1] = pad(Math.min(...logs), Math.max(...logs), 0.3);
    const [y0, y1] = pad(Math.min(...scores), Math.max(...scores), 2);
    const X = value => L + ((Math.log10(value) - x0) / (x1 - x0)) * (W - L - R);
    const Y = value => H - B - ((value - y0) / (y1 - y0)) * (H - T - B);
    const chartEl = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Intelligence versus cost per task' });

    for (let power = Math.floor(x0); power <= Math.ceil(x1); power++) {
      for (const n of [1, 2, 5]) {
        const value = n * 10 ** power;
        if (Math.log10(value) < x0 || Math.log10(value) > x1) continue;
        chartEl.append(svg('line', { class: 'grid', x1: X(value), x2: X(value), y1: T, y2: H - B }),
          svg('text', { x: X(value), y: H - B + 18, 'text-anchor': 'middle' }, format(value, true)));
      }
    }
    for (const value of ticks(y0, y1, 5)) {
      chartEl.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: Y(value), y2: Y(value) }),
        svg('text', { x: L - 8, y: Y(value) + 4, 'text-anchor': 'end' }, value));
    }
    chartEl.append(svg('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, 'Cost per task (USD, log scale)'),
      svg('text', { x: 14, y: (T + H - B) / 2, 'text-anchor': 'middle', transform: `rotate(-90 14 ${(T + H - B) / 2})` }, 'Intelligence'));

    const showLabels = points.length <= 20;
    const placed = [];
    // Try a few label positions and skip the label when all of them collide; the tooltip still names the point.
    const place = (x, y, text) => {
      const width = text.length * 6.2;
      for (const [dx, dy, anchor] of [[8, 4, 'start'], [-8, 4, 'end'], [8, -9, 'start'], [8, 17, 'start'], [-8, -9, 'end'], [-8, 17, 'end']]) {
        const left = anchor === 'start' ? x + dx : x + dx - width;
        const box = { left, right: left + width, top: y + dy - 11, bottom: y + dy + 2 };
        if (box.left < L || box.right > W - R) continue;
        if (placed.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) continue;
        placed.push(box);
        return svg('text', { x: x + dx, y: y + dy, 'text-anchor': anchor }, text);
      }
      return null;
    };
    for (const row of points) {
      const x = X(row.cost_per_task);
      const y = Y(row.intelligence);
      const { name, detail } = label(row);
      const group = svg('g', { class: 'point' });
      const dot = svg('circle', { cx: x, cy: y, r: 5 });
      paint(dot, row.color);
      group.append(svg('title', {}, `${name} (${detail}): Intelligence ${format(row.intelligence)}, ${format(row.cost_per_task, true)} per task`), dot);
      chartEl.append(group);
    }
    if (showLabels) {
      // Dots are placed first so labels can avoid them, then labels are added on top.
      for (const row of points) placed.push({ left: X(row.cost_per_task) - 5, right: X(row.cost_per_task) + 5, top: Y(row.intelligence) - 5, bottom: Y(row.intelligence) + 5 });
      [...chartEl.querySelectorAll('.point')].forEach((group, index) => {
        const row = points[index];
        const text = place(X(row.cost_per_task), Y(row.intelligence), label(row).name);
        if (text) group.append(text);
      });
    }
    return el('figure', { class: 'lb-scatter' }, chartEl,
      el('figcaption', { text: 'Top-left is best: higher intelligence at a lower cost per task.' }));
  }

  function controls(view, total) {
    const search = el('input', { type: 'search', placeholder: 'Search all models', 'aria-label': 'Search models', value: state.filter });
    search.addEventListener('input', () => {
      state.filter = search.value;
      root.querySelector('.lb-table').replaceWith(table(view));
      const next = root.querySelector('.lb-table input[type=search]');
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    });
    const variants = language() ? el('label', { class: 'lb-toggle' },
      el('input', { type: 'checkbox', ...(state.variants ? { checked: '' } : {}), onchange: event => {
        state.variants = event.target.checked;
        render();
      } }), 'Show every reasoning level') : null;
    const more = total > TOP ? el('button', { class: 'lb-more', text: state.all ? `Show top ${TOP}` : `Show all ${total} models`, onclick: () => {
      state.all = !state.all;
      render();
    } }) : null;
    return el('div', { class: 'lb-controls' }, search, variants, more);
  }

  function table(view) {
    const columns = language()
      ? LANGUAGE_COLUMNS
      : view.key === 'wer' ? [['wer', 'WER index']] : [['elo', 'Elo'], ['ci_95', '95% CI']];
    const needle = state.filter.trim().toLowerCase();
    const all = pool();
    const base = needle ? all.filter(row => `${row.name} ${row.creator}`.toLowerCase().includes(needle)) : state.all ? all : featured(view);
    const sorted = [...base].sort((a, b) => {
      const x = a[state.sort];
      const y = b[state.sort];
      if (!isNum(x) || !isNum(y)) return isNum(x) ? -1 : isNum(y) ? 1 : 0;
      return state.desc ? y - x : x - y;
    });
    const header = ([key, text]) => el('th', { scope: 'col', 'aria-sort': state.sort === key ? (state.desc ? 'descending' : 'ascending') : 'none' },
      el('button', { text, onclick: () => {
        state.desc = state.sort === key ? !state.desc : true;
        state.sort = key;
        root.querySelector('.lb-table').replaceWith(table(view));
      } }));
    return el('div', { class: 'lb-table' },
      controls(view, all.length),
      el('div', { class: 'lb-scroll' },
        el('table', {},
          el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: '#' }), el('th', { scope: 'col', text: 'Model' }),
            el('th', { scope: 'col', text: 'Creator' }), ...columns.map(header))),
          el('tbody', {}, ...sorted.map((row, index) => el('tr', {},
            el('td', { text: String(index + 1) }),
            el('th', { scope: 'row', title: row.name }, row.base || row.name, row.tier ? el('small', { text: row.tier }) : null),
            el('td', { text: row.creator }),
            ...columns.map(([key, , money]) => el('td', { text: format(row[key], money) }))))))),
      sorted.length ? null : el('p', { class: 'lb-empty', text: 'No models match the search.' }));
  }

  function render() {
    renderNav();
    const view = state.view;
    const scatterRows = state.all ? pool() : featured(view);
    body.replaceChildren(...[chart(view), view.scatter ? scatter(scatterRows) : null, table(view)].filter(Boolean));
  }

  function fromHash() {
    const [tabId, viewId] = location.hash.slice(1).split('/');
    const tab = TABS.find(item => item.id === tabId) || TABS[0];
    select(tab, tab.views.find(item => item.id === viewId) || tab.views[0], false);
  }

  fetch(root.dataset.src, { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : Promise.reject(new Error(response.status))))
    .then(json => {
      data = json;
      prepareLanguage();
      if (json.updated_at) {
        root.querySelector('.lb-updated').textContent =
          `Updated ${new Date(json.updated_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`;
      }
      fromHash();
      addEventListener('hashchange', fromHash);
    })
    .catch(() => {
      body.replaceChildren(el('p', { class: 'lb-empty', text: 'Leaderboard data is not available right now. Please check back later.' }));
    });
})();
