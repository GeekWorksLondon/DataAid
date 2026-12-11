/** Dependency-free display-frame PDF. Source headers and physical scale are omitted. */
const MAX_IMAGE_BYTES = 12_000_000;
const textEncoder = new TextEncoder();

export function canExportDicomPdf(frame) {
  const channels = frame?.mode === 'L' ? 1 : frame?.mode === 'RGB' ? 3 : 0;
  return Number.isSafeInteger(frame?.width) && frame.width > 0 &&
    Number.isSafeInteger(frame?.height) && frame.height > 0 && channels > 0 &&
    frame.pixels instanceof Uint8Array && frame.width * frame.height * channels === frame.pixels.length &&
    frame.pixels.length <= MAX_IMAGE_BYTES;
}

export function exportDicomPdf(frame) {
  if (!canExportDicomPdf(frame)) throw new Error('image_pdf_limit');
  const page = [842, 595];
  const scale = Math.min(762 / frame.width, 442 / frame.height);
  const size = [scale * frame.width, scale * frame.height];
  const left = (page[0] - size[0]) / 2;
  const bottom = 46 + (442 - size[1]) / 2;
  const sourceIndex = Number.isSafeInteger(frame.frameIndex) && frame.frameIndex >= 0 ? frame.frameIndex + 1 : 1;
  const draw = [
    '0.12 0.17 0.23 rg',
    'BT /F1 22 Tf 40 552 Td (DataAid - DICOM frame preview) Tj ET',
    '0.48 0.13 0.18 rg',
    'BT /F1 12 Tf 40 526 Td (RESEARCH PROTOTYPE - NOT FOR CLINICAL USE) Tj ET',
    '0.12 0.17 0.23 rg',
    'BT /F1 10 Tf 40 505 Td (Display values only. No physical or diagnostic calibration.) Tj ET',
    'q',
    `${size[0].toFixed(5)} 0 0 ${size[1].toFixed(5)} ${left.toFixed(5)} ${bottom.toFixed(5)} cm`,
    '/Im0 Do',
    'Q',
    `BT /F1 10 Tf 40 24 Td (Frame ${sourceIndex}  |  ${frame.width} x ${frame.height} pixels) Tj ET`,
    '',
  ].join('\n');

  const parts = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const bytes = typeof value === 'string' ? textEncoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  }
  function object(id, ...body) {
    offsets[id] = length;
    append(`${id} 0 obj\n`);
    for (const part of body) append(part);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595]\n' +
    '/Resources << /Font << /F1 4 0 R >> /XObject << /Im0 6 0 R >> >> /Contents 5 0 R >>');
  object(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  object(5, `<< /Length ${draw.length} >>\nstream\n`, draw, 'endstream');
  const color = frame.mode === 'L' ? 'DeviceGray' : 'DeviceRGB';
  object(6, `<< /Type /XObject /Subtype /Image /Width ${frame.width} /Height ${frame.height}\n` +
    `/ColorSpace /${color} /BitsPerComponent 8 /Interpolate false /Length ${frame.pixels.length} >>\nstream\n`,
  frame.pixels, '\nendstream');
  const xref = length;
  append('xref\n0 7\n0000000000 65535 f \n');
  for (const at of offsets.slice(1)) append(`${String(at).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const result = new Uint8Array(length);
  let cursor = 0;
  for (const part of parts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}
