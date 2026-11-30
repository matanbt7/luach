import datetime as dt, json, subprocess
from zoneinfo import ZoneInfo
from astral import LocationInfo
from astral.sun import sun
tz = ZoneInfo("Asia/Jerusalem")
loc = LocationInfo("Jerusalem", "IL", "Asia/Jerusalem", 31.778, 35.2354)
for d in [dt.date(2027,1,15), dt.date(2027,3,20), dt.date(2027,5,31), dt.date(2027,9,1), dt.date(2027,12,21)]:
    s = sun(loc.observer, date=d, tzinfo=tz)
    print(d, "sunrise", s["sunrise"].strftime("%H:%M:%S"), "sunset", s["sunset"].strftime("%H:%M:%S"), "noon", s["noon"].strftime("%H:%M:%S"))
