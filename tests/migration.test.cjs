const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('update preserves queue and focus preferences while discarding removed settings', async () => {
  const queue = [{ id: 'lecture', title: 'Lecture' }];
  const data = { session: { enabled: true, dataSaver: false, queue, goal: 'old', topics: 'old', strict: true }, agentEnabled: true, agentStatus: 'Connected' };
  let installed;
  vm.runInNewContext(fs.readFileSync('extension/background.js', 'utf8'), {
    importScripts() {}, LecturePlaylists: { controller: () => async () => {} }, LectureNetwork: { controller: () => async () => {} }, LectureTabSync: { syncAll: async () => {}, syncTab: async () => {} },
    chrome: {
      storage: { local: { get: async () => data, set: async value => Object.assign(data, value), remove: async keys => keys.forEach(key => delete data[key]) }, onChanged: { addListener() {} } },
      runtime: { onMessage: { addListener() {} }, onInstalled: { addListener: fn => installed = fn }, onStartup: { addListener() {} } },
      tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} }, onActivated: { addListener() {} } }
    }
  });
  await installed();
  assert.deepEqual(Object.keys(data.session).sort(), ['dataSaver', 'enabled', 'queue']);
  assert.equal(data.session.queue, queue);
  assert.equal(data.session.enabled, true);
  assert.equal(data.session.dataSaver, false);
  assert.equal(data.agentEnabled, undefined);
});
