import { inspectDicom, decodeDicomFrame } from './dicom.mjs';
import { canExportDicomPdf, exportDicomPdf } from './dicom_pdf.mjs';
import { exportDicomPng } from './dicom_png.mjs';
import { decodeBmp, makePdf } from './raster.mjs';

export function openImage(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 66 && bytes[1] === 77) {
    const image = decodeBmp(buffer);
    return { count: 1, read: () => ({
      width: image.width, height: image.height, pdf: () => makePdf(image),
    }) };
  }
  const info = inspectDicom(bytes);
  if (info.status !== 'viewable') throw new Error('Image unavailable: ' + info.reasonCode);
  return { count: info.frames, read(index) {
    const frame = decodeDicomFrame(bytes, index);
    return {
      width: frame.width, height: frame.height,
      pdf: canExportDicomPdf(frame) ? () => new Blob([exportDicomPdf(frame)], { type: 'application/pdf' }) : null,
      png: () => new Blob([exportDicomPng(frame)], { type: 'image/png' }),
      raw: frame.raw16Available ? () => new Blob([exportDicomPng(frame, { raw16: true })], { type: 'image/png' }) : null,
    };
  } };
}
