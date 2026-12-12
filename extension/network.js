(function (root) {
  const ids = [4101, 4102];
  function rules(session) {
    if (!session?.enabled || session.dataSaver === false) return [];
    return [
      { id: ids[0], priority: 1, action: { type: 'block' }, condition: {
        initiatorDomains: ['youtube.com'], requestDomains: ['ytimg.com'], resourceTypes: ['image'],
        regexFilter: '^https?://[^/]+/(vi|vi_webp|an_webp)/'
      } },
      { id: ids[1], priority: 1, action: { type: 'block' }, condition: {
        initiatorDomains: ['www.bilibili.com', 'search.bilibili.com', 'space.bilibili.com'],
        requestDomains: ['hdslb.com', 'biliimg.com'], resourceTypes: ['image'],
        regexFilter: '^https?://[^/]+/bfs/(archive|live|cover)/'
      } }
    ];
  }
  function controller(api) {
    let pending = Promise.resolve();
    return function sync() {
      pending = pending.catch(() => {}).then(async () => {
        try {
          const { session } = await api.storage.local.get('session');
          const addRules = rules(session);
          await api.declarativeNetRequest.updateDynamicRules({ removeRuleIds: ids, addRules });
          await api.storage.local.set({ networkStatus: addRules.length ? 'Thumbnail downloads blocked during focus.' : 'Thumbnail downloads allowed.' });
        } catch (error) {
          await api.storage.local.set({ networkStatus: `Data saver unavailable: ${error.message}. Reload Lecture Lane to apply its new permission.` });
          throw error;
        }
      });
      return pending;
    };
  }
  root.LectureNetwork = { rules, controller };
  if (typeof module !== 'undefined') module.exports = root.LectureNetwork;
})(globalThis);
