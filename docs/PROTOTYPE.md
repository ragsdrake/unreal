# Browser Prototype

A playable test of the game, used to try out rules and balance before they are built in Unreal.
It is not the game's final renderer: the Unreal plan (3D, first/third person) is unchanged. The isometric
low-poly diorama look is a prototype style choice.

## Run

Open `prototype/index.html` in a browser. No server or build step is needed.

```bash
python3 tools/build_prototype_data.py     # after editing SourceData/ or Config/DefaultGame.ini
python3 tools/build_science_sources.py    # after editing the codex, protocol or mineral tables
node --test prototype/tests/*.test.js     # game rules, content, tutorial and the yellow arrow
```

## One source of truth

| Data | File | Read by Unreal today |
|---|---|---|
| Resources, machines, sectors | `SourceData/DataTables/DT_{Resources,Machines,Sectors}.csv` | Yes (CSV import) |
| Heartbeat, jump charge time | `Config/DefaultGame.ini` | Yes |
| Starting inventory | `SourceData/DataTables/DT_StartingInventory.csv` | Yes (`FStartingInventoryRow`) |
| Tutorial steps, help texts | `SourceData/DataTables/DT_{Tutorial,HelpTexts}.csv` | No, needs row structs and widgets |
| Plants, research, contracts | `SourceData/DataTables/DT_{Flora,Research,Contracts}.csv` | No, needs row structs |
| Achievements, trader offers, world events, story messages | `SourceData/DataTables/DT_{Achievements,Trades,WorldEvents,Story}.csv` | No, needs row structs |
| Furnishings, sound list | `SourceData/DataTables/DT_{Decor,Sounds}.csv` | No, needs row structs |
| Flight routes, Genome Project steps, journey goals | `SourceData/DataTables/DT_{Routes,GeneSteps,Journey}.csv` | No, needs row structs |
| Science codex, lab protocols, mineral kit | `SourceData/DataTables/DT_{Codex,Protocols,Minerals}.csv` | No, needs row structs. Each row carries an evidence status and a source, see `docs/SCIENCE_SOURCES.md` |
| Synth sound recipes | `SourceData/Audio/SynthRecipes.json` | No, Unreal would use the recorded files or MetaSounds |
| Recorded sounds | `SourceData/Audio/ElevenLabs/*.mp3` | No, import as `USoundWave` (convert to WAV first) |
| Start planet, hull, Genome Project ladder, travel (shuttle, refuel), hand gathering, sector layout, gravity, botany, upgrades, finds, events, trader, story pacing, expedition, stardust, sequencer, daily delivery, ship cat, ambience per sector | `SourceData/Tuning/PrototypeTuning.json` | No, becomes DataTables once the values feel right |

`prototype/js/data.js` and `prototype/js/samples.js` are generated. Do not edit them.

## Progression

A new game starts at `startRow` (Earth Base). The hub is one free shuttle away. Every other world needs the research
whose effect is `unlock:SECTOR` and pays the fuel in `DT_Routes` on each jump; the research rows form one chain.

Nothing may become a dead end: jumping to the ship or to the start planet is free, a Thermal Generator can be built
there from hand-gathered Iron Ore, and the Pilot Console turns Iron Ore into Energy Cells (`travel.refuelCost`). Keep
this true when changing prices; `tests/progression.test.js` checks it and walks every journey goal in order.

A Genome Project runs the rows of `DT_GeneSteps` in order. `work` steps wait by timestamp, the `gel` step is read
against a size ladder (`genomeProject` in the tuning file), and `finish` raises the genome level.

The stored save keeps the key `sib.save.v1`; its `version` field is converted in `upgradeSave`. Saves of version 1
get the routes in `openBeforeRoutes` through `state.granted`, which does not count as research for Star Seeds.

## Backdrop

`js/space.js` draws the Earth from simplified coastlines (`surfaceAt(longitude, latitude)`, covered by a test). The
map is computed once on a 1.5 degree grid. The globe is painted one pixel per block into a small canvas and
repainted only after it has turned by half a block, so it costs about as much per frame as the older noise planet.
Clouds and city lights are decoration, and sizes and distances in the sky are not to scale.

## Science content

Three tables carry real-world content, and each row says how well it is checked (`Status`): *Checked* means the
source page was read, *Reported* means only search results were seen, *Proposed* is a hypothesis, *Simplified* and
*Fiction* mark where the game differs on purpose. The status is shown on every card. Do not add a *Checked* row
without opening the page, and do not add a row without a source URL unless it is *Simplified* or *Fiction*. The
content test enforces the URL. A row that rests on several pages puts the links in `Url` separated by spaces and one
name per link in `Source`, separated by `; `. `docs/SCIENCE_SOURCES.md` lists every row and the known gaps.

Codex entries, protocols and story messages share one unlock rule format: `none`, `visit:SECTOR`, `research:ID`
or `STAT:AMOUNT` (any stat in `state.stats`, plus `hybrids`, `species` and `minerals`).

The mineral kit only offers candidates that the six tests can tell apart (hardness ranges that overlap count as
the same), so every sample has exactly one answer. Halite and gypsum cannot be told apart this way and never
appear together.

## Sound

Every sound is one row in `DT_Sounds` and exists as a synth recipe. Sounds with a file in
`SourceData/Audio/ElevenLabs/` (named after the row) also have a recorded version. The player picks the set in the
*Sound* panel and can play both versions of each sound side by side there.

`SampleGain` scales the recorded file so both sets are equally loud. After changing a recipe or a file, compare the
loudness again. `ambience` and `wind` are loops; all other sounds play once.

## Young players

The aim is that a six-year-old can play without reading much.

- **One yellow arrow** (`js/guide.js`) names the single next tap, from the first second to the last journey goal. It
  is pure logic over the game state. `tests/guide.test.js` plays the whole game doing only what it says, so a change
  that leaves the arrow pointing at nothing fails there. The tutorial steps (`DT_Tutorial`: `Where`, `Action`) go
  through the same routing.
- **On screen** `app.js` turns that action into a yellow ring on the button, or an arrow and a pulsing ring on the
  ground, plus one short sentence (`say.*` in `DT_HelpTexts`, at most nine words).
- **Read aloud** with the browser's own voice (`speechSynthesis`, English). The speaker button repeats the sentence.
- **Pictures** (`js/icons.js`, drawn here) stand for every resource, world, job and button.
- **Less at once:** buttons and numbers appear when `tuning.reveal` says they mean something. Longer explanations
  sit behind *Why?*. Science, sound, the test button and the save reset are under *Grown-ups*, together with three
  switches (read aloud, yellow arrow, show all buttons). These are stored in `sib.prefs.v1`, apart from the save.
- **No waiting at the start:** while the tutorial runs, a planted seed is ripe after `tutorial.growSeconds`.

Not checked with a child yet. All text is English, as the project requires.

## Languages

English is the source. `js/i18n.js` translates with `t('English sentence {gap}', { gap })`; the English sentence is the
key in `SourceData/Localization/de.json`. `tools/build_prototype_data.py` writes `js/de.js` from it. Texts of the data
tables are translated in place at load, the fixed words of `index.html` by walking the page. The language is `?lang=`,
else the saved choice, else the browser's. `tests/i18n.test.js` fails when a text has no German entry. A German plant
name needs a hyphen (`Deck-Farn`), so crossbreeding can join two names.

## itch.io package

`python3 tools/build_itch.py` writes `dist/itch/space-idle-botanist-itch.zip`. See `docs/ITCH.md`.

## Module map

| Prototype (`js/core.js`) | Unreal class | State in C++ |
|---|---|---|
| `hashString`, `makeStream` | `USIBRandomLibrary` | Exists (different random generator, so layouts differ) |
| `newState` | `USIBSaveGame`, `USIBGameInstance` | Exists, including starting inventory |
| `pendingYield`, `collect`, `resume`, `trySpend` | `UIdleEconomySubsystem`, `UResourceYieldComponent` | Exists, same accrual rule |
| `deploy` | `APlanetarySector::TryDeployMachine` | Exists, same sector check |
| `geneStatus`, `runGene`, `tickGene`, `pickLane`, `finishGene`, `multiplier` | `AGeneLab` | Single splice that spends costs, no steps, multiplier not applied |
| `jumpSeconds`, `arrive` | `USectorTravelSubsystem` | Jump exists, jumps cause no hull wear yet |
| `isShuttle`, `tripCost`, `jumpBlocker`, `refuel` | `USectorTravelSubsystem` | No fuel cost, no research gate |
| `journey`, `nextGoal` | new subsystem and widget | Does not exist |
| `repair`, hull wear | `UShipStatusComponent` | `ApplyHullDamage` exists, costs and repair rule do not |
| `runExport` | `USectorOverviewWidget` | Toggle exists, no export logic |
| `layout` | `UPCGFloraScatterSettings`, `UPCGAsteroidClusterSettings` | Flora and asteroid nodes exist, no terrain or pad layout |
| `gather` | none | New mechanic, prototype only |
| `plant`, `harvest`, `growth`, `runDrone`, `sample` | new planter component | Does not exist |
| `crossbreed`, `crossPreview`, `speciesOf` | `AGeneLab` | Does not exist |
| `upgrade`, `upgradeCost` | `AIdleMachineBase`, `UIdleEconomySubsystem` | Does not exist, `UpgradeCurve` is unused |
| `claim`, `research`, `lockOf` | new mission subsystem | Does not exist |
| `recover` | none | New mechanic, prototype only |
| `checkAchievements`, `statValue`, `yieldFactor` | new achievement subsystem | Does not exist |
| `traderVisit`, `trade` | new trader actor or subsystem | Does not exist |
| `eventOf`, `takeEventLoot` | new world event actor per sector | Does not exist |
| `nextMessage`, `readMessage` | new story subsystem and widget | Does not exist |
| `starSeedsFor`, `newExpedition` | `USIBSaveGame` reset with carried fields | Does not exist |
| `catchStardust` | jump screen widget | Does not exist |
| `sequenceFor`, `sequencerWait`, `finishSequence` | `AGeneLab` plus a widget | Does not exist |
| `buyDecor`, `petCat`, `hasCat` | new hub furnishing actors | Does not exist |
| `dailyStatus`, `claimDaily` | new subsystem using the save timestamps | Does not exist |
| `unlockMet`, `codexOpen`, `readCodex` | new codex subsystem and widget | Does not exist |
| `protocolOrder`, `finishProtocol` | new lab bench widget | Does not exist |
| `mineralCase`, `mineralTest`, `mineralConflict`, `identifyMineral` | new mineral kit widget | Does not exist |
| `gravity`, `jumpProfile`, `floats` | `UCharacterMovementComponent::GravityScale` on `ASIBCharacter` | Needs a `GravityScale` column in `FSectorDef` |
| `js/tutorial.js` | new subsystem or widget | Does not exist |
| `js/guide.js`, `visible` | new guidance subsystem and widget | Does not exist |

`js/render.js`, `js/space.js`, `js/hub.js` (the station looks), `js/audio.js`, `js/icons.js`, `js/i18n.js` and
`js/app.js` are presentation and input. Nothing in them
is meant to be ported.
