/**
 * Bounded, read-only DICOM Part 10 image adapter for an offline browser.
 * No I/O or network calls. Only native uncompressed 8/16-bit monochrome and
 * 8-bit RGB images are decoded. Returned inspection fields contain no free
 * text, identifiers, private tags or source name. Research use only.
 */

export const MAX_DICOM_INPUT_BYTES = 256 * 1024 * 1024;
const MAX_HEADER_BYTES = 64 * 1024 * 1024;
const MAX_ELEMENTS = 100_000;
const MAX_SEQUENCE_DEPTH = 16;
const MAX_FIELD_BYTES = 16_384;
const MAX_FRAME_BYTES = 32 * 1024 * 1024;
const MAX_FRAMES = 10_000;
const LONG_VR = new Set(['OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'UC', 'UR', 'UT', 'UN', 'UV']);

const tag = (group, element) => group * 65536 + element;
const PIXEL_DATA = tag(0x7fe0, 0x0010);
const FLOAT_PIXEL_DATA = new Set([tag(0x7fe0, 0x0008), tag(0x7fe0, 0x0009)]);
const ITEM = tag(0xfffe, 0xe000);
const ITEM_END = tag(0xfffe, 0xe00d);
const SEQ_END = tag(0xfffe, 0xe0dd);
const FRAME_TIME = tag(0x0018, 0x1063);
const FRAME_TIME_VECTOR = tag(0x0018, 0x1065);

const TRANSFER_SYNTAXES = new Map([
  ['1.2.840.10008.1.2', ['implicit_vr_little_endian', true, false]],
  ['1.2.840.10008.1.2.1', ['explicit_vr_little_endian', true, true]],
  ['1.2.840.10008.1.2.2', ['explicit_vr_big_endian_retired', false, true]],
]);
const UNSUPPORTED_SYNTAXES = new Map([
  ['1.2.840.10008.1.2.5', 'rle_lossless'],
  ['1.2.840.10008.1.2.4.50', 'jpeg_baseline_8_bit'],
  ['1.2.840.10008.1.2.4.80', 'jpeg_ls_lossless'],
  ['1.2.840.10008.1.2.4.81', 'jpeg_ls_near_lossless'],
  ['1.2.840.10008.1.2.4.90', 'jpeg_2000_lossless'],
  ['1.2.840.10008.1.2.4.91', 'jpeg_2000'],
]);
const SOP_CLASSES = new Map([
  ['1.2.840.10008.5.1.4.1.1.2', 'CT Image'],
  ['1.2.840.10008.5.1.4.1.1.2.1', 'Enhanced CT Image'],
  ['1.2.840.10008.5.1.4.1.1.4', 'MR Image'],
  ['1.2.840.10008.5.1.4.1.1.4.1', 'Enhanced MR Image'],
  ['1.2.840.10008.5.1.4.1.1.6.1', 'US Image'],
  ['1.2.840.10008.5.1.4.1.1.3.1', 'US Multi-frame Image'],
  ['1.2.840.10008.5.1.4.1.1.1', 'Computed Radiography Image'],
  ['1.2.840.10008.5.1.4.1.1.1.1', 'Digital X-Ray Image for Presentation'],
  ['1.2.840.10008.5.1.4.1.1.1.1.1', 'Digital X-Ray Image for Processing'],
  ['1.2.840.10008.5.1.4.1.1.1.2', 'Digital Mammography Image for Presentation'],
  ['1.2.840.10008.5.1.4.1.1.1.2.1', 'Digital Mammography Image for Processing'],
  ['1.2.840.10008.5.1.4.1.1.1.3', 'Digital Intra-Oral X-Ray for Presentation'],
  ['1.2.840.10008.5.1.4.1.1.1.3.1', 'Digital Intra-Oral X-Ray for Processing'],
  ['1.2.840.10008.5.1.4.1.1.12.1', 'X-Ray Angiographic Image'],
  ['1.2.840.10008.5.1.4.1.1.12.1.1', 'Enhanced X-Ray Angiographic Image'],
  ['1.2.840.10008.5.1.4.1.1.12.2', 'X-Ray Radiofluoroscopic Image'],
  ['1.2.840.10008.5.1.4.1.1.12.2.1', 'Enhanced X-Ray Radiofluoroscopic Image'],
  ['1.2.840.10008.5.1.4.1.1.20', 'Nuclear Medicine Image'],
  ['1.2.840.10008.5.1.4.1.1.128', 'PET Image'],
  ['1.2.840.10008.5.1.4.1.1.7', 'Secondary Capture Image'],
]);
const ENHANCED_SOPS = new Set([
  '1.2.840.10008.5.1.4.1.1.2.1',
  '1.2.840.10008.5.1.4.1.1.4.1',
  '1.2.840.10008.5.1.4.1.1.12.1.1',
  '1.2.840.10008.5.1.4.1.1.12.2.1',
]);
const MODALITIES = new Set(['US', 'MR', 'CT', 'CR', 'DX', 'XA', 'RF', 'MG', 'NM', 'PT',
  'OT', 'SC', 'XC', 'IO', 'PX', 'ES', 'ECG', 'SR', 'SEG', 'REG']);
const PHOTOMETRIC = new Set(['MONOCHROME1', 'MONOCHROME2', 'RGB', 'PALETTE COLOR',
  'YBR_FULL', 'YBR_FULL_422', 'YBR_PARTIAL_420', 'YBR_PARTIAL_422', 'ARGB', 'HSV']);
const WANTED = new Set([
  tag(0x0008, 0x0016), tag(0x0008, 0x0060), tag(0x0008, 0x2142), tag(0x0008, 0x2143),
  FRAME_TIME, FRAME_TIME_VECTOR, tag(0x0018, 0x1066),
  tag(0x0020, 0x0032), tag(0x0020, 0x0037),
  tag(0x0028, 0x0002), tag(0x0028, 0x0004), tag(0x0028, 0x0006),
  tag(0x0028, 0x0008), tag(0x0028, 0x0009), tag(0x0028, 0x0010),
  tag(0x0028, 0x0011), tag(0x0028, 0x0030), tag(0x0028, 0x0034),
  tag(0x0028, 0x0100), tag(0x0028, 0x0101), tag(0x0028, 0x0102),
  tag(0x0028, 0x0103), tag(0x0028, 0x1050), tag(0x0028, 0x1051),
  tag(0x0028, 0x1052), tag(0x0028, 0x1053), tag(0x0028, 0x1056),
  tag(0x0028, 0x2110), tag(0x2050, 0x0020),
]);

export class DicomBrowserError extends Error {
  constructor(code, status = 'invalid', kind = 'dicom') {
    super(code);
    this.name = 'DicomBrowserError';
    this.code = code;
    this.status = status;
    this.kind = kind;
  }
}

function fail(code, status = 'invalid', kind = 'dicom') {
  throw new DicomBrowserError(code, status, kind);
}

function inputBytes(input) {
  if (!(input instanceof Uint8Array) ||
      (typeof SharedArrayBuffer !== 'undefined' && input.buffer instanceof SharedArrayBuffer)) {
    fail('invalid_input', 'invalid', 'unknown');
  }
  if (input.byteLength > MAX_DICOM_INPUT_BYTES) fail('input_size_limit', 'unsupported', 'unknown');
  return input;
}

function ascii(bytes) {
  if (bytes === undefined) return null;
  let end = bytes.length;
  while (end > 0 && (bytes[end - 1] === 0 || bytes[end - 1] === 32)) end -= 1;
  let start = 0;
  while (start < end && bytes[start] === 32) start += 1;
  let text = '';
  for (let i = start; i < end; i += 1) {
    if (bytes[i] < 32 || bytes[i] > 126) return null;
    text += String.fromCharCode(bytes[i]);
  }
  return text;
}

function uid(bytes) {
  const value = ascii(bytes);
  return value && value.length <= 64 && /^\d+(?:\.\d+)*$/.test(value) ? value : null;
}

function integer(bytes) {
  const value = ascii(bytes);
  if (value === null || !/^[+-]?\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function decimals(bytes, expected = null) {
  const value = ascii(bytes);
  if (value === null || !value) return null;
  const parts = value.split('\\');
  if (expected !== null && parts.length !== expected) return null;
  if (parts.length > MAX_FRAMES) return null;
  const result = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(trimmed)) return null;
    const number = Number(trimmed);
    if (!Number.isFinite(number)) return null;
    result.push(number);
  }
  return result;
}

function us(bytes, littleEndian) {
  if (!bytes || bytes.length !== 2) return null;
  return littleEndian ? bytes[0] + bytes[1] * 256 : bytes[1] + bytes[0] * 256;
}

function at(bytes, littleEndian) {
  if (!bytes || bytes.length % 4 !== 0) return null;
  const values = [];
  for (let i = 0; i < bytes.length; i += 4) {
    const group = us(bytes.subarray(i, i + 2), littleEndian);
    const element = us(bytes.subarray(i + 2, i + 4), littleEndian);
    values.push(tag(group, element));
  }
  return values;
}

function frameTiming(values, littleEndian, frames) {
  const pointer = at(values.get(tag(0x0028, 0x0009)), littleEndian);
  const delayTag = tag(0x0018, 0x1066);
  const delayValue = values.has(delayTag) ? decimals(values.get(delayTag), 1) : [0];
  const delay = delayValue?.[0];
  if (delay === undefined || delay < 0) return [null, 'invalid'];
  if (frames === 1) return [[delay], 'single_frame'];
  if (pointer?.length === 1 && pointer[0] === FRAME_TIME) {
    const step = decimals(values.get(FRAME_TIME), 1)?.[0];
    if (step === undefined || step <= 0) return [null, 'invalid'];
    const times = Array.from({ length: frames }, (_, i) => delay + step * i);
    return times.every(Number.isFinite) ? [times, 'frame_time'] : [null, 'invalid'];
  }
  if (pointer?.length === 1 && pointer[0] === FRAME_TIME_VECTOR) {
    const vector = decimals(values.get(FRAME_TIME_VECTOR), frames);
    if (!vector || vector[0] !== 0 || vector.slice(1).some((step) => step <= 0)) {
      return [null, 'invalid'];
    }
    let elapsed = delay;
    const times = [];
    for (const step of vector) {
      elapsed += step;
      if (!Number.isFinite(elapsed)) return [null, 'invalid'];
      times.push(elapsed);
    }
    return [times, 'frame_time_vector'];
  }
  return [null, 'missing_or_unrecognized'];
}

function classifyNondicom(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4) {
    return { kind: 'archive', status: 'unsupported', reasonCode: 'archive_not_opened' };
  }
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 &&
      bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return { kind: 'pdf', status: 'unsupported', reasonCode: 'pdf_input_not_implemented' };
  }
  if ((bytes[0] === 0x4d && bytes[1] === 0x5a) ||
      (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46)) {
    return { kind: 'executable', status: 'unsupported', reasonCode: 'executable_not_opened' };
  }
  return { kind: 'unknown', status: 'unsupported', reasonCode: 'not_dicom_part10' };
}

function parse(input) {
  const bytes = inputBytes(input);
  const size = bytes.length;
  if (size < 132 || bytes[128] !== 0x44 || bytes[129] !== 0x49 ||
      bytes[130] !== 0x43 || bytes[131] !== 0x4d) {
    return { info: classifyNondicom(bytes) };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const context = { count: 0 };
  function header(offset, littleEndian, explicit) {
    if (offset + 8 > size) fail('truncated_element_header');
    const group = view.getUint16(offset, littleEndian);
    const element = view.getUint16(offset + 2, littleEndian);
    const key = tag(group, element);
    if (group === 0xfffe) {
      return { key, vr: null, length: view.getUint32(offset + 4, littleEndian),
        valueOffset: offset + 8 };
    }
    if (!explicit) {
      return { key, vr: null, length: view.getUint32(offset + 4, littleEndian),
        valueOffset: offset + 8 };
    }
    const a = bytes[offset + 4];
    const b = bytes[offset + 5];
    if (a < 65 || a > 90 || b < 65 || b > 90) fail('invalid_vr');
    const vr = String.fromCharCode(a, b);
    if (LONG_VR.has(vr)) {
      if (offset + 12 > size) fail('truncated_element_header');
      if (bytes[offset + 6] !== 0 || bytes[offset + 7] !== 0) fail('invalid_vr_reserved');
      return { key, vr, length: view.getUint32(offset + 8, littleEndian),
        valueOffset: offset + 12 };
    }
    return { key, vr, length: view.getUint16(offset + 6, littleEndian),
      valueOffset: offset + 8 };
  }
  function next(element) {
    const end = element.valueOffset + element.length;
    if (end > size) fail('truncated_element');
    return end;
  }
  function skipUndefined(offset, ending, littleEndian, explicit, depth) {
    if (depth > MAX_SEQUENCE_DEPTH) fail('sequence_depth_limit', 'unsupported');
    let cursor = offset;
    while (cursor < size) {
      if (cursor > MAX_HEADER_BYTES + 132) fail('header_size_limit', 'unsupported');
      context.count += 1;
      if (context.count > MAX_ELEMENTS) fail('element_count_limit', 'unsupported');
      const element = header(cursor, littleEndian, explicit);
      if (element.key === ending) {
        if (element.length !== 0) fail('invalid_sequence_delimiter');
        return element.valueOffset;
      }
      if (element.key === ITEM_END || element.key === SEQ_END) fail('unexpected_delimiter');
      if (element.length === 0xffffffff) {
        cursor = skipUndefined(element.valueOffset,
          element.key === ITEM ? ITEM_END : SEQ_END, littleEndian, explicit, depth + 1);
      } else {
        cursor = next(element);
      }
    }
    fail('unterminated_sequence');
  }

  let offset = 132;
  let transferUid = null;
  let sopUid = null;
  while (offset < size) {
    if (offset > MAX_HEADER_BYTES + 132) fail('header_size_limit', 'unsupported');
    if (offset + 2 > size) fail('truncated_element_header');
    if (view.getUint16(offset, true) !== 0x0002) break;
    const element = header(offset, true, true);
    context.count += 1;
    if (context.count > MAX_ELEMENTS) fail('element_count_limit', 'unsupported');
    if (element.length === 0xffffffff) fail('invalid_file_meta');
    const end = next(element);
    if (element.key === tag(0x0002, 0x0002) || element.key === tag(0x0002, 0x0010)) {
      if (element.length > MAX_FIELD_BYTES) fail('invalid_file_meta');
      const value = uid(bytes.subarray(element.valueOffset, end));
      if (element.key === tag(0x0002, 0x0002)) sopUid = value;
      else transferUid = value;
    }
    offset = end;
  }
  const metaSop = sopUid;
  let sopClass = SOP_CLASSES.get(sopUid) ?? (sopUid ? 'Other DICOM object' : null);
  if (sopUid === '1.2.840.10008.1.3.10') {
    return { info: { kind: 'dicomdir', status: 'unsupported', reasonCode: 'dicomdir_index_only',
      sopClass: 'DICOMDIR' } };
  }
  if (sopUid === '1.2.840.10008.5.1.4.1.1.104.1') {
    return { info: { kind: 'dicom', status: 'unsupported',
      reasonCode: 'encapsulated_document_not_opened', sopClass: 'Encapsulated PDF' } };
  }
  const syntax = TRANSFER_SYNTAXES.get(transferUid);
  if (!syntax) {
    return { info: { kind: 'dicom', status: 'unsupported',
      reasonCode: 'transfer_syntax_unsupported',
      transferSyntax: UNSUPPORTED_SYNTAXES.get(transferUid) ?? 'other_or_missing', sopClass } };
  }
  const [transferSyntax, littleEndian, explicit] = syntax;
  const values = new Map();
  let usRegionCalibrationPresent = false;
  let unappliedLut = false;
  let overlayPresent = false;
  let iccPresent = false;
  let paddingPresent = false;
  let extendedOffsetPresent = false;
  let pixelOffset = null;
  let pixelLength = null;
  let floatPixel = false;
  let previousTag = null;
  while (offset < size) {
    if (offset > MAX_HEADER_BYTES + 132) fail('header_size_limit', 'unsupported');
    context.count += 1;
    if (context.count > MAX_ELEMENTS) fail('element_count_limit', 'unsupported');
    const element = header(offset, littleEndian, explicit);
    if (previousTag !== null && element.key <= previousTag) fail('dataset_tag_order_invalid');
    previousTag = element.key;
    if (element.key === tag(0x0018, 0x6011)) usRegionCalibrationPresent = true;
    if ([tag(0x0028, 0x3000), tag(0x0028, 0x3010), tag(0x2050, 0x0010)].includes(element.key)) {
      unappliedLut = true;
    }
    if (Math.floor(element.key / 65536) >= 0x6000 &&
        Math.floor(element.key / 65536) <= 0x60ff) overlayPresent = true;
    if (element.key === tag(0x0028, 0x2000)) iccPresent = true;
    if (element.key === tag(0x0028, 0x0120) || element.key === tag(0x0028, 0x0121)) paddingPresent = true;
    if (element.key === tag(0x7fe0, 0x0001) || element.key === tag(0x7fe0, 0x0002)) {
      extendedOffsetPresent = true;
    }
    if (element.key === PIXEL_DATA || FLOAT_PIXEL_DATA.has(element.key)) {
      pixelOffset = element.valueOffset;
      pixelLength = element.length;
      floatPixel = FLOAT_PIXEL_DATA.has(element.key);
      if (pixelLength !== 0xffffffff && pixelOffset + pixelLength > size) fail('truncated_pixel_data');
      break;
    }
    if (element.length === 0xffffffff) {
      offset = skipUndefined(element.valueOffset, SEQ_END, littleEndian, explicit, 0);
    } else {
      const end = next(element);
      if (WANTED.has(element.key)) {
        if (values.has(element.key)) fail('duplicate_image_attribute');
        if (element.length > MAX_FIELD_BYTES) fail('field_size_limit', 'unsupported');
        values.set(element.key, bytes.subarray(element.valueOffset, end));
      }
      offset = end;
    }
  }
  const datasetSop = uid(values.get(tag(0x0008, 0x0016)));
  if (metaSop !== null && datasetSop !== null && metaSop !== datasetSop) fail('sop_class_mismatch');
  if (sopUid === null) sopUid = datasetSop;
  sopClass = SOP_CLASSES.get(sopUid) ?? (sopUid ? 'Other DICOM object' : null);
  if (sopUid === '1.2.840.10008.1.3.10') {
    return { info: { kind: 'dicomdir', status: 'unsupported', reasonCode: 'dicomdir_index_only',
      transferSyntax, sopClass: 'DICOMDIR' } };
  }

  const readUS = (group, element) => us(values.get(tag(group, element)), littleEndian);
  const readText = (group, element) => ascii(values.get(tag(group, element)));
  const width = readUS(0x0028, 0x0011);
  const height = readUS(0x0028, 0x0010);
  const samplesPerPixel = readUS(0x0028, 0x0002);
  const bitsAllocated = readUS(0x0028, 0x0100);
  const bitsStored = readUS(0x0028, 0x0101);
  const highBit = readUS(0x0028, 0x0102);
  const pixelRepresentation = readUS(0x0028, 0x0103);
  const planarConfiguration = readUS(0x0028, 0x0006);
  const photoRaw = readText(0x0028, 0x0004);
  const photometric = PHOTOMETRIC.has(photoRaw) ? photoRaw : (photoRaw ? 'OTHER' : null);
  const framesTag = tag(0x0028, 0x0008);
  const frames = values.has(framesTag) ? integer(values.get(framesTag)) : 1;
  const trimStartTag = tag(0x0008, 0x2142);
  const trimStopTag = tag(0x0008, 0x2143);
  const startTrim = values.has(trimStartTag) ? integer(values.get(trimStartTag)) : null;
  const stopTrim = values.has(trimStopTag) ? integer(values.get(trimStopTag)) : null;
  const [frameTimesMs, timingStatus] = frames !== null && frames >= 1 && frames <= MAX_FRAMES
    ? frameTiming(values, littleEndian, frames) : [null, 'invalid'];
  let pixelSpacing = decimals(values.get(tag(0x0028, 0x0030)), 2);
  if (pixelSpacing?.some((value) => value <= 0)) pixelSpacing = null;
  const imagePosition = decimals(values.get(tag(0x0020, 0x0032)), 3);
  const imageOrientation = decimals(values.get(tag(0x0020, 0x0037)), 6);
  const aspect = readText(0x0028, 0x0034)?.split('\\') ?? [];
  const pixelAspectRatio = aspect.length === 2 && aspect.every((part) =>
    /^\d+$/.test(part) && Number.isSafeInteger(Number(part)) && Number(part) > 0)
    ? aspect.map(Number) : null;
  const modalityRaw = readText(0x0008, 0x0060);
  const modality = MODALITIES.has(modalityRaw) ? modalityRaw : null;
  const lossyText = readText(0x0028, 0x2110);
  const lossy = lossyText === '01' ? true : lossyText === '00' ? false : null;
  const geometryStatus = usRegionCalibrationPresent
    ? 'us_region_calibration_not_applied' : 'top_level_only_unverified';
  const slopeTag = tag(0x0028, 0x1053);
  const interceptTag = tag(0x0028, 0x1052);
  if (values.has(slopeTag) !== values.has(interceptTag)) fail('invalid_rescale');
  const slope = values.has(slopeTag) ? decimals(values.get(slopeTag), 1)?.[0] : 1;
  const intercept = values.has(interceptTag) ? decimals(values.get(interceptTag), 1)?.[0] : 0;
  if (slope === undefined || intercept === undefined) fail('invalid_rescale');
  const centerTag = tag(0x0028, 0x1050);
  const widthTag = tag(0x0028, 0x1051);
  if (values.has(centerTag) !== values.has(widthTag)) fail('invalid_window');
  const centers = values.has(centerTag) ? decimals(values.get(centerTag)) : null;
  const widths = values.has(widthTag) ? decimals(values.get(widthTag)) : null;
  if (values.has(centerTag) && (!centers || !widths || centers.length !== widths.length ||
      widths.some((value) => value < 1))) fail('invalid_window');
  const windowCenter = centers?.[0] ?? null;
  const windowWidth = widths?.[0] ?? null;

  const common = {
    kind: 'dicom', transferSyntax, modality, sopClass, width, height, frames,
    bitsAllocated, bitsStored, pixelRepresentation, photometric, samplesPerPixel,
    planarConfiguration, frameTimesMs, timingStatus, startTrim, stopTrim,
    pixelSpacing, pixelAspectRatio, imagePosition, imageOrientation,
    usRegionCalibrationPresent, geometryStatus, lossy,
    raw16Available: bitsAllocated === 16 && pixelRepresentation === 0 && samplesPerPixel === 1 &&
      (photometric === 'MONOCHROME1' || photometric === 'MONOCHROME2'),
  };
  const finish = (status, reasonCode) => ({ info: { ...common, status, reasonCode },
    pixelOffset, pixelLength, littleEndian, highBit, slope, intercept,
    windowCenter, windowWidth });

  if (pixelOffset === null) return finish('unsupported', 'no_pixel_data');
  if (pixelLength !== 0xffffffff && pixelOffset + pixelLength < size) {
    let trailing;
    try { trailing = header(pixelOffset + pixelLength, littleEndian, explicit); }
    catch { return finish('unsupported', 'trailing_data_unsupported'); }
    if (trailing.key !== tag(0xfffc, 0xfffc) || trailing.length === 0xffffffff ||
        trailing.valueOffset + trailing.length !== size) {
      return finish('unsupported', 'trailing_data_unsupported');
    }
  }
  if (!SOP_CLASSES.has(sopUid)) return finish('unsupported', 'sop_class_unsupported');
  if (ENHANCED_SOPS.has(sopUid)) return finish('unsupported', 'enhanced_multiframe_unverified');
  if (floatPixel) return finish('unsupported', 'float_pixel_data_unsupported');
  if (unappliedLut) return finish('unsupported', 'lut_or_presentation_unsupported');
  if (overlayPresent) return finish('unsupported', 'overlay_unsupported');
  if (iccPresent) return finish('unsupported', 'icc_profile_unsupported');
  if (paddingPresent) return finish('unsupported', 'pixel_padding_unsupported');
  if (extendedOffsetPresent) return finish('unsupported', 'extended_offset_table_unsupported');
  const presentationShapeTag = tag(0x2050, 0x0020);
  const presentationShape = readText(0x2050, 0x0020);
  if (values.has(presentationShapeTag) &&
      presentationShape !== (photometric === 'MONOCHROME1' ? 'INVERSE' : 'IDENTITY')) {
    return finish('unsupported', 'presentation_lut_shape_unsupported');
  }
  const voiFunctionTag = tag(0x0028, 0x1056);
  const voiFunction = readText(0x0028, 0x1056);
  if (values.has(voiFunctionTag) && voiFunction !== 'LINEAR') {
    return finish('unsupported', 'voi_function_unsupported');
  }
  if (!width || !height || !frames || frames > MAX_FRAMES || !samplesPerPixel || !bitsAllocated) {
    return finish('invalid', 'invalid_image_dimensions');
  }
  if (![8, 16].includes(bitsAllocated) || !bitsStored || highBit === null) {
    return finish('unsupported', 'pixel_layout_unsupported');
  }
  if (bitsStored > bitsAllocated || bitsStored < 1 || highBit >= bitsAllocated ||
      highBit + 1 < bitsStored) return finish('invalid', 'invalid_pixel_bits');
  if (pixelRepresentation !== 0 && pixelRepresentation !== 1) {
    return finish('invalid', 'invalid_pixel_representation');
  }
  if (photometric === 'MONOCHROME1' || photometric === 'MONOCHROME2') {
    if (samplesPerPixel !== 1) return finish('unsupported', 'photometric_layout_unsupported');
  } else if (photometric === 'RGB') {
    if (samplesPerPixel !== 3 || bitsAllocated !== 8 || bitsStored !== 8 || highBit !== 7 ||
        pixelRepresentation !== 0 || ![0, 1].includes(planarConfiguration)) {
      return finish('unsupported', 'photometric_layout_unsupported');
    }
  } else return finish('unsupported', 'photometric_unsupported');
  if ((startTrim !== null && !(startTrim >= 1 && startTrim <= frames)) ||
      (stopTrim !== null && !(stopTrim >= 1 && stopTrim <= frames)) ||
      (startTrim !== null && stopTrim !== null && startTrim > stopTrim)) {
    return finish('invalid', 'invalid_trim');
  }
  const frameBytes = width * height * samplesPerPixel * (bitsAllocated / 8);
  if (frameBytes > MAX_FRAME_BYTES) return finish('unsupported', 'frame_size_limit');
  if (pixelLength === 0xffffffff) return finish('unsupported', 'encapsulated_pixel_data_unsupported');
  const expected = frameBytes * frames;
  if (pixelLength !== expected && pixelLength !== expected + (expected & 1)) {
    return finish('invalid', 'pixel_length_mismatch');
  }
  return finish('viewable', 'ok');
}

/** Safe structure and format identification; never returns DICOM free text. */
export function inspectDicom(input) {
  try { return parse(input).info; }
  catch (error) {
    if (error instanceof DicomBrowserError) {
      return { kind: error.kind, status: error.status, reasonCode: error.code };
    }
    return { kind: 'dicom', status: 'invalid', reasonCode: 'operation_failed' };
  }
}

function roundHalfEven(value) {
  const floor = Math.floor(value);
  const part = value - floor;
  return part < 0.5 ? floor : part > 0.5 ? floor + 1 : (floor % 2 ? floor + 1 : floor);
}

function grayscale(raw, parsed) {
  const info = parsed.info;
  const count = info.width * info.height;
  const samples = info.bitsAllocated === 16 ? new Int32Array(count) : null;
  const shift = parsed.highBit + 1 - info.bitsStored;
  const mask = (1 << info.bitsStored) - 1;
  const signBit = 1 << (info.bitsStored - 1);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const sampleAt = (i) => {
    const word = info.bitsAllocated === 8 ? raw[i] : view.getUint16(i * 2, parsed.littleEndian);
    let sample = (word >>> shift) & mask;
    if (info.pixelRepresentation === 1 && (sample & signBit)) sample -= 2 ** info.bitsStored;
    return sample;
  };
  const transform = (sample) => {
    const value = sample * parsed.slope + parsed.intercept;
    if (!Number.isFinite(value)) fail('display_transform_overflow');
    return value;
  };
  const native8 = info.bitsAllocated === 8 && info.bitsStored === 8 &&
    parsed.highBit === 7 && info.pixelRepresentation === 0 &&
    parsed.slope === 1 && parsed.intercept === 0;
  let pixels;
  let displayTransform;
  if (native8 && parsed.windowCenter === null) {
    pixels = raw.slice();
    displayTransform = 'native_8_bit';
  } else {
    pixels = new Uint8Array(count);
    let low;
    let span;
    if (parsed.windowCenter !== null) {
      low = parsed.windowCenter - 0.5 - (parsed.windowWidth - 1) / 2;
      span = parsed.windowWidth - 1;
      if (!Number.isFinite(low) || !Number.isFinite(span)) fail('display_transform_overflow');
      displayTransform = 'voi_window_to_8_bit';
    } else {
      low = Infinity;
      let high = -Infinity;
      for (let i = 0; i < count; i += 1) {
        const sample = sampleAt(i);
        if (samples) samples[i] = sample;
        const value = transform(sample);
        if (value < low) low = value;
        if (value > high) high = value;
      }
      span = high - low;
      if (!Number.isFinite(span)) fail('display_transform_overflow');
      displayTransform = 'per_frame_auto_range_to_8_bit';
    }
    for (let i = 0; i < count; i += 1) {
      const sample = parsed.windowCenter === null && samples ? samples[i] : sampleAt(i);
      if (samples && parsed.windowCenter !== null) samples[i] = sample;
      const value = transform(sample);
      if (parsed.windowCenter !== null && parsed.windowWidth <= 1) {
        pixels[i] = value <= parsed.windowCenter - 0.5 ? 0 : 255;
      } else if (span === 0 || value <= low) {
        pixels[i] = 0;
      } else {
        const ratio = (value - low) / span;
        if (!Number.isFinite(ratio)) fail('display_transform_overflow');
        pixels[i] = ratio >= 1 ? 255 : roundHalfEven(ratio * 255);
      }
    }
  }
  if (info.photometric === 'MONOCHROME1') {
    for (let i = 0; i < pixels.length; i += 1) pixels[i] = 255 - pixels[i];
    displayTransform += '_inverted';
  }
  return { pixels, nativeSamples: samples, displayTransform };
}

/** Decode one native frame; the input bytes remain unchanged. */
export function decodeDicomFrame(input, frameIndex = 0) {
  try {
  const bytes = inputBytes(input);
  const parsed = parse(bytes);
  const info = parsed.info;
  if (info.status !== 'viewable') fail(info.reasonCode, info.status, info.kind);
  if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= info.frames) {
    fail('frame_index_out_of_range');
  }
  const frameBytes = info.width * info.height * info.samplesPerPixel * (info.bitsAllocated / 8);
  const start = parsed.pixelOffset + frameBytes * frameIndex;
  const rawPixels = bytes.slice(start, start + frameBytes);
  let pixels;
  let nativeSamples = null;
  let displayTransform;
  let mode;
  if (info.photometric === 'RGB') {
    mode = 'RGB';
    if (info.planarConfiguration === 0) pixels = rawPixels.slice();
    else {
      pixels = new Uint8Array(rawPixels.length);
      const plane = info.width * info.height;
      for (let i = 0; i < plane; i += 1) {
        pixels[i * 3] = rawPixels[i];
        pixels[i * 3 + 1] = rawPixels[plane + i];
        pixels[i * 3 + 2] = rawPixels[2 * plane + i];
      }
    }
    displayTransform = 'native_rgb_8_bit';
  } else {
    mode = 'L';
    ({ pixels, nativeSamples, displayTransform } = grayscale(rawPixels, parsed));
  }
  return {
    width: info.width, height: info.height, mode, pixels, rawPixels,
    nativeSamples, raw16Available: info.raw16Available, frameIndex,
    timeMs: info.frameTimesMs?.[frameIndex] ?? null, displayTransform,
    bitsAllocated: info.bitsAllocated, bitsStored: info.bitsStored,
    pixelRepresentation: info.pixelRepresentation, photometric: info.photometric,
  };
  } catch (error) {
    if (error instanceof DicomBrowserError) throw error;
    throw new DicomBrowserError('operation_failed');
  }
}
