#!/bin/sh
# Regenera todas las maquetas y sus PNG.  Uso: sh all.sh [n]
for g in ${1:-1 2 3 4}; do [ -f gen-$g.py ] || continue; python gen-$g.py; f=$(ls $g-*.html); sh shoot.sh $f $(grep -o 'data-id="[^"]*"' $f | cut -d'"' -f2); done
