importScripts('tabsync.js', 'network.js', 'playlists.js');
const syncPlaylists = LecturePlaylists.controller(chrome);
const syncNetwork = LectureNetwork.controller(chrome);
async function refresh() {
  await Promise.allSettled([syncNetwork(), LectureTabSync.syncAll(chrome)]);
}
// Keep saved videos and preferences, but discard removed feature settings.
async function initialize() {
  const { session = {} } = await chrome.storage.local.get('session');
  await chrome.storage.local.set({ session: {
    enabled: session.enabled === true,
    dataSaver: session.dataSaver !== false,
    queue: Array.isArray(session.queue) ? session.queue : []
  } });
  await chrome.storage.local.remove(['agentEnabled', 'agentStatus']);
  await refresh();
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.session) refresh();
});
chrome.runtime.onInstalled.addListener(() => initialize());
chrome.runtime.onStartup.addListener(() => refresh());
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.status === 'loading') syncPlaylists(id, []).catch(() => {});
  if (change.status === 'complete') LectureTabSync.syncTab(chrome, tab).catch(() => {});
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId).then(tab => LectureTabSync.syncTab(chrome, tab)).catch(() => {});
});
refresh();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== 'playlist_thumbnails') return;
  if (!Number.isInteger(sender.tab?.id) || !/^https:\/\/((www\.)?youtube\.com|(www|search|space)\.bilibili\.com)\//.test(sender.url || '') || !Array.isArray(message.ids) || message.ids.length > 1000) {
    respond({ ok: false }); return;
  }
  syncPlaylists(sender.tab.id, message.ids, message.loadAll === true, new URL(sender.url).hostname.endsWith('.bilibili.com') ? 'bilibili' : 'youtube').then(() => respond({ ok: true })).catch(error => respond({ ok: false, error: error.message }));
  return true;
});
chrome.tabs.onRemoved.addListener(tabId => { syncPlaylists(tabId, []).catch(() => {}); });
