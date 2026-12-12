const test = require('node:test');
const assert = require('node:assert/strict');
const { rules, controller } = require('../extension/network.js');
function matches(rule, url, initiator, type = 'image') {
  const host = new URL(url).hostname;
  const domainMatches = (host, domains) => domains.some(domain => host === domain || host.endsWith('.' + domain));
  return rule.condition.resourceTypes.includes(type) && domainMatches(host, rule.condition.requestDomains) && domainMatches(initiator, rule.condition.initiatorDomains) && new RegExp(rule.condition.regexFilter).test(url);
}
const blocked = (url, initiator, type) => rules({ enabled: true }).some(rule => matches(rule, url, initiator, type));
test('blocks known YouTube and Bilibili thumbnail URLs', () => {
  assert.equal(blocked('https://i.ytimg.com/vi/abc/hqdefault.jpg', 'www.youtube.com'), true);
  assert.equal(blocked('https://i.ytimg.com/vi_webp/abc/maxresdefault.webp', 'www.youtube.com'), true);
  assert.equal(blocked('https://i0.hdslb.com/bfs/archive/abc.jpg@672w_378h.avif', 'www.bilibili.com'), true);
  assert.equal(blocked('https://i0.hdslb.com/bfs/live/new_room_cover/abc.jpg', 'www.bilibili.com'), true);
});
test('leaves streams, avatars and unrelated sites alone', () => {
  assert.equal(blocked('https://r1.googlevideo.com/videoplayback', 'www.youtube.com', 'media'), false);
  assert.equal(blocked('https://i0.hdslb.com/bfs/face/avatar.jpg', 'www.bilibili.com'), false);
  assert.equal(blocked('https://i.ytimg.com/vi/abc/hqdefault.jpg', 'example.com'), false);
  assert.equal(blocked('https://example.com/vi/abc/hqdefault.jpg', 'www.youtube.com'), false);
  assert.equal(blocked('https://i0.hdslb.com/bfs/live/abc.mp4', 'www.bilibili.com', 'media'), false);
});
test('removes blocking rules when paused or data saver is off', () => {
  assert.deepEqual(rules({ enabled: false }), []);
  assert.deepEqual(rules({ enabled: true, dataSaver: false }), []);
});
test('serialized updates leave the latest session in control', async () => {
  let session = { enabled: true }, currentRules;
  const api = { storage: { local: { get: async () => ({ session }), set: async () => {} } }, declarativeNetRequest: { updateDynamicRules: async options => { currentRules = options.addRules; } } };
  const sync = controller(api);
  await sync();
  assert.equal(currentRules.length, 2);
  session = { enabled: false };
  await Promise.all([sync(), sync()]);
  assert.deepEqual(currentRules, []);
});
test('reports permission failures instead of claiming requests are blocked', async () => {
  let message;
  const api = { storage: { local: { get: async () => ({ session: { enabled: true } }), set: async value => { message = value.networkStatus; } } }, declarativeNetRequest: { updateDynamicRules: async () => { throw Error('Missing permission'); } } };
  await assert.rejects(controller(api)(), /Missing permission/);
  assert.match(message, /Data saver unavailable/);
});
