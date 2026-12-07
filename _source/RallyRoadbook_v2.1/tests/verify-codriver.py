"""Executable contract for v2.1 design. Inputs are synthetic matched positions, never GPS."""
from pathlib import Path
import json
import math

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data/pacenotes-demo.json").read_text())
SCHEMA = json.loads((ROOT / "data/pacenotes-demo.schema.json").read_text())
POLICY = DATA["policy"]
AB, BA, CIRCUIT = DATA["profiles"]


def validate(data):
    assert data["source"] == "demo" and not data["productionEligible"]
    ids = set()
    for p in data["profiles"]:
        assert p["id"] not in ids and p["approval"] == "demo_only" and not p["liveEligible"]
        ids.add(p["id"])
        notes = p["notes"]
        assert len({n["featureId"] for n in notes}) == len(notes)
        last_end = 0
        for i, n in enumerate(notes):
            assert last_end <= n["startM"] < n["endM"] <= p["geometryLengthM"]
            last_end = n["endM"]
            if n["chainNext"]:
                nxt = notes[i + 1]
                assert nxt["featureId"] == n["chainNext"]
                assert 0 <= nxt["startM"] - n["endM"] <= POLICY["maxChainGapM"]
            assert bool(n["spokenKo"]) and bool(n["shortKo"])
            assert (n["cornerNo"] is None) == (p["surfaceMode"] == "winding")
    assert {p["id"] for p in data["profiles"]} == {
        "demo-misiryeong-ab", "demo-misiryeong-ba", "demo-inje-full-forward"
    }


def allowed(profile, source):
    # No fixture can leave the design's demo provider, even if another flag is changed.
    return source == "demo" and DATA["source"] == "demo" and profile["approval"] == "demo_only"


def lead(speed, setting):
    return min(POLICY["maxLeadM"], max(POLICY["minLeadM"], speed * POLICY["leadSeconds"][setting]))


class Session:
    """Tiny reference oracle. A native adapter supplies trust and loop-proof events."""
    def __init__(self, profile=AB):
        self.profile = profile
        self.pass_id = 0
        self.processed = set()
        self.qualified = set()
        self.good = 0
        self.time = None
        self.chainage = None
        self.active_cue = None

    def key(self, note):
        return self.pass_id, note["featureId"]

    def interrupt(self):
        self.good = 0
        self.time = None
        self.chainage = None
        self.qualified.clear()
        self.active_cue = None

    def wrap(self, proof, *, end_fraction=.96, next_fraction=.02, ordered_cycle=True,
             on_course=True, direction_ok=True, continuous=True, crossed_boundary=True):
        """Inputs are synthetic matcher evidence; no timing-gate or completed timed-lap input."""
        if (self.profile["surfaceMode"] != "circuit" or proof != self.pass_id + 1
                or not (.9 <= end_fraction <= 1 and 0 <= next_fraction <= .1)
                or not all((ordered_cycle, on_course, direction_ok, continuous, crossed_boundary))):
            return False
        self.pass_id = proof
        self.interrupt()
        return True

    def observe(self, x, t, speed=10, trust=True, age=0, accuracy=5,
                mode="voice", voice_available=True, setting="normal", fault=False):
        if (not trust or age < 0 or age > POLICY["maxSampleAgeS"]
                or accuracy < 0 or accuracy > POLICY["maxHorizontalAccuracyM"]
                or not all(math.isfinite(y) for y in (x, t, age, accuracy, speed))
                or speed < 0 or x < 0 or x > self.profile["geometryLengthM"]):
            self.interrupt()
            return None, ()
        if self.time is not None:
            if t <= self.time:
                return None, ()
            if t - self.time > POLICY["maxSampleAgeS"] or x < self.chainage - 5:
                self.interrupt()
        self.good += 1
        self.time, self.chainage = t, x
        notes = self.profile["notes"]
        threshold = lead(speed, setting)
        for n in notes:
            k = self.key(n)
            if n["startM"] - x > threshold:
                self.qualified.add(k)
            if x >= n["startM"]:
                self.processed.add(k)
        if self.good < POLICY["freshSamples"] or mode == "off":
            return None, ()
        visible = next((n for n in notes if x < n["startM"]), None)
        if not visible:
            return None, ()
        k = self.key(visible)
        remaining = visible["startM"] - x
        if remaining > threshold:
            return visible, ()
        if k in self.processed:
            return visible, ()
        self.processed.add(k)  # includes in-window reacquisition, mute, cancellation and lateness
        if (k not in self.qualified or speed < POLICY["minMovingMps"]
                or remaining / speed < POLICY["minSpokenTimeS"] or mode != "voice"
                or not voice_available or fault):
            return visible, ()
        played = [visible]
        if visible["chainNext"]:
            nxt = next(n for n in notes if n["featureId"] == visible["chainNext"])
            if self.key(nxt) not in self.processed:
                played.append(nxt)
                self.processed.add(self.key(nxt))
        self.active_cue = tuple(n["featureId"] for n in played)
        return visible, self.active_cue


def normal(session, target=400):
    session.observe(target - 90, 0)
    session.observe(target - 75, 1)
    return session.observe(target - 60, 2)


def main():
    validate(DATA)
    # Runtime schema is local. Core acceptance also runs with Python's standard library only.
    try:
        import jsonschema
    except ImportError:
        extras = "schema validator unavailable; core structural checks passed"
    else:
        jsonschema.Draft202012Validator.check_schema(SCHEMA)
        jsonschema.Draft202012Validator(SCHEMA).validate(DATA)
        extras = "JSON Schema draft 2020-12 passed"

    tests = {}
    def check(name, result):
        assert result, name
        tests[name] = True

    check("demo_only", all(allowed(p, "demo") and not allowed(p, "device") and
                           not allowed(p, "replay") for p in DATA["profiles"]))
    right_left = {"left":"right", "right":"left", "straight":"straight"}
    check("reverse_intervals", all((b["startM"], b["endM"]) ==
          (1000-a["endM"], 1000-a["startM"]) for a,b in zip(reversed(AB["notes"]), BA["notes"])))
    check("reverse_semantics", all(a["featureId"] == b["featureId"] and
          b["turn"] == right_left[a["turn"]] for a,b in zip(reversed(AB["notes"]), BA["notes"])))
    check("reverse_link", BA["notes"][0]["chainNext"] == "bend-01" and BA["notes"][1]["chainNext"] is None)
    check("lead_limits", [lead(0,"late"),lead(10,"late"),lead(10,"normal"),lead(10,"early"),
                         lead(50,"early")] == [40,40,60,90,180])
    fresh = Session()
    check("two_fixes", fresh.observe(300,0) == (None,()) and fresh.observe(310,1)[0]["featureId"]=="bend-01")
    s=Session()
    vis, audio=normal(s)
    check("threshold_inc_arrow_identity", vis["featureId"]==audio[0] and vis["turn"]=="right")
    check("chain_once", audio==("bend-01","bend-02") and s.observe(350,3)[1]==())
    check("second_visual_without_revoice", s.observe(450,4)[0]["featureId"]=="bend-02" and s.observe(460,5)[1]==())
    rev=Session(BA)
    check("reverse_audio", normal(rev,460)[1]==("bend-02","bend-01"))
    for name,kwargs in (("gps_loss",{"trust":False}),("stale_fix",{"age":4}),("poor_accuracy",{"accuracy":22})):
        s=Session();s.observe(300,0);s.observe(310,1)
        check(name,s.observe(320,2,**kwargs)==(None,()) and s.good==0)
        s.observe(344,3);v,a=s.observe(350,4)
        check(name+"_no_late_replay",v["featureId"]=="bend-01" and not a)
    s=Session()
    s.observe(300,0)
    check("timestamp_dup",s.observe(340,0)==(None,()) and s.good==1)
    s.observe(330,1);s.observe(370,2,trust=False);s.observe(441,8);v,a=s.observe(446,9)
    check("only_future_after_gap",v["featureId"]=="bend-02" and not a and s.observe(450,10)[1]==("bend-02",))
    s.interrupt();s.observe(384,12);_,a=s.observe(390,13)
    check("restart_dedup_ledger",not a and s.processed >= {(0,"bend-01"),(0,"bend-02")})
    s=Session();s.observe(290,0);s.observe(310,1);v,a=s.observe(390,2)
    check("too_late",v["featureId"]=="bend-01" and not a)
    s=Session();s.observe(300,0);s.observe(315,1);v,a=s.observe(340,2,mode="visual")
    check("mute_retains_card",v["featureId"]=="bend-01" and not a and not s.observe(345,3)[1])
    s=Session();s.observe(300,0);s.observe(315,1);v,a=s.observe(340,2,voice_available=False)
    check("no_offline_voice",v["featureId"]=="bend-01" and not a and not s.observe(345,3)[1])
    s=Session();s.observe(300,0);s.observe(315,1);v,a=s.observe(340,2,fault=True)
    check("audio_focus_interruption",v["featureId"]=="bend-01" and not a and not s.observe(345,3)[1])
    s=Session();s.observe(300,0);s.observe(315,1);s.interrupt();s.observe(340,3);v,a=s.observe(345,4)
    check("resume_inside_window",not a and v["turn"]=="right")
    s=Session();s.observe(300,0);s.observe(312,1);v,a=s.observe(360,2,speed=1)
    check("stopped_low_speed",not a and v["turn"]=="right")
    s=Session(CIRCUIT);_,a=normal(s,480);check("circuit_number",a==("corner-03",) and s.profile["notes"][0]["cornerNo"]==3)
    check("no_timer_wrap",not s.wrap(0) and not s.wrap(3))
    for reason, invalid in (("pit",{"on_course":False}),("lap_jump",{"ordered_cycle":False}),
            ("stale_wrap",{"continuous":False}),("reverse_wrap",{"direction_ok":False}),
            ("jitter_wrap",{"end_fraction":.55}),("no_boundary",{"crossed_boundary":False})):
        check(reason,not s.wrap(1,**invalid) and s.pass_id==0)
    check("new_pass_once",s.wrap(1) and not s.wrap(1) and normal(s,480)[1]==("corner-03",))
    check("road_no_wrap",not Session().wrap(1))
    s=Session();s.observe(300,0);s.observe(350,1,mode="off");s.interrupt();s.observe(350,2);v,a=s.observe(355,3)
    check("enable_inside_window",v["turn"]=="right" and not a)
    print(f"OK: {len(tests)} codriver contract checks; 3 synthetic profiles, 0 live profiles. {extras}.")

if __name__ == "__main__":
    main()
