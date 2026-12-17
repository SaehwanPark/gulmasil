# 굴마실 · Gulmasil

A browser-native, open-source dungeon-crawling roguelike RPG with traditional tactical depth, modern controls, and data-driven content.

[한국어 README](README.md) · [Play Online (GitHub Pages)](https://saehwanpark.github.io/gulmasil/?lang=en) · [Releases](https://github.com/SaehwanPark/gulmasil/releases) · [Project proposal](docs/PROJECT_PROPOSAL.md) · [Development guide](AGENTS.md) · [Changelog](CHANGELOG.md) · [Content authoring](docs/CONTENT_AUTHORING.md) · [Asset provenance](docs/ASSET_PROVENANCE.md)

**Play in Browser:** Launch directly on [GitHub Pages](https://saehwanpark.github.io/gulmasil/?lang=en) with zero setup, or download a static web bundle from [Releases](https://github.com/SaehwanPark/gulmasil/releases).

## Start playing

The start screen defaults to 3D Adventure. Choose a mode, class, scenario and seed on the start screen. The mode stays fixed for the run.

Choose [English](https://saehwanpark.github.io/gulmasil/?lang=en) or [한국어](https://saehwanpark.github.io/gulmasil/?lang=ko) in the **Language** selector (언어). Korean is the default. The browser remembers your choice. A direct link with `lang=en` or `lang=ko` takes precedence. Both modes can load saves and records from either language. [Translation guide (Korean)](docs/v2/LANGUAGE.md)

|Mode|Play and available scenarios|
|---|---|
|Adventure (모험)|First-person real-time play with WebGL 2. Play all six episodes with any of five classes. [Hell Stroll](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=hell_stroll&hero=warrior&seed=route-1) supports the same five classes. [Start Episode 1 as a Shield Warrior](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure).|
|Classic (클래식)|Top-down turn-based play. [Start Episode 1](https://saehwanpark.github.io/gulmasil/?mode=classic&lang=en) or choose Episode 2, 3 or 5. Episodes 4 and 6 are exclusive to Adventure. Move with arrows, open the menu and saves with M, help with ? and grouped records with Shift+H.|

Select **New adventure** to start at Episode 1 or pick any entry under **Episodes**. From Episode 2 onward, expand **Previously** for an optional recap. In Classic, Episode 5 recaps Episode 4. Clear Episode 5 to read **After Episode 5**. Save to enable **Resume** on the start screen. Replacing another expedition’s save requires confirmation.

In [Episode 1, Call of the Abyss](https://saehwanpark.github.io/gulmasil/?mode=adventure&lang=en), search side rooms for supplies or head for the stairs. Defeat the guardians on floors 4, 8 and 12 and escape. **Skip story** folds the current expedition’s scenes. On your next attempt, previously discovered scenes start folded. Open **Discovered stories** on the start screen to read them again.

The **Chronicle** tracks clears by class for six Adventure episodes and four Classic episodes. Continue to the next episode or choose a class and retry. Each expedition starts with fresh equipment and stats. Resume a save to keep that run’s progress. Short scenarios and practice do not count toward completion.

Enable **Settings → Test mode** on the start screen to play Abyssal Crypt or [Abyssal Gauntlet](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=deep_gauntlet&seed=travel-1) in either mode and reopen old short runs. This browser setting defaults to off. Hell Stroll practice is always available with a separate save. CLI and MCP still accept explicit scenario IDs and seeds.

In Classic, press F to review an encounter. Choices you cannot afford keep their numbers and show the reason. Esc closes the dialog for free. You can spend all your stamina, but you must keep at least 1 HP.

### Adventure controls

- The upper left shows your level, XP to the next level, weapon, armor, class attack power and defense. On the minimap, yellow shows your facing and the teal chevron suggests your next step. Explore points toward the edge of explored terrain.
- In branching campaigns, open I → Region routes to review visited areas and known gates. Select an unlocked local gate for directions. Select it again or leave the area to clear it. In the Citadels hub you can depart from anywhere.

- [March Beyond the Mist (안개 너머의 영지)](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=mist_march&seed=survey-3) is exclusive to Adventure. Press I in the village for a briefing. Break one seal along the road, forest or hills route. Clear the northern fort or pass, defeat the lord and escape. The survey map and four side areas are optional.
- [Golden Abyss](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=golden_abyss) spans 20 floors. In all four extended campaigns, press I to salvage spare gear or take shards instead of a reward. Press E at an anvil to craft gear.
- In [Forgotten Kingdom](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=forgotten_kingdom), press I to review discovered routes. Press E on a diamond portal to travel. For one-way trips, read the warning and press Enter to confirm or Esc to cancel.
- In [Seven Citadels of the Demon King](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=seven_citadels), walk into the shop on the left or the forge on the right and press E to trade or craft. The gate list is available anywhere in the hub with E. Press Esc to close it. Defeat four lords to open the final castle, defeat the Demon King and escape. Conquering all seven citadels and empowering the final boss are optional.
- In new Adventures, approach the Storm Citadel along the exposed ridge or through the sheltered valley. Climb the sanctuary dais via the western steps or the eastern ramp. The gate by the entrance lets you retreat before defeating the lord.
- When a diving wraith marks its landing, step outside the mark and strike during recovery. Rangers can also aim up at the airborne target.

- Press E on stairs to walk up or down in first person. Move or look around to see the destination immediately. Reduced motion skips the transition.
- When threats overlap, the first warning shows how many additional attacks threaten your position. Press I to compare basic melee reach, arc, time to impact and attack cycle before switching weapons.

- **P** starts, pauses and resumes play. In Hell Stroll, press Space to jump and hold it while moving toward a ledge to climb. Space still pauses and resumes the original seven adventures. Enemies act independently. Pause to queue one action. Losing focus or pointer lock also pauses the game.
- Hold WASD to move relative to the camera. Combine directions to move diagonally. Look with the arrow keys or click the view to capture the mouse.
- In new Adventure runs, hold **Shift** to walk quietly at 45% of normal ground speed for no extra stamina. Watch the minimap for your stance and the reactions of visible enemies. Take cover when they grow wary. Staying close or in sight for too long gives you away. Keep holding the key to resume sneaking 0.6 seconds after an attack resolves or 0.3 seconds after landing.
- Running and missed attacks can draw enemies to the source of the sound. Move away while they investigate. Break line of sight to shake off pursuit. You can rebind Shift in Help and Settings. Auto-exploration uses normal speed.
- Press **I** to assign potions from your bag. Tap **1–4** to drink one. Depleted slots remember the exact type and grade and refill on pickup. The first slot of each type counts the spares.
- Press **K** to learn and equip skills. Select a skill and click a slot or press its key. Left and right click also work on **Q/G**, with four more shortcuts on **Z/X/C/V**. By default, left click uses your class attack and right click uses the first secondary skill. Duplicate bindings share costs and cooldowns.
- Click the view to capture the mouse. Hold your class attack to repeat it. Rangers fire the first arrow immediately. Scrolling stops repetition and keeps your assignments. F attacks in melee and T shoots. While aiming, Tab opens the tactical map. Confirm with the same skill key, either mouse button in the view, or Enter. Esc cancels. I and K cancel unconfirmed aim and pause the game.
- Distant corridors and ridges show the outline of the route. Aim at a distant silhouette until “Distant enemy · Aiming” appears. Names and health appear at closer range.
- In new Adventure runs, basic shots, firebolts, ember lances, darts and straight arrow skills follow the crosshair toward visible targets. Aim at the exposed part of a body around a corner. Walls block shots, and aiming too high or low can miss. Piercing Shot fires immediately and can hit up to four enemies.
- Aim area skills at the floor or a cell center on the tactical map. In new runs, strafe when the enemy shot warning appears to dodge. Direct attacks commit to a direction at windup. Position and walls at impact determine hits and misses.
- In Hell Stroll, take the drawbridge or flank the guards along the broken western wall. In the Ash Market, collect the northern seal and return through the alleys or across the roof.
- The outer paths in all ten Hell Stroll stages vary by seed. In the [bell courtyard](https://saehwanpark.github.io/gulmasil/?lang=en&mode=adventure&scenario=practice_02&hero=warrior&seed=field-1), take the east stairs or the west arcade, ring the bell and leave by the north gate.
- In the shrine and gallery, defeat the central guardian and check both sides of the north gate for gear. The eastern vault boss is optional.
- Open any two cell bolts in the prison. The mine crystal also opens a western shortcut. After breaking the central seal at the Seven Doors, return to the entrance to find new side paths to the vaults.
- Jump toward a brass rim on the outer path. Press and hold **Space** again to climb the next ledge. Look down from the roof for a weapon in the west or armor in the east. You can leave the guards alive.
- When you spot a star above rare gear, press **P** and open **Show field map** to compare it with your equipment. Prison weapons heal on kills. Armor from the market or fort protects against fire.
- In Hell Stroll, press **M** to pause and see the explored floor. Zoom with the wheel and drag to pan. Click a discovered tile or focus the map and use arrows and Enter to place a pink flag. Select it again to clear it. A pink chevron points to an off-map flag. Changing floors or reloading clears it.
- In Hell Stroll, filled dots mark enemies identified on screen. Orange dots with dashed outlines show alert or investigating enemies. Red dots with white rims show pursuit. Hollow circles mark last sightings and fade faster as you move away.
- The **white arch** at the edge of the minimap points toward the entrance. If a wall or a guard blocks the way, check your turquoise trail and the straight-line distance on the stage map. [Landmarks and return routes (Korean)](docs/audit/stroll-landmarks.md)
- In Hell Stroll, the flag arrow points toward a visible captain. A nearby ally can join the fight. Sidestep arrows or take the captain down to interrupt orders.
- In new Adventure runs, enemies walk continuously while chasing you. Reduced motion suppresses the walking animation while keeping positions and hit detection unchanged.
- You can rest when only distant silhouettes are visible. A distant hit interrupts rest, exploration, trading and skill changes for 4.8 seconds. Nearby witnesses can search your firing position.
- In new Hell Stroll runs, guards react quickly at close range in front of them. Pass along the edge of their vision, use partial cover or keep exposure brief to buy time. A suspicious guard turns, an alert guard approaches, and a guard on high alert scans both sides of your last position behind cover.
- Running down an open lane keeps the chase going. Round a corner and move away from where you were last seen. Enemies search for 3 to 5.4 seconds and resume pursuit immediately if they spot you. [Drawing out one guard in the courtyard and prison](docs/audit/sentry-search.md)
- In other adventures and Hell Stroll runs through ruleset 36, enemies search for up to 2.4 seconds after losing sight. They give up sooner if you get more than one cell beyond their sight range.
- New Adventure runs have unlimited inventory. Walk over items to collect them. Press E for relics. Enable the optional 12-slot limit while paused. When full, choose an item to drop or press Esc to leave the find, then press P to resume.
- Pickups and chosen boss rewards automatically replace gear only for a strict improvement on class-preferred equipment. Weapons compare melee power for warriors, paladins and rogues, ranged power for rangers and spell power for pyromancers. Armor compares defense. Previous gear stays in your bag.
- O explores and picks up items, R rests and Esc stops. During exploration the camera faces the next step. Threats or damage interrupt automation. E interacts with items, stairs, shops and encounters.
- The XP bar at the top left shows progress within your level and how much XP you still need to level up.
- Press E to operate a device directly. Check HP and stamina costs at the bottom of the screen. For multiple choices, time keeps running. Click an option or use Tab and Enter. Press Esc to cancel or I to pause and review your options.
- Pause to save or adjust bindings, field of view, motion and volume. Saving is also available during reward selection. Resume paused or view Adventure records from the start screen. Classic saves and records stay separate.

During attacks, watch the visible target’s HP alongside windup and recovery progress. An arrow shows the direction of a visible attacker at the moment of impact. [Visual and audio comparison (Korean)](docs/audit/adventure-presence.md)

[Adventure design](docs/v2/README.md) · [Chronicle clears by class and save compatibility](docs/audit/chronicle.md) · [Release checks and limits](docs/audit/v2-release.md) · [Browser captures and performance](docs/audit/v2-gui.md) · [Policy results](docs/audit/v2-clock.md) · [Continuous space checks](docs/audit/adventure-space.md) (Korean)

To play offline, extract the web bundle and run `python3 -m http.server 8000 --bind 127.0.0.1` in the directory containing index.html. Open the [local site](http://127.0.0.1:8000/). Each site origin has its own browser storage.

## Build and Play

```bash
npm install
npm run dev        # Start browser dev server (Vite)
npm run typecheck  # Run strict TypeScript check
npm run quality    # Check type escapes and unsafe flows
npm test           # Run Vitest contract tests
npx playwright install chromium
npm run build      # Build static bundle (dist/)
npm run test:e2e   # Run Playwright browser smoke tests
npm run cli -- --seed abyss-0 --commands "e,e,wait"
npm run experiment:clock -- --scenario practice_02 --class pyromancer --seed court-1 --advance 1800 --trace '[{"at":0,"command":"primary","down":true}]'
npm run experiment:clock -- --seed v2-clock-cli --move e --advance 1200  # Adventure movement and enemy clock
npm run experiment:clock -- --scenario deep_gauntlet --class pyromancer --seed crypt-1728 --advance 380 --trace '[{"at":0,"command":"steer","yaw":1.5707963267948966},{"at":80,"command":"steer","yaw":null},{"at":80,"command":"submit","intent":{"kind":"aim","attack":"skill","skillId":"firebolt","yaw":0}}]'
npm run experiment:clock -- --seed v2-clock-cli --advance 400 --trace '[{"at":0,"command":"submit","intent":{"kind":"move","dir":"e"}},{"at":160,"command":"queue","intent":{"kind":"move","dir":"w"}}]'
npm run experiment:clock -- --scenario mist_march --class warrior --seed survey-3 --advance 300 --trace '[{"at":40,"command":"look","yaw":1.57,"pitch":0.25}]'
npm run experiment:clock -- --scenario crypt_relic --class warrior --seed v2-clock-cli --advance 1200
npm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace - < tests/fixtures/clock-travel.json
npm run audit:clock -- --scenario deep_campaign --hero warrior --policy aggressive --seed audit-0 --delay 0
npm run audit:clock -- --scenario crypt_relic --hero pyromancer --policy defensive --seed audit-0 --delay 0 --pace sneak
npm run mcp        # Start stdio MCP server
node --import tsx tools/chronicleAudit.ts --stdio  # Replay 50 clears through MCP, check CLI and compare optional rewards
npm run playtest   # Run paired-seed policy balance simulation
```

In Adventure CLI and MCP, `{"at":0,"command":"steer","yaw":0,"sneak":true}` moves north quietly. Each steer input sets both direction and stance. Set `yaw` to `null` to stand still. Omit `sneak` to release it. [Paired corridor and courtyard inputs (Korean)](docs/audit/quiet-approach.md)

Adventure CLI and MCP expose a [combat timeline](docs/v2/ENGINE.md#v2513-공개-전투-시각) linking player attack starts and resolutions to public event cursors. See the [first combat comparison](docs/audit/stroll-cycle.md) and [paired trial commands](docs/hell-stroll/EXPERIMENTS.md#대표-전장-쌍-비교) for practice and campaign results.

[Adventure MCP clock and saves](docs/v2/ENGINE.md#experimental-mcp) · Select `mode: "adventure"` in `new_run`.

In [Hell Stroll](docs/hell-stroll/README.md), choose any of the five classes. Old links, saves and explicit CLI or MCP requests for `goblin_archer`, `orc` and `fire_elemental` retain their original identities. Play the campaign (`hell_stroll`) or practice a stage (`practice_01` through `practice_10`) with starting gear and separate saves and results. Press E once to operate the drawbridge, bell, cell bolts, mine mechanisms or fortress switches. Defeat the final guardian, collect the power source, return to the entrance and press E to escape.

In the bell court, line up scouts for Piercing Shot or draw them together for Flame Nova. Poisoners can throw a flask and retreat or ambush a poisoned target. Paladins heal on a holy hit and can throw their shield at distant foes. A Shield Warrior can sweep up to three enemies with one swing. Take the outer eastern stairs to bypass the shield bearer.

Back away from slams, sidestep arrows and leave the marked circle before it erupts. Defeating the red-banner captain interrupts orders. Arrows already in flight keep moving.

Track a flying wraith above the direction arrow, or leave the marked circle and strike after it lands. Back away from the Abyss Guardian’s sweep and sidestep its slam and fissures. In the last phase, hit the glowing core or counter with the Shield Warrior’s mace while the arms are lowered for double damage.

At the gate, line up the scouts or take the western detour. Walk up or down the central market ramp. Beyond the guardians, look west of the north exit on floor 7 for a weapon and east on floor 8 for armor. Each opposite wing has a healing potion. You can skip the gear and still level up and recover on entry to floors 2, 5, 7 and 10. Activate both fortress switches to open the side passages and raise the central stairs. Approach the stairs from the north and climb toward the entrance.

The [ten-stage comparison](docs/audit/ten-fields.md) covers direct routes, equipment detours, browser performance and older saves. Run `node --import tsx tools/strollBalance.ts campaign field-1` to compare the five classes and three legacy races on one seed. Use `practice` in place of `campaign` for individual stages.

Try `npm run experiment:clock -- --scenario practice_02 --class warrior --seed court-1 --advance 0`. In MCP, use `new_run` with `mode` set to `adventure` and pass the IDs as `scenarioId` and `classId`. The public build keeps [test pack](docs/hell-stroll/VALIDATION.md#최소-장면의-격리-기준) scenes and saves separate.

Use `--trace -` to read long Adventure traces from stdin. Replay supports up to 65,536 entries and two hours of logical time. Split gaps longer than 60 seconds with `advance` commands.

## Repository guide

The linked directory guides are in Korean. Follow the source links to the implementation, related checks and replay tools.

|Path|Responsibility|
|---|---|
|[src](src/README.md)|Adventure HUD and clock, Classic turns, content and translation|
|[content](content/README.md)|Base YAML definitions and authoring rules|
|[tools](tools/README.md)|CLI, MCP, scenario replays and policy comparisons|
|[tests](tests/README.md)|Engine and public session contracts, fixtures|
|[e2e](e2e/README.md)|Browser controls, layout and storage regressions|
|[.agents](.agents/README.md)|[check.sh](.agents/check.sh) commands and development skills|
|[.github/workflows](.github/workflows/README.md)|CI, Pages and the [PR template](.github/pull_request_template.md)|
|[docs](docs/PROJECT_PROPOSAL.md)|Product goals, [Adventure specifications](docs/v2/README.md) and [scenario checks](docs/audit/scenario-coverage.md)|
|[public](public/)|Static assets and [license information](docs/ASSET_PROVENANCE.md)|

- [index.html](index.html) provides the mount point and module entry. [vite.config.ts](vite.config.ts) configures React and static build paths.
- [package.json](package.json) defines commands and dependencies. [package-lock.json](package-lock.json) pins installed versions.
- [tsconfig.json](tsconfig.json) sets the type checking scope. [vitest.config.ts](vitest.config.ts) selects Node tests. [playwright.config.ts](playwright.config.ts) configures the browser and test server.
- [.editorconfig](.editorconfig) sets indentation and line endings. [.gitignore](.gitignore) excludes build outputs and caches.

When adding, moving or removing a file, update its directory guide and parent links in the same PR. Compare the entries with `git ls-files` and check each relative link and description. Exclude generated files and external dependencies. Run `.agents/check.sh docs` for whitespace and references in contributor instructions and skills.

## Vision

Gulmasil uses Dungeon Crawl Stone Soup (DCSS) for RPG depth, Barony for first-person spatial immersion, and Minecraft Dungeons for accessibility and audiovisual polish as lasting quality benchmarks. It aims to remove friction without removing meaningful decisions. [Quality benchmarks](docs/v2/QUALITY_BENCHMARKS.md) · [Post-MVP direction](docs/v2/POST_MVP_DIRECTION.md) (Korean).

- Turn-based tactical combat, procedural dungeons, permadeath, and meaningful character builds.
- Full keyboard and pointing-device control, contextual actions, safe auto-exploration, and readable combat feedback.
- Discrete grid simulation in Classic and continuous movement and directional attacks in Adventure. Automatic routes and terrain interactions still use cells.
- Data-defined classes, monsters, equipment, abilities, missions, scenarios, and loot, independent of engine logic.
- CC0 and CC-BY graphical and audio assets, with traceable provenance and a coherent pixel-art style.
- Local-first single-player play in a browser, with reproducible headless and MCP-assisted playtesting.

## Development

The first milestone is a small but complete dungeon run, not a general-purpose game engine. Development proceeds through independently verifiable vertical slices.

- [Project proposal](docs/PROJECT_PROPOSAL.md): design, architecture, stack, roadmap, and evaluation.
- [Hell Stroll experience improvement](docs/hell-stroll/IMPROVEMENT_PLAN.md): combat experience criteria, autonomous playtesting, Doom and research references, and implementation order (Korean).
- [안개 너머의 영지](docs/mist-march/README.md) · [Playtest results](docs/audit/march.md) · [Daggerfall](docs/reference/DAGGERFALL.md) (Korean)
- [AGENTS.md](AGENTS.md): engineering contracts, testing, and autonomous development workflow.
- [GitHub Issues](https://github.com/SaehwanPark/gulmasil/issues): bugs and feature requests.
- [Pull requests](https://github.com/SaehwanPark/gulmasil/pulls): ongoing implementation and decisions.

## License

Project-authored code and documentation are available under the [MIT License](LICENSE), unless otherwise noted. Third-party assets and dependencies retain their own licenses; asset-level attribution and provenance will be recorded before inclusion. DCSS, Barony, Minecraft Dungeons and Diablo are design references; this is an independent project, not an official derivative or affiliation.
