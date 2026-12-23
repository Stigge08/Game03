# Game03

A browser multiplayer combined-arms game. So far: a map editor for terrain, and maps you can walk with others while trying every soldier animation.

## Run it

Needs Node 20 or newer; `npm test` needs 22.

```sh
npm install
npm run dev     # the game: http://localhost:8080   the editor: http://localhost:8080/editor.html
npm start       # for others to join: prints the addresses on your network; no editor
npm test
```

`MAP=<name>` picks the map, `PORT` the port. The first `npm start` takes longer: it compresses the files once.

## Make a map

Open the editor, press **Randomize** until you like the land, and tick what to keep (land, mountains or water) while you randomize the rest. Sculpt by hand, name it, and press **Save and play**: everyone in the game moves to the new map.

## Test the animations

Choose where to drop in on the start screen, or press **M** in the game to drop in somewhere else.

Press **Tab** in the game for a list of all 37. Most also come from playing: walk the course in front of you. Hold **Space** towards a wall to vault it.

## Time and weather

A day takes 26 minutes and a night 11, and the weather changes every few minutes, the same for everyone. Press **T** in the game to pick an hour or a kind of weather for yourself, to set the sound volume, and to choose how much war goes on in the distance (0% turns it off) and how loud it is.

## Benchmark

`npm run bench` tests 32 players in about a minute: a real server with 32 connected players, then the same fight drawn in Chrome (which must be installed). It needs Node 22 and is the same test GitHub runs on every pull request. Close heavy programs first.

It can't measure frame rates. For those, run `npm run dev` and open http://localhost:8080/bench.html on the computer you care about; the longer runs show, minute by minute, whether it slows down when hot.

## More

[AGENTS.md](AGENTS.md): structure, rules, and updating the engine and assets. [docs/PLAN.md](docs/PLAN.md): what comes next.
