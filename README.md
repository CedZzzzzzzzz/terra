# TERRA

Explore Earth from orbit, then descend to a tropical island.

[Experience TERRA in your browser](https://terra-living-planet.pages.dev/)

![Earth at night with a sunlit atmosphere and the TERRA title](public/terra-preview.jpg)

TERRA is an interactive 3D experience that takes you from a view of the whole planet to a walk along the shore. Search for a place, follow a guided journey or explore at your own pace. It runs in your browser with mouse, keyboard and touch controls.

## Explore the planet

Rotate Earth to follow the daylight, watch clouds drift over the oceans and discover city lights after sunset. Search across 242 countries and territories and 1,250 named places, or select a location directly on the globe.

Choose **Experience TERRA** for a guided trip from orbit to the Philippines and back. You can pause the journey or take control along the way.

## Visit Amihan Island

Amihan is a fictional island inspired by Philippine coastlines. Limestone cliffs rise above a turquoise lagoon, with palm beaches, forest trails and a waterfall to explore.

![Approaching Amihan Island, with limestone cliffs, forest and a turquoise lagoon](.github/images/amihan.jpg)

Choose **Explore Amihan Island** to visit independently. Follow the aerial tour or select **Explore on Foot** to walk along the beach and into the forest.

The island changes with the light and weather. Watch an afternoon unfold, set the time yourself or try rain and storms. Optional nature audio accompanies the scene. Photo mode lets you frame a view and save it as a PNG.

![Inspecting a fluted shell on the beach beneath palms and limestone cliffs](.github/images/shell.jpg)

## Getting around

| View | Controls |
| --- | --- |
| Earth | Drag or use arrow keys to rotate. Scroll, pinch or use + and ? to zoom. |
| Search | Press / to find a place, then use arrow keys and Enter to select it. |
| Guided journey | Space pauses, R restarts, H hides controls and Escape returns control to you. |
| Walking | WASD moves, the mouse looks, Shift runs and Space jumps. E inspects the shell. |
| Walking on touchscreens | Drag on the left to move and on the right to look. Tap the shell prompt to inspect it. |
| Island settings | Open the clock to adjust time, weather and quality or enter Photo mode. |
| Return | Choose **Back to Earth** to return to the globe. |

Keyboard shortcuts depend on the active view. Focused buttons support Enter and Space. Reduced-motion preferences are supported.

## Browser support and status

TERRA requires WebGL 2. Rendering quality and loading time depend on your device and connection. Island quality settings let you adjust the experience for your hardware.

The public site is available for exploration. Formal v1.0 validation is still in progress, including extended graphics recovery and physical-device performance checks.

The globe uses generalized geographic boundaries and historical imagery. Amihan is an imagined destination with its own terrain.

## Contributing and running locally

Bug reports and focused improvements are welcome through [GitHub issues](https://github.com/CedZzzzzzzzz/terra/issues). For a rendering or interaction issue, include your browser, device, steps to reproduce and a screenshot when useful.

To work on TERRA, fork the repository and clone your fork. Use Node.js 24, then run these commands from the project directory.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Before submitting a pull request, run the tests and production build.

```sh
npm test
npm run build
npm run preview
```

For changes to rendering or interaction, inspect the built application and include screenshots showing the result.

The browser regression suite runs with `npm run test:browser` after a build. It requires Playwright Core and Chromium supplied by your test environment. Set `TERRA_PLAYWRIGHT` to the absolute path of the playwright-core package directory and `TERRA_BROWSER` to the Chromium executable if they are installed outside the project.

### Project structure

TERRA uses TypeScript, Three.js, GLSL and Vite. Earth and the island share a WebGL renderer. Island assets load when you visit.

| Location | Contents |
| --- | --- |
| `src/` | Globe rendering, geographic search, camera controls and the journey |
| `src/island/` | Terrain, weather, water, wildlife, walking and photography |
| `public/` | Prepared textures, geographic data, fonts and third-party notices |
| `scripts/` | Offline preparation of the geographic atlas and island terrain |
| `tests/` | Geographic, terrain, environment, journey and browser regressions |

The production build is a static site in `dist/`. The live experience is hosted on Cloudflare Pages, with cache rules in `public/_headers`. If you host a fork, update the canonical URL and social metadata in `index.html` for your domain.

## Credits

### Earth and sky

Earth and sky textures by **Solar System Scope**, based on NASA imagery. [Source catalog](https://www.solarsystemscope.com/textures/) · [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The renderer uses historical composites with the following changes.

| Local files in public/maps | Source and processing |
| --- | --- |
| day-8k.jpg, day.webp | [Earth day](https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg), original and 2048 px WebP preview |
| lights*.jpg | [Earth night](https://www.solarsystemscope.com/textures/download/8k_earth_nightmap.jpg), red channel at 2048 and 6144 px, light colour applied in the shader |
| clouds*.jpg | [Earth clouds](https://www.solarsystemscope.com/textures/download/8k_earth_clouds.jpg), single channel at 2048 and 6144 px |
| relief.webp | [Normal map](https://www.solarsystemscope.com/textures/download/2k_earth_normal_map.tif) XY and [specular mask](https://www.solarsystemscope.com/textures/download/2k_earth_specular_map.tif) packed into RGB, lossless |
| sky.jpg | [Stars and Milky Way](https://www.solarsystemscope.com/textures/download/8k_stars_milky_way.jpg), resized to 2048 px |

Newsreader Light and DM Sans Variable are self-hosted Latin subsets from [Fontsource](https://fontsource.org/). Their SIL Open Font License 1.1 notices are in [public/fonts](public/fonts).

### Island materials

The following sources are from [Poly Haven under CC0](https://polyhaven.com/license). Only the prepared WebP maps are needed at runtime. The elevation data, water shaders, palm forms, rock geometry and audio synthesis were created for TERRA.

| Files in public/island | Sources and preparation |
| --- | --- |
| rock, rock-nr, strata, strata-normal | [Rock Face](https://polyhaven.com/a/rock_face) by Greg Zaal and Dario Barresi, [Marble Cliff 03](https://polyhaven.com/a/marble_cliff_03) by Amal Kumar. The shaders layer these two scans to suggest weathered limestone. |
| sand, sand-nr, floor, floor-nr, bark | [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) by Rob Tuytel, [Leafy Grass](https://polyhaven.com/a/leafy_grass) and [Palm Bark](https://polyhaven.com/a/palm_bark) by Charlotte Baglioni. The nr maps pack normal XY and roughness. |
| grove | [Island Tree 01](https://polyhaven.com/a/island_tree_01), [Island Tree 02](https://polyhaven.com/a/island_tree_02), [Fern 02](https://polyhaven.com/a/fern_02) by Rob Tuytel and Rico Cilliers, [Shrub 03](https://polyhaven.com/a/shrub_03) by Rico Cilliers. Layered, lit and rendered offline into a 2048 px transparent atlas. |
| sky | [Kloofendal 48d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest. Tone-mapped from the 4K HDR panorama. |

### Geography and libraries

Geographic data comes from [Natural Earth](https://www.naturalearthdata.com/). The prepared atlas uses its 1:50 million country boundaries and populated places.

Three.js is used under its included [MIT license notice](public/three-LICENSE.txt). Font license notices are included for [Newsreader](public/fonts/newsreader-OFL.txt) and [DM Sans](public/fonts/dm-sans-OFL.txt).
