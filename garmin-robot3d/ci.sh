#!/bin/bash
# Turns the clips into Garmin animations, compiles the face and films it in the simulator.
O=/w/out
apt-get update -qq >/dev/null 2>&1; apt-get install -y -qq imagemagick xdotool ffmpeg >/dev/null 2>&1
export DISPLAY=:1; Xvfb :1 -screen 0 1400x1000x24 & sleep 2
D=/root/.Garmin/ConnectIQ/Devices; mkdir /tmp/other; for x in $D/*; do case $x in *venu445mm) ;; *) mv $x /tmp/other/;; esac; done
mkdir -p resources/mm
at(){ xdotool mousemove $1 $2 click 1; sleep .4; }
put(){ at $1 $2; xdotool key ctrl+a; xdotool type --delay 8 "$3"; sleep .4; }
for f in clips/*.mp4; do
  n=$(basename $f .mp4); ffmpeg -v error -y -i $f -pix_fmt yuv420p /tmp/$n.y4m
  timeout 170 monkeymotion >/dev/null 2>&1 & sleep 4
  put 360 80 /tmp/$n.y4m; put 360 119 $PWD/resources/mm; put 400 158 $n
  at 400 197; sleep .5; xdotool key Down Return; sleep .4; at 141 269; import -window root $O/g_$n.png; at 642 673
  for i in $(seq 1 70); do sleep 2; [ -s resources/mm/$n.mmm ] && break; done
  sleep 2; import -window root $O/h_$n.png; pkill monkeymotion; sleep 1
done
ls -l resources/mm; cat resources/mm/*.mmm | head -20
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null; openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
K=/tmp/k.der; [ -s k.der ] && K=$PWD/k.der && echo 'signed with the permanent key'
monkeyc -e -r -f monkey.jungle -o $O/robot.iq -y $K 2>&1 | grep -v "Cannot determine"; ls -l $O/robot.iq
cp -r . /tmp/demo; rm -f /tmp/demo/k.der; sed -i 's/DEMO = false/DEMO = true/; s/_demo = 0/_demo = 4/' /tmp/demo/source/Face.mc
monkeyc -f /tmp/demo/monkey.jungle -d venu445mm -o /tmp/demo.prg -y /tmp/k.der | grep -v "Cannot determine"; ls -l /tmp/demo.prg
simulator > /tmp/sim.txt 2>&1 & sleep 8
timeout 90 monkeydo /tmp/demo.prg venu445mm > $O/run.txt 2>&1 &
sleep 5
for i in $(seq 1 56); do import -window root $O/s$(printf %02d $i).png; sleep .5; done
cat $O/run.txt
