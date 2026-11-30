# Synthetic image fixtures

All fixtures contain only two solid-color halves, generated locally for these tests. No personal photographs or third-party assets are included.

- RGB 24×16: red left half, blue right half, saved as PNG/JPEG/GIF/BMP/WebP/TIFF/AVIF/ICO with Pillow.
- HEIC: encoded from the PNG with macOS `sips -s format heic`.
- `transparent.webp`: transparent right half, opaque red left half.
- `rotated.jpg` and `rotated.tiff`: 24×16 source with Orientation=6; displayed dimensions must be 16×24.

Run `e2e/image-studio-import.cjs` against the local Vite server with a host-provided Playwright installation. It verifies actual decoding, format signatures, orientation, transparency, CSP without unsafe-eval, data-URL serialization and IndexedDB validation. It does not call a paid model.
