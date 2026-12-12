const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const LectureLane = require('../extension/session.js');
test('Bilibili controls reveal independently and reset on navigation', async () => {
  function element() {
    const classes = new Set();
    return { children: [], handlers: {}, attributes: {}, dataset: {}, className: '', textContent: '',
      classList: { toggle: (c, on) => on ? classes.add(c) : classes.delete(c), contains: c => classes.has(c) },
      append(...children) { this.children.push(...children); },
      setAttribute(k, v) { this.attributes[k] = v; },
      addEventListener(event, fn) { this.handlers[event] = fn; },
      querySelector(selector) { const target = selector.replace(':scope > ', ''); return this.children.find(child => target.startsWith('.') ? child.className === target.slice(1) : target.startsWith('#') ? child.id === target.slice(1) : false) || null; }
    };
  }
  const parent = element(), heading = element(); heading.textContent = 'Lecture'; heading.parentElement = parent;
  const html = element(), body = element(), events = {};
  html.setAttribute = () => {};
  const document = { body, documentElement: html, createElement: element,
    querySelector: selector => selector === 'h1.video-title,h1[data-title]' ? heading : null,
    querySelectorAll: () => [], addEventListener: (name, fn) => events[name] = fn };
  let pending, storageListener, storageFault = false;
  const location = { href: 'https://www.bilibili.com/video/BV1cFhd6zEwb/' };
  vm.runInNewContext(fs.readFileSync('extension/bilibili.js', 'utf8'), {
    LectureLane, LectureVideos: { videoFromTab: () => ({ id: 'BV1cFhd6zEwb', platform: 'bilibili', title: 'Lecture' }), saveVideo: async () => {} }, document, location,
    chrome: { storage: { local: { get: async () => { if (storageFault) throw Error('Extension context invalidated'); return { session: { enabled: true, queue: [] } }; } }, onChanged: { addListener: fn => storageListener = fn } }, runtime: { id: 'test-extension', sendMessage: () => { throw Error('Extension context invalidated'); }, onMessage: { addListener() {} } } },
    MutationObserver: class { observe() {} }, setTimeout: fn => { pending = fn; }, clearTimeout() {}
  });
  await new Promise(resolve => setImmediate(resolve)); pending();
  const toolbar = parent.querySelector('.ll-bili-controls-v2');
  assert.equal(toolbar.children.length, 3);
  assert.equal(toolbar.querySelector('.ll-bili-add').textContent, '+ Add video');
  const comments = toolbar.querySelector('.ll-bili-comments');
  const thumbs = toolbar.querySelector('.ll-bili-thumbnails');
  comments.handlers.click();
  assert.equal(html.classList.contains('ll-bili-show-comments'), true);
  assert.equal(html.classList.contains('ll-bili-show-thumbnails'), false);
  thumbs.handlers.click();
  assert.equal(html.classList.contains('ll-bili-show-thumbnails'), true);
  assert.equal(thumbs.textContent, 'Hide thumbnails');
  thumbs.handlers.click();
  assert.equal(html.classList.contains('ll-bili-show-thumbnails'), false);
  assert.equal(thumbs.textContent, 'Load thumbnails');
  location.href = 'https://www.bilibili.com/video/BV1BKx4zWEsB/'; events['visibilitychange'](); pending();
  assert.equal(html.classList.contains('ll-bili-show-comments'), false);
  assert.equal(parent.children.length, 1);
  comments.handlers.click(); thumbs.handlers.click();
  storageListener({ session: { newValue: { enabled: false, queue: [] } } }, 'local'); pending();
  assert.equal(html.classList.contains('ll-bili-show-comments'), false);
  assert.equal(html.classList.contains('ll-bili-show-thumbnails'), false);
  assert.equal(comments.hidden, true);
  storageFault = true;
  const stop = body.children.find(node => node.id === 'll-bili-panel').children[1];
  await stop.handlers.click();
  assert.equal(stop.textContent, 'Refresh this tab');
});
