# Image assets

## Originals (not shipped)

High-resolution source images are kept in `assets/originals/` for future re-export:

- `room.jpeg` (1152x864)
- `table.png` (1152x864, transparent)
- `cards.jpeg` (1493x640 sprite sheet, already low-res source)
- `back.png` (776x1120)
- `escape.jpeg` (832x1248)
- `icon.jpeg` (1024x1024)
- `background.jpeg` (1152x864, unused legacy composite)

## Optimized (shipped in `public/assets/`)

| File | Source | Encoding | Size |
| --- | --- | --- | --- |
| `room.webp` | `room.jpeg` | WebP lossy q85, m6, sharp YUV, metadata stripped | ~152 KB |
| `table.webp` | `table.png` | WebP lossy q92, alpha q100, alpha filter best, m6, sharp YUV | ~169 KB |
| `cards.webp` | `cards.jpeg` | WebP lossy q95, m6, sharp YUV, metadata stripped (full resolution kept) | ~433 KB |
| `back.webp` | `back.png` | WebP lossy q86, m6, sharp YUV | ~192 KB |
| `escape.webp` | `escape.jpeg` | WebP lossy q86, m6, sharp YUV | ~396 KB |

Icons live in `public/assets/icons/` (WebP manifest icons 192/512, PNG Apple touch icon + favicons).

## Re-export commands

```sh
cwebp -quiet -metadata none -q 85 -m 6 -sharp_yuv assets/originals/room.jpeg -o public/assets/room.webp
cwebp -quiet -metadata none -q 95 -m 6 -sharp_yuv assets/originals/cards.jpeg -o public/assets/cards.webp
cwebp -quiet -metadata none -q 92 -alpha_q 100 -alpha_filter best -m 6 -sharp_yuv assets/originals/table.png -o public/assets/table.webp
cwebp -quiet -metadata none -q 86 -m 6 -sharp_yuv assets/originals/back.png -o public/assets/back.webp
cwebp -quiet -metadata none -q 86 -m 6 -sharp_yuv assets/originals/escape.jpeg -o public/assets/escape.webp
```

`cards.webp` intentionally keeps the original 1493x640 resolution and uses a high quality setting (q95) because the source sprite sheet is already low quality. Do not downscale it.
