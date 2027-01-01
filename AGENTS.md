# Game03: rules for anyone (or any agent) changing this repo

An AAA-quality browser multiplayer combined-arms game in the spirit of Battlefield: big believable maps, vehicles, destruction, physical fun, and bots that fill empty places. Read [README.md](README.md) to run it and [docs/PLAN.md](docs/PLAN.md) for what comes next.

## The quality bar: AAA

Everything a player sees, hears or feels is held to the standard of a current big-studio shooter: gameplay, environments, characters, animation, effects, sound and interface. "Good for a browser game" is not the bar.

- **Gameplay:** controls answer at once, weapons and vehicles have weight, and every action has clear feedback in picture and sound.
- **Environments:** places look real and lived in, with consistent lighting, materials and scale, from the far mountains to the ground at your feet. No visible repetition, popping or bare areas.
- **Finish:** no sliding feet, clipping, snapping or placeholder art in anything called done. A rough first version is fine while building; list what is missing under "Known gaps" in [docs/PLAN.md](docs/PLAN.md).
- **Compare:** before calling visible work done, look at it in the game beside a reference from a recent AAA game, and say plainly where it falls short.
- Models, textures and animations that fall short are fixed in the workbench, not hidden here.
- What is to come: [Maps.md](Maps.md) (the official maps) and [GameModes.md](GameModes.md) (the modes). On main now: two official maps (valley, archipelago), Conquest and Breakthrough.

### AAA on a MacBook Air M1, in a browser

The target computer does not change: AAA quality at 60 fps in Chrome on a MacBook Air M1, with 32 players. Brute force will not get there, so finding clever tricks is part of the job. What counts is what the player sees, not how it is made.

- **Spend where the player looks:** full detail up close; simpler models, slower animation and flat stand-ins (impostors) far away, with changes nobody notices.
- **Draw many things at once:** instancing for trees, grass, rocks and debris; merged meshes and shared materials for the rest.
- **Work out ahead of time what does not change:** baked light, shadows and ambient occlusion for land and buildings.
- **Fake what is expensive:** haze, sky, wind in shaders, decals, particles, detail textures and colour grading give a lot of look for little cost.
- **Skip what is not seen:** hidden behind hills or buildings, off screen, or too small to matter.
- **Measure each trick** on the M1 Air with `/bench.html`, before and after. Keep it only if it looks right and pays for itself.
- When one way is too slow, look for another before lowering the quality. If none works, show the owner the options with pictures and frame rates.

## Three repos, one direction

| Repo                                                                     | Owns                                            | How it gets here                                        |
| ------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------- |
| [fieldkit](https://github.com/sittzon/fieldkit)                          | Networking and engine tools                     | `npm run update-engine` copies it to `fieldkit/`        |
| [Game-Asset-Workbench](https://github.com/Stigge08/Game-Asset-Workbench) | Every model, texture and animation              | `npm run update-assets` copies its exports to `assets/` |
| Game03 (this one)                                                        | The game: maps, rules, physics, rendering, bots |                                                         |

- Both sources are **pinned to an exact commit** in `sources.json`. The files are in this repo, so the game always runs as committed, and nothing changes until someone updates.
- **Never edit `fieldkit/` or `assets/` here.** Change them in their own repo, then update. An engine update refuses to run if `fieldkit/` was edited.
- Something the engine lacks but only this game needs goes in `shared/`, `server/` or `public/`.
- We do not fork or copy [Gridline](https://github.com/sittzon/gridline), the other game built on fieldkit. It is a good reference; if a piece of it is reused, say where it came from in the file.

How to update either: [docs/WORKFLOW.md](docs/WORKFLOW.md).

## Where things go

```text
shared/    runs in server and browser alike: the map, movement, vehicles, weapons, rules. No DOM, no Three.js, no Node
server/    the match, bots, damage, what is sent
public/    pages, controls, screens, sound; js/render/ is the only place with Three.js
maps/      finished maps: official/ is what everyone plays. What the editor saves lies in ../Game03-maps
tools/     helpers: bot battles, benchmark, making maps      test/  node:test
fieldkit/ assets/  from other repos     vendor/  Three.js and Rapier, not in git
```

Which file does what: [docs/rules/files.md](docs/rules/files.md).

## Read before you change

Each area has its own page of rules, most of them learnt from something that broke. Read the page of what you touch, and only that.

| You change | Read |
| --- | --- |
| Cars, tanks, helicopters, boats, seats, doors, ropes, parachutes out of them, fuel, where they stand | [docs/rules/vehicles.md](docs/rules/vehicles.md) |
| Movement, stances, animations, classes, what they carry, going down, swimming, the grappling hook, windows | [docs/rules/soldiers.md](docs/rules/soldiers.md) |
| Guns, explosions, smoke, charges, sentry gun, mending, strikes | [docs/rules/combat.md](docs/rules/combat.md) |
| Everything bots decide and do, on foot and in vehicles | [docs/rules/bots.md](docs/rules/bots.md) |
| Houses as data, breaking, glass, lamps | [docs/rules/buildings.md](docs/rules/buildings.md) |
| Land, water, woods, roads, bridges, bases, hangar ships, looks, the editor and its checks | [docs/rules/maps.md](docs/rules/maps.md) |
| Conquest, Breakthrough, matches, squads, where one drops in, points, the commander | [docs/rules/modes.md](docs/rules/modes.md) |
| Keys, gamepad, menus, maps on the screen, radio, split screen | [docs/rules/interface.md](docs/rules/interface.md) |
| Shaders, light, weather, ragdolls, levels of detail, settings, what it costs | [docs/rules/graphics.md](docs/rules/graphics.md) |
| Things to put down with P | [docs/rules/testing.md](docs/rules/testing.md) |

## Rules for everything

- **The server decides.** Clients send inputs, never positions, hits or results.
- **Same code, same answer.** What moves a predicted soldier lives in `shared/sim.js` and reads only what the snapshot's own part carries. New state there also goes in `writeSelf` / `readSelf`.
- **Bump `VERSION`** in `shared/protocol.js` when messages, `sim.js` or the order of `clips.js` change.
- **The view's line is the bullet's line.** A bullet starts on the line through the crosshair (`shoulder` in `shared/bullets.js`), so the camera must stay on it: move the camera's height or side only through `eye` and `side` in `sim.js`.
- **A fault in one part of a match** is logged and the rest goes on (`part` in `server/game.js`; tests leave `guarded` out and fail). Whatever goes off leaves its list before it does, or it fails again every tick.
- **Bots play by the same rules.** A bot only makes up input for `step`, as a player's keys do; it never moves, hits or knows anything else. It may not see through hills or woods (`see`, `hidden` in `server/bots.js`). The way to a flag is worked out once for the whole map (`shared/nav.js`), so don't search for paths per bot. Squares with no way (steep, deep) have a way out of their own (`rescue`), since people and bots land there by parachute; a bot heads only as far as it is open straight ahead (`free`). After a change there, play whole battles without a browser and look at distances, flags and tickets before looking at one.
- **Sides are `team` 1 and 2; 0 means no battle**, and then everyone can hurt everyone. Ask `friends(a, b)` (`shared/battle.js`), never compare teams by hand. On the screen we are blue and they are red, whichever side we are.
- **Maps are data.** Never regenerate one from its seed to share it: browsers round differently and would build different land. Save the file. The official ones change only by "Make official" in the editor (`promote` in `server/maps.js`), on the owner's yes. `test/official.test.js` checks whatever official maps there are; a test that needs a certain place or house uses `test/maps/valley.g3map`, which never changes.
- **Positions reach 512 m from the middle** (fieldkit's `pos`), so maps are at most 1024 m across.
- **Performance target: 60 fps on a MacBook Air M1.** It has no fan, so judge after ten minutes. Draw calls and animated soldiers cost most. `npm run bench` checks the limits in `tools/bench/budgets.json`, as GitHub does for every pull request and every push to main. Use `npm run bench:bases` for the two full fort fights and `npm run bench:village` for simultaneous collapses with recorded server messages (tools/bench/stress.js and village.js). Triangles are counted in a picture of 480 by 270 on every computer (`SIZE` in `tools/bench/chrome.js`; before 2026-12-30 it was whatever the window gave, so older numbers don't compare). Never loosen a limit without the owner's yes; when a new feature costs something per player, add it to the scripted fight in `public/js/bench-script.js`.
- **No build step.** Plain ES modules, served as they are. Ask before adding a dependency.
- **The editor is for this computer only.** Its calls stay behind `--dev`, loopback and the header check.
- **Everything is general.** Maps, modes, vehicles and classes are data that the code asks; nothing may be written for one map or know its name. A new map works without anybody touching the code or the tests: tests that need a certain place use `test/maps/valley.g3map`, and `test/official.test.js` checks every official map.
- **Bots from the start.** What people can do, bots do too, in the same job, and the referee (`server/referee.js`) gets a line for what would look broken.

## Working here

The whole way from wish to main, and how to hand over: [docs/WORKFLOW.md](docs/WORKFLOW.md). In short:

- **Read first:** the page for your area above, and the top of each file you change. Search before you build: most things exist already (`kindOf`, `CLASSES`, `NEEDS`, `BLASTS`, `SAYS`, `ACTIONS`). Use or extend what is there; never a second version beside it.
- **Only what was asked.** No tidying, renaming or moving of anything else in the same branch. What you notice goes under "Known gaps" in [docs/PLAN.md](docs/PLAN.md), or to the maintainer.
- **Others work here too.** One branch and one copy (worktree) for each job. Never undo, reformat or commit what you did not write, and never delete a file, branch or copy whose use is unclear: ask.
- **New code in lines of at most about 160 letters,** one thing a line, so that two agents can change it without a conflict. Leave old long lines as they are until you change what they do.
- **A new file** has a clear name in lower case with dashes, a first line that says what it is for, and a line in [docs/rules/files.md](docs/rules/files.md).
- **Check:** `npm run check` after every change (3 s), the tests of what you touched while working, and `npm run check:all` before a merge (5 min; takes the lock for heavy runs itself).
- A change you can see needs looking at in the game: tests do not catch a sliding foot. Say plainly what was not tested.
- Behaviour changed: update the page for its area in the same commit. Something left undone: "Known gaps".
- Branch from `main`; never commit straight to it. Commit, push or merge only when the owner asks.
- **After a merge, clean up after yourself:** once it is pushed, `npm run clean -- <your branch>` from the main copy takes away that branch and its copy. Only your own.
- **The maintainer** ([.claude/agents/maintainer.md](.claude/agents/maintainer.md)) looks after the repo itself: before a merge, before a release, and after every few features.
