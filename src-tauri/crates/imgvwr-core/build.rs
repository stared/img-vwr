fn main() {
    println!("cargo:rerun-if-changed=src/apple_media.m");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("src/apple_media.m")
            .flag("-fobjc-arc")
            .compile("apple_media");
        for framework in ["Foundation", "ImageIO", "CoreGraphics", "AVFoundation", "CoreMedia"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
}
