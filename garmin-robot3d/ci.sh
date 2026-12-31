#!/bin/bash
O=/w/out
ls /connectiq/bin; ls /connectiq/samples 2>/dev/null
echo "== mm"; which monkeymotion; file /connectiq/bin/monkeymotion*; head -c 600 /connectiq/bin/monkeymotion | strings | head -20
ldd /connectiq/bin/monkeymotion 2>/dev/null | grep "not found"
export DISPLAY=:1; Xvfb :1 & sleep 2
timeout 15 monkeymotion --help 2>&1 | head -60
strings -n 5 /connectiq/bin/monkeymotion 2>/dev/null | grep -iE "^--|usage|quality|y4m|\.mmm|command" | head -60
ls /connectiq/samples/MonkeyMotion* 2>/dev/null
find / -name "*.mm" -not -path "/proc/*" 2>/dev/null | head; find / -name "*.mmm" -not -path "/proc/*" 2>/dev/null | head
grep -rhoE '"(monkeyMotion|animation|mm)[^,]*' /root/.Garmin/ConnectIQ/Devices/venu445mm/*.json | head
python3 - 2>/dev/null; cat /root/.Garmin/ConnectIQ/Devices/venu445mm/compiler.json | head -c 3000
