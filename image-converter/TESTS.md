# Release checks

Node.js 24 automated tests use only programmatically generated images. Five tests cover:

1. Top-down and bottom-up BMP RGB fidelity.
2. Rejection of invalid BMP dimensions, bit depth and short rows.
3. PDF cross-reference offsets and exact BMP image-stream bytes.
4. Two-frame DICOM navigation, exact unsigned 16-bit stored PNG values, different display outputs per frame, PDF structure and invalid-frame or truncated-input rejection.
5. Entry-module generated DICOM controls, local export creation, URL revocation when switching frames, stale request invalidation after Clear and focus return.

The page module was exercised with simulated DOM controls. Native browser interaction, a physical download and assistive technology were outside these tests. The source package carries no uploaded or archived input images.
