# Game03: rules for anyone (or any agent) changing this repo

An AAA-quality browser multiplayer combined-arms game in the spirit of Battlefield: big believable maps, vehicles, destruction, physical fun, and bots that fill empty places. Read [README.md](README.md) to run it and [docs/PLAN.md](docs/PLAN.md) for what comes next.

## The quality bar: AAA

Everything a player sees, hears or feels is held to the standard of a current big-studio shooter: gameplay, environments, characters, animation, effects, sound and interface. "Good for a browser game" is not the bar.

- **Gameplay:** controls answer at once, weapons and vehicles have weight, and every action has clear feedback in picture and sound.
- **Environments:** places look real and lived in, with consistent lighting, materials and scale, from the far mountains to the ground at your feet. No visible repetition, popping or bare areas.
- **Finish:** no sliding feet, clipping, snapping or placeholder art in anything called done. A rough first version is fine while building; list what is missing under "Known gaps" in [docs/PLAN.md](docs/PLAN.md).
- **Compare:** before calling visible work done, look at it in the game beside a reference from a recent AAA game, and say plainly where it falls short.
- Models, textures and animations that fall short are fixed in the workbench, not hidden here.
- Maps.md: are the official maps needed to be creeated. At the moment only one map exists.
- GameModes.md: Are the modes we are going to establish At the moment only conquest exists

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

### Updating

1. Make a branch.
2. `npm run update-engine` or `npm run update-assets` (add `-- <commit>` for a certain version). It lists what changed.
3. `npm test`, and for the engine also `npm run test:engine`. A changed animation fails `test/clips.test.js`: update `shared/clips.js` to match.
4. Play it, then commit the files and `sources.json` together. To go back, revert that commit.

A new asset needs a line under `assets.packages` in `sources.json`.

## Where things go

```text
shared/     runs in both server and browser: no DOM, no Three.js, no Node
  terrain.js   the map: generator, brushes, heights, water, file format
  sim.js       a soldier's movement and actions
  classes.js   the four classes, and every number that makes them differ: gun, what they carry, how bots fight with it
  weapons.js   the guns: pace, speed, damage, spread, recoil · bullets.js how bullets fly, what they meet, and the shape of a body
  blast.js     what explodes: grenades in flight, how a blast fades, who it catches
  prone.js     lying down with the rifle: room for it, crawling, aiming, the grass that hides
  battle.js    the battle: sides, flags, tickets, where a side may drop in
  plane.js     the transport plane: where it is at any tick, its cabin · sky.js riding in it, falling, the parachute · strike.js calling in fire: the binoculars, flares, who answers with what
  fire.js      what burns: squares of 4 m, for how long, when it hurts
  physics.js   the physics world (Rapier): land and course as solid ground, ragdolls, thrown things
  clips.js     the animation table (numbers are ids on the wire)
  course.js    the animation test course
  houses.js    houses as lists of blocks: the kit and its measures (M, KIT), what one walks on, bumps into and shoots at, bytes · build.js makes houses and villages from a seed (only whoever puts them on a map runs it)
  trees.js     where the woods stand, trunks, felling · car.js the car: driving, seats, what it runs into
  protocol.js  messages
  squad.js     what a player is told of their squad, and the levels of difficulty
  weather.js   the hour, sun, moon and weather, worked out from the match's clock (look and sound only, so never sent)
server/     game.js the match · combat.js hits, blasts, damage, going down, helping up · battle.js sides, flags, tickets, score · squads.js who is in which squad, who leads it, its flag, dropping in by a mate · bots.js what the bots see, decide and do · motor.js bots and cars: taking one, joining a friend, driving to a flag · version.js the version shown on the screen · testing.js things to put down for testing (P, only with --dev) · nav.js where one can walk, and the way to each flag · practice.js soldiers to shoot at when there is no battle, and the targets of the testing list · garage.js the match's cars, trees standing up again · strikes.js flares and the shells they bring · strain.js what else the computer is busy with, for the lag log (only with --dev) · wildfire.js what catches fire, how it spreads, whom it burns · maps.js map files · index.js HTTP, sockets, start-up
public/     index.html + js/menu.js + css/menu.css the launch page: name, settings, the running match, starting one · play.html + js/main.js the game · editor.html + js/editor.js the map editor
  js/mobile.js   phone and tablet graphics defaults, independent of the active controls
  js/controls.js keys, mouse and gamepad turned into the same actions, and the lists the help shows · js/touch.js the buttons for fingers · js/app.js installing, updates, full screen · js/testing.js the list of things to put down · js/graphics.js the graphics panel (O), loaded when first opened · js/laglog.js the lag log and the live figures (no DOM) · js/fighthud.js crosshair, hits, health, who fell · js/airhud.js in the air, the binoculars, shells coming · js/battlehud.js tickets, flags, marks over our own side, score · js/squadhud.js the squad's list and what it is told, and the squads to change to beside the map · js/kits.js the classes to choose between, and their icons
  js/net.js      prediction and interpolation (no DOM: tests run it)
  js/mapview.js  the map to drop in on: zoom, places, squad mates, signs of fighting. The land in it is the game's own, drawn from straight above by `drawOverhead` in main.js
  js/render/     Three.js only here: world.js land, water, sky · soldier.js the character · rack.js the weapons of all soldiers in a few draw calls, and which shadows can be seen · ragdoll.js it going limp · light.js sun, haze, baked shade · rock.js the stone of cliffs · noise.js noise for shaders, baked into textures when the page loads · join.js fewer draw calls and triangles · pace.js how sharp the picture is, by how fast the computer is · quality.js how much is drawn: the settings, their steps, Low/Medium/High/Auto · warm.js everything drawn once behind the loading screen · grass.js · spray.js mist and splashes
               load.js reading models · trees.js the woods, trees falling · houses.js the houses, one draw call for each kind of block · car.js the car · wreck.js the car burnt out, its doors and wheels flying off · skidmarks.js where sliding tyres tear up the ground · seats.js how riders sit · mirror.js a clip turned left for right
               sky.js clouds, stars, moon · rain.js rain and snow · tracks.js prints in snow, mud and sand · front.js the war in the distance, lightning · fleet.js its aircraft and tracers · far.js the mountains beyond the map · life.js birds, insects, leaves, breath · sparks.js the puffs and streaks these share · films.js explosions, dust, water, fire and smoke as short films on cards (the workbench's flipbooks) · fight.js tracers, flashes, impacts, casings, rockets and grenades in flight · blast.js explosions, fire, scorched ground · wildfire.js grass and trees burning, the ash they leave · flags.js the flags on their poles · plane.js the transport plane and the jet · chute.js parachutes · poses.js poses there are no clips for · tools.js binoculars, flare gun · strikes.js flares and shells on their way · icons.js weapon icons drawn from the models · props.js models put down to look at (loaded only when asked for)
  js/sound.js    every sound: how loud, how far, how many; most are made in code · js/recorded.js the recorded ones (assets/sounds), heard in their place, and the takes to choose between
maps/       finished maps (<name>.g3map): official/ what everyone plays, never saved over by the editor · custom/ what the editor saves · backups/ what was replaced, the last ten of each (not in git)
tools/      command-line helpers, bench/ the 32-player benchmark      test/  node:test
fieldkit/ assets/   from other repos  vendor/  Three.js and Rapier, made by npm install, not in git
```

## Rules that keep it working

- **The server decides.** Clients send inputs, never positions, hits or results.
- **Same code, same answer.** What moves a predicted soldier lives in `shared/sim.js` and reads only what the snapshot's own part carries. New state there also goes in `writeSelf` / `readSelf`.
- **Bump `VERSION`** in `shared/protocol.js` when messages, `sim.js` or the order of `clips.js` change.
- **Weather and the far war follow the match's clock**, with `hash` in `shared/weather.js` in place of `Math.random`, so everyone sees the same storm and the same flash. The one thing they change in the rules is fire, worked out on the server (`server/wildfire.js`): wind drives it, rain and snow put it out. Otherwise they change nothing; if one ever should (wind on bullets, slow mud), it moves into the server and `sim.js`.
- **One list of controls.** A new action goes in `public/js/controls.js` for keyboard, gamepad and touch together; E (X on a gamepad, a button on a phone) is for using whatever is at hand. What the hands can hold is numbered in `shared/clips.js`.
- **The view's line is the bullet's line.** A bullet starts on the line through the crosshair (`shoulder` in `shared/bullets.js`), so the camera must stay on it: move the camera's height or side only through `eye` and `side` in `sim.js`.
- **Rapier is for show so far.** Only browsers run it, so two players see a body fall differently. Nothing that matters to the match may read a result from it: that has to run on the server. The match decides which way someone falls and where the hips end (`knock`, `LIE` in `sim.js`), and the ragdoll is led there (`Physics.lead`), so bullets and helping hands meet the body where it is seen. Rapier is pinned to an exact version; `test/physics.test.js` checks what we rely on. Bodies near by and in view fall in the careful world, all others in a lighter one (`far` in `shared/physics.js`, chosen in `Ragdoll.start`), where one costs a quarter: only the hips' place and the limbs' directions may be read there, since its joints come a few cm apart.
- **A new character or stance** needs the body shapes in `shared/bullets.js` measured again from its bones.
- **Helping someone up** is moved by `helping` in `shared/sim.js` (`aid`, predicted), but how long it takes and whether it counts is `live` in `server/combat.js`: a change to the clips must not change the 2.5 s. Both ends learn who lies where from `map.people()`, rounded as the snapshot rounds it. While he helps, `next` holds his weapon (+ `THROW`); someone who sits up wounded keeps his there too. Helped up, he plays `downed_get_up` (`getsUp`): from `UP_KNEE` on moving, firing or aiming breaks it off, and the helper goes half a step back (`giveRoom`) so their legs don't meet. A clip with a `rate` in `clips.js` is played that many times as fast: ask `ticksOf` and `secondsIn`, never `actT / 60`.
- **Aiming, the body keeps to the aim** (`sim.js`, facing): sideways and backwards have clips of their own, chosen in `soldier.js` from the speed as he faces.
- **Lying down** (`prone`, `shared/prone.js`) is a stance with rules of its own: `lying` does the whole tick in place of walking. It always comes with `crouch`, so whatever asks only for `crouch` still holds. He lies only where all of him fits (`fits`): not through cars, trunks, walls, edges or others, and not on ground steeper than 30°. The view and the bullet rise over the ground ahead by `eye` alone (`eyeOf`). Only the rifle has clips for it: all else gets him up first, and that is arranged in `controls.js`, so a bot that lies down one day has to let go of `BTN.PRONE` itself.
- **The car is tuned for fun before realism** (`CAR` in `shared/car.js`). More grip needs less `lean`, or it tips over. The slide, the catch and the brakes in a turn hang together: after a change there, `test/car.test.js` must pass, and bots must still get where they drive. On slopes the springs already push the body back downhill, so a wheel adds only what the ground is steeper than the body (`past`): count it twice and it can't start on 14 degrees. `climb` is its low gear, only uphill, and fades out before 45 degrees, so it can't drive where nobody can walk. Crawling, the pull of a wheel in the air goes to the others; at speed not, since that would change the slide.
- **Getting in and out by the driver's door** is an `act` like any other while `ride` is set (`DOORSTEP` in `shared/car.js`). While `outside(s)`, he stands beside the car for bullets too. The clip moves the door.
- **Every other way into a car is a hop** (`HOP`, `hop`, `hopPath` in `shared/car.js`): any seat, and any car rolling at up to `CATCH`. Where he leapt from is kept in the car's own space (`ox`, `ey`, `oz`), so he goes along however it moves; the picture (`hop` in `soldier.js`) draws the same path from where he was seen. `grab` keeps E alive for 0.75 s. If the car tips or takes him into a trunk while he hangs outside, he comes off (`slips`).
- **Woods are planted, not sent.** `plant` in `shared/trees.js` works them out from the map with sums every engine rounds alike (no `sin`, `cos` or `hypot`). A change there moves everyone's trees: bump `VERSION`. Only which trees lie, and which way, is sent. What fells one is weight times speed against thickness (`toBreak`), so a heavier vehicle needs no rule of its own.
- **Houses are data** (`shared/houses.js`): where, how turned, which blocks, and whether each is whole, damaged or gone. Everyone works out the same solid parts from that, so no `sin`, `cos` or `hypot` there; a house stands in one of sixteen directions (`TURNS`). The list goes to everyone (`S.HOUSES`) and into the map file, never the seed. Change it only through `game.build`, which also sends it and works out the bots' ways anew. All measures are in `M`; the kit's own are in the workbench (`buildings/village`), and the two must agree.
- **Floors, walls and ceilings** come by way of `groundAt`, `collide`, `headroom` and `meet`. Whatever asks `heightAt` for the ground under someone's feet is wrong indoors. A part marked `flat` is walked on and never pushes aside. A map without houses has `map.houses` null, and pays nothing.
- **What a blast struck is found by each browser** (`struck` in `shared/bullets.js`), for looks only: the ground gives earth and a scorch mark, a car, trunk, wall or soldier a burst where it was hit (`PIECES` in `render/blast.js`).
- **Blasts come from the server.** Browsers fly the same rockets and grenades, but nothing goes off until `EV.BLAST` says so. A new thing that explodes is a line in `BLASTS` (`shared/blast.js`). What bursts or bounces meets the whole closed car (`shellHit` in `shared/car.js`, asked for with `whole` in `meet`); only bullets, eyes and the camera go through its windows. Smoke over smoke is what costs most on the M1: measure with blasts close to the camera, not only with the bench.
- **Bots play by the same rules.** A bot only makes up input for `step`, as a player's keys do; it never moves, hits or knows anything else. It may not see through hills or woods (`see`, `hidden` in `server/bots.js`). The way to a flag is worked out once for the whole map (`server/nav.js`), so don't search for paths per bot. Squares with no way (steep, deep) have a way out of their own (`rescue`), since people and bots land there by parachute; a bot heads only as far as it is open straight ahead (`free`). After a change there, play whole battles without a browser and look at distances, flags and tickets before looking at one.
- **Squads are the server's** (`server/squads.js`): people fill one after another, in turn on either side, and nobody but the person themselves changes that. To change (`change`, asked for from the map one drops in on) swaps them with a bot, so squads and sides stay as large; only people make a squad full, and the first to ask has the last place. It moves, heals and saves nobody, and for `SETTLE` s after it (`shared/squad.js`) they can't change again or drop in beside a mate. The person longest in it leads. A bot beside a person walks in their formation, takes their flag, helps them up first and gets in their car (`beside`, `goal` in `server/bots.js`, `kept` in `server/motor.js`). Each player is told only of their own squad, and who is in which on their own side, in their own part of the snapshot. Mates are green on the screen.
- **Difficulty belongs to the match,** chosen by whoever starts it (`start`, `levelOf` in `server/battle.js`): enemy bots only, and with people on both sides all bots play alike. Settings of a match never go on the server as a whole: there may be several matches one day.
- **Sides are `team` 1 and 2; 0 means no battle**, and then everyone can hurt everyone. Ask `friends(a, b)` (`shared/battle.js`), never compare teams by hand. On the screen we are blue and they are red, whichever side we are.
- **The plane follows the clock.** `planeAt(tick, half)` says where it is; it is never sent. Those aboard (`air` 1) are told by where in the cabin they stand (`ox`, `oz`), and drawn with it. An input carries the tick its player saw (`see`), so both ends move them with the same plane.
- **`air`** is 1 in the plane, 2 falling, 3 under a parachute, and `shared/sky.js` moves them. Whatever counts people on the ground (flags, prints, grass, cars) must leave them out.
- **A new kind of strike** is a line in `CALLS` (`shared/strike.js`) and, if it goes off in its own way, one in `BLASTS`. The server picks where shells land and tells it 1.6 s ahead (`EV.SHELL`), so they can be seen coming.
- **Classes are a table** (`CLASSES` in `shared/classes.js`): a difference between them is a number there, never an `if` on which class it is. A soldier's class is `kit`; it changes only when he drops in (`spawn` in `server/game.js`), from what READY and DROP carry. Slot 1 is the class's gun, so ask `gunOf(s)`, `gunIn(s, slot)` and `gunId(s)` (`shared/weapons.js`), never `GUNS[s.weapon]`: `GUNS` goes by the gun's id on the wire. Clips run faster or slower with the gun (`rateOf`), so read their time with `secondsIn(s)`. After changing a number, play at least eight whole battles without a browser: look at kills a minute, kills against falls and distances for each class.
- **A slot more in the hands** must stay under `THROW` in `sim.js` (8): `next` holds the slot to come back to, + `THROW`.
- **Fire is the server's.** It sends only which squares burn and since when (`map.fire`); how black, how hot and where it hurts is worked out from that in `shared/fire.js`. Fires end by the heat they start with (`heat` in `BLASTS`), not by luck, so none takes the whole map.
- **Maps are data.** Never regenerate one from its seed to share it: browsers round differently and would build different land. Save the file. The official ones change only by "Make official" in the editor (`promote` in `server/maps.js`), on the owner's yes.
- **Positions reach 512 m from the middle** (fieldkit's `pos`), so maps are at most 1024 m across.
- **The map to drop in on shows nothing of the enemy** but what everyone is told: flags, explosions, shells called in. While it is open `secret` in `main.js` leaves out their soldiers, cars, parachutes, shots, lamps and dust. Something new that moves with a soldier or lies where he is must ask it too.
- **The game's page is `play.html`,** never opened by its file name alone in the worker: it is in `bypass` in `server/index.js`, since the worker answers all other pages with the launch page. **A test or script gets in by `/?auto`:** it goes straight into the match, without choosing where to drop in, and is in when `G3.client.alive`. There is no `#go` on `/` any more; to see the map to drop in on, open `/play.html`, wait until `#drop` shows, choose a place and press `#home`.
- **Performance target: 60 fps on a MacBook Air M1.** It has no fan, so judge after ten minutes. Draw calls and animated soldiers cost most. `npm run bench` checks the limits in `tools/bench/budgets.json`, as every pull request does. Never loosen a limit without the owner's yes; when a new feature costs something per player, add it to the scripted fight in `public/js/bench-script.js`.
- **The graphics chip is the tight spot**, and the ground takes the largest part of it. In its shader (`world.js`) one look-up in a baked texture (`noise.js`) beats sums or several look-ups. To compare two versions, draw them in turn in blocks of five pictures ended by `gl.readPixels` of one point, timed with `performance.now()`, with a control that changes nothing and nothing else drawing on the computer. (Timer queries with pauses between them let the chip slow down, and make savings look twice as large.)
- **Graphics settings** are lines in `SETTINGS` (`render/quality.js`); what draws reads the number in `Q`, where the full picture is always the default. A setting is a number a shader or a loop reads, never a new shader, so changing it doesn't stop the game. None may give an advantage: enemies, cars and flags are drawn to the same distance on Low, and smoke gets fewer but denser puffs. A new part of the picture also gets a line in `PARTS` and a place in `World.parts`, so its cost can be seen by switching it off (only with --dev).
- **The lag log** (`laglog.js`, on with --dev) writes a line whenever it is under 50 fps for half a second or one picture takes over 50 ms, with the likely cause. Ask the owner for it (O, "Copy the whole list") before guessing why it was slow. A new thing that may cost much gets a number in `goingOn` in `main.js`.
- **Just over 16.7 ms counts as 33.** The picture then waits for the screen's next turn, and the graphics time shown doubles. So look for what pushes a frame over the edge, not for something that costs 15 ms, and measure real costs with the blocks described above.
- **No hitches.** An average of 60 fps hides them: look at the longest frames too, also with Chrome's processor slowed four times (most players' computers are slower than ours). Work that comes in lumps is spread over frames with a time limit (`redraw` in `tracks.js`). Anything first shown in the middle of a match goes in `getReady` in `main.js`, or its shader stops the game when it appears. Compiling is not enough: the graphics chip finishes a shader only when something is drawn with it, so `warm.js` gives what is still empty (rain, puffs, tracers) one piece to draw. No lights of three.js besides the sun and the sky: use `SHADE.glowAt`.
- **Soldiers far away or out of sight are posed every second to twelfth frame** (`due` in `soldier.js`). Whatever reads their bones must stand that, and add `moved`: between two poses the whole body is slid along (`glide`), so it doesn't move in jumps.
- **Weapons on soldiers are not drawn where they hang.** `render/rack.js` gathers them from all soldiers just before the picture (the scene's `onBeforeRender`). A new thing on a soldier's bones goes in `gear`, or it stays unseen; one that is shown, hidden or moved to another bone needs `drawn.follow()` after it.
- **From 48 m the fingers are part of the hand** (`closed` in `soldier.js`), closed as round a rifle. A new character needs finger bones named as `FINGER` expects, or it only costs more.
- **No build step.** Plain ES modules, served as they are. Ask before adding a dependency.
- **Things to put down for testing** are lines in `THINGS` (`server/testing.js`), and stay behind the same door as the editor. A new model gets a `look` line there, so it can be judged in the game's own light before the game uses it; at most nine in a group. Models are only to look at: no collision, and other pages see them only when they load or put something down themselves. A car put down is a real one; take cars away only from the end of `map.cars`, since riders are told by its number (15 at most). Whatever the owner is to test must be easy to set up from this list, at once and where they stand, before it is handed over. Few lines, in groups, at most nine in each and nine at the top (the number keys). A target (`p.target`, `server/practice.js`) is a soldier of no side: whatever counts soldiers must leave it out.
- **The editor is for this computer only.** Its calls stay behind `--dev`, loopback and the header check.

## Working here

- Branch from `main`; never commit straight to it. Commit or push only when the owner asks.
- Run `npm test` before saying something works, and say plainly what was not tested.
- A change you can see needs looking at in a browser: tests do not catch a sliding foot.
- Update this file and `docs/PLAN.md` when the structure or the plan changes.
