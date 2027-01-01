# How work is done here

For everybody who changes this repo, person or agent. The rules themselves are in [AGENTS.md](../AGENTS.md).

## One feature, from wish to main

1. **Look.** Read the page for the area (table in AGENTS.md), find the files with `grep -i <word> docs/rules/files.md`, and read how the nearest existing thing does it.
2. **What hangs on it?** Who else asks the function you change (`grep -rn name shared server public/js`)? Does it run on both ends, go over the wire, need bots to do it too, a line in the Testing tab (P), a note for controllers?
3. **The smallest whole change.** It works for people and bots, on any map, or it is not whole. Nothing else gets tidied on the way.
4. **Check,** see below.
5. **Play it.** `npm run dev`, set it up with P, and look at it beside a recent AAA game.
6. **Write it down.** The page for its area if a rule changed, `docs/rules/files.md` for a new file, "Known gaps" in `docs/PLAN.md` for what is missing.
7. **Report:** what changed, what was checked and how, what was not, what is left.

## Checks

| When | Command | Takes | What |
|---|---|---|---|
| After every change | `npm run check` | 3 s | Names, imports, who may use whom, nothing for one map only, assets and links there, files described, engine and assets untouched, a server starts and hands out every page and module |
| While working | `node --test test/<what you touch>.test.js` | seconds | Its own tests |
| Bots, vehicles, rules or land changed | `npm run battles` | 70 s | Bots play every official map and new ones; the referee says what looks broken |
| Menus changed | `npm run test:pad` | a minute | Everything by gamepad alone |
| Before a merge | `npm run check:all` | 5 min | All of the above but the gamepad, all tests, the engine's tests, the 32-player benchmark |
| Maintenance | `npm run check:report` | seconds | What nobody uses, twins, sizes, old branches. Only to look at |

`✗` has to be put right. `·` is a hint and stops nobody. There is no build: the files go out as they are, so "the build" is that a server starts and every module loads. There is no formatter either, and none is wanted for its own sake: it would touch every line other agents are working on.

Heavy runs (all tests, battles, benchmark, a browser on the graphics chip) take turns on one computer: `check:all` takes `/tmp/game03-gpu.lock` by itself; for anything else `mkdir` it before and `rmdir` it after. None while the owner plays.

GitHub runs `npm run check`, the tests and the benchmark for every pull request and every push to main, and the battles on main.

## Branches

- `feature/<what>` for something new, `fix/<what>` for a fault, both from a fresh `main`. One job, one branch, one agent, one copy: `git worktree add ../Game03-<what> -b feature/<what> main`, then `npm ci`.
- Branches live for days, not weeks: bring `main` in (`git merge main`) before you ask for the merge, and check again if it moved.
- The owner says yes to each merge. Then: `git merge --no-ff feature/<what>` on an up-to-date `main`, and push. A pull request is for when somebody else is to look at it first; say there what changed, what was checked and what is left.
- **Every merge ends with cleaning up** (the owner's rule of 1 January 2027). When main is pushed: stop what you started in that copy, then `npm run clean -- feature/<what>` from the main copy. It takes away the branch and its copy, and refuses if something would be lost (not on main, not committed, map backups, profiles, a program running there). Then look at what it names; don't force it.
- Only the branch you merged: one that somebody has just begun looks merged too. What others left is for the maintainer to list and the owner to decide.

## Several agents at once

- Agree who does what before starting, by area (the table in AGENTS.md). Two agents in `shared/sim.js`, `shared/protocol.js`, `public/js/main.js` or `server/testing.js` at once means conflicts: one after the other.
- `VERSION` in `shared/protocol.js`: whoever merges second takes the next number.
- Files you did not change but that show as changed belong to somebody else: leave them.

## Handing over

Write it where the next one looks, not only in the conversation: the branch and its last commit; done, left and next step; what was checked and what not; traps you fell into (in the page for the area, if they will last).

## Updating the engine or the assets

1. Make a branch.
2. `npm run update-engine` or `npm run update-assets` (add `-- <commit>` for a certain version). It lists what changed.
3. `npm test`, and for the engine also `npm run test:engine`. A changed animation fails `test/clips.test.js`: update `shared/clips.js` to match.
4. Play it, then commit the files and `sources.json` together. To go back, revert that commit.

A new asset needs a line under `assets.packages` in `sources.json`.


## Looking after the repo

The maintainer ([.claude/agents/maintainer.md](../.claude/agents/maintainer.md)) does it; in Claude Code: "use the maintainer agent".

| When | What |
|---|---|
| Before a large job | `npm run check` on a fresh main, so that old faults are not taken for new ones |
| After a feature | Are its page, its files and its gaps written down? |
| Before a merge | `npm run check:all`, and the maintainer reads the difference |
| After a merge | `npm run clean -- <branch>` by whoever merged; the maintainer sees that nothing was left |
| Before a release, and every few features | `npm run check:report`, and a short list for the owner |

Keep it light: what is only ugly waits until somebody works there anyway.
