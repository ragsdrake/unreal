#!/usr/bin/env python3
"""Generates prototype/js/data.js from the same sources Unreal imports.

Run after editing SourceData/ or Config/DefaultGame.ini:
    python3 tools/build_prototype_data.py
"""
import base64
import configparser
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TABLES = ROOT / "SourceData" / "DataTables"
AUDIO = ROOT / "SourceData" / "Audio"
LOCALIZATION = ROOT / "SourceData" / "Localization"


def rows(name):
    with open(TABLES / name, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            yield row.pop("---"), row


def cost_map(text):
    return {res: int(amount) for res, amount in re.findall(r"\(\s*([\w.]+)\s*,\s*(\d+)\s*\)", text)}


def ini_value(section, key):
    parser = configparser.ConfigParser(strict=False, interpolation=None, comment_prefixes=(";",))
    parser.read(ROOT / "Config" / "DefaultGame.ini", encoding="utf-8")
    return float(parser[section][key])


def sounds():
    recipes = json.loads((AUDIO / "SynthRecipes.json").read_text(encoding="utf-8"))
    return {
        key: {"name": row["DisplayName"], "volume": float(row["Volume"]), "loop": row["Loop"] == "True",
              "sampleGain": float(row["SampleGain"]), "synth": recipes[key]}
        for key, row in rows("DT_Sounds.csv")
    }


def samples():
    """Recorded sounds travel inside a script, so the page also works when opened from disk."""
    known = {key for key, _ in rows("DT_Sounds.csv")}
    return {path.stem: base64.b64encode(path.read_bytes()).decode("ascii")
            for path in sorted((AUDIO / "ElevenLabs").glob("*.mp3")) if path.stem in known}


def build():
    tuning = json.loads((ROOT / "SourceData" / "Tuning" / "PrototypeTuning.json").read_text(encoding="utf-8"))
    return {
        "resources": {
            key: {"name": row["DisplayName"], "exportable": row["bIsExportable"] == "True"}
            for key, row in rows("DT_Resources.csv")
        },
        "machines": {
            key: {
                "name": row["DisplayName"],
                "resource": row["YieldResourceRow"],
                "yieldPerSecond": float(row["YieldPerSecond"]),
                "costs": cost_map(row["BuildCosts"]),
                "maxOfflineHours": float(row["MaxOfflineHours"]),
            }
            for key, row in rows("DT_Machines.csv")
        },
        "sectors": {
            key: {"name": row["DisplayName"], "allowed": re.findall(r"[\w.]+", row["AllowedMachineRows"])}
            for key, row in rows("DT_Sectors.csv")
        },
        "startingInventory": {key: int(row["Amount"]) for key, row in rows("DT_StartingInventory.csv")},
        "routes": {
            key: {"costs": cost_map(row["FuelCosts"]), "summary": row["Summary"]}
            for key, row in rows("DT_Routes.csv")
        },
        "geneSteps": [
            {"id": key, "name": row["DisplayName"], "kind": row["Kind"], "seconds": float(row["Seconds"]),
             "costs": cost_map(row["Costs"]), "what": row["What"], "why": row["Why"], "card": row["Card"],
             "action": row["Action"], "easy": row["Easy"], "button": row["Button"], "icon": row["Icon"]}
            for key, row in rows("DT_GeneSteps.csv")
        ],
        "journey": [
            {"id": key, "chapter": row["Chapter"], "title": row["Title"], "doneWhen": row["DoneWhen"],
             "icon": row["Icon"], "how": row["How"]}
            for key, row in rows("DT_Journey.csv")
        ],
        "tutorial": [
            {"id": key, "where": row["Where"], "action": row["Action"], "doneWhen": row["DoneWhen"], "icon": row["Icon"],
             "text": row["Text"]}
            for key, row in rows("DT_Tutorial.csv")
        ],
        "help": {key: row["Text"] for key, row in rows("DT_HelpTexts.csv")},
        "flora": {
            key: {"name": row["DisplayName"], "shape": row["Shape"], "color": row["Color"], "accent": row["Accent"],
                  "grow": float(row["GrowSeconds"]), "yield": int(row["BiomassYield"]), "home": row["HomeSector"]}
            for key, row in rows("DT_Flora.csv")
        },
        "research": {
            key: {"name": row["DisplayName"], "text": row["Description"], "points": int(row["CostPoints"]),
                  "costs": cost_map(row["CostResources"]), "requires": row["Requires"], "effect": row["Effect"]}
            for key, row in rows("DT_Research.csv")
        },
        "contracts": [
            {"id": key, "text": row["Text"], "goal": row["Goal"], "amount": int(row["Amount"]),
             "points": int(row["Points"]), "reward": {row["RewardResource"]: int(row["RewardAmount"])},
             "requires": row["Requires"]}
            for key, row in rows("DT_Contracts.csv")
        ],
        "achievements": [
            {"id": key, "name": row["DisplayName"], "text": row["Description"], "stat": row["Stat"],
             "target": int(row["Target"]), "bonus": row["Bonus"]}
            for key, row in rows("DT_Achievements.csv")
        ],
        "trades": [
            {"id": key, "give": {row["GiveResource"]: int(row["GiveAmount"])},
             "get": {row["GetResource"]: int(row["GetAmount"])} if row["GetResource"] else {},
             "points": int(row["GetPoints"]), "species": row["GetSpecies"], "requires": row["Requires"]}
            for key, row in rows("DT_Trades.csv")
        ],
        "worldEvents": {
            row["Sector"]: {"id": key, "name": row["DisplayName"], "kind": row["Kind"], "resource": row["Resource"],
                            "amount": int(row["Amount"]), "count": int(row["Count"]), "message": row["Message"], "look": row["Look"]}
            for key, row in rows("DT_WorldEvents.csv")
        },
        "story": [
            {"id": key, "title": row["DisplayName"], "trigger": row["Trigger"], "text": row["Text"]}
            for key, row in rows("DT_Story.csv")
        ],
        "decor": [
            {"id": key, "name": row["DisplayName"], "text": row["Description"], "look": row["Look"],
             "x": int(row["X"]), "y": int(row["Y"]), "w": int(row["Width"]), "d": int(row["Depth"]),
             "costs": cost_map(row["Costs"])}
            for key, row in rows("DT_Decor.csv")
        ],
        "codex": [
            {"id": key, "category": row["Category"], "title": row["Title"], "text": row["Text"],
             "status": row["Status"], "source": row["Source"], "url": row["Url"], "unlock": row["Unlock"],
             "hint": row["Hint"]}
            for key, row in rows("DT_Codex.csv")
        ],
        "protocols": [
            {"id": key, "category": row["Category"], "title": row["Title"], "intro": row["Intro"],
             "steps": [dict(zip(("text", "why"), part.split("::", 1))) for part in row["Steps"].split(" | ")],
             "points": int(row["Points"]), "status": row["Status"], "source": row["Source"], "url": row["Url"],
             "unlock": row["Unlock"], "hint": row["Hint"]}
            for key, row in rows("DT_Protocols.csv")
        ],
        "minerals": [
            {"id": key, "name": row["DisplayName"], "hardness": [float(row["HardnessLow"]), float(row["HardnessHigh"])],
             "streak": row["Streak"], "luster": row["Luster"], "magnet": row["Magnet"], "acid": row["Acid"],
             "color": row["Color"], "colorKey": row["ColorKey"], "swatch": row["Swatch"], "fact": row["Fact"],
             "status": row["Status"], "source": row["Source"], "url": row["Url"]}
            for key, row in rows("DT_Minerals.csv")
        ],
        "sounds": sounds(),
        "heartbeatSeconds": ini_value("/Script/SpaceIdleBotanist.IdleEconomySubsystem", "HeartbeatIntervalSeconds"),
        "jumpChargeSeconds": ini_value("/Script/SpaceIdleBotanist.SectorTravelSubsystem", "JumpChargeSeconds"),
        "tuning": tuning,
    }


if __name__ == "__main__":
    out = ROOT / "prototype" / "js" / "data.js"
    out.write_text(
        "// Generated by tools/build_prototype_data.py. Do not edit.\n"
        "(function (root) {\n"
        "  const data = " + json.dumps(build(), indent=2) + ";\n"
        "  if (typeof module !== 'undefined') module.exports = data; else root.SIB_DATA = data;\n"
        "})(this);\n",
        encoding="utf-8",
    )
    print("wrote", out.relative_to(ROOT))
    for source in sorted(LOCALIZATION.glob("*.json")):
        code = source.stem
        out = ROOT / "prototype" / "js" / (code + ".js")
        words = json.loads(source.read_text(encoding="utf-8"))
        out.write_text(
            "// Generated by tools/build_prototype_data.py from SourceData/Localization. Do not edit.\n"
            "(function (root) {\n"
            "  const words = " + json.dumps(words, ensure_ascii=False, indent=2) + ";\n"
            "  if (typeof module !== 'undefined') module.exports = words; else root.SIB_" + code.upper() + " = words;\n"
            "})(this);\n",
            encoding="utf-8",
        )
        print("wrote", out.relative_to(ROOT))
    out = ROOT / "prototype" / "js" / "samples.js"
    out.write_text(
        "// Generated by tools/build_prototype_data.py from SourceData/Audio. Do not edit.\n"
        "(function (root) {\n"
        "  const samples = " + json.dumps(samples(), indent=2) + ";\n"
        "  if (typeof module !== 'undefined') module.exports = samples; else root.SIB_SAMPLES = samples;\n"
        "})(this);\n",
        encoding="utf-8",
    )
    print("wrote", out.relative_to(ROOT))
