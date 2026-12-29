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
| Pinkish Cinnamon | `#EEB480` | Slopes above the scale midpoint |
| Burnt Sienna | `#AE5224` | Highest relief, active time and brand accent |

[The palette module](../src/palette.ts) adds working shades and a paper tint.
Terrain and directly measured tiles use the same scale. A separate lavender
hatch marks estimates on the base so a reader can distinguish the evidence
even when the surface is continuous. Warm gray indicates an unknown score.
The table repeats the evidence status in words. Lighting affects the 3D faces.

## Space and time

- Keep the map stationary during playback. The camera can orbit, pan, zoom,
  separate the layers and isolate the base. The bottom slab remains pickable.
- Draw the reference as a translucent plane with a line at its intersection
  with the mesh. Label its value and show a low point alongside the peaks
  when scores straddle the plane. Layer separation changes the display offset only.
- Hold measured anchors fixed while smoothing the estimates on dense maps.
  Columns and table values preserve the unsmoothed score. An unknown cell
  never acquires a score from the interpolation above it.
- The table provides keyboard selection and numeric lookup. Reduced motion
  disables the transition between adjacent frames. Touch users can switch
  views, inspect peaks and adjust the date without a mouse.

## Share card

The PNG uses a 1000 × 625 layout rendered at double resolution. The calendar
marks the selected month among twelve ticks. The footer pairs evidence counts
with the short release ID and site address. The renderer settles any playback
transition, omits pointer hover and keeps deliberate selection. Preview,
clipboard and download share one PNG blob. The table version follows search
and sorting, reserving a row for a selected match outside the first seven.
Refresh `public/atlas.png` from the default English **Share view → Download
PNG** when updating the site's static social preview.
