/** Deterministic, metadata-free PNG capture of a decoded DICOM frame. */

const SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_FRAME_BYTES = 32 * 1024 * 1024;

export class DicomPngError extends Error {
  constructor(code) {
    super(code);
    this.name = 'DicomPngError';
    this.code = code;
  }
}

function fail(code) { throw new DicomPngError(code); }

function u32(value) {
  return Uint8Array.from([(value >>> 24) & 255, (value >>> 16) & 255,
    (value >>> 8) & 255, value & 255]);
}

function concat(parts) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let crc = i;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  CRC_TABLE[i] = crc >>> 0;
}

function crc32(parts) {
  let crc = 0xffffffff;
  for (const part of parts) {
    for (const byte of part) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  return concat([u32(data.length), type, data, u32(crc32([type, data]))]);
}

function adler32(data) {
  let a = 1;
  let b = 0;
  // Chunking bounds integer intermediates before modular reduction.
  for (let start = 0; start < data.length; start += 5552) {
    const end = Math.min(data.length, start + 5552);
    for (let i = start; i < end; i += 1) {
      a += data[i];
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function zlibStored(data) {
  // RFC 1950 zlib wrapper around RFC 1951 uncompressed DEFLATE blocks.
  const blocks = Math.ceil(data.length / 65535);
  const out = new Uint8Array(2 + blocks * 5 + data.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let write = 2;
  let read = 0;
  for (let block = 0; block < blocks; block += 1) {
    const length = Math.min(65535, data.length - read);
    const inverted = (~length) & 0xffff;
    out[write++] = block === blocks - 1 ? 1 : 0;
    out[write++] = length & 255;
    out[write++] = length >>> 8;
    out[write++] = inverted & 255;
    out[write++] = inverted >>> 8;
    out.set(data.subarray(read, read + length), write);
    write += length;
    read += length;
  }
  out.set(u32(adler32(data)), write);
  return out;
}

/**
 * `raw16:false` saves exact 8-bit *display* pixels. `raw16:true` saves unsigned
 * stored 16-bit samples, before window/rescale/inversion. No source metadata
 * is embedded. The original DICOM remains the archival source.
 */
export function exportDicomPng(frame, { raw16 = false } = {}) {
  if (!frame || !Number.isSafeInteger(frame.width) || !Number.isSafeInteger(frame.height) ||
      frame.width < 1 || frame.height < 1 || frame.width > 16384 || frame.height > 16384 ||
      (frame.mode !== 'L' && frame.mode !== 'RGB') || typeof raw16 !== 'boolean') {
    fail('invalid_png_layout');
  }
  const count = frame.width * frame.height;
  const channels = frame.mode === 'L' ? 1 : 3;
  if (count * (raw16 ? 2 : channels) > MAX_FRAME_BYTES) fail('frame_size_limit');
  let pixels;
  let bitDepth;
  if (raw16) {
    if (frame.mode !== 'L' || frame.raw16Available !== true || frame.bitsAllocated !== 16 ||
        frame.pixelRepresentation !== 0 || !(frame.nativeSamples instanceof Int32Array) ||
        frame.nativeSamples.length !== count) fail('raw16_unavailable');
    pixels = new Uint8Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      const value = frame.nativeSamples[i];
      if (value < 0 || value > 65535) fail('invalid_native_sample');
      pixels[i * 2] = value >>> 8;
      pixels[i * 2 + 1] = value & 255;
    }
    bitDepth = 16;
  } else {
    if (!(frame.pixels instanceof Uint8Array) || frame.pixels.length !== count * channels) {
      fail('invalid_frame_bytes');
    }
    pixels = frame.pixels;
    bitDepth = 8;
  }
  if (pixels.length > MAX_FRAME_BYTES) fail('frame_size_limit');
  const rowBytes = frame.width * (raw16 ? 2 : channels);
  const scanlines = new Uint8Array((rowBytes + 1) * frame.height);
  for (let row = 0; row < frame.height; row += 1) {
    scanlines.set(pixels.subarray(row * rowBytes, (row + 1) * rowBytes),
      row * (rowBytes + 1) + 1);
  }
  const ihdr = concat([u32(frame.width), u32(frame.height),
    Uint8Array.from([bitDepth, channels === 1 ? 0 : 2, 0, 0, 0])]);
  const typeIHDR = Uint8Array.from([73, 72, 68, 82]);
  const typeIDAT = Uint8Array.from([73, 68, 65, 84]);
  const typeIEND = Uint8Array.from([73, 69, 78, 68]);
  return concat([SIGNATURE, chunk(typeIHDR, ihdr),
    chunk(typeIDAT, zlibStored(scanlines)), chunk(typeIEND, new Uint8Array())]);
}
