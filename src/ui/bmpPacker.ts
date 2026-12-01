/**
 * 1-bit BMP packer for BLE transport.
 * 
 * Creates a compact BMP file from 1-bit (on/off) pixel data.
 * This format is used by the Even G2 glasses' BLE image protocol.
 * 
 * BMP format specification:
 * - Windows BMP with BITMAPINFOHEADER
 * - 1-bit color depth (2 colors: black and white)
 * - Color table: index 0 = black (off), index 1 = white (on)
 * - Rows are padded to 4-byte boundaries
 * - Top-down row order (negative height in header)
 * 
 * Reference: Even-G2-Doom's frame-converter.ts
 */

/**
 * Pack a 1-bit pixel array into a BMP file byte array.
 * 
 * @param pixels - 1-bit pixel data (0 = off, 255 = on)
 * @param width - Image width in pixels
 * @param height - Image height in pixels
 * @returns Complete BMP file as Uint8Array
 */
export function packBmp1Bit(
  pixels: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  // Calculate row dimensions
  // Each row: width pixels, packed 8 pixels per byte
  // Rows are padded to 4-byte boundaries
  const rowBits = width;
  const rowBytes = Math.ceil(rowBits / 8);
  const paddedRowBytes = Math.ceil(rowBytes / 4) * 4;
  const pixelDataSize = paddedRowBytes * height;
  
  // BMP file structure:
  // - File header: 14 bytes
  // - DIB header (BITMAPINFOHEADER): 40 bytes
  // - Color table: 8 bytes (2 entries × 4 bytes)
  // - Pixel data: variable
  const fileHeaderSize = 14;
  const dibHeaderSize = 40;
  const colorTableSize = 8;
  const pixelDataOffset = fileHeaderSize + dibHeaderSize + colorTableSize;
  const fileSize = pixelDataOffset + pixelDataSize;
  
  const bmp = new Uint8Array(fileSize);
  const view = new DataView(bmp.buffer);
  
  // ─────────────────────────────────────────────────
  // File Header (14 bytes)
  // ─────────────────────────────────────────────────
  bmp[0] = 0x42; // 'B'
  bmp[1] = 0x4D; // 'M'
  view.setUint32(2, fileSize, true);          // File size
  view.setUint16(6, 0, true);                // Reserved (0)
  view.setUint16(8, 0, true);                // Reserved (0)
  view.setUint32(10, pixelDataOffset, true); // Pixel data offset
  
  // ─────────────────────────────────────────────────
  // DIB Header - BITMAPINFOHEADER (40 bytes)
  // ─────────────────────────────────────────────────
  const dibOffset = 14;
  view.setUint32(dibOffset + 0, 40, true);           // Header size
  view.setInt32(dibOffset + 4, width, true);          // Width (positive)
  view.setInt32(dibOffset + 8, -height, true);        // Height (negative = top-down)
  view.setUint16(dibOffset + 12, 1, true);            // Color planes (must be 1)
  view.setUint16(dibOffset + 14, 1, true);            // Bits per pixel (1)
  view.setUint32(dibOffset + 16, 0, true);            // Compression (0 = none)
  view.setUint32(dibOffset + 20, pixelDataSize, true); // Image size
  view.setInt32(dibOffset + 24, 2835, true);           // X pixels per meter (~72 DPI)
  view.setInt32(dibOffset + 28, 2835, true);           // Y pixels per meter (~72 DPI)
  view.setUint32(dibOffset + 32, 2, true);             // Colors in color table
  view.setUint32(dibOffset + 36, 2, true);             // Important colors (0 = all)
  
  // ─────────────────────────────────────────────────
  // Color Table (8 bytes: 2 entries × 4 bytes)
  // ─────────────────────────────────────────────────
  const colorTableOffset = 54;
  
  // Entry 0: Black (pixel off = 0)
  bmp[colorTableOffset + 0] = 0x00; // Blue
  bmp[colorTableOffset + 1] = 0x00; // Green
  bmp[colorTableOffset + 2] = 0x00; // Red
  bmp[colorTableOffset + 3] = 0x00; // Alpha (reserved)
  
  // Entry 1: White (pixel on = 1) - will appear green on G2 micro-LED
  bmp[colorTableOffset + 4] = 0x00; // Blue
  bmp[colorTableOffset + 5] = 0xFF; // Green (G2 micro-LED color)
  bmp[colorTableOffset + 6] = 0x00; // Red
  bmp[colorTableOffset + 7] = 0x00; // Alpha (reserved)
  
  // ─────────────────────────────────────────────────
  // Pixel Data
  // ─────────────────────────────────────────────────
  const dataOffset = pixelDataOffset;
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixelIdx = y * width + x;
      
      // Only write pixels that are "on"
      if (pixels[pixelIdx] > 0) {
        const byteIdx = dataOffset + y * paddedRowBytes + Math.floor(x / 8);
        const bitIdx = 7 - (x % 8); // MSB first
        bmp[byteIdx] |= (1 << bitIdx);
      }
    }
  }
  
  return bmp;
}

/**
 * Create a 1-bit BMP from a canvas element.
 * 
 * @param canvas - Source canvas with rendered content
 * @param targetWidth - Target width for the BMP
 * @param targetHeight - Target height for the BMP
 * @returns BMP file bytes ready for BLE transport
 */
export function canvasToBmp1Bit(
  canvas: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number
): Uint8Array {
  // Create temporary canvas for scaling
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = targetWidth;
  tempCanvas.height = targetHeight;
  const tempCtx = tempCanvas.getContext('2d');
  
  if (!tempCtx) {
    throw new Error('Could not create temporary canvas context');
  }
  
  // Scale source to target size
  tempCtx.imageSmoothingEnabled = false; // Sharp scaling for pixel art
  tempCtx.drawImage(canvas, 0, 0, targetWidth, targetHeight);
  
  // Get pixel data
  const imageData = tempCtx.getImageData(0, 0, targetWidth, targetHeight);
  const rgba = new Uint8Array(imageData.data.buffer);
  
  // Convert to greyscale (simple average for speed)
  const grey = new Uint8Array(targetWidth * targetHeight);
  for (let i = 0; i < targetWidth * targetHeight; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    grey[i] = Math.round((r + g + b) / 3);
  }
  
  // Simple threshold dithering
  const mono = new Uint8Array(targetWidth * targetHeight);
  for (let i = 0; i < grey.length; i++) {
    mono[i] = grey[i] >= 128 ? 255 : 0;
  }
  
  // Pack into BMP
  return packBmp1Bit(mono, targetWidth, targetHeight);
}

/**
 * Create a test pattern BMP for debugging.
 * 
 * @param width - Width in pixels
 * @param height - Height in pixels
 * @param pattern - 'checkerboard', 'gradient', 'bars'
 * @returns BMP file bytes
 */
export function createTestPatternBmp(
  width: number,
  height: number,
  pattern: 'checkerboard' | 'gradient' | 'bars' = 'checkerboard'
): Uint8Array {
  const pixels = new Uint8Array(width * height);
  
  switch (pattern) {
    case 'checkerboard': {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          // 8x8 checkerboard pattern
          const blockX = Math.floor(x / 8);
          const blockY = Math.floor(y / 8);
          pixels[idx] = (blockX + blockY) % 2 === 0 ? 255 : 0;
        }
      }
      break;
    }
    
    case 'gradient': {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          // Horizontal gradient
          pixels[idx] = Math.floor((x / width) * 255);
        }
      }
      break;
    }
    
    case 'bars': {
      const barHeight = Math.floor(height / 4);
      const barWidth = Math.floor(width / 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          const barIdx = Math.floor(y / barHeight);
          const colIdx = Math.floor(x / barWidth);
          // Vertical bars with varying intensity
          pixels[idx] = ((barIdx + colIdx) % 2) * 255;
        }
      }
      break;
    }
  }
  
  return packBmp1Bit(pixels, width, height);
}

/**
 * Calculate estimated BLE transmission time.
 * 
 * @param bmpSizeBytes - Size of BMP data in bytes
 * @param bleRateKBps - BLE transfer rate (default 100 KB/s)
 * @returns Estimated time in milliseconds
 */
export function estimateTransmitTimeMs(
  bmpSizeBytes: number,
  bleRateKBps: number = 100
): number {
  return (bmpSizeBytes / (bleRateKBps * 1024)) * 1000;
}

/**
 * Calculate max achievable FPS given BMP size and BLE rate.
 * 
 * @param bmpSizeBytes - Size of BMP data in bytes
 * @param bleRateKBps - BLE transfer rate (default 100 KB/s)
 * @returns Maximum FPS
 */
export function maxFpsForBmpSize(
  bmpSizeBytes: number,
  bleRateKBps: number = 100
): number {
  const bytesPerSecond = bleRateKBps * 1024;
  return Math.floor(bytesPerSecond / bmpSizeBytes);
}

/**
 * Get BMP file information for debugging.
 */
export interface BmpInfo {
  width: number;
  height: number;
  fileSize: number;
  estimatedTransmitMs: number;
  maxFps: number;
}

/**
 * Parse BMP header to extract dimensions.
 */
export function parseBmpInfo(bmp: Uint8Array): BmpInfo | null {
  if (bmp.length < 14 || bmp[0] !== 0x42 || bmp[1] !== 0x4D) {
    return null; // Not a valid BMP
  }
  
  const view = new DataView(bmp.buffer);
  const fileSize = view.getUint32(2, true);
  const pixelOffset = view.getUint32(10, true);
  
  // Read DIB header
  const width = view.getInt32(14 + 4, true);
  const height = Math.abs(view.getInt32(14 + 8, true));
  
  const estimatedTransmitMs = estimateTransmitTimeMs(fileSize);
  const maxFps = maxFpsForBmpSize(fileSize);
  
  return {
    width,
    height,
    fileSize,
    estimatedTransmitMs,
    maxFps,
  };
}
