import sys
from PIL import Image
N=sys.argv[1:];W=Image.new('RGB',(1920,540*((len(N)+1)//2)))
for i,n in enumerate(N):W.paste(Image.open('v_%s.png'%n).convert('RGB').resize((960,540)),(i%2*960,i//2*540))
W.save('m.jpg',quality=88)
