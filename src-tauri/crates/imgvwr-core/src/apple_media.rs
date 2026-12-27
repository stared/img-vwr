//! ImageIO supplies upright sRGB stills. Movies only supply posters, never editable scenes.
use crate::{CodecError, DecodedImage, ImageCodec};
use std::ffi::{c_char, c_void, CString};
use std::path::Path;

type Allocate = extern "C" fn(*mut c_void, usize, usize) -> *mut u8;

extern "C" {
    fn imgvwr_heic(
        bytes: *const u8,
        len: usize,
        edge: u32,
        alloc: Allocate,
        out: *mut c_void,
    ) -> bool;
    fn imgvwr_movie_frame(
        path: *const c_char,
        edge: u32,
        alloc: Allocate,
        out: *mut c_void,
    ) -> bool;
    fn imgvwr_dimensions(path: *const c_char, movie: bool, w: &mut u32, h: &mut u32) -> bool;
}

extern "C" fn allocate(out: *mut c_void, w: usize, h: usize) -> *mut u8 {
    if w == 0 || h == 0 || w > 100_000_000 / h {
        return std::ptr::null_mut();
    }
    // The native routine calls back synchronously with the pointer supplied by raster.
    let out = unsafe { &mut *out.cast::<DecodedImage>() };
    out.width = w as u32;
    out.height = h as u32;
    out.rgba = vec![255; w * h * 4];
    out.rgba.as_mut_ptr()
}

fn raster(draw: impl FnOnce(*mut c_void) -> bool) -> Result<DecodedImage, CodecError> {
    let mut image = DecodedImage {
        width: 0,
        height: 0,
        rgba: vec![],
    };
    if !draw(std::ptr::from_mut(&mut image).cast()) {
        return Err(CodecError::Decode(
            "macOS could not decode this frame".into(),
        ));
    }
    Ok(image)
}

pub(crate) struct Heic;

fn heic(bytes: &[u8], edge: u32) -> Result<DecodedImage, CodecError> {
    // ImageIO applies the container transform and EXIF together, exactly once.
    raster(|out| unsafe { imgvwr_heic(bytes.as_ptr(), bytes.len(), edge, allocate, out) })
}

impl ImageCodec for Heic {
    fn id(&self) -> &'static str {
        "imageio-heic"
    }
    fn probe(&self, ext: &str, _: &[u8]) -> bool {
        matches!(ext, "heic" | "heif")
    }
    fn decode(&self, bytes: &[u8]) -> Result<DecodedImage, CodecError> {
        heic(bytes, 0)
    }
    fn upright(&self, bytes: &[u8], edge: u32) -> Result<image::RgbaImage, CodecError> {
        heic(bytes, edge)?.into_image()
    }
}

pub(crate) fn dimensions(path: &Path, movie: bool) -> Option<(u32, u32)> {
    let path = CString::new(path.as_os_str().as_encoded_bytes()).ok()?;
    let (mut w, mut h) = (0, 0);
    unsafe { imgvwr_dimensions(path.as_ptr(), movie, &mut w, &mut h) }.then_some((w, h))
}

pub fn movie_poster(path: &Path, edge: u32) -> Result<Vec<u8>, crate::ThumbError> {
    let path =
        CString::new(path.as_os_str().as_encoded_bytes()).map_err(|_| CodecError::Unsupported)?;
    let frame = raster(|out| unsafe { imgvwr_movie_frame(path.as_ptr(), edge, allocate, out) })?;
    crate::thumbs::encode_webp(&frame.rgba, frame.width, frame.height)
}

#[cfg(test)]
mod tests {
    use crate::{CodecRegistry, ImageCrateFormat, SceneFormat};

    #[test]
    fn only_stills_are_editable_and_invalid_heic_fails_cleanly() {
        let format = ImageCrateFormat::new();
        assert!(format.probe("heic", &[]));
        assert!(format.probe("heif", &[]));
        assert!(!format.probe("mov", &[]));
        assert!(CodecRegistry::builtin()
            .upright("heic", b"broken", 512)
            .is_err());
    }
}
