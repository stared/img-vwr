//! Core Image, not a Rust decoder: recent Nikon High Efficiency (HE*) NEFs are TicoRAW-derived
//! and defeat rawler and LibRaw alike; macOS decodes them natively.

use imgvwr_core::SceneFormat;

/// The same list scanning uses: what the gallery shows as raw is exactly what this plugin offers to open.
pub use imgvwr_core::scan::{is_raw_extension, RAW_EXTENSIONS};

#[cfg(target_os = "macos")]
mod core_image;
mod preview;

#[cfg(target_os = "macos")]
pub use core_image::CoreImageRawFormat;
pub use preview::embedded_jpeg;

/// Frame size without decoding; None when this platform (or file) cannot report one.
pub fn raw_dimensions(path: &std::path::Path) -> Option<(u32, u32)> {
    #[cfg(target_os = "macos")]
    {
        core_image::dimensions(path)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
        None
    }
}

/// Where the sensor decoder is unavailable, use the camera preview at its own resolution.
pub fn raw_format() -> Box<dyn SceneFormat> {
    #[cfg(target_os = "macos")]
    {
        Box::new(CoreImageRawFormat::new())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Box::new(EmbeddedJpegFormat)
    }
}

pub struct EmbeddedJpegFormat;

impl SceneFormat for EmbeddedJpegFormat {
    fn id(&self) -> &'static str {
        "raw-embedded-jpeg"
    }

    fn probe(&self, ext: &str, _magic: &[u8]) -> bool {
        is_raw_extension(ext)
    }

    fn open(
        &self,
        path: &std::path::Path,
    ) -> Result<Box<dyn imgvwr_core::SceneImage>, imgvwr_core::SceneError> {
        embedded_scene(path).ok_or_else(|| {
            imgvwr_core::SceneError::Open("No readable embedded JPEG in this RAW file".into())
        })
    }
}

/// Also used when Core Image returns a flat frame for a pixel-shift bracket.
pub fn embedded_scene(path: &std::path::Path) -> Option<Box<dyn imgvwr_core::SceneImage>> {
    let bytes = embedded_jpeg(path)?;
    let img = image::load_from_memory(&bytes).ok()?;
    let orientation = imgvwr_core::read_meta(path)
        .ok()
        .and_then(|m| m.exif)
        .map(|e| e.orientation)
        .unwrap_or(1);
    Some(imgvwr_core::image_scene::scene_from_rgba(imgvwr_core::thumbs::apply_orientation(
        img.into_rgba8(),
        orientation,
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claims_nikon_and_common_raw_extensions() {
        assert!(is_raw_extension("nef"));
        assert!(is_raw_extension("cr3"));
        assert!(is_raw_extension("dng"));
        assert!(!is_raw_extension("jpg"));
        assert!(!is_raw_extension("png"));
    }
}
