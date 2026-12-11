// Original DataAid review implementation. Uses standard JavaScript APIs only.
export function decodeBmp(buffer) {
  const view = new DataView(buffer);
  const invalid = () => { throw new Error('Expected an uncompressed 24-bit Windows BMP within the size limits.'); };
  if (view.byteLength < 54 || view.getUint16(0) !== 0x424d ||
      view.getUint32(2, true) !== view.byteLength || view.getUint32(14, true) !== 40 ||
      view.getUint16(26, true) !== 1 || view.getUint16(28, true) !== 24 ||
      view.getUint32(30, true) !== 0) invalid();
  const start = view.getUint32(10, true);
  const width = view.getInt32(18, true);
  const signedHeight = view.getInt32(22, true);
  const height = Math.abs(signedHeight);
  if (start < 54 || width < 1 || width > 4096 || height < 1 || height > 4096 ||
      width * height > 4_000_000) invalid();
  const stride = Math.ceil(width * 3 / 4) * 4;
  if (start + stride * height > view.byteLength) invalid();
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    let pixel = start + (signedHeight < 0 ? y : height - 1 - y) * stride;
    for (let x = 0; x < width; x++, pixel += 3) {
      const output = (y * width + x) * 3;
      rgb[output] = view.getUint8(pixel + 2);
      rgb[output + 1] = view.getUint8(pixel + 1);
      rgb[output + 2] = view.getUint8(pixel);
    }
  }
  return { width, height, rgb };
}

export function makePdf({ width, height, rgb }) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    chunks.push(bytes);
    length += bytes.length;
  }
  function object(id, ...parts) {
    offsets.push(length);
    append(id + ' 0 obj\n');
    parts.forEach(append);
    append('\nendobj\n');
  }
  const scale = Math.min(576 / width, 756 / height, 1);
  const content = 'q ' + (width * scale).toFixed(6) + ' 0 0 ' +
    (height * scale).toFixed(6) + ' 18 18 cm /Image Do Q\n';
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
    '/Resources << /XObject << /Image 4 0 R >> >> /Contents 5 0 R >>');
  object(4, '<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 ' +
    '/Width ' + width + ' /Height ' + height + ' /Length ' + rgb.byteLength + ' >>\nstream\n',
    rgb, '\nendstream');
  object(5, '<< /Length ' + content.length + ' >>\nstream\n', content, 'endstream');
  const xref = length;
  append('xref\n0 6\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, { type: 'application/pdf' });
}

export function syntheticBmp() {
  const bytes = new Uint8Array(62);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x424d);
  view.setUint32(2, 62, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, 1, true);
  view.setInt32(22, 2, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  bytes.set([0, 0, 255, 0, 255, 0, 0, 0], 54);
  return bytes.buffer;
}
