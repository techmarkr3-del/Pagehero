#!/usr/bin/env bash
# Renders video/page-hero-explainer.mp4. Needs ffmpeg, Python with numpy, and Playwright with Chromium.
# Reuse earlier frames: FROM=<firstFrame> ./build.sh <same workDir>
set -euo pipefail
cd "$(dirname "$0")"; T="${1:-$(mktemp -d)}"
python3 music.py "$T" & node render.cjs frames "$T/frames" 4 "${FROM:-0}" & wait %1; wait %2
# Voice starts at 0.5 s; the music dips under it and comes back up at the end.
ffmpeg -y -loglevel error -i assets/voiceover.mp3 -i "$T/music.wav" -i "$T/fx.wav" -filter_complex \
"[0]adelay=500,aresample=44100,highpass=f=70,loudnorm=I=-16:TP=-2:LRA=7,aresample=44100,apad=whole_dur=45.5,pan=stereo|c0=c0|c1=c0,asplit[v][k];\
[1]volume=-9.5dB[m];[m][k]sidechaincompress=threshold=0.05:ratio=1.8:attack=40:release=260[d];[2]volume=-12dB[x];\
[v][d][x]amix=3:normalize=0,atrim=0:45.5,alimiter=limit=0.84:level=0[o]" -map '[o]' -ar 48000 "$T/mix.wav"
enc() { ffmpeg -y -loglevel error -framerate 30 -i "$T/frames/%05d.jpg" -i "$T/mix.wav" -vf "scale=$1:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset medium -crf "$2" \
 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -movflags +faststart -t 45.5 "$3"; }
enc 1920:1080 18 page-hero-explainer.mp4
[ -z "${UHD:-}" ] || enc 3840:2160 20 "$UHD"   # UHD=<file> also writes a 4K copy
