# CachePixel

**English** · [Русский](README.md)

A cute pixel calendar in plain HTML, CSS and JavaScript — no build step, no dependencies.

**Live demo:** https://vladis77177.github.io/cachepixel-calendar/ — opens in a browser, installs as a PWA, data stays on your device.

| Day | Night | "Forest Night" theme | Theme settings |
|---|---|---|---|
| ![Month, day](assets/screenshots/en/month-day.png) | ![Month, night](assets/screenshots/en/month-night.png) | ![Forest Night](assets/screenshots/en/theme-forest.png) | ![Settings](assets/screenshots/en/settings.png) |

Overview: ![CachePixel overview](assets/demo.gif)

## Running it

The simplest way: open `index.html` in a browser. The calendar works as a plain file too, but without app installation and the offline cache.

To get the installable app (PWA), offline mode and phone-to-computer sync, start the home server from the project folder:

```powershell
npm run sync
```

It builds `www/` and starts the server on port 8787, printing the addresses ("Local" and "On the network") and the connection code. On the computer open `http://localhost:8787` — app installation and the service worker only work at this address. See "Sync over the local network" below.

If you don't need sync and only want to install the app, any static server will do, for example `npx serve .` or `python -m http.server 8000` — then open `http://localhost:8000/`. Sync won't work with such a server: it does not implement `/api/state`.

## What it does

### Calendar

- Opens on the current date and highlights today.
- Views: week, month, quarter and the whole year. On phone and tablet the period flips with a left/right swipe.
- Quick jump to the current year.
- Keyboard support: `←` / `→` — previous / next period, `T` — today, `N` — quick add, `/` — search, `Esc` — close dialog.

### Tasks

- Tasks by day: add, mark done, rename, delete.
- Move a task to another date right in the edit row.
- Drag plain tasks between days in the Week and Month views.
- A quick-add line for the selected day.
- Repeating tasks: every day, on weekdays, every week, every month, every year, "every N days" and a custom set of weekdays (e.g. Mon-Wed-Fri); with an optional end date.
- Repeats keep independent check marks and deletions per day; you can edit the whole series or delete a single day / the whole series.
- Everything is saved automatically to the browser's `localStorage` (key `cachepixel-v1`, data schema `version: 4`; data from older builds under the key `pixel-calendar-2027-v1` migrates itself on first launch).
- Deletion is never accidental: a toast with an "Undo" button appears for 6 seconds and restores the entry.
- In the APK, completing a task, deleting one and a failed action give a short vibration; the "Vibration" switch lives in settings.
- "Move unfinished to tomorrow" in the day dialog sends all unfinished plain tasks to the next day at once (timed tasks get their reminders recalculated).
- The quick-add line understands plain text: "tomorrow 15:00 call mom", "friday at 9 am", "in 3 days at 12.12", "december 12 2027". (Russian and English phrasing are both supported; the parser follows the interface language.)

### Reminders

- A plain task and a repeating series can have a time — then a system notification arrives in the APK.
- "Remind earlier" (10 minutes, an hour or a day) shifts that single notification; the text keeps the real task time. If the moment has already passed, the reminder arrives on time.
- "Snooze for an hour" wins over "Remind earlier": a snoozed reminder arrives exactly at the chosen moment.
- Morning digest — one notification listing the day's tasks, time chosen in settings (08:00 by default). Enabled in the APK settings.
- A reminder is removed by itself when the task is done, deleted, or moved to a past time; the schedule is rebuilt after edits.
- For a series, notifications are scheduled 60 days ahead, plus its nearest occurrence beyond that window, so a yearly repeat is never lost. Completed and deleted days are skipped; the schedule is extended the next time the app opens.
- The APK system notification has "Done" and "Snooze for an hour" buttons. The action works even when the app is closed, and the schedule is updated afterwards.
- There are no system reminders in the browser — they only work in the installed Android app.

### Repeating tasks

- A series lives by day: a check mark, a move and a deletion are stored per day.
- In settings, under "Series: streaks and history", each series shows how many were checked in a row, the best streak and the total. Next to it is a 10-week history in cells: green — done, yellow — missed, light — not scheduled for that day.
- In the day dialog, next to the time field, there are 09:00, 12:00 and 18:00 buttons.
- In settings, under "Quick tasks", a list of frequent tasks is kept: in the day dialog they are added with one tap.

### Search

- Search by title across all days.
- Filters by status (all / planned / done) and type (plain / repeating).
- Jump from a result straight to the day.

### Data and Google Calendar

- Export a backup to JSON and import it back.
- Export all tasks to an `.ics` file for Google Calendar (repeats become event series).
- A calendar button on each task — quick add of an event to Google Calendar.
- Full data wipe plus a separate "Erase permanently" button with double confirmation: clears both local data and the server copy if sync is configured.

### App and widget

- PWA: manifest, icons, service worker, home-screen installation, offline mode.
- A compact `widget.html` page — a mini "Today" widget with a clock, progress, task list and quick add; light paper by day, dark with a moon by night.
- An Android home-screen widget in the same style: pixel frames, the Tiny5 font, a "done / total" counter, a holiday line and quick check marks; tapping a plain task row marks it done right in the widget (series are checked in the app — they have per-day state); the day/night theme follows the time of day and the sky setting.
- Updates for both forms: a new-version banner in the PWA and in the APK, install over the old version without data loss.
- Quick-add shortcuts: long-press the app icon (Android) or right-click the PWA shortcut — "Add task" opens the right day with the input focused; "Tomorrow" opens tomorrow's dialog; "Now" pre-fills the nearest half hour.
- Undo delete: after deleting a task the toast holds "Undo" for 6 seconds; the "Move unfinished to tomorrow" button in the day dialog takes the reminders with it.

### Sync over the local network

A home server without clouds or accounts: computer and phone exchange data over Wi-Fi. No internet needed, data never leaves your home.

**What you need:** computer and phone on the same Wi-Fi network, Node.js on the computer, the calendar installed on the phone (PWA or APK).

**On the computer**

1. Open a terminal **in the project folder** — the one containing `package.json` (e.g. `cd H:\kalendar`). No other server works: `npx serve`, `python -m http.server` and the like serve files but do not implement `/api/state`, so they have no sync, and run from another folder they just show a file listing.
2. Run `npm run sync`. The command rebuilds `www/` itself and starts the server on port 8787. Keep the terminal window open: close it and sync stops. Stop with `Ctrl+C`.
3. Allow Node.js access to the private network if Windows asks about the firewall (otherwise the phone won't see the computer).
4. The console prints `Local: http://localhost:8787`, `On the network: http://192.168.1.5:8787`, `Connection code: <32 characters>` and `Data: <path>`. The "On the network" address and the code are for the phone; the computer uses `localhost`. The code is also always available in the `token.txt` file in the data folder (its path is printed at startup).

**The app on the computer (PWA)**

1. Open exactly `http://localhost:8787` in Chrome (or Edge). Not the "On the network" address: Chrome only allows app installation and the service worker on `localhost` or over HTTPS, so at `http://192.168.x.x` installation is unavailable and the page opens as a normal tab.
2. Install: the install icon in the address bar, or menu ⋮ → "Save and share" → "Install app" (in Edge: ⋮ → "Apps" → "Install this site as an app").
3. In the app, "Settings" → "Sync": the address is already filled in (`http://localhost:8787`), paste the connection code and press "Connect".

**On the phone**

1. Connect to the same Wi-Fi network (not a guest one), turn off VPN.
2. Open the installed app: "Settings" → "Sync" → the "On the network" address (like `http://192.168.1.5:8787`) and the code → "Connect". The status turns to "Synced".
3. After that everything is saved by itself: an edit goes to the server in a couple of seconds, and data is pulled in when you return to the tab.

Next to the date on the main screen there is a sync chip: "just now", "7 minutes ago", "2 hours ago". Its dot is green while the last exchange was under half an hour ago and yellow when the data has not been touched for longer — otherwise a Wi-Fi split goes unnoticed for days. Clicking the chip opens the sync settings. The "Sync now" button reports what happened: "2 up, 1 down" — that many edits went to the computer and came back from it.

If the phone opens the calendar at the computer's address, it can be added to the home screen as an ordinary PWA — sync is already configured.

**If it won't connect**

- A file listing opened instead of the calendar — the wrong server is running (`npx serve`, `python -m http.server`) or the command was run from the wrong folder. You need `npm run sync`.
- "Server unavailable: Failed to fetch" on the phone while sync works on the computer — check in order: the server is running and the terminal window is open; the phone is on the same network (not a guest one, VPN off); Node.js is allowed for private networks in the firewall; the phone app has the `192.168.x.x` address, not `localhost`. Quick check: open the "On the network" address in the phone's browser — if the calendar opens, the network is fine and the issue is the address or the code.
- "Invalid connection code" — the code is 32 characters; copy it in full from the console or from `token.txt` in the data folder (path shown in the `Data:` line at server startup).
- Port busy — set another one: in PowerShell `$env:PORT=8788; npm run sync`, and use the new port in the address on both devices.
- "Clock skew warning" — sync the clocks on both devices. Even with badly skewed clocks, marks "from the future" no longer overwrite fresh edits: both the server and the app clamp them to their own time.
- A browser version opened over HTTPS (e.g. the GitHub Pages demo) cannot reach `http://192.168.x.x` — the browser blocks such a request as mixed content. For sync, open the local copy at `http://localhost:8787`. The APK has no such restriction: both the debug and release builds allow HTTP and mixed content.

**Data and security**

- State is stored on the computer outside the project folder, in user data: Windows `%LOCALAPPDATA%\cachepixel-sync`, Linux `~/.local/share/cachepixel-sync`, macOS `~/Library/Application Support/cachepixel-sync`. The exact path is printed at server startup in the `Data:` line; override it with the `SYNC_DATA_DIR` variable. This way copying or moving the project folder does not carry your tasks away. The old `sync-server/data` folder and the former-brand `pixel-calendar-2027-sync` folder are copied to the new place on first launch (the originals stay in place).
- The same folder holds `state.json` and the `state.bak.json` backup; the data folder can be copied as a backup.
- Before every write a dated copy is taken into `backups/` inside the data folder (14 most recent by default, configurable via `SYNC_BACKUPS`). If `state.json` is corrupted, the server restores from a recent copy instead of starting from nothing.
- The server prints how many edits it accepted each exchange ("accepted — N tasks, M series, K settings"), so a mass overwrite is visible immediately.
- Merging is by edit time: the newer record wins, deletions do not come back to life.
- The server is reachable only on the local network. Do not forward port 8787 on the router and do not expose it to the internet: the connection code is simple protection from neighbours, not from an attacker.

### Look and performance

- Interface profile: "Auto" (mobile on Android), "Mobile", "Full". Mobile turns off dialog backdrop blur, heavy shadows and constant background animation — dialogs open more smoothly.
- Calendar density: comfortable or compact (shorter cells, more days on screen).
- Animations: as in the system, always on or always off; the system `prefers-reduced-motion` is always honoured.
- Dialog animation: "Auto" turns it off on the mobile profile, "On" and "Off" force it.
- Scene decor (sun, clouds, islands) can be turned off.
- Sky: "By time of day" (the scene darkens in the evening), "Day" or "Night".
- New Year theme: "Auto" enables it from December to January; it adds a garland above the calendar, a tree in the sky and snow.
- Color themes: settings shows cards for built-in themes ("Forest Night" with forest and fireflies) and your own (up to six, with removal), and lets you import your own `.json`; a pack carries only a palette, no CSS or images. Build one: [`docs/theme-prompt.md`](docs/theme-prompt.md), template `themes/template.json`, check with `npm run theme:check -- file.json`.
- First day of week: Monday or Sunday.
- A "Diagnostics" section: the "Measure dialogs" button opens the day dialog, search and settings, records frame timings and shows a report (which can be copied). Below the report is the build hash, so the installed version is unambiguous.
- Settings live in the same `localStorage` and travel with the JSON backup.

## Google Calendar

Full two-way sync needs OAuth and a server, so the offline version works through import and export:

1. Open "Settings" → "Google Calendar" → "Download .ics".
2. In Google Calendar: "Settings" → "Import & export" → pick the file.
3. For a single task, press the calendar button in its row — the event creation form opens.

## Widget and APK

`widget.html` is a web widget page; it can be added to the home screen as a PWA shortcut.

### Updates

The app reports a new version by itself — no silent install, everything is a button press.

- **PWA.** The service worker downloads the fresh version in the background and waits. A "A new version is available" banner appears at the bottom with an "Update" button: the page reloads onto the new build. If the banner is dismissed, it comes back on the next launch.
- **APK.** On launch the app compares its version with the latest GitHub Release. The check runs at most every 30 minutes and the result is cached, so offline the banner works from the last known data. If the release is newer, the banner shows "Version X available" with a "Download" button: the APK file opens and installing over the old version keeps your tasks and settings. The link always points at the latest release, so you download exactly the version that was offered.

Releases: https://github.com/vladis77177/cachepixel-calendar/releases

### Ready-made APK

The repository holds no ready APK (`dist/` and `*.apk` are in `.gitignore`): the file appears in two places. For installation you only need the signed `cachepixel-calendar-release.apk` (~4.1 MB, minSdk 24, target 36) from the latest release page: https://github.com/vladis77177/cachepixel-calendar/releases/latest/download/cachepixel-calendar-release.apk. Next to it is `cachepixel-calendar-debug.apk` — for debugging only (a debuggable WebView); there is no point installing it publicly: the same key lets release be installed over it and vice versa. The second path is an artifact from a recent Actions run (release kept 90 days, debug 7). Then: copy the file to the phone, open it and allow installation from unknown sources. It is signed with the project's permanent key, so later builds install over it without data loss.

A release by tag builds itself: pushing tag `vX.Y.Z` starts CI, which runs the checks, builds both APKs and publishes a GitHub Release with the files, version, sizes, checksums and the signing fingerprint.

### Building the APK via GitHub Actions

The project is already prepared for cloud builds: `capacitor.config.json`, `package.json` and the workflow `.github/workflows/android.yml`.

1. Create a repository on GitHub and push the project to `main` or `master`.
2. The "Build Android APK" workflow runs by itself on push. Or open the **Actions** tab → **Build Android APK** → **Run workflow**.
3. Wait for the green check and download the `cachepixel-calendar-debug` artifact at the bottom of the run page.
4. Unpack and install `cachepixel-calendar-debug.apk` on Android (allow installation from unknown sources).

What the build does:

```text
npm ci
npm run check            # syntax of all JS files
npm test                 # merging and server, reminders, series stats, repeat rules, natural input, the sign and localisation
npm run build:web        # copies the site into www/
npm run smoke            # 108 live-Chrome checks
npx cap add android      # creates the Capacitor 8 Android project
node tools/patch-android.js
./gradlew assembleDebug  # builds the debug APK (and release, if keystore.properties exists)
```

The full pre-release check set, in one command:

```bash
npm run verify           # syntax, tests, site build
```

`tools/patch-android.js` adds to the generated project:

- a native 4×3 "Calendar for today" widget — date, progress, up to 5 tasks and a holiday; day and night layouts, pixel frames and the Tiny5 font; tapping a task marks it done right in the widget, tapping the rest of the plate opens the app (marks are merged on next launch);
- a `WidgetBridge` that saves today's plan into native settings, refreshes the widget after every change and picks up accumulated marks;
- pixel app icons, splash screens and a start-window background in the sky colour (dark at night), so launch and return from the widget never flash a foreign colour.

The widget refreshes on app changes, every 30 minutes and on date change / phone reboot. The day or night theme follows the sky setting (`auto` — by time of day).

### APK signing

A debug build without its own key is signed with a one-off key that Gradle creates on the runner every run. Such an APK **will not install over** a previous one: Android sees a different signature and asks to uninstall the app along with its data first.

So that updates install over the old version and data is kept, CI uses a permanent key from GitHub Secrets:

| Secret | What it holds |
|---|---|
| `KEYSTORE_BASE64` | the `pixel-release.p12` file in base64 (a single line) |
| `KEYSTORE_PASSWORD` | the keystore password |
| `KEY_ALIAS` | `pixel-calendar` |
| `KEY_PASSWORD` | the key password (for PKCS12 it matches the keystore password) |

The workflow restores the key to `android/app/pixel-release.p12`, writes `android/keystore.properties`, and `tools/patch-android.js` adds `signingConfigs.release` with `storeType 'PKCS12'` to `app/build.gradle` and wires it to both `debug` and `release`. Both builds are signed with the same key, so debug and release install over each other and no data is lost on the transition. Without the secrets the build does not fail: the APK is signed with a one-off debug key and a warning appears in the log.

The "Report APK signature" step prints the certificate SHA-256 — it shows that two runs are signed with the same key.

The key and password themselves live in `.signing/` (a `.gitignore`d folder). **Back that folder up**: losing the key means the app can no longer be updated over an installed one — only uninstalled and installed anew.

### Local build (optional)

You need Node.js 22+, JDK 21 and Android SDK 36 (usually installed with Android Studio):

```powershell
npm ci
npm run build:web
npx cap add android
node tools/patch-android.js
cd android
.\gradlew assembleDebug
```

The APK appears in `android/app/build/outputs/apk/debug/app-debug.apk`. If a `keystore.properties` sits next to `android/` (see "APK signing"), the build is signed with the permanent key, otherwise with a one-off debug key.

If the project path contains non-ASCII characters (e.g. `H:\Новая папка`), Gradle may fail its path check. Build from an ASCII path or add `android.overridePathCheck=true` to `android/gradle.properties`.

## Privacy and data

The app collects no statistics and sends them to no one. A separate document for stores and reviews: [`PRIVACY.md`](PRIVACY.md).

- **No analytics, no telemetry.** No counters, no advertising identifiers, no "anonymous statistics".
- **Outgoing requests.** Exactly one, and only in the APK: a version check on `api.github.com` (only a header is sent, no user data). It can be turned off in settings — "Check for updates"; then there are no outgoing requests at all. Plus your own button clicks: "Open Google" and a task's event link send the task text to `calendar.google.com` by opening a new tab, and "Download update" leads to `github.com`.
- **Sync is only your server on your local network.** State goes to the address you typed yourself, with the connection code. No clouds.
- **Where the data lives.** In the browser — `localStorage`; on the server — a data folder in the OS user data (Windows `%LOCALAPPDATA%`, Linux `~/.local/share`, macOS `~/Library/Application Support`; the path is printed at startup, overridable with `SYNC_DATA_DIR`), file permissions are owner-only; in the APK — WebView storage.
- **Android auto-backup is off** (`allowBackup="false"`): together with tasks it would carry the sync connection code to the cloud. Move to another device with a JSON export or via sync.
- **Export and import.** The JSON dump contains no connection code and no internal fields; an imported file is validated and normalised before writing. On the phone (APK) the exported file is saved to the shared "Downloads" folder — the exact name shows in a toast (`Download/…`), and any file manager can open it; on the computer the file downloads the usual way into the browser's downloads folder.
- **The server logs no content.** Only startup addresses reach the console; request bodies and state are not printed. The connection code is printed once at startup — that is how it is entered into the app.
- **Fonts** (Ark Pixel 10px, Pixelify Sans, Nunito, Tiny5) are local, no CDN; licence texts sit next to them in `assets/fonts/`.

## Support and feedback

The calendar is free: no ads, no subscriptions and no paid features — nothing is hidden behind money.

- **A bug or an idea.** Reach out: [report a problem](https://github.com/vladis77177/cachepixel-calendar/issues/new?template=bug_report.yml) and [suggest an idea](https://github.com/vladis77177/cachepixel-calendar/issues/new?template=feature_request.yml). Both can be opened from the app: "Settings → Help and support".
- **No GitHub account** — email `vlad-02_2014@mail.ru`. From the app the "Email us" button fills in the version and device: the cause is visible at once.
- **Support with money** — the "Support the project" button in the same settings section leads to [Boosty](https://boosty.to/genleg77177/donate) (card, no account required). The link opens only on a press; the app sends nothing with it. Support is voluntary: it unlocks nothing and affects nothing.

## What's next

Sketches, not promises: the order and scope change, no dates. Shipped — in [Releases](https://github.com/vladis77177/cachepixel-calendar/releases), the next wave's milestone — in [Milestones](https://github.com/vladis77177/cachepixel-calendar/milestones).

- **Themes.** Done: built-in theme cards, "Forest Night", pack import and contrast checking.
- **Your own theme.** Done: up to six saved in the app plus the template `themes/template.json`, the AI prompt in `docs/theme-prompt.md`, and `npm run theme:check`; official sets with their own decor stay with the project.
- **1.0 preparation.** A run on real devices, time zones, the 2028 sign, docs reconciled with the code.

## Licences

The code is open under the MIT licence — you may use, modify and redistribute it, including commercially, as long as the licence text is kept. Full text: `LICENSE`.

Fonts (Ark Pixel 10px, Pixelify Sans, Nunito, Tiny5) — SIL Open Font License 1.1, texts sit next to the font files. Capacitor packages — MIT. Summary: `THIRD-PARTY-NOTICES.md`.

The project is not affiliated with Mojang or Microsoft; "Minecraft" is a trademark of Mojang Synergies AB. Stylistic references do not claim any official relation to the game: NOT AN OFFICIAL MINECRAFT PRODUCT.

## Limitations

- Two-way sync with Google Calendar is unavailable without OAuth and a server; use `.ics` and the event buttons.
- A monthly series starting on the 29th–31st lands on the last day of short months (the 31st in April → April 30). That is calendar behaviour; if you need the exact same day, pick the 1st–28th.
- The system widget shows data saved by the app. Tapping a plain task marks it done; marks merge on the next app launch. Tapping a series row opens the app: a series check is a repeat-rule exception and has to be done by JS.
- In the APK, external Google links may open inside the WebView; if needed, add the `@capacitor/browser` plugin.
- Reminders in the APK need the notification permission (Android 13+) and exact alarms (Android 12+). If the system denied exact alarms, a notification may arrive slightly shifted. Series get 60 days ahead plus the nearest occurrence.
- A reminder arrives once: with "Remind earlier" on, there is no second notification exactly on time. "Done" from such a notification marks the task ahead of time.
- The morning digest is assembled when scheduling. If the app has not been opened for a week, the text lists tasks as of the last launch; opening the app refreshes the schedule and text.
- Sync works only within one local network: the PC must be on and the server running. There is no server auto-discovery; the address is entered by hand. The APK allows HTTP, but only to an address you typed yourself; the server does not do HTTPS.
- From an HTTPS page (e.g. the GitHub Pages demo) the browser blocks a request to `http://192.168.x.x` as mixed content — a browser rule, not an app setting. Sync is available in the APK and when the app is opened at the local `http://localhost`.
- Android auto-backup is off, so data does not move to a new phone by itself: export JSON or connect to the sync server.
- The sync connection code is stored in the app storage as plain text (like most local settings) — it is an access code to your home-network server, not an account password.
- The sync server listens on all of the PC's network interfaces (otherwise the phone won't see it) — that is a home network, not the internet. After ten failed code attempts an address is blocked for a minute.

## Files

- `index.html` — calendar and dialog markup.
- `styles.css` — pixel design and responsiveness.
- `app.mobile.css` — interface profiles: mobile mode, density, animations, decor.
- `app.js` — calendar, tasks, repeats, search, settings, export.
- `core.js` — shared domain: date work, repeat rules, declensions, natural-input parsing.
- `sign.js` — the calendar sign ("a garden bed with a calendar") and pixel digits 1–31: a single graphics source for the favicon and APK icons (the header has its own static logo from `tools/build-sign.js`).
- `widget.html`, `widget.css`, `widget-night.css`, `widget.js` — the mini "Today" widget (day and night).
- `sync.js` — schema migration and state merging.
- `update.js` — version comparison for the update banner.
- `notifications.js` — reminders via Capacitor Local Notifications.
- `sync-server/server.js` — home sync server and static hosting.
- `tests/` — tests for merging, the server, reminders, stats, the domain and natural input (`npm test`).
- `tools/smoke.js` — a 108-check live-Chrome run (`npm run smoke`).
- `.github/ISSUE_TEMPLATE/` — "Bug" and "Idea" issue forms (opened by the buttons in settings).
- `PRIVACY.md` — the privacy policy as a separate document (for stores and reviews).
- `manifest.webmanifest` — PWA parameters.
- `sw.js` — service worker and offline cache.
- `assets/fonts/` — local fonts Ark Pixel 10px, Pixelify Sans, Nunito and Tiny5 with OFL licence texts.
- `i18n.js`, `i18n/` — localisation: the runtime and dictionaries (Russian generated from the text inventory, English alongside).
- `theme.js`, `themes/` — themes: token whitelist, validator, contrast check, official packs and the `themes/builtin.js` build; template at `themes/template.json`.
- `docs/theme-prompt.md` — how to build your own theme (including with an AI); `tools/theme-check.js` — pack check from the command line.
- `tools/i18n/` — text-inventory tooling: `scan.py` collects every human-facing string, `keys.py` issues keys, `guard.js` shows extraction progress.
- `tools/fontlab/` — font-wave tooling: fetching candidates, checking Cyrillic against the file, subsetting, shooting the interface and measuring the grid.
- `assets/icons/` — PWA icons (generated).
- `tools/make-icons.js` — a dependency-free PNG icon generator.
- `tools/build-web.js` — builds the `www` folder for Capacitor.
- `tools/patch-android.js` — adds the native widget, icons and splash screens.
- `native/android/` — sources of the native widget and bridge.
- `capacitor.config.json`, `package.json` — Android app settings.
- `.github/workflows/android.yml` — cloud APK build and release publishing by tag.
