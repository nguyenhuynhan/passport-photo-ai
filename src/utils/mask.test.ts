import {
  constrainMaskToPersonEnvelope,
  estimateSourceBackgroundRgb,
  fusePortraitMasks,
  isolatePrimarySubjectMask,
  normalizeRmbgAlpha,
  pruneUpperBackgroundArtifacts,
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

  // Connected circular ring touching shoulders must be removed by person envelope
  const ringW = 200;
  const ringH = 200;
  const ringAndPerson = new Float32Array(ringW * ringH).fill(0);
  const personOnly = new Float32Array(ringW * ringH).fill(0);
  for (let y = 60; y < 190; y++) {
    for (let x = 75; x < 125; x++) {
      ringAndPerson[y * ringW + x] = 0.95;
      personOnly[y * ringW + x] = 0.95;
    }
  }
  // Draw a circular ring around the person that touches the shoulders at the bottom
  for (let y = 0; y < ringH; y++) {
    for (let x = 0; x < ringW; x++) {
      const distFromCenter = Math.hypot(x - 100, y - 110);
      if (Math.abs(distFromCenter - 70) <= 4) {
        ringAndPerson[y * ringW + x] = 0.9;
      }
    }
  }
  const gated = constrainMaskToPersonEnvelope(ringAndPerson, ringW, ringH, personOnly, ringW, ringH);
  assert(gated[40 * ringW + 100] === 0, 'Top arc of connected circular ring must be removed');
  assert(gated[110 * ringW + 30] === 0, 'Side arc of connected circular ring must be removed');
  assert(Math.abs(gated[120 * ringW + 100] - 0.95) < 1e-6, 'Person inside envelope must remain intact');

  // Upper-region pruning must remove upper arcs connected via shoulders while keeping head & shoulders
  const upperPruned = pruneUpperBackgroundArtifacts(ringAndPerson, ringW, ringH, {
    faceCenterX: 0.5,
    eyeCenterY: 0.45,
    topHeadY: 0.30,
    chinY: 0.65,
  });
  assert(upperPruned[40 * ringW + 100] === 0, 'Upper arc above head must be pruned');
  assert(upperPruned[70 * ringW + 38] === 0, 'Upper-left arc outside head must be pruned');
  assert(Math.abs(upperPruned[90 * ringW + 100] - 0.95) < 1e-6, 'Head center must be preserved');
  assert(Math.abs(upperPruned[160 * ringW + 100] - 0.95) < 1e-6, 'Torso below chin must be preserved');

  console.log('✅ Segmentation mask regression tests passed');
}

runMaskRegressionTests();
