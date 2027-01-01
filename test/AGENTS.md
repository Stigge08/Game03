# test/

`node:test`, one file for each part: `<part>.test.js`. All of them: `npm test`.

- A place, house or road you need: `maps/valley.g3map` in this folder, which never changes. Never an official map by name; `official.test.js` checks whatever official maps there are.
- Better still a made-up map (`blankMap`) with just what the test needs.
- Never let a test of bots hang on one roll of the dice: give several seeds.
- A fault that was found gets a test that fails without the repair.
- Ask for what a player would notice, not for how it is done inside.
