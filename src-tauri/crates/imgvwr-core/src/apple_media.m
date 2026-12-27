#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>

// The Rust callback allocates the result. No native object escapes the worker's pool.
typedef uint8_t *(*Allocate)(void *, size_t, size_t);

static bool draw(CGImageRef image, Allocate allocate, void *out) {
    if (!image) return false;
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    uint8_t *pixels = allocate(out, w, h);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = pixels ? CGBitmapContextCreate(pixels, w, h, 8, 4*w, space,
        kCGImageAlphaNoneSkipLast | kCGBitmapByteOrder32Big) : NULL;
    CGColorSpaceRelease(space);
    if (!ctx) return false;
    CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), image);
    CGContextRelease(ctx);
    return true;
}

bool imgvwr_heic(const uint8_t *bytes, size_t len, unsigned edge, Allocate allocate, void *out) {
    @autoreleasepool {
        NSData *data = [NSData dataWithBytesNoCopy:(void *)bytes length:len freeWhenDone:NO];
        CGImageSourceRef src = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
        if (!src) return false;
        NSMutableDictionary *opts = [@{
            (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
            (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES
        } mutableCopy];
        if (edge) opts[(__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize] = @(edge);
        CGImageRef image = CGImageSourceCreateThumbnailAtIndex(src, CGImageSourceGetPrimaryImageIndex(src),
            (__bridge CFDictionaryRef)opts);
        CFRelease(src);
        bool ok = draw(image, allocate, out);
        if (image) CGImageRelease(image);
        return ok;
    }
}

static NSURL *fileURL(const char *path) {
    return [NSURL fileURLWithFileSystemRepresentation:path isDirectory:NO relativeToURL:nil];
}

// Synchronous AVFoundation calls run on the metadata and thumbnail workers.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
bool imgvwr_dimensions(const char *path, bool movie, unsigned *width, unsigned *height) {
    @autoreleasepool {
        if (movie) {
            AVAsset *asset = [AVURLAsset URLAssetWithURL:fileURL(path) options:nil];
            AVAssetTrack *track = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
            if (!track) return false;
            CGSize size = CGSizeApplyAffineTransform(track.naturalSize, track.preferredTransform);
            *width = round(fabs(size.width));
            *height = round(fabs(size.height));
        } else {
            CGImageSourceRef src = CGImageSourceCreateWithURL((__bridge CFURLRef)fileURL(path), NULL);
            if (!src) return false;
            NSDictionary *props = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(src,
                CGImageSourceGetPrimaryImageIndex(src), NULL));
            CFRelease(src);
            unsigned w = [props[(__bridge NSString *)kCGImagePropertyPixelWidth] unsignedIntValue];
            unsigned h = [props[(__bridge NSString *)kCGImagePropertyPixelHeight] unsignedIntValue];
            BOOL swap = [props[(__bridge NSString *)kCGImagePropertyOrientation] intValue] >= 5;
            *width = swap ? h : w;
            *height = swap ? w : h;
        }
        return *width && *height;
    }
}

bool imgvwr_movie_frame(const char *path, unsigned edge, Allocate allocate, void *out) {
    @autoreleasepool {
        AVAsset *asset = [AVURLAsset URLAssetWithURL:fileURL(path) options:nil];
        AVAssetImageGenerator *generator = [AVAssetImageGenerator assetImageGeneratorWithAsset:asset];
        generator.appliesPreferredTrackTransform = YES;
        generator.maximumSize = CGSizeMake(edge, edge);
        CGImageRef image = [generator copyCGImageAtTime:kCMTimeZero actualTime:NULL error:NULL];
        bool ok = draw(image, allocate, out);
        if (image) CGImageRelease(image);
        return ok;
    }
}
#pragma clang diagnostic pop
