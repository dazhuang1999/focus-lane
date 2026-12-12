(() => {
  // Reinjection must replace an invalidated context, rather than reuse its buttons.
  try { globalThis.__lectureLaneBilibiliDispose?.(); } catch {}
  // Replace DOM controls whose event handlers belong to an invalidated context.
  document.querySelectorAll('.ll-bili-controls-v2,#ll-bili-panel').forEach(node => node.remove?.());
  let stopped = false;
  let state = { ...LectureLane.defaults }, timer;
  let pageUrl = location.href, showComments = false, showThumbnails = false, requestKey = '', generation = 0;
  const cards = '.bili-video-card,.video-page-card-small,.video-item,.video-card,.small-item,.rank-item,.video-card-reco,.carousel-item,.bili-live-card,.floor-card.single-card';
  const thumbnails = '.bili-video-card__image--wrap,.bili-video-card__image,.bili-video-card__cover,.pic,.cover,.cover-container,.carousel-inner__img,.bili-live-card__image--wrap,.bili-live-card__cover,.cover-shim';
  function button(label, action) {
    const node = document.createElement('button'); node.type = 'button'; node.textContent = label;
    node.addEventListener('click', action); return node;
  }
  function updateToolbar() {
    const video = LectureVideos.videoFromTab({ url: location.href, title: document.title });
    const heading = document.querySelector('h1.video-title,h1[data-title]');
    if (!video || !heading) return;
    let toolbar = heading.parentElement.querySelector(':scope > .ll-bili-controls-v2');
    if (!toolbar) {
      toolbar = document.createElement('div'); toolbar.className = 'll-bili-controls-v2';
      const add = button('+ Add video', async () => {
        add.disabled = true;
        try {
          const current = LectureVideos.videoFromTab({ url: location.href, title: document.querySelector('h1.video-title,h1[data-title]')?.textContent.trim() || document.title });
          await LectureVideos.saveVideo(chrome, current); await sync();
        } catch { add.textContent = 'Retry adding'; }
        finally { add.disabled = false; }
      });
      add.className = 'll-bili-add';
      const comments = button('Show comments', () => {
        showComments = !showComments; update();
        if (showComments) document.querySelector('#commentapp,#comment,.comment-container,bili-comments')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
      comments.className = 'll-bili-comments';
      const thumbs = button('Load thumbnails', () => { showThumbnails = !showThumbnails; update(); });
      thumbs.className = 'll-bili-thumbnails';
      toolbar.append(add, comments, thumbs); heading.parentElement.append(toolbar);
    }
    toolbar.querySelector('.ll-bili-add').textContent = state.queue.some(item => item.platform === 'bilibili' && item.id === video.id) ? '✓ Added video' : '+ Add video';
    const comments = toolbar.querySelector('.ll-bili-comments'), thumbs = toolbar.querySelector('.ll-bili-thumbnails');
    comments.hidden = thumbs.hidden = !state.enabled;
    comments.textContent = showComments ? 'Hide comments' : 'Show comments';
    thumbs.textContent = showThumbnails ? 'Hide thumbnails' : 'Load thumbnails';
    comments.setAttribute('aria-pressed', String(showComments)); thumbs.setAttribute('aria-pressed', String(showThumbnails));
  }
  let focusPanel;
  function updatePanel() {
    if (!document.body) return;
    if (!focusPanel) {
      focusPanel = document.createElement('aside'); focusPanel.id = 'll-bili-panel';
      const thumbs = button('Load thumbnails', () => { showThumbnails = !showThumbnails; update(); });
      thumbs.className = 'll-bili-panel-thumbnails';
      const stop = button('Stop focus', async () => {
        try {
          const { session = {} } = await chrome.storage.local.get('session');
          await chrome.storage.local.set({ session: { ...session, enabled: false } });
        } catch { stop.textContent = 'Refresh this tab'; }
      });
      focusPanel.append(thumbs, stop); document.body.append(focusPanel);
    }
    focusPanel.hidden = !state.enabled || !!LectureVideos.videoFromTab({ url: location.href });
    const thumbs = focusPanel.querySelector('.ll-bili-panel-thumbnails');
    thumbs.textContent = showThumbnails ? 'Hide thumbnails' : 'Load thumbnails';
    thumbs.setAttribute('aria-pressed', String(showThumbnails));
  }
  function update() {
    if (stopped) return;
    if (!chrome.runtime.id) { stopped = true; clearTimeout(timer); observer.disconnect(); return; }
    if (pageUrl !== location.href || !state.enabled) {
      pageUrl = location.href; showComments = false; showThumbnails = false;
    }
    document.querySelectorAll('.ll-bili-muted').forEach(node => node.classList.remove('ll-bili-muted'));
    document.documentElement.setAttribute('data-lecture-lane-bilibili', state.enabled ? 'on' : 'off');
    document.documentElement.setAttribute('data-ll-bili-comments', showComments ? 'show' : 'hide');
    document.documentElement.setAttribute('data-ll-bili-thumbnails', showThumbnails ? 'show' : 'hide');
    document.documentElement.classList.toggle('ll-bili-show-comments', showComments);
    document.documentElement.classList.toggle('ll-bili-show-thumbnails', showThumbnails);
    updateToolbar();
    updatePanel();
    const key = JSON.stringify([location.href, state.enabled, state.dataSaver, showThumbnails]);
    if (key !== requestKey) {
      requestKey = key; const current = ++generation;
      Promise.resolve().then(() => chrome.runtime.sendMessage({ type: 'playlist_thumbnails', ids: [], loadAll: showThumbnails })).then(reply => {
        if (current !== generation) return;
        if (!reply?.ok) { requestKey = ''; return; }
        if (showThumbnails) document.querySelectorAll(`${thumbnails} img,a[href*="/video/"] img`).forEach(image => {
          LectureVideos.retryThumbnail(image);
        });
      }).catch(() => { if (current === generation) requestKey = ''; });
    }
    if (!state.enabled || showThumbnails) return;
    for (const card of document.querySelectorAll(cards)) {
      if (card.parentElement?.closest(cards)) continue;
      card.querySelectorAll(thumbnails).forEach(node => node.classList.add('ll-bili-muted'));
      card.querySelectorAll('.bili-video-card__image--link img,.bili-video-card__image--link picture,.carousel-inner__img img,a[href*="/video/"] img,a[href*="/video/"] picture,a[href*="/video/"] video').forEach(node => node.classList.add('ll-bili-muted'));
    }
  }
  function schedule() { if (stopped) return; clearTimeout(timer); timer = setTimeout(update, 150); }
  async function sync() { state = { ...LectureLane.defaults, ...(await chrome.storage.local.get('session')).session }; schedule(); }
  function storageChanged(changes, area) {
    if (area === 'local' && changes.session) { state = { ...LectureLane.defaults, ...changes.session.newValue }; schedule(); }
  }
  chrome.storage.onChanged.addListener(storageChanged);
  function messageReceived(message, sender, respond) {
    if (message.type === 'lecture_video_info') {
      respond({ url: location.href, title: document.querySelector('h1.video-title,h1[data-title]')?.textContent.trim() || document.title }); return;
    }
    if (message.type !== 'lecture_sync') return;
    sync().then(() => respond({ synced: !stopped, controlsVersion: 3 })).catch(() => respond({ synced: false })); return true;
  }
  chrome.runtime.onMessage.addListener(messageReceived);
  const observer = new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.('.ll-bili-controls-v2,#ll-bili-panel') &&
      (record.type === 'characterData' || record.type === 'attributes' ||
      [...record.addedNodes, ...record.removedNodes].some(node => !node.matches?.('.ll-bili-controls-v2,#ll-bili-panel'))))) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'title', 'src'] });
  document.addEventListener('visibilitychange', schedule);
  globalThis.__lectureLaneBilibiliDispose = () => {
    stopped = true; clearTimeout(timer); observer.disconnect();
    document.removeEventListener?.('visibilitychange', schedule);
    try { chrome.storage.onChanged.removeListener(storageChanged); chrome.runtime.onMessage.removeListener(messageReceived); } catch {}
  };
  sync().catch(() => {});
})();
