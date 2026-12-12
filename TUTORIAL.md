# Build Lecture Lane: JavaScript, HTML, CSS, and system design

**Based on version 0.7.3**, declared in [manifest.json](extension/manifest.json).

Build a small Chrome extension that helps you choose what to watch deliberately. Lecture Lane saves videos you select, masks distracting thumbnails while focus is on, and lets you reveal useful content when you need it. Its interface uses plain HTML, CSS, and JavaScript. There is no keyword matching, AI-agent connection, account, or model API.

This tutorial combines a small practice build with a guided tour of the complete implementation. Examples labeled **practice** or **simplified** illustrate one concept; they do not implement every production feature.

You need Chrome and a text editor. Node.js runs the tests. Python and Pillow are optional, used only to regenerate logo images. Using the extension requires no build step or dependency installation.

## 1. Try the current version

1. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked** → this project’s `extension` folder.
2. Pin Lecture Lane and open its popup.
3. Open a YouTube or Bilibili video. Use **Save current video**, choose an already-open video, paste a supported video link, or use the on-page **Add video** button.
4. Close and reopen the popup: the queue should persist.
5. Click **Start focus**, try the controls below, then **Stop focus**.

| Where you are | Current behavior |
| --- | --- |
| YouTube home, search, or recommendations | Supported video cards have **Add video · Load thumbnail**. Reveal one video ID at a time; click **Hide thumbnail** to mask it again. |
| YouTube watch page | The title row has **Add video · Load thumbnail · Show comments**. The single-video thumbnail control does not reveal every recommendation. The video itself remains playable. |
| YouTube focus panel | Bottom-left status and **Stop focus** only. There is no page-wide Load thumbnails button. |
| YouTube playlist containing a saved video | The supported playlist container keeps its loaded members’ thumbnails visible. Other recommendations remain masked. |
| Bilibili video page | The title row has **Add video · Show comments · Load thumbnails**. Its thumbnail toggle currently reveals supported images across that page. |
| Bilibili home/search/space pages | A bottom-left panel provides **Load thumbnails · Stop focus**. This is still a page-wide toggle. |
| Data saver | Blocks known thumbnail image requests during focus, with exceptions for approved YouTube playlist members, individually revealed YouTube IDs, or Bilibili’s manual page reveal. |

YouTube manual exceptions are stored by video ID: if the same video appears twice on a page, both appearances reveal together. Manual reveal choices reset on navigation or when focus stops. They are not saved as preferences. Saving a video alone does not reveal its thumbnail everywhere; it can qualify a YouTube playlist for the playlist exception.

After changing code, reload the extension and refresh test tabs for a clean baseline. Chrome’s Errors page retains previous entries: clear them before a new reproduction, then record the **error headline, context, stack, and what you clicked**.

## 2. Understand the architecture

```mermaid
flowchart LR
    Popup[Popup HTML / CSS / JS] -->|queue and preferences| Storage[Chrome local storage]
    Storage -->|change events| Scripts[YouTube / Bilibili content scripts]
    Storage -->|change events| Worker[Background service worker]
    Scripts -->|classes and controls| DOM[Website DOM]
    Scripts -->|requested image exceptions| Worker
    Worker --> Dynamic[Dynamic thumbnail block rules]
    Worker --> Session[Tab-scoped image allow rules]
    Worker -->|synchronize or inject| Scripts
```

The popup disappears when closed. Each supported tab has its own script instance and temporary reveal state. The background worker coordinates browser APIs and may restart. Persistent settings therefore belong in storage, not a popup variable or worker variable.

| Files | Responsibility |
| --- | --- |
| [manifest.json](extension/manifest.json) | Permissions, entry points, supported sites, icon registration |
| [session.js](extension/session.js) | Session defaults and YouTube watch-URL parsing |
| [videos.js](extension/videos.js) | YouTube/Bilibili tab discovery, saving, canonical links, title cleanup, Bilibili image recovery |
| [popup.html](extension/popup.html), [popup.css](extension/popup.css), [popup.js](extension/popup.js) | Queue, focus switch, link entry, data-saver preference, logo |
| [content.js](extension/content.js), [content.css](extension/content.css) | YouTube card controls, per-ID reveal, comments, focus panel |
| [bilibili.js](extension/bilibili.js), [bilibili.css](extension/bilibili.css) | Bilibili queue controls, comments, thumbnail reveal, focus panel |
| [playlists.js](extension/playlists.js) | Identify approved YouTube lists and manage tab-scoped network exceptions |
| [tabsync.js](extension/tabsync.js) | Refresh styles, check control versions, inject missing/outdated scripts |
| [network.js](extension/network.js) | Persistent thumbnail-blocking rules and status |
| [background.js](extension/background.js) | Coordinate storage/tabs/messages, validate senders, migrate removed settings |
| [logo.svg](extension/icons/logo.svg), [build_icons.py](tools/build_icons.py) | Editable geometric artwork and PNG generation |
| [tests](tests) | Browser/DOM mock tests for logic and boundaries |

Content scripts share the DOM with websites but normally use an isolated JavaScript environment. They do not directly call Bilibili’s internal application functions. See [Chrome’s content-script guide](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts).

The manifest’s script order supplies dependencies: YouTube loads `session.js`, `playlists.js`, then `content.js`; Bilibili loads `session.js`, `videos.js`, then `bilibili.js`. These shared files expose APIs on `globalThis` and also export them for Node tests.

## 3. Build a tiny practice extension first

Use a separate practice folder. These examples are teaching checkpoints, not replacements for the complete production files.

Create `manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Focus Practice",
  "version": "0.1.0",
  "permissions": ["storage"],
  "action": { "default_popup": "popup.html" }
}
```

JSON requires double-quoted keys and does not allow comments. The actual extension also uses `activeTab`, `scripting`, and `declarativeNetRequest` for tab interaction and blocking.

Create `popup.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Focus Practice</title>
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <p id="status" role="status"></p>
  <button id="toggle" type="button">Start focus</button>
  <script src="popup.js"></script>
</body>
</html>
```

HTML supplies meaning and structure. A real button provides keyboard interaction. A status region communicates changing feedback. External JavaScript separates behavior from markup.

Create `popup.js`:

```js
const toggle = document.querySelector('#toggle');
const status = document.querySelector('#status');
async function render() {
  const { session = {} } = await chrome.storage.local.get('session');
  status.textContent = session.enabled ? 'Focus is on' : 'Focus is off';
  toggle.textContent = session.enabled ? 'Stop focus' : 'Start focus';
}
toggle.addEventListener('click', async () => {
  try {
    const { session = {} } = await chrome.storage.local.get('session');
    await chrome.storage.local.set({ session: { ...session, enabled: !session.enabled } });
    await render();
  } catch (error) {
    status.textContent = error.message;
  }
});
render().catch(error => { status.textContent = error.message; });
```

`const` prevents reassignment, not object mutation. Destructuring extracts `session`; the default handles missing settings. Spread copies its properties before replacing `enabled`. `!` reverses a Boolean. `async` returns a Promise, and `await` waits for a result without blocking the whole browser. `textContent` inserts text without interpreting HTML.

This checkpoint stores focus state; it does not yet change YouTube. `chrome` is supplied by the extension environment, so this script cannot run directly in Node.

### 3.1 Synchronous work versus asynchronous work

Synchronous statements finish before the next statement runs. Reading an input, copying an object, and assigning `textContent` are synchronous operations in the popup. A storage request returns a Promise while Chrome handles the request; its result becomes available later.

| Operation in Lecture Lane | What the caller gets immediately | How completion is handled |
| --- | --- | --- |
| `document.querySelector(...)` | Element or `null` | Continue directly |
| `revealed.add(id)` | The Set | Continue directly |
| `chrome.storage.local.get(...)` | Promise | `await` or `.then()` |
| `chrome.runtime.sendMessage(...)` | Promise in our usage | Await the reply and handle failure |
| `setTimeout(update, 120)` | Timer ID | Callback runs later |

A Promise can be pending, fulfilled with a value, or rejected with a reason. It represents an outcome; it does not create a new JavaScript thread. Making a function `async` also does not make a long DOM scan or CPU-heavy loop nonblocking.

An `async` function always returns a Promise, even if it returns an ordinary value. Its body runs immediately until it reaches an `await`. [MDN: async functions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function)

<!-- runnable: async-return -->
```js
async function savedCount() {
  return 3;
}
const result = savedCount();
console.log(result instanceof Promise);
result.then(count => console.log(count));
```

Expected output: `true`, then `3`. Logging `result` directly would show a Promise rather than give you the count synchronously.

### 3.2 What `await` actually pauses

In the practice popup, the order is deliberate:

```text
click → read latest session → construct next state → save it → render feedback
```

The saved state depends on the read, and success feedback depends on the write. `await` preserves those dependencies by suspending that async function. Other work can still proceed. Even awaiting an already fulfilled Promise resumes later through a microtask. [MDN: await](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/await)

Contrast this simplified mistake with the correct dependency:

```js
// Extension-only example; do not run this in plain Node.
async function saveAndConfirm(nextSession, status) {
  // Without await, this label could claim success before the write finishes.
  await chrome.storage.local.set({ session: nextSession });
  status.textContent = 'Saved.';
}
```

Closing the popup discards its UI. Storage is persistent, so reopening it reads the saved state. Do not rely on the popup remaining alive for lengthy work that should belong to the worker.

### 3.3 Read the call stack and event loop

Within a JavaScript execution agent, the current synchronous job runs to completion. Promise reactions and `await` continuations use microtasks; timer callbacks run as later tasks. Microtasks are processed at checkpoints before the next task. The browser can render between opportunities; changing text does not guarantee it has already painted. [MDN: execution model](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model)

Predict this standalone example before running it in a fresh browser console or Node:

<!-- runnable: event-order -->
```js
console.log('1: script starts');
setTimeout(() => console.log('6: timer'), 0);
Promise.resolve().then(() => console.log('4: promise reaction'));
async function explainAwait() {
  console.log('2: before await');
  await Promise.resolve();
  console.log('5: after await');
}
explainAwait();
console.log('3: script ends');
```

Output is numbered `1` through `6`. The Promise reaction was queued before the `await` continuation. A zero-delay timer still runs later; it does not interrupt the current script.

Each extension environment has its own execution context. The popup and a content script do not share one call stack or one set of variables. Their coordination uses storage events and messages.

**Exercise:** move the `.then()` registration after `explainAwait()`. Predict which two lines exchange order, then run it. Explain why the initial synchronous logs stay in the same order.

## 4. Review CSS and the box model

Create `popup.css`:

```css
* { box-sizing: border-box; }
body { width: 360px; padding: 16px; margin: 0; font: 14px/1.5 system-ui; }
button { padding: 10px 14px; border-radius: 8px; cursor: pointer; }
```

The box model consists of content, padding, border, and margin. `border-box` includes padding and border in the declared width.

To mask a thumbnail:

```css
.ll-filtered ytd-thumbnail {
  visibility: hidden !important;
  pointer-events: none !important;
}
```

`visibility: hidden` keeps layout space. `display: none` removes it, which can encourage infinite feeds to load replacement content. Neither property reliably prevents downloading images. Select the thumbnail container rather than the whole card so titles remain visible. The real stylesheet supports several layouts and preview containers.

### 4.1 Calculate spacing instead of guessing

Suppose an input has `width: 320px`, `padding: 12px`, and a 1 px border on both sides. With `content-box`, its outer border width is `320 + 24 + 2 = 346px`. With `border-box`, that outer width stays 320 px, leaving 294 px for content. Margin is outside both calculations. [MDN: the box model](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Box_model/Introduction)

Lecture Lane's popup starts with `* { box-sizing: border-box; }`. This helps its full-width inputs fit the fixed popup width. The Save link spacing fix uses `margin-top: 10px` on the button, giving it distance from the field without making the field taller.

Use **padding** for space inside a control, **margin** for space around it, and **gap** for spacing between children in a flex/grid layout. These solve different layout problems.

### 4.2 Lay out related controls with Flexbox

A simplified button row:

```css
.video-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}
```

`display: flex` arranges the direct children together. `gap` spaces them consistently. `flex-wrap` lets a narrow recommendation card wrap its controls instead of pushing them beyond the card. `align-items` aligns children across the row's cross-axis.

The production classes are `.ll-video-actions` and `.ll-watch-actions` on YouTube, and `.ll-bili-controls-v2` on Bilibili. They identify extension-owned controls, which also helps observers ignore the extension's own updates.

### 4.3 Understand the cascade when the website fights your rule

A selector matches elements; a declaration supplies a property value. Several matching declarations can compete. Importance, origin, and cascade layers are considered before specificity. Within the same relevant cascade level, more specific selectors win; equal specificity can be resolved by later source order. `!important` does not mean “always wins over everything.” [MDN: specificity](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Specificity)

For example, these two same-importance teaching rules have different specificity:

```css
.ll-filtered ytd-thumbnail { visibility: hidden !important; }
html.ll-active .ll-thumbnail-revealed ytd-thumbnail {
  visibility: visible !important;
}
```

The second selector has more class/type components and applies only to a revealed card during focus. The production selectors cover additional image and preview containers.

Useful selectors from the actual code:

| Selector | What it expresses |
| --- | --- |
| `.ll-video-actions button` | Buttons anywhere inside an owned row |
| `:scope > .ll-video-actions` | A direct child row of the element being queried |
| `[data-ll-bili-comments="show"]` | A particular state recorded on an element |
| `:is(ytd-thumbnail, a#thumbnail)` | Either of the listed thumbnail elements |
| `button:focus-visible` | Keyboard/other interactions that warrant a visible focus indicator |

`:is()` takes the specificity of its most specific argument, so including an ID such as `#thumbnail` can make the selector stronger than a class-only rule. Keep selectors narrow and inspect the winning rule rather than adding increasingly broad `!important` declarations.

### 4.4 Choose the right kind of hiding

| Method | Layout space | Interaction considerations | Lecture Lane use |
| --- | --- | --- | --- |
| `visibility: hidden` | Preserved | Hidden element is unavailable for normal interaction | Thumbnail areas |
| `display: none` | Removed | Element is removed from layout | Comments and inactive controls |
| `opacity: 0` | Preserved | Invisible element can still receive pointer/focus interaction | Not the main masking method |

We preserve thumbnail geometry because infinite feeds can react to empty layout by loading replacement cards. Comments are a distinct section: removing their layout space is desirable until the user asks to see them. None of these CSS choices guarantees that a resource will not download; request rules handle that separately.

The styles also explicitly enforce `display: none` for hidden buttons. This matters because an author rule such as `display: flex` can otherwise conflict with the intended hidden state.

**DevTools exercise:** inspect a thumbnail, open Computed styles, and find `visibility`. Toggle Load thumbnail, then inspect the winning declaration again. Explain why the title is unchanged and which class changed on the card.

## 5. Store a manual video queue

Production session defaults are:

```js
const defaults = { enabled: false, dataSaver: true, queue: [] };
```

The queue uses compact records:

```js
const youtubeVideo = { id: 'mPxslXpg8wA', title: 'Count-Min Sketches' };
const bilibiliVideo = { id: 'BV1cFhd6zEwb', platform: 'bilibili', title: 'Saved video' };
```

An omitted platform means YouTube for backward compatibility. `LectureVideos.videoUrl(video)` builds the appropriate link. Duplicate checks compare both ID and platform.

`session.js` parses YouTube `/watch?v=...` links with `new URL`. `videos.js` adds Bilibili BV/av parsing. Shortened `youtu.be` URLs, Bilibili bangumi episodes, and live-stream queue entries are not implemented. Bilibili canonical links omit the `p` query parameter, so saving a multipart video currently saves the video rather than its specific part.

The popup offers three routes: save the active tab, choose another open tab, or paste a full supported URL. Before saving a selected tab, `saveTab` fetches it again; it may have navigated since the list was displayed. If Chrome omits a URL, the helper can request `lecture_video_info` from an available content script.

Title cleanup removes a leading numeric browser badge such as `(12)`, a trailing YouTube suffix, or Bilibili’s site suffix. Queue labels use `textContent`, so page titles are rendered as text rather than interpreted as HTML.

**JavaScript review:** `some` answers whether a duplicate exists; `filter` removes an entry; spread creates a new array with the additional video. The production code preserves the other session fields when writing a queue update.

**Concurrency limit:** read/modify/write is not atomic. Two simultaneous saves can overwrite each other. A useful next improvement is a single serialized worker handler for all queue mutations.

### 5.1 Separate identity, metadata, and presentation

An ID identifies a video, a title describes it, and a tab ID identifies an open browser tab. They are not interchangeable: the same video can appear in multiple tabs, and one tab can navigate to different videos.

Store a compact video record rather than an entire Chrome tab object. Titles can change and browser tab IDs are temporary. The queue should still work after a tab closes.

For existing YouTube entries, the missing `platform` property means `youtube`. Bilibili records explicitly use `bilibili`. A useful identity function for an exercise is:

<!-- runnable: queue-identity -->
```js
function identity(video) {
  return `${video.platform || 'youtube'}:${video.id}`;
}
function addToQueue(queue, video) {
  return queue.some(item => identity(item) === identity(video))
    ? queue
    : [...queue, video];
}
const first = { id: 'mPxslXpg8wA', title: 'Lecture' };
const queue = addToQueue([], first);
console.log(addToQueue(queue, { ...first, title: 'Another title' }).length);
console.log(addToQueue(queue, { ...first, platform: 'bilibili' }).length);
console.log(queue.length);
```

Expected output: `1`, `2`, `1`. The different-platform record here is a synthetic identity example, not a valid Bilibili video. Real saves must also pass URL validation. The last line shows that adding an entry did not mutate the original array.

### 5.2 Parse a URL as structured data

Avoid searching an arbitrary URL string for `watch?v=`. A different site's query string could contain that text. `new URL` separates hostname, pathname, and query parameters so the parser can validate each part.

YouTube parsing checks a supported hostname, checks `/watch`, and reads `searchParams.get('v')`. Bilibili parsing checks `www.bilibili.com` and matches the `/video/BV...` or `/video/av...` path. Canonical output strips unrelated tracking parameters.

The popup's pasted-link route also requires a full HTTP(S) URL. Parsing is deliberately limited: YouTube ID parsing is permissive, while the request-exception controller accepts the usual 11-character ID pattern. Do not present the current URL helper as complete validation of every YouTube URL format.

**Exercise:** compare a watch link with extra playlist parameters, a search results URL, a Bilibili BV link, and an unrelated hostname. Predict whether `videoFromTab` returns a record or `null` before running the existing tests.

### 5.3 Read fresh state and preserve unrelated settings

A save should merge defaults with current stored state, check for a duplicate, and write only after constructing the next queue. Simplified pattern:

```js
async function appendVideo(api, video, defaults) {
  const { session = {} } = await api.storage.local.get('session');
  const latest = { ...defaults, ...session };
  const nextQueue = [...latest.queue, video]; // Add a duplicate check in production.
  await api.storage.local.set({ session: { ...latest, queue: nextQueue } });
}
```

The spread order matters: stored preferences override defaults; the new queue overrides the old queue. Copying the object without preserving its other fields would erase focus or data-saver preferences.

This is a shallow copy. The array elements are still the same record objects. The code avoids changing them in place; it creates a new array when adding or removing an entry.

### 5.4 Render safely and report outcomes honestly

`popup.js` rebuilds the list with `replaceChildren`, creates links/buttons with `createElement`, and assigns titles using `textContent`. Do not interpolate a website title into `innerHTML`. A title is untrusted data, not markup or an instruction.

The Add/Save handler distinguishes a newly saved video, a duplicate, and a failure. Disable the initiating button while the operation is pending and re-enable it in `finally`. A closed tab or unsupported URL is a normal recoverable failure; offer the refreshed list or pasted-link route.

For removal, compare both ID and platform. Removing a record must not reset the session settings. This remains a local queue; it does not download the video or create a playlist in the user's YouTube/Bilibili account.

**Storage exercise:** start focus, save a video, remove it, then reopen the popup. Focus should stay enabled, and the removed entry should stay absent. Next, explain how two tabs saving simultaneously could both read the same old queue and lose one update.

## 6. Add controls to a dynamic page

Inspect a real video card in DevTools before choosing selectors. YouTube uses several card layouts; Bilibili’s regular, carousel, promoted, and live cards differ too. Select the thumbnail area and title separately.

A simplified YouTube control illustrates the per-video decision:

```js
const revealed = new Set();
function toggleThumbnail(videoId) {
  if (revealed.has(videoId)) revealed.delete(videoId);
  else revealed.add(videoId);
}
```

`Set` stores unique values. `has`, `add`, and `delete` express the toggle directly. Production `actions()` creates a button row with the video ID in `row.dataset.videoId`; event handlers read that current value rather than a stale ID captured when a reused card first appeared.

When a card is revealed, the scan adds `ll-thumbnail-revealed`. The stylesheet overrides the normal masking only within that card:

```css
/* Simplified: the real rule includes more image and preview containers. */
html.ll-active .ll-thumbnail-revealed ytd-thumbnail {
  visibility: visible !important;
  pointer-events: auto !important;
}
```

The control toggles between **Load thumbnail** and **Hide thumbnail**, with `aria-pressed` reflecting its state. Its handler prevents default navigation and stops propagation, so a thumbnail action does not open the video accidentally.

Single-page sites replace content without a full reload. `MutationObserver` schedules rescans, while debouncing combines a burst of changes into one update:

```js
let timer;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(update, 120);
}
```

The YouTube observer ignores its own rows and panel. Bilibili ignores its own controls and watches selected attributes such as `href`, `title`, and `src`; it does not watch every class change it causes itself.

**Checkpoint:** on YouTube home, reveal one card. Its neighbor must stay hidden. Navigate within YouTube and confirm new controls appear without duplicating old rows.

### 6.1 Registering a handler is different from calling it

`addEventListener('click', handler)` registers a function for a future event. It does not call the handler immediately. The part of an async handler before its first `await` runs during the event callback. Later continuations resume when the awaited result is ready.

In YouTube's Add video handler, disabling the button happens before waiting for storage. The `finally` block re-enables it after success or failure. This prevents repeated clicks on that particular button during the operation. It does not prevent another tab from saving at the same time.

DOM event dispatch does not wait for an async listener's returned Promise. Handle failures inside the listener or attach a catch to work it starts; otherwise an error can become an unhandled rejection.

### 6.2 Why an observer needs debouncing

A MutationObserver reports DOM changes asynchronously in batches rather than calling your callback inside each `append()` call. YouTube may add many cards during one update, and Lecture Lane adds controls of its own. Filtering out owned controls avoids reacting to those insertions. [MDN: MutationObserver](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver)

Our debouncer keeps one timer ID in a closure. Each call cancels the pending timer and starts another. The 120 ms delay is a requested delay, not an exact appointment; busy execution or browser throttling can make it later. It does not cancel a scan that has already started. [MDN: setTimeout](https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout)

<!-- runnable: debounce -->
```js
function debounce(action, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => action(...args), delay);
  };
}
const scan = debounce(label => console.log(label), 20);
scan('first scan');
scan('second scan');
scan('final scan');
console.log('calls scheduled');
```

Expected output: `calls scheduled`, then only `final scan`. The function returns immediately; it does not sleep for 20 ms. The short delay is only for this exercise, not a recommended production value.

A long synchronous scan can still make the page sluggish. Debouncing reduces how often it runs; it does not make each run cheaper. The production code also skips nested cards so it does not process the same layout twice.

### 6.3 Do not use timing guesses for dependencies

A timer is suitable for “wait until the DOM changes settle.” It is unsuitable for “the worker must have installed an allow rule by now.” A slow browser can break an arbitrary delay. Wait for the worker's acknowledgement instead; chapter 9 explains that sequence.

**Exercise:** describe the difference between these two statements: “scan after 120 ms of quiet” and “retry after request rules are installed.” Identify which requires a timer and which requires an awaited result.

## 7. Keep a saved course’s playlist visible

`LecturePlaylists.inspect(document, session)` scans two supported YouTube list containers: `ytd-playlist-panel-renderer` beside a playing video and `ytd-playlist-video-list-renderer` on a playlist page.

It extracts watch IDs from each list’s links. If at least one ID appears in the queue and focus is enabled, the list gets `ll-keep-playlist`, and its currently loaded member IDs become network exceptions.

Example: save one CMU database lecture, then open a course playlist containing it. The list’s lecture thumbnails remain visible; unrelated watch-page recommendations do not get the exception.

This decision uses **membership**, not titles, keywords, or semantic AI. The implementation sees currently rendered members, not the complete playlist via an API. A saved member that is not loaded into the DOM may therefore not qualify the list yet. Removing the saved member removes the exception on the next scan unless another saved member remains.

### 7.1 Turn membership into a decision

A playlist is a container with member video IDs. The decision is: **focus is enabled and at least one rendered member is saved**. A title containing “CMU” is not enough. A saved video outside the rendered list is also not enough.

A standalone teaching version:

<!-- runnable: playlist-membership -->
```js
function keepPlaylist(memberIds, savedIds, focusEnabled) {
  const saved = new Set(savedIds);
  return focusEnabled && memberIds.some(id => saved.has(id));
}
console.log(keepPlaylist(['lecture-1', 'lecture-2'], ['lecture-2'], true));
console.log(keepPlaylist(['lecture-1', 'lecture-2'], ['other-video'], true));
console.log(keepPlaylist(['lecture-1', 'lecture-2'], ['lecture-2'], false));
```

Expected output: `true`, `false`, `false`. These simple IDs make the logic clear; production request exceptions additionally validate real IDs.

`some` stops as soon as a member qualifies. A Set makes repeated membership checks straightforward. Production code adds **all currently rendered members of a qualifying list** to another Set, so overlapping playlists do not generate duplicate allowed IDs.

### 7.2 Follow both the visual and network paths

```mermaid
flowchart TD
    Scan[Read playlist watch links] --> Match{Saved member found<br/>and focus on?}
    Match -->|yes| Style[Add ll-keep-playlist to this list]
    Style --> IDs[Collect rendered member IDs]
    IDs --> Worker[Send IDs to worker]
    Worker --> Allow[Install tab-scoped image allow rules]
    Allow --> Retry[Retry previously blocked list images]
    Match -->|no| Remove[Remove the list's keep class]
```

The class restores visual visibility. The allow rule permits downloading. Implementing only the class leaves visible empty thumbnail boxes when data saver is on. Implementing only the rule spends data without making the thumbnails visible.

Manual YouTube reveals and playlist exceptions are combined into one set of requested IDs. An ID may be allowed because it belongs to the course list even if its individual Load thumbnail control was never clicked. Other recommendation cards remain visually masked unless individually revealed.

### 7.3 Recompute rather than append forever

Each scan derives the allowed IDs from the current DOM and saved queue. It does not keep adding every video ever seen to a permanent allowlist. After removing a saved member or navigating to an unrelated list, the next message replaces that tab's old exception rules.

The controller removes rules scoped to the affected tab while retaining rules for other tabs. This matters when a course is open in one window and unrelated browsing is open in another. Session rules are also cleared when Chrome ends the browser session.

### 7.4 Know what the DOM cannot tell you

YouTube can load playlist members gradually or reuse containers. The extension does not query a playlist API or inspect a transcript. It can only recognize the members currently represented by supported watch links.

A sidebar playlist, a full playlist page, and a recommendation card advertising a playlist are different DOM structures. The current exception supports the two explicit list-container selectors; it does not automatically trust every collection-like card on the site.

**Manual test:** save a CMU course member, open its list, and verify the list images. Remove that member and verify masking returns unless another saved member remains. Then add a member not yet rendered in a long playlist and observe the limitation. Keep the behavior and the limitation in your video explanation.

## 8. Reveal comments and recover Bilibili images

YouTube’s watch row and Bilibili’s video-title row include **Show comments**. Clicking reveals the comment container and scrolls it into view, helping the website’s lazy rendering run. The label becomes **Hide comments**; the choice resets on navigation or stopping focus.

Bilibili’s comments include a `bili-comments` custom element with a shadow root. Lecture Lane changes the outer container’s visibility; the website still owns loading and rendering the comments inside it.

Bilibili uses dedicated data attributes, `data-ll-bili-comments` and `data-ll-bili-thumbnails`, alongside classes. Explicit show rules override earlier hiding styles that might remain during development.

Blocked Bilibili images can leave their wrapper in `b-img sleepy error`. Simply setting `visibility: visible` does not load them. After the worker confirms an allow rule, `LectureVideos.retryThumbnail(image)`:

1. Skips an image that already has a natural width.
2. Finds a supported cover URL among `currentSrc`, `src`, and `data-src`.
3. Sets eager loading and adds a retry query parameter.
4. Clears the wrapper’s `error` and `sleepy` classes **after a successful load**.

It does not retry arbitrary remote URLs or change video playback. Current Bilibili thumbnail controls are page-wide; they have not been converted to YouTube’s per-ID controls.

### 8.1 Treat reveal controls as a small state machine

The comment control has two local states: hidden and shown. Focus and page navigation provide reset conditions. A simplified transition table:

| Event | Before | After |
| --- | --- | --- |
| Click Show comments | Hidden | Shown; scroll comment section into view |
| Click Hide comments | Shown | Hidden |
| Navigate to another video | Either | Hidden |
| Stop focus | Either | Manual flag cleared; normal site styling resumes |

The last row is subtle: clearing the manual flag when focus stops does **not** mean comments must remain hidden. The hiding selector applies only while focus is on, so normal browsing can show them.

Update the button label and `aria-pressed` from state rather than inferring state from whether a comment happened to load. Website loading and the user's choice are separate concerns.

### 8.2 Understand a shadow-root boundary

Bilibili's `bili-comments` is a custom element. Its shadow tree contains its own comment renderers. Ordinary document selectors do not cross that boundary automatically, and document styles do not freely target internal shadow elements. An open shadow root can be inspected through `element.shadowRoot`. [MDN: shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM)

Lecture Lane avoids rewriting those internals. It controls the outer `#commentapp`/comment host, then lets Bilibili render its own content. Changing an outer wrapper's `display` affects the whole section even though the implementation inside it is encapsulated.

For a **read-only** DevTools investigation:

```js
// Browser-page example, not a Node script.
const host = document.querySelector('bili-comments');
console.log(host?.shadowRoot?.querySelectorAll('bili-comment-thread-renderer').length);
```

A visible spinner is not proof that comments have rendered. Check the outer display/height and whether actual thread renderers appear. Network failure, restricted comments, or a changed site implementation can still prevent content from loading.

### 8.3 Diagnose an image in stages

An image can be hidden despite already being downloaded, or visible despite failing to download. Start with these signals:

| Signal | What it helps establish |
| --- | --- |
| Computed `visibility`/`display` | Whether styling masks the image or its container |
| `src` / `currentSrc` / `data-src` | Which source is assigned or selected |
| `naturalWidth` | Whether intrinsic image width is available |
| Wrapper classes | Whether the website still shows its error/loading presentation |
| Network result | Whether the request succeeded, was blocked, or failed |

`naturalWidth` is an intrinsic width in CSS pixels, not the width of the styled box. It is zero when intrinsic width is unavailable, which can include an unloaded or failed image. Zero alone does not identify the cause. [MDN: naturalWidth](https://developer.mozilla.org/en-US/docs/Web/API/HTMLImageElement/naturalWidth)

The helper's early return for `naturalWidth > 0` avoids fetching an already usable image again. It tries multiple source properties because a selected source may be a placeholder while the original cover URL is still available elsewhere.

### 8.4 Retry only after allowing the request

The recovery order is:

```text
user asks to load → worker installs exception → success reply → retry cover URL
→ browser load event → remove Bilibili error/loading wrapper classes
```

`retryThumbnail` accepts only the supported Bilibili cover hosts and path families. It marks the image eager and changes the retry query parameter so assigning the URL can trigger a fresh request. It registers a one-time `load` handler before setting `src`.

The helper returning `true` means it **scheduled a retry**, not that the download succeeded. If the retry fails, the success handler must not clear the wrapper as though the image worked. It does not disable Chrome security protections or guarantee the server will respond.

Bilibili's `.b-img` wrapper is one known layout. Other layouts can use different wrappers; the optional `closest` result means a missing wrapper does not prevent the retry itself. The current implementation does not handle every possible responsive `<picture>`/`srcset` configuration.

### 8.5 Test comment and thumbnail controls separately

First test comments with thumbnails still hidden. Then test thumbnails with comments still hidden. Neither control should change the other flag or disable focus.

In mocks, verify the retry chooses a valid cover instead of a placeholder, ignores already-loaded images and unrelated hosts, and removes wrapper error classes only on `load`. In Chrome, verify that the comment section actually renders and that retried images gain a nonzero intrinsic width.

**Exercise:** explain why “set visibility to visible and remove the error class immediately” can show an empty or broken box. Rewrite the sequence on paper with the acknowledgement and load event in the correct places.

## 9. Separate visibility from network permission

There are two independent layers:

| Layer | Purpose | Main files |
| --- | --- | --- |
| DOM/CSS | Decide which thumbnail areas are visible | Platform scripts and stylesheets |
| Chrome request rules | Decide which matching image requests may download | `network.js`, `playlists.js`, `background.js` |

`network.js` creates priority-1 dynamic block rules for known thumbnail paths: YouTube’s `ytimg.com` paths and Bilibili’s archive/live/cover paths on `hdslb.com` and `biliimg.com`. Dynamic rules persist, so startup reconciles them with saved focus/data-saver settings.

`playlists.js` manages priority-2 **session** allow rules scoped to a tab. On YouTube, the script sends the union of manually revealed IDs and approved playlist IDs. An individual rule includes:

```js
// Simplified example of a YouTube image exception.
const allowRule = {
  id: 10000,
  priority: 2,
  action: { type: 'allow' },
  condition: {
    tabIds: [123],
    requestDomains: ['ytimg.com'],
    resourceTypes: ['image'],
    urlFilter: '/mPxslXpg8wA/'
  }
};
```

Bilibili’s manual reveal uses a broader tab-scoped rule for its known cover paths. Allowing those requests does not turn off focus or allow video streams through an image-only rule.

The worker validates the sender’s site, tab ID, and the shape/size of the request. A queued Promise chain serializes updates. Reading current settings inside each operation prevents an older request from re-enabling blocking after focus has stopped.

Requests are allowed before blocked images are retried. This ordering matters: otherwise a “retry” would immediately be blocked again. Read [Chrome’s declarativeNetRequest reference](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest).

**Limits:** downloaded bytes cannot be reclaimed; caches complicate measurement; new CDN paths may escape rules; preview streams are not covered; and the popup status reports rule installation rather than measured savings. After stopping focus, refresh if previously blocked images need fetching again.

### 9.1 Sequential work, concurrent work, and serialization

Use sequential awaits when the second step needs the first step's result. Use concurrent operations when they can proceed independently. Use a queue when different requests modify the same resource and their order matters.

| Situation | Pattern | Reason |
| --- | --- | --- |
| Allow a thumbnail, then retry its image | Await acknowledgement, then retry | Download permission must already exist |
| Synchronize separate tabs | Start each operation, collect results | One tab does not depend on another |
| Replace rules for the same extension | Serialized Promise chain | Overlapping writes can apply stale state |

In `network.js`, the controller follows this pattern:

```js
// Simplified controller shape; operation is supplied by its caller.
let pending = Promise.resolve();
function enqueue(operation) {
  pending = pending.catch(() => {}).then(operation);
  return pending;
}
```

The closure retains the previous operation's Promise. `.then(operation)` waits for that chain. Recovering from the previous rejection lets later requests continue; returning `pending` still gives this operation's caller its success or failure. Recovery is not proof that the failed operation succeeded.

Run this standalone version to see the order:

<!-- runnable: serialized-queue -->
```js
function makeQueue() {
  let pending = Promise.resolve();
  return operation => {
    pending = pending.catch(() => {}).then(operation);
    return pending;
  };
}
const enqueue = makeQueue();
const first = enqueue(async () => {
  console.log('A starts');
  await Promise.resolve();
  throw new Error('A failed');
}).catch(error => console.log(error.message));
const second = enqueue(() => console.log('B starts'));
Promise.all([first, second]).then(() => console.log('queue finished'));
```

Expected output: `A starts`, `A failed`, `B starts`, `queue finished`. The failed first operation does not permanently poison the queue.

### 9.2 Read state when an operation executes

Suppose focus is enabled, then quickly stopped. Two refresh requests can be pending. If each captures settings when it is queued, an older request can apply stale settings. Our controller reads storage inside the queued operation, so it uses the state available when it runs.

This handles ordering inside that controller. It does not make Chrome storage transactional or solve concurrent queue saves elsewhere. Nor does a closure queue persist across service-worker restarts; startup reconciliation restores desired rule state.

### 9.3 Protect the page from late replies

In `content.js`, a generation counter associates an asynchronous reply with the scan that requested it. If a newer scan has happened, the older reply must not retry images using obsolete page state.

Simplified pattern:

```js
let generation = 0;
async function applyRequest(sendRequest, applyReply) {
  const mine = ++generation;
  const reply = await sendRequest();
  if (mine !== generation) return;
  applyReply(reply);
}
```

This discards an outdated reply; it does not cancel the already-running worker operation. The worker's serialization and the page's generation check solve different parts of the same timing problem.

**Exercise:** click Load thumbnail, immediately Hide thumbnail, and navigate. List three places where old state could be applied. Find the local Set reset, rule queue, and reply-generation check in the code.

## 10. Synchronize tabs and survive extension reloads

`tabsync.js` refreshes the platform stylesheet and sends `lecture_sync`. It expects the current control version: **5 for YouTube, 3 for Bilibili**. A missing or older receiver causes injection of the correct script files. `Promise.allSettled` lets an inaccessible tab fail without preventing others from updating.

An important bug taught us that DOM buttons can outlive their extension context. The visible button remains, but calling Chrome APIs from its handler produces `Extension context invalidated`.

The current scripts try the previous instance’s disposer before reinjection. Disposers cancel timers, disconnect observers, remove navigation listeners, and attempt to remove storage/message listeners. New instances replace owned control rows so the buttons get fresh handlers. A stopped instance must not report a successful synchronization.

The scripts also check context availability during updates and catch asynchronous API failures. A Bilibili Stop focus failure changes the button to **Refresh this tab** instead of leaving an uncaught rejection.

These measures improve recovery; a tab refresh remains the clean development baseline, particularly when upgrading from a much older script without cleanup support. Do not assume a historical error has recurred just because Chrome still lists it.

**Debugging checklist:** capture the actual error headline, the stack, the triggering action, and whether it happened after clearing old errors. A source excerpt without the headline is insufficient to identify the failure. Compare fresh page logs and reproduce on a clean tab.

If the same error occurs twice, follow this project’s rule: research 3–5 possible fixes before trying again. For the reload/image problems, useful alternatives were refreshing the page, replacing stale handlers, disposing old listeners, correcting CSS ownership, and retrying blocked images after allowing them. Choose according to the observed failure rather than applying every fix blindly.

### 10.1 Collect independent tab results with `allSettled`

In `tabsync.js`, `tabs.map(tab => syncTab(api, tab))` starts the tab operations. `Promise.allSettled` waits for every input and returns a fulfilled/rejected result for each, in input order. It does not itself start the functions, retry failures, or make CPU work parallel. [MDN: Promise.allSettled](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/allSettled)

<!-- runnable: settled-results -->
```js
Promise.allSettled([
  Promise.resolve('Tab A synced'),
  Promise.reject(new Error('Tab B closed'))
]).then(results => {
  for (const result of results) {
    console.log(result.status === 'fulfilled'
      ? result.value
      : result.reason.message);
  }
});
```

Expected output: `Tab A synced`, then `Tab B closed`. With `Promise.all`, a rejection rejects the combined Promise; it still does not cancel the other operations.

Avoid `await tabs.forEach(async tab => ...)`: `forEach` returns `undefined` and does not collect the callback Promises. Use `Promise.allSettled(tabs.map(...))` for independent tabs, or a `for...of` loop with `await` for deliberate sequential work.

### 10.2 Catch synchronous throws and asynchronous rejections

An API call can throw before returning a Promise, or return a Promise that rejects later. Writing `apiCall().catch(...)` cannot catch a throw that occurs before `.catch` is reached. Two useful patterns are:

```js
async function useApi(apiCall, reportFailure) {
  try {
    return await apiCall();
  } catch (error) {
    reportFailure(error);
  }
}

function useApiChain(apiCall, reportFailure) {
  return Promise.resolve().then(apiCall).catch(reportFailure);
}
```

The second form invokes the API inside a Promise reaction, so a synchronous throw becomes a rejection in the chain. This is why the content scripts defer `chrome.runtime.sendMessage` through `.then()`. Awaited rejections throw inside the awaiting function and can be handled with `try/catch`. [MDN: await and rejection handling](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/await)

The Bilibili Stop focus handler catches its storage read/write failure. YouTube's handler catches the deferred chain. Neither should claim focus stopped if the write failed.

An `async` function can also start unhandled work if it forgets `await` or a rejection handler. Make every Promise's owner clear: who waits for it, who handles failure, and who restores button state?

### 10.3 Keep Chrome's response channel open

The extension's message listener uses a regular function. When it responds after asynchronous storage or rule work, it returns literal `true` to keep the response channel open for `respond`. This pattern supports the extension's declared older Chrome baseline. [Chrome: asynchronous message responses](https://developer.chrome.com/docs/extensions/develop/concepts/messaging)

```js
// Extension-only, simplified; add sender validation in real privileged handlers.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== 'read_session') return;
  Promise.resolve()
    .then(() => chrome.storage.local.get('session'))
    .then(result => respond({ ok: true, session: result.session }))
    .catch(error => respond({ ok: false, error: error.message }));
  return true;
});
```

A caller receiving no reply or `{ ok: false }` must not treat that as success. Reloading an extension can invalidate the channel while work is pending; cleanup and error handling are still necessary.

### 10.4 Test ordering, failure, and cleanup

For each async feature, check the useful failure case as well as the successful result:

- A save rejects: the button becomes usable again and no success is claimed.
- One tab closes: other supported tabs still synchronize.
- A message throws synchronously: the click does not create an uncaught rejection.
- A newer navigation supersedes a reply: old images are not retried on the new page.
- A context becomes invalid: its observer/timer stops rather than repeatedly producing errors.

The existing tests use mocks to trigger several of these cases without relying on browser timing. For recording, demonstrate the standalone execution-order and queue examples in a terminal, then connect each result to its real extension feature.

## 11. Add the logo and finish the popup

![Lecture Lane logo](extension/icons/icon-128.png)

The logo combines an open book and a play symbol. Cream and light-green pages sit on a dark-green rounded square. The mark remains simple enough for small toolbar sizes.

[logo.svg](extension/icons/logo.svg) is the editable geometric source. Chrome’s manifest uses PNG exports at 16, 32, 48, and 128 pixels; the action has 16, 32, and 48 pixel icons. The 256 pixel export is a preview. The popup uses the same artwork in its header.

Manifest fragment:

```json
"icons": {
  "16": "icons/icon-16.png",
  "32": "icons/icon-32.png",
  "48": "icons/icon-48.png",
  "128": "icons/icon-128.png"
}
```

This fragment belongs inside the manifest object; `action.default_icon` is registered separately. Chrome does not accept SVG as a manifest icon. See [Chrome’s icon reference](https://developer.chrome.com/docs/extensions/reference/manifest/icons).

To regenerate the PNGs with Python and Pillow available:

```sh
python3 tools/build_icons.py
```

The script draws at high resolution and downsamples with Lanczos filtering. Its coordinates mirror the SVG rather than parsing it, so change both sources when redesigning the mark. No image generation is needed when running the extension.

For popup polish, inspect `popup.css`: spacing separates the link box from **Save link**, button hover styling gives feedback, and keyboard focus outlines make navigation clearer. The decorative header image has an empty `alt` because the neighboring Lecture Lane heading already supplies the name.

## 12. Verify the implementation

Run from the repository root:

```sh
node --test tests/*.test.cjs
node --check extension/content.js
node --check extension/bilibili.js
node --check extension/background.js
```

The current suite has **30 tests** covering queue behavior, platform masking, individual controls, stale-context handling, migration, tab synchronization, and network-rule logic. Tests use mocked Chrome APIs and simplified DOM fixtures; passing them cannot prove current site markup or Chrome’s actual rule engine works.

Manual walkthrough:

1. Save current, selected-background, and pasted videos on both platforms. Check persistence and duplicates.
2. Start focus in two supported tabs; stop it and check both tabs.
3. On YouTube, reveal one card while keeping its neighbor hidden; hide it again.
4. Open a saved CMU course playlist and check its list thumbnails separately from recommendations.
5. Reveal comments on both watch pages and check actual rendered comments.
6. On Bilibili, reveal images after they were blocked; confirm successful downloads, not only visible empty boxes.
7. Inspect matching image requests in the Network panel with data saver on and off.
8. Reload the extension during development; verify fresh controls, no duplicate rows, and no new uncaught errors.
9. Inspect the logo at small toolbar size and in the popup.

Use popup DevTools for UI errors, the worker inspector for coordination, and page DevTools for content scripts. Keep test results separate from live observations when explaining your project to others.

## 13. Record a YouTube build video

**Suggested title:** “Build a Chrome Focus Extension — JavaScript, HTML, CSS & System Design”

**Opening narration:** “I open YouTube to learn, then get distracted by thumbnails. Let’s build an extension that saves videos I choose and hides distracting images. I can reveal one thumbnail at a time, keep my course playlist visible, and show comments when I need them. We’ll build the core with plain JavaScript, HTML, and CSS, then tour the complete version.”

| Approximate time | Record this | Explain this |
| --- | --- | --- |
| 0:00–1:30 | Before/after focus and one-card reveal | Finished behavior and viewer promise |
| 1:30–4:00 | Architecture diagram | Popup, storage, worker, content scripts |
| 4:00–9:00 | Practice manifest and popup | HTML structure, events, async storage |
| 9:00–12:00 | Style the popup | Box model, spacing, keyboard focus |
| 12:00–17:00 | Save an open tab and render the queue | URL parsing, arrays, safe text insertion |
| 17:00–23:00 | Mask a card and add its reveal control | Selectors, Set, preserving layout |
| 23:00–27:00 | Navigate and show a saved course playlist | Observers, debounce, membership exceptions |
| 27:00–31:00 | Demonstrate Bilibili and comments | Platform adapters and lazy rendering |
| 31:00–35:00 | Network panel and a stale-context example | Visibility versus download permission; lifecycle |
| 35:00–38:00 | Logo, tests, and exercises | Finishing and verification |

Treat these as planning estimates; insert actual chapter timestamps after editing. A shorter first episode can stop after the queue and per-card reveal, with network rules and reload recovery in a second episode.

End each coding segment with a visible checkpoint: popup opens, focus persists, a video appears in the queue, one thumbnail reveals independently, and a playlist stays usable. Explicitly announce when switching from the small practice folder to the complete repository. The starter popup alone does not implement all these features.

Before recording, prepare a separate profile/window without personal tabs, readable editor fonts, a clean practice folder, matching test pages, and the complete project. Run tests and manually verify every feature you will show. YouTube and Bilibili markup varies, so inspect your current page instead of promising selectors never change.

Label Bilibili’s current toggle as page-wide and YouTube’s as per-video. Demonstrate real image requests before claiming data savings. Explain a useful bug with its cause and fix, rather than showing an unexplained wall of errors. Cut repetitive typing while preserving the reasoning and checks.

Description template:

```text
Build a manual video queue and focus controls in Chrome with plain HTML, CSS,
and JavaScript. We cover per-video YouTube thumbnail reveal, course playlists,
Bilibili support, storage, DOM updates, image blocking, and extension lifecycle.

Source code: [your published repository URL]
Written tutorial: [your published TUTORIAL.md URL]
Chapters: [actual edited timestamps]
```

Publish the source before adding public download links; local filesystem paths do not work for viewers.

## 14. Practice exercises

1. **Clear queue:** preserve focus and data-saver settings while removing saved entries.
2. **Short YouTube links:** support `youtu.be` and test canonical deduplication.
3. **Multipart Bilibili videos:** decide whether saving should preserve `p`, then update the record shape and tests.
4. **Concurrent saves:** serialize queue mutations and prove two simultaneous saves retain both videos.
5. **Per-card Bilibili reveal:** map card cover URLs to targeted allow rules instead of the current page-wide exception.
6. **Logo variation:** edit the SVG and matching generator, regenerate exports, and inspect the 16 pixel icon.

For each function, ask: what input does it accept, what state does it change, what happens if it runs twice, and what happens if it fails? Those questions turn syntax practice into system-design judgment.
