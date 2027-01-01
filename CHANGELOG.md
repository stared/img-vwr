# imgvwr changelog

## v0.5.1 · 2027-01-01

[Download imgvwr v0.5.1](https://github.com/stared/img-vwr/releases/tag/v0.5.1)

### Color and RAW

- **Auto** white balance corrects a color cast in one click. **As shot** returns to the camera’s reading, and **Pick neutral** and the sliders are still there. The panel also names the camera’s white balance mode.
- **Paste Develop Settings** now includes white balance between RAW files and applies to every selected photo.
- On macOS, RAW + JPEG pairs open the RAW file in Darkroom and the photo viewer. Pairs where you edited only the JPEG still open the JPEG, with a button to edit the RAW file instead.
- JPEGs show how far you moved the temperature instead of a made-up camera reading.
- Fixed unedited RAW files not always showing the camera’s own JPEG.
- On Windows and Linux, open RAW files that contain a readable JPEG preview.

### Formats

- On macOS, browse, edit and export HEIC and HEIF photos, and play MOV clips.

### People

- Choose the portrait that represents each person, or adjust how automatic portraits are picked.
- See who is in the selected photo, with names and portraits, and filter by them.

### Appearance

- Choose the dark **Amber** or light **Silver** theme. A Christmas theme appears in December until you pick another.
- Selected photos are easier to tell apart from the current one.
- Controls stay in place while you edit, search and export.

### Fixes

- Export uses the edits you made to either file of a RAW + JPEG pair.
- Darkroom previews load on Windows, and folder navigation handles drives and network shares.
- Menus and shortcuts match your operating system.

## v0.5.0 — First Public Release · 2026-12-17

[Download imgvwr](https://github.com/stared/img-vwr/releases/tag/v0.5.0) for macOS (Apple Silicon and Intel), Windows x64 or Linux x64. See the [installation guide](README.md#download-and-install) for package choices and platform limitations.

- Browse a folder in Grid, Mosaic, Timeline, Scenes or Map. Rate photos, add tags and filter by what you want to include or exclude.
- Inspect photos in Darkroom. Hide the filmstrip for more room, check focus at 100%, and compare edits with the starting image.
- Adjust exposure, white balance, color and perspective. Crop and straighten, then export JPEG or PNG copies without changing your originals.
- Step quickly through a shoot with cached previews. The app prioritizes the photo you stop on and remembers recently viewed photos.
- Work in narrower windows with long folder names and multiple filters.

These builds have no publisher signature or Apple notarization. RAW development, face detection and copying files to the clipboard currently require macOS.

## Earlier development milestones

These tags mark past commits retrospectively. Dates refer to the original commits. The first public installers ship with v0.5.0.

| Tag | Date | Milestone |
| --- | --- | --- |
| [v0.4.1](https://github.com/stared/img-vwr/tree/v0.4.1) | 2026-11-02 | Perspective correction, automatic straightening and filters for people and tags |
| [v0.4.0](https://github.com/stared/img-vwr/tree/v0.4.0) | 2026-10-19 | Modular views and features, persistent view settings and automated project checks |
| [v0.3.0](https://github.com/stared/img-vwr/tree/v0.3.0) | 2026-09-30 | Camera rendering improvements, Mosaic view, customizable panels and colored tags |
| [v0.2.1](https://github.com/stared/img-vwr/tree/v0.2.1) | 2026-08-12 | People, Scenes and photo export |
| [v0.2.0](https://github.com/stared/img-vwr/tree/v0.2.0) | 2026-08-05 | Darkroom, RAW development, cropping, presets and focus inspection |
| [v0.1.0](https://github.com/stared/img-vwr/tree/v0.1.0) | 2026-07-22 | Similarity search, ratings, tags, filters, Map and Timeline |
| [v0.0.1](https://github.com/stared/img-vwr/tree/v0.0.1) | 2026-07-06 | First working image viewer with thumbnails, zoom and keyboard navigation |
