# nobody said that

The original text booth is kept here as source. The deployed site opens
Krillion Photobooth Edition.

A photo booth that sinks. Seven prompts, 25 seconds each: type the answer nobody
else would. The rarer it is, the deeper the booth sinks (in metres, down to the
real trench floor at 10,935 m). It stamps how rare you were, counts you down,
snaps your reaction at every answer, and prints a strip of your four deepest.

The game format follows a rare-answer trivia game Stella found via a photo-booth
brand's reel (daily set of 7, 25 s, rarer answers go deeper, unknown answers
bounce). The name, look, prompts, landmarks and art are our own: hand-drawn ink
on cream paper, no pixel art, nothing from that game's branding.

## run

```
node server.mjs          # http://localhost:3540  (launch.json: "nobody-said-that")
npm test                 # matcher, depth, daily-dive and prompt data tests
```

- `?fake` painted test camera (desktop shape), `?fake=portrait` phone shape; fake runs don't add to the tally
- `?fast` short countdowns, `?secs=30` longer answer timer
- `?set=<7 prompt ids>&beat=<metres>` a dare link; the result screen's "dare a friend" makes these
- `window.__nst` test hooks: `enter()`, `answer(text)`, `state`, `depth`, `shots`, `verdict`, `crowd(id)`

## how it plays

- **Today's dive:** dive no. N = days since 1 Dec 2026; the same 7 prompts for everyone that
  day (seeded). "random dive" and "go again" give a free dive.
- **Scoring:** share of the crowd who said it -> points `100 * (1 - share)^8` -> depth
  `1,562 m * (points/100)^2` per answer, so 7 perfect answers reach 10,934 m.
- **Answer check:** an answer not in the crowd list gets "no match"; press "keep it" (say it
  again) to go uncharted for full depth. Typos, plurals, word order and extra words still match.
- **Gauge (desktop):** the booth hangs on a cable past real landmarks (40 m scuba limit,
  leatherback turtle 1,280 m, beaked whale 2,992 m, the Titanic 3,800 m, deepest fish
  filmed 8,336 m...). Each photo is pinned at the depth you reached. The page washes from
  cream to pale sea to deep ink blue as you sink. Phones show the depth readout.
- **Strip:** 4 deepest answers, depth ruler down the side, your total and zone at the bottom.
  Editions: cream (shallow), deep water (blue wash, 4,000 m+), trench (navy, 8,000 m+).

## files

- `src/prompts.js` 42 prompts with a starting crowd (answer, weight, aliases), daily set
- `src/match.js` matching, points, depth, zones, landmarks, verdicts
- `src/strip.js` the printed strip, rubber stamps, doodle sample photos
- `src/app.js` the booth flow; `src/sound.js` synthesised sounds (no music); `src/fakecam.js`
- `server.mjs` static files + `/api/said` tally in `data/said.json` (the crowd learns)

## not done / before a deploy

- Real camera, real phone (iOS keyboard) and the sounds by ear are untested; only the
  painted test camera so far.
- Deploying needs the tally moved to a Netlify Function + Blobs (same API) with a rate limit.
  Never deploy `data/said.json`.
- 42 prompts = 6 days of fresh daily dives before prompts repeat; add more for a longer run.
- No in-app video recording; screen-record the phone for reels.

`design/` has the test-camera dive clip, a sheet of phone stills, the desktop gauge and a
sample trench strip.

# Krillion Photobooth Edition (/pose)

The pose version runs at `http://localhost:3540/pose` and is live on the
[Krillion Photobooth site](https://krillion-photobooth-edition.netlify.app/pose).
Four pose prompts ("your superhero
pose"), 6 seconds each. MediaPipe reads your pose on the device; the rarer it is
against everyone else's pose for that prompt, the deeper the booth sinks. It snaps
every pose and prints a strip of all four.

The pose booth uses a pixel sea, a central dive screen, and a depth gauge. The
photo strip marks each capture with its cumulative depth and rarity color.

- **The dive:** after each snap, your photo descends past the prompt's crowd.
  The landing shows the tier, metres gained, and the share of poses that sank
  less deep. The dive log also compares each snap with recorded poses across
  all prompts when the shared index has entries.
- **Tiers per pose:** Plankton (20% or more matched), Schooler (7–20%),
  Rare (2–7%), Deep Cut (under 2% with a match), and Krillion (zero matches).
  No Show earns zero depth when the camera misses the pose.
- **Depth:** Plankton adds 100 m, Schooler 300 m, Rare 600 m, Deep Cut 850 m,
  and Krillion 1,000 m. Rare uses coral red. Four Krillion poses reach
  4,000 m and unlock a gold strip.
- **Dive log:** the results show cumulative depth after each pose, plus a
  histogram and percentile for completed live dives on the same daily shoot.
- **Pose signature:** shoulders define the body frame; elbows and wrists in shoulder
  widths, head tilt, lean, head offset (11 numbers). Either arm counts as the same pose.
  Two poses within 0.62 of each other are "the same pose" (`R` in `src/pose/sig.js`).
- **Crowd:** the demo starts with seeded guesses plus early submissions. At 20
  recorded poses for a prompt, that prompt uses recorded poses alone. The
  across-prompt percentile counts only recorded shapes, scored against their
  own prompt's crowd with each pose excluded from its own comparison.
  The Node server keeps up to 1,500 shapes per prompt in `data/posed.json`.
- Local testing supports `?fake`, `?fake=portrait`, `?fast`, and `?secs=8`.
  The test camera can use `window.__nsp.plan([...specs])` and doesn't store poses.
- **Go again** replays the current set. Dare links use
  `?set=<4 ids>&beat=<metres>&scale=fixed`.
- Files: `pose.html`, `pose.css`, `src/pose/` (sig, prompts, scene, sprites, strip,
  fakepose, detector, app), `vendor/mediapipe/` (tasks-vision 1.1.1, copied from
  huss-huss-huss). The pose model loads from Google's MediaPipe model storage.
- Tests: `test/pose.test.js` (signature round trips, mirror, judging, learning, verdicts,
  daily set, every prompt's poses told apart).

Not checked yet: a real person in front of a real webcam, a phone (front camera,
portrait), the sounds by ear. The real pose reader was checked on a video of a person
fed in as the camera (headless Chrome): it loads in ~5 s, tracks shoulders, scores and stores.

`npm run build` creates the Netlify site in `dist/`. The Netlify function uses
Blobs for pose shapes and anonymous daily dive scores. Photos stay in the
browser, and local `data/` stays out of the build.
