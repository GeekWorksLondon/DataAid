# Source provenance

| Files | Origin |
| --- | --- |
| dicom.mjs, dicom_pdf.mjs, dicom_png.mjs | Byte-identical dependency-free source modules recovered from the original unbundled DataAid local preview. Custom format and diagnostic signatures also occur in the historical v6 and Study Import workers. These files contain no imports, bundled sample bytes, vendor code notices or known package inclusions. |
| raster.mjs, SECURITY.md | Independently authored BMP review source and reporting guidance. |
| index.html, app.mjs, image.mjs, fixture.mjs | New interface, format dispatch and generated DICOM fixture. Local relative imports only. |
| test.mjs | Original BMP tests and new DICOM/entry-point tests. Node runtime standard modules are not redistributed. |
| README.md, PROVENANCE.md, TESTS.md, MANIFEST.sha256 | New release documentation and generated integrity manifest. |
| LICENSE | Apache License 2.0 text from the system copy of the standard licence. The owner selected Apache-2.0 for the cleared source. |

The recovered DICOM files are an earlier unbundled source family, not a reconstruction of the deployed bundle. The release reviewer corroborated lineage through source and diagnostic markers. There was no original VCS history or package manifest to establish provenance for later Study Import features. The SCP decoder, Huffman table, ECG export paths that depend on those decoders, later raster and study integrations, prior build history, and all inherited samples were left out. The only included example data is produced by the two fixture generators.
