# Pats Hyrox App — Training Tracker

A single-page, no-build web app for the 2026-27 season. Open it, see
today's session, tick things off. It opens on the right day every time.

| Date | Event | Priority | Goal |
|---|---|---|---|
| 1 Nov 2026 | HYROX Birmingham | done | 1:13:43 |
| 4 Dec 2026 | HYROX London | done | 1:11:21 |
| Sun 24 Jan 2027 | HYROX Manchester | B | 1:09:45-1:10:30 |
| Sat 27 Feb 2027 | METRIX Manchester (pairs) | B | replaces the last HYROX simulation |
| Sun 14 Mar 2027 | HYROX Glasgow | A | sub-1:09 |
| Sat 8 May 2027 | HYROX Kraków, Men's Pro Doubles | B | clean Pro lanes, no penalties |
| Sun 23 May 2027 | Great Manchester Half | A | sub-1:45 (4:58/km) |

Four tabs along the bottom:

- **Plan** - days to the next race, the week, then the day's session one
  exercise at a time, and this week's running against target. The **⋯** button
  (top right) holds day swaps, holiday mode, "I did my own session" and backup.
- **Fuel** - everyday food (rest, training and big days) and the race-week plan
  for each event, scaled to your body weight, with a race-day timeline that fits
  your start time (including gels for the half marathon).
- **Mobility** - warm-up, cool-down and off-day routines with looping demos.
- **Targets** - where the next minutes are, who does what at each station, the weekly distance ramp,
  easy/grey/hard running, planned v done, race calendar, heart rate zones,
  pace targets and the race comparison table.

**Season structure:** 301 days, Mon 3 Aug 2026 to Sun 30 May 2027. The plan
from 28 Dec 2026 was rebuilt on 24 Dec. Every day up to 27 Dec is frozen.

**How the stations are shared:** you start and finish every station and do 60-65%
of it (`SPLITS` in `generate_program.py`). Station relays on your own use the same
turns, with rests the length of Simon's, so the total is a real race time.

## Logging

- **Gym:** one exercise is open at a time. A dimmed weight comes from the plan
  or your last session and is **not saved** until you change it or tap the big
  button. That button finishes the exercise: it saves, ticks and opens the next one.
- **Rest timer:** inside the open exercise. Tap **Set 1 done** (or Lane, Round, Pair)
  after every set and the next rest starts; the dots show how many are left. Rests and
  set counts are read from the plan's wording (`restSecs` and `restPlan` in `js/app.js`).
  At the end it beeps and buzzes; **⋯ → Rest timer sound** turns the sound off. The screen
  stays on between sets. The count is kept outside the training log, so it's never in a
  backup or the Island Hub copy.
- **Runs:** enter distance, time and average heart rate; pace is worked out for
  you. For interval sessions the boxes say whether they mean one rep or the whole run.
- **Simulations:** on the day, "Time this session" gives one button per split.
- **Races:** splits, finish time and penalties (none / what and how long).
- **Past days** open folded up, so a stray tap can't record anything.

## Priorities, breaks and missed sessions

Sessions are labelled Key, Useful or Optional. If you miss some, a note says
what to protect and what to drop. After a week with nothing ticked or logged it
suggests two sessions at about 70%. Holiday days come off the week's km target.

## Weekly running

The "This week's running" card counts, in this order: distances you log
inside a session, ticked sessions with no distance (counted as planned), and
runs you add with **+ Add a run**. Don't add a run you've already logged
inside a session. A run averaging 150 bpm or less counts wholly as easy
minutes; a harder one counts only the Zone 2 minutes you logged. The
easy/grey/hard chart goes by each run's average heart rate (up to 150,
151-165, 166 and over). On a treadmill, log the machine's distance, not the watch's.

## Workouts from your watch

With the phone linked to Island Hub, runs and gym sessions from the watch arrive
here. One that can only be one thing is filed by itself, with Undo: a single run
on a one-run day, within 20% of the planned distance, or a single gym session of
20 minutes or more on a gym day. Anything else waits on a card for you to match.
It only fills empty boxes, so numbers you typed stay. If your typed time or
distance is more than 10% from the watch's, it adds nothing to that entry.

## What's in this folder

```
index.html                  the app shell
css/style.css               all styling
js/pictograms.js            animated exercise icons (SVG + CSS, no external images)
js/pictograms-mobility.js   animated stretch / warm-up icons
js/program-data.js          the 43-week program - plain, editable data
js/routines-data.js         warm-up, cool-down and off-day routines
js/fuel-data.js             everyday and race-week food: targets, meals, race-day timeline, supplements
js/fuel.js                  the Fuel tab
js/mobility.js              the Mobility tab and routine sheet
js/targets.js               the Targets tab, weekly running card and add-a-run sheet
js/coach.js                 Key / Useful / Optional labels
js/sim.js                   simulation timer, rest timer and its sound
js/store.js                 every read, write, backup and restore of saved data
js/hubsync.js               the optional one-way copy to Island Hub
js/app.js                   Plan tab, profiles, dates, ticks, logging, tabs, backup, install
js/timebox.js               minute / second input boxes
sw.js                       service worker - keeps a copy on the phone so it works offline
manifest.webmanifest        name, colours and icons for "install to home screen"
icons/                      app icons
fonts/                      self-hosted fonts (SIL Open Font License, see fonts/LICENSE.txt)
plan_lock.json              fingerprints of every past day, used by the freeze check
stamp.py                    sets the version number on every file
generate_program.py         the script that generated program-data.js (see "Updating the plan")
```

No npm, no build step, no framework. It's plain HTML/CSS/JS, so any static
host works.

## Fuel tab

Set your body weight and the start time for each race once it's announced
(HYROX Manchester's window is 08:00-12:10, Glasgow's 08:00-12:00; check your
half marathon wave). Both are saved to your profile. The race-day timeline changes
with the start time:

- **Before 10:00** — get up 3 h out, smaller breakfast 2.5 h before, and the
  day before has a bigger dinner plus a bedtime carb snack.
- **10:00-12:59** — one pre-race meal 3-4 h before.
- **13:00-16:59** — normal breakfast, then a pre-race lunch 3-4 h before.
- **17:00 or later** — breakfast, a big lunch about 6 h before, then a snack 3 h before.

D-6 to D-3 follow whatever session that day holds (rest day or training),
so swapping days doesn't break the plan.

## Running it locally

Just open `index.html` in a browser — double-click it, or drag it into a tab.
If your browser blocks local scripts from loading (rare, but Chrome
occasionally does under `file://`), run a tiny local server instead from
this folder:

```
python3 -m http.server 8000
```

then visit `http://localhost:8000`.

## Exercise history (what to progress from next time)

Any exercise where "last time" matters gets logging fields matched to what
actually varies for that movement:

- **Weight only** — Back Squat, Pause Squat, RDL, Bulgarian Split Squat, Leg
  Extension, Calf Raise, Bench/Spoto/Incline Press, standalone Weighted
  Pull-up, Cable Row, Lateral Raise, Face Pull
- **Weight + Time** — Sled Push, Sled Pull, Farmers Carry, and the "Weighted
  Pull-up or Row Machine" day-1 combo (log weight if you did the pull-up,
  time if you rowed instead)
- **Power Setting + Time** — SkiErg
- **Total Time + Rest Interval + Per (reps/metres)** — Wall Balls and Burpee
  Broad Jumps, so you can see not just the final time but how you paced it
  (e.g. "6:45 total, resting 15s every 20 reps")
- **Distance + Time + Avg HR + Zone 2 minutes** — runs from 22 Dec 2026 (earlier runs: distance and HR)
- Simulations keep a separate time for each of the eight 1 km runs
- **Clean lanes** — Sled Pull, counting lanes with no foot on the front line

Fill in whichever fields apply, leave the rest blank — nothing's required.
Next time that exercise comes up you'll see something like "Last: 80kg /
0:14 (3 Aug)" right above the inputs. History follows the exercise name, so
Back Squat and Pause Squat (which alternate week to week) are tracked
separately, as are the standalone "Weighted Pull-up" and the day-1 combo
version.

Entries save as you type. **Clear** removes one entry (with Undo). A number that
can't be right (1420 bpm, 1:75) turns red with the reason and isn't saved; what
was there before stays.

Like everything else, this is stored per-profile and per-browser.

## Holiday mode

Every non-race day has **"Mark as Holiday Mode"** in the **⋯** menu. Turn it on for
a day you'll genuinely miss (travel, no gym access, illness) and optionally
note why. That day is left out of both the "In a row" count and the "Training
done" percentage instead of counting as a miss. It shows as a small palm-tree marker in the week strip so you can tell
it apart from a day you actually skipped. It's not available on race days
themselves, since those are fixed to the real date regardless.

## Multiple profiles

On load you'll see a "Who's training?" screen. Add your name once and
everything after that — checkboxes, day-swaps, race times — is scoped to
that profile. Add a second name (a training partner, say) and their data is
completely separate from yours; switching between profiles never mixes the
two.

**Important scope of this:** profiles live in **this browser, on this
device** — same as everything else in this app. If a training partner opens
the same URL on *their own* phone, they won't see your name already in the
list; they'll add their own name there and it'll live on their phone only.
This is deliberately the simple, no-backend version — it's genuinely
separate data per person, it just doesn't sync between different people's
devices. If you actually need everyone to see the same shared profile list
from any device (or want your own data to follow you between your phone and
laptop), that needs a real backend/database behind it, which is a bigger
job — let me know if that's what you're after.

## Moving sessions around

Tap **⋯**, then **"Move sessions around this week"**. The week opens as a
list: drag a session onto another day, or tap one session and then tap the
day you want it on. Ticks and logs move with the session, "Reset week" puts
everything back, and a moved day shows a small **"⇄ moved"** badge.
If a plan update changes a future week you'd already rearranged, that week goes
back to its planned order and the app tells you. Swaps stay within the week (Monday-Sunday), and race weeks are locked.

**Simulations** are the exception. Open one and tap **Move this simulation** to swap it
with any day in its window, in any week. Each choice says how well it fits. The window
closes early enough before the next race for you to be fresh.

## Doing your own session

On any gym or run day, tap **⋯** then **"I did my own session instead"**. It
counts the day as done, with an optional note of what you did. Undo any time.

## Times and progress

- Every time (station times, runs, race finish, race start on the Fuel tab)
  is typed into separate minute / second boxes (plus hours where it can go
  over an hour) - no ":" to type. Older entries typed by hand ("1:55",
  "1.55", "155") are read automatically; anything unreadable is kept as it
  was and shown next to the boxes.
- Once an exercise has two or more logs, **"Progress ›"** under its log
  opens charts of each logged number (weight, time, power...) over the
  season.
- Session instructions show one step per line.

## How your progress is stored

Everything lives in your browser's `localStorage`, and the app works with no
login. Nothing is sent anywhere unless you choose **⋯ → Link to Island Hub**,
which sends a one-way copy of one profile's training to a private dashboard.
That also means:

- Progress is **per browser, per device**. Checking things off on your
  phone won't show up on your laptop unless you use the same browser
  profile with sync enabled (e.g. Chrome signed into the same Google
  account on both).
- Clearing your browser's site data for this page will reset it - so back
  it up first (below).

## Backing up and moving to a new phone

Tap the coloured circle (top right) to reach the profile screen. Under "Your data on
this device":

- **Back up to a file** saves `pats-hyrox-backup-<date>.json` to your
  downloads. It holds every profile on the device: ticks, logged weights
  and times, day swaps, holiday days, race times and fuel settings.
- **Restore from a file** loads a backup and replaces what's on the device
  (it asks first, shows what's in the file, and offers Undo). A damaged or
  half-downloaded file is refused and nothing changes.

The Plan tab reminds you when it's been 14 days since your last backup.

## Install it and use it offline

Once it's hosted (GitHub Pages is https, which this needs), open the link
on your phone:

- **Android / Chrome:** a banner offers **Install**; or ⋮ menu → Install app.
- **iPhone / Safari:** Share → Add to Home Screen.

It then opens full-screen from its own icon, straight from the copy on the
phone, with or without signal. When a new version has been uploaded it downloads
in the background, every file is checked, and an **Update ready** bar appears.

## Uploading a new version

1. In the app: **⋯ → Back up to a file**.
2. On the GitHub repo: **Add file → Upload files**, and drag in *everything
   inside* the `hyrox-tracker` folder in one go. Commit.
3. Wait for the green tick next to the commit (a minute or two).
4. Open the app, then close and reopen it. The profile screen (coloured circle, top right) shows the version number.

A half-finished upload can't break the app: every file carries the same version
stamp, and the phone keeps its working copy until a complete, matching set is there.
The training log is stored separately and an upload never touches it. A public
repo on the free plan is all this needs.

## Deploying to GitHub Pages

**No terminal needed (simplest path):**
1. Unzip this folder on your computer.
2. On github.com: **+ → New repository** → give it a name → **Public** → Create (leave "add a README" unchecked).
3. On the new repo's page, click **"uploading an existing file"**, then drag in everything inside the `hyrox-tracker` folder - `index.html`, `sw.js`, `manifest.webmanifest`, and the `css`, `js`, `fonts` and `icons` folders - all at once (GitHub accepts folders dropped into that box). Commit.
4. **Settings → Pages** → under "Build and deployment", **Source: Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
5. You'll get a live URL like `https://<you>.github.io/<repo>/` within a minute or two — works from any browser, any device, not just this computer. Bookmark it or add it to your phone's home screen (Safari: Share → Add to Home Screen; Chrome Android: ⋮ → Add to Home screen).

**With the terminal**, if you'd rather:
   ```
   git init
   git add .
   git commit -m "HYROX daily tracker"
   git branch -M main
   git remote add origin https://github.com/<you>/hyrox-daily.git
   git push -u origin main
   ```
2. On GitHub: **Settings → Pages** → under "Build and deployment", set
   **Source** to `Deploy from a branch`, branch `main`, folder `/ (root)`.
   Save.
3. GitHub gives you a URL like `https://<you>.github.io/hyrox-daily/`
   within a minute or two. Bookmark it / add it to your phone's home
   screen (Safari: Share → Add to Home Screen; Chrome Android: ⋮ → Add to
   Home screen) so it opens like an app.

## Deploying to Google Cloud

Two reasonable options — Firebase Hosting is the faster path:

**Firebase Hosting** (free tier covers this easily):
```
npm install -g firebase-tools
firebase login
firebase init hosting     # choose "Use an existing project" or create one;
                           # public directory: type "." (this folder);
                           # configure as single-page app: No
firebase deploy
```
You'll get a `https://<project-id>.web.app` URL.

**Cloud Storage static website** (alternative, no Firebase):
```
gsutil mb gs://<your-bucket-name>
gsutil web set -m index.html gs://<your-bucket-name>
gsutil rsync -R . gs://<your-bucket-name>
gsutil iam ch allUsers:objectViewer gs://<your-bucket-name>
```
Served at `https://storage.googleapis.com/<your-bucket-name>/index.html`
(or map a custom domain via Cloud CDN/Load Balancer if you want a clean URL).

## Updating the plan as training data comes in

The plan is built by `generate_program.py`. After editing it:

```
python3 generate_program.py     # rebuilds js/program-data.js
python3 stamp.py v10            # next version number, on every file
```

**Freeze check.** Every day up to `FROZEN_THROUGH` has a fingerprint in
`plan_lock.json`. If an edit would change one of them, the script stops, lists
the dates and writes nothing. To move the freeze forward, change
`FROZEN_THROUGH` and run `python3 generate_program.py --extend-lock`.

The script also stops if a race's targets (runs + stations + Roxzone) don't add
up to its goal.

If you hand-edit any file, run `stamp.py` with a new number afterwards, or
phones will keep the copy they already have.

## Exercise visuals

Every exercise has an original animated icon (built from scratch — no
hotlinked GIFs, so nothing ever breaks or 404s once deployed) plus a "Watch
a demo ↗" link that opens a YouTube search for that movement, for when you
want to see the real thing.
