# Browser Prototype

A playable test of the core loop, used to try out rules and balance before they are built in Unreal.
It is not the game's final renderer: the Unreal plan (3D, first/third person) is unchanged. The isometric
low-poly diorama look is a prototype style choice.

## Run

Open `prototype/index.html` in a browser. No server or build step is needed.

```bash
python3 tools/build_prototype_data.py     # after editing SourceData/ or Config/DefaultGame.ini
node --test prototype/tests/core.test.js  # game rules
```

## One source of truth

| Data | File | Read by Unreal today |
|---|---|---|
| Resources, machines, sectors | `SourceData/DataTables/DT_{Resources,Machines,Sectors}.csv` | Yes (CSV import) |
| Heartbeat, jump charge time | `Config/DefaultGame.ini` | Yes |
| Starting inventory | `SourceData/DataTables/DT_StartingInventory.csv` | No, needs a row struct and seeding code |
| Hull, gene splice, hand gathering, sector layout | `SourceData/Tuning/PrototypeTuning.json` | No, becomes DataTables once the values feel right |

`prototype/js/data.js` is generated. Do not edit it.

## Module map

| Prototype (`js/core.js`) | Unreal class | State in C++ |
|---|---|---|
| `hashString`, `makeStream` | `USIBRandomLibrary` | Exists (different random generator, so layouts differ) |
| `newState` | `USIBSaveGame`, `USIBGameInstance` | Exists, without starting inventory |
| `pendingYield`, `collect`, `resume`, `trySpend` | `UIdleEconomySubsystem`, `UResourceYieldComponent` | Exists, see difference 1 |
| `deploy` | `APlanetarySector::TryDeployMachine` | Exists, see difference 2 |
| `splice`, `multiplier` | `AGeneLab` | Spends costs, multiplier not applied |
| `jumpSeconds`, `arrive` | `USectorTravelSubsystem` | Jump exists, jumps cause no hull wear yet |
| `repair`, hull wear | `UShipStatusComponent` | `ApplyHullDamage` exists, costs and repair rule do not |
| `runExport` | `USectorOverviewWidget` | Toggle exists, no export logic |
| `layout` | `UPCGFloraScatterSettings`, `UPCGAsteroidClusterSettings` | Flora and asteroid nodes exist, no terrain or pad layout |
| `gather` | none | New mechanic, prototype only |

`js/render.js` and `js/app.js` are presentation and input. Nothing in them is meant to be ported.

## Differences to fix in C++

1. `UIdleEconomySubsystem::CollectYield` and `RecalculateOfflineProgress` set `LastCollectUtcTicks` to now even
   when the yield was rounded down, so frequent collection loses progress. The prototype advances the timestamp
   only by the time it paid out.
2. `TryDeployMachine` does not check `FSectorDef::AllowedMachineRows`.
3. A new save starts with an empty ledger while every machine has a build cost, so nothing can be deployed.
