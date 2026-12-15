# nobody said that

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

# nobody posed that (/pose)

The pose version, at `http://localhost:3540/pose`. Four pose prompts ("your superhero
pose"), 6 seconds each. MediaPipe reads your pose on the device; the rarer it is
against everyone else's pose for that prompt, the deeper the booth sinks. It snaps
every pose and prints a strip of all four.

Look: pixel art of our own (Stella asked for Krillion's look; we kept only the genre:
pixel sky and sea, chunky pixel type). Our own sprites (a jetty with a photo booth,
an anglerfish whose lure is a flash bulb, a sunken booth on the sea floor), our own
title colours (cream, coral and navy extrusion), our own strip layout and tier names.
No Krillion name, krill, shrimp, boat or pink/cyan split title.

- **The dive:** after each snap your photo, in a little bell on a cable, plunges down a depth
  column past everyone else's poses for that prompt (tiny pixel people; the ones who struck
  your pose are yellow). Common poses crowd near the top, rare ones sit deep. It stops at the
  depth your pose earned and shows the index, e.g. "deeper than 84% of 120 poses"
  (`crowdDepths` / `indexPose` in `src/pose/sig.js`, animation in `src/pose/dive.js`).
- **Tiers per pose:** surface shot (20%+ of people) · reef shot · wreck shot · abyss shot ·
  never photographed (nobody near it). No show if the booth can't see you.
- **Rank for the strip:** paddler · snorkeler · free diver · wreck diver · abyss explorer ·
  trench diver, by total depth. All four never photographed = **one of one**: gold
  frame, sparkles, the anglerfish lights up.
- **Pose signature:** shoulders define the body frame; elbows and wrists in shoulder
  widths, head tilt, lean, head offset (11 numbers). Either arm counts as the same pose.
  Two poses within 0.62 of each other are "the same pose" (`R` in `src/pose/sig.js`).
- **Crowd:** per prompt, our guessed poses (`src/pose/prompts.js`, 30 prompts) plus "not
  really posing" (arms down, hands together) plus a random scatter, plus every real pose
  stored by `/api/posed` (newest 1,500 per prompt, `data/posed.json`). Only the 11 numbers
  are stored, never the photo.
- `?fake` / `?fake=portrait`: test camera with a painted person who strikes poses
  (`window.__nsp.plan([...specs])` or random); fake runs don't store poses.
- `?fast`, `?secs=8`, and dare links `?set=<4 ids>&beat=<metres>` as before.
- Files: `pose.html`, `pose.css`, `src/pose/` (sig, prompts, scene, sprites, strip,
  fakepose, detector, app), `vendor/mediapipe/` (tasks-vision 1.1.1, copied from
  huss-huss-huss). The pose model loads from Google's MediaPipe model storage.
- Tests: `test/pose.test.js` (signature round trips, mirror, judging, learning, verdicts,
  daily set, every prompt's poses told apart).

Not checked yet: a real person in front of a real webcam, a phone (front camera,
portrait), the sounds by ear. The real pose reader was checked on a video of a person
fed in as the camera (headless Chrome): it loads in ~5 s, tracks shoulders, scores and stores.
Before a deploy: move `/api/posed` to a Netlify Function + Blobs with a rate limit,
vendor the pose model file, and never deploy `data/`.
