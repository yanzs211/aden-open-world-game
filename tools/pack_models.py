"""usage: pack_models.py <dir with .glb files from make_people.py>
Writes site/models/*.json, the form the game loads."""
import base64, glob, json, os, sys
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../site/models')
for f in glob.glob(sys.argv[1] + '/*.glb'):
    name = os.path.basename(f)[:-4]
    json.dump({'glb': base64.b64encode(open(f, 'rb').read()).decode()}, open(f'{out}/{name}.json', 'w'))
