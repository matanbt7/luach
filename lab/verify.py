"""Cross-check hebcal output (verify/*.csv) against independent implementations:
pyluach (Python), convertdate (Python) and a from-scratch molad calculation."""
import json
from pyluach import dates, parshios
from convertdate import hebrew as cd_hebrew

ok = True


def report(name, total, bad):
    global ok
    status = "OK " if not bad else "FAIL"
    if bad:
        ok = False
    print(f"[{status}] {name}: {total} checked, {len(bad)} mismatches")
    for b in bad[:10]:
        print("      ", b)


def months_in_year(y):
    return 13 if (7 * y + 1) % 19 < 7 else 12


# ---------- 1. Gregorian -> Hebrew dates ----------
bad, total = [], 0
for line in open("verify/dates.csv", encoding="utf-8"):
    g, hy, htm, hd, _name = line.strip().split(",", 4)
    y, m, d = map(int, g.split("-"))
    hy, htm, hd = int(hy), int(htm), int(hd)
    total += 1
    # pyluach (Nisan-based months)
    p = dates.GregorianDate(y, m, d).to_heb()
    pm = p.month
    p_tm = pm - 6 if pm >= 7 else pm + months_in_year(p.year) - 6
    # convertdate (Nisan-based months as well)
    cy, cm, cdd = cd_hebrew.from_gregorian(y, m, d)
    c_tm = cm - 6 if cm >= 7 else cm + months_in_year(cy) - 6
    if (p.year, p_tm, p.day) != (hy, htm, hd) or (cy, c_tm, cdd) != (hy, htm, hd):
        bad.append((g, (hy, htm, hd), (p.year, p_tm, p.day), (cy, c_tm, cdd)))
report("Hebrew date conversion 1900-2150 (hebcal vs pyluach vs convertdate)", total, bad)

# ---------- 2. Parsha hashavua ----------
hebcal_names = json.load(open("verify/parshiot.json", encoding="utf-8"))
for il, fn in ((True, "verify/parsha-il.csv"), (False, "verify/parsha-dia.csv")):
    bad, total = [], 0
    for line in open(fn, encoding="utf-8"):
        g, name = line.strip().split(",", 1)
        y, m, d = map(int, g.split("-"))
        total += 1
        pl = parshios.getparsha(dates.GregorianDate(y, m, d), israel=il)
        if pl is None:
            pl_s = "CHAG"
        else:
            pl_s = "-".join(hebcal_names[i] for i in pl)
        if pl_s != name:
            bad.append((g, name, pl_s))
    report(f"Parsha every Shabbat 5660-5910 {'Israel' if il else 'Diaspora'} (hebcal vs pyluach)", total, bad)

# ---------- 3. Molad from first principles ----------
# Molad BaHaRaD (Tishrei year 1): day 2, 5 hours, 204 chalakim, hours counted from 18:00.
# t=0 is Saturday 18:00 (start of day 1). 1 hour = 1080 chalakim, day = 25920.
MONTH = 29 * 25920 + 12 * 1080 + 793
BHRD = 1 * 25920 + 5 * 1080 + 204
bad, total = [], 0
for line in open("verify/molad.csv", encoding="utf-8"):
    y, m, dow, hour, minutes, chalakim = map(int, line.strip().split(","))
    total += 1
    n = months_in_year(y)
    tidx = m - 7 if m >= 7 else m + n - 7  # 0 = Tishrei
    months_before = (235 * (y - 1) + 1) // 19 + tidx
    parts = BHRD + months_before * MONTH
    day = parts // 25920
    rem = parts % 25920
    h6 = rem // 1080          # hours since 18:00 of previous civil day
    ch = rem % 1080
    civil_hour = (h6 + 18) % 24
    civil_dow = day % 7 if h6 >= 6 else (day - 1) % 7  # 0=Sunday
    exp = (civil_dow, civil_hour, ch // 18, ch % 18)
    if exp != (dow, hour, minutes, chalakim):
        bad.append(((y, m), "hebcal", (dow, hour, minutes, chalakim), "calc", exp))
report("Molad 5700-5900 (hebcal vs first-principles BaHaRaD)", total, bad)

# ---------- 4. Fast days & main festivals ----------
FASTS = {"Tzom Gedaliah": "Tzom Gedalia", "Asara B'Teves": "Asara B'Tevet", "10 of Teves": "Asara B'Tevet", "Taanis Esther": "Ta'anit Esther",
         "17 of Tamuz": "Tzom Tammuz", "9 of Av": "Tish'a B'Av", "Yom Kippur": "Yom Kippur"}
for il, fn in ((True, "verify/holidays-il.csv"), (False, "verify/holidays-dia.csv")):
    hc = {}
    for line in open(fn, encoding="utf-8"):
        g, desc = line.strip().split(",", 1)
        hc.setdefault(g, set()).add(desc)
    bad, total = [], 0
    gd = dates.GregorianDate(1939, 9, 14)
    end = dates.GregorianDate(2140, 9, 1)
    while gd < end:
        h = gd.to_heb()
        f = h.fast_day()
        key = f"{gd.year}-{gd.month}-{gd.day}"
        evs = hc.get(key, set())
        if f:
            total += 1
            want = FASTS.get(f, f)
            if not any(e.startswith(want) for e in evs):
                bad.append((key, f, sorted(evs)))
        fest = h.festival(israel=il, include_working_days=False)
        if fest in ("Pesach", "Shavuos", "Rosh Hashana", "Succos", "Shmini Atzeres", "Simchas Torah"):
            total += 1
            stems = {"Pesach": "Pesach", "Shavuos": "Shavuot", "Rosh Hashana": "Rosh Hashana", "Succos": "Sukkot",
                     "Shmini Atzeres": "Shmini Atzeret", "Simchas Torah": "Simchat Torah"}
            if not any(stems[fest] in e for e in evs):
                bad.append((key, fest, sorted(evs)))
        gd = gd + 1
    report(f"Fasts + Yom Tov days 5700-5900 {'Israel' if il else 'Diaspora'} (hebcal vs pyluach)", total, bad)

print("\nALL CHECKS PASSED" if ok else "\nSOME CHECKS FAILED")
