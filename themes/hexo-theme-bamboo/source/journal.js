'use strict';

document.querySelector('#appearance').addEventListener('click', () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('appearance', root.dataset.theme);
});

const currentMenu = document.querySelector('.menu [aria-current]');
if (currentMenu) currentMenu.parentElement.scrollLeft = currentMenu.offsetLeft - currentMenu.parentElement.offsetLeft - 8;

function setupReading() {
  const progress = document.querySelector('progress');
  const outline = document.querySelector('aside details');
  if (outline && matchMedia('(max-width: 900px)').matches) outline.open = false;
  const sections = Array.from(document.querySelectorAll('.toc-link[href]'), link => ({
    link, heading: document.getElementById(decodeURIComponent(link.hash.slice(1)))
  })).filter(section => section.heading);
  let current;
  function update() {
    const distance = document.documentElement.scrollHeight - innerHeight;
    progress.value = distance > 0 ? scrollY / distance : 1;
    let active = sections[0];
    for (const section of sections) {
      if (section.heading.getBoundingClientRect().top > 110) break;
      active = section;
    }
    if (progress.value === 1) active = sections[sections.length - 1];
    if (active !== current) {
      current?.link.removeAttribute('aria-current');
      current = active;
      current.link.setAttribute('aria-current', 'location');
      const pane = outline.parentElement;
      const offset = current.link.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      if (offset < 0 || offset + current.link.offsetHeight > pane.clientHeight) {
        pane.scrollTop += offset - pane.clientHeight / 2;
      }
    }
  }
  window.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(document.body);
  update();

  for (const block of document.querySelectorAll('figure.highlight')) {
    const code = block.querySelector('.code pre');
    if (!code) continue;
    const bar = document.createElement('div');
    bar.className = 'code-head';
    bar.textContent = block.classList[1] || 'Code';
    const copy = document.createElement('button');
    copy.textContent = 'Copy';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.innerText);
        copy.textContent = 'Copied!';
      } catch (error) {
        console.error('Clipboard unavailable', error);
        copy.textContent = 'Copy failed';
      }
      setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
    });
    bar.append(copy);
    block.prepend(bar);
  }
}

if (document.querySelector('article')) setupReading();

const checklist = document.querySelector('.best-practices #Checklist + ul');
if (checklist) {
  checklist.classList.add('practice-checks');
  for (const item of checklist.children) {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    label.append(checkbox, ...item.childNodes);
    item.append(label);
  }
}

const dialog = document.querySelector('#search');
const input = dialog.querySelector('input');
const results = dialog.querySelector('#results');
const filters = dialog.querySelectorAll('.filters button');
let articles;
let topics;
let loading = false;
let filter = 'All';
let selected;

async function loadIndex() {
  const [posts, subjects] = await Promise.all([fetch(dialog.dataset.index), fetch(dialog.dataset.topics)]);
  if (!posts.ok || !subjects.ok) throw new Error(`Search index: ${posts.status}, ${subjects.status}`);
  const index = new DOMParser().parseFromString(await posts.text(), 'application/xml');
  if (index.querySelector('parsererror')) throw new Error('Invalid search XML');
  topics = await subjects.json();
  const names = JSON.parse(dialog.dataset.labels);
  articles = Array.from(index.querySelectorAll('entry'), entry => {
    const text = selector => entry.querySelector(selector)?.textContent.trim() || '';
    const labels = Array.from(entry.querySelectorAll('tag'), node => node.textContent.trim());
    if (names[text('category')]) labels.unshift(names[text('category')]);
    return {
      title: text('title'),
      url: text('url'),
      meta: [...new Set(labels)].slice(0, 4).join(' · '),
      body: `${labels.join(' ')} ${text('content').replace(/<[^>]+>/g, ' ')}`.toLowerCase()
    };
  });
}

function selectResult(link) {
  selected?.removeAttribute('aria-current');
  selected = link;
  selected?.setAttribute('aria-current', 'true');
}

function renderResults() {
  if (!articles) return;
  results.replaceChildren();
  const query = input.value.trim().toLowerCase();
  const matches = item => item.title.toLowerCase().includes(query);
  function group(name, items) {
    if (!items.length) return;
    const heading = document.createElement('small');
    heading.textContent = name.toUpperCase();
    results.append(heading);
    for (const item of items) {
      const link = document.createElement('a');
      link.href = item.url;
      const start = item.title.toLowerCase().indexOf(query);
      if (query && start >= 0) {
        const mark = document.createElement('mark');
        mark.textContent = item.title.slice(start, start + query.length);
        link.append(item.title.slice(0, start), mark, item.title.slice(start + query.length));
      } else {
        link.textContent = item.title;
      }
      const info = document.createElement('small');
      info.textContent = item.meta ?? `${item.count} ${item.count === 1 ? 'article' : 'articles'}`;
      link.append(info);
      results.append(link);
    }
  }
  if (filter !== 'Topics') {
    const hits = articles.filter(matches);
    if (query) hits.push(...articles.filter(item => !matches(item) && item.body.includes(query)));
    group('Articles', filter === 'All' ? hits.slice(0, 5) : hits);
  }
  if (filter !== 'Articles') {
    const hits = topics.filter(matches);
    group('Topics', filter === 'All' ? hits.slice(0, 5) : hits);
  }
  if (!results.childElementCount) results.textContent = 'No results found.';
  results.scrollTop = 0;
  selectResult(results.querySelector('a'));
}

async function openSearch() {
  dialog.showModal();
  input.select();
  if (articles || loading) return;
  loading = true;
  results.textContent = 'Loading…';
  try {
    await loadIndex();
    renderResults();
  } catch (error) {
    console.error(error);
    results.textContent = 'Could not load search. Close and reopen to retry.';
  } finally {
    loading = false;
  }
}

document.querySelector('#find').addEventListener('click', openSearch);
dialog.querySelector('#close').addEventListener('click', () => dialog.close());
input.addEventListener('input', renderResults);
for (const button of filters) {
  button.addEventListener('click', () => {
    filter = button.textContent;
    filters.forEach(item => item.setAttribute('aria-pressed', item === button));
    renderResults();
    input.focus();
  });
}
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (!dialog.open) openSearch();
    else input.focus();
  }
});
input.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    dialog.close();
    return;
  }
  if (!selected) return;
  if (event.key === 'Enter') selected.click();
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  const links = Array.from(results.querySelectorAll('a'));
  const step = event.key === 'ArrowUp' ? -1 : 1;
  selectResult(links[(links.indexOf(selected) + step + links.length) % links.length]);
  selected.scrollIntoView({ block: 'nearest' });
});
