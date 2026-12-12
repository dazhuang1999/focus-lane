(function (root) {
  const selectors = 'ytd-playlist-panel-renderer,ytd-playlist-video-list-renderer';
  function inspect(document, session) {
    const saved = new Set(session.queue.map(video => video.id));
    const allowed = new Set();
    for (const list of document.querySelectorAll(selectors)) {
      const ids = [...list.querySelectorAll('a[href*="/watch?"]')]
        .map(link => root.LectureLane.videoId(link.href)).filter(Boolean);
      const keep = session.enabled && ids.some(id => saved.has(id));
      list.classList.toggle('ll-keep-playlist', keep);
      if (keep) ids.forEach(id => allowed.add(id));
    }
    return [...allowed].sort();
  }
  function rule(id, tabId, videoId) {
    return { id, priority: 2, action: { type: 'allow' }, condition: {
      tabIds: [tabId], requestDomains: ['ytimg.com'], resourceTypes: ['image'],
      urlFilter: `/${videoId}/`
    } };
  }
  function controller(api) {
    let pending = Promise.resolve();
    return function sync(tabId, ids, loadAll = false, platform = 'youtube') {
      pending = pending.catch(() => {}).then(async () => {
        const old = await api.declarativeNetRequest.getSessionRules();
        const removeRuleIds = old.filter(item => item.condition.tabIds?.includes(tabId)).map(item => item.id);
        const occupied = new Set(old.map(item => item.id));
        const { session = {} } = await api.storage.local.get('session');
        const addRules = [];
        if (session.enabled && session.dataSaver !== false) {
          let next = 10000;
          if (loadAll) {
            while (occupied.has(next)) next++;
            addRules.push({ id: next++, priority: 2, action: { type: 'allow' }, condition: {
              tabIds: [tabId], requestDomains: platform === 'bilibili' ? ['hdslb.com', 'biliimg.com'] : ['ytimg.com'], resourceTypes: ['image'],
              regexFilter: platform === 'bilibili' ? '^https?://[^/]+/bfs/(archive|live|cover)/' : '^https?://[^/]+/(vi|vi_webp|an_webp)/'
            } });
          }
          for (const videoId of new Set(loadAll ? [] : ids)) {
            if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) continue;
            while (occupied.has(next)) next++;
            occupied.add(next);
            addRules.push(rule(next++, tabId, videoId));
          }
        }
        await api.declarativeNetRequest.updateSessionRules({ removeRuleIds, addRules });
      });
      return pending;
    };
  }
  root.LecturePlaylists = { inspect, rule, controller };
  if (typeof module !== 'undefined') module.exports = root.LecturePlaylists;
})(globalThis);
