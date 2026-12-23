# STATUS.md — Space Idle Botanist (UE5)

> Durable project memory. Updated and re-output at the start of every working session.
> Rule: no new C++ or Blueprint logic is generated without this context first.

**Last Updated:** 2026-12-23
**Phase:** 3 — Logic Implementation + Content Spec (CODE COMPLETE, UE 5.5), plus a browser prototype that now runs ahead of the C++ in content. Next gates: prototype playtest feedback, editor-side verification (Phase 3c) on the user's machine.

---

## 1. Current Architecture State

- **Engine target:** UE 5.5, module `SpaceIdleBotanist` (prefix `SIB`). Full layer breakdown lives in `docs/ARCHITECTURE.md`; editor construction steps in `docs/BLUEPRINT_GUIDE.md`; DataTable sources in `SourceData/DataTables/*.csv`.
- **All former `// Phase 3:` stubs are now implemented:**
  - **Offline progress:** `UIdleEconomySubsystem::RecalculateOfflineProgress` loads the save ledger + deploy records, credits `ComputeYieldFromTicks` per machine (clamped, int64), advances timestamps. `FlushToSave` round-trips state on every `USIBGameInstance::WriteSaveGame`.
  - **Deploy persistence:** `APlanetarySector::TryDeployMachine` (spend → record → deferred spawn → row + record-index injection), `RestoreDeployedMachines` respawns from records on sector load. Deployed machines use their economy record as the **single accrual authority**; the local `UResourceYieldComponent` only serves hand-placed actors (no double-crediting).
  - **Travel:** `USectorTravelSubsystem::HandleChargeComplete` saves, resolves `FSectorDef.LevelRef`, opens the level; `ASIBGameModeSector::StartPlay` calls `NotifyArrivedInSector` to complete the state machine.
  - **Seeds:** sector game mode restores the persisted seed or first-rolls one (time-entropy, then persisted forever — RISK-002); `APlanetarySector::TriggerGeneration` stamps every managed `UPCGComponent` with a per-actor-salted seed and regenerates.
  - **PCG:** both elements implemented — asteroid cluster scatter (radial-falloff packing, per-point deterministic seeds) and flora scatter (density-derived jittered grid, `SamplePoint` projection, slope/altitude rejection from `USectorGenParams`). Species selection intentionally delegated to the Static Mesh Spawner's weighted entries.
- **Data added:** `FMachineDef.MachineClass` (soft class for deploy spawning). CSV seed content: 5 resources, 4 machines, 5 sectors (incl. `Sector.Hub` for the return trip and `Lunar Crater Alpha`).
- **Content spec:** `docs/BLUEPRINT_GUIDE.md` §1–10 defines every BP/WBP/IMC/GP/PCG/level asset and its wiring; §11 is the smoke-test script.

- **Browser prototype (`prototype/`):** playable core loop (hub, jumps, deploy, offline yield, splice, export, hull) with tutorial, help texts, per-location gravity (jump, hop, float, debris), live space backdrop and warp effect. Block diorama look is a prototype style choice. Shares CSVs/INI with Unreal via `tools/build_prototype_data.py`. Module map in `docs/PROTOTYPE.md`. Tests: `node --test prototype/tests/*.test.js`.
- **Prototype content (not in Unreal yet):** Greenhouse with growth by timestamp, wild plants per world, species crossbreeding, machine levels, contracts and research (`DT_Flora`, `DT_Research`, `DT_Contracts`), meteorites and supply pods, two researched worlds (Europa Ice Shelf, Titan Dunes) with Ice Drill and Methane Pump, a ship wing and a harvest drone. Older saves are upgraded on load.
- **Second content wave (prototype only):** Logbook (herbarium, 12 achievements, suit colors, read messages), radiant plants, a trader who docks on a timetable, one event per world (dust devil, geyser, crystals, methane rain, solar flare once per visit, lunar relic), 9 story messages, a robot helper, and New Expedition (restart that keeps the collection and pays Star Seeds as a permanent yield bonus). Tables: `DT_Achievements`, `DT_Trades`, `DT_WorldEvents`, `DT_Story`.
- **Third content wave (prototype only):** Stardust caught during jumps (new resource), Gene Sequencer memory game, six furnishings including a ship cat, daily delivery with a seven-day streak, four more achievements. Table: `DT_Decor`.
- **Science content (prototype only):** a Science panel with a codex of 31 entries (Biology, Geology, Reality Check of the game itself) that unlock through play, a Lab Bench with six real methods to put in order (DNA extraction, PCR, gel electrophoresis, tissue culture, thin sections, U-Pb dating), and a mineral kit that identifies 12 minerals through six tests, with a cabinet. Every card shows an evidence status. Tables: `DT_Codex`, `DT_Protocols`, `DT_Minerals`; evidence log in `docs/SCIENCE_SOURCES.md`.
- **Polish pass (prototype only):** the Earth is drawn from simplified real coastlines (deserts, ice caps, clouds, invented city lights, eastward rotation) on the ship, the Moon and in orbit; the Earth, the gas giants and Saturn's ring are fully on screen; own layouts for sideways and small phones; name tags keep out of each other's way; the panel's Close button stays in reach while scrolling.
- **Sound (prototype only):** 25 sounds in `DT_Sounds`, each synthesized from `SourceData/Audio/SynthRecipes.json`; 12 of them also recorded with ElevenLabs. Switchable and comparable in the *Sound* panel, loudness matched by measurement.

## 2. Known Bugs & Performance Bottlenecks

- **BUG-001 / 002 / 003 (FIXED in C++, not compiled):** starting inventory from `DT_StartingInventory`; `UResourceYieldComponent::ConsumeYield` keeps fractions; `TryDeployMachine` enforces `AllowedMachineRows`. New watch-list items for the first build: `FStartingInventoryRow`, `ForeachRow` in `SeedStartingInventory`.
- **PORT-001 (OPEN):** `DT_Flora`, `DT_Research`, `DT_Contracts`, `DT_Achievements`, `DT_Trades`, `DT_WorldEvents`, `DT_Story`, `DT_Decor`, `DT_Sounds`, `DT_Codex`, `DT_Protocols` and `DT_Minerals` have no row structs; no C++ for planters, crossbreeding, machine levels, missions, finds, events, trading, achievements, the expedition restart, stardust, the sequencer, furnishings, the daily delivery or audio. `DT_Machines`/`DT_Sectors` already list the new rows, so Unreal also needs `BP_IceDrill`, `BP_MethanePump` and the Europa/Titan levels and GP assets before those rows can be used.
- **FACT-001 (DONE, 2026-12-23):** all 29 *Reported* science cards and the one hypothesis card were compared with their pages; 29 are now *Checked*, the hypothesis stays *Proposed*. Many texts were corrected to what the pages say (e.g. the cat's altitude, a dead NHGRI link, claims that stood on no linked page). Cards may link several pages. Still inferred: most "no fizz" and "not attracted" mineral answers. `docs/SCIENCE_SOURCES.md` lists the remaining gaps. The check says the pages carry the claims, not that an expert reviewed them.
- **DEVICE-001 (OPEN):** layout and frame time were only checked in headless Chromium (nine window sizes; 4x CPU throttle for speed). No real phone or other browser yet.
- **AUDIO-001 (OPEN):** no sound has been listened to by a person. The ElevenLabs takes were picked and both sets balanced by length and level measurements only. Wanted: user verdict per sound in the *Sound* panel.
- **BALANCE-001 (OPEN):** contract amounts, research prices, grow times, upgrade costs, trade offers, event rewards, achievement bonuses, the Star Seed rate, furnishing prices, sequencer rewards and daily rewards are first guesses, not playtested by a person. Watch: the harvest drone plus the test button *skip 1 hour* earns harvest achievements very quickly.
- **VERIFY-001 (OPEN, now the critical path):** still no compile — the toolchain lives on the user's machine. Watch-list, in order of likelihood: `Context->GetSeed()` / `bUseSeed` / `CanExecuteOnlyOnMainThread` signatures in the PCG elements, `UPCGComponent::Seed` public access in `APlanetarySector::TriggerGeneration`, `FFloatInterval` inline defaults. Everything else is standard UE API.
- **VERIFY-002 (OPEN):** DataTable CSV import syntax for `TMap<FName,int64>` (BuildCosts) and `TArray<FName>` should be confirmed on first import; adjust the CSVs, not the structs, if the parser complains.
- **KNOWN-001 (accepted for now):** record indices into `UIdleEconomySubsystem::DeployedMachines` are stable only because the array is append-only; machine removal/refunding (not yet a feature) must switch to stable IDs (GUID per record) before any delete path is added.
- **RISK-001 / RISK-003:** mitigated in code (int64 + clamped deltas). **RISK-002:** mitigated end-to-end (restore-never-reroll now wired). **PERF-001:** C++ emits points only; ISM/HISM enforcement is a content rule in the guide (§9). **PERF-002/003:** mitigated in code (delegate-driven UI, 10 Hz scan).

## 3. Next Immediate Steps

0. User listens to both sound sets (AUDIO-001) and playtests the content; adjust balance in `SourceData/`. Then port the content that stays (PORT-001). The grey-box trailer (`tools/trailer/`) shows the version before all three content updates and has no sound.
   - Music is still missing.
   - Distribution and revenue options: see `docs/PUBLISHING.md`.
1. **Phase 3c (user's machine):** generate project files, build `SpaceIdleBotanistEditor`, report compile errors (PCG watch-list first) for immediate fixes.
2. Import CSVs and build the content per `docs/BLUEPRINT_GUIDE.md`; run the §11 smoke-test script (movement/interaction, jump drive, offline accrual, PCG determinism, `stat pcg`).
3. **Phase 4 candidates (need user prioritization):** machine upgrade flow (UpgradeCurve consumption, the prototype has a first rule), `[Automated Mineral Export]` timer logic, gene-splice yield modifier stack, hull damage events during jumps, machine removal (requires KNOWN-001 stable IDs), placement-preview UX for deployment.
