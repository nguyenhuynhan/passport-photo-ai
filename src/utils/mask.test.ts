import {
  estimateSourceBackgroundRgb,
  fusePortraitMasks,
  isolatePrimarySubjectMask,
  normalizeRmbgAlpha,
} from './mask';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function runMaskRegressionTests() {
  assert(normalizeRmbgAlpha(0.42) === 0.42, 'Soft RMBG alpha must not be erased by a 0.55 cutoff');
  assert(normalizeRmbgAlpha(0) === 0, 'True background must remain transparent');
  assert(normalizeRmbgAlpha(1) === 1, 'Certain foreground must remain opaque');

  const width = 5;
  const height = 5;
  const primary = new Float32Array(width * height).fill(0);
  const fallback = new Float32Array(width * height).fill(0);
  primary[4 * width + 1] = 1; // retained lower garment
  fallback[4 * width + 1] = 1;
  fallback[4 * width + 2] = 1; // garment patch missed by RMBG
  const fused = fusePortraitMasks(primary, width, height, fallback, width, height);
  assert(fused[4 * width + 2] > 0.9, 'Strong lower-torso evidence must restore missing clothing');
  assert(fused[0] === 0, 'Upper-corner background must not be added by torso rescue');

  const rgba = new Uint8ClampedArray(10 * 10 * 4).fill(255);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 210;
    rgba[i + 1] = 215;
    rgba[i + 2] = 220;
    rgba[i + 3] = 255;
  }
  const estimated = estimateSourceBackgroundRgb(rgba, 10, 10);
  assert(estimated.join(',') === '210,215,220', 'Background refinement must use source backdrop color');

  // Detached top-left and top-right corner patches must be removed while keeping central subject
  const portraitW = 300;
  const portraitH = 400;
  const dirtyMask = new Float32Array(portraitW * portraitH).fill(0);
  const personMask = new Float32Array(portraitW * portraitH).fill(0);

  // Central person (head + torso)
  for (let y = 100; y < 395; y++) {
    for (let x = 90; x < 210; x++) {
      dirtyMask[y * portraitW + x] = 0.95;
      personMask[y * portraitW + x] = 0.95;
    }
  }
  // Detached top-left and top-right curved/corner patches
  for (let y = 0; y < 70; y++) {
    for (let x = 0; x < 70; x++) {
      dirtyMask[y * portraitW + x] = 0.9;
      dirtyMask[y * portraitW + (portraitW - 1 - x)] = 0.9;
    }
  }

  const isolated = isolatePrimarySubjectMask(dirtyMask, portraitW, portraitH, {
    personMask,
    personMaskWidth: portraitW,
    personMaskHeight: portraitH,
  });
  assert(isolated[10 * portraitW + 10] === 0, 'Detached top-left corner artifact must be removed');
  assert(isolated[10 * portraitW + (portraitW - 11)] === 0, 'Detached top-right corner artifact must be removed');
  assert(
    Math.abs(isolated[200 * portraitW + 150] - 0.95) < 1e-6,
    'Primary portrait subject must be preserved',
  );

  // Empty mask should remain unchanged without throwing
  const emptyMask = new Float32Array(20).fill(0);
  const isolatedEmpty = isolatePrimarySubjectMask(emptyMask, 4, 5);
  assert(isolatedEmpty.every((v) => v === 0), 'Empty mask must remain all zero');

  console.log('✅ Segmentation mask regression tests passed');
}

runMaskRegressionTests();
