# Game03

A browser multiplayer combined-arms game. So far: battles over six flags with bots in every empty place, weapons, explosions, fire, skydiving, artillery to call in, a car, a battle tank, an attack boat, an amphibious transport, an attack helicopter, a transport helicopter, weather, and a map editor.

## Run it

Needs Node 20 or newer; `npm test` needs 22.

```sh
npm install
npm run dev     # the game: http://localhost:8080   the editor: http://localhost:8080/editor.html
npm start       # for others to join: prints the addresses on your network; no editor
npm test
```

The first map is drawn by lot among the official ones; `MAP=<name>` picks it (from `maps/official/` or `maps/custom/`; `MAP=valley-old` is the map before it got its military bases, kept to compare with), `PORT` the port, and `BOTS` how many soldiers fight in all, people and bots together (32; `BOTS=0` turns the battle off). The first `npm start` takes longer: it compresses the files once.

## Make a map

Open the editor, press **Randomize** until you like the land, and tick what to keep (land, mountains or water) while you randomize the rest. Sculpt by hand, name it, and press **Save and play**: everyone in the game moves to the new map.

The maps everyone plays are in `maps/official/`. The editor opens them but saves what you change as your own, in `maps/custom/`. Saving over one of your own keeps the last ten versions, listed with their time under **Earlier versions**. **Make official** moves yours to the official ones, under its own name or in place of another.

## Controls

| | Keyboard and mouse | Gamepad | Phone |
| --- | --- | --- | --- |
| Move, look | WASD, mouse | Left stick, right stick | Left thumb, drag on the right |
| Fire, aim | Left, right mouse button | RT, LT | Buttons; drag on Fire to look too |
| Your class's gun, pistol, launcher | 1, 2, 3 or the wheel | D-pad left, up, right | The bar at the bottom |
| Medpack (Medic) or ammo pack (Support): thrown ahead with the left hand | 4 | Press the right stick | Tap the slot |
| Grenade | G | LB | A button |
| Smoke grenade | J | Hold LB | Hold the grenade button |
| Binoculars (Recon) | 5 or B | Press the right stick, and again to put them away | The bar |
| Repair tool (Engineer): hold fire on a vehicle or a broken wall | 4 | Press the right stick, and again to put it away | The bar |
| Sentry gun (Engineer) | V | D-pad down | The bar |
| Breach pack (Assault): take it out, then fire sticks it where you aim. Aim changes to the detonator and back; with it fire sets them all off | V, and again to put it away; right mouse changes (detonator also 4) | D-pad down, and again to put it away; LT changes | The bar |
| Proximity bomb (Recon): take it out, then fire sticks it where you aim | V | D-pad down, and again to put it away | The bar |
| Last weapon, put away | Q, X | Y (the two weapons used last), hold LB and press the right stick | Last, Stow |
| Reload, use (hold to help someone up) | R, E | X for both | Buttons |
| Sprint | Shift | Press the left stick | Run button |
| Jump (hold to vault), crouch | Space, C | A, B | Buttons |
| Crouch only while held | Ctrl* | | |
| Lie down, with your class's gun (crouch key again: up to a crouch) | Z, or hold C | Hold B | Hold the crouch button |
| Map, menu | M, Esc | View, Menu | Top right |
| Score | Hold Tab | In the menu | In the menu |

\* On a Mac always. On Windows and Linux only in full screen, in browsers that let a game hold the keys (Chrome, Edge): otherwise Ctrl+W would close the tab.

D-pad down is for a class's special equipment: the Engineer's sentry gun, the Assault's breach packs and Recon's proximity bombs.

These are the standard keys and buttons. Under **Controls**, on the start screen or in the menu while playing, a drawing shows what each does, and you can change them: choose one and press the key you want. A key that is taken changes places with the old one. There you also find look speed, and **Hold** or **Toggle** for aiming and sprinting, separately for keyboard and mouse, gamepad, and touch, and whether hints for keys and buttons are shown.

Everything can be done with a gamepad alone: the cross or left stick moves, A chooses, B goes back, LB and RB change tab.

**Esc** (Menu on a gamepad) opens the menu: Game, Commander, Controls, Graphics, Sound, and Testing with `npm run dev`. **Exit to main menu** gives your place to a bot at once. If you come back to the same battle you get your side and score again. **Quit game** on the start screen closes an installed game; an ordinary browser tab you have to close yourself.

**Your side:** the map you drop in on lets you choose the Iron Division, the Rebels or chance when you join, and change later (at most once a minute). A bot takes your old place and your score goes with you. People who join are always put together, in the same squad while it has room, against the bots. Without bots in the match the sides are kept even instead. In split screen each player changes with Use (X on a gamepad) while choosing where to drop in.

In a car:

| | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Get in (also a car that rolls slowly past), get out | E | X |
| Drive, steer | WASD | RT, LT, left stick |
| Handbrake, horn | Space, left mouse button | A, press the right stick |
| Change seat | 1–5, or Q for the next | Y |

When you board a friendly vehicle, a bot yields the driver or pilot seat to you at the controls. It moves to a free seat or gets out if full. Once aboard, you can swap seats with bots. On a phone, use **Seat** to cycle and **Get out** to exit. You can bail out while moving if there is room beside the car. A fast exit carries the car’s momentum into the landing.

In a transport helicopter (each side has one by its base):

- Walk up the ramp at the back into the hold, walk or jump in by an open side door (or press E there), or E at the front door for the pilot's seat. The guns are taken and left from inside the hold. Ten places: a pilot, two gunners, seven in the hold.
- The pilot flies it like the other helicopter, but it is 27 m long with its blades and needs that much room to land. The ramp opens by itself when it lands and from 95 m up, and shuts at take-off and below 80 m; V (cross down on a gamepad) opens or shuts it whenever anybody aboard likes. The side doors are open on the ground and up to 20 m, and shut above that; N (LB), or E beside one, opens and shuts them for everybody aboard but the pilot. Opened while their lamps are red they shut again after 4 seconds. The green band on the height meter, up to 20 m, shows where the ropes reach the ground. On a phone there is a button for each.
- In the hold you walk about while it flies. E takes the seat or gun beside you; by the ramp it works the ramp when nobody flies or it stands.
- The lamps by the ramp and the side doors are green from 95 m up: walk off and the parachute opens. At red you stop at the edge of the ramp; Space jumps all the same, and is safe from 80 m, but lower there is no parachute, and from 12 m or more nobody survives. A side door holds nobody back: at red you fall.
- Ropes: with the side doors open and up to 20 m over the ground their lamps are green. Walk or jump out there, or press E at the door, and you hook on to the bar and slide all the way down. Four go at once, two on each side. If the pilot climbs and the rope no longer reaches the ground, you stop at its end: there you can aim, fire and reload, wait until it comes lower, or let go with Space (A on a gamepad), with a parachute from 80 m. Bots go down as well when the pilot hovers for a moment.
- Grappling hook: everyone carries one on the right thigh. Look up at a window or the edge of a roof, and a thin line shows that it would hold there. E shoots it (hold X on a gamepad; a tap still reloads). On the rope, forward and back go up and down, left and right run along the wall, E or climbing on takes you in by the window or over the edge, and crouch lets go. Aim or fire while you hang and you draw the pistol. A hard hit makes you fall, and so does losing what the hook holds on. Two seconds between two. Bots use it too.

**Attack boat.** On maps with a sea each side whose base is near the shore has one. The driver steers with the movement keys (it turns on the spot too), Space stops it, G throws smoke. The gunner has the twin cannon in the turret: aim for the sight; it grows hot rather than reloading. Until somebody sits there the driver fires it. The third stands at the machine gun on the roof. Swim up to it and press E to climb aboard. It is quick and armed, but four rockets or two tank shells end it, and it goes down some seconds after.

**Amphibious transport.** Each side with a shore near its base has one there. It drives on land and swims: just drive into the water and out again. It takes a driver, one at the machine gun on the roof and eight in the well. V (the cross down on a gamepad) lowers and raises the ramp while it stands nearly still; it also comes down by itself when it runs ashore from the sea, and goes up when it drives off. While the ramp is down everyone in the well gets out ahead of it; at sea they go over the side. G throws smoke. It is armoured lightly: it carries people, it doesn't fight. Bots fill it at the shore, take it over and let their people out by a flag.

In a tank (each side has one by its base; a lost one comes back after a minute and a half):

| | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Drive, turn (also on the spot) | WASD | Left stick |
| Brake | Space | A |
| Turn the turret or the machine gun | Mouse | Right stick |
| Fire | Left mouse button | RT |
| Look through the sight | Right mouse button | LT |
| Change seat: driver, gunner, commander | 1–3, or Q for the next | Y |

The patrol car has a machine gun on its roof: whoever stands in the ring (seat 5) turns all round with it, 25° up and 10° down. It gets hot, he can be shot there, and bots use it. Each tyre can be shot flat (three rifle hits) or off, or be taken by a blast beside it: the car then pulls to that side and gets slower, but still drives. An Engineer changes one by holding the repair tool on it.

The driver aims and fires the main gun too until somebody sits as gunner. The commander stands in the hatch with a machine gun and can be shot there; the gun turns until it meets the open lid behind him. One shell from the main gun destroys a car or a helicopter. The tank drives straight through wooden houses; stone ones stop it and only lose a piece of the wall. The ring shows where the shell goes now; the turret needs a moment to follow you. Bullets do nothing to it but shoot off its radar, grenades little; rockets hurt it, most from behind, and nothing saves it from a charge that goes off beneath it. It pushes through walls, slowly, and houses come down. Stay away from the enemy's base with a tank or a helicopter: after eight seconds there it starts to take damage. G (the grenade button on a gamepad) throws smoke that hides the tank from bots and base guns for about ten seconds; it is ready again after 25. Bullets do nothing to a tank: you hear a ping and are told what does.

In a helicopter (each side has one by its base; walk up to the cockpit and get in):

| | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Up, down | Space, C | RT, LT |
| Forward, back, sideways | W, S, A, D | Left stick |
| Turn, and aim the nose | Mouse | Right stick |
| Pilot: fire rockets | Left mouse button | RB |
| Gunner: aim, fire, look closer | Mouse, left button, right button | Right stick, RT, LT |
| Change seat | Q | Y |
| Get out; from 80 m up you jump, and have your parachute. Lower you have to land first | E | X |

Let go of everything and it hovers. Hovering, its nose tips only a little: to aim down at something, fly at it. The ring shows where the pilot's rockets land. After 14 rockets the pods need 8 seconds. Rockets and gunfire hurt it, and so do hard landings, trees and walls. Shot down it falls; a new one stands at the base a minute later.

**Testing.** With `npm run dev`, select Testing on the main menu for a solo session without career progress. Enter open field starts you outdoors without a Conquest round or bot roster. Selecting a test directly also skips deployment and brings only the soldiers it needs. The session ends on disconnect. The pause menu also offers Testing in the current game. Quick access includes the shooting range. Choose a target and distance, toggle infantry patrol, then spawn. Mixed puts all targets on one line. All in front of me uses the original staggered layout. The class buttons keep the targets in place. Press P to reset the active range and refill ammunition. Search also finds classes (you change at once, where you stand, with full gear; targets at 25, 50, 100 and 200 m that show what each shot did and how fast they would have gone down; full ammunition), vehicles, soldiers (an enemy 20 m in front of you, a wounded mate, or yourself wounded), helmets (a teammate or an enemy to shoot at, a Recon who has none, or your own off), trees and plants, rocks, weapons and effects. Models are put down at true size to walk round; the line at the top names the one you look at, with how far off it is, which of its simpler versions is drawn and its triangles. Weapons hang at chest height, and grass lies flat round the smallest things, so that they can be seen. Nothing stops you walking through a model.

Young trees fall when the car hits them fast enough; big ones stop it.

The class guns fire as long as you hold, except Recon's long rifle; it, the pistol and the launcher fire once a press. Grenades go off 3.2 seconds after leaving the hand. The grenade launcher holds three shells and three more are carried: each shot pumps the next one in, and they are loaded one by one, so a shot in the middle of it is possible. It fires in an arc and goes off where it lands: it hurts people, opens small holes in houses and needs four or five hits for a car. The rocket launcher is loaded again after every shot, in just under four seconds. Both can be fired and loaded lying down, and grenades, smoke and packs can be thrown lying down, not quite as far; only with the rocket launcher in your hands you get up first. Two rockets destroy a car; under 30% it burns, and soon blows up with everyone in it. Your own blasts hurt you too.

**Smoke grenades.** Medic carries two, everyone else one; more come from an ammo pack, a flag or a new life. It goes off 1.7 seconds after leaving the hand, and for about ten seconds nobody sees through the cloud: not people, bots, sentry guns or the guns of a base. Bots throw one when they help somebody up under fire, or are badly hurt in the open. What you carry hangs on your body, and everyone can see how much you have left.

On dry ground, rockets, burning wrecks and some grenades set the grass and trees alight. The fire runs with the wind, hurts whoever stands in it (about 10 a second) and cars too, burns through thin trees, and dies in rain or snow. The grass is back after five minutes.

## Classes

Choose one on the map before you drop in. To change, open the map again (M): the new class is yours the next time you drop in.

| Class | Its gun | Rounds | Launcher | Tool | Good at |
| --- | --- | --- | --- | --- | --- |
| Assault | Rifle | 30 | Grenades | Breach packs, detonator | Every distance, and blowing up vehicles and walls |
| Medic | Light gun | 30 | Grenades | Medpack | Close by and on the move |
| Support | Machine gun | 100 | Rockets | Ammo pack | Holding a place, best crouched or lying down. Slow to reload |
| Recon | Long rifle with a sight, two steps of zoom | 10 | None | Binoculars, proximity bombs | Far away, one shot at a time. Calls in fire. Fewer grenades |
| Engineer | Carbine | 25 | Rockets | Repair tool, sentry gun | Keeping vehicles and houses standing, and holding a place. Fewer grenades |

Everyone also has the pistol and grenades, and can help others up. Shot down and sitting up, you can fire or aim to draw the pistol and defend yourself until somebody helps you up; it is shaky, slow to reload, and points only so far to the side before you have to shuffle round.

**Grenade warning** — A marker points toward the most urgent live hand grenade within 9 m. The ring shrinks as the fuse burns and pulses red in the final 1.2 seconds. Move away from the marker.

**Packs** help everyone of your side within 4 m, bots too. A medpack gives 12 health a second, from one second after you were last hit, 400 in all. An ammo pack gives a magazine for each gun every 1.25 s, and every third time a round for the launcher, a grenade, and a breach pack or proximity bomb; what you see flying to you is just what you get. You carry two, seen on your left thigh, and get one more every 30 seconds; two can lie at a time. You throw them with the left hand, so your weapon stays in the right one (only the rocket launcher goes on your back first). A sign hangs over a pack you have use for.

**Repairs.** Only the Engineer repairs. Hold the tool on a car or helicopter, or on a broken wall: it is marked in a colour that goes from red over yellow to green as it gets whole, with the percentage below, and in a wall you also see the piece that comes next. Walls are built up slowly, piece by piece, from what still stands. A house that has come down stays down, and so does a wreck.

**Sentry gun.** Put down a step ahead of you, it shoots enemies on foot within 42 m that it can see, not anyone in a vehicle. It needs a moment to turn, lasts 90 seconds or 160 rounds, and can be shot to pieces, blown up or run over. You have one at a time, and a new one 35 seconds after the last was put down.

**Fuel**. Cars, tanks and helicopters use fuel; the panel at the bottom right shows how much is left. A helicopter fills up when it has landed on the paved area at the back of your base, a car or tank when it stands in the hangar near the tanks: 15 seconds from empty to full, while the ground under it pulses from red over yellow to green. Out of fuel, a helicopter sinks slowly and can still be steered down. One rocket or one breach pack sends a whole depot up in a gigantic explosion that takes the helicopters on the pads along: keep 25 m away. Then nothing fills up there and new vehicles of that kind come with about a minute of fuel, until an Engineer has rebuilt it with the repair tool.

**Base guns**. Each military base has four anti-air guns in turning domes near its corners and four anti-tank guns, two in the towers at each gate. They fire by themselves at enemy helicopters lower than 150 m, and at enemy tanks and cars, up to about 100 m away but never at anyone at a flag. Press E at one of your own to take it over, and E again to leave. To destroy one for the rest of the battle, hit its dome or tower with one rocket from a launcher, or set off one breach pack on it.

You wake up in the barracks at the start of a battle, and drop in at the hangar after that. Medpacks and ammo packs lie in the barracks and the command building; an empty one is back after a minute.

**Breach packs.** Assault carries three; more come only from an ammo pack, or with a new life. After the last one your hands are empty until you change to the detonator. When nothing is left to set off, your last weapon comes back. They stick to vehicles, walls, trees and the ground, within arm's reach; an outline shows where. Each takes a third of a second to press on, a little longer on the ground, where you crouch for it. Nothing but your own detonator sets them off, and it sets off all of them at once. One destroys a car or a helicopter, or a tank that stands over it; on a tank's side it takes two. They stay for four minutes, and are gone if you change class.

**Proximity bombs.** Recon carries two; more come only from an ammo pack, or with a new life. After the last one your last weapon comes back. Three can be out at once. They stick to walls, trees and the ground, not to vehicles. Two seconds later they are awake: an enemy who comes within 4.5 m, on foot or in a vehicle, hears it beep faster and faster for 1.5 seconds before it goes off. Run at once and you get away. A bullet or a blast sets it off too. Yours blink blue, theirs red.

**Glint.** Look through the long rifle at an enemy and they see your scope shine, at any distance over 25 m, for as long as it points roughly at them. Hills, trees, houses and smoke hide it. Bots notice it too, but not what smoke hides.

## Starting and joining

The launch page lists the matches on this server, those with people in them first. One, **Main battle**, always runs, with bots when nobody is there. You join it as it is being played, and when a battle ends the next one draws its mode and its official map by lot. **Play first match** joins the first in the list with room; under **Running matches** you pick one yourself.

**Start a match** opens one of your own, from scratch, with a name, a mode, a map and how good the enemy's bots are (easy, normal or hard). You command it, and the next player takes over if you leave. It closes two minutes after the last person has left. A server holds four matches at once, the main one included; set another number with `MATCHES`. With `npm run dev` the main battle waits while nobody is in it, unless you set `KEEP=1`. Your name and settings are there too, and on this computer the map editor (`npm run dev`).

Then you choose where to drop in: click a base, a flag or a squad mate and confirm, or jump from the plane. Drag the map to move it, and zoom with the wheel or + and −. It shows your own side and explosions, never the enemy. `/?auto` skips the choice, for testing.

## The battle

Two sides of 16, the Iron Division and the Rebels, fight over six flags, A to F, on the official maps. In Breakthrough, capture HQ first, then three pairs of objectives. The editor’s **Group with** selector changes which flags share a sector and updates their letters. People who join fill one squad of four after another, in turn on either side, and bots make room for them. Your side is always blue on the screen, the enemy red.

Open **Game Commander** from the pause or deployment screen. The commander can set match weather, time of day with a 24-hour slider, and bot difficulty. Weather and time changes fade in over eight seconds. **Automatic** follows the match clock. **Players** sets the match capacity to 4, 8, 16, or 32. Turn **Bots** on to fill every empty slot or off to play with humans only. The capacity cannot be lowered below the number of humans holding a place. The next longest-connected human takes over when the commander leaves. Other players can request command for the commander to pass to them. With three or more humans, another player can nominate a replacement. A vote lasts 30 seconds and passes with a majority of connected humans. A new vote can start 60 seconds after the last vote started.

- **Take a flag** by standing within 14 m of it. More of you makes it faster; an enemy there holds it up.
- **Tickets:** each side starts with 250. Every death costs one, and the side with fewer flags keeps losing them. At zero the battle is lost, and a new one starts after 15 seconds, with the sides at each other's base.
- **Your squad** is green: marks you see through hills, a small list with health, and names on the map. The person longest in it leads (★) and sends it to a flag: look at the flag and tap F (RB / R1 on a gamepad, the flag button on a phone), and the same again to let it go. It is an order to attack or to defend, by whose the flag is. Anyone else suggests a flag the same way: a dashed ring round its letter for 15 seconds, at most one every 10 seconds. Hold F to answer: the view stands still, let go for Confirm, or turn right first for Negative. The leader's Confirm makes the latest suggestion the order. Bots confirm, follow, and now and then suggest a flag themselves. Without an order the bots in your squad stay near you, help you up first and ride in your car. With one they say yes, go to that flag together, also without you, and come back to you when it is taken or you let it go.
- **Change squad** from the map you drop in on: before you drop in the first time, while you wait to drop in again, or with M during the match (on a gamepad X goes to the list). It shows everyone on your side. Bots give up their places; four people make a squad full. After a change you wait 15 s before you can change again or drop in beside a mate.
- **Drop in** at your base, at a flag your side holds, or beside a squad mate who is safe (not shot at for 3 s, no enemy within 15 m): click it on the map, or go from place to place with the arrow keys, the stick or the cross (LB and RB go through all of them) and drop in with Enter or A. Mates you can't join never stand in the way. Your squad comes first: a mate you can join is chosen beforehand, the one farthest from any enemy, else what your side holds nearest by. The bots of your squad come back beside you too, and wait up to 8 s for it. You land a few metres behind them, looking at them. If they ride in a car with a free seat, you land in that seat. At a flag you look at the flag, at your base towards the nearest flag that isn't yours. Or jump from the plane.
- **Points:** an enemy shot down 100, helping someone up 100 (a squad mate 125), a flag taken 250. What you earn is shown under the tickets: "Down" while the enemy can still be helped, "Killed" when they can't.
- **Ammunition** comes back at flags your side holds.
- You can't shoot your own side, but your own grenade still hurts you, and fire hurts everyone.

## The plane

A transport plane crosses the map all the time, a new line each pass. Press **Jump from the plane** on the start screen or the drop map to go aboard; the map shows where it is.

- When the lamp turns green, press **Space** (A on a gamepad) to run out over the ramp. You have about 17 seconds. Whoever stays gets a boot from the jumpmaster.
- Falling: move to drift; look down and go forward to dive. **Space** opens the parachute. It opens by itself at 60 m.
- Under the parachute, left and right turn, forward is faster, back is slower. You can be shot, and can't take flags, until you land.
- Where you can't stand you swim, with your gun on your back. **C** dives and brings you up again, and so does **Space**; under water you go where you look, and no bullet reaches you. You have air for 20 s, shown under the crosshair; after that it hurts. Swim against a low edge and you climb out. Shot in the water nobody can help you up.

## Calling in fire

**Field requests** — Aim at a friendly medic or Support soldier within 50 m and tap **F** to ask for a pack. Aim at a friendly vehicle to ask for a ride: a car within 80 m, a tank within 100 m, a helicopter within 160 m. A bot driver stops and waits until you board, for 12 seconds and the time it takes to walk there; a helicopter lands near you. If all seats are taken by people, or there is nowhere to land, the answer is that it is busy. Human recipients see your name and request. With no eligible target, tapping **F** still selects a flag. Hold **F** to answer the squad.

**Streetlights** — At dusk the village lights up first, then the roads out to checkpoints and bases. House lights follow at staggered times. Streetlights switch off at dawn. Bots see a standing soldier about 31 m away in clear, deep darkness with their flashlight off. Streetlights, room lights, base floodlights and a flashlight aimed toward the bot increase that range. Shots and scope glints can still give you away. Use Game Commander to set the match time when testing bot vision. Local lighting previews only change your view. Shoot the lamp head or use a blast to darken an approach. Cars and tanks knock the whole post over, even if the bulb was already broken.

In development, open Testing → Environment → Lighting and search for “Streetlights”. Choose the dusk sequence for a 24-second preview or the night shooting test to face a working lamp. Benchmark the village at night with `/bench.html?street&at=17,0&hour=23&weather=clear`.

**Destructible lighting** — Shoot individual ceiling lamps, floodlight heads, vehicle headlights or enemy flashlights. Nearby blasts also break exposed building lights and floodlights. A switch only operates intact bulbs. Each storey has its own lighting, and interior partitions separate rooms. A new match restores fixed lights, and respawning replaces damaged personal and vehicle lights. In Testing, search for “Shoot individual floodlights” to try both heads and repeat to reset them.

**Flashlights** — Infantry lights switch on after sunset and off at sunrise. All nearby soldiers can project beams at once. Beams fade to glare between 35 and 40 m. The beam follows the weapon in hand and moves to the front of the right shoulder when you hold a tool or put your weapon away. **L** switches between automatic and off. Switching off sends “Lights out, go stealth!” to your squad. Only squad bots follow automatically, switching their lights one by one after a short delay. They resume automatic lighting once all callers have switched back on, died or left the squad.

**Spotting** — As Recon, press **5** or **B**, hold aim and press **E** on a visible enemy within 260 m to mark them on the team minimap for four seconds. Holding the crosshair on them also spots them automatically.

Recon carries binoculars and a flare gun. Through binoculars, blue markers identify teammates and green markers identify squadmates. Take out the binoculars, look through them with aim, and press fire on a spot up to 650 m away. You fire a flare there, and its colour says what comes:

| Colour | Who answers | With | Wait until the next call |
| --- | --- | --- | --- |
| Green | Tank | 3 light shells, soon and close together | 40 s |
| Yellow | Artillery | 10 light shells, spread out | 60 s |
| Red | Heavy artillery | 5 heavy shells | 90 s |
| Blue | Plane | 6 heavy bombs in a line | 120 s |

The wheel or **R** changes the call, and so do 1 to 4 while you look through them (on a gamepad only the D-pad, which chooses no weapons while the binoculars are out; the round arrow on a phone). Everyone sees the smoke, the enemy too, so they have a few seconds to run. Your own side can't be hurt by it, but you can.

## Fighting

With `BOTS=0` there are no sides: you drop in anywhere, and eight practice soldiers stand in front of the spawn, one of which shoots back within 60 m. `PRACTICE=0` leaves them out.

At zero health you go down and bleed for 25 seconds. Someone else can hold **E** beside you to help you up, a medic for two and a half seconds and anyone else for seven and a half: they put their weapon away, kneel by you and take it out again afterwards. Hold **E** yourself to give up. Meanwhile the camera goes to the enemy who shot you, round them and into their view. **Space** (A on a gamepad, the up arrow on a phone) brings it back to you, or to them again; once you are helped up you have your own view at once. A hit in the head then counts as it does standing (below).

Each class’s gun aims in its own way: the light gun comes up fastest and hardly zooms, the rifle zooms more, the machine gun is slow to raise. The long rifle is looked through. While you aim with it, the wheel (the upper button on a gamepad, or a tap on the rifle on a phone) goes closer or back, and Shift (left stick pressed in) holds your breath for four seconds so that it stops swaying. Crouched or lying down it sways less. The short lines under the middle are where the bullet lands at 200, 300, 400 and 500 m.

The small map in the corner turns with you: up is where you look. You see your own side in blue, your squad in green, cars, flags, roads and houses. An enemy shows in red only while spotted: when one of your side has them in sight, when you keep the crosshair on them for a moment, or when they fire within 70 m of one of you. They fade a few seconds later. The same goes for you. Off, small, medium or large: in the menu, or in Settings on the launch page.

The first hit in the head knocks your helmet off and does no damage, from any gun. The next one without it kills at once; “No helmet” by your health says so. You get a new one with your next life, not by being helped up. Recon wears none, so the first hit in the head kills. You can shoot the helmets off your own side too, which never hurts them; bots don't. Health comes back after five seconds without being hit.

## On a phone

Run `npm start` and open the address it prints on a phone on the same network. To install the game as an app, with its own icon and full screen, it has to be served over **https** (behind a reverse proxy, with `TRUST_PROXY=1`): then the menu offers it, or on an iPhone press Share, then Add to Home Screen.

## Test the animations

Choose where to drop in on the start screen, or press **M** in the game to drop in somewhere else.

Open the menu and choose **All animations** for a list of all 37. Most also come from playing: walk the course in front of you. Hold **Space** towards a wall to vault it.

## Graphics and lag

Press **O** (or Menu, Graphics) while playing. Choose Auto, High, Medium or Low, or set grass, trees, shadows, smoke and the rest one by one. Changes show at once and are remembered. The figures at the top show frames a second, late frames, and how long the processor and the graphics chip work on a frame, now and before your last change. They can stay on the screen while you play.

With `npm run dev` the panel also has a switch for each part of the picture, to see what it costs, and a list of the moments when the game was slow, with the likely cause. The list is kept from the start, also after a reload; "Copy the whole list" copies it with all its figures.

## Time and weather

A day takes 17 minutes and a night 7 (the Game Commander may choose two or four times as long), and the weather changes every few minutes, the same for everyone. Press **T** in the game to pick an hour or a kind of weather for yourself (it is in the menu under Graphics, with how much war goes on in the distance; 0% turns it off). How loud everything is, each kind of sound for itself, is under **Sound** in the menu and under Settings on the start screen.

## Benchmark

`npm run bench` tests 32 players in about a minute: a real server with 32 connected players, then the same fight drawn in Chrome (which must be installed). It needs Node 22 and is the same test GitHub runs on every pull request. Close heavy programs first.

It can't measure frame rates. For those, run `npm run dev` and open http://localhost:8080/bench.html on the computer you care about; the longer runs show, minute by minute, whether it slows down when hot.

For GPU stress tests, use Node 22 and Chrome on the target machine with other graphics work closed. The tests use Valley, full resolution, 32 scripted soldiers and the real GPU. Run one command at a time.

- `npm run bench:bases` runs each fort for 30 seconds. Base 1 has morning snow and Base 2 has a night storm. Each fight includes the base props, emplacements, depots and lamp system. Smoke and a recon flare start at ticks 120 and 870, and the second tank becomes a wreck at tick 240. Use `npm run bench:bases -- 600 2` for ten minutes at Base 2. In a visible browser use `/bench.html?base=2&hour=23&weather=storm&war=1`.
  Three more scenes run after the bases: everyone and four cars close together (`?crowd=0.35`), a wood on fire by streetlight in a night storm (`?at=1,118&fire=120&street&hour=23&weather=storm`) and split screen (`?split=vertical&timed`). One alone: `npm run bench:bases -- 30 3` (1 and 2 are the bases, 3 to 5 these, 6 is four cars side by side with five people in each, `?full`). The scripted fight also throws packs and smoke grenades.
- `npm run bench:village` makes the server collapse the civilian buildings within 70 m of spawn together. Chrome replays the recorded messages once during a 30-second fight. The village figures cover 360 frames from the collapse. A late frame took more than 20 ms. The server timing covers destruction and message encoding alone. The client timing includes decoding, collision updates and debris simulation. Rendering contributes to the overall frame times.

These are scripted loads. The server's connected-player test remains part of `npm run bench`.


## More

[AGENTS.md](AGENTS.md): structure, rules, and updating the engine and assets. [docs/PLAN.md](docs/PLAN.md): what comes next.

Career profiles are saved under `.profiles/` by default. Set `PROFILES_DIR` to a persistent server directory when deploying. A browser keeps the private key for its career in local storage. Use the same browser, hostname and port to keep playing as the same soldier. Under Achievements, the leaderboard shows public names and aggregate statistics from regular matches on this server. Ending a solo round from Testing saves history only. Newly tracked statistics and ribbon dates start with the first eligible match after the update.
