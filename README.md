# imgvwr

Browse a folder of photos, pick your favorites, and edit them without changing the originals. Use **Grid** to see a whole shoot or **Darkroom** to check focus and compare photos one at a time.

[What’s new in v0.5.0 — First Public Release](CHANGELOG.md)

## Download and install

Open [GitHub Releases](https://github.com/stared/img-vwr/releases) and expand **Assets** under the release you want. Choose the file for your computer. The **Source code** archives are for developers.

| Computer | File | How to install |
| --- | --- | --- |
| Mac with Apple Silicon or Intel | `.dmg` | Open the disk image and drag imgvwr to Applications. |
| Windows x64 | `setup.exe` | Run the installer. |
| Ubuntu or Debian x64 | `.deb` | Open the package in your software installer. |
| Other Linux x64 | `.AppImage` | In the file’s properties, allow it to run as a program, then double-click it. |

These builds lack a verified publisher signature and Apple notarization. Your system may warn you or block the app from opening.

**Photo formats** include JPEG, PNG, WebP and GIF. AVIF support depends on your system. Face detection and copying files to the clipboard currently require macOS.

**On macOS**, you can browse, edit and export HEIC and HEIF photos. MOV clips have a play icon. Open one to play, pause or seek. Playback depends on your Mac’s codec support. Photo edits and exports skip movies.

**RAW photos** use the sensor data on supported Macs. Camera support depends on your macOS version. On Windows and Linux, imgvwr can open some RAW files using the JPEG preview stored inside. Darkroom shows the preview’s resolution. Edits and exports use those pixels, which may be smaller than the original. If the preview is missing or too small, open the separate camera JPEG if you have one.

## Pick your favorites

1. Click **Open Folder…** and choose a folder of photos.
2. Select a thumbnail and press **D** for Darkroom. Use **←** and **→** to move between photos. The chevron in the bottom bar hides or restores the filmstrip.
3. Press **1–5** to rate a photo or **0** to clear its rating. Press **T** to add or remove a tag.
4. Press **G** to return to Grid. Click **+** in the filter bar and choose **stars** to narrow the results by rating.

To skip photos you’ve already reviewed, tag them `reviewed`. Then choose **+ → tag → Without** and select `reviewed`. You can also press **F** to search by filename.

The highlighted filename marks the current photo. Gray backgrounds behind filenames mark the other photos in a selection. In Mosaic and Timeline, look for a colored corner on the current photo and white corners on the others.

## Appearance

Press **⌘K** on Mac or **Ctrl+K** on Windows and Linux, then type **theme**. Choose **Amber** for a dark workspace or **Silver** for a light one. The app remembers your choice. Christmas appears automatically in December until you choose a theme. **Toggle Christmas Theme** turns it on or off.

## Edit and export

In Darkroom, adjust exposure, white balance and color in the right panel. Press the backslash key (`\`) to compare with the photo as it looked when you opened it. When cropping, **Enter** keeps the crop and **Esc** cancels it.

imgvwr stores edits, ratings and tags locally. Editing leaves the original files unchanged. To share an edited photo, select it and choose **Export…** from the right-click menu. Choose a destination folder and a JPEG or PNG output.

**Colors look off?** Under **Colour**, **Auto** balances the photo on its own grays and **As shot** goes back to the camera’s reading. **Copy Develop Settings** and **Paste Develop Settings** carry the balance to every selected RAW photo.

**Shooting RAW + JPEG?** On macOS, Darkroom edits the RAW file of a pair, unless you already edited its JPEG. When exporting, imgvwr copies the camera’s JPEG for unedited pairs. Choose **developed like the rest** to apply your export settings to those photos too.

## Useful shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Open a folder | ⌘O | Ctrl+O |
| Find a command by name | ⌘K | Ctrl+K |
| Show or hide the right panel | ⌘I | Ctrl+I |
| Open the viewer / return to the gallery | Enter / Esc | Enter / Esc |
| Zoom to 100% / fit in the viewer | ⌘1 / ⌘0 | Ctrl+1 / Ctrl+0 |
| Export selected photos | ⇧⌘E | Ctrl+Shift+E |
| Show all shortcuts | ? | ? |

For more ways to browse, open the **view** menu. Try **Timeline** to see photos by capture time or **Scenes** to group photos taken around the same moment.

---

[Build from source, contribute or publish a release](docs/DEVELOPMENT.md)
