const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.LectureLane = require('../extension/session.js');
const { cleanTitle, openVideos, saveTab, saveVideo } = require('../extension/videos.js');
function fixture(tabs) {
  const data = { session: { goal: 'CMU databases', enabled: false, queue: [] } };
  return { tabs: { query: async () => tabs, get: async id => { const tab = tabs.find(tab => tab.id === id); if (!tab) throw Error('Tab closed'); return tab; } }, storage: { local: { get: async () => data, set: async value => Object.assign(data, value) } }, data };
}
test('lists background lectures across windows and excludes non-video tabs', async () => {
  const api = fixture([{ id: 1, active: false, windowId: 4, url: 'https://www.youtube.com/watch?v=lecture', title: 'CMU Indexes - YouTube' }, { id: 2, url: 'https://www.youtube.com/results?search_query=cmu' }, { id: 3, url: 'https://example.com/watch?v=bad' }]);
  assert.deepEqual((await openVideos(api)).map(tab => tab.id), [1]);
  await saveTab(api, 1);
  assert.deepEqual(api.data.session.queue, [{ id: 'lecture', title: 'CMU Indexes' }]);
  assert.equal(api.data.session.goal, 'CMU databases');
});
test('saves existing tabs without content scripts and does not duplicate videos', async () => {
  const api = fixture([{ id: 4, url: 'https://www.youtube.com/watch?v=abc&list=cmu', title: 'Lecture 1 - YouTube' }]);
  assert.equal((await saveTab(api, 4)).alreadySaved, false);
  assert.equal((await saveTab(api, 4)).alreadySaved, true);
  assert.equal(api.data.session.queue.length, 1);
});
test('revalidates navigation and reports closed tabs', async () => {
  const api = fixture([{ id: 1, url: 'https://www.youtube.com/' }]);
  await assert.rejects(saveTab(api, 1), /no longer/);
  await assert.rejects(saveTab(api, 9), /closed/);
  assert.equal(api.data.session.queue.length, 0);
});

test('pasted link saves without any tab permission', async () => {
  const api = fixture([]);
  delete api.tabs;
  await saveVideo(api, { id: 'mPxslXpg8wA', title: 'Count-Min Sketches' });
  assert.equal(api.data.session.queue[0].id, 'mPxslXpg8wA');
});

test('detects and saves via YouTube content script when Chrome omits tab URLs', async () => {
  const api = fixture([{ id: 6 }]);
  api.tabs.sendMessage = async () => ({ url: 'https://www.youtube.com/watch?v=mPxslXpg8wA', title: 'Count-Min Sketches' });
  assert.equal((await openVideos(api))[0].id, 6);
  await saveTab(api, 6);
  assert.equal(api.data.session.queue[0].title, 'Count-Min Sketches');
});

test('removes numeric tab prefixes without removing numbered lecture titles', () => {
  assert.equal(cleanTitle('(11) Advanced Data Structures: Count-Min Sketches - YouTube'), 'Advanced Data Structures: Count-Min Sketches');
  assert.equal(cleanTitle('Lecture 11: Indexes - YouTube'), 'Lecture 11: Indexes');
  assert.equal(cleanTitle('(Part 11) Indexes'), '(Part 11) Indexes');
});
test('Bilibili videos can be listed, saved once, and reopened with canonical links', async () => {
  const { videoUrl } = require('../extension/videos.js');
  const api = fixture([{ id: 12, url: 'https://www.bilibili.com/video/BV1cFhd6zEwb/?p=2', title: '课程_哔哩哔哩_bilibili' }]);
  assert.equal((await openVideos(api))[0].id, 12);
  const result = await saveTab(api, 12);
  assert.equal(result.video.platform, 'bilibili');
  assert.equal(result.video.title, '课程');
  assert.equal(videoUrl(result.video), 'https://www.bilibili.com/video/BV1cFhd6zEwb/');
  assert.equal((await saveTab(api, 12)).alreadySaved, true);
  assert.equal(api.data.session.queue.length, 1);
});
test('failed Bilibili covers retry eagerly and clear site error state only after loading', () => {
  const { retryThumbnail } = require('../extension/videos.js');
  let onload, removed;
  const image = { naturalWidth: 0, currentSrc: 'data:image/png;base64,placeholder', src: 'https://i1.hdslb.com/bfs/archive/cover.jpg', getAttribute: () => null,
    addEventListener: (event, fn) => { assert.equal(event, 'load'); onload = fn; },
    closest: () => ({ classList: { remove: (...names) => removed = names } }) };
  assert.equal(retryThumbnail(image), true);
  assert.equal(image.loading, 'eager');
  assert.equal(new URL(image.src).searchParams.has('_lecture_lane_retry'), true);
  assert.equal(removed, undefined);
  onload();
  assert.deepEqual(removed, ['error', 'sleepy']);
  assert.equal(retryThumbnail({ naturalWidth: 200 }), false);
  assert.equal(retryThumbnail({ ...image, currentSrc: 'https://example.com/cover.jpg', src: 'https://example.com/cover.jpg' }), false);
});
