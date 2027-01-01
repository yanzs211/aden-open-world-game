#!/bin/bash
# quad.sh mode1 mode2 mode3 mode4 -> m.jpg contact sheet of dev views
cd "$(dirname "$0")"; timeout 110 node zoo.js "$1,$2,$3,$4" 2>&1 | head -8
python3 - "$@" <<'P'
import sys
from PIL import Image
W=Image.new('RGB',(1920,1080))
for i,n in enumerate(sys.argv[1:5]):W.paste(Image.open('v_%s.png'%n).convert('RGB').resize((960,540)),(i%2*960,i//2*540))
W.save('m.jpg',quality=88)
P
