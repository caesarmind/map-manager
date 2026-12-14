#!/bin/bash
# usage: run-yx.sh <jobid> <numbers...>
cd "${WORKDIR:-.}"  # საქაღალდე, სადაც compass-targets.json და georef12.js არის
J=$1; shift
for n in "$@"; do
  C=$(node -e "const c=require('./compass-targets.json')['$n']; console.log(Math.round(c.rotA)+','+Math.round(c.rotB))")
  if [ "$n" -lt 96 ]; then
    COMPASS=$C YXFILE=yxpts-$n.json SMAX=1.9 CARDS=cards POLYS=./red-polys-full.json QRFILE=./qr.json OSM=./osm-all3.json GEODIR=geosYX OUT=geoYX_$J.json node georef12.js $n 2>&1 | grep ': mean=' | cut -c1-175
  else
    D=""; if [ "$n" -eq 96 ] || [ "$n" -ge 145 ]; then D="96,145-153"; fi
    DOTS=$D COMPASS=$C YXFILE=yxpts-$n.json SMAX=1.9 CARDS=cardsN POLYS=./red-polys-N.json QRFILE=./qrN.json OSM=./osm-all3.json GEODIR=geosYX OUT=geoYX_$J.json node georef12.js $n 2>&1 | grep ': mean=' | cut -c1-175
  fi
done
echo "JOB $J DONE"
