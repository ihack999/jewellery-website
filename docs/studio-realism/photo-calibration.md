# Photographic calibration of metals and diamonds

The testing studio compares a catalogue ring, necklace and bracelet with a pair of museum earrings. One Softbox rig and one set of alloy colours render all four designs. The material definitions and lighting code take no product identifiers.

![Reference photograph, previous render and calibrated render for each family](photo-calibration.jpg)

## Reference photographs

| Piece | Material comparison | Source |
| --- | --- | --- |
| Ring | 14K yellow gold and an oval diamond. The Rise has broader shoulders and an east–west bezel. | [Original Rise photograph](../../assets/images/products/rise-ring/rise-ring-polished.jpeg) |
| Necklace | 18K yellow gold, four prong tips and an oval diamond. The photo shows the 3 ct terminal diamond. The render uses the studio’s 1 ct oval. | [Original Her Y photograph](../../store/products/her-y-necklace/her-y-yellow-gold-front.jpeg) |
| Bracelet | 14K white gold. The photograph shows oval bezel links. The rendered tennis bracelet uses round stones and a box clasp. | [Original oval bracelet photograph](../../assets/images/products/oval-bezel-diamond-bracelet/white-gold-angled.jpeg) |
| Earrings | Old mine cut diamonds in gold, circa 1882–85. The render uses a modern round cut and 18K yellow gold as a visual proxy. The museum leaves the gold fineness unspecified. | [The Met, *Pair of Earrings with Snap-on Covers*, 2001.234a–d](https://www.metmuseum.org/art/collection/search/16828) |

The three catalogue crops come from the original project photographs. The museum crop comes from the public-domain Open Access photograph DT4969. Credit for the earrings is The Metropolitan Museum of Art, Purchase, Susan and Jon Rotenstreich Gift, 2001. [Catalogue image provenance](../photography-system-2026-09-14.md) · [Full museum photograph](https://images.metmuseum.org/CRDImages/ad/original/DT4969.jpg)

## How the fit was chosen

The three catalogue photos showed a common bias toward dark diamond facets and muted yellow gold. The first trials raised the diffuse radiance of the Softbox tent and used Three’s neutral product tone mapper. A brighter trial matched the catalogue necklace and bracelet closely but overshot the museum earring. The earring therefore served as a validation example during selection of the final shared settings. All four photos contributed to the final choice.

The tent’s diffuse wall radiance now runs from 0.48 at the bottom to 1.08 at the top, in scene-linear units before adding the room HDR. The light cards and dark flags still give the facets and polished metal distinct reflections. The photographic Softbox uses the neutral display transform. The material library adjusts the yellow-gold karat ramp and white-gold reflectance. The 14K and 18K yellow-gold profiles and the 14K white-gold appearance have direct photo comparisons here. Other yellow-gold karats follow the ramp.

## Results

Diamond values are median CIELAB lightness (L*, 0–100). Metal error is the Euclidean distance from the photographic median in a* and b*, excluding lightness. Smaller metal errors indicate a closer match in hue and chroma.

| Piece | Diamond L* in photo | Diamond L* before | Diamond L* after | Metal error before | Metal error after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ring | 89.5 | 56.3 | 71.2 | 25.4 | 9.2 |
| Necklace | 85.0 | 56.9 | 76.2 | 25.7 | 11.4 |
| Bracelet | 86.0 | 63.6 | 80.5 | 6.1 | 2.0 |
| Earrings | 75.2 | 62.6 | 81.4 | 7.6 | 5.8 |

The ring retains deeper shadows than its photograph. The earring remains brighter and more yellow than the museum piece. The photographs have different staging, exposure and unknown white balance. These results describe appearance under this studio rig. Measuring alloy reflectance or absolute diamond brightness would require controlled illumination and a calibrated target in the frame.

## Reproducing the measurements

1. Open the designs from the testing gallery. The saved recipes specify the seed, camera preset, material, Softbox, Photographic appearance and an eight-bounce ray budget. Capture the **Download design** PNG at a 1300 × 950 browser viewport and device pixel ratio 1. The recorded exports measure 2400 × 2168 pixels. The normalized design state, HDR environment and local metal reflections matched between passes.
2. Use the reference and render crop rectangles in the manifest. Multiply their coordinates by the image width divided by the listed coordinate width. Extract a rectangle with height equal to three quarters of its width, rounding coordinates and dimensions to pixels. Convert to sRGB, resize to 640 × 480 and encode losslessly. Both render passes use the same rectangle. The photographs received no manual exposure, colour or contrast adjustments.
3. Run `node scripts/measure_studio_photos.mjs` from the repository root with the project's Sharp dependency installed. To refresh the gallery’s numerical table after replacing plates, run `node scripts/measure_studio_photos.mjs --save`.
4. The script samples the union of the marked ellipses at pixel centres and converts sRGB to D65 CIELAB. Metal samples include unclipped midtones with 20 < L* < 90 and maximum encoded channel below 254. Stone samples include every pixel inside their masks, retaining dark facets and bright reflections. The saved results include the 25th, 50th and 90th stone-lightness percentiles and the retained pixel counts.

[Recipes, crop rectangles and sample masks](../../src/studio/photo-calibration/designs.json) · [Measured results](../../src/studio/photo-calibration/measurements.json)
