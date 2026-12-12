(function (root) {
  const patterns = ['https://www.youtube.com/*', 'https://youtube.com/*', 'https://www.bilibili.com/*'];
  function cleanTitle(title) {
    return String(title || '').replace(/^\s*\(\d+\)\s+/, '').replace(/\s*[-–]\s*YouTube$/, '').replace(/_哔哩哔哩_bilibili$/, '').trim();
  }
  function videoUrl(video) {
    return video.platform === 'bilibili' ? `https://www.bilibili.com/video/${encodeURIComponent(video.id)}/` : `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
  }
  function videoFromTab(tab) {
    try {
      const url = new URL(tab?.url);
      const match = url.hostname === 'www.bilibili.com' && url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10}|av[0-9]+)\/?$/);
      if (match) return { id: match[1], platform: 'bilibili', title: cleanTitle(tab.title) || 'Saved video' };
    } catch { /* Continue with the YouTube parser. */ }
    const id = root.LectureLane.videoId(tab?.url);
    if (!id) return null;
    return { id, title: cleanTitle(tab.title) || 'Saved video' };
  }
  async function openVideos(api) {
    let tabs = await api.tabs.query({ url: patterns });
    if (!tabs.some(tab => videoFromTab(tab))) {
      const candidates = await api.tabs.query({});
      tabs = (await Promise.all(candidates.map(async tab => {
        if (videoFromTab(tab)) return tab;
        try {
          const reply = await api.tabs.sendMessage(tab.id, { type: 'lecture_video_info' });
          return reply?.url ? { ...tab, url: reply.url, title: reply.title } : tab;
        } catch { return tab; }
      })));
    }
    return tabs.filter(tab => videoFromTab(tab)).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  }
  async function saveTab(api, tabId) {
    // Fetch again so a selected tab that navigated doesn't save an obsolete URL.
    const tab = await api.tabs.get(tabId);
    let video = videoFromTab(tab);
    if (!video) {
      try {
        const reply = await api.tabs.sendMessage(tabId, { type: 'lecture_video_info' });
        video = videoFromTab(reply);
      } catch { /* Link entry remains available when a tab has no content script. */ }
    }
    if (!video) throw Error('This tab is no longer on a supported video. Refresh the open-video list.');
    return saveVideo(api, video);
  }
  async function saveVideo(api, video) {
    if (!video || !videoFromTab({ url: videoUrl(video) })) throw Error('Enter a valid YouTube or Bilibili video link.');
    const { session = {} } = await api.storage.local.get('session');
    const latest = { ...root.LectureLane.defaults, ...session };
    if (latest.queue.some(item => item.id === video.id && (item.platform || 'youtube') === (video.platform || 'youtube'))) return { alreadySaved: true, video };
    await api.storage.local.set({ session: { ...latest, queue: [...latest.queue, video] } });
    return { alreadySaved: false, video };
  }
  function retryThumbnail(image) {
    if (image.naturalWidth > 0) return false;
    let url;
    for (const source of [image.currentSrc, image.src, image.getAttribute('data-src')]) {
      try {
        const candidate = new URL(source);
        if (/(^|\.)(hdslb\.com|biliimg\.com)$/.test(candidate.hostname) && /^\/bfs\/(archive|live|cover)\//.test(candidate.pathname)) { url = candidate; break; }
      } catch { /* Try the next source rather than a broken placeholder. */ }
    }
    if (!url) return false;
    // Clear Bilibili's own failure UI only once the retried image actually loads.
    image.addEventListener('load', () => {
      image.closest('.b-img')?.classList.remove('error', 'sleepy');
    }, { once: true });
    image.loading = 'eager';
    url.searchParams.set('_lecture_lane_retry', String(Date.now()));
    image.src = url.href;
    return true;
  }
  const exports = { retryThumbnail, videoUrl, cleanTitle, videoFromTab, openVideos, saveTab, saveVideo };
  root.LectureVideos = exports;
  if (typeof module !== 'undefined') module.exports = exports;
})(globalThis);
