import sharp from 'sharp';

export class BadImageError extends Error {}

const ALLOWED = new Set(['jpeg', 'png', 'webp']);

/**
 * Turns an uploaded picture into a safe 512x512 WebP.
 * - The file type is decided from the bytes, never from the name or the Content-Type header.
 * - Decoding and re-encoding drops EXIF (GPS, camera) and anything hidden after the image data.
 * - The pixel limit stops "decompression bomb" files.
 */
export async function processAvatar(input: Buffer): Promise<Buffer> {
  try {
    const image = sharp(input, { limitInputPixels: 4096 * 4096, failOn: 'error' });
    const meta = await image.metadata();
    if (!meta.format || !ALLOWED.has(meta.format)) throw new BadImageError('Unsupported image type');
    return await image.rotate().resize(512, 512, { fit: 'cover' }).webp({ quality: 85 }).toBuffer();
  } catch (e) {
    if (e instanceof BadImageError) throw e;
    throw new BadImageError('Could not read the image');
  }
}
