#!/bin/bash
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null; openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
mkdir /tmp/new; cp -r manifest.xml monkey.jungle source resources /tmp/new; sed -i 's/DEMO = false/DEMO = true/' /tmp/new/source/RobotView.mc
cp -r /tmp/new /tmp/noaa; sed -i 's/setAntiAlias(true)/setAntiAlias(false)/' /tmp/noaa/source/RobotView.mc
cp -r bench/old /tmp/old
export DISPLAY=:1; Xvfb :1 -screen 0 1280x1024x24 & sleep 2
for v in old new noaa; do
  monkeyc -f /tmp/$v/monkey.jungle -d venu445mm -o /tmp/$v.prg -y /tmp/k.der 2>&1 | grep -E "ERROR|SUCC"
  simulator >/dev/null 2>&1 & sleep 8
  echo "== $v"; timeout 32 monkeydo /tmp/$v.prg venu445mm | grep "ms per"
  pkill -f simulator; sleep 2
done
