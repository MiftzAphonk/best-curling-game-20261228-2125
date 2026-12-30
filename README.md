# best-curling-game-20261228-2125

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/MiftzAphonk/best-curling-game-20261228-2125/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/MiftzAphonk/best-curling-game-20261228-2125/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Aurora Sheet Championship — curling under the northern lights.** A complete
top-down curling game in the browser: aim, curl and named shot weights
(guard / draw / hack / take-out / peel) on every delivery, sweeping that
visibly holds the line and carries the stone with a brush trail, elastic
stone-on-stone physics, guards, freezes, take-outs, runbacks, the five-rock
free-guard rule, hog-line and back-line removals, hammer and blank-end
strategy, extra ends, and ice that quickens and swings more as pebble wears.
The AI skip names its plan — centre guard, draw for two, freeze, take-out —
then searches hundreds of deliveries on the identical physics before throwing,
at three levels from Club to World.

Six ways to play: Quick Match (4/6/8/10 ends), the eight-rival Aurora Ladder
(each skip on home ice with its own speed and curl, progress saved), eight
one-stone Shot Challenges, Mixed Doubles with pre-placed stones, two-human
Hotseat, and Practice drills. Plus trajectory preview with ghost resting
stone, slow-motion replay, house zoom, live commentary, win-probability read,
shot statistics, synthesised WebAudio rink sound (rumble, contact crack,
sweep), colour-blind stone colours, reduced-motion option, and full
keyboard + mouse + touch controls. The scoreboard always shows end, hammer,
score and stones left.

Controls: mouse aims, A/D fine-aims, Q/E set in-turn/out-turn curl, hold
mouse/Space to charge weight and release to throw, hold mouse/Space while
sliding to sweep, T preview, R replay, Z house zoom, P pause, H help, M mute.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in desktop Chrome
```

Static files under `game/`, no build step, no network requests. Source is
split by job: `config.js` (sheet + weights), `physics.js` (curl, sweeping,
collisions, rules), `ai.js` (skip planner), `modes.js` (ladder, challenges,
commentary), `audio.js` (synthesised rink sound), `render.js` (sheet, house,
brush trails), `main.js` (flow + input). `node main.ts` with
`MAKEFUN_OUTPUT_DIR=out` copies `game/` and `screenshots/` out and writes
`dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ne64sp4n&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
