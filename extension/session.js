(function (root) {
  const defaults = { enabled: false, dataSaver: true, queue: [] };
  function videoId(url) {
    try {
      const parsed = new URL(url, 'https://www.youtube.com');
      if (parsed.hostname !== 'www.youtube.com' && parsed.hostname !== 'youtube.com') return null;
      return parsed.pathname === '/watch' ? parsed.searchParams.get('v') : null;
    } catch { return null; }
  }
  const api = { defaults, videoId };
  root.LectureLane = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
