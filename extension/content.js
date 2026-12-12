(() => {
  try { globalThis.__lectureLaneYouTubeDispose?.(); } catch {}
  let state = { ...LectureLane.defaults }, timer, panel, stopped = false;
  let pageUrl = location.href, showComments = false, requestKey = '', generation = 0;
  const revealed = new Set();
  const cards = 'ytd-rich-item-renderer,ytd-video-renderer,ytd-grid-video-renderer,ytd-compact-video-renderer,yt-lockup-view-model';
  const cardDetails = '.yt-lockup-view-model__metadata,yt-lockup-metadata-view-model,#meta';
  const owned = '#ll-panel-v3,.ll-video-actions,.ll-watch-actions';
  // Replace controls left by an earlier extension context, including their handlers.
  document.querySelectorAll(owned).forEach(node => node.remove());
  function button(text, action) {
    const node = document.createElement('button'); node.type = 'button'; node.textContent = text;
    node.addEventListener('click', action); return node;
  }
  function actions(container, id, title, watch = false) {
    const selector = watch ? '.ll-watch-actions' : '.ll-video-actions';
    const mount = watch ? container : container.querySelector(cardDetails) || container;
    let row = container.querySelector(selector);
    if (!row) {
      row = document.createElement('div'); row.className = selector.slice(1);
      const add = button('+ Add video', async event => {
        event.preventDefault(); event.stopPropagation(); add.disabled = true;
        try {
          const latest = { ...LectureLane.defaults, ...(await chrome.storage.local.get('session')).session };
          if (!latest.queue.some(item => item.id === row.dataset.videoId && item.platform !== 'bilibili')) {
            await chrome.storage.local.set({ session: { ...latest, queue: [...latest.queue, { id: row.dataset.videoId, title: row.dataset.title }] } });
          }
          add.textContent = '✓ Added video';
        } catch { add.textContent = 'Retry adding'; }
        finally { add.disabled = false; }
      });
      add.className = 'll-add-video';
      const load = button('Load thumbnail', event => {
        event.preventDefault(); event.stopPropagation();
        const key = row.dataset.videoId;
        revealed.has(key) ? revealed.delete(key) : revealed.add(key);
        update();
      });
      load.className = 'll-load-thumbnail'; row.append(add, load);
      if (watch) {
        const comments = button('Show comments', () => {
          showComments = !showComments; update();
          if (showComments) document.querySelector('ytd-comments')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        });
        comments.className = 'll-comments-toggle'; row.append(comments);
      }
    }
    if (row.parentElement !== mount) mount.append(row);
    row.dataset.videoId = id; row.dataset.title = title || 'Saved video';
    row.querySelector('.ll-add-video').textContent = state.queue.some(item => item.id === id && item.platform !== 'bilibili') ? '✓ Added video' : '+ Add video';
    const load = row.querySelector('.ll-load-thumbnail'); load.hidden = !state.enabled;
    load.textContent = revealed.has(id) ? 'Hide thumbnail' : 'Load thumbnail';
    load.setAttribute('aria-pressed', String(revealed.has(id)));
    if (watch) {
      const comments = row.querySelector('.ll-comments-toggle'); comments.hidden = !state.enabled;
      comments.textContent = showComments ? 'Hide comments' : 'Show comments';
      comments.setAttribute('aria-pressed', String(showComments));
    }
  }
  function update() {
    if (stopped || !document.body) return;
    if (!chrome.runtime.id) { stopped = true; clearTimeout(timer); observer.disconnect(); return; }
    if (pageUrl !== location.href || !state.enabled) {
      pageUrl = location.href; showComments = false; revealed.clear();
    }
    document.documentElement.classList.toggle('ll-show-comments', showComments);
    document.documentElement.classList.remove('ll-show-thumbnails');
    document.documentElement.classList.toggle('ll-active', state.enabled);
    document.documentElement.classList.toggle('ll-data-saver', state.enabled && state.dataSaver !== false);
    const playlistIds = LecturePlaylists.inspect(document, state);
    for (const card of document.querySelectorAll(cards)) {
      if (card.parentElement?.closest(cards)) continue;
      const anchor = card.querySelector('a#video-title,a#video-title-link,a.yt-lockup-metadata-view-model__title,a[href*="/watch?"]');
      const id = LectureLane.videoId(anchor?.href);
      card.classList.toggle('ll-filtered', state.enabled);
      card.classList.toggle('ll-thumbnail-revealed', state.enabled && revealed.has(id));
      if (id) actions(card, id, anchor.getAttribute('title') || anchor.textContent.trim());
      else card.querySelector('.ll-video-actions')?.remove();
    }
    const heading = document.querySelector('ytd-watch-metadata h1'), currentId = LectureLane.videoId(location.href);
    if (heading && currentId) actions(heading.parentElement, currentId, heading.textContent.trim(), true);
    if (!panel) {
      panel = document.createElement('aside'); panel.id = 'll-panel-v3';
      const label = document.createElement('span'); label.textContent = 'Focus is on';
      const stop = button('Stop focus', () => {
        Promise.resolve().then(async () => {
          const { session = {} } = await chrome.storage.local.get('session');
          await chrome.storage.local.set({ session: { ...session, enabled: false } });
        }).catch(() => { stop.textContent = 'Refresh this tab'; });
      });
      panel.append(label, stop); document.body.append(panel);
    }
    panel.hidden = !state.enabled;
    const ids = [...new Set([...playlistIds, ...revealed])].sort();
    const key = JSON.stringify([location.href, state.enabled, state.dataSaver, ids]);
    if (key !== requestKey) {
      requestKey = key; const current = ++generation;
      Promise.resolve().then(() => chrome.runtime.sendMessage({ type: 'playlist_thumbnails', ids, loadAll: false })).then(reply => {
        if (current !== generation || stopped) return;
        if (!reply?.ok) { requestKey = ''; return; }
        document.querySelectorAll('.ll-thumbnail-revealed img,.ll-keep-playlist img').forEach(image => {
          if (image.naturalWidth || !image.src) return;
          const source = image.currentSrc || image.src;
          let url;
          try { url = new URL(source); } catch { return; }
          if (!/(^|\.)ytimg\.com$/.test(url.hostname)) return;
          image.loading = 'eager';
          url.searchParams.set('_lecture_lane_retry', String(Date.now()));
          image.src = url.href;
        });
      }).catch(() => { if (current === generation) requestKey = ''; });
    }
  }
  function schedule() { if (stopped) return; clearTimeout(timer); timer = setTimeout(update, 120); }
  function storageChanged(changes, area) {
    if (area === 'local' && changes.session) { state = { ...LectureLane.defaults, ...changes.session.newValue }; schedule(); }
  }
  function messageReceived(message, sender, respond) {
    if (message.type === 'lecture_sync') {
      Promise.resolve().then(() => chrome.storage.local.get('session')).then(result => {
        state = { ...LectureLane.defaults, ...result.session }; schedule(); respond({ synced: !stopped, controlsVersion: 5 });
      }).catch(() => respond({ synced: false })); return true;
    }
    if (message.type === 'lecture_video_info') respond({ url: location.href, title: document.querySelector('ytd-watch-metadata h1')?.textContent.trim() || document.title });
  }
  chrome.runtime.onMessage.addListener(messageReceived);
  chrome.storage.onChanged.addListener(storageChanged);
  const observer = new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.(owned) &&
      [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && !node.matches?.(owned)))) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('yt-navigate-finish', schedule);
  globalThis.__lectureLaneYouTubeDispose = () => {
    stopped = true; clearTimeout(timer); observer.disconnect();
    document.removeEventListener?.('yt-navigate-finish', schedule);
    try { chrome.storage.onChanged.removeListener(storageChanged); chrome.runtime.onMessage.removeListener(messageReceived); } catch {}
  };
  Promise.resolve().then(() => chrome.storage.local.get('session')).then(result => { state = { ...LectureLane.defaults, ...result.session }; schedule(); }).catch(() => {});
})();
