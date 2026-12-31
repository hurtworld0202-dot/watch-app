#!/bin/bash
# Runs inside the Connect IQ image. The key here is a throwaway one, for the simulator only.
O=/w/out
ls /root/.Garmin/ConnectIQ/Devices | grep -i venu4
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null
openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
for d in venu445mm venu441mm; do
  echo "== compile $d"
  monkeyc -f monkey.jungle -d $d -o /tmp/$d.prg -y /tmp/k.der -w && ls -l /tmp/$d.prg
done
[ -f /tmp/venu445mm.prg ] || exit 1
apt-get update -qq >/dev/null 2>&1; apt-get install -y -qq imagemagick >/dev/null 2>&1
export DISPLAY=:1
Xvfb :1 -screen 0 1280x1024x24 & sleep 2
simulator > /tmp/sim.txt 2>&1 & sleep 8
echo "== run"
timeout 60 monkeydo /tmp/venu445mm.prg venu445mm > $O/run.txt 2>&1 &
sleep 6
for i in $(seq 1 14); do import -window root $O/s$(printf %02d $i).png; sleep 1.2; done
sleep 1; cat $O/run.txt; tail -5 /tmp/sim.txt
