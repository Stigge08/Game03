# Last Resort implementation and handoff

Owner decisions override the initial proposal. Breakthrough only, never Conquest. Only vehicles inside the impact zone are destroyed.
Surviving vehicles stay usable anywhere, including forward positions. No new attacker vehicles after impact, including forward and carrier spawns.
The lock ends at round swap because the sides exchange roles. Normal objective and ticket rules always decide the result.

## Stages and acceptance checks

1. Install a visible upright temporary missile at each base. Derive positions from map data, including offshore starts.
   Keep the model separate from flight effects for the Asset Workbench replacement. No edits to assets or official maps.
2. Breakthrough gives tickets only to attackers. Use 75% aggregate attacker progress on the open final sector as the proposed trigger.
   Offer once to a random connected human defender, including players awaiting deployment. Never bots.
   Server validates identity, role, round, deadline and a single decision. Transfer on disconnect. Decline or ten-second timeout closes the offer.
3. Show Yes/No, hold to confirm, support keyboard, pointer, gamepad and split screen. Broadcast launch and countdown, map marker and siren.
   Synchronize from server ticks for spectators and late joins. Launch vertically, curve over the map, descend and impact after 15 seconds.
4. Impact at attacker HQ. Use a bounded blast, flash, delayed boom, shockwave, debris, smoke column and mushroom cap lasting up to 180 seconds.
   Keep damage authoritative. Test both sides of the radius including airborne vehicles. Do not propagate vehicle damage outside the zone.
5. Destroy base structures and defenses, scorch terrain and leave wreckage. Keep infantry deployment safe.
   No changes to saved terrain or permanent player data. Reset all effects and damage at round change.
6. Evacuate bots near impact. Keep surviving vehicles usable. Stop bots waiting for replacements.
7. Test both rounds, no players, wrong player, declined prompts, late joins, duplicate messages, all maps, carrier starts and Conquest exclusion.
   Check dev-only preview, 32-player performance, full battles, gamepad and split-screen. Record outstanding items below.
8. Replace temporary visuals when the Workbench delivers the missile, tower, launch platform, wreck and effect textures.

## Handoff

Work on feature/last-resort. Check git status and tests before resuming. No merge or commit without the owner asking.

### First playable pass

- Protocol 99. Push.lay resets the strike. Push.update calls advance and the server accepts C.RESORT only from the chosen defender.
- Gameplay and the visual editor preview share headquarters and LaunchSites. The editor preview is non-destructive.
- Garage supply, home and landing checks block new attacker vehicles after impact. Never globally remove surviving vehicles.
- Run the Breakthrough and garage tests, then npm run check:all. Use the dev editor's Preview strike for visual inspection.
- Still needed: final Workbench art, launch collision, a physically devastated crater and trees, and carrier hull destruction.
  Carrier decks remain solid. Validate infantry evacuation and gamepad interactions in live multiplayer. No real device measurements yet.
  A fast final capture can beat the 15-second flight. Balance the trigger with the owner before changing victory rules.

### Verification on 2027-01-02

- npm run check:all passed 837 game tests, 79 engine tests, bot battles and the standard 32-player benchmark.
- Isolated server simulation across the three official maps destroyed 16 vehicles inside the zone and left 26 outside at original health.
  Each struck military base lost 40 structures. The lock cleared on round reset.
- Chrome connected to an isolated local match with forced final-sector pressure. The selected defender held Y, the server launched,
  and the client received the impact warning without reported server faults or browser errors. Editor launch and cloud preview inspected.
- Benchmark does not exercise the cloud directly. Smoke still has visible lobes. Compare against a recent AAA reference before final art signoff.
  Verify simultaneous human clients, carrier logistics, split-screen controls, and a full round with the strike triggered naturally.
