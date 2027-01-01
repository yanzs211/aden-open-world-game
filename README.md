# Aden City

An original open-world browser game set in Aden, Yemen, at real size: real streets, about 72,000 building footprints, real hills, 295 named places. You start in a Marsa Sahm with a mounted machine gun (G, or walk to the back and press E). Nine story jobs, taxi work, a race, police and postcards. Plays in Arabic by default, with an English switch. Three.js, no build step.

## Run

```
npm install
npm start        # http://localhost:8080
```

The published game is everything in `site/` except the development pages `view.html` and `zoo.html`.

## Layout

- `site/js`: `game` (loop, traffic, police), `world` (terrain, streets, buildings), `landmarks`, `textures`, `geo`, `cars`, `people`, `life` (minibus stops and rides, fruit carts, shouting, horns), `crowd` (up to 210 light walkers that become full figures up close), `shops` (rooms you can walk into, what they sell), `ao` (contact shading), `jobs`, `ui`, `lang` (all Arabic text), `sky`, `audio`, `voices` (what people say, in Arabic and English)
- `site/snd`: 66 voice clips, three horns and a street loop. Play falls back to synthesised sound if one is missing
- `site/world`: baked city data. World units are metres; x is east, z is south; origin 45.0 E, 12.82 N
- `site/models`: characters
- `tools`: `fetch_overture.py` and `bake_world.py` rebuild the city, `make_crowd.py` rebuilds the characters and `make_textures.py` the surface photos, `open_corners.py` trims footprints that lean into streets (run after a bake), `plan.py` draws a map. The raw downloads they read are not stored here
- `tests`: play the real game in Playwright, for example `node tests/play.js 8101 ./jobs.js`. `tests/shots.sh` takes views (`name:x,y,z,tx,ty,tz,hour`)

## Known gaps

Many building heights and road surfaces are estimates. Closest to street footage: the Sea Road, Caltex and Cairo roundabouts, Ma'alla main street, 90 Street and Al-Taweel. Tawahi and smaller streets are rougher. The Central Bank's exact building is a guess, buildings around the two roundabouts are matched by eye, and on busy streets of Mansoura, Sheikh Othman and Crater's markets some empty plots are filled with invented buildings. Adverts and most small shop signs are invented, Al Balda and Geant are only roughly placed, and the Aden Mall garden is missing. Frame rate has not been measured on a real device.

## Data and credits

- Streets, buildings, places: © OpenStreetMap contributors (ODbL), Overture Maps Foundation, Microsoft
- Elevation: Copernicus DEM, © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA
- Ground colour: contains modified Copernicus Sentinel data 2026
- People: Microsoft Rocketbox (MIT, see `site/models/LICENSE-rocketbox.txt`), re-dressed for the game. Surface photos: ambientCG (CC0). Walking and running clips: Mixamo
- Voices, horns and street sound: generated with Higgsfield (ElevenLabs and Mirelo models) from lines written for this game. They are not recordings of real people

Story, characters and the car make Marsa are fiction. Business names mark real locations and imply no endorsement.
