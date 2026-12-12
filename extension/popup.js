const $ = id => document.getElementById(id);
let state;
async function render() {
  state = { ...LectureLane.defaults, ...(await chrome.storage.local.get('session')).session };
  $('data-saver').checked = state.dataSaver !== false;
  $('status').textContent = state.enabled ? '● Focus is on' : 'Focus is off';
  $('focus-toggle').textContent = state.enabled ? 'Stop focus' : 'Start focus';
  $('count').textContent = `${state.queue.length} videos`;
  $('empty').hidden = !!state.queue.length;
  $('queue').replaceChildren();
  for (const video of state.queue) {
    const li = document.createElement('li'), link = document.createElement('a'), remove = document.createElement('button');
    link.href = LectureVideos.videoUrl(video);
    link.target = '_blank'; link.rel = 'noopener'; link.textContent = LectureVideos.cleanTitle(video.title);
    remove.textContent = '×'; remove.setAttribute('aria-label', `Remove ${LectureVideos.cleanTitle(video.title)}`);
    remove.onclick = async () => {
      const latest = (await chrome.storage.local.get('session')).session || state;
      await chrome.storage.local.set({ session: { ...latest, queue: latest.queue.filter(item => item.id !== video.id || (item.platform || 'youtube') !== (video.platform || 'youtube')) } });
    };
    li.append(link, remove); $('queue').append(li);
  }
}
$('focus-toggle').onclick = async () => {
  try {
    const { session = {} } = await chrome.storage.local.get('session');
    await chrome.storage.local.set({ session: { ...LectureLane.defaults, ...session, enabled: !session.enabled } });
  } catch (error) { $('message').textContent = error.message; }
};
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.session) render(); });
render().catch(() => { $('message').textContent = 'Could not load settings. Reopen the extension to retry.'; });

async function saveOpenTab(tabId) {
  const result = await LectureVideos.saveTab(chrome, tabId);
  await render();
  $('save-status').textContent = result.alreadySaved ? 'This video is already in your queue.' : `Saved: ${result.video.title}`;
}
$('save-current').onclick = async () => {
  $('save-current').disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab) throw Error('No active tab found. Choose an open video or paste its link.');
    if (!LectureVideos.videoFromTab(tab)) {
      try { await saveOpenTab(tab.id); return; } catch { /* Try the list/link fallback. */ }
      await refreshVideos();
      $('save-status').textContent = 'The active tab is not a YouTube or Bilibili video. Choose your lecture from the open-video list below.';
      return;
    }
    await saveOpenTab(tab.id);
  } catch (error) { $('save-status').textContent = `Could not save: ${error.message}`; }
  finally { $('save-current').disabled = false; }
};
async function refreshVideos() {
  const previous = $('open-videos').value;
  const access = await chrome.permissions.contains({ origins: ['https://www.youtube.com/*'] });
  $('tab-access').textContent = access ? '' : 'Chrome is not granting YouTube tab access. Reload Lecture Lane in chrome://extensions and check its YouTube site access. You can save a pasted link below.';
  const tabs = await LectureVideos.openVideos(chrome);
  $('open-videos').replaceChildren();
  if (!tabs.length) {
    const option = document.createElement('option'); option.textContent = 'No open video tabs found'; option.value = '';
    $('open-videos').append(option);
  } else for (const tab of tabs) {
    const option = document.createElement('option'); option.value = String(tab.id);
    option.textContent = LectureVideos.videoFromTab(tab).title;
    $('open-videos').append(option);
  }
  if (tabs.some(tab => String(tab.id) === previous)) $('open-videos').value = previous;
  $('save-selected').disabled = !tabs.length;
}
$('refresh-videos').onclick = () => refreshVideos().catch(error => { $('save-status').textContent = error.message; });
$('save-selected').onclick = async () => {
  $('save-selected').disabled = true;
  try { await saveOpenTab(Number($('open-videos').value)); }
  catch (error) { $('save-status').textContent = `Could not save: ${error.message}`; }
  finally { $('save-selected').disabled = !$('open-videos').value; }
};
refreshVideos().catch(error => { $('save-status').textContent = `Could not list tabs: ${error.message}. Reload Lecture Lane in chrome://extensions.`; });

$('save-link').onclick = async () => {
  const input = $('video-link').value.trim();
  const video = LectureVideos.videoFromTab({ url: input, title: '' });
  if (!video || !/^https?:\/\//i.test(input)) {
    $('save-status').textContent = 'Paste a complete YouTube or Bilibili video link.'; return;
  }
  $('save-link').disabled = true;
  try {
    const result = await LectureVideos.saveVideo(chrome, { ...video, title: `Video · ${video.id}` });
    await render();
    $('save-status').textContent = result.alreadySaved ? 'This video is already in your queue.' : 'Link saved to your learning queue.';
    $('video-link').value = '';
  } catch (error) { $('save-status').textContent = `Could not save: ${error.message}`; }
  finally { $('save-link').disabled = false; }
};

$('data-saver').onchange = async () => {
  const { session = {} } = await chrome.storage.local.get('session');
  await chrome.storage.local.set({ session: { ...LectureLane.defaults, ...session, dataSaver: $('data-saver').checked } });
};
async function renderNetwork() {
  const { networkStatus } = await chrome.storage.local.get('networkStatus');
  $('network-status').textContent = networkStatus || 'Reload the extension to activate data saving.';
}
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.networkStatus) renderNetwork(); });
renderNetwork();
