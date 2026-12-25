# Developing Gulmasil

[Overview](README.en.md) · [Content authoring](docs/CONTENT_AUTHORING.md) · [Changelog](CHANGELOG.md)

## Build and Play

Run from the repository root. CI uses Node.js 22 and pnpm install --frozen-lockfile.

```bash
pnpm install
pnpm run dev        # Start browser dev server (Vite)
pnpm run typecheck  # Run strict TypeScript check
pnpm run quality    # Check type escapes and unsafe flows
pnpm test           # Run Vitest contract tests
pnpm exec playwright install chromium
pnpm run build      # Build static bundle (dist/)
pnpm run test:e2e   # Run Playwright browser smoke tests
```

### Replay runs with the CLI and MCP

```bash
pnpm run cli -- --seed abyss-0 --commands "e,e,wait"
pnpm run experiment:clock -- --scenario practice_02 --class pyromancer --seed court-1 --advance 1800 --trace '[{"at":0,"command":"primary","down":true}]'
pnpm run experiment:clock -- --seed v2-clock-cli --move e --advance 1200  # Adventure movement and enemy clock
pnpm run experiment:clock -- --scenario deep_gauntlet --class pyromancer --seed crypt-1728 --advance 380 --trace '[{"at":0,"command":"steer","yaw":1.5707963267948966},{"at":80,"command":"steer","yaw":null},{"at":80,"command":"submit","intent":{"kind":"aim","attack":"skill","skillId":"firebolt","yaw":0}}]'
pnpm run experiment:clock -- --seed v2-clock-cli --advance 400 --trace '[{"at":0,"command":"submit","intent":{"kind":"move","dir":"e"}},{"at":160,"command":"queue","intent":{"kind":"move","dir":"w"}}]'
pnpm run experiment:clock -- --scenario mist_march --class warrior --seed survey-3 --advance 300 --trace '[{"at":40,"command":"look","yaw":1.57,"pitch":0.25}]'
pnpm run experiment:clock -- --scenario crypt_relic --class warrior --seed v2-clock-cli --advance 1200
pnpm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace - < tests/fixtures/clock-travel.json
pnpm run audit:clock -- --scenario deep_campaign --hero warrior --policy aggressive --seed audit-0 --delay 0
pnpm run audit:clock -- --scenario crypt_relic --hero pyromancer --policy defensive --seed audit-0 --delay 0 --pace sneak
pnpm run mcp        # Start stdio MCP server
node --import tsx tools/scenarioAudit.ts --stdio  # Replay all 18 adventures through the engine, CLI and MCP
node --import tsx tools/chronicleAudit.ts --stdio  # Replay 50 clears through MCP, check CLI and compare optional rewards
pnpm run playtest   # Run paired-seed policy balance simulation
```

See [all 18 adventures and six Classic scenarios](docs/audit/scenario-coverage.md) for controls and ground routes. New adventures use ruleset 83. To compare earlier runs, follow the [capture and restore procedure](docs/audit/remaster-compat.md). Use `scenarioAudit.ts capture` and `check` to compare the original inputs and final random state. To [check saves during combat](docs/audit/combat-resume.md), use `pushes` for knockbacks and `intervals` for a sample between each pair of inputs. M and Tab while aiming open maps in the browser. The CLI and MCP use public observations for navigation.

From rules 57, every new adventure reports `jumpEnabled`. Send `{"at":0,"command":"jump","down":true}` to jump and `down:false` to release. Check the observation first on resumed runs.

In Adventure CLI and MCP, `{"at":0,"command":"steer","yaw":0,"sneak":true}` moves north quietly. Each steer input sets both direction and stance. Set `yaw` to `null` to stand still. Omit `sneak` to release it. [Paired corridor and courtyard inputs (Korean)](docs/audit/quiet-approach.md)

Adventure CLI and MCP expose a [combat timeline](docs/v2/ENGINE.md#v2513-공개-전투-시각) linking player attack starts and resolutions to public event cursors. See the [first combat comparison](docs/audit/stroll-cycle.md) and [paired trial commands](docs/hell-stroll/EXPERIMENTS.md#대표-전장-쌍-비교) for practice and campaign results.

Run `node --import tsx tools/strollMasters.ts prison warrior --stdio` to compare [responses to the duelist (Korean)](docs/audit/sword-master.md). Run `node --import tsx tools/strollMasters.ts doors ranger --stdio` for the [Jade mage (Korean)](docs/audit/barrier-mage.md). Run `node --import tsx tools/strollMasters.ts fort warrior --stdio` for the [Goldstring archer (Korean)](docs/audit/longbow-master.md). Each line includes the inputs and public results of one attempt.

Run `node --import tsx tools/strollHeart.ts ranger route-1` to reproduce the [Heart reinforcements and escape comparison (Korean)](docs/audit/heart-reinforcements.md). Change the class and seed to compare practice and full runs. Each JSON line reports the previous rules, the current rules, or a control where enemy shots pass through other enemies. The control cannot be saved as a regular Adventure run.

[Adventure MCP clock and saves](docs/v2/ENGINE.md#experimental-mcp) · Select `mode: "adventure"` in `new_run`.

Use `--trace -` to read long Adventure traces from stdin. Replay supports up to 65,536 entries and two hours of logical time. Split gaps longer than 60 seconds with `advance` commands.

In [Hell Stroll](docs/hell-stroll/README.md), choose any of the five classes. Old links, saves and explicit CLI or MCP requests for `goblin_archer`, `orc` and `fire_elemental` retain their original identities. Play the campaign (`hell_stroll`) or practice a stage (`practice_01` through `practice_10`) with starting gear and separate saves and results.

The [ten-stage comparison](docs/audit/ten-fields.md) covers direct routes, equipment detours, browser performance and older saves. Run `node --import tsx tools/strollBalance.ts campaign field-1` to compare the five classes and three legacy races on one seed. Use `practice` in place of `campaign` for individual stages.

Try `pnpm run experiment:clock -- --scenario practice_02 --class warrior --seed court-1 --advance 0`. In MCP, use `new_run` with `mode` set to `adventure` and pass the IDs as `scenarioId` and `classId`. The public build keeps [test pack](docs/hell-stroll/VALIDATION.md#최소-장면의-격리-기준) scenes and saves separate.

[Adventure design](docs/v2/README.md) · [Chronicle clears by class and save compatibility](docs/audit/chronicle.md) · [Release checks and limits](docs/audit/v2-release.md) · [Browser captures and performance](docs/audit/v2-gui.md) · [Policy results](docs/audit/v2-clock.md) · [Continuous space checks](docs/audit/adventure-space.md) (Korean)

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
- [package.json](package.json) defines commands and dependencies. [pnpm-lock.yaml](pnpm-lock.yaml) pins installed versions.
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

Edit both [manuals](public/manual/) together. Vite copies them into the build. The [screenshots](docs/screenshots/) show the bell courtyard and Classic Episode 1 in Chromium with seed `field-1`.
