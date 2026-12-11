# DataAid

DataAid opens supported legacy medical files in a web browser and exports a copy in a format that is easier to read or review. It is an independent GeekWorks London research prototype. **Not for clinical use.** It is not an NHS service or a replacement for the original file or its approved viewer.

## Try the demo

Open the [DataAid demonstration](https://nhs.v12x.app/) in a current browser. Use a built-in example or a fixture you generated yourself. For evaluation, use **synthetic data only**. Keep the original file and check any converted output against a trusted reference. Do not upload or attach patient records to GitHub, bug reports or emails.

## What the current demo supports

| Input | Output and limits |
| --- | --- |
| DICOM images | PNG or multi-page PDF for supported uncompressed and RLE Lossless images. Accepts individual files, study folders and ZIPs. Not every transfer syntax is supported. |
| SCP-ECG | PDF or CSV for supported waveforms. |
| Legacy RST / SCP 1.1 | Limited reference-beat and residual support. Rhythm timing remains unverified. |
| BMP | PNG or PDF for supported uncompressed 8-bit and 24-bit files. |
| TIFF | PNG or PDF for supported uncompressed black-and-white, greyscale and colour pages. |

Unsupported inputs and rendering differences are useful test findings. Please include the format and version, browser version, expected result, and steps to reproduce using a synthetic file.

## How to verify local processing

1. Load the demo, open your browser's developer tools and clear the Network log.
2. Set the tab to **Offline** after it has loaded. Select a synthetic local fixture, preview it and export a copy.
3. Check that the conversion completes and that the Network log contains no upload of the selected file. Repeat with a malformed synthetic file and check that DataAid reports an error without exporting an apparently valid result.
4. Compare the export with a trusted reference viewer. Use a small known image for pixel comparison or a synthetic waveform with known values.

DataAid is designed to process selected files in the browser and save exports to your device. A separate worker-level test converted synthetic files with network access blocked. Reviewers should repeat the test on the exact build they are evaluating. The host can still receive ordinary requests to load the website; local processing does not mean the host has no access logs. Downloads can contain information from the original file.

## Release status and licensing

This is the staging repository. The full source release and its dependency notices are being checked. Do not assume that a review snapshot and the hosted demo are byte-for-byte identical. A published release should identify its commit and explain how to compare it with the hosted build.

The proposed licence is **Apache License 2.0** for project code we can license, allowing worldwide use, modification and redistribution, including commercially, without a licence fee. Third-party material remains under its own terms. The choice is not yet in effect here: no licence has been applied to the source or bundled materials.

The intention is to let anyone inspect and reuse the code. That does not imply clinical validation, NHS endorsement or permission to use anyone else's files, datasets, branding or trademarks.
