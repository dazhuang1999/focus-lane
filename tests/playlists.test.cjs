const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.LectureLane = require('../extension/session.js');
const { inspect, controller } = require('../extension/playlists.js');
function list(ids) {
  const classes = new Set();
  return { classes, classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) }, querySelectorAll: () => ids.map(id => ({ href: `https://www.youtube.com/watch?v=${id}` })) };
}
test('only lists containing a saved lecture retain all their loaded member thumbnails', () => {
  const course = list(['mPxslXpg8wA', 'abcdefghijk']);
  const other = list(['zyxwvutsrqp']);
  const document = { querySelectorAll: () => [course, other] };
  const session = { enabled: true, queue: [{ id: 'mPxslXpg8wA' }] };
  assert.deepEqual(inspect(document, session), ['abcdefghijk', 'mPxslXpg8wA']);
  assert.equal(course.classes.has('ll-keep-playlist'), true);
  assert.equal(other.classes.has('ll-keep-playlist'), false);
  assert.deepEqual(inspect(document, { ...session, queue: [] }), []);
  assert.equal(course.classes.has('ll-keep-playlist'), false);
  inspect(document, session);
  assert.deepEqual(inspect(document, { ...session, enabled: false }), []);
  assert.equal(course.classes.has('ll-keep-playlist'), false);
});
test('playlist download exceptions are scoped to IDs and tab; navigation or pause removes them', async () => {
  let rules = [], session = { enabled: true, dataSaver: true };
  const api = { storage: { local: { get: async () => ({ session }) } }, declarativeNetRequest: {
    getSessionRules: async () => rules,
    updateSessionRules: async ({ removeRuleIds, addRules }) => { rules = rules.filter(rule => !removeRuleIds.includes(rule.id)).concat(addRules); }
  } };
  const sync = controller(api);
  await sync(1, ['mPxslXpg8wA', 'mPxslXpg8wA', 'invalid']);
  await sync(2, ['abcdefghijk']);
  assert.equal(rules.length, 2);
  assert.equal(rules[0].action.type, 'allow');
  assert.equal(rules[0].priority, 2);
  assert.deepEqual(rules[0].condition.tabIds, [1]);
  assert.equal(rules[0].condition.urlFilter, '/mPxslXpg8wA/');
  assert.deepEqual(rules[0].condition.requestDomains, ['ytimg.com']);
  await sync(1, []);
  assert.equal(rules.length, 1);
  assert.deepEqual(rules[0].condition.tabIds, [2]);
  session.enabled = false;
  await sync(2, ['abcdefghijk']);
  assert.equal(rules.length, 0);
});
test('manual thumbnail reveal allows this tab only and restores playlist restrictions when hidden', async () => {
  let rules = [];
  const api = { storage: { local: { get: async () => ({ session: { enabled: true, dataSaver: true } }) } }, declarativeNetRequest: {
    getSessionRules: async () => rules,
    updateSessionRules: async ({ removeRuleIds, addRules }) => { rules = rules.filter(rule => !removeRuleIds.includes(rule.id)).concat(addRules); }
  } };
  const sync = controller(api);
  await sync(7, [], true);
  assert.equal(rules.length, 1);
  assert.deepEqual(rules[0].condition.tabIds, [7]);
  assert.deepEqual(rules[0].condition.resourceTypes, ['image']);
  const pattern = new RegExp(rules[0].condition.regexFilter);
  assert.equal(pattern.test('https://i.ytimg.com/vi/mPxslXpg8wA/hqdefault.jpg'), true);
  assert.equal(pattern.test('https://i.ytimg.com/avatar/profile.jpg'), false);
  await sync(7, ['mPxslXpg8wA'], false);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].condition.regexFilter, undefined);
  assert.equal(rules[0].condition.urlFilter, '/mPxslXpg8wA/');
});
test('Bilibili manual reveal allows cover images on that tab without allowing streams', async () => {
  let rules = [];
  const sync = controller({ storage: { local: { get: async () => ({ session: { enabled: true, dataSaver: true } }) } }, declarativeNetRequest: {
    getSessionRules: async () => rules,
    updateSessionRules: async ({ removeRuleIds, addRules }) => { rules = rules.filter(rule => !removeRuleIds.includes(rule.id)).concat(addRules); }
  } });
  await sync(9, [], true, 'bilibili');
  assert.deepEqual(rules[0].condition.requestDomains, ['hdslb.com', 'biliimg.com']);
  assert.deepEqual(rules[0].condition.resourceTypes, ['image']);
  assert.deepEqual(rules[0].condition.tabIds, [9]);
  assert.equal(new RegExp(rules[0].condition.regexFilter).test('https://i1.hdslb.com/bfs/archive/cover.jpg'), true);
  await sync(9, [], false, 'bilibili');
  assert.equal(rules.length, 0);
});
