# Game03

A browser multiplayer combined-arms game. So far: a map editor for terrain, and maps you can walk with others while trying every soldier animation.

## Run it

Needs Node 20 or newer.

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

Press **Tab** in the game for a list of all 37. Most also come from playing: walk the course in front of you. Hold **Space** towards a wall to vault it.

## More

[AGENTS.md](AGENTS.md): structure, rules, and updating the engine and assets. [docs/PLAN.md](docs/PLAN.md): what comes next.
