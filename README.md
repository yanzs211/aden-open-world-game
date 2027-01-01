# Sira: Streets of Aden

An original open-world browser game set in Aden, Yemen, at real size: real streets, about 72,000 building footprints, real hills, 295 named places. You start in a Toyota Hilux with a mounted machine gun (G, or walk to the back and press E). Nine story jobs, taxi work, a race, police and postcards. Three.js, no build step.

## Run

```
npm install
npm start        # http://localhost:8080
```

The published game is everything in `site/` except the development pages `view.html` and `zoo.html`.

## Layout

- `site/js`: `game` (loop, traffic, police), `world` (terrain, streets, buildings), `landmarks`, `textures`, `geo`, `cars`, `people`, `jobs`, `ui`, `sky`, `audio`, `life` (motorbikes, minibuses and their passengers, vendors, tea tables, shouting, horns), `ao` (contact shading)
- `site/world`: baked city data. World units are metres; x is east, z is south; origin 45.0 E, 12.82 N
- `site/models`: characters
- `tools`: `fetch_overture.py` and `bake_world.py` rebuild the city, `make_people.py` then `pack_models.py` rebuild the characters, `plan.py` draws a map. The raw downloads they read are not stored here
- `site/tex`: photo-scanned ground, packed by `tools/bake_ground.py`
- `tests`: play the real game in Playwright, for example `node tests/play.js 8101 ./jobs.js`. `tests/shots.sh` takes views (`name:x,y,z,tx,ty,tz,hour`)

## Known gaps

Many building heights and road surfaces are estimates. Ma'alla main street is closest to street footage; Crater, Tawahi and smaller streets are rougher, and Sheikh Othman is too empty. Most small shop signs are invented, Al Balda and Geant are only roughly placed, and the Aden Mall garden is missing. Frame rate has not been measured on a real device.

## Data and credits

- Streets, buildings, places: © OpenStreetMap contributors (ODbL), Overture Maps Foundation, Microsoft
- Elevation: Copernicus DEM, © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA
- Ground colour: contains modified Copernicus Sentinel data 2026
- Ground scans: Poly Haven (CC0): Gravel Ground 01 and Marble Cliff 02, Gravel Floor 03
- Bodies: MakeHuman (CC0). Walking and running clips: Mixamo

Story and characters are fiction. Business names mark real locations and imply no endorsement.
