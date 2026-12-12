const test = require('node:test');
const assert = require('node:assert/strict');
const { syncTab, syncAll } = require('../extension/tabsync.js');
test('syncs every open YouTube tab and injects only missing scripts', async () => {
  const injections = [], messages = [];
  const api = {
    tabs: { query: async () => [{ id: 1, url: 'https://www.youtube.com/watch?v=a' }, { id: 2, url: 'https://www.youtube.com/watch?v=b' }],
      sendMessage: async id => { messages.push(id); if (id === 1) return { synced: true, controlsVersion: 5 }; throw Error('No receiver'); } },
    scripting: { removeCSS: async () => {}, insertCSS: async arg => injections.push(['css', arg.target.tabId]), executeScript: async arg => injections.push(['js', arg.target.tabId]) }
  };
  assert.deepEqual(await syncAll(api), { updated: 2, failed: 0 });
  assert.deepEqual(messages, [1, 2]);
  assert.deepEqual(injections, [['css', 1], ['css', 2], ['js', 2]]);
});
test('one inaccessible tab does not prevent other tabs syncing', async () => {
  const api = { tabs: { query: async () => [{ id: 1, url: 'https://www.youtube.com/watch?v=a' }, { id: 2, url: 'https://www.youtube.com/watch?v=b' }], sendMessage: async id => { if (id === 1) return { synced: true, controlsVersion: 5 }; throw Error('No receiver'); } }, scripting: { removeCSS: async () => {}, insertCSS: async args => { if (args.target.tabId === 2) throw Error('Access denied'); } } };
  assert.deepEqual(await syncAll(api), { updated: 1, failed: 1 });
});
test('never injects into unrelated websites', async () => {
  await syncTab({}, { id: 3, url: 'https://example.com' });
});
test('injects Bilibili masking scripts instead of YouTube scripts', async () => {
  const files = [];
  const api = { tabs: { sendMessage: async () => { throw Error('No receiver'); } }, scripting: { removeCSS: async () => {}, insertCSS: async args => files.push(...args.files), executeScript: async args => files.push(...args.files) } };
  await syncTab(api, { id: 4, url: 'https://search.bilibili.com/all?keyword=数据库' });
  assert.deepEqual(files, ['bilibili.css', 'session.js', 'videos.js', 'bilibili.js']);
});
test('an obsolete receiver version is replaced even when it reports synced', async () => {
  const executions = [];
  const api = { tabs: { sendMessage: async () => ({ synced: true, controlsVersion: 2 }) }, scripting: {
    removeCSS: async () => {}, insertCSS: async () => {}, executeScript: async args => executions.push(args.files)
  } };
  await syncTab(api, { id: 8, url: 'https://www.youtube.com/' });
  await syncTab(api, { id: 9, url: 'https://www.bilibili.com/' });
  assert.deepEqual(executions, [['session.js', 'playlists.js', 'content.js'], ['session.js', 'videos.js', 'bilibili.js']]);
});
