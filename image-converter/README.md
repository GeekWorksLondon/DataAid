# DataAid image converter

An Apache-2.0 source release for non-clinical evaluation. Converts supported native, uncompressed DICOM Part 10 frames to display PDF and PNG. Unsigned 16-bit monochrome DICOM can also export stored values to 16-bit PNG. Converts uncompressed 24-bit Windows BMP images to PDF. Use generated examples for evaluation and preserve the original files.

Serve this directory using a local static server, for example with python3 -m http.server 8000 --bind 127.0.0.1, then open http://127.0.0.1:8000/. Try either generated fixture, move through DICOM frames with Previous and Next, and download the desired output. Conversion runs in browser memory. The page fetches its script modules at startup and its content security policy blocks connection APIs. HTTP hosts can still log requests for static assets. Exports are local files and can include identifiers present in source pixels.

Run node --test test.mjs using Node.js 24. Verify the package contents with sha256sum -c MANIFEST.sha256.

This source release has a narrower feature set than the deployed DataAid application. RST/SCP-ECG, study archives, TIFF, compressed DICOM, enhanced DICOM and patient headers are excluded. Display exports omit DICOM metadata and do not preserve clinical geometry or calibration. Input and output capabilities depend on the supported encoding and size limits. Browser entry behavior was tested with simulated DOM controls. Native browser downloads and screen-reader behavior have not been verified.
