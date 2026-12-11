const text = (value, padding = 32) => Uint8Array.from([...value].map(c => c.charCodeAt(0)).concat(value.length % 2 ? [padding] : []));
const us = value => Uint8Array.of(value & 255, value >> 8);

export function syntheticDicom() {
  function element(group, tag, vr, value) {
    const long = vr === 'OB' || vr === 'OW';
    const header = new Uint8Array(long ? 12 : 8);
    const view = new DataView(header.buffer);
    view.setUint16(0, group, true);
    view.setUint16(2, tag, true);
    header.set(text(vr), 4);
    if (long) view.setUint32(8, value.length, true);
    else view.setUint16(6, value.length, true);
    return [...header, ...value];
  }
  const sop = text('1.2.840.10008.5.1.4.1.1.3.1', 0);
  const instance = text('2.25.789451278116520124311836401114114', 0);
  const meta = [
    ...element(2, 1, 'OB', Uint8Array.of(0, 1)),
    ...element(2, 2, 'UI', sop),
    ...element(2, 3, 'UI', instance),
    ...element(2, 16, 'UI', text('1.2.840.10008.1.2.1', 0)),
    ...element(2, 18, 'UI', instance),
  ];
  const delimited = Uint8Array.of(meta.length & 255, meta.length >> 8, 0, 0);
  return Uint8Array.of(
    ...new Uint8Array(128), ...text('DICM'),
    ...element(2, 0, 'UL', delimited), ...meta,
    ...element(8, 22, 'UI', sop), ...element(8, 24, 'UI', instance),
    ...element(40, 2, 'US', us(1)),
    ...element(40, 4, 'CS', text('MONOCHROME2')),
    ...element(40, 8, 'IS', text('2')),
    ...element(40, 16, 'US', us(1)), ...element(40, 17, 'US', us(2)),
    ...element(40, 256, 'US', us(16)), ...element(40, 257, 'US', us(16)),
    ...element(40, 258, 'US', us(15)), ...element(40, 259, 'US', us(0)),
    ...element(32736, 16, 'OW', Uint8Array.of(10, 0, 200, 0, 220, 0, 15, 0)),
  ).buffer;
}
