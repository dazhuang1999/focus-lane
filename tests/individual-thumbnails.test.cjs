const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const LectureLane = require('../extension/session.js');
function element() {
  const classes = new Set();
  return { children: [], dataset: {}, handlers: {}, attributes: {}, className: '', textContent: '',
    classList: { toggle: (c,on) => on ? classes.add(c) : classes.delete(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }, setAttribute(k,v) { this.attributes[k] = v; },
    addEventListener(k,fn) { this.handlers[k] = fn; },
    querySelector(selector) { const target = selector.replace(':scope > ', ''); return this.children.find(n => n.className === target.slice(1)) || null; }
  };
}
test('home cards reveal independently, request only chosen IDs, and stop on context invalidation', async () => {
  const ids = ['mPxslXpg8wA','abcdefghijk'];
  const metadata = element();
  const cards = ids.map(id => {
    const card = element(); card.parentElement = { closest: () => null };
    const select = card.querySelector.bind(card);
    card.querySelector = selector => {
      if (selector.startsWith('a#video-title')) return { href: `https://www.youtube.com/watch?v=${id}`, getAttribute: () => 'Lecture', textContent: 'Lecture' };
      if (id === ids[0]) {
        if (selector.startsWith('.yt-lockup-view-model__metadata')) return metadata;
        if (selector === '.ll-video-actions') return metadata.querySelector(selector);
      }
      return select(selector);
    };
    return card;
  });
  const body = element(), html = element(), events = {}, reports = [];
  let pending, storageChanged, disconnects = 0;
  const runtime = { id: 'extension', sendMessage: async message => { reports.push(message); return { ok: true }; }, onMessage: { addListener() {} } };
  let watchHeading = null;
  const document = { body, documentElement: html, createElement: element, querySelector: selector => selector === 'ytd-watch-metadata h1' ? watchHeading : null,
    querySelectorAll: selector => selector.startsWith('ytd-rich-item-renderer') ? cards : [], addEventListener: (k,fn) => events[k] = fn };
  const location = { href: 'https://www.youtube.com/' };
  vm.runInNewContext(fs.readFileSync('extension/content.js','utf8'), {
    LectureLane, LecturePlaylists: { inspect: () => [] }, document, location,
    chrome: { runtime, storage: { local: { get: async () => ({ session: { enabled: true, dataSaver: true, queue: [] } }) }, onChanged: { addListener: fn => storageChanged = fn } } },
    MutationObserver: class { observe() {} disconnect() { disconnects++; } }, setTimeout: fn => { pending = fn; }, clearTimeout() {}
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle(); pending(); await settle();
  const first = cards[0].querySelector('.ll-video-actions'), second = cards[1].querySelector('.ll-video-actions');
  assert.equal(first.parentElement, metadata);
  assert.equal(second.parentElement, cards[1]);
  assert.equal(first.children.length, 2);
  assert.equal(first.querySelector('.ll-load-thumbnail').textContent, 'Load thumbnail');
  assert.equal(body.children[0].children.length, 2); // Focus label and Stop only.
  const click = node => node.handlers.click({ preventDefault() {}, stopPropagation() {} });
  click(first.querySelector('.ll-load-thumbnail')); await settle();
  assert.equal(metadata.children.length, 1);
  assert.equal(cards[0].classList.contains('ll-thumbnail-revealed'), true);
  assert.equal(cards[1].classList.contains('ll-thumbnail-revealed'), false);
  assert.deepEqual([...reports.at(-1).ids], [ids[0]]);
  assert.equal(reports.at(-1).loadAll, false);
  click(second.querySelector('.ll-load-thumbnail')); await settle();
  assert.deepEqual([...reports.at(-1).ids], [...ids].sort());
  click(first.querySelector('.ll-load-thumbnail')); await settle();
  assert.equal(cards[0].classList.contains('ll-thumbnail-revealed'), false);
  assert.equal(cards[1].classList.contains('ll-thumbnail-revealed'), true);
  location.href = 'https://www.youtube.com/results?search_query=cmu'; events['yt-navigate-finish'](); pending(); await settle();
  assert.equal(cards[1].classList.contains('ll-thumbnail-revealed'), false);
  watchHeading = element(); watchHeading.textContent = 'Current lecture'; watchHeading.parentElement = element();
  location.href = `https://www.youtube.com/watch?v=${ids[0]}`; events['yt-navigate-finish'](); pending(); await settle();
  const watchActions = watchHeading.parentElement.querySelector('.ll-watch-actions');
  assert.equal(watchActions.children.length, 3);
  click(watchActions.querySelector('.ll-comments-toggle'));
  assert.equal(html.classList.contains('ll-show-comments'), true);
  click(watchActions.querySelector('.ll-load-thumbnail')); await settle();
  assert.equal(cards[0].classList.contains('ll-thumbnail-revealed'), true);
  assert.equal(cards[1].classList.contains('ll-thumbnail-revealed'), false);
  runtime.sendMessage = () => { throw Error('Extension context invalidated'); };
  click(watchActions.querySelector('.ll-load-thumbnail')); await settle();
  storageChanged({ session: { newValue: { enabled: false, queue: [] } } }, 'local'); pending(); await settle();
  assert.equal(first.querySelector('.ll-load-thumbnail').hidden, true);
  runtime.id = undefined; pending();
  assert.equal(disconnects, 1);
});
