# Tesseract.js (Texterkennung, läuft nur im Browser)

Wird erst geladen, wenn du im Formular «Ausgabe erfassen» eine Quittung oder einen Screenshot wählst.
Alles läuft auf dem Gerät – es wird nichts hochgeladen und kein fremder Server angefragt.

| Datei | Herkunft (npm) | Version | Lizenz |
|---|---|---|---|
| `tesseract.min.js`, `worker.min.js` | tesseract.js (`dist/`) | 7.0.0 | Apache-2.0 (`LICENSE-tesseract.js.md`) |
| `tesseract-core-simd-lstm.js/.wasm`, `tesseract-core-lstm.js/.wasm` | tesseract.js-core | 7.0.0 | Apache-2.0 (`LICENSE-tesseract.js-core.txt`) |
| `deu.traineddata.gz` | @tesseract.js-data/deu (`4.0.0_best_int/`) | 1.0.0 | Paket MIT, Sprachdaten aus tesseract-ocr/tessdata_best (Apache-2.0) |

Die Dateien sind unverändert. Die Variante «simd» wird auf Geräten mit WebAssembly-SIMD verwendet
(alle aktuellen iPhones/iPads und Browser), sonst die Variante ohne SIMD.
Mitgebündelt in `tesseract.min.js`/`worker.min.js` (laut deren Lizenzhinweisen): regenerator-runtime (MIT),
buffer (MIT), ieee754 (BSD-3-Clause), zlib.js (MIT).

## Prüfsummen (SHA-256)

```
000c27d9cd0def655f77b36c72a389c0ab13793aa31cb4d7aab56d09c0afbc7e  tesseract.min.js
576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d  worker.min.js
e48e2f02ddae3716c8dd24bf41cd290d4efa96892d689cdc4013c2545d63f469  tesseract-core-simd-lstm.js
34e8d50cac216427d86bf397d610fdd9f49492539bbcdfbfccc4eda20c810bea  tesseract-core-simd-lstm.wasm
6510efc4e8b45c5465df30679b9911ffe0071cd2ee982fa064e6f5136ef2de85  tesseract-core-lstm.js
66b17df6e20c5329a17ffa9c202a47eaa3e32500b253d4c7f38e7f2bc01457c3  tesseract-core-lstm.wasm
306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b  deu.traineddata.gz
```
