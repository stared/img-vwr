# Image viewer performance audit

16 December 2026 · baseline `c2b9eb0` · macOS arm64

## Results after implementation

The changes remove duplicate metadata requests, index stacked files, batch thumbnail results and reuse file order across filters. The following measurements compare the original build with the updated production preview.

| Work at 10,000 files | Baseline | Updated |
| --- | ---: | ---: |
| Full metadata requests with Statistics visible, Grid / Mosaic / Scenes | 2 / 3 / 3 | 1 / 1 / 1 |
| Scenes, one thumbnail update with 48 cells | 23.0 ms | 0.1 ms |
| Grid, 32 thumbnail notifications with a nearly full map | 28.6 ms | 1.5 ms |
| Broad filename filter | 19.5 ms | 3.8 ms |
| Refresh metadata with Statistics open | 6.6 ms | 6.2 ms |
| Expand 100 selected photos to files with a warm stack index | 48.6 ms | <0.1 ms |

The thumbnail timings include running the queued callback synchronously and flushing React. In the app, arrivals wait for the next animation frame. Timings near 0.1 ms are at the browser timer's resolution. The index and sort timings exclude initial construction. The small change in Statistics is within likely run-to-run variation.

At **346 files**, Scenes fell from 2.1 to 0.1 ms and the Grid burst from 0.8 to 0.1 ms. The more relevant saving at this size is the removal of duplicate file reads. At every size a simulated rescan that replaced one file and added another submitted exactly two more paths.

## What changed

- [Folder metadata](../src/App.tsx#L23) now has one owner. Unchanged file objects survive rescans. Replacements invalidate old metadata and thumbnails. A metadata result must match the current file's size and modification time. The native reader still skips individual failed reads silently. Those files may need a reload or replacement to be retried.
- [Stack lookups](../src/state/stacks.ts#L49) share an index per immutable list. A filtered list has its own index, preserving which member leads. The [filmstrip](../src/components/gallery/Filmstrip.tsx) sorts a copy when expanding a pair.
- [Thumbnail delivery](../src/state/store.ts#L346) merges changes to each map once per frame. The [native request handler](../src-tauri/src/commands.rs#L168) moves filesystem checks off the command thread. [Format detection](../src-tauri/src/services/thumbnails.rs#L112) probes the header before reading an entire unrecognized file. A RAW file can go straight to the scene plugin, and images with incorrect extensions retain magic-based detection.
- [Filtering](../src/state/query.ts#L102) reuses the latest file-only sort and gets source positions directly from iteration. Live metadata and similarity sorts still rank matches on fresh data. [Statistics](../src/components/shell/StatsPanel.tsx) reuses file summaries when only EXIF changes.

## Native memory experiment

A temporary Rust test opened ten distinct paths containing the same synthetic 6000 × 4000 JPEG, sequentially through DevelopService::state. The macOS `/usr/bin/time -l` maximum resident set size fell from 886,898,688 to 571,392,000 bytes (846 to 545 MiB, about 36%). The cache retained four photos instead of eight. Each test ran in a separate process with the development profile. These are isolated process peaks, not the memory footprint of a full desktop session.

[Cache eviction](../src-tauri/src/services/develop/mod.rs#L825) uses a 384 MiB budget for decoded RGBA photos, always allowing the newest one. This fits four 24 MP photos and retains up to eight smaller ones. Revisiting an evicted photo requires decoding it again. The existing eight-slot limit still applies to all open scenes. The separate encoded frame cache, platform RAW decoder, auxiliary camera previews and WebKit memory are outside the raster budget.

## Baseline frontend costs

Median milliseconds of synchronous work in a production build, including React updates and excluding paint, real disk reads, image decoding and native IPC. A 60 Hz frame has about 16.7 ms for all its work.

| Operation | 346 files | 1,000 | 5,000 | 10,000 |
| --- | ---: | ---: | ---: | ---: |
| Grid, one thumbnail update with a small thumbnail map | 0.1 | 0.1 | 0.1 | 0.1 |
| Scenes, one thumbnail update with stacking, 48 mounted cells | 2.1 | 4.5 | 13.8 | 23.0 |
| Grid, 32 thumbnail updates with nearly all thumbnails cached | 0.8 | 2.6 | 11.5 | 28.6 |
| Grid, change a filename filter matching all files | 1.3 | 2.6 | 11.3 | 19.5 |
| Grid, replace populated metadata map with Statistics open | 0.4 | 1.0 | 3.5 | 6.6 |
| Darkroom, resolve files for 100 selected photos, JS only | 1.9 | 5.3 | 24.3 | 48.6 |

These are separate experiments. Adding the rows would overstate the cost of a typical interaction. The 346-file case reproduces the collection size in the earlier screenshot using fabricated names and metadata. No personal photographs were used.

## Other baseline observations

- Grid virtualization mounted 54 cells at both 346 and 10,000 files. An experimental stack index brought a 24.4 ms Scenes update to 0.1 ms in a paired rerun. A separate 100-photo lookup including a fresh index build took about 1 ms at 10,000 files.
- **Embeddings.** The existing SigLIP 2 Base example used the cached model and the app's 256 px icon. The first process took 1.7 s to load, 6.7 s for the first image, 12 ms per subsequent image over 10 repetitions and 79.2 ms for text. A second process took 1.2 s, 29.2 ms, 11 ms over 30 repetitions and 7.1 ms respectively. The startup difference warrants a separate first-use trace. These numbers exclude folder indexing, vector persistence and real photo decoding. The sandboxed attempt panicked during initialization. Both runs with normal GPU access succeeded.

## Measurement protocol

- Vite production preview, headless Chrome 159, 1280 × 800, six preferred columns, Statistics visible. A temporary build exposed the store, selection helpers and React's `flushSync`. Stubbed Tauri calls recorded metadata request lengths and returned no results. Thumbnail URLs pointed to one small placeholder. Native WebKit frame times and actual storage throughput remain unmeasured.
- For file index `i` and collection size `N`, use `j = (i * 7919) % N`, a zero-padded six-digit JPEG name `DSC_######.jpg`, and timestamps one second apart in name order. Reset epoch, maps, selection and filters on each layout change. Wait 400 ms for mounting. Use ascending name sort with stacking enabled. Scenes had 48 mounted cells with these timestamps. An earlier six-cell run took only 4.7 ms at 10,000 files.
- Warm each operation once. Take the median of seven synchronous samples, or five for 32-event bursts and bulk lookups. Alternate `DSC` and `DSC_` for search. For the burst, preload all except the first 100 paths, then change the first 32 cache values each round. For metadata, replace the map with a shallow copy containing 6000 × 4000 dimensions, camera and date on each file. The 346-file column came from the paired rerun.
- Run the embedding example from the repository root with a downloaded model and normal GPU access. The benchmark uses the repository's development profile, which optimizes the embedding crate and dependencies.

```sh
cargo run --offline --locked --manifest-path src-tauri/Cargo.toml \
  -p imgvwr-embed --example bench -- siglip2-base \
  "$HOME/Library/Caches/com.pmigdal.imgvwr/models" src-tauri/icons/128x128@2x.png 30
```

For the next native run, capture folder-open to first visible thumbnail, first selected image, peak resident memory and p95 frame time while scrolling. Compare JPEG and mixed RAW folders, cold and warm caches, and Grid versus Scenes. Keep the same viewport and visible panels between comparisons.

## Darkroom navigation

The first step starts immediately. At intervals below 150 ms, a cached session can open immediately and an uncached selection waits for a pause. The canvas uses an available thumbnail while waiting. After the pause, the viewer loads the destination, updates its histogram and loupe, and prepares nearby images in the direction of travel. Full-size detail and focus detection are reserved for the selected photo. A native decode already underway can finish, but an obsolete result cannot replace the selected session.

In a production preview in headless Chrome 159, I used 50 synthetic JPEG entries, cached thumbnails, a hidden filmstrip and a simulated 60 ms native open. Starting at index 0 with two neighbours ready, I advanced ten times at 100 ms intervals, paused, then reversed at the same rate. The canvas had an image or thumbnail at all 20 sample points. Neither burst issued a new development call during those samples. After the forward pause the viewer opened index 10 and prepared 11, 9 and 12. Returning to 0 reused the original session and loupe without another native request.

This checks scheduling and the DOM with mocked IPC. It does not measure real image decoding, GPU presentation or macOS WebKit latency. For a native comparison, repeat with large JPEGs and mixed RAW files, both filmstrip states, and a cold thumbnail cache. Measure time from the final keypress to the correct sharp frame and peak resident memory.
