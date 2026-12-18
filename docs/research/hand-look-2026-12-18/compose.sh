#!/bin/bash
# "기준 | 렌더" 비교 한 장(YEO-2711). 두 쪽을 같은 크기(각 700×1000)로 잘라 붙인다.
# compose.sh <기준 그림> <기준 자르기 w:h:x:y> <렌더 png> <렌더 자르기 w:h:x:y> <출력 jpg>
# 자르기 비율은 7:10으로 맞춘다(늘어나지 않게).
set -euo pipefail
ref=$1; refcrop=$2; ren=$3; rencrop=$4; out=$5
ffmpeg -v error -y -i "$ref" -i "$ren" -filter_complex \
  "[0]crop=$refcrop,scale=700:1000:flags=lanczos,setsar=1[a];[1]crop=$rencrop,scale=700:1000:flags=lanczos,setsar=1[b];[a]pad=710:1000:0:0:black[a2];[a2][b]hstack" \
  -q:v 3 "$out"
echo "COMPOSE $out"
