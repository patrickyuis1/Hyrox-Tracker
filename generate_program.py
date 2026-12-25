#!/usr/bin/env python3
"""
Generates js/program-data.js — the full 43-week day-by-day season plan
(3 Aug 2026 to 30 May 2027).

Design:
- The athlete's EXISTING heavy lift program (Back Squat, RDL, Bulgarian Split
  Squat, Leg Extension, Calf Raise / Bench, Spoto, Incline DB, Pull-up, Cable
  Row, Lateral Raise, Face Pull) is treated as already established and is NOT
  re-periodized here — prescription stays constant (the athlete keeps
  progressing load on their own scheme), only the exercise-of-the-day rotates
  for variety.
- What DOES progress week-to-week is exactly what the Cardiff Doubles result
  flagged: sled push/pull speed-under-fatigue, Roxzone transitions,
  compromised running, and simulation scope (stations 1-3 -> full 8-station).
- Week 1 is hand-authored to match exactly what was already given to the athlete.
- Weeks 4, 8, 11, 17 are benchmark/milestone weeks (hand-tuned).
- Race weeks (13, 18) are hand-authored in full.
"""

import hashlib
import json
import os
import sys
from datetime import date, timedelta

PROGRAM_START = date(2026, 8, 3)  # Monday, Week 1 Day 1
RACE1 = date(2026, 11, 1)
RACE2 = date(2026, 12, 4)
RACES = [
    {"id": "race1", "kind": "hyrox", "label": "Race 1", "city": "Birmingham", "date": "2026-11-01", "result": "1:13:43"},
    {"id": "race2", "kind": "hyrox", "label": "Race 2", "city": "London", "date": "2026-12-04", "startWindow": ["14:30", "15:10"], "result": "1:11:21"},
    {"id": "race3", "kind": "hyrox", "label": "Race 3", "city": "Manchester", "short": "HYROX Manchester", "date": "2027-01-24", "startWindow": ["08:00", "12:10"], "priority": "B", "goal": "1:09:45-1:10:30"},
    {"id": "metrix1", "kind": "metrix", "label": "METRIX", "city": "Manchester", "short": "METRIX", "date": "2027-02-27", "priority": "B", "goal": "Steady output, no injuries"},
    {"id": "race4", "kind": "hyrox", "label": "Race 4", "city": "Glasgow", "short": "HYROX Glasgow", "date": "2027-03-14", "startWindow": ["08:00", "12:00"], "priority": "A", "goal": "Sub-1:09"},
    {"id": "race5", "kind": "hyrox", "label": "Race 5", "city": "Kraków", "short": "Kraków Pro Doubles", "date": "2027-05-08", "startWindow": ["19:10", "20:30"], "priority": "B", "goal": "Clean Pro lanes, no penalties", "pro": True},
    {"id": "half1", "kind": "half", "label": "Half marathon", "city": "Great Manchester", "short": "Half marathon", "date": "2027-05-23", "startWindow": ["08:00", "08:30"], "priority": "A", "goal": "Sub-1:45 (4:58/km)"},
]

# Official splits. London's timing mats counted part of each run as Roxzone, so
# only runs + Roxzone together compare fairly. Cardiff published no Roxzone time;
# its figure is the overall time minus the stations.
RESULTS = [
    {"name": "Cardiff", "date": "2026", "overall": "1:22:32", "runrox": "51:04",
     "stations": {"ski": "4:13", "push": "2:53", "pull": "4:10", "bbj": "3:53", "row": "4:55", "farmers": "2:24", "lunges": "4:10", "wallballs": "4:50"}},
    {"name": "Birmingham", "date": "2026-11-01", "overall": "1:13:43", "runtotal": "37:54", "roxzone": "5:52", "runrox": "43:46", "penalty": "30 s", "avgHr": 177,
     "stations": {"ski": "3:56", "push": "3:06", "pull": "4:35", "bbj": "3:24", "row": "4:36", "farmers": "1:34", "lunges": "4:05", "wallballs": "4:46"}},
    {"name": "London", "date": "2026-12-04", "overall": "1:11:21", "runtotal": "28:30", "roxzone": "13:12", "runrox": "41:42", "penalty": "15 s", "avgHr": 177,
     "stations": {"ski": "4:22", "push": "2:14", "pull": "4:08", "bbj": "3:35", "row": "4:43", "farmers": "1:59", "lunges": "3:55", "wallballs": "4:48"}},
]

ATHLETE = {
    "restHr": 44, "maxHr": 196, "lthr": 175,
    "zones": [
        {"z": "Z1", "lo": 120, "hi": 135, "use": "Warm-ups, recovery"},
        {"z": "Z2", "lo": 135, "hi": 150, "use": "Easy and long runs - about 80% of your running"},
        {"z": "Z3", "lo": 150, "hi": 166, "use": "Grey zone - pass through it, don't live in it"},
        {"z": "Z4", "lo": 166, "hi": 181, "use": "Threshold, half marathon and HYROX race effort"},
        {"z": "Z5", "lo": 181, "hi": 196, "use": "The last part of a race"},
    ],
    "paces": [
        {"name": "Easy", "pace": "5:35-5:55/km", "hr": "135-150"},
        {"name": "Long", "pace": "5:35-5:55/km", "hr": "135-150, up to 155 in the last 20 min"},
        {"name": "800 m reps", "pace": "4:20-4:30/km", "hr": "170-182"},
        {"name": "Steady tempo", "pace": "4:45-4:50/km", "hr": "165-173"},
        {"name": "Half marathon", "pace": "4:55-4:58/km", "hr": "165-172"},
        {"name": "HYROX laps, Manchester and Glasgow", "pace": "4:35-4:45/km", "hr": "172 or below on run 1, then 175-180"},
        {"name": "HYROX Pro laps, Kraków", "pace": "4:40-4:50/km", "hr": "172 or below on run 1, then 175-180"},
    ],
}

DAY_NAMES = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]

# ---------------------------------------------------------------------------
# Reusable exercise-block builders
# ---------------------------------------------------------------------------

def blk(name, pattern, prescription, detail="", cue="", video=None):
    b = {"name": name, "pattern": pattern, "prescription": prescription, "detail": detail, "cue": cue}
    if video:
        b["videoQuery"] = video
    return b

# ---------------------------------------------------------------------------
# Warm-up / cool-down — added to every gym day so the session actually spans
# a realistic ~70-80min gym visit, not just the "new" work being tracked.
# Three tiers: thorough (benchmark/simulation days), light (taper/race/
# recovery weeks - shorter on purpose), standard (everything else).
# ---------------------------------------------------------------------------

def warmup_block(category="standard"):
    if category == "thorough":
        return blk("Warm-Up", "run", "12-15 min",
                    "Easy bike or row, then full dynamic mobility (leg swings, hip openers, ankle rocks, band work), finishing with 2-3 short build-up efforts.",
                    "This is a maximal-effort day - don't rush this.")
    if category == "light":
        return blk("Warm-Up", "run", "5-8 min",
                    "Easy movement - just enough to feel ready.",
                    "Keep it light - this session is intentionally shorter this week.")
    return blk("Warm-Up", "run", "8-10 min",
                "Easy bike or row, then dynamic mobility - leg swings, hip openers, ankle rocks.", "")

def cooldown_block(category="standard"):
    if category == "thorough":
        return blk("Cool-Down + Mobility", "core", "10-12 min",
                    "Easy walk or spin, then extended stretching - hips, hamstrings, shoulders, calves.",
                    "Prioritise recovery after a maximal effort.")
    if category == "light":
        return blk("Cool-Down", "core", "5 min", "Easy movement + a brief stretch.", "")
    return blk("Cool-Down + Mobility", "core", "8-10 min",
                "Easy walk or spin, then static stretching - hips, hamstrings, shoulders.", "")

def gym_intensity_category(week_num, day):
    title = day["title"].upper()
    if "SIMULATION" in title or "BENCHMARK" in title:
        return "thorough"
    if week_num in (12, 13, 14, 15, 18, 19, 25, 26, 30, 32, 33, 40, 41, 42, 43):
        return "light"
    return "standard"

# ---------------------------------------------------------------------------
# Logging metadata — which blocks get a "log this for next time" input, and
# exactly which fields. Each exercise gets a FIELD LIST (not a fixed "type"),
# so combos like "weight AND time" or "total time + pacing" are just longer
# lists, rather than needing a new type name per combination.
# ---------------------------------------------------------------------------

def field(key, label, placeholder, inputmode="text", unit=""):
    return {"key": key, "label": label, "placeholder": placeholder, "inputmode": inputmode, "unit": unit}

LOG_WEIGHT      = [field("weight", "Weight", "kg", "decimal", "kg")]
LOG_TIME        = [field("time", "Time", "mm:ss", "numeric", "")]
LOG_WEIGHT_TIME = [field("weight", "Load", "kg", "decimal", "kg"), field("time", "Time", "mm:ss", "numeric", "")]
LOG_DISTANCE_HR = [field("distance", "Distance", "km", "decimal", "km"), field("hr", "Avg HR", "bpm", "numeric", "bpm")]
LOG_SKIERG      = [field("power", "Power Setting", "e.g. 8", "numeric", ""), field("time", "Time", "mm:ss", "numeric", "")]
LOG_PULLUP_OR_ROW = [field("weight", "Weight (pull-up)", "kg", "decimal", "kg"), field("time", "Time (row)", "mm:ss", "numeric", "")]
# Pacing schemas: total time, how long each rest break was, and how often
# (every N reps / every N metres) - lets you compare pacing strategy, not
# just the final time.
LOG_WALLBALL = [
    field("time", "Total Time", "mm:ss", "numeric", ""),
    field("restTime", "Rest Interval", "sec", "numeric", "s"),
    field("restEvery", "Per (reps)", "e.g. 20", "numeric", " reps"),
]
LOG_ROUNDS = [field("rounds", "Rounds done", "e.g. 10", "numeric", "")]
LOG_BURPEE = [
    field("time", "Total Time", "mm:ss", "numeric", ""),
    field("restTime", "Rest Interval", "sec", "numeric", "s"),
    field("restEvery", "Per (metres)", "e.g. 20", "numeric", "m"),
]

NON_LOGGABLE_NAMES = {
    "Warm-Up", "Cool-Down + Mobility", "Cool-Down", "Rest / Active Recovery",
    "Note", "Log every split", "Log splits", "Log total time + every transition",
    "Total time vs Cardiff (1:22:32)", "Strides", "Roxzone Transition Drill",
    "Core", "Full-Body Mobility Flow", "Bodyweight Circuit",
    "Great Manchester Half Marathon",
}
WEIGHT_PATTERNS = {"squat", "hinge", "lunge", "press", "pullup", "cablerow", "raise", "calf", "curl", "pushdown", "shrug", "dip"}
TIME_PATTERNS = {"rowerg"}  # patterns that stay simple time-only by default
PATTERN_LOG = {
    "sledpush": LOG_WEIGHT_TIME,
    "sledpull": LOG_WEIGHT_TIME,
    "carry": LOG_WEIGHT_TIME,       # Farmers Carry (Roxzone Transition Drill excluded above by name)
    "wallball": LOG_WALLBALL,
    "burpee": LOG_BURPEE,
    "skierg": LOG_SKIERG,
}
# Some exercises share a movement-pattern icon with something logged
# differently, or offer an either/or choice that needs a custom combo -
# name overrides win over pattern.
NAME_OVERRIDES = {
    "Sandbag Lunges": LOG_TIME,                          # shares "lunge" pattern with the weight-based Bulgarian Split Squat
    "Weighted Pull-up or Row Machine": LOG_PULLUP_OR_ROW, # either/or day 1 special case
    # Race 2 block (weeks 16-18)
    "Wall Ball EMOM": LOG_ROUNDS,
    "Sandbag Lunges - 50m repeats": LOG_TIME,
    "Sandbag Lunges + Wall Balls + 400m": LOG_TIME,
    "Row Intervals - race pace": LOG_TIME,
    "Race-Pace Station Circuit": LOG_TIME,
}

def infer_log_fields(block):
    name = block["name"]
    pattern = block["pattern"]
    prescription = block["prescription"]

    if name in NON_LOGGABLE_NAMES or "HYROX Race" in name:
        return None
    if name in NAME_OVERRIDES:
        return NAME_OVERRIDES[name]
    if pattern == "rest":
        return None
    if pattern in PATTERN_LOG:
        return PATTERN_LOG[pattern]
    if pattern in WEIGHT_PATTERNS:
        return LOG_WEIGHT
    if pattern in TIME_PATTERNS:
        return LOG_TIME
    if pattern == "run":
        return LOG_DISTANCE_HR if "min" in prescription else LOG_TIME
    return None

def attach_logging(days):
    for day in days:
        for b in day["blocks"]:
            if "log" in b:
                continue
            fields = infer_log_fields(b)
            if fields:
                b["log"] = {"fields": fields}
    return days

LOWER_MAIN = ["Back Squat", "Pause Squat"]
UPPER_MAIN = ["Barbell Bench Press", "Spoto Press", "Incline DB Press"]

def lower_day(week_idx, sled_push_sets, sled_pull_sets, sled_note, extra_note=""):
    main = LOWER_MAIN[week_idx % 2]
    main_pattern = "squat"
    blocks = [
        blk(main, main_pattern, "4 x 6", "RPE 7-8 - continue your established working weight progression.",
            "Technique first. This lift is unchanged from your existing program.",
            f"{main.lower()} technique"),
        blk("Romanian Deadlift", "hinge", "3 x 8", "RPE 7 - continue existing progression.",
            "Hinge from the hips, soft knees, bar close to the legs.", "romanian deadlift technique"),
        blk("Bulgarian Split Squat", "lunge", "3 x 10 /leg", "RPE 7 - continue existing progression.",
            "", "bulgarian split squat technique"),
        blk("Leg Extension", "squat", "3 x 12", "RPE 7 - accessory, controlled tempo.", "", "leg extension technique"),
        blk("Standing Calf Raise", "calf", "3 x 15", "RPE 7 - full stretch and full contraction.", "", None),
        blk("Sled Push - speed", "sledpush", f"{sled_push_sets} x 20m",
            sled_note, "Light-moderate load, MOVE FAST - this is not a strength set.", "sled push technique"),
        blk("Sled Pull - speed", "sledpull", f"{sled_pull_sets} x 20m",
            sled_note, "Same intent as the push: fast, repeatable, not maximal.", "sled pull technique"),
    ]
    if extra_note:
        blocks.append(blk("Note", "rest", "", extra_note))
    return blocks

def upper_day(week_idx, roxzone_detail, erg_block=None):
    main = UPPER_MAIN[week_idx % 3]
    blocks = [
        blk(main, "press", "4 x 6-8", "RPE 7-8 - continue your established working weight progression.",
            "Unchanged from your existing program.", f"{main.lower()} technique"),
        blk("Weighted Pull-up", "pullup", "4 x 8", "RPE 7 - add weight only if all reps are clean.", "", "weighted pull up technique"),
        blk("Seated Cable Row", "cablerow", "3 x 10", "RPE 7.", "", "seated cable row technique"),
        blk("Lateral Raise", "raise", "3 x 15", "RPE 7 - control the eccentric.", "", None),
        blk("Face Pull", "raise", "3 x 15", "RPE 7 - external rotation at the end range.", "", "face pull technique"),
    ]
    if erg_block:
        blocks.append(erg_block)
    blocks.append(blk("Roxzone Transition Drill", "carry", roxzone_detail.get("prescription","8 reps"),
                       roxzone_detail.get("detail",""), roxzone_detail.get("cue","")))
    return blocks

def easy_run(duration, hr="HR 130-150, ~5:30-6:30/km", strides=None):
    blocks = [blk("Easy Aerobic Run", "run", duration, hr, "Conversational effort - this run should feel easy.")]
    if strides:
        blocks.append(blk("Strides", "run", strides, "Fast-start pace practice (~5:15-5:30/km), full recovery between.",
                           "Rehearsing a confident opening kilometre - not a Cardiff-style conservative start."))
    return blocks

def long_run(duration, note="Easy-to-steady, HR 130-155. Time-on-feet over pace."):
    return [blk("Long Aerobic Run", "run", duration, note)]

def rest_day(note="Full rest, or 20-30min easy walk + mobility. Protect sleep tonight."):
    return [blk("Rest / Active Recovery", "rest", "Full rest day", note)]

# ---------------------------------------------------------------------------
# Week builders
# ---------------------------------------------------------------------------

def make_day(d, session_type, title, subtitle, blocks):
    return {
        "date": d.isoformat(),
        "dayName": DAY_NAMES[d.weekday()],
        "sessionType": session_type,
        "title": title,
        "subtitle": subtitle,
        "blocks": blocks,
    }

def week_dates(week_num):
    start = PROGRAM_START + timedelta(weeks=week_num - 1)
    return [start + timedelta(days=i) for i in range(7)]

# Per-station cue for simulation loops - corrected for the Cardiff sled-catch
# issue, and flags the stations that actually felt hard (Sandbag Lunges,
# Burpee Broad Jump, Wall Balls) rather than treating every station the same.
CARDIFF_SPLITS = {"SkiErg":"4:13","Sled Push":"2:53","Sled Pull":"4:10","Burpee Broad Jump":"3:53",
                   "Row":"4:55","Farmers Carry":"2:24","Sandbag Lunges":"4:10","Wall Balls":"4:50"}
HARD_STATIONS = {"Sandbag Lunges", "Burpee Broad Jump", "Wall Balls"}

def sim_station_cue(name):
    if name == "Sled Push":
        return "Cardiff recorded 2:53, but the sled caught that day - hold ~1:55, the realistic number, not the old one."
    if name == "Sled Pull":
        return "Cardiff recorded 4:10, also affected by the catch - hold ~3:30, the realistic number."
    if name in HARD_STATIONS:
        return f"Cardiff split: {CARDIFF_SPLITS.get(name,'')}. This is one that actually felt hard - a genuine target."
    split = CARDIFF_SPLITS.get(name)
    return f"Cardiff split: {split}. Race-equivalent effort." if split else "Race-equivalent effort."

# ---- Week 1 (hand-authored, exact) ----
def build_week1():
    d = week_dates(1)
    days = []
    days.append(make_day(d[0], "gym", "Heavy Lower Body + Sled Load-Finding", "Existing lift program + first sled benchmark", [
        blk("Back Squat or Trap Bar Deadlift", "squat", "4 x 6", "RPE 7 - technique priority, not a number chase.", "", "back squat technique"),
        blk("Sled Push + Pull - LOAD-FINDING TEST", "sledpush", "4 x (20m push + 20m pull)",
            "Start light, add load over 4-5 attempts until 20m feels hard-but-controlled. Log the load and time per rep - this is your sled baseline.",
            "Walk-back recovery between reps.", "sled push pull technique"),
        blk("Single-Leg RDL or Reverse Lunge", "lunge", "3 x 12 /leg", "", ""),
        blk("Finisher: 3 rounds", "rowerg", "200m row (hard) + 15 KB swings", "2min rest between rounds.", ""),
    ]))
    days.append(make_day(d[1], "run", "Aerobic Base", "Easy running + fast-start practice", [
        blk("Easy Aerobic Run", "run", "30-35 min", "Zone 2, target HR 130-148, ~5:50-6:30/km.", "Conversational effort."),
        blk("Strides", "run", "4 x 20 sec", "Relaxed, full recovery between.", "First 400m of Tuesday's run at ~5:15-5:30/km opening pace."),
    ]))
    days.append(make_day(d[2], "gym", "Upper Body Strength + Erg Intervals", "Existing lift program + engine work", [
        blk("Bench Press or DB Shoulder Press", "press", "4 x 6-8", "RPE 7.", "", "bench press technique"),
        blk("Weighted Pull-up or Row Machine", "pullup", "4 x 8-10", "RPE 7.", ""),
        blk("Face Pull", "raise", "3 x 15", "RPE 7 - external rotation at the end range.", "", "face pull technique"),
        blk("SkiErg or Row Intervals", "skierg", "6 x 250m hard", "90 sec rest between. Roughly your current 1000m race-effort pace or slightly faster.", ""),
        blk("Core", "core", "3 x 45 sec", "Plank variations.", ""),
    ]))
    days.append(make_day(d[3], "run", "Progression Run", "Building into tempo effort", [
        blk("Progression Run", "run", "25-30 min", "First 15min easy (HR ~135-148), build the last 10-15min to steady/tempo (HR ~155-168, ~5:00-5:20/km).", "Controlled effort, not all-out."),
    ]))
    days.append(make_day(d[4], "gym", "HYROX Station Benchmark", "Baseline test - our biggest data gaps", [
        blk("Wall Balls", "wallball", "100 reps for time", "6kg ball, 3m target (standard HYROX men's spec). Log total time + rest breaks.", ""),
        blk("Farmers Carry", "carry", "200m for time", "Pick a challenging-but-completable load. Log time + load.", "Rest 5min before/after."),
        blk("Burpee Broad Jumps", "burpee", "80m for time", "Rest 5min before/after.", ""),
        blk("SkiErg", "skierg", "1000m for time", "Rest 5min before/after. This gives us a clean baseline on the engine-based station too.", ""),
        blk("Compromised 1km", "run", "1km straight off the last station", "Your first logged compromised-run split.", "Only if legs allow - don't force it."),
    ]))
    days.append(make_day(d[5], "run", "Long Aerobic Run", "Time-on-feet", long_run("45-55 min", "Easy-to-steady, HR 130-155. Building on your recent 8-10km long-run pattern.")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

# ---- Phase I weeks 2-4 ----
def build_phase1_week(week_num):
    d = week_dates(week_num)
    idx = week_num - 1
    days = []

    if week_num == 2:
        days.append(make_day(d[0], "gym", "Heavy Lower Body + Sled Speed", "Phase I - building sled speed capacity",
            lower_day(idx, 6, 6, "Speed tempo, 15 sec recovery between reps.")))
        days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("30-35 min", strides="5 x 20 sec")))
        days.append(make_day(d[2], "gym", "Upper Body Strength + Roxzone", "Phase I",
            upper_day(idx, {"prescription":"8 reps","detail":"Sprint 10m in - implement (sandbag/farmer handles) - sprint 10m out. Target every handoff under 10 sec.","cue":"Add a second implement type this week for variety."})))
        days.append(make_day(d[3], "run", "Compromised Running", "5-6 rounds - introducing Sandbag Lunges early", [
            blk("Burpee Broad Jump + Sandbag Lunges + 400m", "burpee", "5-6 rounds", "10 Burpee Broad Jumps + 20m Sandbag Lunges into 400m hard, 90 sec jog recovery. Sandbag Lunges and Wall Balls are the real targets flagged from Cardiff - getting them in early."),
        ]))
        days.append(make_day(d[4], "gym", "Simulation: Stations 1-4", "Adding Burpee Broad Jump to the sequence", [
            blk("1km Run", "run", "1km", "Race pace."),
            blk("SkiErg", "skierg", "1000m", "Hold your Cardiff pace (4:13) or better."),
            blk("1km Run", "run", "1km", ""),
            blk("Sled Push", "sledpush", "50m", "Cardiff recorded 2:53, but the sled caught that day - realistic time was ~1:55. Hold that, it's solid."),
            blk("1km Run", "run", "1km", ""),
            blk("Sled Pull", "sledpull", "50m", "Cardiff recorded 4:10, also affected by the catch - realistic time was ~3:30. Hold that."),
            blk("1km Run", "run", "1km", ""),
            blk("Burpee Broad Jumps", "burpee", "80m", "Beat 3:53 - this one's a genuine target."),
            blk("Log every split", "rest", "", "Compare directly to your Cardiff splits."),
        ]))
        days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run("50-60 min")))
        days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))

    elif week_num == 3:
        days.append(make_day(d[0], "gym", "Heavy Lower Body + Sled Speed", "Phase I",
            lower_day(idx, 8, 6, "Speed tempo, 15 sec recovery.")))
        days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("35 min", strides="5 x 20 sec")))
        days.append(make_day(d[2], "gym", "Upper Body Strength + Roxzone Medley", "Phase I",
            upper_day(idx, {"prescription":"4 transitions, timed","detail":"Sandbag pickup, farmer handles, wall ball, sled hookup - back to back, minimal rest.","cue":"This is a timed medley, not isolated reps."})))
        days.append(make_day(d[3], "run", "Compromised Running", "Higher intensity, shorter recovery - now rotating all 3 flagged stations", [
            blk("Wall Balls + Burpee Broad Jump + 400m", "wallball", "6 rounds", "15 Wall Balls + 10 Burpee Broad Jumps into 400m hard, recovery trimmed to 75 sec."),
        ]))
        days.append(make_day(d[4], "gym", "Simulation: Stations 1-5", "Adding Row to the sequence", [
            blk("1km Run", "run", "1km", ""),
            blk("SkiErg", "skierg", "1000m", ""),
            blk("1km Run", "run", "1km", ""),
            blk("Sled Push", "sledpush", "50m", ""),
            blk("1km Run", "run", "1km", ""),
            blk("Sled Pull", "sledpull", "50m", ""),
            blk("1km Run", "run", "1km", ""),
            blk("Burpee Broad Jumps", "burpee", "80m", ""),
            blk("1km Run", "run", "1km", ""),
            blk("Row", "rowerg", "1000m", "Beat 4:55."),
            blk("Log every split", "rest", "", "Full effort - this sets up next week's benchmark."),
        ]))
        days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run("55-65 min")))
        days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))

    elif week_num == 4:
        days.append(make_day(d[0], "gym", "Heavy Lower Body (lighter touch)", "Easing volume ahead of Friday's benchmark",
            lower_day(idx, 4, 4, "Speed tempo, short - keep legs fresh for Friday.")))
        days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("30 min", strides="6 x 20 sec")))
        days.append(make_day(d[2], "gym", "Upper Body Strength (lighter touch)", "Easing volume ahead of Friday's benchmark",
            upper_day(idx, {"prescription":"6 reps, easy","detail":"Light touch only - save intensity for Friday.","cue":""})))
        days.append(make_day(d[3], "run", "Weak-Station Test", "Dedicated test on the stations that actually felt hardest", [
            blk("50 Wall Balls + 50m Sandbag Lunges + 1km", "wallball", "For time", "Single effort, all-out, straight through, then the compromised km. These two - plus Burpee Broad Jumps - are the real targets, not the sled."),
        ]))
        days.append(make_day(d[4], "gym", "BENCHMARK: Stations 1-3 vs Cardiff", "Phase I milestone test", [
            blk("1km Run", "run", "1km", "Target: beat your Cardiff Run 1 (6:28) - practice the fast, confident opening you've been drilling."),
            blk("SkiErg", "skierg", "1000m", "Cardiff benchmark: 4:13 (top 89.5%)."),
            blk("1km Run", "run", "1km", ""),
            blk("Sled Push", "sledpush", "50m", "Cardiff recorded 2:53, but the sled caught that day - your realistic time was closer to 1:55, roughly 34% quicker. That's a genuinely solid number - hold it, don't chase the old 2:53."),
            blk("1km Run", "run", "1km", ""),
            blk("Sled Pull", "sledpull", "50m", "Cardiff recorded 4:10, also affected by the catch - realistic time was closer to 3:30. Hold that instead of the recorded number."),
            blk("Log total time + every transition", "rest", "", "This is the clean, direct comparison point for the whole block so far. Note: total time still benchmarks against the official 1:22:32 - the sled correction only applies to reading the individual splits, the mechanical issue was still part of that day's race."),
        ]))
        days.append(make_day(d[5], "run", "Recovery Run", "Short and easy after yesterday's benchmark", long_run("30-35 min easy", "Very easy - yesterday was the hard effort.")))
        days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))

    return days

# ---- Phase II weeks 5-8 ----
def build_phase2_week(week_num):
    d = week_dates(week_num)
    idx = week_num - 1
    days = []
    wk_in_phase = week_num - 4  # 1..4

    sled_scheme = {
        5: (8, 8, "Heavier load than Phase I. 15 sec recovery."),
        6: (10, 8, "Heavier load again. 15 sec recovery."),
        7: (10, 10, "Heavier load, recovery trimmed to 10 sec."),
        8: (10, 10, "Race-pace medley - alternate push/pull continuously, minimal rest."),
    }[week_num]

    days.append(make_day(d[0], "gym", "Heavy Lower Body + Sled Load", "Phase II - progressive sled loading",
        lower_day(idx, sled_scheme[0], sled_scheme[1], sled_scheme[2])))

    tempo_or_easy = "Tempo Run" if week_num % 2 == 0 else "Easy Aerobic Run"
    if tempo_or_easy == "Easy Aerobic Run":
        days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("35-40 min", strides="6 x 20 sec")))
    else:
        days.append(make_day(d[1], "run", "Tempo Run", "Continuous tempo effort", [
            blk("Tempo Run", "run", "20 min", "~4:45-5:15/km, HR 155-175. Warm up 10min easy first, cool down 10min easy after."),
        ]))

    days.append(make_day(d[2], "gym", "Upper Body Strength + Erg Intervals", "Phase II",
        upper_day(idx,
                  {"prescription":"8 reps, post-erg","detail":"Transitions now performed immediately after the erg interval below - fatigued, not fresh.","cue":""},
                  erg_block=blk("SkiErg or Row Intervals", "skierg", "6 x 300m hard", "75 sec rest. Faster than Phase I pace."))))

    rotation = {5: "Burpee Broad Jump", 6: "Wall Balls", 7: "Sandbag Lunges", 8: "Burpee Broad Jump"}[week_num]
    rotation_pattern = {"Burpee Broad Jump":"burpee", "Wall Balls":"wallball", "Sandbag Lunges":"lunge"}[rotation]
    days.append(make_day(d[3], "run", "Compromised / Tempo Running", "Rotating through the stations that actually felt hard", [
        blk(f"{rotation} + 400m", rotation_pattern, "6 rounds", "90 sec recovery, building intensity through the block."),
    ]))

    sim_stations = {5: 5, 6: 6, 7: 7, 8: 8}[week_num]
    sim_names = ["SkiErg", "Sled Push", "Sled Pull", "Burpee Broad Jump", "Row", "Farmers Carry", "Sandbag Lunges", "Wall Balls"]
    sim_rx =    ["1000m", "50m", "50m", "80m", "1000m", "200m", "100m", "100 reps"]
    sim_patterns = ["skierg", "sledpush", "sledpull", "burpee", "rowerg", "carry", "lunge", "wallball"]
    blocks = []
    for i in range(sim_stations):
        blocks.append(blk("1km Run", "run", "1km", ""))
        blocks.append(blk(sim_names[i], sim_patterns[i], sim_rx[i], sim_station_cue(sim_names[i])))
    label = "FULL SIMULATION - first dress rehearsal (all 8 stations)" if sim_stations == 8 else f"Simulation: Stations 1-{sim_stations}"
    blocks.append(blk("Log every split", "rest", "", "Compare station-by-station against Cardiff."))
    days.append(make_day(d[4], "gym", label, f"Phase II - building toward full race simulation", blocks))

    days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run(f"{55 + wk_in_phase*5}-{65 + wk_in_phase*5} min")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

# ---- Phase III weeks 9-11 ----
def build_phase3_week(week_num):
    d = week_dates(week_num)
    idx = week_num - 1
    days = []

    days.append(make_day(d[0], "gym", "Heavy Lower Body + Sled (Race-Pace)", "Phase III - peak load",
        lower_day(idx, 10, 10, "Full race-pace effort - minimal rest, exactly as you'll move on race day.")))
    days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("30-35 min", strides="6 x 20 sec")))
    days.append(make_day(d[2], "gym", "Upper Body Strength + Erg Intervals", "Phase III",
        upper_day(idx,
                  {"prescription":"embedded in simulation","detail":"Roxzone work now lives inside Friday's full simulation - no separate drill needed.","cue":""},
                  erg_block=blk("SkiErg or Row Intervals", "skierg", "5 x 400m hard", "60 sec rest - race-pace intensity."))))
    days.append(make_day(d[3], "run", "Race-Pace Compromised Kilometres", "Peak specificity", [
        blk("Station + 1km at goal race pace", "burpee", "5-6 rounds", "Rotate station each round (wall balls / burpees / KB swings / carry). This is the exact skill Cardiff exposed as missing."),
    ]))

    sim_names = ["SkiErg", "Sled Push", "Sled Pull", "Burpee Broad Jump", "Row", "Farmers Carry", "Sandbag Lunges", "Wall Balls"]
    sim_rx =    ["1000m", "50m", "50m", "80m", "1000m", "200m", "100m", "100 reps"]
    sim_patterns = ["skierg", "sledpush", "sledpull", "burpee", "rowerg", "carry", "lunge", "wallball"]

    if week_num == 11:
        blocks = []
        for i in range(8):
            blocks.append(blk("1km Run", "run", "1km", "Cardiff Run avg: 5:49/km - beat it."))
            blocks.append(blk(sim_names[i], sim_patterns[i], sim_rx[i], sim_station_cue(sim_names[i])))
        blocks.append(blk("Total time vs Cardiff (1:22:32)", "rest", "", "This is the final benchmark before taper - the clearest read yet on race-day shape. Note: the sled correction changes how to read the individual Push/Pull splits, but the overall clock target stays the official 1:22:32 - that day's result, mechanical hiccup included, is still the real bar."))
        days.append(make_day(d[4], "gym", "FINAL FULL SIMULATION - vs Cardiff 1:22:32", "Phase III milestone - last hard test before taper", blocks))
        days.append(make_day(d[5], "run", "Recovery Run", "Easy after yesterday's max effort", long_run("30-35 min easy", "Very easy - protect recovery into the taper.")))
    else:
        blocks = []
        for i in range(8):
            blocks.append(blk("1km Run", "run", "1km", "Race pace."))
            blocks.append(blk(sim_names[i], sim_patterns[i], sim_rx[i], sim_station_cue(sim_names[i])))
        blocks.append(blk("Log every split", "rest", "", "Compare against Cardiff and last week's simulation."))
        days.append(make_day(d[4], "gym", "FULL SIMULATION - Race Pace", "Phase III - peak training load", blocks))
        days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run("65-70 min")))

    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

# ---- Week 12: Taper ----
def build_week12():
    d = week_dates(12)
    days = []
    days.append(make_day(d[0], "gym", "Sharpen: Lower Body (reduced volume)", "Taper - intensity maintained, volume down ~35%", [
        blk("Back Squat", "squat", "3 x 4", "RPE 7 - light and sharp, not heavy.", ""),
        blk("Sled Push + Pull - short touch", "sledpush", "3 x 20m each", "Fast, fresh, brief. Just keep the pattern sharp.", ""),
    ]))
    days.append(make_day(d[1], "run", "Easy Run", "", easy_run("25 min", strides="4 x 20 sec")))
    days.append(make_day(d[2], "gym", "Sharpen: Upper Body (reduced volume)", "Taper", [
        blk("Bench Press", "press", "3 x 5", "RPE 7.", ""),
        blk("Weighted Pull-up", "pullup", "3 x 6", "RPE 7.", ""),
    ]))
    days.append(make_day(d[3], "run", "Short Compromised Touch", "", [
        blk("10 Burpee Broad Jumps + 400m", "burpee", "3 rounds", "Sharp, not exhausting."),
    ]))
    days.append(make_day(d[4], "gym", "Short Station Touches", "Taper - technical sharpness only", [
        blk("SkiErg", "skierg", "500m", "Fast and clean."),
        blk("Sled Push", "sledpush", "25m", "Race-equivalent effort, short."),
        blk("Sled Pull", "sledpull", "25m", "Race-equivalent effort, short."),
        blk("Wall Balls", "wallball", "30 reps", "Clean reps, good rhythm."),
    ]))
    days.append(make_day(d[5], "run", "Easy Shakeout", "", long_run("30-35 min easy", "Easy - volume is intentionally down this week.")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

# ---- Week 13: Race Week (Race 1) ----
def build_week13():
    d = week_dates(13)
    days = []
    days.append(make_day(d[0], "gym", "Opener: Lower Body", "Race week - light activation only", [
        blk("Back Squat", "squat", "2 x 3", "Light - just wake the pattern up, no fatigue.", ""),
        blk("Sled Push + Pull", "sledpush", "2 x 15m each", "Fast, light, brief.", ""),
    ]))
    days.append(make_day(d[1], "run", "Easy + Strides", "", easy_run("20 min", strides="3 x 20 sec"), ))
    days.append(make_day(d[2], "gym", "Opener: Upper Body", "Race week - light activation only", [
        blk("Bench Press", "press", "2 x 3", "Light.", ""),
        blk("Weighted Pull-up", "pullup", "2 x 5", "Bodyweight or light.", ""),
    ]))
    days.append(make_day(d[3], "rest", "Rest", "Full rest - let everything settle", rest_day("Full rest. Hydrate, eat well, sleep well.")))
    days.append(make_day(d[4], "rest", "Rest / Travel & Logistics", "Kit check, travel, race packet", rest_day("Lay out race kit, confirm travel/logistics. No training.")))
    days.append(make_day(d[5], "run", "Pre-Race Shakeout", "Short and easy", [
        blk("Easy Jog", "run", "10-15 min", "Very easy + 2-3 strides.", "Early night tonight."),
    ]))
    days.append(make_day(d[6], "race", "RACE DAY - HYROX Race 1", "Everything you've built points at today", [
        blk("HYROX Race 1", "run", "1:22:32 to beat", "Open controlled - Run 1 doesn't need to be conservative. Sled should take care of itself - the training focus shifted once we corrected the Cardiff sled-catch data, so push hardest on Sandbag Lunges, Burpee Broad Jumps, and Wall Balls specifically - that's where the last 13 weeks actually went.", "Trust the prep. Good luck."),
    ]))
    return days

# ---- Bridge weeks 14-18 ----
def build_week14():
    d = week_dates(14)
    days = []
    days.append(make_day(d[0], "gym", "Active Recovery - Mobility", "No heavy lifting this week", [
        blk("Full-Body Mobility Flow", "core", "20 min", "Hips, ankles, shoulders, thoracic spine.", ""),
    ]))
    days.append(make_day(d[1], "run", "Very Easy Movement", "", easy_run("20 min very easy", "HR under 140. No agenda.")))
    days.append(make_day(d[2], "gym", "Active Recovery - Light Bodyweight", "No heavy lifting this week", [
        blk("Bodyweight Circuit", "core", "3 rounds, easy", "Air squats, push-ups, plank - light, unhurried.", ""),
    ]))
    days.append(make_day(d[3], "rest", "Rest", "", rest_day("How does the body feel post-race? Note any niggles.")))
    days.append(make_day(d[4], "run", "Easy Movement", "", easy_run("20-25 min easy")))
    days.append(make_day(d[5], "run", "Easy Long-ish Walk/Jog", "", long_run("30-40 min, walk/jog as feels right", "No pace targets this week.")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

def build_week15():
    d = week_dates(15)
    days = []
    days.append(make_day(d[0], "gym", "Strength Resumes (moderate)", "Re-introduction - lighter than pre-Race 1", [
        blk("Back Squat", "squat", "3 x 6", "RPE 6-7 - moderate, rebuilding.", ""),
        blk("Romanian Deadlift", "hinge", "3 x 8", "RPE 6-7.", ""),
        blk("Sled Push + Pull - light", "sledpush", "4 x 20m each", "Light load, speed only - no heavy medley yet.", ""),
    ]))
    days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("30 min", strides="4 x 20 sec")))
    days.append(make_day(d[2], "gym", "Upper Body (moderate)", "Re-introduction", [
        blk("Bench Press", "press", "3 x 6-8", "RPE 6-7.", ""),
        blk("Weighted Pull-up", "pullup", "3 x 8", "RPE 6-7.", ""),
        blk("Seated Cable Row", "cablerow", "3 x 10", "", ""),
    ]))
    days.append(make_day(d[3], "run", "Light Compromised Touch", "", [
        blk("10 Burpee Broad Jumps + 400m", "burpee", "4 rounds", "Moderate, not maximal - easing back in."),
    ]))
    days.append(make_day(d[4], "gym", "Light Station Circuit", "Re-introduction - stations 1-4, sleds at race load for technique", [
        blk("SkiErg", "skierg", "500m easy", ""),
        blk("Sled Push", "sledpush", "3 x 12.5m at race load (152 kg)",
            "Technique only, full rest between lanes. Arms locked, hips low, short fast steps - keep the sled moving.",
            "Birmingham: sled push placed 1019th vs 639th overall. This is where Race 2 is won.", "hyrox sled push technique"),
        blk("Sled Pull", "sledpull", "3 x 12.5m at race load (103 kg)",
            "Feet planted, sit back into a quarter squat, long hand-over-hand pulls.",
            "Stay inside the box at the end of the lane - that's the 30 s Birmingham penalty.", "hyrox sled pull technique"),
        blk("Wall Balls", "wallball", "50 reps, moderate", "6 kg ball to the 3 m target."),
    ]))
    days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run("40-45 min")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

# ---------------------------------------------------------------------------
# Race 2 block (weeks 16-18), rebuilt after Birmingham (1:13:43).
# Birmingham field-relative ranks (station place / overall place 639):
#   SkiErg 0.64, Farmers 0.77, BBJ 0.97  -> strengths, maintain
#   Wall Balls 1.14, Row 1.15, Lunges 1.23 -> second priority
#   Sled Pull 1.56 (incl. 30 s penalty), Sled Push 1.59 -> first priority
# Running (rank 502) and pacing (8 laps within 33 s) are now a strength.
# Changes: race-load sled work twice a week (replaces light "speed" sleds),
# Front Squat in for Back Squat, Wall Ball EMOM + race-pace Row on upper days,
# the last full simulation moves to 2 weeks out (Fri 20 Nov) and week 17's
# Friday becomes a stations 1-4 race-pace half simulation.
# ---------------------------------------------------------------------------

BIRMINGHAM = {"SkiErg": "3:56", "Sled Push": "3:06", "Sled Pull": "4:35", "Burpee Broad Jump": "3:24",
              "Row": "4:36", "Farmers Carry": "1:34", "Sandbag Lunges": "4:05", "Wall Balls": "4:46"}
RACE2_CUES = {
    "SkiErg": "Birmingham 3:56 - your strongest station vs the field. Swap every 250 m; hold it, don't overspend.",
    "Sled Push": "Birmingham 3:06 - weakest vs the field. Swap every lane (12.5 m), keep it moving, aim ~20-30 s quicker.",
    "Sled Pull": "Birmingham 4:35 incl. a 30 s penalty. Stay inside the box, swap every lane, aim for sub-3:50.",
    "Burpee Broad Jump": "Birmingham 3:24 - the targeted work paid off. Swap every 20 m, keep the rhythm.",
    "Row": "Birmingham 4:36. Swap every 250 m, aim for ~4:20.",
    "Farmers Carry": "Birmingham 1:34 - a strength. Unbroken if you can.",
    "Sandbag Lunges": "Birmingham 4:05 - second-priority station. Swap every 25 m, aim for ~3:40.",
    "Wall Balls": "Birmingham 4:46. 6 kg to the 3 m target. Swap every 10 reps, aim for ~4:15-4:30.",
}
SIM_NAMES = ["SkiErg", "Sled Push", "Sled Pull", "Burpee Broad Jump", "Row", "Farmers Carry", "Sandbag Lunges", "Wall Balls"]
SIM_RX = ["1000m", "50m", "50m", "80m", "1000m", "200m", "100m", "100 reps"]
SIM_PATTERNS = ["skierg", "sledpush", "sledpull", "burpee", "rowerg", "carry", "lunge", "wallball"]
RUN_CUE = "Birmingham laps averaged 4:44. Hold 4:35-4:45; Run 1 no quicker than 4:50."

def sled_push_race(sets, note):
    return blk("Sled Push - race load", "sledpush", f"{sets} x 12.5m at 152 kg", note,
               "Arms locked, hips low, short fast steps. A stopped sled costs more than a slow one.", "hyrox sled push technique")

def sled_pull_race(sets, note):
    return blk("Sled Pull - race load", "sledpull", f"{sets} x 12.5m at 103 kg", note,
               "Sit back, long hand-over-hand pulls, feet inside the box - Birmingham's 30 s penalty came from here.", "hyrox sled pull technique")

def build_week16():
    d = week_dates(16)
    days = []
    days.append(make_day(d[0], "gym", "Lower Body + Race-Load Sleds", "Sharpening I - sleds are priority #1 for Race 2", [
        blk("Front Squat", "squat", "4 x 5", "RPE 7. In for Back Squat this block.",
            "Upright torso and quads carry straight over to wall balls and lunges.", "front squat technique"),
        blk("Romanian Deadlift", "hinge", "3 x 8", "RPE 7 - continue existing progression.", "", "romanian deadlift technique"),
        blk("Bulgarian Split Squat", "lunge", "3 x 8 /leg", "RPE 7.", "", "bulgarian split squat technique"),
        sled_push_race(6, "One lane each, alternating with Simon (solo: 45 s rest). Time each lane."),
        sled_pull_race(6, "Same format as the push. Time each lane."),
        blk("Sled Push - overload", "sledpush", "3 x 12.5m at 170-180 kg", "Full rest (2 min). Builds the strength reserve so 152 kg feels lighter on race day.", ""),
        blk("Standing Calf Raise", "calf", "3 x 12", "Heavy, 2 s pause at the top. Calves are the first thing to go on a heavy push.", ""),
    ]))
    days.append(make_day(d[1], "run", "Tempo Run", "Faster than the old tempo - you raced at 4:44/km", [
        blk("Tempo Run", "run", "20 min", "~4:30-4:50/km, HR 155-170. 10 min easy before and after.", "Controlled hard, not a race."),
    ]))
    days.append(make_day(d[2], "gym", "Upper Body + Wall Balls + Row", "Sharpening I - second-priority stations", [
        blk("Barbell Bench Press", "press", "4 x 6", "RPE 7 - continue your established progression.", "", "barbell bench press technique"),
        blk("Weighted Pull-up", "pullup", "4 x 6-8", "RPE 7.", "", "weighted pull up technique"),
        blk("Seated Cable Row", "cablerow", "3 x 10", "RPE 7.", "", "seated cable row technique"),
        blk("Face Pull", "raise", "3 x 15", "RPE 7 - shoulder health for the wall ball volume.", "", "face pull technique"),
        blk("Wall Ball EMOM", "wallball", "10 min: 15 reps every minute",
            "6 kg to the 3 m target, rest the remainder of each minute. If 15 takes longer than 40 s by minute 8, drop to 12.",
            "Log how many full rounds of 15 you completed.", "wall ball technique"),
        blk("Row Intervals - race pace", "rowerg", "4 x 500m, 60 s rest",
            "Aim ~1:55-2:00/500m. Row placed 1.15x your overall standing at Birmingham.", "Log your average split."),
    ]))
    days.append(make_day(d[3], "run", "Compromised Running - Lunges + Wall Balls", "Running off the two stations that didn't move", [
        blk("Sandbag Lunges + Wall Balls + 400m", "lunge", "5 rounds",
            "25 m sandbag lunges (20 kg) + 20 wall balls, straight into 400 m at race pace. 90 s rest between rounds.",
            "Log total time for all 5 rounds."),
    ]))
    blocks = []
    for i in range(8):
        blocks.append(blk("1km Run", "run", "1km", RUN_CUE))
        blocks.append(blk(SIM_NAMES[i], SIM_PATTERNS[i], SIM_RX[i], RACE2_CUES[SIM_NAMES[i]]))
    blocks.append(blk("Log every split", "rest", "", "Two weeks out - your last full-length test. Compare station by station with Birmingham and practise every partner switch."))
    days.append(make_day(d[4], "gym", "FULL SIMULATION - Race 2 dress rehearsal", "Sharpening I milestone - two weeks out", blocks))
    days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run("50-55 min")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

def build_week17():
    d = week_dates(17)
    days = []
    days.append(make_day(d[0], "gym", "Lower Body + Race-Load Sleds (sharp)", "Sharpening II - same load, quicker lanes", [
        blk("Front Squat", "squat", "3 x 4", "RPE 7-8.", "", "front squat technique"),
        blk("Romanian Deadlift", "hinge", "3 x 6", "RPE 7.", "", "romanian deadlift technique"),
        sled_push_race(6, "Beat last Monday's lane times at the same load."),
        sled_pull_race(6, "Beat last Monday's lane times at the same load."),
        blk("Sandbag Lunges - 50m repeats", "lunge", "2 x 50m (20 kg)", "Unbroken, short steps, back knee kisses the floor. 2 min rest.", "Log your faster 50 m."),
        blk("Standing Calf Raise", "calf", "3 x 12", "Heavy, 2 s pause at the top.", ""),
    ]))
    days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("30 min", strides="5 x 20 sec")))
    days.append(make_day(d[2], "gym", "Upper Body + Wall Balls + Row (sharp)", "Sharpening II", [
        blk("Barbell Bench Press", "press", "3 x 5", "RPE 7.", "", "barbell bench press technique"),
        blk("Weighted Pull-up", "pullup", "3 x 6", "RPE 7.", "", "weighted pull up technique"),
        blk("Face Pull", "raise", "3 x 15", "RPE 7.", "", "face pull technique"),
        blk("Wall Ball EMOM", "wallball", "8 min: 15 reps every minute", "6 kg to the 3 m target. Same rule: drop to 12 if 15 takes longer than 40 s.", "Log how many full rounds of 15 you completed.", "wall ball technique"),
        blk("Row Intervals - race pace", "rowerg", "3 x 500m, 60 s rest", "Same target split as last week, or quicker.", "Log your average split."),
    ]))
    days.append(make_day(d[3], "run", "Race-Pace Compromised Kilometres", "Station straight into a race-pace km", [
        blk("Station + 1km at goal race pace", "wallball", "4 rounds",
            "Round 1: 25 m sled push at 152 kg. Round 2: 25 wall balls. Round 3: 25 m sandbag lunges. Round 4: 20 m burpee broad jumps. Each straight into 1 km at 4:40. 2 min rest.", ""),
    ]))
    blocks = []
    for i in range(4):
        blocks.append(blk("1km Run", "run", "1km", RUN_CUE))
        blocks.append(blk(SIM_NAMES[i], SIM_PATTERNS[i], SIM_RX[i], RACE2_CUES[SIM_NAMES[i]]))
    blocks.append(blk("Log every split", "rest", "", "Seven days out: full race intensity, half the volume. Stop after the burpees - this is the last hard session before Race 2."))
    days.append(make_day(d[4], "gym", "HALF SIMULATION - Stations 1-4 at race pace", "Sharpening II milestone - one week out", blocks))
    days.append(make_day(d[5], "run", "Long Aerobic Run", "Shorter - taper starts here", long_run("40-45 min easy", "Easy, HR under 150. Race-week fuel plan starts today - see the Fuel tab.")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day("Full rest, or 20-30 min easy walk + the off-day mobility routine.")))
    return days

def build_week18():
    d = week_dates(18)
    days = []
    days.append(make_day(d[0], "gym", "Opener: Lower Body + Sleds", "Taper into Race 2 - crisp, not tiring", [
        blk("Front Squat", "squat", "2 x 3", "Light - just wake the pattern up.", ""),
        blk("Sled Push - race load", "sledpush", "2 x 12.5m at 152 kg", "Crisp lanes, full rest.", "Arms locked, hips low, short fast steps."),
        blk("Sled Pull - race load", "sledpull", "2 x 12.5m at 103 kg", "Crisp lanes, full rest.", "Feet inside the box."),
        blk("Wall Balls", "wallball", "2 x 10", "Smooth reps to the 3 m target.", ""),
    ]))
    days.append(make_day(d[1], "run", "Easy + Strides", "", easy_run("20 min", strides="3 x 20 sec")))
    days.append(make_day(d[2], "gym", "Opener: Upper Body", "Taper - light activation only", [
        blk("Bench Press", "press", "2 x 4", "Light.", ""),
        blk("Weighted Pull-up", "pullup", "2 x 5", "Bodyweight or light.", ""),
        blk("SkiErg", "skierg", "2 x 250m at race pace", "Full rest. Just a reminder of race rhythm.", ""),
    ]))
    days.append(make_day(d[3], "rest", "Rest", "Full rest - fuel-up day", rest_day("Full rest. Biggest carb meal at lunch - see the Fuel tab. Lay out kit, early night.")))
    days.append(make_day(d[4], "race", "RACE DAY - HYROX London", "Race 2 of 4 - afternoon wave (14:30-15:10)", [
        blk("HYROX Race 2 - London", "run", "Beat 1:13:43",
            "Runs: 4:35-4:45 laps like Birmingham, Run 1 no quicker than 4:50. Sleds: swap every lane and keep the sled moving; stay inside the box on the pull. Wall balls: swap every 10. Lunges: swap every 25 m.",
            "Birmingham proved the engine. London is won on the sleds."),
    ]))
    days.append(make_day(d[5], "rest", "Recovery", "", rest_day("Easy walk if you feel like moving. Otherwise, full rest. Log your London splits while you remember them.")))
    days.append(make_day(d[6], "rest", "Recovery", "Manchester block starts tomorrow", rest_day("Easy walk + the off-day mobility routine. Seven weeks to Manchester.")))
    return days


# ---------------------------------------------------------------------------
# Manchester (Sun 24 Jan 2027) and Glasgow (Sun 14 Mar 2027) blocks.
# Each is seven weeks: recover -> build (x3) -> peak (full sim 16 days out)
# -> sharpen (half sim 9 days out) -> taper + Sunday race. Same priorities as
# the London block (sleds first, lunges / wall balls / row second), with
# heavier Back Squat strength in the build weeks and Front Squat when sharpening.
# Both races may start as early as 08:00 - the Fuel tab adapts to the start time.
# ---------------------------------------------------------------------------

LATER_CUES = {
    "SkiErg": "Race best so far 3:56 (Birmingham). Swap every 250 m.",
    "Sled Push": "Race best so far 3:06 (Birmingham) - check your London split. Swap every lane, keep it moving.",
    "Sled Pull": "Race best so far 4:35 (Birmingham, incl. penalty). Feet inside the box, swap every lane.",
    "Burpee Broad Jump": "Race best so far 3:24 (Birmingham). Swap every 20 m.",
    "Row": "Race best so far 4:36 (Birmingham). Swap every 250 m.",
    "Farmers Carry": "Race best so far 1:34 (Birmingham). Unbroken.",
    "Sandbag Lunges": "Race best so far 4:05 (Birmingham). Swap every 25 m.",
    "Wall Balls": "Race best so far 4:46 (Birmingham). 6 kg to 3 m, swap every 10.",
}
LATER_RUN_CUE = "Hold 4:35-4:45 per lap; Run 1 no quicker than 4:50."

def lower_session(squat, squat_rx, squat_note, sled_sets, overload=False, lunges=False, rdl_rx="3 x 8", bss=True):
    blocks = [
        blk(squat, "squat", squat_rx, squat_note, "", f"{squat.lower()} technique"),
        blk("Romanian Deadlift", "hinge", rdl_rx, "RPE 7.", "", "romanian deadlift technique"),
    ]
    if bss:
        blocks.append(blk("Bulgarian Split Squat", "lunge", "3 x 8 /leg", "RPE 7.", "", "bulgarian split squat technique"))
    blocks.append(sled_push_race(sled_sets, "One lane each with Simon (solo: 45 s rest). Time each lane."))
    blocks.append(sled_pull_race(sled_sets, "Same format. Time each lane."))
    if overload:
        blocks.append(blk("Sled Push - overload", "sledpush", "3 x 12.5m at 170-180 kg", "Full rest (2 min). Strength reserve for race weight.", ""))
    if lunges:
        blocks.append(blk("Sandbag Lunges - 50m repeats", "lunge", "2 x 50m (20 kg)", "Unbroken, short steps. 2 min rest.", "Log your faster 50 m."))
    blocks.append(blk("Standing Calf Raise", "calf", "3 x 12", "Heavy, 2 s pause at the top.", ""))
    return blocks

def upper_session(press, press_rx, emom_min, row_reps, cable=True):
    blocks = [
        blk(press, "press", press_rx, "RPE 7 - continue your established progression.", "", f"{press.lower()} technique"),
        blk("Weighted Pull-up", "pullup", "4 x 6-8", "RPE 7.", "", "weighted pull up technique"),
    ]
    if cable:
        blocks.append(blk("Seated Cable Row", "cablerow", "3 x 10", "RPE 7.", "", "seated cable row technique"))
    blocks.append(blk("Face Pull", "raise", "3 x 15", "RPE 7.", "", "face pull technique"))
    blocks.append(blk("Wall Ball EMOM", "wallball", f"{emom_min} min: 15 reps every minute",
                      "6 kg to the 3 m target. Drop to 12 if 15 takes longer than 40 s.", "Log how many full rounds of 15 you completed.", "wall ball technique"))
    blocks.append(blk("Row Intervals - race pace", "rowerg", f"{row_reps} x 500m, 60 s rest", "Aim ~1:55-2:00/500m.", "Log your average split."))
    return blocks

def threshold_run(reps):
    return [blk("Threshold Intervals", "run", f"{reps} x 1km", "~4:25-4:35/km, HR 165-175, 90 s easy jog between. 10 min easy before and after.", "Log your average km.")]

def tempo_run(mins):
    return [blk("Tempo Run", "run", f"{mins} min", "~4:30-4:50/km, HR 155-170. 10 min easy before and after.", "Controlled hard, not a race.")]

def compromised(kind, rounds):
    if kind == "lunges_wb":
        return [blk("Sandbag Lunges + Wall Balls + 400m", "lunge", f"{rounds} rounds",
                    "25 m sandbag lunges (20 kg) + 20 wall balls, straight into 400 m at race pace. 90 s rest.", "Log total time for all rounds.")]
    if kind == "bbj":
        return [blk("Burpee Broad Jump + 400m", "burpee", f"{rounds} rounds", "20 m burpee broad jumps straight into 400 m at race pace. 90 s rest.")]
    return [blk("Station + 1km at goal race pace", "wallball", f"{rounds} rounds",
                "Rotate: 25 m sled push at 152 kg / 25 wall balls / 25 m sandbag lunges / 20 m burpee broad jumps, each straight into 1 km at 4:40. 2 min rest.", "")]

def station_circuit(rounds):
    blocks = [blk("Race-Pace Station Circuit", "sledpush", f"{rounds} rounds",
                  "Each round: 1 km run + 25 m sled push (152 kg) + 25 m sled pull (103 kg) + 25 m sandbag lunges + 25 wall balls. 2 min between rounds. Practise every partner switch.",
                  "Log total time.")]
    if rounds <= 3:
        blocks.append(blk("SkiErg", "skierg", "4 x 250m, 60 s rest", "Race pace - keep your strongest station sharp.", ""))
    blocks.append(blk("Farmers Carry", "carry", "4 x 50m at 2 x 24 kg", "Race weight, unbroken, 60 s rest. Last round heavier if it felt easy.", ""))
    blocks.append(blk("Dead Bug", "deadbug", "3 x 8 /side", "Lower back pressed into the floor.", ""))
    return blocks

def part_sim(n, cues, run_cue, note):
    blocks = []
    for i in range(n):
        blocks.append(blk("1km Run", "run", "1km", run_cue))
        blocks.append(blk(SIM_NAMES[i], SIM_PATTERNS[i], SIM_RX[i], cues[SIM_NAMES[i]]))
    blocks.append(blk("Log every split", "rest", "", note))
    return blocks

def light_station_technique():
    return [
        blk("SkiErg", "skierg", "500m easy", ""),
        blk("Sled Push - race load", "sledpush", "3 x 12.5m at 152 kg", "Technique only, full rest.", "Arms locked, hips low, short fast steps."),
        blk("Sled Pull - race load", "sledpull", "3 x 12.5m at 103 kg", "Technique only, full rest.", "Feet inside the box."),
        blk("Wall Balls", "wallball", "3 x 15", "Smooth reps to the 3 m target.", ""),
    ]

def recovery_week(w, after, after_is_monday):
    """Week straight after a race. after_is_monday: race was Sunday, so Monday is D+1."""
    d = week_dates(w)
    days = []
    if after_is_monday:
        days.append(make_day(d[0], "rest", "Recovery", f"The day after {after}", rest_day("Easy walk, eat well, protein at every meal. Log your race splits.")))
    else:
        days.append(make_day(d[0], "gym", "Easy Flush", f"Recovery after {after}", [
            blk("Easy bike or row", "rowerg", "20 min", "Conversational, HR under 130.", ""),
        ]))
    days.append(make_day(d[1], "run", "Easy Run", "", easy_run("20-25 min", "Very easy, HR under 145.")))
    days.append(make_day(d[2], "gym", "Strength (moderate)", "Rebuilding - nothing heavy yet", [
        blk("Back Squat", "squat", "3 x 6", "RPE 6.", ""),
        blk("Romanian Deadlift", "hinge", "3 x 8", "RPE 6.", ""),
        blk("Bench Press", "press", "3 x 6", "RPE 6.", ""),
        blk("Weighted Pull-up", "pullup", "3 x 6", "RPE 6.", ""),
    ]))
    days.append(make_day(d[3], "run", "Aerobic Base", "", easy_run("30 min", strides="4 x 20 sec")))
    days.append(make_day(d[4], "gym", "Light Station Technique", "Sleds at race load, short and crisp", light_station_technique()))
    days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run("40-45 min", "Easy, HR under 150.")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

def build_week(w, level, subtitle):
    """level 1..3 - volume and intensity rise each week."""
    d = week_dates(w)
    days = []
    squat_rx = {1: "4 x 5", 2: "5 x 4", 3: "5 x 3"}[level]
    days.append(make_day(d[0], "gym", "Lower Body + Race-Load Sleds", subtitle, lower_session(
        "Back Squat", squat_rx, "RPE 7-8 - heavier strength block.", 6 if level < 3 else 8, overload=True)))
    days.append(make_day(d[1], "run", "Threshold Intervals" if level != 2 else "Tempo Run", "",
                         threshold_run(5 if level == 1 else 6) if level != 2 else tempo_run(25)))
    days.append(make_day(d[2], "gym", "Upper Body + Wall Balls + Row", subtitle, upper_session(
        ["Barbell Bench Press", "Spoto Press", "Incline DB Press"][level - 1], "4 x 6", 10 + 2 * (level - 1), 4 if level < 3 else 5)))
    days.append(make_day(d[3], "run", "Compromised Running", "Running off the stations that matter", compromised(
        ["lunges_wb", "bbj", "race_km"][level - 1], [5, 5, 5][level - 1])))
    if level == 3:
        days.append(make_day(d[4], "gym", "SIMULATION - Stations 1-6 at race pace", subtitle,
                             part_sim(6, LATER_CUES, LATER_RUN_CUE, "Race pace through station 6, then stop. Note every partner switch.")))
    else:
        days.append(make_day(d[4], "gym", "Race-Pace Station Circuit", subtitle, station_circuit(3 if level == 1 else 4)))
    days.append(make_day(d[5], "run", "Long Aerobic Run", "", long_run(["55-60 min", "60-65 min", "65-70 min"][level - 1])))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

def christmas_week(w):
    d = week_dates(w)
    days = []
    days.append(make_day(d[0], "gym", "Lower Body + Race-Load Sleds", "Christmas week - five sessions, lighter", lower_session(
        "Back Squat", "4 x 5", "RPE 7.", 6, lunges=True, bss=False)))
    days.append(make_day(d[1], "run", "Aerobic Base", "", easy_run("35 min", strides="5 x 20 sec")))
    days.append(make_day(d[2], "gym", "Upper Body + Wall Balls", "Christmas week", upper_session("Barbell Bench Press", "4 x 6", 8, 3, cable=False)))
    days.append(make_day(d[3], "run", "Compromised Running", "Christmas Eve - short and sharp", compromised("bbj", 4)))
    days.append(make_day(d[4], "rest", "Christmas Day", "", rest_day("Enjoy it. No training.")))
    days.append(make_day(d[5], "run", "Boxing Day Run", "", long_run("40-50 min easy", "Easy - or a long walk if the day gets away from you.")))
    days.append(make_day(d[6], "rest", "Rest / Active Recovery", "", rest_day()))
    return days

def build_week19(): return recovery_week(19, "London", after_is_monday=False)
def build_week20(): return build_week(20, 1, "Manchester block - Build I")

# ---------------------------------------------------------------------------
# POST-LONDON REBUILD
# Everything up to and including Sun 27 Dec 2026 is frozen: weeks 1-21 come out
# exactly as before, so ticks, logs and moved days still line up.
#
# From the Birmingham v London audit (Dec 2026):
#   - Sled pull is the weakest station and was penalised twice, both times for
#     the front foot touching the front line of the box -> pull work twice a
#     week, built around box discipline rather than load.
#   - Farmers carry gave back 25 s -> heavier than race load, straight off the row.
#   - Wall balls flat for three races -> timed relays in race-sized sets.
#   - Sled push overload sets dropped to make room.
#   - Running was ~23% Zone 2 -> about 80% of running easy in normal weeks.
#   - Volume restarts from 15-18 km/week; one road run a week from January.
#
# Added 24 Dec 2026 (all from 28 Dec on):
#   - Patrick does 60-65% of each station, starting and finishing it (SPLITS).
#   - He and Simon use different gyms: partner sessions are simulations only, at most
#     two a month, and can be moved to other weeks (flexible()).
#   - Upper body for size: a full day a week plus 12-15 min on the station day.
#   - Hill sprints, 800 m reps, a steady tempo, small jumps, trap-bar deadlifts.
#
# Any block with running in it carries km / hardKm (hard = above Zone 2). Weekly
# targets are added up from those, so they can't drift from the sessions.
# HR: resting 44, max 196, LTHR ~175 (Karvonen zones).
# ---------------------------------------------------------------------------

FROZEN_THROUGH = date(2026, 12, 27)

LOG_RUN = [field("distance", "Distance", "km", "decimal", "km"), field("mins", "Time", "min", "decimal", " min"),
           field("hr", "Avg HR", "bpm", "numeric", "bpm"), field("z2", "Mins in Zone 2", "min", "decimal", " min in Z2")]
LOG_REPS = [dict(field("time", "Average rep", "mm:ss", "numeric", ""), parts="ms")] + LOG_RUN
LOG_PULL = LOG_WEIGHT_TIME + [field("clean", "Clean lanes", "e.g. 6", "numeric", " clean")]
LOG_BOX = [field("clean", "Clean lanes", "e.g. 6", "numeric", " clean"), field("time", "Avg lane", "mm:ss", "numeric", "")]
LOG_WB_SETS = [field("bigset", "Biggest unbroken set", "reps", "numeric", " reps"), field("time", "Total time", "mm:ss", "numeric", "")]
LOG_CARRY = [field("weight", "Per hand", "kg", "decimal", "kg"), field("time", "Avg 50 m", "mm:ss", "numeric", "")]
STATION_KEYS = ["ski", "push", "pull", "bbj", "row", "farmers", "lunges", "wallballs"]

def dur(key, label):
    return dict(field(key, label, "mm:ss", "numeric", ""), type="duration", parts="ms")

LOG_RACE_SPLITS = [dur(k, n) for k, n in zip(STATION_KEYS, SIM_NAMES)] + [dur("runtotal", "Run total"), dur("roxzone", "Roxzone")]
LOG_METRIX = [field("ski", "SkiErg", "metres", "numeric", " m"), field("burpees", "Lateral burpees", "reps", "numeric", " reps"),
              field("row", "RowErg", "metres", "numeric", " m"), field("bike", "BikeErg", "metres", "numeric", " m"),
              field("shuttle", "Shuttle lengths", "count", "numeric", " lengths")]

def nb(name, pattern, rx, detail="", cue="", video=None, km=0, hard=0, road=False, log=None):
    b = blk(name, pattern, rx, detail, cue, video)
    if km:
        b["km"] = km
        b["hardKm"] = hard
    if road:
        b["road"] = True
    if log:
        b["log"] = {"fields": log}
    return b

# ---- running ----
EASY_SEC = 345  # middle of 5:35-5:55/km, his real pace at 135-150 bpm
EASY_PACE = "HR 135-150, usually 5:35-5:55/km for you. Heart rate wins: over 150, slow down or walk until it drops."

def est_min(km, hard=0, hard_sec=297):
    return round(((km - hard) * EASY_SEC + hard * hard_sec) / 60)
TREAD = "Treadmill at 1% is fine. Log the treadmill's distance - your watch reads long on a treadmill."
ROAD = "Outdoors on the road today, to rebuild tarmac durability."

def z2_run(km, note=TREAD, road=False, strides=None):
    blocks = [nb("Easy Aerobic Run", "run", f"{km:g} km (~{est_min(km)} min)", EASY_PACE + "\n" + note,
                 "You should be able to talk in full sentences.", km=km, road=road, log=LOG_RUN)]
    if strides:
        blocks.append(nb("Strides", "run", strides, "At the end of the run. Quick but relaxed, full recovery between.",
                         "Leg speed, not effort."))
    return blocks

def z2_long(km, note="", road=True, finish=0, fuel=False):
    d = "HR 135-150, usually 5:35-5:55/km for you. Up to 155 is OK in the last 20 min only."
    if finish:
        d = (f"First {km - finish:g} km: HR 135-150, usually 5:35-5:55/km.\n"
             f"Last {finish:g} km: half marathon pace, 4:55-4:58/km, HR 165-172.")
    if road:
        d += "\n" + ROAD
    if fuel:
        d += "\nFuel practice: a gel (~25 g carbs) every 25 min with water - the same ones you'll race with."
    if note:
        d += "\n" + note
    return [nb("Long Aerobic Run", "run", f"{km:g} km (~{est_min(km, finish)} min)", d, "Time on feet. Finish feeling you could do 2 km more.",
               km=km, hard=finish, road=road, log=LOG_RUN)]

def z2_threshold(reps, easy):
    return [nb("Threshold Intervals", "run", f"{reps} x 1km",
               f"Warm-up and cool-down: {easy:g} km in total, HR under 150.\nReps: 4:35-4:45/km, HR 168-176.\nRecovery: 90 s easy jog.\nWhere: treadmill at 1%, or a flat road or track.",
               "Controlled, not a race. The old 4:25-4:35 target was your 5-10 km race pace.",
               km=reps + easy, hard=reps, log=LOG_REPS)]

def hm_pace(rx, hard, easy, rest="2 min easy jog"):
    return [nb("Half Marathon Pace", "run", rx,
               f"Warm-up and cool-down: {easy:g} km in total, HR under 150.\nPace: 4:55-4:58/km, HR 165-172.\nRecovery: {rest}.\nWhere: on the road - you race on tarmac. Only use a treadmill (1%) if it's dark or icy.",
               "Sub-1:45 needs 4:58/km. Learn what it feels like.", km=hard + easy, hard=hard, road=True, log=LOG_REPS)]

def hybrid_run(kind, rounds, easy):
    warm = nb("Easy Aerobic Run", "run", f"{easy:g} km warm-up and cool-down", EASY_PACE, "", km=easy, log=LOG_RUN)
    if kind == "lunges_wb":
        b = nb("Sandbag Lunges + Wall Balls + 400m", "lunge", f"{rounds} rounds",
               "25 m sandbag lunges (20 kg)\n20 wall balls, unbroken\n400 m at race pace (4:35-4:45/km)\nRest 90 s between rounds",
               "Log total time for all rounds.", km=rounds * 0.4, hard=rounds * 0.4)
    elif kind == "bbj":
        b = nb("Burpee Broad Jump + 400m", "burpee", f"{rounds} rounds",
               "20 m burpee broad jumps\n400 m at race pace (4:35-4:45/km)\nRest 90 s between rounds", "", km=rounds * 0.4, hard=rounds * 0.4)
    else:
        b = nb("Station + 500m at race pace", "wallball", f"{rounds} rounds",
               "Round 1: 25 m sled push at 152 kg\nRound 2: 25 wall balls, unbroken\nRound 3: 25 m sandbag lunges\nRound 4: 20 m burpee broad jumps\nEach goes straight into 500 m at 4:35-4:45/km. Rest 2 min.",
               "", km=rounds * 0.5, hard=rounds * 0.5, log=LOG_TIME)
    return [warm, b]

# ---------------------------------------------------------------------------
# HOW YOU SHARE THE STATIONS (24 Dec 2026)
# Patrick does 60-65% of every station, starts it and finishes it. In doubles
# only one works at a time, so when he trains alone he does his turns and rests
# for Simon's: the total is then a real race time.
# ---------------------------------------------------------------------------
SPLITS = [  # key, station, your metres/reps, total, turns ({p} = partner)
    ("ski", "SkiErg", 600, 1000, "You 200 m, {p} 200, you 200, {p} 200, you 200"),
    ("push", "Sled push", 31.25, 50, "You lane 1, {p} lane 2, you lane 3. {p} starts lane 4, you finish it"),
    ("pull", "Sled pull", 31.25, 50, "You lane 1, {p} lane 2, you lane 3. {p} starts lane 4, you finish it"),
    ("bbj", "Burpee broad jump", 50, 80, "You 20 m, {p} 15, you 15, {p} 15, you 15"),
    ("row", "Row", 600, 1000, "You 300 m, {p} 400, you 300"),
    ("farmers", "Farmers carry", 125, 200, "You 75 m, {p} 75, you 50"),
    ("lunges", "Sandbag lunges", 60, 100, "You 25 m, {p} 20, you 20, {p} 20, you 15"),
    ("wallballs", "Wall balls", 60, 100, "You 12, {p} 10, and repeat. You take the first 12 and the last 12"),
]
PRO_WB_SPLIT = "You 10, {p} 8, and repeat. You take the first 10 and the last 10"
SHARE = [{"key": k, "station": n, "pct": int(mine / total * 100 + 0.5), "turns": t.format(p="Simon"),
          "pro": (PRO_WB_SPLIT if k == "wallballs" else t).format(p="your partner")} for k, n, mine, total, t in SPLITS]
assert all(60 <= s["pct"] <= 65 for s in SHARE)

def turns(key, partner="Simon", pro=False):
    t = next(s[4] for s in SPLITS if s[0] == key)
    return (PRO_WB_SPLIT if pro and key == "wallballs" else t).format(p=partner)

SOLO = {  # your turns on your own: what to do, seconds of rest for Simon's turn
    "ski": ("3 x 200m", 50), "push": ("2 lanes, then half a lane", 25), "pull": ("2 lanes, then half a lane", 45),
    "bbj": ("20m + 15m + 15m", 35), "row": ("2 x 300m", 110), "farmers": ("75m + 50m", 35),
    "lunges": ("25m + 20m + 15m", 45), "wallballs": ("5 x 12 reps", 25),
}
RELAY = {
    "ski": ("SkiErg Relay", "skierg", "Long pull from the hips, not the arms.", "skierg technique"),
    "bbj": ("Burpee Relay", "burpee", "Low and quick. Rhythm beats distance.", "hyrox burpee broad jump technique"),
    "row": ("Row Relay", "rowerg", "Get off the rower fast. That exit cost you 48 s in Cardiff.", "rowing machine technique"),
    "farmers": ("Carry Relay", "carry", "Shoulders down, quick short steps.", "farmers carry technique"),
    "lunges": ("Lunge Relay", "lunge", "Steady rhythm, knee kisses the floor, stay tall.", "hyrox sandbag lunges technique"),
    "wallballs": ("Wall Ball Relay", "wallball", "Fast, clean sets. Never go near failure.", "wall ball technique"),
}
RELAY_KIT = {"farmers": "2 x 24 kg", "lunges": "20 kg", "wallballs": "6 kg, 3 m target"}
PRO_KIT_FOR = {"farmers": "2 x 32 kg", "lunges": "30 kg", "wallballs": "9 kg, 3 m target"}
LOG_RELAY = [field("time", "Total, with rests", "mm:ss", "numeric", "")]

def relay(key, rounds=1, target=None, pro=False):
    name, pattern, cue, video = RELAY[key]
    what, rest = SOLO[key]
    if pro and key == "wallballs":
        what, rest = "6 x 10 reps", 22
    kit = (PRO_KIT_FOR if pro else RELAY_KIT).get(key)
    target = target or RACE_TARGETS["race4"]["stations"][key]
    rx = f"{rounds} rounds of {what}, {rest} s rest" if rounds > 1 else f"{what}, {rest} s rest"
    detail = "This is your share of one full station. The rests are " + ("your partner's" if pro else "Simon's") + " turns.\n" + (f"Kit: {kit}.\n" if kit else "")
    detail += ("Clock: start to finish, rests included. No target yet, so log it and beat it next time." if pro
               else f"Clock: start to finish, rests included. Aim for {target} or better.")
    if rounds > 1:
        detail += "\nTake 2 min between rounds and log the better one."
    return nb(name + (" - Pro" if pro else ""), pattern, rx, detail, cue, video, log=LOG_RELAY)

def race_runs(n, dist=500, pace="4:35-4:45/km", note="One straight before each relay, so you start it breathing hard."):
    return nb("Race-Pace Runs", "run", f"{n} x {dist}m", f"{pace}.\n{note}", "", km=n * dist / 1000, hard=n * dist / 1000, log=[field("time", "Average run", "mm:ss", "numeric", "")])

# ---- sled pull: box discipline, twice a week ----
BOX_SETUP = "Set-up: mark a 2 m box with tape or chalk at the pulling end."
BOX_FOOT = "Before you grip: front foot 15-20 cm behind the front line. Look down and check it."

def pull_primary(sets=6):
    return nb("Sled Pull - race load", "sledpull", f"{sets} x 12.5m at 103 kg",
              f"{BOX_SETUP}\n{BOX_FOOT}\nPull: sit back, long hand-over-hand. If you creep forward, stop, step back, re-grip.\nRest: 45 s between lanes.\nCount it: a lane is clean only if the front foot never touches the line.",
              "Both race penalties were a front foot on the line. Clean beats fast.", "hyrox sled pull technique", log=LOG_PULL)

def pull_fatigue(sets=4, primer="200 m hard row"):
    return nb("Sled Pull - clean resets under fatigue", "sledpull", f"{sets} x 12.5m at 103 kg",
              f"{BOX_SETUP}\nBefore every lane: {primer}, then straight to the rope.\n{BOX_FOOT}\nMid-lane: let go once, take one breath, reset the foot, re-grip, finish.\nIf your foot touches the line, the lane doesn't count - repeat it.",
              "The faults happen when you're tired, so practise the reset tired.", "hyrox sled pull technique", log=LOG_BOX)

def pull_light(sets=3):
    return nb("Sled Pull - clean resets", "sledpull", f"{sets} x 12.5m at 60-80 kg",
              f"{BOX_SETUP}\n{BOX_FOOT}\nOne deliberate reset per lane.", "Light. This is footwork, not strength.", "hyrox sled pull technique", log=LOG_BOX)

def push_race(sets=6, note="45 s rest between lanes. Time each lane."):
    return nb("Sled Push - race load", "sledpush", f"{sets} x 12.5m at 152 kg", note,
              "Arms locked, hips low, short fast steps. London was 2:14, the aim is 2:00.", "hyrox sled push technique")

def bbj(rx, note="60 s rest. Land soft, straight into the next one."):
    return nb("Burpee Broad Jumps", "burpee", rx, note, "Keep the rhythm, not the longest jump.", "hyrox burpee broad jump technique",
              log=[field("time", "Total time", "mm:ss", "numeric", "")])

def lunges_touch(rx="2 x 25m (20 kg)", note="Race rhythm. Knee kisses the floor, full rest."):
    return nb("Sandbag Lunges", "lunge", rx, note, "", "hyrox sandbag lunges technique", log=LOG_TIME)

def heavy_carry(sets=3):
    return nb("Row into Farmers Carry", "carry", f"{sets} x (250m row + 50m carry)",
              "Row: 250 m at race pace.\nCarry: straight off the rower, 2 x 28-32 kg - heavier than the 24 kg you race with. No putting them down.\nRest: 75 s.",
              "Grip, traps and a fast exit from the rower in one.", "farmers carry technique", log=LOG_CARRY)

def ski_race(rx, note="Your race turns: 200 m at a time. Full rest."):
    return blk("SkiErg", "skierg", rx, note, "Long pull from the hips, not the arms.", "skierg technique")

# ---- Pro weights (Kraków, Sat 8 May) ----
PRO_KIT = "Gym sleds and floors differ. If it stops dead, take 10-20 kg off and keep it moving."

def pro_push(sets, kg, note="2 min rest."):
    return nb("Sled Push - Pro", "sledpush", f"{sets} x 12.5m at {kg} kg", f"{note}\n{PRO_KIT}",
              "Arms locked, hips low, short fast steps. Kraków is 202 kg.", "hyrox sled push technique", log=LOG_WEIGHT_TIME)

def pro_pull(sets, kg, note="2 min rest."):
    return nb("Sled Pull - Pro", "sledpull", f"{sets} x 12.5m at {kg} kg", f"{BOX_SETUP}\n{BOX_FOOT}\n{note}\n{PRO_KIT}",
              "Heavier rope, same feet. A lane only counts if it's clean.", "hyrox sled pull technique", log=LOG_PULL)

def pro_taste(push_kg, pull_kg):
    """Three heavier lanes after the normal race-load work."""
    return [pro_push(2, push_kg, "After your race-load lanes. 2 min rest."),
            pro_pull(1, pull_kg, "One lane, after the race-load pulls.")]

def pro_lunges(rx):
    return nb("Sandbag Lunges - Pro", "lunge", f"{rx} at 30 kg", "Steady rhythm, knee kisses the floor. 2 min rest.",
              "30 kg, up from 20. Stay tall.", "hyrox sandbag lunges technique", log=LOG_WEIGHT_TIME)

# ---- strength and size ----
SIZE = "Stop 1-2 reps short of failure. Top number on every set? Add weight next time."

def lc(name):
    return " ".join(w if w in ("DB", "EZ-Bar") else w.lower() for w in name.split())

def lift(name, pattern, rx, note=SIZE, cue="", video=None):
    return blk(name, pattern, rx, note, cue, video or f"{name.lower()} technique")

def pair(a, b):
    """Two small lifts done back to back."""
    (n1, p1, rx1), (n2, p2, rx2) = a, b
    return [lift(n1, p1, rx1, f"Alternate sets with the {lc(n2)}. 60 s rest after each pair.\n{SIZE}"),
            lift(n2, p2, rx2, f"Alternate sets with the {lc(n1)}. 60 s rest after each pair.\n{SIZE}")]

def upper_body_day(press, rx, extra=(), pull="4 x 6-8", rpe="RPE 7-8 - continue your established progression.", small=3, dips=False):
    """Chest, back, shoulders, traps, arms. The muscle-keeping day."""
    out = [blk(press, "press", rx, f"{rpe}\n2 min rest.", "", f"{press.lower()} technique"),
           blk("Weighted Pull-up", "pullup", pull, "RPE 7-8.\n2 min rest.", "", "weighted pull up technique"),
           lift("DB Bench Press", "press", "3 x 8-10", f"{SIZE}\n90 s rest.") if press == "Push Press" else lift("DB Shoulder Press", "press", "3 x 8-10", f"{SIZE}\n90 s rest."),
           lift("Seated Cable Row", "cablerow", "3 x 10", f"{SIZE}\n90 s rest.")]
    if dips:      # weeks with a simulation have no upper-body work on the station day
        out.append(lift("Weighted Dip", "dip", "3 x 8-10", f"{SIZE}\n90 s rest."))
    out += pair(("Lateral Raise", "raise", f"{small} x 12-15"), ("Triceps Pushdown", "pushdown", f"{small} x 10-12"))
    out += pair(("DB Shrug", "shrug", f"{small} x 12"), ("Incline DB Curl", "curl", f"{small} x 10-12"))
    return out + list(extra)

def finisher(kind="a"):
    """12-15 minutes of upper body at the end of a station day: each muscle twice a week."""
    if kind == "a":
        return (pair(("Incline DB Press", "press", "3 x 8-10"), ("Face Pull", "raise", "3 x 15"))
                + pair(("Overhead Triceps Extension", "pushdown", "3 x 10-12"), ("Hammer Curl", "curl", "3 x 10-12")))
    return (pair(("Weighted Dip", "dip", "3 x 8-10"), ("Face Pull", "raise", "3 x 15"))
            + pair(("Lateral Raise", "raise", "3 x 12-15"), ("EZ-Bar Curl", "curl", "3 x 10-12")))

def jumps():
    return blk("Small Jumps", "pogo", "3 rounds", "20 pogo hops, then 4 box jumps to a knee-high box. Step down, don't jump down.\nRest 60 s between rounds.",
               "Quick feet, soft landings. This is for running economy, not fitness.", "pogo hops box jump technique")

def calves(bent=False, sets=3):
    if bent:
        return blk("Bent-Knee Calf Raise", "calf", f"{sets} x 12-15", "Seated machine, or standing with soft knees. 2 s pause at the top.", "Works the deep calf that takes the load when you run.", "seated calf raise technique")
    return blk("Standing Calf Raise", "calf", f"{sets} x 12", "Heavy, 2 s pause at the top. Protects the calves and Achilles.", "")

def core(kind="plank"):
    if kind == "carry":
        return nb("Suitcase Carry", "carry", "3 x 40m /side", "One heavy kettlebell, stand dead straight. 45 s rest.", "Don't lean. Your side does the work.", "suitcase carry technique", log=LOG_WEIGHT)
    if kind == "bug":
        return blk("Dead Bug", "deadbug", "3 x 8 /side", "Lower back pressed into the floor.", "")
    return blk("Side Plank", "plank", "3 x 30-40 s /side", "Straight line from ear to ankle. 30 s rest.", "", "side plank technique")

def legs_day(squat, rx, note, push=6, pull=6, rdl="3 x 8", split=2, lunges=False, pro=None, jump=True, bent=False):
    out = [jumps()] if jump else []
    out += [blk(squat, "squat", rx, note, "", f"{squat.lower()} technique"),
            blk("Romanian Deadlift", "hinge", rdl, "RPE 7.", "", "romanian deadlift technique")]
    if split:
        out.append(blk("Bulgarian Split Squat", "lunge", f"{split} x 8 /leg", "RPE 7.", "", "bulgarian split squat technique"))
    out += [push_race(push), pull_primary(pull)]
    if pro:
        out += pro_taste(*pro)
    if lunges:
        out.append(blk("Sandbag Lunges - 50m repeats", "lunge", "2 x 50m (20 kg)", "Unbroken, steady rhythm. 2 min rest.", "Log your faster 50 m."))
    return out + [calves(bent)]

def relay_day(keys, kind="a", carry=True, resets=4):
    return ([race_runs(len(keys))] + [relay(k) for k in keys] + ([pull_fatigue(resets)] if resets else [])
            + ([heavy_carry(3)] if carry else []) + finisher(kind))

# ---- extra kinds of run ----
def z2_hills(km):
    return z2_run(km) + [nb("Hill Sprints", "run", "6 x 20 sec", "At the end of the run. A steep hill, or the treadmill at 8-10%.\nStrong, not flat out. Walk down, full recovery.",
                            "Leg drive for the sleds with very little pounding.")]

def speed_reps():
    return [nb("800 m Reps", "run", "5 x 800m",
               "Warm-up and cool-down: 3 km in total, HR under 150.\nReps: 4:20-4:30/km, so 3:28-3:36 each.\nRecovery: 2 min easy jog.\nWhere: treadmill at 1%, or a flat road or track.",
               "A bit quicker than race pace, so 4:40 feels easy in Glasgow.", km=7, hard=4, log=LOG_REPS)]

def tempo_steady():
    return [nb("Steady Tempo", "run", "20 min at 4:45-4:50/km",
               "Warm-up and cool-down: 3 km in total, HR under 150.\nThe 20 min: 4:45-4:50/km without stopping, HR 165-173. That's about 4.2 km.\nWhere: on the road if you can.",
               "Hard but steady. You should finish knowing you had 5 more minutes.", km=7.2, hard=4.2, log=LOG_RUN)]

def race_touch(easy, reps="3 x 400m", pace="4:35-4:45/km"):
    """Race week: a little race pace, so the legs stay sharp while the volume drops."""
    n, m = (int(x) for x in reps.replace("m", "").split(" x "))
    return z2_run(easy, ROAD, road=True) + [nb("Race-Pace Reps", "run", reps, f"After the easy km. {pace}, 90 s easy walk or jog between.", "Smooth and quick. You should want more.",
                                                km=round(n * m / 1000, 1), hard=round(n * m / 1000, 1), log=[field("time", "Average rep", "mm:ss", "numeric", "")])]

# Every goal has to add up: runs + stations + Roxzone. Checked in race_sum().
# Glasgow (24 Dec 2026): more from the stations, less from the running. Every London
# station was slower than a typical men's pair, while runs + Roxzone were near top quarter.
STATION_TARGETS = {"ski": "4:00", "push": "2:12", "pull": "3:45", "bbj": "3:24", "row": "4:35", "farmers": "1:35", "lunges": "3:50", "wallballs": "4:30"}
RACE_TARGETS = {
    "race3": {"stations": STATION_TARGETS, "runtotal": "37:20", "roxzone": "5:00"},
    "race4": {"stations": {"ski": "3:56", "push": "2:00", "pull": "3:30", "bbj": "3:15", "row": "4:25", "farmers": "1:35", "lunges": "3:35", "wallballs": "4:15"},
              "runtotal": "37:15", "roxzone": "4:50"},
}
RACE_LIMITS = {"race3": ("1:09:45", "1:10:30"), "race4": ("1:08:00", "1:08:59")}

def secs(t):
    s = 0
    for p in t.split(":"):
        s = s * 60 + int(p)
    return s

def clock(n):
    h, m, s = n // 3600, n % 3600 // 60, n % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"

def race_sum(rid):
    t = RACE_TARGETS[rid]
    st = sum(secs(v) for v in t["stations"].values())
    total = st + secs(t["runtotal"]) + secs(t["roxzone"])
    lo, hi = RACE_LIMITS[rid]
    assert secs(lo) <= total <= secs(hi), f"{rid}: {clock(total)} is outside its goal {lo}-{hi}"
    return clock(st), clock(total)

for _r in RACES:
    if _r["id"] in RACE_TARGETS:
        _st, _tot = race_sum(_r["id"])
        _r["targets"] = {**RACE_TARGETS[_r["id"]], "stationtotal": _st, "total": _tot}

# ---- simulations with Simon (at most two a month; the app can move them) ----
LONDON = dict(zip(STATION_KEYS, ("4:22", "2:14", "4:08", "3:35", "4:43", "1:59", "3:55", "4:48")))
SOLO_NOTE = "On your own: do only your turns and rest for Simon's. The total still counts."

def sim_stations(n, rid):
    t = RACE_TARGETS[rid]
    out = []
    for i, key in enumerate(STATION_KEYS[:n]):
        run = "4:35-4:45/km. " + ("Run 1: HR 172 or below." if i == 0 else "HR 175-180." if i < 6 else "Open up if you have it.")
        out.append(nb("1km Run", "run", "1km", run, km=1, hard=1))
        what, rest = SOLO[key]
        detail = f"With Simon: {turns(key)}.\nOn your own: {what}, resting {rest} s for each of his turns.\n"
        if key == "pull":
            detail += f"{BOX_FOOT}\n"
        out.append(blk(SIM_NAMES[i], SIM_PATTERNS[i], SIM_RX[i], detail + f"London {LONDON[key]}. Aim for {t['stations'][key]}."))
    return out

def rox_note(rid):
    t = RACE_TARGETS[rid]["roxzone"]
    return f"Roxzone: jog in and out of every station, about {round(secs(t) / 8)} s each. The {'Manchester' if rid == 'race3' else 'Glasgow'} target is {t} in total."

def sim2(n, note, rid):
    return sim_stations(n, rid) + [blk("Log every split", "rest", "", f"{note}\n{SOLO_NOTE}\n{rox_note(rid)}")]

def flexible(day, first, last, who="Simon"):
    """A partner session you can move to any day between these two dates."""
    day["flex"] = {"from": first, "to": last, "with": who}
    return day

def pro_half_sim():
    p = "your partner"
    run = lambda: nb("500m Run", "run", "500m", "4:40-4:50/km - Kraków race pace.", "", km=0.5, hard=0.5)
    st = lambda key: f"Together: {turns(key, p, True)}.\nOn your own: {SOLO[key][0]}, resting {SOLO[key][1] + (10 if key in ('push', 'pull') else 0)} s for each of their turns."
    return [
        run(), nb("SkiErg 1000m", "skierg", "1000m", st("ski"), "Long pull from the hips.", "skierg technique", log=LOG_TIME),
        run(), nb("Sled Push 50m - Pro", "sledpush", "50m at 202 kg", st("push") + "\nNever let it stop.", "Arms locked, hips low, short fast steps.", "hyrox sled push technique", log=LOG_WEIGHT_TIME),
        run(), nb("Sled Pull 50m - Pro", "sledpull", "50m at 153 kg", f"{BOX_FOOT}\n{st('pull')}", "Target: zero foot faults.", "hyrox sled pull technique", log=LOG_PULL),
        run(), bbj("80m", st("bbj") + "\nLand soft."),
        blk("Log every split", "rest", "", "Full stations, short runs, so Sunday's long run survives.\nRoxzone: jog in and out of every station."),
    ]

def rest2(d, title="Rest / Active Recovery", subtitle="", note="Full rest, or a 20-30 min easy walk plus the off-day mobility routine."):
    return make_day(d, "rest", title, subtitle, rest_day(note))

# ---- weeks ----
def build_week21():
    """Christmas week. Frozen."""
    d = week_dates(21)
    days = christmas_week(21)
    days[1] = make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(5.5, strides="5 x 20 sec"))
    days[3]["blocks"][0].update({"detail": "Easy 2 km first, HR under 150.\n20 m burpee broad jumps straight into 400 m at race pace (4:35-4:45/km).\nRest 90 s.", "km": 3.6, "hardKm": 1.6})
    days[4] = make_day(d[4], "run", "Xmas Day parkrun", "Easy 5 km - Merry Christmas", [
        nb("Xmas Day parkrun", "run", "5 km", "Easy effort: HR 135-150, usually 5:35-5:55/km for you.\nStart towards the back so the crowd doesn't pull you faster.",
           "Enjoy it. This is not a time trial.", km=5, road=True, log=LOG_RUN)])
    days[5] = make_day(d[5], "rest", "Boxing Day", "", rest_day("Moved your run to Christmas Day. Enjoy the rest."))
    return days

def build_week22():
    d = week_dates(22); s = "Manchester block - Build"
    return [
        make_day(d[0], "gym", "Lower Body + Sleds", s, legs_day("Front Squat", "4 x 5", "RPE 7-8.")),
        make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(6)),
        make_day(d[2], "gym", "Upper Body + Row", s, upper_body_day("Barbell Bench Press", "4 x 6", [relay("row", 2)])),
        make_day(d[3], "run", "Station-to-Run Practice", "New Year's Eve - done by lunchtime", hybrid_run("race_km", 4, 2.5)),
        rest2(d[4], "New Year's Day", "", "Rest. Hydrate."),
        make_day(d[5], "gym", "Station Relays + Upper Body", "Moved to Saturday for New Year", relay_day(["wallballs", "lunges"])),
        make_day(d[6], "run", "Easy Road Run", "First road run of the year - short on purpose", z2_long(5, "Flat route, cushioned shoes. Calves sore tomorrow is normal; sharp or one-sided pain is not.")),
    ]

def build_week23():
    """Relays are on Sat 2 Jan and the first road run on Sun 3 Jan, so Monday is legs-off."""
    d = week_dates(23); s = "Manchester block - Peak"
    return [
        make_day(d[0], "gym", "Upper Body + SkiErg", "Legs off after the relays and the road run", upper_body_day("Incline DB Press", "4 x 8", [relay("ski", 2)], dips=True)),
        make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(5, strides="4 x 20 sec")),
        make_day(d[2], "gym", "Lower Body + Sleds (short)", "Two days before the simulation - crisp, nothing to failure", [
            blk("Front Squat", "squat", "3 x 3", "RPE 7. Fast up.", "", "front squat technique"),
            blk("Romanian Deadlift", "hinge", "2 x 6", "RPE 6.", "", "romanian deadlift technique"),
            push_race(3, "Race speed, full rest."), pull_primary(4), relay("wallballs", target="4:30"), core("plank")]),
        rest2(d[3], subtitle="Fresh legs for tomorrow"),
        flexible(make_day(d[4], "gym", "FULL SIMULATION - Manchester dress rehearsal", f"{s} - with Simon if you can",
                 sim2(8, "Last full-length test before Manchester. Have someone watch your front foot on the sled pull.", "race3")), "2026-12-28", "2027-01-13"),
        rest2(d[5], subtitle="No run the day after a full simulation"),
        make_day(d[6], "run", "Easy Road Run", "", z2_long(6)),
    ]

def build_week24():
    d = week_dates(24); s = "Manchester block - Sharpen"
    return [
        make_day(d[0], "gym", "Lower Body + Sleds (sharp)", s, legs_day("Front Squat", "3 x 4", "RPE 7-8.", rdl="3 x 6", split=0, lunges=True, push=5, pull=5, bent=True)),
        make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(5, strides="5 x 20 sec")),
        make_day(d[2], "gym", "Upper Body + Wall Balls", s, upper_body_day("Barbell Bench Press", "4 x 5", [relay("wallballs", target="4:30")], dips=True)),
        make_day(d[3], "run", "Easy Run", "Short", z2_run(4)),
        flexible(make_day(d[4], "gym", "HALF SIMULATION - Stations 1-4 at race pace", f"{s} - with Simon if you can",
                 sim2(4, "Full race intensity, half the volume. Last hard session before Manchester. Target: zero foot faults on the pull.", "race3")), "2026-12-28", "2027-01-16"),
        rest2(d[5]),
        make_day(d[6], "run", "Easy Road Run", "Taper starts tomorrow", z2_long(6.5)),
    ]

def taper_upper(sled=True):
    out = [blk("Bench Press", "press", "2 x 4", "Light and quick.", ""),
           blk("Weighted Pull-up", "pullup", "2 x 5", "Bodyweight or light.", ""),
           ski_race("3 x 200m at race pace")]
    if sled:
        out.append(pull_light(2))
    return out + [blk("Lateral Raise", "raise", "2 x 15", "Light. Keeps the shoulders switched on without soreness.", ""),
                  blk("Hammer Curl", "curl", "2 x 12", "Light.", "")]

def hyrox_race_week(w, num, city, window, goal, rx, cue, laps, run1, last):
    d = week_dates(w); rid = f"race{num}"; t = RACE_TARGETS[rid]; st, total = race_sum(rid)
    who = "\n".join(f"{n.replace('Burpee broad jump', 'Burpees').replace('Sandbag lunges', 'Lunges')}: {turns(k)}. Target {t['stations'][k]}."
                    + (" Foot, look, grip every time." if k == "pull" else "") for k, n, *_ in SPLITS)
    return [
        make_day(d[0], "gym", "Opener: Lower Body + Sleds", f"Taper into {city} - crisp, not tiring", [
            blk("Front Squat", "squat", "2 x 3", "Light - just wake the pattern up.", ""),
            blk("Sled Push - race load", "sledpush", "2 x 12.5m at 152 kg", "Crisp lanes, full rest.", "Arms locked, hips low, short fast steps."),
            nb("Sled Pull - race load", "sledpull", "2 x 12.5m at 103 kg", f"{BOX_FOOT}\nCrisp lanes, full rest.", "Same routine as race day: foot, look, grip.", log=LOG_PULL),
            blk("Wall Balls", "wallball", "2 x 12", "Smooth reps to the 3 m target. 12 is your race set.", ""),
            bbj("2 x 10m", "Rhythm only, full rest."), lunges_touch("2 x 12.5m (20 kg)", "Rhythm only, full rest."),
        ]),
        make_day(d[1], "run", "Easy Run + Race-Pace Reminder", "Volume is down, speed stays", race_touch(3)),
        make_day(d[2], "gym", "Opener: Upper Body", "Taper - light activation only", taper_upper()),
        make_day(d[3], "run", "Easy + Strides", "", z2_run(3, strides="3 x 20 sec")),
        rest2(d[4], "Rest", "Fuel-up starts - see the Fuel tab", "Full rest. Carbs step up today."),
        make_day(d[5], "run", "Pre-Race Shakeout", "Fuel-up day", [
            nb("Easy Jog", "run", "10-15 min", "Very easy + 2-3 strides. Biggest carb meal at lunch.",
               "Early wave? Set your start time on the Fuel tab and an alarm for breakfast.", km=1.5, log=LOG_RUN)]),
        make_day(d[6], "race", f"RACE DAY - HYROX {city}", f"{rx} - wave between {window}", [
            nb(f"HYROX Race {num} - {city}", "run", goal,
               f"Goal: {goal}.\nThe sums: runs {t['runtotal']} + stations {st} + Roxzone {t['roxzone']} = {total}.\nRun 1: HR 172 or below, no quicker than {run1}/km.\nRuns 2-6: {laps}/km, HR 175-180.\nRuns 7-8: open up, {last}/km.\n"
               f"Roxzone: {t['roxzone']} in total, about {round(secs(t['roxzone']) / 8)} s per station. Jog in, jog out, know which side you exit.\n{who}",
               cue, log=LOG_RACE_SPLITS)]),
    ]

def build_week25():
    return hyrox_race_week(25, 3, "Manchester", "08:00 and 12:10", "1:09:45-1:10:30", "B-race",
                           "Your best splits so far already add up to about 1:10. A clean sled pull gets you under it.",
                           laps="4:35-4:45", run1="4:50", last="4:30-4:40")

def build_week26():
    d = week_dates(26)
    return [
        rest2(d[0], "Recovery", "The day after Manchester", "Easy walk, eat well, protein at every meal. Log your race splits on Sunday's page."),
        make_day(d[1], "run", "Easy Run", "Loosen up", z2_run(4, "Very easy, HR under 145. " + TREAD)),
        make_day(d[2], "gym", "Upper Body + Easy Legs", "Upper body works, legs just turn over", [
            blk("Back Squat", "squat", "3 x 6", "RPE 6.", "")]
            + upper_body_day("Barbell Bench Press", "3 x 6", [pull_light(2)], pull="3 x 6")),
        make_day(d[3], "run", "Easy Run", "All Zone 2", z2_run(5.5, strides="4 x 20 sec")),
        make_day(d[4], "gym", "Light Station Technique + Upper Body", "Short and crisp", [
            ski_race("3 x 200m at race pace"),
            blk("Sled Push - race load", "sledpush", "3 x 12.5m at 152 kg", "Technique only, full rest.", "Arms locked, hips low, short fast steps."),
            pull_primary(3), bbj("2 x 15m"), lunges_touch()] + finisher("b")),
        make_day(d[5], "run", "Easy Road Run", "", z2_long(7)),
        rest2(d[6]),
    ]

def build_week27():
    d = week_dates(27); s = "Glasgow block - Build I"
    return [
        make_day(d[0], "gym", "Lower Body + Sleds", s, legs_day("Back Squat", "4 x 5", "RPE 7-8 - heavier strength block.", push=4, pull=4, pro=(172, 123))),
        make_day(d[1], "run", "Easy Run + Hill Sprints", "Easy, then six short hills", z2_hills(7)),
        make_day(d[2], "gym", "Upper Body + SkiErg", s, upper_body_day("Push Press", "4 x 5", [relay("ski", 2)])),
        make_day(d[3], "run", "Station-to-Run Practice", "Lunges + wall balls", hybrid_run("lunges_wb", 5, 2.5)),
        make_day(d[4], "gym", "Station Relays + Upper Body", s, relay_day(["bbj", "row"], "a")),
        make_day(d[5], "run", "Long Road Run", "", z2_long(8)),
        rest2(d[6]),
    ]

def build_week28():
    d = week_dates(28); s = "Glasgow block - Build II"
    return [
        make_day(d[0], "gym", "Lower Body + Sleds", s, legs_day("Back Squat", "5 x 4", "RPE 7-8.", push=4, pull=4, pro=(177, 128), bent=True)),
        make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(7)),
        make_day(d[2], "gym", "Upper Body + SkiErg", s, upper_body_day("Barbell Bench Press", "4 x 6", [relay("ski", 2)])),
        make_day(d[3], "run", "Speed Reps", "The one hard run this week", speed_reps()),
        make_day(d[4], "gym", "Station Relays + Upper Body", s, relay_day(["lunges", "wallballs"], "b")),
        make_day(d[5], "run", "Long Road Run", "", z2_long(9)),
        rest2(d[6]),
    ]

def build_week29():
    d = week_dates(29); s = "Glasgow block - Build III"
    return [
        make_day(d[0], "gym", "Lower Body + Sleds", s, legs_day("Back Squat", "5 x 3", "RPE 8. Last heavy squat day before METRIX.", push=4, pull=4, split=0, lunges=True, pro=(192, 143))),
        make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(7)),
        make_day(d[2], "gym", "Upper Body + Relays", s, upper_body_day("Barbell Bench Press", "4 x 6", [relay("wallballs")], dips=True)),
        make_day(d[3], "run", "Easy Run", "All Zone 2", z2_run(5.5)),
        flexible(make_day(d[4], "gym", "HALF SIMULATION - Stations 1-4 at race pace", f"{s} - with Simon if you can",
                 sim2(4, "METRIX replaces the full simulation, so treat this as the HYROX pacing check. Target: zero foot faults on the pull.", "race4")), "2027-02-01", "2027-02-20"),
        rest2(d[5]),
        make_day(d[6], "run", "Long Road Run", "", z2_long(10)),
    ]

def build_week30():
    d = week_dates(30)
    return [
        make_day(d[0], "gym", "Lower Body + Sleds (moderate)", "METRIX week - nothing to failure",
                 legs_day("Front Squat", "3 x 4", "RPE 7.", rdl="2 x 6", split=0, push=4, pull=4, jump=False) + [lunges_touch()]),
        make_day(d[1], "run", "Easy Road Run", "This week's longest - no run on Sunday", z2_long(7)),
        make_day(d[2], "gym", "METRIX Rehearsal + Upper Body", "Short switches. With Simon or on your own", [
            nb("SkiErg, you-go-I-go", "skierg", "2 x 3 min, 90 s rest", "Swap every 20-30 s, or every 100-125 m. On your own: 25 s on, 25 s off.\nHold a pace you could repeat for 10 min.", "Decide your swap length today.", log=[field("dist", "Best 3 min", "m", "numeric", " m")]),
            nb("Lateral Burpees, you-go-I-go", "burpee", "2 x 2 min, 90 s rest", "Swap every 6-8 reps. Chest to the floor, two-footed hop over the line.", "Rhythm over speed.", "lateral burpee over line technique", log=[field("reps", "Best 2 min", "reps", "numeric", " reps")]),
            nb("BikeErg, you-go-I-go", "bike", "2 x 3 min, 90 s rest", "Swap every 30-40 s. Set the seat height so you can both ride it, or practise the change.", "Seat changes cost metres.", "bikeerg technique", log=[field("dist", "Best 3 min", "m", "numeric", " m")]),
            nb("Light Sled into Shuttles", "sledpush", "4 x (12.5m push + 40m shuttle)", "Sled: about 60 kg in total, fast.\nShuttle: straight off the sled, low on the turn. 45 s rest.\nWhy: some METRIX events split the last station into sled pushes, then shuttles. Check yours on the day.", "", "sled push sprint technique", log=LOG_TIME),
            blk("Barbell Bench Press", "press", "3 x 5", "RPE 7.\n2 min rest.", "", "barbell bench press technique"),
            blk("Weighted Pull-up", "pullup", "3 x 5", "RPE 7.\n2 min rest.", "", "weighted pull up technique")]
            + pair(("Lateral Raise", "raise", "2 x 12-15"), ("Hammer Curl", "curl", "2 x 10-12"))),
        make_day(d[3], "run", "Easy + Strides", "", z2_run(4, strides="4 x 20 sec")),
        rest2(d[4], "Rest", "Fuel-up day - see the Fuel tab"),
        make_day(d[5], "race", "RACE DAY - METRIX Manchester", "B-race - pairs, replaces the final HYROX simulation", [
            dict(nb("METRIX Manchester", "skierg", "5 x 10 min, 4 min rest",
               "Format: 5 stations, 10 min each, 4 min rest between. One works, one rests.\nSkiErg: swap every 100-125 m, even pace from minute 1.\nLateral burpees: swap every 6-8 reps and never stop moving.\nRowErg: swap every 150-250 m, pull hard for the last 90 s.\nBikeErg: swap every 30-40 s, high cadence to spare your legs.\nShuttle runs: swap every 2-4 lengths, low on the turns. If it's sled then shuttles, swap every length on the sled.\nEffort: HR 170-180. Glasgow is 15 days away, so race hard but don't chase the last rep into a strain.",
               "Go out at a pace you can repeat. The score is the total, not the first 2 minutes.", log=LOG_METRIX), noFinishTime=True)]),
        rest2(d[6], "Recovery", "No long run today - this protects Glasgow", "Easy 20-30 min walk and the off-day mobility routine. No running."),
    ]

def build_week31():
    d = week_dates(31); s = "Glasgow block - Sharpen"
    return [
        make_day(d[0], "gym", "Upper Body", "Two days after METRIX - legs off", upper_body_day("Barbell Bench Press", "4 x 5", [core("plank")])),
        make_day(d[1], "run", "Easy Run", "All Zone 2", z2_run(6)),
        make_day(d[2], "gym", "Lower Body (sharp)", s, [
            blk("Front Squat", "squat", "3 x 3", "RPE 7. Fast up.", "", "front squat technique"),
            blk("Romanian Deadlift", "hinge", "2 x 6", "RPE 6-7.", "", "romanian deadlift technique"),
            pull_light(3), relay("lunges"), calves(True)]
            + pair(("Lateral Raise", "raise", "3 x 12-15"), ("Hammer Curl", "curl", "3 x 10-12"))),
        make_day(d[3], "run", "Easy + Strides", "", z2_run(4.5, strides="5 x 20 sec")),
        flexible(make_day(d[4], "gym", "HYROX Tune-Up - Race Rehearsal", "Last hard session before Glasgow - with Simon if you can", [
            nb("Race-Pace 1 km", "run", "3 x 1 km", "4:35-4:45/km, HR up to 175.\nBefore each: one before the SkiErg, one before the sleds, one before the wall balls.", "This is the race pace your legs need to remember.", km=3, hard=3, log=[field("time", "Average km", "mm:ss", "numeric", "")]),
            relay("ski"),
            push_race(3, "Race speed, full rest."),
            pull_fatigue(3, "a 200 m row"),
            bbj("20m + 15m + 15m", "Your race turns, 35 s rest between."), relay("wallballs"),
            blk("Log every split", "rest", "", "With Simon: practise the turns exactly as you'll do them in Glasgow, starting and finishing every station.\nLeave feeling you had more.")]), "2027-03-02", "2027-03-06"),
        rest2(d[5]),
        make_day(d[6], "run", "Easy Road Run", "Taper starts tomorrow", z2_long(8)),
    ]

def build_week32():
    return hyrox_race_week(32, 4, "Glasgow", "08:00 and 12:00", "Sub-1:09", "A-race",
                           "This is the one. Even runs, clean feet, fast handovers.",
                           laps="4:35-4:45", run1="4:50", last="4:30-4:35")

def build_week33():
    d = week_dates(33)
    return [
        rest2(d[0], "Recovery", "The day after Glasgow", "Easy walk, eat well. Log your Glasgow splits on Sunday's page."),
        rest2(d[1], "Easy Walk", "", "20-30 min walk + the off-day mobility routine."),
        make_day(d[2], "gym", "Upper Body", "Legs still off", upper_body_day("Barbell Bench Press", "3 x 6", pull="3 x 6")),
        make_day(d[3], "run", "Easy Run", "", z2_run(5, "Very easy, HR under 145.")),
        make_day(d[4], "gym", "Strength (light) + Upper Body", "", [
            blk("Back Squat", "squat", "3 x 5", "RPE 6.", ""), blk("Romanian Deadlift", "hinge", "2 x 8", "RPE 6.", "", "romanian deadlift technique")] + finisher("a")),
        rest2(d[5], subtitle="Glasgow done. Next: Kraków and the half"),
        make_day(d[6], "run", "Easy Road Run", "Half marathon and Kraków block starts tomorrow", z2_long(9)),
    ]

# ---------------------------------------------------------------------------
# HALF MARATHON + KRAKÓW (22 Mar - 23 May): 3 runs, 3 gym sessions
#   Mon upper body (legs rest after the long run), Wed Pro sleds + legs,
#   Fri Pro station relays + upper body. The half stays the main May goal.
# Pro weights: push 202, pull 153 (both with the sled), farmers 2 x 32, bag 30, ball 9.
# ---------------------------------------------------------------------------
def pro_week(w, tue, thu, longrun, squat, push, pull, lunges, monday, relays, kind, long_title="Long Road Run", long_sub="", light=False, friday=None):
    d = week_dates(w)
    tag = " (light)" if light else ""
    wed = ([] if light else [jumps()]) + [
        blk(squat[0], "squat", squat[1], squat[2] + "\n2 min rest.", "", f"{squat[0].lower()} technique"),
        pro_push(*push), pro_pull(*pull), pro_lunges(lunges),
        blk("Trap-Bar Deadlift", "hinge", "2 x 4" if light else "3 x 4", f"{'RPE 6' if light else 'RPE 7-8'}. Push the floor away.\n2 min rest.", "Hip drive for the 153 kg sled pull.", "trap bar deadlift technique"),
        calves(w % 2 == 0)]
    fri = [relay(k, pro=True) for k in relays] + ([pull_light(3)] if light else [pull_fatigue(3)]) + finisher(kind)
    fri_title, fri_sub = "Pro Station Relays + Upper Body" + tag, "Pro weights, short and fast"
    if friday:
        fri_title, fri_sub, fri = friday
    return [
        make_day(d[0], "gym", "Upper Body", "Legs rest after " + ("the time trial" if w == 38 else "the long run"), upper_body_day(*monday[:2], extra=[core(("carry", "plank", "bug")[w % 3])], dips=bool(friday))),
        make_day(d[1], "run", *tue),
        make_day(d[2], "gym", "Pro Sleds + Legs" + tag, "Kraków build - Pro weights", wed),
        make_day(d[3], "run", *thu),
        make_day(d[4], "gym", fri_title, fri_sub, fri),
        rest2(d[5], subtitle="Fresh legs for the time trial" if w == 37 else "Fresh legs for the long run"),
        make_day(d[6], "run", long_title, long_sub, longrun),
    ]

FAST = "The one faster run this week"
def easy_day(km, strides=None):
    return ("Easy Run", "All Zone 2 - road or treadmill", z2_run(km, strides=strides))

def time_trial():
    return [nb("10 km Time Trial", "run", "10 km, as fast as you can hold",
               "Warm-up: 2 km easy, then 3 x 20 s strides.\nKm 1-3: 4:35-4:40/km, HR up to 172.\nKm 4-8: hold it, or speed up if HR is under 175.\nKm 9-10: whatever you have left.\nCool-down: 1.5 km easy.\n"
               "45:30 or faster: about 1:40 for the half is in reach, so your pace runs move to 4:45/km.\n45:31-47:30: sub-1:45 is on.\n47:31-49:45: aim for 1:45-1:50, and run your pace sessions at 5:00-5:10/km.\nSlower than 49:45: aim for 1:50, which is 5:12/km.",
               "You averaged 4:44/km between stations in Birmingham, so don't hold back to 4:45.", km=13.5, hard=10, road=True,
               log=[dur("time", "10 km time"), field("hr", "Avg HR", "bpm", "numeric", "bpm")])]

BENCH, PUSHP = ("Barbell Bench Press", "4 x 6"), ("Push Press", "4 x 5")
# Long run 9 > 10 > 11.5 > 13 > (time trial) > 15.5 > 17.5 > (Kraków) > 13. No step above 15%.
def build_week34(): return pro_week(34, ("Easy Run + Hill Sprints", "Easy, then six short hills", z2_hills(5.5)), easy_day(6), z2_long(10), ("Back Squat", "3 x 5", "RPE 7."),
                                    (4, 177), (4, 128), "3 x 25m", BENCH, ["ski", "bbj"], "a", long_sub="Building back up after Glasgow")
def build_week35(): return pro_week(35, ("Steady Tempo Run", FAST, tempo_steady()), easy_day(7), z2_long(11.5), ("Back Squat", "3 x 5", "RPE 7-8."),
                                    (4, 192), (4, 143), "3 x 25m", PUSHP, ["row", "wallballs"], "b")
def build_week36(): return pro_week(36, ("Half Marathon Pace Run", FAST, hm_pace("2 x 2km", 4, 4)), easy_day(8), z2_long(13, fuel=True), ("Back Squat", "3 x 4", "RPE 7-8."),
                                    (4, 202), (4, 153), "3 x 25m", BENCH, ["bbj", "wallballs", "row"], "a")
def build_week37(): return pro_week(37, easy_day(5.5, "6 x 20 sec"), easy_day(6), time_trial(), ("Back Squat", "2 x 5", "RPE 6-7."),
                                    (2, 202), (2, 153), "2 x 25m", BENCH, ["ski", "farmers"], "b", long_title="10 km Time Trial", long_sub="How fast can the half be? Today tells you", light=True)
def build_week38():
    days = pro_week(38, easy_day(6, "4 x 20 sec"), easy_day(8), z2_long(15.5, finish=3, fuel=True), ("Back Squat", "2 x 4", "RPE 7."),
                    (3, 202), (3, 153), "2 x 25m", BENCH, [], "a", long_sub="Last 3 km at half marathon pace",
                    friday=("PRO HALF SIMULATION - Stations 1-4", "Your one full test at Pro weights - with your partner if you can", pro_half_sim()))
    flexible(days[4], "2027-04-09", "2027-04-28", "your partner")
    return days
def build_week39(): return pro_week(39, ("Half Marathon Pace Run", FAST, hm_pace("3 x 2km", 6, 4)), easy_day(8),
                                    z2_long(17.5, "Your longest run before the half: rehearse the whole morning. Same wake-up, breakfast, shoes and gels. All easy - Kraków is on Saturday.", fuel=True),
                                    ("Front Squat", "2 x 4", "RPE 7."), (3, 202), (3, 153), "3 x 25m", BENCH, ["bbj", "wallballs", "row"], "b", long_sub="Longest run - 3 weeks before the half")

def build_week40():
    d = week_dates(40); p = "your partner"
    who = "\n".join(f"{n.replace('Burpee broad jump', 'Burpees').replace('Sandbag lunges', 'Lunges')}: {turns(k, p, True)}." + (" Foot, look, grip every time." if k == "pull" else "") for k, n, *_ in SPLITS)
    return [
        rest2(d[0], subtitle="Race week"),
        make_day(d[1], "run", "Easy Run + Race-Pace Reminder", "Volume is down, speed stays", race_touch(4, pace="4:40-4:50/km")),
        make_day(d[2], "gym", "Opener: Pro Stations", "Taper into Kraków - crisp, not tiring", [
            ski_race("3 x 200m at race pace"),
            pro_push(2, 202, "Crisp lanes, full rest."), pro_pull(2, 153, "Same routine as race day: foot, look, grip."),
            pro_lunges("2 x 12.5m"), blk("Wall Balls - Pro", "wallball", "2 x 10 with 9 kg", "Smooth reps to the 3 m target. 10 is your race set.", "", "wall ball technique"),
            bbj("2 x 10m", "Rhythm only, full rest."), blk("Bench Press", "press", "2 x 4", "Light and quick.", ""), blk("Hammer Curl", "curl", "2 x 12", "Light.", "")]),
        make_day(d[3], "run", "Easy + Strides", "", z2_run(3.5, strides="4 x 20 sec")),
        rest2(d[4], "Rest", "Fuel-up day - see the Fuel tab", "Full rest. Carbs step up today."),
        make_day(d[5], "race", "RACE DAY - HYROX Kraków", "Men's Pro Doubles - wave between 19:10 and 20:30 (provisional)", [
            nb("HYROX Race 5 - Kraków", "run", "Clean Pro lanes, no penalties",
               "Evening race: eat as usual through the day - timings are on the Fuel tab.\nRun 1: HR 172 or below.\nRuns: 4:40-4:50/km, HR 175-180. Save something for the lunges and wall balls.\n"
               f"{who}\nThe half is 15 days away: race hard, but don't push through anything that feels like a strain.",
               "First time in Pro. Start steadier than you want to.", log=LOG_RACE_SPLITS)]),
        rest2(d[6], "Recovery", "The day after Kraków", "Easy walk only, no running. Log your race splits on Saturday's page."),
    ]

def build_week41():
    d = week_dates(41)
    return [
        rest2(d[0], "Recovery", "Two days after Kraków"),
        make_day(d[1], "run", "Easy Run", "Only if stairs feel normal", z2_run(4, "Very easy, HR under 145. Walk instead if your legs are still heavy.")),
        make_day(d[2], "gym", "Upper Body + Light Legs", "No sleds - legs are still recovering", [blk("Front Squat", "squat", "2 x 4", "RPE 6.", "", "front squat technique")]
                 + upper_body_day("Barbell Bench Press", "3 x 6", [calves(True, 2)], pull="3 x 6")),
        make_day(d[3], "run", "Half Marathon Pace Run", "Find race rhythm again", hm_pace("3 km steady", 3, 3, "none - run it in one go")),
        make_day(d[4], "gym", "Upper Body Top-Up", "30 minutes, no legs", finisher("b") + [core("plank")]),
        rest2(d[5], subtitle="Fresh legs for the long run"),
        make_day(d[6], "run", "Long Road Run", "Last longer run - 7 days out", z2_long(13, fuel=True)),
    ]

def build_week42():
    d = week_dates(42)
    return [
        rest2(d[0], subtitle="Race week"),
        make_day(d[1], "run", "Race-Pace Reminder", "Short", hm_pace("2 km steady", 2, 3, "none - run it in one go")),
        make_day(d[2], "gym", "Opener: Full Body", "Light activation only - last gym session", [
            blk("Front Squat", "squat", "2 x 3", "Light.", ""), blk("Bench Press", "press", "2 x 4", "Light.", ""),
            blk("Weighted Pull-up", "pullup", "2 x 5", "Bodyweight or light.", ""), blk("Lateral Raise", "raise", "2 x 15", "Light.", ""), blk("Hammer Curl", "curl", "2 x 12", "Light.", "")]),
        make_day(d[3], "run", "Easy Road Run + Strides", "", z2_run(4, ROAD, road=True, strides="4 x 20 sec")),
        rest2(d[4], "Rest", "Fuel-up starts - see the Fuel tab", "Full rest. Carbs step up today."),
        make_day(d[5], "run", "Pre-Race Shakeout", "Fuel-up day", [
            nb("Easy Jog", "run", "10-15 min", "Very easy + 2-3 strides. Biggest carb meal at lunch.", "Lay out kit, number and gels tonight.", km=2, log=LOG_RUN)]),
        make_day(d[6], "race", "RACE DAY - Great Manchester Half", "A-race - your first half marathon", [
            nb("Great Manchester Half Marathon", "run", "21.1 km, sub-1:45",
               "Goal: sub-1:45, which is 4:58/km.\nKm 1-3: 5:00/km. Let people go.\nKm 4-19: 4:55-4:58/km. HR 165-172 to km 15, then up to 178.\nKm 20-21: whatever you have left.\nCheckpoints, at the latest: 5 km in 24:55, 10 km in 49:45, 15 km in 1:14:35, 20 km in 1:39:25. Trust the km markers over your watch.\nGels: at 25, 50 and 75 min, with water.\nQuicker time trial than 45:30? Start at 4:50/km and build from km 5.\nBackup goals: 1:50 is 5:12/km. Finishing strong is still a win.",
               "The first 5 km should feel too easy.", log=None)]),
    ]

def build_week43():
    d = week_dates(43)
    return [
        rest2(d[0], "Recovery", "The day after the half", "Easy walk, eat well. Log your time on Sunday's page."),
        rest2(d[1], "Easy Walk", "", "20-30 min walk + the off-day mobility routine."),
        rest2(d[2]),
        make_day(d[3], "gym", "Upper Body", "Legs still off", upper_body_day("Barbell Bench Press", "3 x 6", pull="3 x 6")),
        make_day(d[4], "run", "Easy Run", "Only if stairs feel normal", z2_run(4, "Very easy, HR under 145.")),
        rest2(d[5]),
        rest2(d[6], "Season Debrief", "All done", "Compare all your races in the Targets tab, then decide what's next."),
    ]

# ---------------------------------------------------------------------------
# Assemble
# ---------------------------------------------------------------------------

PHASES = [
    {"id": "p1", "name": "Foundation & Compromised Station Repatterning", "weeks": [1,2,3,4]},
    {"id": "p2", "name": "Threshold & Strength-Endurance Build", "weeks": [5,6,7,8]},
    {"id": "p3", "name": "Race-Pace Specificity & Peak Load", "weeks": [9,10,11]},
    {"id": "p4", "name": "Taper & Sharpen", "weeks": [12]},
    {"id": "race1", "name": "Race Week — Race 1 (Cardiff-style benchmark: 1:22:32)", "weeks": [13]},
    {"id": "p5", "name": "Active Recovery", "weeks": [14]},
    {"id": "p6", "name": "Re-Introduction", "weeks": [15]},
    {"id": "p7", "name": "Sharpening I", "weeks": [16]},
    {"id": "p8", "name": "Sharpening II / Mini-Peak", "weeks": [17]},
    {"id": "race2", "name": "Taper & Race 2 - London", "weeks": [18]},
    {"id": "m1", "name": "Manchester Block - Recovery", "weeks": [19]},
    {"id": "m2", "name": "Manchester Block - Build", "weeks": [20, 21, 22]},
    {"id": "m3", "name": "Manchester Block - Peak & Sharpen", "weeks": [23, 24]},
    {"id": "race3", "name": "Taper & Race 3 - Manchester", "weeks": [25]},
    {"id": "g1", "name": "Glasgow Block - Recovery", "weeks": [26]},
    {"id": "g2", "name": "Glasgow Block - Build", "weeks": [27, 28, 29]},
    {"id": "metrix1", "name": "METRIX Week", "weeks": [30]},
    {"id": "g3", "name": "Glasgow Block - Sharpen", "weeks": [31]},
    {"id": "race4", "name": "Taper & Race 4 - Glasgow", "weeks": [32]},
    {"id": "h0", "name": "Recovery & Reset", "weeks": [33]},
    {"id": "h1", "name": "Half Marathon + Pro Build", "weeks": [34, 35, 36, 37]},
    {"id": "h2", "name": "Half Marathon + Pro Peak", "weeks": [38, 39]},
    {"id": "race5", "name": "Taper & Race 5 - Kraków", "weeks": [40]},
    {"id": "h3", "name": "Half Marathon - Taper & Race", "weeks": [41, 42]},
    {"id": "off", "name": "Season Recovery", "weeks": [43]},
]

def phase_for_week(w):
    for p in PHASES:
        if w in p["weeks"]:
            return p["name"]
    return ""

weeks_out = []
builders = {1: build_week1, 12: build_week12, 13: build_week13, 14: build_week14,
            15: build_week15, 16: build_week16, 17: build_week17, 18: build_week18}
for _w in range(19, 44):
    builders[_w] = globals()[f"build_week{_w}"]

for w in range(1, 44):
    if w in builders:
        days = builders[w]()
    elif w in (2,3,4):
        days = build_phase1_week(w)
    elif w in (5,6,7,8):
        days = build_phase2_week(w)
    elif w in (9,10,11):
        days = build_phase3_week(w)
    else:
        raise RuntimeError(f"no builder for week {w}")

    for day in days:
        if day["sessionType"] == "gym":
            cat = gym_intensity_category(w, day)
            day["blocks"] = [warmup_block(cat)] + day["blocks"] + [cooldown_block(cat)]

    attach_logging(days)

    dates = week_dates(w)
    target = None
    if w >= 21:
        bl = [b for day in days if day["sessionType"] != "race" for b in day["blocks"] if b.get("km")]
        km, hard = sum(b["km"] for b in bl), sum(b["hardKm"] for b in bl)
        easy_min = (km - hard) * EASY_SEC / 60
        titles = " ".join(day["title"] for day in days)
        target = {"km": round(km, 1), "hardKm": round(hard, 1), "longKm": max(b["km"] for b in bl if b["name"] != "Threshold Intervals"),
                  "easyPct": round((km - hard) / km * 100), "z2Min": int(easy_min * 0.9 // 5 * 5),  # 90% of the easy minutes actually planned, so always reachable
                  "tag": "race" if any(day["sessionType"] == "race" for day in days) else ("sim" if "FULL SIM" in titles else "test" if "Time Trial" in titles else "")}
        for day in days:      # float noise
            for b in day["blocks"]:
                for k in ("km", "hardKm"):
                    if k in b:
                        b[k] = round(b[k], 1)

    weeks_out.append({
        "weekNum": w,
        "phase": phase_for_week(w),
        "dateRange": f"{dates[0].strftime('%b %-d')} - {dates[6].strftime('%b %-d')}",
        **({"runTarget": target} if target else {}),
        "days": days,
    })

# ---------------------------------------------------------------------------
# Freeze check: every day up to FROZEN_THROUGH has a fingerprint in plan_lock.json.
# If a change here would alter one of them, nothing is written.
# To move the freeze forward: change FROZEN_THROUGH, then run with --extend-lock.
# ---------------------------------------------------------------------------
LOCK_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "plan_lock.json")

def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=True).encode()).hexdigest()[:16]

def freeze_check():
    limit = FROZEN_THROUGH.isoformat()
    now = {day["date"]: fingerprint(day) for w in weeks_out for day in w["days"] if day["date"] <= limit}
    with open(LOCK_FILE) as f:
        lock = json.load(f)
    changed = [d for d, h in lock.items() if now.get(d) != h]
    if changed:
        sys.exit(f"STOPPED - nothing was written. These past days would change: {', '.join(changed)}")
    new = {d: h for d, h in now.items() if d not in lock}
    if new and "--extend-lock" not in sys.argv:
        sys.exit(f"STOPPED - {len(new)} days up to {limit} aren't in plan_lock.json yet. Run again with --extend-lock to add them.")
    if new:
        with open(LOCK_FILE, "w") as f:
            json.dump({**lock, **new}, f, indent=0)
    print(f"Freeze check passed: {len(now)} days up to {limit} are unchanged.")

freeze_check()

PROGRAM = {
    "startDate": PROGRAM_START.isoformat(),
    "race1": RACE1.isoformat(),
    "race2": RACE2.isoformat(),
    "races": RACES,
    "results": RESULTS,
    "share": SHARE,
    "athlete": ATHLETE,
    "phases": PHASES,
    "frozenThrough": FROZEN_THROUGH.isoformat(),
    "weeks": weeks_out,
}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "js", "program-data.js"), "w") as f:
    f.write("// Auto-generated by generate_program.py — edit that file and regenerate,\n")
    f.write("// or hand-edit the day objects below directly; both are plain data.\n")
    f.write("const PROGRAM = ")
    f.write(json.dumps(PROGRAM, indent=2))
    f.write(";\n")
    # keep the same version stamp as the rest of the app (see stamp.py)
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sw.js")) as sw:
        build = sw.read().split("const BUILD = '")[1].split("'")[0]
    f.write(f"\n(window.HYROX_FILES = window.HYROX_FILES || {{}})['program-data'] = '{build}'; /* end hyrox {build} */\n")

print(f"Generated {len(weeks_out)} weeks, {sum(len(w['days']) for w in weeks_out)} days.")
