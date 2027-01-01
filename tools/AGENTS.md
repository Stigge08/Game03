# tools/

Helpers for whoever works here; nothing of it runs in a match.

- `check.js` and `check/`: the repo's own rules. `battles.js`: bots play, the referee watches. `bench/`: the 32-player benchmark and its limits (`budgets.json`, loosened only on the owner's yes).
- `make-*.js` write maps to `maps/custom/`, never to `official/`.
- A tool says at its top what it does and how it is started, and has a name in `package.json` if it is used more than once.
- What takes the graphics chip or all processors takes `/tmp/game03-gpu.lock` first. Close every browser it opens.
