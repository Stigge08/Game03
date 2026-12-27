# Plan

The goal: teams with bots filling empty places, fighting over big believable maps (mountains, lakes, rivers, villages) on foot, in vehicles and in the air, with destruction and lots of physics. In a browser, on a hosted server, at 60 fps on a MacBook Air M1. Gameplay, environments and everything else aim for AAA quality; [AGENTS.md](../AGENTS.md) says what that means, and no step is done below it.

| # | Step | Done when | State |
|---|---|---|---|
| 1 | **Connection.** fieldkit, the soldier, two players | Works on a hosted server | Works locally; not hosted yet |
| 2 | **Terrain editor.** Random land, sculpting, saving, playing | You have made a map you like | Built; waiting for your verdict |
| 3 | **Animation test.** Every clip on a map | You have approved each clip | Built; waiting for your verdict |
| 4 | **Combat.** Shooting, health, ragdoll deaths, hit reactions | A fight between two players feels good | Medium weapon, hits, damage, going down, helping up and effects and ragdolls built, waiting for your verdict; light, heavy and grenades left |
| 5 | **Nature.** Trees, grass, rocks, better water and shores | It holds up beside a current AAA game, at 60 fps on the M1 Air | Grass, flowers, water, light, day and night, weather, prints, sound and a war in the distance built, waiting for your verdict; spruce woods in, with young trees that cars run down; rock on the cliffs in; loose rocks, plants, more kinds of tree and more ground textures asked for |
| 6 | **Physics and destruction.** Loose objects, buildings that break and fall | Players see the same collapse | |
| 7 | **Villages and roads** in the editor, from workbench assets | A village can be placed and fought over | |
| 8 | **Battle.** Teams, squads, capture points, bots | A full match with bots is fun alone | Built: two sides of 16, five flags, tickets, bots, score, jumping from a plane, fire called in with flares; waiting for your verdict |
| 9 | **Vehicles.** Ground, then air; bots use them | | Started: a patrol car with five seats. Next a tank: it needs its own numbers beside `CAR`, and its weight alone brings down most of the big trees (`toBreak` in `shared/trees.js`) |
| 10 | **More movement.** Climbing, sliding, prone, swimming | | |

Every step ends with a ten-minute run of `/bench.html` (32 soldiers) on the M1 Air. Draw calls stay under 1000 a frame with 32 soldiers: about 820 on average since the weapons' pieces are joined when they load (they were about 2,350 of 2,858).

### Frame-rate baseline

Ten minutes of `/bench.html` on the MacBook Air M1, 32 soldiers. Compare new runs with this one, at the same window size.

| Date | Commit | fps, first / last 15 s | Slowest 1% | Late frames | Submit | Animation | Draw calls, max / average | Triangles, max | Pixels | Browser |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `8c9ca0a` | 60 / 59 | 53 fps | 0.48% | 6.8 ms | 1 ms | 3068 / 2857 | 1,501,062 | 2019x1138 | Chrome 159 |
| 2026-12-23 | `2c8d1b7`, with grass | 60 / 60 | 56 fps | 0% | 3.4 ms | 1.1 ms | 581 / 538 | 1,043,560 | 2197x1046 | Chrome 159 |

No trees, buildings, vehicles or network work in it yet, so the room that is left is for those. The graphics chip took 7.7 ms a frame in the second run (14.4 in the slowest 1%).

Slower computers than ours, 2026-12-23: a player reported drops to 19 fps. A battle with 32 bots, 30 to 45 s, before and after (longest frames, and the same with Chrome's processor slowed four times):

| | Average | Slowest 1% | Longest |
| --- | --- | --- | --- |
| M1 Air, before | 16.7 ms | 21.7 ms | 74 ms |
| M1 Air, after | 16.7 ms | 18.8 ms | 20.5 ms |
| Slowed four times, before | 25 ms | 47 ms | 177 ms |
| Slowed four times, after | 21 ms | 33 ms | 48 ms |

What did it: footprints redrawn a few a frame, everything drawn once while loading, distant and unseen soldiers posed less often, weapons drawn beside the bones. What is left there is mostly three.js drawing.

Soldiers far away (measured on the M1, 31 soldiers at the distances of a real battle, where 78% are beyond 48 m): weapons of all soldiers are drawn together, the near model has one mesh a material, fingers are left out from 48 m, shadows out of view are skipped, and far soldiers are posed less often but slid along between. Draw calls 359 -> 204 (open ground in the bench 634 -> 296), drawing 2.3 -> 2.0 ms of the processor. A fourth and simpler model was not made: only a handful of far soldiers are in view at once, and land hides only a tenth of them. What costs most now with a slow processor is falling bodies (about 10 of 45 ms, slowed four times).

With day, night, weather, the detailed mountains and the war at its fullest: five minutes in snow on 2026-12-23 held 60 fps from the first minute to the last, with no late frames (2020x1138, Chrome 159; graphics chip 11.4 ms, 15.4 in the slowest 1%, of the 16.7 there are; at most 593 draw calls and 1,123,222 triangles). In 8-second runs the chip took 9.9 ms in fair weather, 11.0 in a storm or a rainy night and 11.7 in a blizzard. The war is about 0.1 of that. `/bench.html?hour=9&weather=snow&war=1` tests one of them. The ten-minute run is still to be done.

## Next, in this order

Decided by the owner on 2026-12-23. Each on its own branch.

1. **Squads.** Four to a squad. People who join fill one squad on one side, in bots' places; the next squad of people goes to the other side. The person longest in it leads and picks the flag. Dropping in on a mate who is safe. Anyone can change to another squad of their side, beside the map they drop in on. Mates in green, also through hills, and a small list with health. Bots in a person's squad stay near, take the same flag and help mates up first. With it a small start menu: whoever starts a match picks the bots' difficulty (easy, normal, hard; enemy bots only) and, later, the mode; who joins later takes the match as it is.
2. **Classes.** Assault: rifle and sticky bomb. Medic: light weapon, heals, helps up faster. Support: heavy weapon, hands out ammunition. Recon: long-range rifle, binoculars, calling in fire. Everyone can help up, slower than the medic. Decided on 2026-12-25: five classes, each with its own launcher and tool. Assault: grenade launcher, breach packs with a detonator (in). Medic: grenade launcher, medpack. Support: rocket launcher, ammo pack. Recon: no launcher, binoculars, proximity bombs (in), later a drone. Engineer (in, with stand-in models): rocket launcher, repairs, a sentry gun. On a gamepad the medpack, ammo pack and binoculars are on the right stick pressed in; the sentry gun is on the cross down, with the breach pack and proximity bomb. (The launchers and the two packs are in, bots use them; `launcher` and `tool` in `shared/classes.js`.) As first planned, in four steps: A, the four guns, choosing a class, binoculars for Recon only, bots (done); B, the medic's quicker help and bag, the support's ammunition box; C, the sticky bomb, and bots using it all; D, real models and clips as they come.
3. **Breakthrough,** a second mode: the attackers take the map sector by sector (three), the defenders hold until the attackers' tickets are gone. Two rounds, the sides swap; 10 to 20 minutes in all. The attackers' first wave parachutes from the plane, which then flies along their edge; after that they drop in at their base or the last sector taken. Conquest stays.
4. **Loose rocks** (`rock.valley`, in the workbench): placed in `shared/`, as they stop soldiers, cars and bullets.
5. **Attack helicopter.** Done: kinds of vehicle, flight, a pilot with rockets, a gunner with the nose gun, damage and its wreck. Left: getting in and out by clips, bots that fly and shoot at it (no missiles or flares of its own: the owner's decision of 2026-12-27).
6. **Tank.** Done: driving, a turret for the gunner (or the driver alone), a machine gun in the hatch, levelling houses, felling trees, weak from behind and beneath, one for each side, no camping at bases, its own wreck. Left: bots that drive it.

7. **Military bases** (owner's plan of 2026-12-26), on the official map since the owner's yes on 2026-12-26; the map before them is kept as `valley-old` to compare with. Steps 1 to 3 are done in grey. Step 1: two bases about 600 m apart, walls with two gates, bunkers for eight guns, helipads round the helicopters' fuel, a hangar with the vehicles' fuel, barracks to drop in at. Step 2: the eight guns fire by themselves, can be taken over, and are destroyed from inside their bunkers; tanks throw smoke against them. Step 3: vehicles use fuel and fill up at two depots a base, which can be blown up and which Engineers build up again. Redesigned on 2026-12-27 (owner's sketch) and approved the same day, in grey: 118 x 100 m with cut corners, a hangar for all vehicles, barracks to wake up in, a command building, helipads in a rear corner, guns in towers at the gates and in turning domes, fuel that goes up at once. Step 4: the radio warns of attacks on the base, how many guns are left, and depots lost and working again; in. Then: 5, finished models (the anti-tank gun has its own).

**The launch page and the map to drop in on** are in, made in another workshop and finished here.

- Done: name, settings, the running match with people, difficulty and tickets, starting one with a difficulty; a loading screen; a map drawn live from above that moves and zooms, with flags, our side, squad mates and why one can't be joined, signs of fighting; choosing and then confirming; the camera coming down to where one drops in, or a short fade for those who want less movement; keyboard, gamepad and touch.
- Left: several matches at once, to list and choose between (settings belong to a match, so nothing new may assume there is only one); other maps, modes and numbers of players (shown as "Coming later"); the score of a match from outside it; trying it on a real phone and with a real gamepad; how fast people find their way after landing.

## To decide before it gets expensive

- **Hosting** (step 1): where the server runs.

## Decided

- **Physics engine: Rapier**, in this repo (`shared/physics.js`). The server decides what matters (what broke, where a vehicle is), and small debris is only for show.
- **Falling buildings in Rapier: possible, put off by the owner (25 December 2026).** Measured in Node on a busy Mac, so rough, and still to be tried in the browser on the M1 Air. Slabs of 1.2 m, a step on average / the worst 1%: 40 took 0.2 / 0.4 ms, 80 0.4 / 0.6, 160 1.1 / 5.7, 300 2.3 / 15.8; 60 houses standing 0.4 ms. If it is taken up: at most about 80 large slabs near the player, put to sleep and then frozen, lumps and far houses with sums of their own. The server still decides what breaks and where rubble stands in the way, since slabs land differently for each player. First on one test house, beside the breaking without it.

## Asked of the asset workbench

- Clips: getting in, sitting and getting out for the passengers and the gunner, a ready pose for the launcher, reviving someone, launcher reload, swimming, high vault and mantle, ladder, leg hits. (Sent to the workbench session.)
- Ground textures, trees, rocks, bushes and ground plants (step 5), with distance versions. (Sent.)
- For jumping and calling in fire: transport plane with a cabin and ramp, parachute and pack, ground-attack jet, binoculars, flare gun; clips for free fall, diving, hanging and steering, landing, sitting in the plane, running out, raising and looking through binoculars, firing a flare, a kick. (Not sent yet.)
- Then: the first buildings, made of parts that can break (steps 6 and 7).

## Houses

Houses one can walk into and break, on every map from the testing list (P), drawn with the workbench's blocks (`buildings/village`). Proper use by bots is step 5 of the building plan. A map keeps the finished list of blocks, never the seed.

Limits to build within, for 60 fps on the M1 Air. They were a first estimate; what the finished houses cost stands after them:

- 30 to 60 houses on a map, at most 150 blocks each and 6,000 in all. (The grey generator needs 69 to 181 a house, so either it gets fewer blocks or this limit changes.)
- Triangles a block up to 40 m: wall or corner 300, floor 150, window or door 600, stairs or roof 500, damaged half as many again. 40 to 150 m: 60, or 120 for windows, doors and damaged ones. Beyond 150 m: a whole house at most 200. In shadows 12 to 24 a block. All buildings in one picture: at most 250,000.
- At most 150 draw calls. Two materials, solid and glass, with repeating surfaces of 1024 points per 3 m.
- When one falls: 40 loose pieces within 40 m for 4 to 6 s, 12 clouds of dust, two houses at once. (Now up to 260 pieces and 15 clouds: the pieces are one draw call and moved by a few sums, not by Rapier. Measured on a quiet M1 Air, grey blocks: 40 walls with holes, 21 of them facing the camera, cost 12 draw calls, 16,000 triangles and 0.1 to 0.2 ms of the graphics chip, about what the measuring itself wavers; remaking one hit wall 0.4 ms, at most 3; three houses falling at once, longest frame 25 ms. `tools/ruins-cost.js` counts the server's part.)
- Nothing inside beyond 150 m, no furniture or inner walls beyond 25 m. Soldiers are never left out.
- At most 6 solid boxes a block, 8 when damaged. The server: 0.5 ms a tick, 2 ms when one falls. The page: 0.5 ms, 2 ms when one falls. The graphics chip: 2 ms.

The finished houses, measured on the M1 Air at 1440 × 813 against the grey ones: 1.0 to 1.4 ms more of the graphics chip with a wall filling the screen, in a room and in front of a house, nothing where none is in view. Each house is one draw call, so the village costs about 20 fewer than before. Four houses falling at once: longest picture 39 ms (47 with the grey ones), the slowest 1% 22 ms (25).

### December 27 performance checks

Apple M1, headless Chrome 159 with Metal, 2018×1139, 32 scripted soldiers at full resolution. The baseline uses main at `5eea849` with the same test scenes. Each short run lasted 30 seconds.

| Scene | Median GPU ms before / after | Peak triangles before / after |
| --- | --- | --- |
| Base 1, snow | 12.17 / 11.03 | 1,623,739 / 1,396,519 |
| Base 2, night storm | 14.05 / 12.49 | 1,758,503 / 1,516,700 |
| Village, whole run | 14.80 / 14.11 | 2,335,272 / 2,143,099 |

The ground now skips grass cells with four dry corners in the cleared texture. In static comparisons, 0 to 555 out of 2,298,502 pixels differed per view. At the bases the cleared ground is bare. Grass density and distances are unchanged.

`npm run bench:village` replays 12 simultaneous collapses. During the 360 frames from impact, the last pair of runs had 1 / 0 frames over 20 ms and worst frame gaps of 33.3 / 16.8 ms. Peak CPU time for decoding, collision changes and debris fell from 16.6 to 13.9 ms. Server collapse work was about 5 ms in both runs. The renderer skips empty grids, compacts damaged house indices, shares identical falling geometry and culls slabs separately. The original two rubble batches performed better than grouping by house or using one BatchedMesh in the trials.

## Match statistics and service record

- Stages 1–2. The server counts work by class, carries it through reconnects in the same battle and sends changed reports twice per second at most during play. The Score menu lets players switch between teams and a combined list, choose a column from the Sort by dropdown and select a player or class leader for details. Hover a ribbon to see its requirement and count. Holding Score shows a quick view.
- K counts downs, D counts final deaths. A counts distinct helpers per down. Gridline’s damage thresholds apply (20 HP within a rolling 10 seconds, 15% for vehicle assists within 20 seconds). The last active visual spot can earn an assist. Hearing a shot alone earns none. Vehicle assists are listed separately. OBJ is capture points and SUP is revive, pack and repair points. These counters and class awards do not change match points.
- Best in Class requires at least half a unit of role work in shared/statistics.js. A qualifying human takes precedence over bots, then class score and lower player ID decide. Score uses weighted role, objective and combat contributions. An empty category stays unclaimed.
- Stage 3. Gridline’s award rules and notification queue adapted for 34 awards including Dead Centre for each enemy headshot down, Helmet Breaker for removing an enemy helmet, and Headhunter for every five headshot downs. Only the server awards them. Repeat totals travel in the stats report, and the menu scoreboard shows the full list for a selected player.
- Stage 4. The finished scoreboard counts down for 30 seconds. When the server begins the next round, readers keep the previous results and remain out of combat until Enter game. The three top scorers across both teams appear in their highest-scoring class alongside the personal report, five class leaders and full board. The four-second reveal shows the podium, classes, personal comparison, best team player (support and objective points plus 50 per assist) and best squad (combined score) before the full table. Green is better, red is worse, fewer deaths are better and ties are neutral. Only earned awards rain down, unless reduced motion is enabled. Last match report reopens the full interactive scorecard and cached portraits from this browser without joining a server. In solo development play choose Testing → Match → End solo test round and show results. Automated preview via `npm run test:pad -- /private/tmp/game03-results --results`.
- Next come server profiles, achievements and ranks, then a leaderboard for this server only.

## Known gaps

- Live scoreboard. Tune the class weights in real matches and verify readability on phones, physical controllers and the M1 Air benchmark. Compared with Battlefield 2042’s scoreboard, the current panel has less room for personal statistics and no objective ownership overview. Ribbons currently use original service bars. The podium uses still renders of the actual class models. Idle animation, career records, achievement unlocks and physical phone testing remain open.

- `npm run bench:bases -- 600 2` averaged 57 fps with 6.07% late frames and 58 fps over the last 15 seconds. The 60 fps target remains open. The village peaked above the 1.7 million triangle budget. Repeat the demolition test under sustained load and with live networking and audio before claiming hitch-free play. Frame times varied between runs.

- The military bases are simple shapes made in code (`render/base.js`, `render/depots.js`): no finished models, the sheet metal wears the village's boards, the command building's windows have no glass, the hangar's doors don't close, and beds, crates and containers can't be destroyed. Whoever takes an anti-air gun stands outside its dome for everyone else. Bots don't drive home to refuel: they leave an empty car. The guns are simple grey shapes with borrowed sounds, some of them look out on a slope, and bots neither man them nor go in to destroy them. Bots don't know of holes blown in a wall and go round by the gates; the small map draws a broken wall whole.
- Breach pack, detonator and proximity bomb are stand-ins made in code, and there are no clips for sticking them on: he holds them as he carries things. One on a tank's turret stays with the hull when the turret turns. Bots don't use breach packs. After his last pack only he himself sees his hands empty: others see one in them until he takes something else.
- The workbench's simplest models of the sentry gun and the anti-tank gun (lod2, and their wrecks') have lost half their barrels, so the game shows the middle ones as far as 55 and 140 m. The bases' anti-air gun is still in grey.
- The Engineer: the repair tool is a stand-in made in code, and there are no clips for putting down or mending: he holds the tool as he carries things. His gun, the Carbine, is not decided by the owner: it is the light gun's model with numbers of its own. Bots neither put down sentry guns nor repair. Glass doesn't come back with a mended wall, mended pieces keep their cracks, and one can earn points by breaking a wall of one's own and mending it. With five classes, squads of four lack one.

- Clothes and guns: the machine gun, light gun and long rifle use the rifle's clips, so the machine gun is reloaded like a rifle (its own clip is ordered from the workbench), its bipod stays folded lying down, and the left hand sits far out on the short light gun. On side 1 all classes wear the same but for Recon's bare head; on side 2 Assault and Support do. The rebels' clothes are light blue, while blue on the screen means our own side: the marks tell friend from foe, not the clothes. The frame in the scope is a still picture: its light follows day and night, not the sun.
- The transport helicopter is a first try to play with: grey blocks, no model, no wreck of its own, and it isn't in the benchmark yet. Getting to its seats has no clips, people in the hold pass through each other and can't use their weapons there, and they stand upright however it leans. Bots ride along with a person, fire the door guns and get out where it lands, but don't fly it. On a phone there is no button for the ramp. Ropes, the cable for vehicles and fuel come later.
- The tank: one is simply in the seat and out beside it. Burnt out it is the same model blackened, with the turret askew, and no parts fly off. The commander doesn't see his own arms on the machine gun. Bots don't drive it or fire the main gun; they ride as commander with a person, and shoot rockets at it. The main gun, the tracks and the turret's drive are heard from sounds made in code over the recorded engine. Its tracks press dark marks but dig no ruts, and its long barrel goes through trees. On a phone it can be driven and fired, but was only looked at quickly.

- The helicopter: one is simply in the seat, and out beside it; there are no clips for it. Bots neither fly it nor man its gun, and don't choose to shoot at it. The pilot sees it only from behind, not from the cockpit. Its rotor blows up dust but does not bend the grass. Its engine and rotor sound are made in code, its gun and rockets borrow the sounds of the machine gun and the launcher.  The glass of its canopy is made clearer here than in the workbench (`loadHeli`), so that the crew is seen. On a phone, "Jump out" lies over the health bar.

- Fast vehicle exits use the existing airborne movement and landing. They still need a dedicated bailout animation and an in-game comparison with a contemporary shooter. Hold and Toggle settings, seat swaps, and the commander panel still need a physical controller and phone playtest.

- Breaking (step 3) is on trial. Gates, stairs, eaves, rails, the pointed ends of gables and the floors round the stairs have no pieces: they are whole or gone. Rubble is always one of two heaps to a cell. Fallen slabs lie through one another where many land, and one walks through them.
- Houses have no door leaves and no furniture. Rooms are darkened by a constant, not by real light. Shots go through chimneys. A window loses its frame as soon as a piece beside it goes. Panes broken before a player joined are whole for them, and nobody breaks one by climbing through. The glass mirrors a sky made up in its shader, not the houses and trees across the street. A broken roof lets rain in, but the floor under it does not get wet. Rain falls through the roofs of cars. The stains on a wall move when a part of it falls off.
- Indoors the camera has two ways to compare (P, Village, only with --dev). Close: with his back to a wall it goes in to his eyes, and neither he nor his weapon is seen. Cut away: it shows what is behind a wall, so it is unfair against people.
- The village on the official map has 19 houses, 12 of them round a square in the middle, and no fences, gardens, wells or signs. Its roads are bare sandy ground without wheel ruts. No flag stands in the village: in simulated battles soldiers spend under a tenth of their time near the square.
- Bots walk round houses and out of them, and don't use them.
- Dropping in by a mate inside a house one lands outside, near by, without seeing them: `landing` knows only the ground. Their name still shows where they are.
- The radio speaks English only, and only about flags, the battle and the squad's orders: nobody calls out enemies yet. Past flag E the letter is not spoken, only written, with the old tone. Bots suggest only flags.
- There is no clip for running on stairs: the running clip plays, with each foot set on its tread in code. The hips and arms don't work harder uphill, and the gait is that of the flat.
- The stair clips are made for treads of 28 cm and the houses have 26, so the sole sinks up to 2.6 cm.
- The soil between the blades is drawn from noise until the ground textures arrive. The flowers are blades with a coloured head, seen within 15 m; there are no weeds or other plants.
- Grass casts no shadows of its own, ends at 70 m, and is not shown in the editor.
- Soldiers and weapons beyond 24 m use shapes the game simplifies itself when it loads. Versions made by hand in the workbench would look better for the same cost.
- Soldiers cast shadows only within about 42 m.
- Aiming, someone going aslant walks ahead (or back) with the body turned up to 45°, rather than a mix of two clips. Crouched there are only steps ahead: backwards is that clip reversed, and sideways he turns.
- Deep water stops you, because there is no swimming.
- Water mirrors the land and sky, but not soldiers, grass or buildings. Clothes don't get wet or snowy.
- Weather is for the eye and ear only: snow, mud and wind don't slow anyone or move a bullet. Prints are kept by each player's own computer, so someone who joins later doesn't see the old ones.
- The panel on T controls local previews and the distant war. Game Commander sets shared weather, time of day, player capacity, and whether bots fill empty slots.
- The aircraft and birds are simple shapes made in code, fit only for the distance they fly at. They need models from the workbench if they are ever to come closer.
- The maps' own mountains have single points that stand up like small pyramids at the foot of steep slopes: the generator's rain leaves them. The generator should smooth them for new maps; `valley` keeps its shape until its owner wants it changed.
- Cliffs wear the workbench's rock (`public/js/render/rock.js`) out to 150 m; beyond that mostly the land's own large shapes. Its edge against grass is soft, not stone by stone, the cliff itself is still a smooth surface 2 m between points, and there are no loose rocks yet. It flickers slightly more in the distance than before. From 40 m on, steep rock stands out up to 7 m further than what you collide with; it sinks back as you come near.
- Once, a value that was no number silenced the game for good. The sound now survives that and starts again by itself, and the corner says so, but which sound makes the value is not known (`tend` in `public/js/sound.js`).
- Many sounds are still made in code. Wind, rain and thunder hold up; birds need recordings, and so does the distant war, which is silent unless turned up under T. How loud each sound is at each distance was measured, not yet judged by ear in a long battle.
- The far war is a backdrop, 1.3 to 4 km off: it never comes closer and nothing in it can be reached.
- Clouds are repainted over a couple of seconds, so fast changes in them are smoothed out. Lightning lights the land evenly and casts no shadows.
- Lamplight (`render/lamps.js`): people and vehicles throw no shadow in it, one switch turns off the whole house, inner walls stop no light, a lamp can't be shot out, and bots see as well into a dark house as into a lit one. Lamps and switches are simple shapes made in code. Flares light the sky more than the ground.
- The red barrels go up as a group of three, without barrels flying about.
- Mountains' shadows are worked out once, when the map loads. While you sculpt they stay as they were until you let go of the mouse, and things built on the land will need their own.
- No shafts of light and no glow around bright things yet.
- Sculpting moves land, not water: digging beside a lake does not fill the hole.
- In a battle you drop in at your base or a flag your side holds, and simply appear there, unless you jump from the plane. With `BOTS=0` anywhere, for testing the map.
- The transport plane, the jet, the parachute, the binoculars and the flare gun are made in code. The plane holds up from a distance; inside, it is bare. All need models from the workbench.
- Falling, hanging under the parachute, looking through the binoculars, firing the flare and the jumpmaster's kick are poses set in code, not clips. There is no pack on the back, landing is the ordinary landing clip, and someone dead in the air only goes limp by a pose. The jumpmaster looks like any other soldier.
- The parachute doesn't meet trees, hills or other parachutes, and folds up as one stiff piece. Wind doesn't move a jumper.
- Nobody can shoot while falling or hanging, or shoot the plane down.
- The death camera goes through branches (only trunks stop it, as with the ordinary camera). Nobody who did it (a fall, bleeding out, his own grenade or fire): his own view stays. It shows where the enemy is until he is dropped in anew, which he could tell his squad; the owner wants it so. Killed at once, the map opens after 7.5 s instead of 1.6, or as soon as he presses the key. A Recon's sight is not drawn over it.
- The four class guns look alike (all the rifle's model, also in the bar) and differ in pace, recoil, spread, sound, magazine, crosshair and sight. The long rifle's sight is drawn on the screen, not a model, Its glint (`shared/glint.js`) is drawn over the picture, not a reflection of the sun: it shines as strongly at night and in rain. Bots see it through smoke. Each needs a model from the workbench, and the machine gun clips of its own. Classes look the same on the body. The light gun borrows the rifle's recording, played higher. In twelve simulated battles the medic has the fewest kills for his falls (0.88) and recon the most (1.15). Helping up takes a medic 2.5 s and all others 7.5 s; over it they kneel in the same clip, which comes round every 2.4 s.
- The helmet shot off is the one on the character's far model (652 triangles), taken from it as it is: its strap is stiff and it shows no hole or dent. It flies up and back whichever way the shot came from, meets the land, trunks and walls but not cars or people, and lies elsewhere for each player. In a car or the air it is simply gone. Its sounds are made in code. The hair under it shines too much in the sun: a matter of its material, for the workbench. In 36 simulated minutes each, Recons died of a hit in the head about twice as often as before (28 in 12 minutes for 14) and the others half as often, with as many deaths in all; bots do not aim for heads.
- The small map: every player is still sent where everyone is, spotted or not, so a cheating browser could show them all; the server would have to leave them out for that. Broken houses and felled trees stay on it as they were. It always turns with the player, there is no way to keep north up. Nothing tells a player that they are spotted, and the radio says nothing about it. Smoke does not hide anyone from being spotted, as it does not from bots. How long and how far (4 s, 2.5 s after a shot within 70 m) is a first guess, for the owner to try.
- Scopes are drawn on the screen, not models: the workbench's come with the class guns, and until then only the long rifle is looked through (P, Scopes, shows the others through a plain ring). The picture inside is the whole view made closer, so nothing is seen beside the tube. Holding one's breath has no sound. Sway is the player's own computer's work, so a cheating browser could leave it out. Bots don't sway either; their shaking is `shakes`.
- Shells come from outside the map, not from a tank or gun that stands somewhere. They dig no holes.
- Through the binoculars, land beyond 70 m has no grass, and far slopes look smooth.
- Bots call in fire and jump, by a guess of how often (`server/bots.js`). In simulated battles about one in five who jump is shot before landing.
- The launcher has no reload clip: the empty tube goes on the back and a loaded one comes off it. The pistol's slide doesn't move. The grenade launcher is the rocket launcher's model made shorter, held on the shoulder, with its sound played higher.
- Explosions, dust, water bursts, fire and smoke are films from the workbench (`films.js`); burning tree crowns, smoke from grass fires and what drifts off afterwards are still puffs made in code. Films are flat cards: seen from straight above they lose depth, and only the brightest fire near by lights its surroundings. A blast costs the graphics chip about 0.4 to 1.3 ms on average (puffs: 1.1 to 3.6); a grass fire 9 m away about 8 ms, as before.
- Fire burns grass and spruces only. Soldiers are hurt by it but don't catch fire and have no pain animation for it. Bots go round it and run out of it. Smoke hides nothing from anyone but the eye and doesn't choke. Burnt trees keep their shape and lose needles; a big fire lights its surroundings from one point. Flames are drawn by a shader until the workbench's fire loop arrives.
- A blast scorches the ground and burns the grass away, but digs no hole. The marks are kept by each player's own computer, so someone who joins later doesn't see them.
- Bots fight on foot with the rifle, grenades, the launchers (rockets against cars; grenades also at people behind something) and the two packs. They drive the patrol car to flags and ride along with friends and people, but don't shoot from it. They don't use the pistol or talk, all play equally well, and see nothing of smoke. In simulated battles about one car trip in fifty gets stuck for a while. Their skill is one guess (`skill`, `wide` in `server/bots.js`) until people have played against them.
- Both sides are the same soldier; the enemy's clothes are only tinted. They need a uniform of their own from the workbench.
- Flags and bases are placed by rule where the ground is open, and can't be moved in the editor yet (a map may carry them in `meta.battle`, as the one with the village does). There is no small map while playing, and you can't choose your side: two friends who land on different sides can't get together.
- The squad's leader can only pick a flag: no "attack", "defend" or "come to me", and nothing is spoken. Whoever is alone in a squad has three bots who follow; they walk in a fixed pattern and don't talk or point out the enemy.
- On `valley` without the village the north-east base wins more often (47 tickets ahead after 7 minutes, over 48 simulated battles). The sides change ends after each battle, which makes it even over two; a layout that is fair by itself needs flags placed by hand.
- When a bot makes room for someone, it vanishes, a dead one first.
- Recorded sounds (`assets/sounds`) cover the weapons, blasts, bullets, steps, reloads, grenades, the car, fire, hits, flags, wind, rain and thunder. Birds, falling trees, rushing water, the plane, parachutes and the far war are still made in code. The owner has approved the first pack (combat), with the raw takes for the rifle and the middle blast; the others wait for a verdict, one by one (New and Old under O, where the game is run for testing), and so does the new gear rattle (`run_gear`), which is played quietly. A pack he turns down goes out of `PACKS`, `LEVEL` and `sources.json`. `rifle_shot_loud`, `rifle_shot_heavy` and `blast_medium_heavy` are saved for the class weapons and heavier blasts, so keep their files. All decoded they take 48 MB, 15 of them wind, rain and thunder.
- There is no firing animation: the weapon and spine are pushed back in code. Getting up after being helped goes from lying straight into rising from a crouch: there is no clip of its own for it. A helper who has to get to the other side walks over the body. The dead vanish when they drop in again.
- Hit areas are rounded bars measured from the skeleton for five stances, not the exact pose: an arm held out can be missed, and leaning isn't followed.
- Flash, dust and tracers are shapes made in code; textures are asked of the workbench. The flash lights the air at night, not the ground or soldiers. Gunshots are made in code and need recordings.
- Recoil is worked out in the player's browser, so a cheater could remove it. Where shots scatter is the server's.
- Bullets stop at the first thing they meet: nothing is shot through, and they don't ricochet. Rounds are only filled up by dropping in again.
- Not tried: a real fight over the internet between two people. Late hits are tested with made-up delays only.
- The medpack and the ammo pack are plain boxes made in code (`render/packs.js`), held in a pose without a clip, and put down without a movement of the arms; a pack can't be shot to pieces. Of what flies out of the ammo pack, the belt box, rocket and launcher round are made in code too, and the long rifle's magazine is the rifle's, cut short; only you see your own refill, not that of others. Models, clips for both and a reload clip for the launchers are asked of the workbench. How much they heal and fill is a guess until people have played with them.
- Direct gun changes play the stow and draw clips at triple speed (0.93 s between rifle and pistol, 1.12–1.18 s with the launcher). Dedicated faster clips would look better. Other draws and stows still play at double speed.
- E gets you up and in and out of cars. Doors and ammunition come with those features, and need clips.
- Helped up while he still lies flat (before he has sat up), he is turned over to the clip's first pose in a quarter of a second, which looks hurried. The helper's half step back is a glide without a step of its own.
- Lying down is for the rifle only: pistol, launcher, grenades and binoculars get him up to a crouch until there are clips for them. Crawling sideways he turns and crawls ahead; turning on the spot borrows the crawl, so his legs slide a little. On rough ground he lies along a flat plane, and an elbow or a boot may sink in or hover. Grass hides him from bots by a rule of thumb (`inGrass`), not by the blades that are drawn. Looking up more than about 20 degrees the view goes to his own eyes, without hands or rifle in it, since the ground leaves no room behind him. Bots don't lie down themselves yet.
- Getting in by the driver's door of a standing car takes the whole clip (2.3 s, at twice its speed). Every other way in, and into a car that rolls at up to 27 km/h, is a hop of 1.2 to 1.6 s: a leap to the sill that is only blended, then the end of the driver's clip, mirrored on the right. The gunner goes in by a rear door. Clips made for running alongside and leaping on, for the back doors and for the hatch would be better. Getting out is only seen for the driver of a standing car (1.7 s); else it is instant, and passengers sit in a fixed pose. His hands are up to 4 cm off the door and don't follow the wheel.
- The car's handling needs another round: driven by the owner on 2026-12-23, it was better than before but not good enough yet. On 2026-12-24 it got what the owner missed: it starts on slopes up to about 38 degrees (13 before) and reaches 50 km/h in 3.0 s (3.5). The kind of ground makes no difference to its grip yet: mud, snow and rock hold like dry grass.
- The car takes damage from blasts only, not from bullets or crashes, and can't be repaired. Its wreck is a model of its own; the bonnet, doors and two wheels that fly off are for show, land differently for each player, pass through soldiers, cars and the wreck, and hurt nobody. Seen for the first time when it already lies there (joining late), or blown up more than 160 m away, the wreck has all its parts on. Close up its texture is soft, and it can touch the ground in sharp dips. Nobody shoots from it, and the ring on its roof has no gun. Ground is the same grip everywhere: mud, snow and rain don't slow it yet. Skidding has dust and torn-up ground, but no sound of its own beyond the hiss of the handbrake; snow shows only the tyre tracks.
- One kind of tree, spruce, planted by rule: trees can't be placed by hand in the editor, and bullets don't fell them (blasts do).
- A felled tree bends at the stump instead of splintering. The car doesn't push branches aside: it goes through them while the tree comes down. A lying trunk stops neither soldiers nor bullets, and hurts nobody it falls on. Trees stand again after ten minutes, when nobody is within 160 m.
- Thick woods cost the graphics chip about 3.5 ms a frame standing in them alone.
- Mobile Auto starts on Low with a 650,000 or 920,000 pixel cap. An iPhone 13 mini measured 9 fps in combat at 60% sharpness on the first pass. Retest the lighter soldier, 576 px clouds, smaller shadows and earlier detail transitions against that baseline. Check close character detail, foliage coverage and sustained fps over ten minutes with 32 players.
- Mobile geometry check on Valley in Chrome, 844×390, camera (81.71, 4.159, 201.434) looking along +Z, 62° vertical field of view, grass 2.8. Visible terrain, grass and distant mountain triangles fell from 108464 / 52890 / 28800 to 66704 / 26462 / 8640. This excludes shadows and other objects. Check wider grass blades, distant terrain changes, shoreline seams and flatter rock detail on the phone.
- iPhone 13 mini on Valley with 32 players showed 23 fps over 600 frames, 11 fps briefly and 600 late frames. The mobile comparison build uses animated falls and skips physical wreck debris. Use ?rapier=1 for the control. Compare in similar fights before deciding whether to keep this tradeoff. Graphics now averages simulation, physics, actors, effects, scene preparation and drawing over the same frames as processor time.
- With animated falls the next phone sample averaged 25 fps (17 fps in the slowest 1%, all 600 frames late). Drawing took 16.9 ms including possible WebGL waits, scene preparation 4.4 ms and actors 4.1 ms. Conditions differed, so the cost of ragdolls is still unknown.
- Mobile now keeps the scene and soldier container transforms fixed so skipped poses stay skipped, spreads future terrain shade over more frames and tries single-sample rendering. Compare ?msaa=1 in the same fight for flickering trees, thin edges and frame times. Chrome emulation confirmed that between poses a 10 cm move shifted the skin and muzzle together. Revisit after the land changes. Repeat a ten-minute 32-player Valley fight on the iPhone 13 mini with the latest shader warm-up and cheaper distant falls. Compare animated falls with `?rapier=1`, record loading time, slowest 1%, late frames and sustained fps, and check controller reconnects. The latest build felt better to the owner, but sustained 60 fps remains unverified.
- Rocks and plants to come (spruces not counted) may together take 1 ms of graphics time and 100,000 triangles, shadows included: the owner's limit.
- Heavy shells landing one after another within 9 m still take the graphics chip about 17 ms (M1 Air, High, 2211x1039; 12.4 at 9 to 17 m, rockets 11). The 32 ms noted earlier was a reading, not a cost: a picture just over 16.7 ms waits for the screen's next turn, and the clock counts the wait.
- Something hit above the ground gets a burst of its own, but the ball that turns to smoke is the film made for the ground, so it always rises straight up. A film made for hits on walls and vehicles would be better (workbench).
- The graphics panel has no button yet that tries each part in turn and lists what it costs. Low still draws the ground with all its detail.
- Baking the ground's noise adds about half a second to loading on the M1 Air; it could be saved as files instead.
- A gamepad doesn't rumble and has no aim help, and with only a gamepad the sound may wait for a click. Everything was gone through with a made-up gamepad (`npm run test:pad`); nobody has tried a real one yet.
- The buttons on a touch screen can't be moved or changed. Two actions share a gamepad button only where the game does it itself (Reload and Use). Whether hints show and what the keys do is kept in the browser, not between computers.
- A score is remembered only until the battle ends, and only while the server runs.
- A limp body is for show: each player sees it lie a little differently, up to 70 cm from where the server has it while they lie limp; once up on an elbow, exactly there. On a slope the server's body is level, so a shot at the head or feet can miss.
- Limp bodies ignore water and standing soldiers, and don't jerk when they are shot again. The weapon stays in the hand.
- At most eight bodies fall at once, and none beyond 80 m: the rest use the `downed` clip.

## The ragdoll: how it works

- `shared/physics.js` holds the Rapier world: the land with the same triangles as `heightAt()`, the course as drawn, and whatever moves. The page loads Rapier in the background (about 1.6 MB compressed); until then soldiers fall by the clip.
- `public/js/render/ragdoll.js` starts from the pose on the screen when someone goes down or dies. Bodies move the bones; once they lie still they leave the physics and the pose is kept, so lying there costs nothing. Then the bones ease into the clip that sits up.
- Body shapes, weights and joint limits come from the workbench's ragdoll file. Wrong ones are corrected there.
- `LEAD` sets how the body is led. The legs keep some tension, or a runner ends folded on his knees. Each physics step runs in two halves, or an arm caught on the stairs bends too far.
- The `-compat` package needs no build step. Its classes have no limits for ball joints, so we call the joint set under them (`rawSet`): run `test/physics.test.js` after every Rapier update.
