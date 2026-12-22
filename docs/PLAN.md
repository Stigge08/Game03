# Plan

The goal: teams with bots filling empty places, fighting over big believable maps (mountains, lakes, rivers, villages) on foot, in vehicles and in the air, with destruction and lots of physics. In a browser, on a hosted server, at 60 fps on a MacBook Air M1.

| # | Step | Done when | State |
|---|---|---|---|
| 1 | **Connection.** fieldkit, the soldier, two players | Works on a hosted server | Works locally; not hosted yet |
| 2 | **Terrain editor.** Random land, sculpting, saving, playing | You have made a map you like | Built; waiting for your verdict |
| 3 | **Animation test.** Every clip on a map | You have approved each clip | Built; waiting for your verdict |
| 4 | **Combat.** Shooting, health, ragdoll deaths, hit reactions | A fight between two players feels good | Ragdoll built (K in the game); the rest not started |
| 5 | **Nature.** Trees, grass, rocks, better water and shores | It looks like a place, at 60 fps on the M1 Air | |
| 6 | **Physics and destruction.** Loose objects, buildings that break and fall | Players see the same collapse | |
| 7 | **Villages and roads** in the editor, from workbench assets | A village can be placed and fought over | |
| 8 | **Battle.** Teams, squads, capture points, bots | A full match with bots is fun alone | |
| 9 | **Vehicles.** Ground, then air; bots use them | | |
| 10 | **More movement.** Climbing, sliding, prone, swimming | | |

Every step ends with a ten-minute run of `/bench.html` (32 soldiers) on the M1 Air. Draw calls are the first thing to bring down: about 3000 a frame with 32 soldiers, where about 1000 is the goal.

## To decide before it gets expensive

- **Hosting** (step 1): where the server runs.

## Decided

- **Physics engine: Rapier**, in this repo (`shared/physics.js`). The server decides what matters (what broke, where a vehicle is), and small debris is only for show.

## Asked of the asset workbench

- Clips: sprint, strafing and walking backwards, ready poses for pistol and launcher, reviving someone, launcher reload, swimming, high vault and mantle, ladder, leg hits. (Sent to the workbench session.)
- Then: trees and rocks (step 5), the first buildings, made of parts that can break (steps 6 and 7).

## Known gaps

- Sprint is the run clip played faster, and walking backwards is the walk clip reversed.
- Deep water stops you, because there is no swimming.
- Sculpting moves land, not water: digging beside a lake does not fill the hole.
- Grenades and hits are for show; nothing does damage yet.
- A limp body is for show: each player sees it lie a little differently, within about a metre of where the server has it. Now and then it stays propped up half sitting.
- Limp bodies and grenades ignore water and standing soldiers.
- Rapier and the ragdoll are not yet tried on the M1 Air. On a 2012 desktop processor (i7-3770) the benchmark's animation time went from 3 to about 7 ms a frame, with a limit of 8. If the Mac struggles, lower `MOST` (bodies falling at once) in `public/js/render/ragdoll.js` first.

## Physics and the ragdoll: how it works

For whoever continues this (branch `feature/rapier`).

**How it runs**
- `shared/physics.js` holds the Rapier world: the land as a height field with the same triangles as `heightAt()`, the course fixtures as drawn, and whatever moves. It steps at 60 Hz, and `read()` gives places between steps. The page loads Rapier in the background (about 1.6 MB compressed). Until then, or if it fails, soldiers fall by the `downed` clip.
- `public/js/render/ragdoll.js` starts when a soldier's action becomes `downed`, from the pose on the screen. The bodies move the bones for as long as that action lasts (about 3 s). Then the bones ease into `downed_recover` over 0.7 s, or into standing if the soldier is helped up early.
- The clip is moved and turned to where the body lies (`lie` in `SoldierView`), so it doesn't slide back to the server's place. A pull keeps the body within about a metre of that place.
- Body shapes, weights and joint limits come from the workbench's ragdoll file, which it calls a draft. The values held up in our tests. Wrong ones are corrected there, not here.

**Choices worth knowing**
- The `-compat` package, because it needs no build step. Rapier's classes have no limits for ball joints, so we call the joint set under them (`rawSet`). Run `test/physics.test.js` after every Rapier update.
- 4 extra solver steps and soft CCD: of the settings tried, others were faster, but joints came apart or bent too far on the stairs.
- The joints' stiffness (`grip`) and the random shove at the start decide how a fall looks. Stiffer joints left soldiers kneeling.
- The world takes its first step while the map loads, because that step takes about 0.1 s.

**To try it:** K goes down, E gets up, G throws a grenade. In the browser console, `G3.do(112)` and `G3.do(113)` do the same as K and E, and `G3.mine.limp` is the running ragdoll.

**Next**
1. On the M1 Air: `npm install`, `npm test`, then ten minutes of `/bench.html`.
2. Shooting and health on the server (step 4). A death can then start the ragdoll with a shove from the shot: `Physics.ragdoll()` already takes a `push`.
3. Bring draw calls down before adding more: the benchmark's busiest frame has 3271 of 3300 allowed.
4. Before step 6, agree with the workbench on a format for buildings that break: parts, collision shapes, weights and what holds them together. That physics runs on the server.
