# Focus Lane

A small Chrome extension: manually save YouTube and Bilibili videos and start or stop focus. Focus hides supported YouTube and Bilibili thumbnails while preserving titles and card layout. There are no keywords, automatic relevance judgments, or AI-agent connections.

Learn to build it with the [coding and video tutorial](TUTORIAL.md).

## Install or update

1. Open `chrome://extensions`, enable Developer mode, and Load unpacked → choose `extension`.
2. For an existing installation, click Reload.
3. Refresh all open YouTube and Bilibili tabs to remove scripts from the previous version.

Your existing saved queue and data-saver preference are preserved. Old goal and agent settings are discarded on extension update. Previously installed native-host files outside this project are no longer used by the extension.

## Use

- **Save current video** adds the active YouTube or Bilibili video.
- Choose an already-open YouTube or Bilibili video and **Save selected video**, or paste a full YouTube watch or Bilibili `/video/BV...` link.
- **Add video** buttons on supported YouTube cards and both platforms’ video pages also add videos.
- On YouTube, **Load thumbnail** sits beside each **Add video** button. It reveals only that video’s image; click Hide thumbnail to hide it again. The focus panel has only Stop focus.
- Beside **Add video** under the YouTube or Bilibili title, use **Show comments** to reveal comments; on YouTube, use each card’s **Load thumbnail**, and on Bilibili use **Load thumbnails** to reveal page images while keeping focus on. Click again to hide. These overrides reset when navigating or stopping focus; YouTube image exceptions are limited to individually selected IDs and saved course playlists on this tab.
- Click a queue entry to open it; use × to remove it.
- **Start focus** masks thumbnails on supported pages; **Stop focus** restores normal page styling. No goal is required.
- **Save data** additionally blocks known thumbnail image requests during focus. Refresh after stopping if blocked images need downloading again.

Saved videos remain playable and accessible in the queue. A YouTube playlist panel or playlist page containing a saved video keeps its loaded list thumbnails visible during focus; other recommendation thumbnails stay hidden. Playlist image downloads are allowed for the loaded members on that tab, including when data saving is enabled. Focus does not restrict which video you can play. YouTube and Bilibili comments and supported end-screen/ad cards are hidden during focus. Video advertisements and preview streams are not network-blocked.

Settings stay in local Chrome storage. There is no server or AI model. Core features are expected to work in Windows, Linux, and macOS Chrome, but Windows/Linux have not been tested here. Bilibili BV/av video links are supported in the queue. Its supported home/search/space pages get thumbnail masking; video pages also get comment hiding and reveal controls. Home/search/space pages have a bottom-left Load thumbnails panel. Blocked Bilibili images are retried after the tab’s download exception is installed.

## Verify

```sh
node --test tests/*.test.cjs
```

Manually check saving from existing/background tabs, persistence after reopening the popup, focus in multiple supported tabs, navigation without refresh, Bilibili live/carousel cards, and image requests with data saver enabled. Mock tests do not prove compatibility with current site markup or Chrome’s real network engine.

## Logo

The logo combines an open book with a play symbol. The editable source is [logo.svg](extension/icons/logo.svg); Chrome uses the accompanying 16, 32, 48, and 128 pixel PNG exports. To regenerate them, run `python3 tools/build_icons.py` with Pillow installed. The same artwork appears in the popup header.

## Builders

Focus Lane was built by Matt Cui and OpenAI Codex, an AI coding assistant.

## License

Focus Lane is available under the [MIT License](LICENSE).
