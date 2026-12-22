# Handover: Windows PC to MacBook Air

Written 2026-12-22 for whoever continues this game on the Mac, person or agent. It holds what the code and the other documents don't say. [AGENTS.md](../AGENTS.md) has the rules and [PLAN.md](PLAN.md) the steps. Delete this file when it is out of date.

## Who works where

- **Game03** moves to the MacBook Air M1, the computer it has to run on at 60 fps.
- **Game-Asset-Workbench** stays on the PC. Its exports reach this repo only through GitHub: push there, then `npm run update-assets` here.

## Set up the Mac

Git, Chrome, and Node 22 or newer (the game runs on 20, the benchmark needs 22).

```sh
git clone https://github.com/Stigge08/Game03.git
cd Game03
npm install
npm test
npm run bench
```

Run `npm install` again after switching to a branch that adds a package, such as `feature/rapier`.

## Where the work is

| Branch | Holds | State |
|---|---|---|
| `main` | Editor, valley map, animated soldier, benchmark, stairs, grenade sequence | 17 tests pass; the benchmark action passed on pull request 1 |
| `feature/rapier` | Rapier physics and the soldier's ragdoll | Made in another session; its own notes are in PLAN.md and AGENTS.md on that branch. If it isn't on GitHub, it is still only on the PC, in `C:\GitClones\Game03-rapier` |

`feature/benchmark` and `feature/stairs` are merged and can be deleted.

## Do first

1. **Measure the Mac.** `npm run dev`, open http://localhost:8080/bench.html, and do the 10-minute run. The M1 Air has never been measured. The PC (GTX 1070, 1440x900, 30 seconds) got 41 fps, slowest 1% 30 fps, about 2,800 draw calls a frame.
2. **Cut the draw calls**, from about 3,000 to about 1,000. Likely cause, not proven: each soldier carries about 54 weapon meshes (rifle 21, launcher 15, pistol 10, two grenades 8), each drawn on its own. The idea is to merge each weapon's meshes by material when it loads, in `loadSoldierAssets` in `public/js/render/soldier.js`. Keep `magazine` apart (it moves in a reload) and keep the `muzzle` marker (aiming reads it).
3. **Merge `feature/rapier`** when its pull request passes. It raises the animation time close to its limit on the PC.

After that the owner chooses: combat (step 4) or nature (step 5).

## Decided by the owner

- Use fieldkit's networking; don't fork Gridline.
- Maps within 512 m of the middle are big enough. Terrain comes first in the editor, assets later.
- 32 players is the aim, and every pull request is tested with 32.
- Stairs are walked at 0.95 m/s, though the clips were made for about half that.
- A grenade throw is stow, throw, draw.
- Going down ends prone and getting up starts on the back; the ragdoll goes between them.

## Waiting for the owner

- A verdict on the terrain editor and on each animation (steps 2 and 3).
- Where to host. Only the local network has been tried.

## How the stairs work

The clips fit the treads only when played by place, not by time. `stairPlace` in `public/js/render/soldier.js` holds the method:

- The clip takes over at 0.8 of the stride before the first step and lets go at the same point after the last. Every step repeats with the feet swapped, so 0.3 works as well; the nearer one is used.
- The walk before it is stretched or shortened a little to arrive there.
- The body is drawn on the clip's own line, up to about 15 cm from `s.y`. Anything attached to the body should use the bones' positions.
- `sim.js` slows a soldier from 0.7 m before the ramp. With less, a sprinter's foot goes into the first step.

Checked in a browser by comparing each foot bone (`ball_l`, `ball_r`) with the tread under it in every frame. At walk, run and sprint, and when stopping or turning, no foot went more than about 7 cm into a step; a planted foot's bone sits 2.8 cm above its tread. Those scripts used Playwright and are not in the repo. Repeat the check if the stair clips, their `entry` or the stair speed change.

## Asked of the workbench

The clip list in PLAN.md, plus a stair clip made for about 0.95 m/s or faster (our suggestion, not the owner's request).
