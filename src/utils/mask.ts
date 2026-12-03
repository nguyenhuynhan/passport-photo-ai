const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const smoothstep = (edge0: number, edge1: number, value: number) => {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/**
 * RMBG already returns a soft alpha matte. Keep that information intact so a
 * second, aggressive threshold does not erase low-contrast clothes.
 */
export function normalizeRmbgAlpha(rawAlpha: number): number {
  if (!Number.isFinite(rawAlpha)) return 0;
  if (rawAlpha <= 0.01) return 0;
  if (rawAlpha >= 0.99) return 1;
  return clamp01(rawAlpha);
}

function sampleMaskBilinear(
  mask: Float32Array,
  width: number,
  height: number,
  xNorm: number,
  yNorm: number,
) {
  const gx = clamp01(xNorm) * (width - 1);
  const gy = clamp01(yNorm) * (height - 1);
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = gx - x0;
  const ty = gy - y0;
  const c00 = mask[y0 * width + x0] || 0;
  const c10 = mask[y0 * width + x1] || 0;
  const c01 = mask[y1 * width + x0] || 0;
  const c11 = mask[y1 * width + x1] || 0;
  return (1 - tx) * (1 - ty) * c00 + tx * (1 - ty) * c10 +
    (1 - tx) * ty * c01 + tx * ty * c11;
}

/**
 * Conservatively restores torso/clothing pixels that RMBG misses by consulting
 * MediaPipe's independent person mask. Rescue strength ramps up below the face,
 * so fine hair and the clean upper-background boundary remain RMBG-controlled.
 */
export function fusePortraitMasks(
  primary: Float32Array,
  primaryWidth: number,
  primaryHeight: number,
  fallback: Float32Array,
  fallbackWidth: number,
  fallbackHeight: number,
): Float32Array {
  if (primary.length !== primaryWidth * primaryHeight ||
      fallback.length !== fallbackWidth * fallbackHeight ||
      primaryWidth <= 0 || primaryHeight <= 0 || fallbackWidth <= 0 || fallbackHeight <= 0) {
    return primary.slice();
  }

  const fused = primary.slice();
  for (let y = 0; y < primaryHeight; y++) {
    const yNorm = y / Math.max(1, primaryHeight - 1);
    const torsoWeight = smoothstep(0.40, 0.62, yNorm);
    if (torsoWeight <= 0) continue;

    for (let x = 0; x < primaryWidth; x++) {
      const index = y * primaryWidth + x;
      const current = clamp01(primary[index]);
      if (current >= 0.92) continue;

      const fallbackConfidence = sampleMaskBilinear(
        fallback,
        fallbackWidth,
        fallbackHeight,
        x / Math.max(1, primaryWidth - 1),
        yNorm,
      );
      const strongPersonEvidence = smoothstep(0.72, 0.92, fallbackConfidence);
      const rescued = fallbackConfidence * strongPersonEvidence * torsoWeight;
      fused[index] = Math.max(current, rescued);
    }
  }
  return fused;
}

export interface PrimarySubjectOptions {
  personMask?: Float32Array;
  personMaskWidth?: number;
  personMaskHeight?: number;
}

/**
 * Constrains a general-purpose segmentation mask (e.g. BiRefNet/IS-Net) to a
 * dilated envelope around MediaPipe's person-specific mask. This preserves crisp
 * hair and clothing edges near the person while removing non-person elements
 * such as circular frames, laurel wreaths, text, or background posters.
 */
export function constrainMaskToPersonEnvelope(
  mask: Float32Array,
  width: number,
  height: number,
  personMask: Float32Array,
  personWidth: number,
  personHeight: number,
): Float32Array {
  if (
    mask.length !== width * height ||
    personMask.length !== personWidth * personHeight ||
    width <= 0 || height <= 0 || personWidth <= 0 || personHeight <= 0
  ) {
    return mask.slice();
  }

  const maxGridDim = 256;
  const maxDim = Math.max(personWidth, personHeight);
  const scale = maxDim > maxGridDim ? maxGridDim / maxDim : 1;
  const gw = Math.max(1, Math.round(personWidth * scale));
  const gh = Math.max(1, Math.round(personHeight * scale));
  const gridCount = gw * gh;

  const INF = 1e9;
  const dist = new Float32Array(gridCount).fill(INF);
  let seedCount = 0;
  let seedMinX = gw;
  let seedMaxX = 0;

  for (let y = 0; y < gh; y++) {
    const yNorm = y / Math.max(1, gh - 1);
    for (let x = 0; x < gw; x++) {
      const xNorm = x / Math.max(1, gw - 1);
      const conf = sampleMaskBilinear(personMask, personWidth, personHeight, xNorm, yNorm);
      if (conf > 0.45) {
        dist[y * gw + x] = 0;
        seedCount++;
        if (x < seedMinX) seedMinX = x;
        if (x > seedMaxX) seedMaxX = x;
      }
    }
  }

  // If MediaPipe found virtually no person, do not clip the primary mask.
  if (seedCount < gridCount * 0.01) {
    return mask.slice();
  }

  // Two-pass chamfer distance transform (3-4-3 metric normalized by 3)
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = y * gw + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[idx - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[idx - gw] + 1);
        if (x > 0) d = Math.min(d, dist[idx - gw - 1] + 1.414);
        if (x + 1 < gw) d = Math.min(d, dist[idx - gw + 1] + 1.414);
      }
      dist[idx] = d;
    }
  }
  for (let y = gh - 1; y >= 0; y--) {
    for (let x = gw - 1; x >= 0; x--) {
      const idx = y * gw + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x + 1 < gw) d = Math.min(d, dist[idx + 1] + 1);
      if (y + 1 < gh) {
        d = Math.min(d, dist[idx + gw] + 1);
        if (x > 0) d = Math.min(d, dist[idx + gw - 1] + 1.414);
        if (x + 1 < gw) d = Math.min(d, dist[idx + gw + 1] + 1.414);
      }
      dist[idx] = d;
    }
  }

  const personSpan = Math.max(1, seedMaxX - seedMinX);
  const innerRadius = Math.max(1.5, personSpan * 0.03);
  const outerRadius = Math.max(innerRadius + 1.5, personSpan * 0.06);

  const envelope = new Float32Array(gridCount);
  for (let i = 0; i < gridCount; i++) {
    const d = dist[i];
    if (d <= innerRadius) {
      envelope[i] = 1;
    } else if (d >= outerRadius) {
      envelope[i] = 0;
    } else {
      envelope[i] = 1 - smoothstep(innerRadius, outerRadius, d);
    }
  }

  const gated = new Float32Array(mask.length);
  for (let y = 0; y < height; y++) {
    const yNorm = y / Math.max(1, height - 1);
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const xNorm = x / Math.max(1, width - 1);
      const envWeight = sampleMaskBilinear(envelope, gw, gh, xNorm, yNorm);
      gated[rowOffset + x] = clamp01(mask[rowOffset + x]) * envWeight;
    }
  }

  return gated;
}

/**
 * Keeps only the primary portrait subject connected component and removes
 * detached background islands (such as corner frames, wall objects, or halos).
 */
export function isolatePrimarySubjectMask(
  mask: Float32Array,
  width: number,
  height: number,
  options?: PrimarySubjectOptions,
): Float32Array {
  if (mask.length !== width * height || width <= 0 || height <= 0) {
    return mask.slice();
  }

  const maxCoarseDim = 256;
  const maxDim = Math.max(width, height);
  const scale = maxDim > maxCoarseDim ? maxCoarseDim / maxDim : 1;
  const cw = Math.max(1, Math.round(width * scale));
  const ch = Math.max(1, Math.round(height * scale));
  const coarseCount = cw * ch;

  const coarseMask = new Float32Array(coarseCount);
  for (let y = 0; y < height; y++) {
    const cy = Math.min(ch - 1, Math.floor((y * ch) / height));
    const rowOffset = y * width;
    const coarseRowOffset = cy * cw;
    for (let x = 0; x < width; x++) {
      const cx = Math.min(cw - 1, Math.floor((x * cw) / width));
      const val = clamp01(mask[rowOffset + x]);
      const coarseIdx = coarseRowOffset + cx;
      if (val > coarseMask[coarseIdx]) {
        coarseMask[coarseIdx] = val;
      }
    }
  }

  const hasPersonMask = Boolean(
    options?.personMask &&
    options.personMaskWidth &&
    options.personMaskHeight &&
    options.personMaskWidth > 0 &&
    options.personMaskHeight > 0 &&
    options.personMask.length === options.personMaskWidth * options.personMaskHeight,
  );

  const labels = new Int32Array(coarseCount);
  const queue = new Int32Array(coarseCount);
  const fgThreshold = 0.15;

  let currentLabel = 0;
  let bestLabel = 0;
  let bestScore = -1;

  for (let start = 0; start < coarseCount; start++) {
    if (labels[start] !== 0 || coarseMask[start] <= fgThreshold) continue;

    currentLabel++;
    labels[start] = currentLabel;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;

    let centerScore = 0;
    let personOverlap = 0;

    while (head < tail) {
      const idx = queue[head++];
      const cx = idx % cw;
      const cy = (idx - cx) / cw;
      const xNorm = cx / Math.max(1, cw - 1);
      const yNorm = cy / Math.max(1, ch - 1);
      const conf = coarseMask[idx];

      const dx = (xNorm - 0.5) / 0.5;
      const dy = (yNorm - 0.62) / 0.62;
      const centerWeight = Math.max(0.05, 1.25 - 0.55 * dx * dx - 0.35 * dy * dy);
      centerScore += conf * centerWeight;

      if (hasPersonMask) {
        const personConf = sampleMaskBilinear(
          options!.personMask!,
          options!.personMaskWidth!,
          options!.personMaskHeight!,
          xNorm,
          yNorm,
        );
        personOverlap += conf * clamp01(personConf);
      }

      for (let ny = Math.max(0, cy - 1); ny <= Math.min(ch - 1, cy + 1); ny++) {
        for (let nx = Math.max(0, cx - 1); nx <= Math.min(cw - 1, cx + 1); nx++) {
          if (nx === cx && ny === cy) continue;
          const nIdx = ny * cw + nx;
          if (labels[nIdx] === 0 && coarseMask[nIdx] > fgThreshold) {
            labels[nIdx] = currentLabel;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    const totalScore = hasPersonMask ? personOverlap * 3.0 + centerScore : centerScore;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestLabel = currentLabel;
    }
  }

  if (bestLabel === 0) {
    return mask.slice();
  }

  const cleaned = new Float32Array(mask.length);
  for (let y = 0; y < height; y++) {
    const cy = Math.min(ch - 1, Math.floor((y * ch) / height));
    const rowOffset = y * width;
    const coarseRowOffset = cy * cw;
    for (let x = 0; x < width; x++) {
      const cx = Math.min(cw - 1, Math.floor((x * cw) / width));
      cleaned[rowOffset + x] = labels[coarseRowOffset + cx] === bestLabel
        ? mask[rowOffset + x]
        : 0;
    }
  }

  return cleaned;
}

export interface UpperHeadBounds {
  faceCenterX: number;
  eyeCenterY: number;
  topHeadY: number;
  chinY: number;
}

/**
 * Removes non-person artifacts (such as circular frames, halos, or wall borders)
 * in the upper region above the chin. Because shoulders only exist below the chin,
 * any foreground above the chin must be connected to the head within a generous
 * head+hair bounding box.
 */
export function pruneUpperBackgroundArtifacts(
  mask: Float32Array,
  width: number,
  height: number,
  bounds: UpperHeadBounds,
  rgba?: Uint8ClampedArray,
  rgbaWidth?: number,
  rgbaHeight?: number,
): Float32Array {
  if (mask.length !== width * height || width <= 0 || height <= 0) {
    return mask.slice();
  }

  const hasRgba = Boolean(
    rgba &&
    rgbaWidth &&
    rgbaHeight &&
    rgbaWidth > 0 &&
    rgbaHeight > 0 &&
    rgba.length === rgbaWidth * rgbaHeight * 4,
  );

  const isWhiteBackdropAt = (x: number, y: number): boolean => {
    if (!hasRgba) return false;
    const rx = Math.min(rgbaWidth! - 1, Math.floor((x * rgbaWidth!) / width));
    const ry = Math.min(rgbaHeight! - 1, Math.floor((y * rgbaHeight!) / height));
    const p = (ry * rgbaWidth! + rx) * 4;
    const r = rgba![p];
    const g = rgba![p + 1];
    const b = rgba![p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    return minC >= 235 && (maxC - minC) <= 16;
  };

  const headHeight = Math.max(0.08, bounds.chinY - bounds.topHeadY);
  const upperMaxY = Math.min(height - 1, Math.floor((bounds.chinY - headHeight * 0.04) * (height - 1)));
  if (upperMaxY <= 2) {
    return mask.slice();
  }

  const minHeadX = Math.max(0, Math.floor((bounds.faceCenterX - headHeight * 0.72) * (width - 1)));
  const maxHeadX = Math.min(width - 1, Math.ceil((bounds.faceCenterX + headHeight * 0.72) * (width - 1)));
  const minHeadY = Math.max(0, Math.floor((bounds.topHeadY - headHeight * 0.16) * (height - 1)));

  const pruned = mask.slice();
  const fgThreshold = 0.45;

  // 1. Zero out pixels above the chin that fall outside the generous head+hair box
  // or are pure-white inner backdrop pixels (breaking blurry mask bridges to frames/rings).
  for (let y = 0; y <= upperMaxY; y++) {
    const rowOffset = y * width;
    if (y < minHeadY) {
      pruned.fill(0, rowOffset, rowOffset + width);
      continue;
    }
    if (minHeadX > 0) {
      pruned.fill(0, rowOffset, rowOffset + minHeadX);
    }
    if (maxHeadX + 1 < width) {
      pruned.fill(0, rowOffset + maxHeadX + 1, rowOffset + width);
    }
    if (hasRgba) {
      for (let x = minHeadX; x <= maxHeadX; x++) {
        if (isWhiteBackdropAt(x, y)) {
          pruned[rowOffset + x] = 0;
        }
      }
    }
  }

  // 2. Keep only the head component connected to the face center within [minHeadY..upperMaxY].
  const seedCenterX = Math.max(minHeadX, Math.min(maxHeadX, Math.round(bounds.faceCenterX * (width - 1))));
  const seedCenterY = Math.max(minHeadY, Math.min(upperMaxY, Math.round(bounds.eyeCenterY * (height - 1))));

  let seedIdx = -1;
  const searchRadius = Math.max(4, Math.round(headHeight * Math.min(width, height) * 0.15));
  let bestDistSq = Infinity;
  for (let y = Math.max(minHeadY, seedCenterY - searchRadius); y <= Math.min(upperMaxY, seedCenterY + searchRadius); y++) {
    for (let x = Math.max(minHeadX, seedCenterX - searchRadius); x <= Math.min(maxHeadX, seedCenterX + searchRadius); x++) {
      const idx = y * width + x;
      if (pruned[idx] > fgThreshold) {
        const dSq = (x - seedCenterX) ** 2 + (y - seedCenterY) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          seedIdx = idx;
        }
      }
    }
  }

  if (seedIdx === -1) {
    return pruned;
  }

  const upperPixelCount = (upperMaxY + 1) * width;
  const visited = new Uint8Array(upperPixelCount);
  const queue = new Int32Array(upperPixelCount);
  let head = 0;
  let tail = 0;

  visited[seedIdx] = 1;
  queue[tail++] = seedIdx;

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    for (let ny = Math.max(minHeadY, y - 1); ny <= Math.min(upperMaxY, y + 1); ny++) {
      for (let nx = Math.max(minHeadX, x - 1); nx <= Math.min(maxHeadX, x + 1); nx++) {
        if (nx === x && ny === y) continue;
        const nIdx = ny * width + nx;
        if (!visited[nIdx] && pruned[nIdx] > fgThreshold) {
          visited[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }
  }

  // Dilate visited head mask slightly (by ~1.5% of head height) so soft hair edges stay intact.
  const haloRadius = Math.max(2, Math.round(headHeight * Math.min(width, height) * 0.02));
  const keepUpper = new Uint8Array(upperPixelCount);
  for (let y = minHeadY; y <= upperMaxY; y++) {
    for (let x = minHeadX; x <= maxHeadX; x++) {
      if (!visited[y * width + x]) continue;
      for (let ny = Math.max(minHeadY, y - haloRadius); ny <= Math.min(upperMaxY, y + haloRadius); ny++) {
        const rowOff = ny * width;
        const nxStart = Math.max(minHeadX, x - haloRadius);
        const nxEnd = Math.min(maxHeadX, x + haloRadius);
        for (let nx = nxStart; nx <= nxEnd; nx++) {
          keepUpper[rowOff + nx] = 1;
        }
      }
    }
  }

  for (let y = minHeadY; y <= upperMaxY; y++) {
    const rowOffset = y * width;
    for (let x = minHeadX; x <= maxHeadX; x++) {
      const idx = rowOffset + x;
      if (!keepUpper[idx]) {
        pruned[idx] = 0;
      }
    }
  }

  return pruned;
}

/** Estimate the real source backdrop from top-corner patches. */
export function estimateSourceBackgroundRgb(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): [number, number, number] {
  if (rgba.length !== width * height * 4 || width <= 0 || height <= 0) {
    return [255, 255, 255];
  }

  const patchWidth = Math.max(1, Math.round(width * 0.14));
  const patchHeight = Math.max(1, Math.round(height * 0.08));
  const channels: [number[], number[], number[]] = [[], [], []];

  for (let y = 0; y < patchHeight; y++) {
    for (let localX = 0; localX < patchWidth; localX++) {
      for (const x of [localX, width - 1 - localX]) {
        const index = (y * width + x) * 4;
        channels[0].push(rgba[index]);
        channels[1].push(rgba[index + 1]);
        channels[2].push(rgba[index + 2]);
      }
    }
  }

  return channels.map((values) => {
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)] ?? 255;
  }) as [number, number, number];
}
