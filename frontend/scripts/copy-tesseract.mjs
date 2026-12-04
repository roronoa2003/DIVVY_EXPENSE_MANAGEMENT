// Self-host Tesseract.js (worker, WASM core, English model) under public/tesseract so OCR works
// offline and bill images never leave the browser. Runs on postinstall.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public', 'tesseract');
mkdirSync(path.join(out, 'core'), { recursive: true });
mkdirSync(path.join(out, 'lang'), { recursive: true });

cpSync(path.join(root, 'node_modules/tesseract.js/dist/worker.min.js'), path.join(out, 'worker.min.js'));
const core = path.join(root, 'node_modules/tesseract.js-core');
for (const f of readdirSync(core)) {
  // LSTM builds only (we run OEM 1); simd + relaxed-simd + plain fallback
  if (/^tesseract-core.*lstm\.(wasm\.js|wasm|js)$/.test(f)) cpSync(path.join(core, f), path.join(out, 'core', f));
}
cpSync(
  path.join(root, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  path.join(out, 'lang', 'eng.traineddata.gz')
);
console.log('tesseract assets copied to public/tesseract');
