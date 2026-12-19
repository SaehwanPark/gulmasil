# Gulmasil · 굴마실

**[Play now](https://saehwanpark.github.io/gulmasil/?lang=en)** · [Player guide](https://saehwanpark.github.io/gulmasil/manual/en.html) · [Developer guide](DEVELOPMENT.en.md) · [한국어](README.md)

Gulmasil is an open-source, single-player roguelike RPG for desktop browsers. Start without an account or installation. Your browser stores your saved run.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?logo=react) ![Three.js](https://img.shields.io/badge/Three.js-161616?logo=threedotjs) ![PixiJS](https://img.shields.io/badge/PixiJS-B72163)

## Two ways into the dungeon

**[Adventure](https://saehwanpark.github.io/gulmasil/?mode=adventure&lang=en)** puts you in first-person, real-time combat. Do you sprint up the eastern stairs to the bell tower or sneak around through the western arcade? [Watch a warrior and a ranger fight at the same gate](docs/audit/media/combat-standard.mp4) in this 34-second clip with a Korean interface.

**[Classic](https://saehwanpark.github.io/gulmasil/?mode=classic&lang=en)** gives you time to study the dungeon between turns. Use the arrow keys to move. When you spot goblins, find a narrow passage and walk into each enemy to attack.

## Your first steps in Adventure

1. Press **P** to start and move with **WASD**. Aim with the arrow keys or mouse and hold **Q** to attack. When the hound commits to a pounce, sidestep and turn to strike.
2. **M** pauses time and opens the map. Pin a gate you have found. To find your way back, follow your turquoise trail to the white entrance marker. Use **E** at stairs and devices.
3. Press **Space** to jump or take a side path. You can finish all six episodes, both short adventures and all ten practice stages on foot. Press **P** to pause and save.

If you started episodes 1–5 or a short adventure in version 2.97.0 or earlier, **Space** also pauses. Runs started in 2.98.0 or later use it to jump. Check the pause screen for your bindings when you resume.

![A shield and mace frame the view across the bell courtyard in Adventure](docs/screenshots/courtyard.jpg)

[Watch the 28-second comparison](docs/audit/media/distance-final.mp4) to see how torchlight and a goblin’s silhouette hold up as you approach and back away. The clip has Korean captions and ends with gameplay in the courtyard and the Ash Market.

## Choose a route

**Adventure** includes all six episodes. **Classic** includes episodes 1, 2, 3 and 5. Expand a route for clips and tips.

<details>
<summary>1 · Call of the Abyss — from the crypt to the Obsidian Shrine</summary>

Dodge the hound in the Forgotten Crypt, then [slip past the sarcophagi](docs/audit/media/ossuary-direct.mp4) or [jump across the gallery for loot](docs/audit/media/ossuary-loot.mp4). Gold lines mark the high side of a ledge on the map. If you drop down, you can walk back up. Cross the broken causeway on floor 3, then draw the Guardian onto the wide central staircase on [floor 4](docs/audit/deep-remaster.md).

On floor 5, [jump onto the ledge](docs/audit/media/spore-ledge.mp4) or [take the side tunnel](docs/audit/media/spore-tunnel.mp4). The spore clouds can poison you in midair. Dodge spells behind the red pillars in the Obsidian Shrine. If you jump off the last altar, [return by the central stairs](docs/audit/media/altar-return.mp4).

</details>

<details>
<summary>2 · Golden Abyss — treasure and reforging</summary>

In the [Gold Mine](docs/audit/golden-mine.md), a gold diamond marks distant gear. Look for stairs behind the ledge near the weaver. On floor 2, clear the wasp to trade and forge on either side of the entrance. In the [labyrinth and the Vault of Kings](docs/audit/royal-vaults.md), breach the gate or sneak above its guards. Take the stairs beyond the display to leave. Once the [Treasure King](docs/audit/media/crown-finale.mp4) falls, press E at the exit to escape.

</details>

<details>
<summary>3 · Forgotten Kingdom — the mine or the royal tombs</summary>

At the fork in episode 3, approach both gates to read their clues. [Drop from the mine tracks](docs/audit/media/mine-drop.mp4) onto an enemy or [take cover behind a sarcophagus](docs/audit/media/crypt-gallery.mp4) and check the side galleries. Wade across the [underground lake](docs/audit/media/lake-flank.mp4). The lake temple and the city’s secret vault are optional. After claiming a reward, go back through the gate you came in by. At the [King’s Citadel](docs/audit/media/royal-breach.mp4), drop from the ramparts or climb the central stairs. Defeat the Fallen King and press E at the exit.

</details>

<details>
<summary>4 · March Beyond the Mist — scouting and seals</summary>

In episode 4, run down the dirt track through the [western forest](docs/audit/march-scout.md) to get past the archer’s aim. For a quieter approach, circle behind the pines on the west ridge. Defeat the archer to enable fast travel back through the woods from the abbey.

Take either set of [stairs in the Silver Mine](docs/audit/media/silver-stairs.mp4). Floating Boots carry you across the blue ledge and spikes at the entrance. [Two jumps](docs/audit/media/silver-leap.mp4) will take you past the next ledge, too. Look around the pillars for the spirit in the Royal Crypt. In the ruins, climb the ramparts to dodge the raider’s charge.

In the [northern mountains](docs/audit/march-north.md), take the western path past the gargoyle. Opening the sluice in the old waterway leads to the [fort’s side yard](docs/audit/media/sluice.mp4). On the [mountain pass](docs/audit/media/ridge-west.mp4), climb behind the rocks on your left. Both castle gates are one way.

</details>

<details>
<summary>5 · Seven Citadels of the Demon King — choose four lords</summary>

In episode 5, use the gravestones in the [Bone Citadel](docs/audit/citadel-bone.md) to fight necromancers out of the king’s sight. Step around the stairs to [shoot the Skeleton King](docs/audit/media/grave-king.mp4) when he summons reinforcements.

Two [shieldbearers block the front](docs/audit/media/iron-front.mp4) in the [Iron Citadel](docs/audit/citadel-steel.md). [Climb the rampart](docs/audit/media/iron-rampart.mp4) to get behind them. In the foundry, sidestep the Iron Lord’s charge beside a mold.

Take the eastern ridge or the western valley in the [Storm Citadel](docs/audit/citadel-storm.md). [Sidestep two tiles](docs/audit/media/spire-dive.mp4) when a wraith starts its dive, then turn and strike as it lands.

Jumping [into a poison cloud](docs/audit/media/viper-air.mp4) in the [Viper Citadel](docs/audit/citadel-viper.md) still poisons you. [Follow the edge of the ford](docs/audit/media/viper-dry.mp4). In the nest, move three tiles away from the Queen’s mark.

Walk up the slopes of the [Flame Citadel](docs/audit/citadel-flame.md). Move two tiles from the [elemental’s mark](docs/audit/media/flame-ascent.mp4) or three from the [Archduke’s](docs/audit/media/flame-lord.mp4) to dodge the blast.

Round a sarcophagus in the [Wraith Citadel](docs/audit/citadel-wraith.md) to [rest](docs/audit/media/camp-chase.mp4). Rest stops when a pursuer comes into view. If a camp appears at the entrance, press E there to [collect potions](docs/audit/media/camp-resupply.mp4).

Follow the crown pillars in the [Gold Citadel](docs/audit/citadel-gold.md) to the guarded vault or take the cart path to bypass it. A charge can still hit after [searching the armory](docs/audit/media/gold-raid.mp4). Sidestep as you resume.

Four seals open the [Demon King’s Castle](docs/audit/citadel-throne.md). Resupply on either side of the entrance. The [altar](docs/audit/media/wake-demon.mp4) is optional. [Defeat the Demon King and press E at the north stairs](docs/audit/media/demon-escape.mp4) to escape.

</details>

<details>
<summary>6 · Hell Stroll — bring the power core home</summary>

Defeat the guardian on the tenth stage. Take the power core with **E**, survive the trip back and press **E** again at the entrance to escape.

In Three-Way Prison, go east from the entrance and turn south to meet the White-steel duelist. When the hilt glints, [sidestep, turn and strike as the blade slides back into its sheath](docs/audit/media/sword-master.mp4).

South of the entrance to Seven Doors, the Jade mage raises a barrier. [Bait each of the four bolts to one side as you close in](docs/audit/media/barrier-mage.mp4). Strike when the orbs drop.

South of the entrance to the Inverted Fortress, the Goldstring archer draws a longbow. [Cross to the next pillar during the reload or take the side stairs](docs/audit/media/longbow-master.mp4). All three duels are optional.

On the way back from the eastern vault, [walk under the twin lanterns or cross to the steps](docs/audit/media/court-return.mp4). The steps shorten the route to the bell tower, but the guards may follow you.

Walk between the orange lines of the final guardian’s fan. For the purple burst, sidestep after each shot locks on or take cover behind a pillar. [Draw fire into a soldier](docs/audit/media/heart-reinforcements.mp4) to buy time to heal. [Watch the Heart comparison](docs/audit/media/heart-barrage.mp4).

</details>

<details>
<summary>Two short adventures and practice stages</summary>

Enable **Settings → Test mode** on the start screen for the short adventures in both modes. Adventure also offers ten Hell Stroll practice stages with a separate save at any time.

In test mode, the [Abyssal Crypt](docs/audit/crypt-relic.md) has three floors. Use the sarcophagus for cover. On the second floor, climb the side stairs or jump up the brass ledge. Recover the chalice on the north dais of the third floor and [escape by the south entrance](docs/audit/media/chalice.mp4).

The two-floor [Abyssal Gauntlet](docs/audit/gauntlet.md) is also available in test mode. [Attack as you advance](docs/audit/media/gauntlet.mp4) or [slip past the pillars](docs/audit/media/bypass.mp4). Take a side ramp or jump the trench. Recover the seal and keep heading north to escape.

</details>

Watch for the raised bow. Lure a pursuer into the line of fire to intercept an ordinary arrow. When the pursuer turns on the archer, drink a potion or attack another foe. [Watch the courtyard comparison](docs/audit/media/first-arrow.mp4).

![A Shield Warrior stops at a junction after spotting a goblin in Classic](docs/screenshots/crypt.jpg)

## Why we build Gulmasil

We want you to linger over decisions like whether to risk a side room for a potion or make for the stairs with the health you have left. Auto-explore handles the walking and looting, then stops when you spot an enemy so you can choose your next move.

Both modes share class and equipment rules. We replay runs with the same seed and inputs, then try different classes and routes to see which early choices still matter in the final fight.

[Controls, clears and older saves (Korean)](docs/audit/scenario-coverage.md) · [Before and after (Korean)](docs/audit/remaster-action.md)

[Design goals (Korean)](docs/PROJECT_PROPOSAL.md) · [Report a bug](https://github.com/SaehwanPark/gulmasil/issues) · [MIT license](LICENSE) · [Asset credits and licenses](docs/ASSET_PROVENANCE.md)
