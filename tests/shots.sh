# usage: shots.sh name:json ... ; runs viewers in parallel and tiles results
cd "$(dirname "$0")"; p=8110; names=""; for a in "$@"; do n=${a%%:*}; names="$names $n"; timeout 100 node view.js $p "[[\"$n\",${a#*:}]]" 2>&1 | grep -v ^load & p=$((p+1)); done; wait
python3 - $names <<'P'
import sys;from PIL import Image
N=sys.argv[1:];W=Image.new('RGB',(1920,540*((len(N)+1)//2)))
for i,n in enumerate(N):W.paste(Image.open(f'v_{n}.png').convert('RGB'),(i%2*960,i//2*540))
W.save('m.jpg',quality=87)
P
