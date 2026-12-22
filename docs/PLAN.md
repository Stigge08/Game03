# Plan

The goal: teams with bots filling empty places, fighting over big believable maps (mountains, lakes, rivers, villages) on foot, in vehicles and in the air, with destruction and lots of physics. In a browser, on a hosted server, at 60 fps on a MacBook Air M1. Gameplay, environments and everything else aim for AAA quality; [AGENTS.md](../AGENTS.md) says what that means, and no step is done below it.

| # | Step | Done when | State |
|---|---|---|---|
| 1 | **Connection.** fieldkit, the soldier, two players | Works on a hosted server | Works locally; not hosted yet |
| 2 | **Terrain editor.** Random land, sculpting, saving, playing | You have made a map you like | Built; waiting for your verdict |
| 3 | **Animation test.** Every clip on a map | You have approved each clip | Built; waiting for your verdict |
| 4 | **Combat.** Shooting, health, ragdoll deaths, hit reactions | A fight between two players feels good | |
| 5 | **Nature.** Trees, grass, rocks, better water and shores | It holds up beside a current AAA game, at 60 fps on the M1 Air | Grass, water, light and haze built, waiting for your verdict; trees, rocks, plants and ground textures asked for |
| 6 | **Physics and destruction.** Loose objects, buildings that break and fall | Players see the same collapse | |
| 7 | **Villages and roads** in the editor, from workbench assets | A village can be placed and fought over | |
| 8 | **Battle.** Teams, squads, capture points, bots | A full match with bots is fun alone | |
| 9 | **Vehicles.** Ground, then air; bots use them | | |
| 10 | **More movement.** Climbing, sliding, prone, swimming | | |

Every step ends with a ten-minute run of `/bench.html` (32 soldiers) on the M1 Air. Draw calls stay under 1000 a frame with 32 soldiers: about 820 on average since the weapons' pieces are joined when they load (they were about 2,350 of 2,858).

### Frame-rate baseline

Ten minutes of `/bench.html` on the MacBook Air M1, 32 soldiers. Compare new runs with this one, at the same window size.

| Date | Commit | fps, first / last 15 s | Slowest 1% | Late frames | Submit | Animation | Draw calls, max / average | Triangles, max | Pixels | Browser |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `8c9ca0a` | 60 / 59 | 53 fps | 0.48% | 6.8 ms | 1 ms | 3068 / 2857 | 1,501,062 | 2019x1138 | Chrome 159 |
| 2026-12-23 | `2c8d1b7`, with grass | 60 / 60 | 56 fps | 0% | 3.4 ms | 1.1 ms | 581 / 538 | 1,043,560 | 2197x1046 | Chrome 159 |

No trees, buildings, vehicles or network work in it yet, so the room that is left is for those. The graphics chip took 7.7 ms a frame in the second run (14.4 in the slowest 1%).

## To decide before it gets expensive

- **Physics engine** (before step 4). Ragdolls and loose objects need one; Rapier is the likely choice. The server decides what matters (what broke, where a vehicle is), and small debris is only for show.
- **Hosting** (step 1): where the server runs.

## Asked of the asset workbench

- Clips: sprint, strafing and walking backwards, ready poses for pistol and launcher, reviving someone, launcher reload, swimming, high vault and mantle, ladder, leg hits. (Sent to the workbench session.)
- Ground textures, trees, rocks, bushes and ground plants (step 5), with distance versions. (Sent.)
- Then: the first buildings, made of parts that can break (steps 6 and 7).

## Known gaps

- The soil between the blades is drawn from noise until the ground textures arrive, and there are no flowers, weeds or other plants in the grass.
- Grass casts no shadows of its own, ends at 70 m, and is not shown in the editor.
- Soldiers and weapons beyond 24 m use shapes the game simplifies itself when it loads. Versions made by hand in the workbench would look better for the same cost.
- Soldiers cast shadows only within about 42 m.
- Sprint is the run clip played faster, and walking backwards is the walk clip reversed.
- Deep water stops you, because there is no swimming.
- Water mirrors the land and sky, but not soldiers, grass or buildings. There is no sound of water, clothes don't get wet, and boots leave no wet prints.
- The time of day and the weather are fixed. Clouds are flat and soft-edged, and their shadows drift over the land but do not match the clouds you see.
- Mountains' shadows are worked out once, when the map loads. While you sculpt they stay as they were until you let go of the mouse, and things built on the land will need their own.
- No shafts of light, no glow around bright things and no colour grading yet.
- Sculpting moves land, not water: digging beside a lake does not fill the hole.
- Players can drop in anywhere, at any time (M), and simply appear there. For testing the map; step 8 decides where and when, and gives it a proper arrival.
- Grenades and hits are for show; nothing does damage yet.
- The ragdoll file from the workbench is copied but not used.
- Going down ends on the front but getting up starts on the back: the ragdoll in step 4 goes between them.
