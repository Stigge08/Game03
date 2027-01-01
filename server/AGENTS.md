# server/

The match as it really is: it decides, browsers only ask. Node only, no DOM, no Three.js, nothing from `public/`.

- Nothing of a match outside its `Game`: several run side by side (`matches.js`).
- Bots make up input and nothing else; page: [docs/rules/bots.md](../docs/rules/bots.md). Modes, squads, matches: [docs/rules/modes.md](../docs/rules/modes.md). Hits and blasts: [docs/rules/combat.md](../docs/rules/combat.md).
- Work in lumps is spread over ticks in slices: 16 ms is all there is.
- After a change here: its tests, then `npm run battles`.
- `testing.js` is the largest file: new lines go in the right group, whole new kinds of test in a file of their own.
