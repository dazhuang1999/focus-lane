(function (root) {
  async function syncTab(api, tab) {
    if (!Number.isInteger(tab.id) || !/^https:\/\/(?:((?:www\.)?youtube\.com)|((?:www|search|space)\.bilibili\.com))\//.test(tab.url || '')) return;
    const bilibili = new URL(tab.url).hostname.endsWith('.bilibili.com');
    const style = { target: { tabId: tab.id }, files: [bilibili ? 'bilibili.css' : 'content.css'] };
    // A receiver can survive an extension reload with an older stylesheet.
    // Refresh our injected stylesheet even when the tab already has a script.
    await api.scripting.removeCSS(style);
    await api.scripting.insertCSS(style);
    try {
      const reply = await api.tabs.sendMessage(tab.id, { type: 'lecture_sync' });
      if (reply?.synced && reply.controlsVersion === (bilibili ? 3 : 5)) return;
    } catch { /* Existing tabs may not have a content script yet. */ }
    await api.scripting.executeScript({ target: { tabId: tab.id }, files: bilibili ? ['session.js', 'videos.js', 'bilibili.js'] : ['session.js', 'playlists.js', 'content.js'] });
  }
  async function syncAll(api) {
    const tabs = await api.tabs.query({ url: ['https://www.youtube.com/*', 'https://youtube.com/*', 'https://www.bilibili.com/*', 'https://search.bilibili.com/*', 'https://space.bilibili.com/*'] });
    const results = await Promise.allSettled(tabs.map(tab => syncTab(api, tab)));
    return { updated: results.filter(result => result.status === 'fulfilled').length, failed: results.filter(result => result.status === 'rejected').length };
  }
  root.LectureTabSync = { syncTab, syncAll };
  if (typeof module !== 'undefined') module.exports = root.LectureTabSync;
})(globalThis);
