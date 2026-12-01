# Changelog

## Unreleased

### Added — Liquid Glass

- A floating glass **sidebar**, glass toolbar controls, menus, dialogs and notices, with capsule buttons. Pages and code stay solid. On macOS 26 the system’s Liquid Glass shows behind the window (older macOS uses its sidebar material); on the web it is drawn by the page.
- **Settings › Appearance › Liquid Glass** turns it off. It also stays solid with the High Contrast theme, or when the system asks for less transparency or more contrast.
- A layered **Liquid Glass app icon** for macOS 26 (`icons/AppIcon.icon`, compiled by `scripts/build-icon.py` into `icons/Assets.car`); older systems keep the previous icon.
- The macOS window is see-through, which uses Tauri’s macOS private API, so that build is not suitable for the Mac App Store.

### Changed — Score Calculator and timer sounds

- **Score Calculator** redrawn: a blue and a red pyramid with a step button beside each level and its Floor Goal, the two L4 Goals under them, a large score and each colour’s points. The artwork is our own.
- **Teamwork and Skills**: Skills has its own sheets for Driving and Autonomous Coding with their combined score. Limits follow the colour rules: 38 bean bags in Teamwork (16 blue, 16 red, 6 yellow) and 29 in Skills (12, 12, 5, from the rule RSC3 field layout); a colour can only exceed its own bags by using yellow ones.
- **Practice Timer sounds**: the start is now a bugle “charge” call and the end a buzzer, recreated from the notes, timing and main frequencies of the VEX IQ field sounds (not the official recordings); new bell and horn cues for the driver switch and last ten seconds; buttons to hear each one; pausing or resetting stops a sound.
- Fixed: the Practice Timer shrank into a small pill and its contents spilled across the page during the driver switch.

### Added — Live predictions, Score Calculator, Practice Timer

- **Live predictions**: a live event checks for new results every minute, only while the window is visible, and catches up as soon as it is shown again or the network returns, with a countdown to the next check. It asks only for that event's lists. The Predictions tab shows how many qualification matches are counted and the latest one, and after new results arrive, a **Change** column shows places climbed or lost and points gained.
- **Score Calculator** (Compete › Practice): Level Up points per goal (L4 16, L3 12, L2 6, L1 3, Floor 1, from Game Manual 2.1), large step buttons, typed counts, and limits of 38 bean bags and 6 yellow (L4). Redrawn since; see above.
- **Practice Timer** (Compete › Practice): a 60-second match clock with a 3-2-1 count in, generated sound cues, the Teamwork driver-switch window (0:35 to 0:25), last-ten-seconds warning, full screen, and Space / R keys.
- **Team pages**: the trophy on each event now says the team’s **finals placing** (e.g. “Finals 5th”) instead of the number of awards, which stay in the Awards tab.
- Fixed: a match that had only just started counted as a score of zero in predictions and averages; live updates stopped (or never started) when the device’s time zone put “today” on another date; a failed refresh replaced the page with an error; date ranges read “9–Oct 10” in American English.

### Added — Easter eggs

- Three small surprises that never touch projects or settings: the Konami code (↑ ↑ ↓ ↓ ← → ← → B A, ignored while typing) drops a **bean bag shower**; clicking the version number in Settings seven times, or typing `beep` in the command palette, sends a **little pixel-art robot** driving across the window; and `spin` does a **spin turn** (`beanbag` starts the shower from the palette). With less motion asked for, only a short message appears.

### Added — Seasonal themes (Christmas, Halloween, Valentine’s, Spring); removed Simulate

- **Seasonal themes**, each offered only in its month: **Valentine’s** (February; rose pink on warm white), **Spring** (April; leaf green and blossom pink), **Halloween** (October; pumpkin orange on night purple) and **Christmas** (December; bright evergreen, holly red and gold, with a string of twinkling lights along the top). Each brings a light layer of falling flakes: snow, blossom petals, specks of pink, or embers drifting up (none when less motion is asked for). A new **Seasonal themes** setting, on by default, switches to the month's theme by itself; choosing another theme during a season skips just that season, and between seasons your chosen theme comes back. Importing or building a theme during a season also counts as choosing it. All four meet the same contrast rules as the other built-in themes.
- **Removed**: the Simulate workspace (the Level Up simulator), with three.js and Rapier; the security policy no longer allows WebAssembly.

### Added — Dropped scores, Agenda, organizations, motion; fixed team counts

- **Fewer rate-limit problems**: (1) the proxy now keeps a week-long backup copy of every answer and sends it, marked as old, when VEX Events says "too many requests" or is down, instead of an error; (2) the app keeps the last good answer for each request and shows it when VEX Events limits it, with a short notice ("VEX Events is busy…") at most every two minutes; (3) data of an event that ended more than a day and a half ago is kept for six hours rather than a minute, so reopening finished events costs no requests. The proxy change takes effect when the Worker is deployed again.
- **Dark horses** under the Likely top 3 on the Predictions tab: teams outside the top three by average score that look stronger once partners are accounted for and still have a real (8% or more) chance of finishing in the top three. A team only counts if its partners were weaker than the field's average, or it has played fewer than four matches; a team lifted by strong partners is not listed. Each row says its place by average and by strength and why. It uses the same estimates and replays as the Likely top 3, so it is as uncertain as they are early in an event.
- **New logo and a real Mac app**: the app icon is a "Q" whose ring is cut by parallel slices that point at its tail (cyan to blue, blue to violet, then orange to gold for the piece that grows into the tail), on a dark navy squircle with the continuous corner curve and soft depth that macOS icons have. It reads as the Q of IQ, as a wheel and as a magnifier for scouting, and stays legible down to favicon size. It is used for the Mac app, the dock, the installer and the browser tab. `pnpm build:desktop` builds `VEX IQ Studio.app` and a `.dmg` installer (macOS 11 or later) under `apps/desktop/src-tauri/target/release/bundle/`. The build is not code-signed, so another Mac will warn before opening it.
- **Fixed: the Mac app's Blocks editor and template pictures.** In the Mac app the Blocks editor was broken (no "when started" block, an unstyled toolbox) and the Blocks template pictures showed black text and fields. The app's security policy was blocking the styles Blockly adds to the page; `tauri.conf.json` now lets those styles through (`dangerousDisableAssetCspModification` for `style-src`, which keeps the existing `'unsafe-inline'` working). The template pictures also carry their own colours and size as SVG attributes instead of relying on page-wide styles. Checked in the built Mac app.
- **Rules** page in Compete (Explore → Rules), organised in tabs: an at-a-glance strip, **Overview** (a match in four steps), **Ranking** (a timeline from qualification to Teamwork Champions, how finals alliances pair by rank, and a small dropped-scores calculator), **Skills**, **Glossary**, and **Official rules** (links to the Game Manual, its version table and the official Q&A, plus a reading order). Everything is short and in our own words. Point values, size limits, penalties, pictures and wording from the Game Manual are deliberately not copied: its copyright notice does not allow copies, and VEX updates it during the season. Added `link.vex.com` to the links the app may open.
- **Removed the rating card from team pages** (the points added, range and out-of-5 stars). The same estimates still power Predictions, Likely top 3, Dark horses and Compare.
- **Likely champions** (replaces Likely top 3) on the Predictions tab: the finals alliances most likely to win the Teamwork Champions title, with each one's chance to win and to be paired. Finals alliances come from the qualification ranking (1st with 2nd, 3rd with 4th, and so on) and the best alliance wins, so the forecast replays the rest of the event 2,000 times: unplayed qualification matches get scores from each team's estimated level, teams are ranked with their lowest scores dropped, the top teams are paired by rank (5 alliances assumed until the event schedules its finals), and the alliances' finals scores are drawn. Once finals are on the schedule those alliances are used as they are, and finals already played keep their real scores. Checked on 37 finished 2026-27 events with the last quarter of qualification hidden: the real champion alliance was the top pick 57% of the time and among the top three 70%, and at least one champion was on those three alliances 89% of the time (the old three-strongest-teams method managed 86%, and 68% for both champions where the new one gets 76%). Chances are tempered on purpose: they are pulled toward an even split by 12% when qualification is over, up to 50% when none of it is played, and not at all once every finals score is in, and a pairing is only called settled when qualification has ended, so a figure only gets extreme when little is left to play and the outcome is nearly decided. In those tests the tempered chances ran slightly lower than what happened.
- **Predictions before an event starts.** With no match played yet, an event's Predictions tab shows **Teams to watch**: the six teams most likely to be on the winning alliance, worked out from season skills scores (the event is replayed 2,000 times with random partners, 6 qualification matches each). Across 32 finished 2026-27 events with every match hidden, at least one champion was among those six in 88% of them (about 35% by chance) and both in 47%; skills are a rough guide, so it cannot name the winning pair. Teams with no season skills score (or a score of zero) are left out of this forecast, since nothing is known about them. The Rankings tab shows an **Expected order** (registered teams by season skills, clearly marked not official) until results come in. Once matches are scheduled or played the forecast switches to Likely champions.
- Chances never read as certain: they show as ">99%" or "<1%" at the ends, and a pair whose finals place is settled says "paired".
- **Blocks template pictures** are now drawn by the editor's own Blockly renderer, so they look exactly like the coding screen. **Deleting a project** now shrinks and fades the tile with a red outline, and the tiles after it slide into the gap (Reduce Motion skips it). Fixed the match names overlapping the partner text in the Rankings dropdown.
- **Matches played, and the dropped scores, in the event Rankings**: each qualification row has a **Matches** column (played, and how many are dropped) that opens to list that team's matches with partner and score, the dropped ones struck through, plus played / dropped / counted and the average with and without the dropped scores. (It is not on the team page, to keep that page lighter.) The rule: VEX IQ drops a team's lowest score for every four qualification matches played (the RECF knowledge base says so, and it was checked against the VEX Events rankings of nine events: a team with 4–7 matches had one score left out of its total, one with 8 had two). If VEX Events lists a different total than the one worked out, the row says so.
- **Agenda** tab on every event, with two parts. **Event agenda**: the organizers' own agenda (arrival, inspection, lunch, awards) is written on the event's VEX Events page and is not part of the data VEX Events shares with apps, and that site refuses automated requests, so the tab has a button that opens it there, and a box to paste the agenda into (kept on this device, shown with the times in a column; times like `4:50 pm`, `8:30 : Open` and `08:30~09:10` are recognised). **Match schedule** and **Team schedule**: the first and last scheduled match of each day and round, worked out from the matches; and a team's own day (your pinned teams first) with time, field, partner, score or expected score, a Next match card with "in 25 min", and matches played. Times are in your time zone.
- **Organization pages**: a school or club name (team page, World Skills, event teams) opens a page with its location and its teams with their skills scores. VEX Events has no organization pages, so this uses the season's skills lists; teams without a skills score are not listed.
- **Fixed: team counts.** "Better than 100% of the 86 teams it met" counted a team once for every event both attended. Each team now counts once; a team met at two events counts as beaten in proportion to how many of those events this team out-rated it. (Find Teams and World Skills were checked: their lists have no repeated teams.)
- **Motion**: the sidebar now slides shut and open (including the floating one on narrow windows), deleted projects fade out of Home and the sidebar before they go, and closed dialogs and dismissed messages fade out. All of it respects Reduce Motion.
- **Blocks**: the generated Python wraps long lines instead of running off the panel, the panel is a little wider, and blocks start larger and easier to read.

### Added — Pinyin for Chinese names (optional), pictures for Blocks and Flow examples, a new Devices tab

- **Settings → Compete → Show Pinyin for Chinese names** (off by default). When on, Chinese team, school and event names show their Pinyin after them (`长沙 …` becomes `长沙 Chang Sha …`) in team pages, Find Teams, rankings, World Skills, Compare and event pages. It is how a name sounds, not a translation of what it means; a real translation needs an online service, which would send names off the device, so none is used. It runs offline using the MIT-licensed `pinyin-pro`, loaded only when the setting is on and a Chinese name is on screen. It copes with characters that are read differently in different words.
- **Home examples**: Blocks and Flow examples now show a picture of the blocks (notches, number pills and menu arrows like the editor) or the flow chart, drawn from the example itself, instead of Python. The examples are grouped as Python, Blocks and Flow chart, and **New Flow Project** has its own card. (Your existing projects' tiles still show their Python.)
- **Devices tab**, for Blocks and Flow: a map of the 12 Smart Ports, one card per device (icon, name, port) that opens to edit, port menus that show which ports are taken, and icon buttons to add a device. The tab labels no longer wrap.
- The Find Teams search hint now uses an example team that does not exist (99999Z).

### Added — Flow Studio (a third way to program)

- **Flow files (`.flow`)**: build a program as a chart of steps. Add steps from the palette (click, or drag onto the canvas), type values straight into them, and connect each step's exit to the next step by dragging. Start, End, Repeat, Forever, If, Wait until, Wait, Drive, Turn, Drive speed, Stop driving, Spin motor, Print on Brain, Clear screen and Touch LED colour. The Python appears beside it as you work, and Copy Program works as in Blocks.
- **Reads like code**: a step runs, then the step its "then" exit points to. Repeat and Forever run the steps from "each time". An If runs "yes" or "no", and the two paths carry on together where they meet. A connection back to an earlier step is reported ("use a Repeat or Forever step") instead of making a loop that is not one. Steps not reachable from Start, extra Starts, empty loops and missing devices are reported on the step and in Problems.
- **No mouse needed for connections**: the **Steps** tab lists every step with a menu for each exit. The canvas supports Tab to move between steps, arrow keys to move one, Delete to remove it, zoom and a minimap. Undo and Redo, Save (which now includes an edit made a moment earlier) and Fit work as in Blocks.
- Files from outside are never trusted: values are checked against each step's choices and limits before they reach the Python, the same rule Blocks follows. Built with the MIT-licensed `@xyflow/react`, loaded only when a flow opens (about 200 kB of script and 15 kB of CSS, on top of the initial load of 414 kB, 124 kB compressed).
- New project templates: **Flow: empty** and **Flow: drive a square**.
- **Project format 3** adds the `flow` file kind. Older copies of the app say a project is from a newer version instead of opening it. Existing projects upgrade silently.

### Added — Open VEXcode IQ Python projects

- **Import** now also opens a VEXcode IQ Python project (`.iqpython`): the program becomes `src/main.py` in a new project named after the file. The format is not published by VEX, so it was measured on 14 real VEXcode IQ 4.62 and 4.68 files: a `.iqpython` is one JSON object whose `textContent` is the whole Python program (including VEXcode's generated device setup). Only that text is used.
- A `.iqblocks` file is refused with an explanation. It is JSON holding Blockly XML with 57 different `iq_…` block types in the files measured, which are not the blocks of this app; converting them would mean guessing. `.iqcpp` (C++) and VEX IQ 1st generation projects are refused too.
- **Export to VEXcode is still not built.** Opening the file in VEXcode IQ to confirm what it accepts is needed first, and it would also need the device list (`robotConfig`) to be written correctly.

### Added — AI Vision Sensor, and completions after a call

- The **AI Vision Sensor** is in the language help: `AiVision(Ports.PORT1, AiVision.ALL_AIOBJS)`, `take_snapshot(...)` and `installed()`, with the two signature constants, checked and completed like the other devices. Taken from the official IQ (2nd gen) page. That page's usage line says `Vision(port, sigs)` while its examples and heading say `AiVision`; the examples are followed. The AI classification names (BLUE_BALL and so on) appear on the page only in tables with no code showing how to use them, so they are not added.
- **Return types**: the language help now follows what a call returns where the reference says. After `objects = ai_vision_1.take_snapshot(AiVision.ALL_AIOBJS)`, then `objects[0].`, `first = objects[0]`, or `for obj in objects:`, completions, hover and checks know the object's ten properties (`width`, `centerX`, `score`, …), and a misspelling such as `objects[0].widht` gets "Did you mean width?". `sorted(...)` of such a call keeps its type. The reference does not name the returned object's class, so the name `AiVisionObject` is this app's own and never counts as a defined name in your program.

### Added — Blocks from the keyboard

- Blockly 13's keyboard navigation turned out to work in the editor already, with the focus ring and block descriptions for screen readers. It was tested end to end instead of assumed: Tab reaches the blocks, arrow keys move between blocks and fields, **T** opens the categories, **Enter** takes a block and drops it, **W** returns to the workspace, **D** copies, **X** pulls a block out of its stack, **Delete** removes it.
- A **Keyboard shortcuts** button in the Blocks toolbar lists these keys (Esc closes it). Only keys that were tried in the editor are listed.
- Fixed: pressing Save (or Copy Program) within a quarter second of an edit in Blocks could save the file without that edit. The open editor now hands over its pending edit first.

### Added — Theme editor

- **Edit colours…** (Settings → Appearance) opens an editor for every colour of the current theme: the interface (background, panels, text, accent, status colours) and the code editor (including each kind of syntax). Each colour has a picker and a text box (hex, `rgb()` or `hsl()`); an invalid value is marked and never applied.
- **The whole app is the live preview**: changes show immediately in Settings, the editor and Blocks. Nothing is kept until you save; Cancel, or leaving the page, restores your saved theme.
- A **Readability** strip checks the pairs that matter (text on the window and panels, secondary text, text on accent buttons, errors, code text, comments, keywords, strings) against the WCAG 4.5:1 level and flags weak ones. It warns; it does not stop you saving.
- A built-in theme is saved as a new theme (up to 12 custom themes, with import and export). An imported or custom theme can be updated in place or saved as a copy. Per-colour reset and Reset colours.
- Fixed: updating an imported theme in place was not re-applied until a restart.

### Added — General Python checks

- **Misspelled names**: a name that is not defined but is one slip from a name that is (`brian` → `brain`, `drivtrain` → `drivetrain`, `rnage` → `range`) is underlined with "Did you mean …?" and a one-click fix. Names nothing resembles are left alone, because `from vex import *` brings in names the tool does not know.
- **Unused variables** inside functions are shown faded ("set but never used").
- **Changing a program variable inside a function without `global`** (`count += 1` in a handler stops with an error in Python) is flagged, and the fix adds `global count` (or `nonlocal` for an outer function's variable) as the first line.
- **Handler called instead of passed**: `bumper_1.pressed(on_press())` runs `on_press` right now instead of when pressed; the fix removes the parentheses.
- **Your own functions**: wrong number of arguments (only when the function has plain parameters and the call uses plain arguments), code after `return`/`break`/`continue`/`raise`, and a function defined twice.
- The checks understand Python's scoping (parameters, loops, `with`/`except … as`, imports, comprehensions, lambdas, classes, `global`/`nonlocal`) and are skipped while the file has syntax errors. A test runs them over ordinary working programs and every built-in template to keep false alarms at zero.

### Added — Event blocks in Blocks Studio

- **Four new Events blocks**: when a Bumper is pressed/released, when a Touch LED is pressed/released, when a controller button is pressed/released, and when a controller joystick axis changes. Each one becomes a function that is registered with the call the official reference shows, e.g. `bumper_1.pressed(on_bumper_1_pressed)`, printed before the main program. Handlers can change variables (declared `global` for you). The controller is created automatically when a block needs it.
- Only one block handles each event; a second one for the same event is skipped with a warning, the same way a second "when started" is.
- **Safer files**: every fixed dropdown in a blocks file is now checked against its block's choices, so a damaged or hand-edited `.blocks` file can no longer put arbitrary text into the generated Python.

### Added — Team rating, themes you can import, snippets

- **Team rating: points added.** Each team page shows how many points the team adds to a TeamWork match, with a likely range, its place at each event, and a "better than N% of teams it met" figure. Every event is modelled on its own with the same method as match predictions (starting from season skills, so strong or weak partners are accounted for), then events are combined: more matches and steadier scores count more, and recent events count more because robots improve. Compare Teams has a Points added row. Backtest on 299 matches at 8 events (ratings built only from each team's earlier events): average miss 31.2 points, against 34.3 without the skills starting point, 39.3 for a team's past average score and 32.2 for a skills-only line. As a ranking it agreed less with how teams actually scored (0.67) than raw season skills (0.80); the skills lists were today's snapshot, which favours skills. Small sample (only 90 of 232 teams had an earlier event), so treat the rating as a guide, not a verdict.
- **Import and export themes** (Settings → Appearance). Export any theme as a `.json` file; import one to keep it (up to 12). Imported files are validated: only plain colours are accepted, so a theme file cannot carry anything else. A theme whose id matches an existing one gets a new id instead of replacing it. Imported themes appear in the View menu and survive restarts.
- **Snippets** in the code editor, offered where a statement can start: `while True` with a wait, `for` loop, function, Bumper / Touch LED / controller button / joystick handlers, and a Thread. Snippets only use calls the official reference lists; a test checks each one.

### Added — Find Teams, qualifications, team pages

- **Find Teams** (Explore): search by team number, name, school or city, filtered by grade and country, with a card per team (avatar, school, place, skills score and world rank). VEX Events can only look teams up by exact number, so names come from the season's world skills lists, i.e. teams with a skills score; any other team opens by its exact number.
- **Qualifications**: award cards say what they qualify for, as VEX Events lists it, either a level (National Championship, Event Region Championship, …) or a specific event, which opens with a click. Team pages show a "Qualified this season" banner. Spots passed down when a winner had already qualified are not in VEX Events' data and are not shown.
- **Team avatar**: the team name's initials on a calm colour that is fixed for each team, replacing the number badge. Also used in Find Teams.
- **Skills tab** on team pages: season bests for driver, autonomous coding and combined, then one card per event with a driver/autonomous split bar, each score's rank at the event and number of tries. Long event names wrap instead of pushing columns off screen.

### Added — Motion and polish

- **Smooth transitions**: switching workspaces, opening another Compete page and changing tabs slide the new view in; the sidebar's workspace section follows. Tab and option controls have a highlight that slides to the selected item. Skills bars grow from the baseline and the TeamWork line draws itself. Only opacity and transform animate, and the Motion setting (or the system's Reduce Motion) turns it all off.
- **New team badge**: number and letter laid out separately, sized to fit, with an even-lightness colour per team and a faint field-tile pattern.

### Fixed — Compete layout

- Skills bars no longer show a dark seam between driver and autonomous coding.
- Long date ranges in event lists ("Oct 21, 2026 – Dec 2, 2026") break after the dash instead of running into the event name.

### Changed — Better match predictions

- **Predictions start from season skills.** Each team's contribution starts from what its season skills score suggests (a straight-line fit of match score against the pair's combined skills, learnt from the event's own matches) and every match it plays moves it towards its real results. Without enough skills data, estimates for teams with few matches stay near average instead of swinging on one result. Teams that have not played yet can now be predicted from skills.
- Backtested on 25 recent events (1,915 matches, each predicted only from earlier matches): average miss 16.7 points, against 21.5 for the previous least-squares contribution and 29.2 for guessing the event average. The skills lists used in the backtest were a current snapshot, so this is slightly optimistic. The Predictions tab says which method it used.

### Added — Themes and team names

- **Six more themes**: Midnight (near-black, neutral), Graphite, Ocean, Forest, Dusk and Paper (light). Every theme passes the same contrast checks as the originals and colours the code editor, Blocks and the app.
- **Team names in event tables**: Rankings, Skills, Predictions and Excellence show each team's name under its number; the rankings CSV has a Name column.

### Fixed — Refresh through the proxy

- The proxy told browsers to keep answers for up to a minute, so Refresh could replay the browser's copy instead of asking again. Browsers are now told not to store answers (`Cache-Control: no-store`); the shared copy at Cloudflare keeps its TTL.

### Changed — VEX Events proxy and reliable reloads

- **Cloudflare Worker proxy** (`workers/vex-events-proxy`) replaces the key built into the apps. Compete works without a key of your own; the key stays a Cloudflare secret, only Compete's read-only requests and VEX IQ Studio's own origins are allowed, and answers are cached so many users cost few requests. A personal key in Settings still goes straight to VEX Events. Deploy steps are in the Worker's README.
- **Reloading keeps your place.** Compete pages and tabs are now in the address (e.g. `#/compete/event/64654/excellence`), so a reload, Back and Forward return to the same page and tab.
- **Refresh shows what it is doing**: the icon spins while it fetches, then the event page says when the data was updated.

### Added — Excellence eligibility and a clearer Compete

- **Excellence tab** on every event: which teams meet the on-field requirements for the Excellence Award (top 40% in qualification rankings, Robot Skills rankings and Autonomous Coding Skills rankings with a score above zero), counted per grade when the event gives separate Elementary and Middle School Excellence Awards. Each team shows its three places with pass/fail marks and what keeps it out; actual winners are marked. The percentage can be changed, and the page says the rule comes from the 2025–26 REC Foundation Guide to Judging because the 2026–27 guide could not be checked. On two real events every Excellence winner met the rule.
- **Event header** with a Today / Upcoming / Finished status, level, and tiles for teams, matches played, high and average score, and top skills.
- **Team header** with a team badge, and **season charts**: TeamWork scores over the season (with the average and trend) and best skills per event split into driver and autonomous coding, each with hover details. Chart colours pass colour-blind checks in both themes.
- **Sortable tables** for rankings, skills, world skills and Excellence, with medals for the top three.

### Added — Compete features

- **Works out of the box**: a shared VEX Events key can be built into the apps from `.env.local` (`VITE_VEX_EVENTS_SHARED_KEY`, see `.env.example`). A personal key in Settings replaces it. The shared key is readable by anyone using a build and every user shares its request limit; rate-limited requests are retried, and slow-changing data is cached longer.
- **Match predictions**: each team's estimated contribution to TeamWork scores (least squares over the event's played matches), expected scores for upcoming matches, and an honest accuracy check that predicts every played match without its own result and compares it with guessing the event average. On two real events the estimate was off by about 31 points against 48 for the average.
- **Next up for my teams** on an event page, with time, field, partner and expected score; **Live** auto-refresh every minute on event days.
- **World Skills** standings for middle and elementary school, with search, region filter, your teams' world ranks, and a world rank on each team page.
- **Find Events**: next 7 or 30 days, last 30 days or the whole season, filtered by level, region and name.
- **Compare Teams**: up to four teams side by side (skills, world rank, TeamWork average and high, awards, your rating), with the best value in each row marked.
- **Scouting notes**: four star ratings, quick tags and free notes per team, saved on the device, shown in event team lists and Compare.
- **CSV export** of rankings, matches, skills, contributions, events, world skills, and an event's teams with your scouting notes.

### Added — Compete (VEX Events)

- **Compete workspace**, approved ahead of the rest of Tier 2. Look up a VEX IQ team by number or an event by its code (e.g. RE-VIQRC-26-4654) using the VEX Events API (formerly RobotEvents, now at events.vex.com).
  - **Team page**: events with rank and awards, TeamWork matches with partners and scores, best skills per event, awards, and season totals. Any season can be chosen.
  - **Event page**: qualification and finals rankings, all matches (your teams first), skills standings, registered teams and awards, with Refresh for live events and a link to the event on VEX Events.
  - **My Teams**: pin teams to list them in the sidebar, highlight them in every table, and see their upcoming events.
- **VEX Events key in Settings**: tested before it is saved, stored only on this device, sent only to events.vex.com, and never included in projects or exports.
- `packages/vex-events`: the typed API client and skills/match helpers, tested against mocked responses and checked against the live API.

### Changed

- The web sidebar no longer shows the small logo, matching the desktop app.
- Home is the full project library, so the separate All Projects item is gone; only one sidebar item is marked at a time.

### Added — menus and Home

- **Menu bar** (File, Edit, View, Program, Help) in the toolbar, with shortcuts shown and items that do not apply turned off. Edit and View reach the open editor: Undo, Redo, Find, Replace, Toggle Comment for code; Tidy Up, zoom and Fit for blocks. Themes, minimap and word wrap can be switched from View.
- **Right-click menus** on project tiles, recent projects, files and tabs. New file actions: Duplicate, Set as Entry File, Copy Path. New tab actions: Close Others, Close All.
- **Home**: a Continue card for the project you were last working on, New Python Project / New Blocks Project / Import cards, a Recent list in the sidebar, a favourite star on each tile, and a name filter. New projects start with a suggested name.
- **Blocks Studio toolbar**: Undo, Redo, zoom, Fit, Tidy Up, a problems pill, and a button that hides the Python/Devices/Problems panel. Block categories are shown as a list with colour dots.

### Fixed

- Blocks disappeared after going to Home and back in development builds (React mounted the editor twice and the second workspace was never filled).
- A block edit made less than a quarter of a second before leaving the editor was lost.
- App menus opened behind Blockly's category list.
- Blockly requested sound files the app did not ship, which logged decoding errors.
- Deleting the entry file is now disabled in its menu instead of failing afterwards.

### Added — Blocks Studio (v0.3)

- **Blocks Studio**: a Blockly editor for `.blocks` files, loaded only when one is opened. Drivetrain, Motors, Looks, Events, Control, Sensing, Operators, Variables and My Blocks (functions) categories; every VEX block maps to a call in the official reference.
- **Live Python**: a side panel shows the Python the blocks make, updated as you edit. Copy Program and Export as .py send that Python to VEXcode IQ.
- **Devices panel**: choose what is plugged into each of the 12 Smart Ports (drivetrain, motors, bumper, Touch LED, distance and optical sensors). Device dropdowns in blocks follow it, and renaming a device updates its blocks.
- **Problems on blocks**: missing inputs, missing devices, blocks not connected to "when started" and `break` outside a loop show as warnings on the block and in a Problems list that jumps to the block.
- **VEX IR** (`packages/vex-ir`): the program representation and Python generator Blocks uses, and Mission Builder will use later. **Blocks engine** (`packages/blocks-engine`): block definitions, toolbox, blocks file format and blocks-to-IR conversion, all testable without a browser.
- Templates: Blocks: empty, Blocks: drive a square. Home tiles of blocks projects show their Python and a Blocks badge.
- Project format version 2 (adds the `blocks` file kind). Version 1 projects upgrade automatically when opened.

### Changed

- **Redesigned interface.** One sidebar with workspace destinations and a contextual section replaces the icon rail. The toolbar is translucent and, in the macOS desktop app, holds the window controls. Settings use grouped rows with segmented controls and switches. New Studio Dark and Studio Light palettes, Lucide icons, Apple-style press feedback and motion that respects reduced-motion, reduced-transparency and increased-contrast settings.
- **Home is a project library.** Projects and templates are shown as tiles with the first lines of their code. Project actions moved into a menu on each tile. A Favorites view is in the sidebar.
- **The interface scales with the Text size setting**, which now defaults to 13 px.

### Added

- **Monaco code editor** (the editor in VS Code), loaded only when a file is opened: Python highlighting, line numbers, find and replace, folding, multi-cursor, minimap, sticky scroll and bracket matching.
- **VEX IQ language support** built from the whole official Python reference (about 200 methods and constructors across the Brain, screen, battery, timer, SD card, drivetrain, motors and motor groups, pneumatics, every 2nd-gen sensor, controller, events, colours and threads):
  - Completions that know each variable's device type from its constructor (`arm = Motor(Ports.PORT10)` then `arm.`), follow properties (`brain.screen.`), and offer the allowed values for the argument being typed (`drive_for(` → `FORWARD`, `REVERSE`).
  - Signature help while typing arguments, and hover cards with the signature, allowed values and a link to the official page.
  - Live checks: Python syntax errors, unknown methods with "Did you mean" suggestions, missing or extra arguments, unknown keyword arguments, and constants that do not belong to a parameter. One-click quick fixes for typos and the missing import.
- **Complete-program templates**: every template now creates its own devices (`from vex import *`, `brain = Brain()`, motors and sensors), so it runs as pasted. New Bumper Switch template.
- **Copy Program** (⌘⇧C / Ctrl+Shift+C), **Export as .py**, and a short guide to running a program with VEXcode IQ.
- A problems count in the editor's status bar; click it (or press F8) to jump to the next problem.
- Editor tabs, a file tree grouped by folder, and a status bar.
- Settings: Show minimap.
- Desktop smoke test checks that the interface and the editor load in the system web view.

## 0.1.0 — Application Foundation (2026-11-10)

First milestone. Not yet published.

### Added

- Monorepo with a shared application used by a web host and a Tauri 2 desktop host.
- Workspace shell: workspace rail, context sidebar (resizable, collapsible), breadcrumb bar, command palette, toasts and dialogs.
- Home workspace: quick actions, favourites, recent projects with filter.
- Project management: create from three templates, open, rename, duplicate, delete with confirmation, import and export as a `.viqproj` file.
- Develop workspace: project file explorer, plain-text editor, save, project settings (indent size, entry file).
- Draft recovery: unsaved edits are stored separately and offered for restore when the project is next opened.
- Settings: three built-in themes, interface density, font sizes, line height, word wrap, reduced motion.
- Versioned, validated formats for projects, project bundles, themes and settings.
- Storage: IndexedDB on the web; plain folders in `Documents/VEX IQ Studio/Projects` on desktop, written atomically.
- Tests: 110 unit and integration tests, 7 end-to-end tests, and an 11-step desktop smoke test.
- Bundle size report and web benchmark scripts.

### Known limitations

See [docs/development/known-limitations.md](docs/development/known-limitations.md).
