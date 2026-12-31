#!/bin/bash
O=/w/out
apt-get update -qq >/dev/null 2>&1; apt-get install -y -qq imagemagick xdotool binutils ffmpeg >/dev/null 2>&1
cat /connectiq/samples/AnimationWatchFace/resources/animations/background-monkey.mmm; cat /connectiq/samples/AnimationWatchFace/resources/*.xml /connectiq/samples/AnimationWatchFace/resources/*/*.xml | head -60; cat /connectiq/samples/AnimationWatchFace/source/*.mc
ls -l /connectiq/samples/AnimationWatchFace/resources/animations
ffmpeg -v error -f lavfi -i testsrc=size=454x454:rate=15:duration=1 -pix_fmt yuv420p /tmp/t.y4m
export DISPLAY=:1; Xvfb :1 -screen 0 1400x1000x24 & sleep 2
strings -n 6 /connectiq/bin/monkeymotion | grep -iE "\-\-|usage|quality|y4m|yuv4|\.mmm|venu4|device|convert|command" | head -120
timeout 40 monkeymotion /tmp/t.y4m >/tmp/mm.txt 2>&1 & sleep 6
import -window root $O/g1.png; xdotool search --name "" getwindowname %@ 2>/dev/null | sort -u | head
xdotool key Tab; sleep 1; import -window root $O/g2.png
