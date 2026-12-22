# Game03: rules for anyone (or any agent) changing this repo

A browser multiplayer combined-arms game in the spirit of Battlefield: big believable maps, vehicles, destruction, physical fun, and bots that fill empty places. Read [README.md](README.md) to run it and [docs/PLAN.md](docs/PLAN.md) for what comes next.

## Three repos, one direction

| Repo | Owns | How it gets here |
|---|---|---|
| [fieldkit](https://github.com/sittzon/fieldkit) | Networking and engine tools | `npm run update-engine` copies it to `fieldkit/` |
| [Game-Asset-Workbench](https://github.com/Stigge08/Game-Asset-Workbench) | Every model, texture and animation | `npm run update-assets` copies its exports to `assets/` |
| Game03 (this one) | The game: maps, rules, physics, rendering, bots | |

- Both sources are **pinned to an exact commit** in `sources.json`. The files are in this repo, so the game always runs as committed, and nothing changes until someone updates.
- **Never edit `fieldkit/` or `assets/` here.** Change them in their own repo, then update. An engine update refuses to run if `fieldkit/` was edited.
- Something the engine lacks but only this game needs goes in `shared/`, `server/` or `public/`.
- We do not fork or copy [Gridline](https://github.com/sittzon/gridline), the other game built on fieldkit. It is a good reference; if a piece of it is reused, say where it came from in the file.

### Updating

1. Make a branch.
2. `npm run update-engine` or `npm run update-assets` (add `-- <commit>` for a certain version). It lists what changed.
3. `npm test`, and for the engine also `npm run test:engine`. A changed animation fails `test/clips.test.js`: update `shared/clips.js` to match.
4. Play it, then commit the files and `sources.json` together. To go back, revert that commit.

A new asset needs a line under `assets.packages` in `sources.json`.

## Where things go

```text
shared/     runs in both server and browser: no DOM, no Three.js, no Node
  physics.js   the physics world (Rapier): land and course as solid ground, ragdolls, thrown things
  terrain.js   the map: generator, brushes, heights, water, file format
  sim.js       a soldier's movement and actions
  clips.js     the animation table (numbers are ids on the wire)
  course.js    the animation test course
  protocol.js  messages
server/     game.js the match · maps.js map files · index.js HTTP, sockets, start-up
public/     index.html + js/main.js the game · editor.html + js/editor.js the map editor
  js/net.js      prediction and interpolation (no DOM: tests run it)
  js/render/     Three.js only here: world.js land, water, sky · soldier.js the character · ragdoll.js it going limp
maps/       finished maps (<name>.g3map)
tools/      command-line helpers, bench/ the 32-player benchmark      test/  node:test
fieldkit/ assets/   from other repos  vendor/  Three.js and Rapier, made by npm install, not in git
```

## Rules that keep it working

- **The server decides.** Clients send inputs, never positions, hits or results.
- **Same code, same answer.** What moves a predicted soldier lives in `shared/sim.js` and reads only what the snapshot's own part carries. New state there also goes in `writeSelf` / `readSelf`.
- **Rapier is for show so far.** Only browsers run it, so two players see a body fall differently. Nothing may read a result from it that matters to the match: that has to run on the server. A soldier's own movement stays in `sim.js`. Rapier is pinned to an exact version; `test/physics.test.js` checks what we rely on.
- **Bump `VERSION`** in `shared/protocol.js` when messages, `sim.js` or the order of `clips.js` change.
- **Maps are data.** Never regenerate one from its seed to share it: browsers round differently and would build different land. Save the file.
- **Positions reach 512 m from the middle** (fieldkit's `pos`), so maps are at most 1024 m across.
- **Performance target: 60 fps on a MacBook Air M1.** It has no fan, so judge after ten minutes. Draw calls and animated soldiers cost most. `npm run bench` checks the limits in `tools/bench/budgets.json`, as every pull request does. Never loosen a limit without the owner's yes; when a new feature costs something per player, add it to the scripted fight in `public/js/bench-script.js`.
- **No build step.** Plain ES modules, served as they are. Ask before adding a dependency.
- **The editor is for this computer only.** Its calls stay behind `--dev`, loopback and the header check.

## Working here

- Branch from `main`; never commit straight to it. Commit or push only when the owner asks.
- Run `npm test` before saying something works, and say plainly what was not tested.
- A change you can see needs looking at in a browser: tests do not catch a sliding foot.
- Update this file and `docs/PLAN.md` when the structure or the plan changes.
