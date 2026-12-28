# ISOLINE design

The mark is a small relief model. Its four stepped faces echo the base,
the reference plane and the rising terrain. Use [the vector mark](../public/isoline.svg)
without a containing tile. The name and tagline are **ISOLINE** and
*Mapping the changing frontier of intelligence.*

## Palette

The visual reference is Sanzo Wada's [Combination 263](https://www.dictionaryofcolorcombinations.com/#combination-263)
in Ben Elwyn's digital edition. We tested it on the same model alongside
[318](https://www.dictionaryofcolorcombinations.com/#combination-318) and
[343](https://www.dictionaryofcolorcombinations.com/#combination-343). The
choice pairs the cool mineral field of an atlas with the warm ink of a marked
summit. The canvas and typography use paper and graphite tones.

| Swatch | Hex | Role |
| --- | --- | --- |
| Slate Color | `#34454C` | Plinth, linework and control ink |
| Turquoise Green | `#B5DECC` | Lower terrain and task cells |
| Pinkish Cinnamon | `#EEB480` | Slopes above the reference |
| Burnt Sienna | `#AE5224` | Highest relief, active time and brand accent |

[The palette module](../src/palette.ts) adds working shades and a paper tint.
The model, map cells and flat view use the same stops. Lighting changes the
apparent color of the 3D faces. The simulation legend is illustrative.
Measured columns use a single slate-green scale and explicit numeric labels.

## Space and time

- Keep the map stationary during playback. The camera can orbit, pan, zoom,
  separate the layers and isolate the base. The bottom slab remains pickable.
- Draw the reference as a translucent plane with a line at its intersection
  with the mesh. Layer separation changes the display offset only.
- Use the smooth surface for the illustrative field. Actual measurements
  occupy separate columns. A missing value leaves the base exposed.
- The flat view provides keyboard selection and numeric lookup. Reduced
  motion disables the simulated transition between adjacent monthly frames.
