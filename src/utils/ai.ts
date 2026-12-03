/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FilesetResolver, FaceDetector, FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import { removeBackground } from '@imgly/background-removal';
import {
  estimateSourceBackgroundRgb,
  normalizeRmbgAlpha,
  pruneUpperBackgroundArtifacts,
  UpperHeadBounds,
} from './mask';
import type { BgWorkerRequest, BgWorkerResponse, TransformersBgModelId } from '../workers/bgRemoval.worker';

export type HighQualityBgModel =
  | 'auto'
  | 'birefnet_lite'
  | 'ben2'
  | 'birefnet_portrait'
  | 'isnet_fp16'
  | 'isnet_quint8';

export interface HighQualitySegmentationResult {
  cutoutCanvas?: HTMLCanvasElement;
  maskData: Float32Array;
  width: number;
  height: number;
  engineLabel: string;
}

const TRANSFORMERS_MODEL_MAP: Record<'birefnet_lite' | 'ben2' | 'birefnet_portrait', { id: TransformersBgModelId; label: string }> = {
  birefnet_lite: { id: 'onnx-community/BiRefNet_lite-ONNX', label: 'BiRefNet-Lite' },
  ben2: { id: 'onnx-community/BEN2-ONNX', label: 'BEN2' },
  birefnet_portrait: { id: 'onnx-community/BiRefNet-portrait-ONNX', label: 'BiRefNet-Portrait' },
};

let webGpuSupportPromise: Promise<boolean> | null = null;
let bgWorkerInstance: Worker | null = null;
let bgWorkerRequestId = 0;

export async function hasWebGpuSupport(): Promise<boolean> {
  if (webGpuSupportPromise) return webGpuSupportPromise;
  webGpuSupportPromise = (async () => {
    try {
      if (typeof navigator === 'undefined' || typeof Worker === 'undefined' || !('gpu' in navigator)) {
        return false;
      }
      const adapter = await (navigator as any).gpu.requestAdapter();
      return Boolean(adapter);
    } catch {
      return false;
    }
  })();
  return webGpuSupportPromise;
}

let visionTasks: any = null;
let faceDetector: FaceDetector | null = null;
let faceLandmarker: FaceLandmarker | null = null;
let imageSegmenter: ImageSegmenter | null = null;
let initPromise: Promise<void> | null = null;

export async function initModels(onProgress?: (status: string) => void): Promise<void> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      onProgress?.('Đang tải công cụ xử lý (WASM)...');
      
      const localWasmPath = `${window.location.origin}/wasm`;
      const cdnWasmPath = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';

      try {
        visionTasks = await FilesetResolver.forVisionTasks(localWasmPath);
      } catch (wasmErr) {
        console.warn('Không thể tải WASM cục bộ, chuyển sang CDN:', wasmErr);
        visionTasks = await FilesetResolver.forVisionTasks(cdnWasmPath);
      }

      const faceModelLocal = `${window.location.origin}/models/blaze_face_short_range.tflite`;
      const faceModelCdn = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

      const landmarkerModelCdn = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

      const selfieModelLocal = `${window.location.origin}/models/selfie_segmenter.tflite`;
      const selfieModelCdn = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';

      const isMobile = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      const preferredDelegate = isMobile ? 'CPU' : 'GPU';
      const fallbackDelegate = isMobile ? 'GPU' : 'CPU';

      onProgress?.('Đang tải mô hình Nhận diện khuôn mặt...');
      const tryLoadFaceDetector = async (modelPath: string) => {
        try {
          return await FaceDetector.createFromOptions(visionTasks, {
            baseOptions: { modelAssetPath: modelPath, delegate: preferredDelegate },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.15,
          });
        } catch {
          return await FaceDetector.createFromOptions(visionTasks, {
            baseOptions: { modelAssetPath: modelPath, delegate: fallbackDelegate },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.15,
          });
        }
      };

      try {
        faceDetector = await tryLoadFaceDetector(faceModelLocal);
      } catch {
        console.warn('Không tải được FaceDetector local, dùng CDN...');
        faceDetector = await tryLoadFaceDetector(faceModelCdn);
      }

      onProgress?.('Đang tải mô hình Lưới 3D 478 Điểm (FaceLandmarker)...');
      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(visionTasks, {
          baseOptions: { modelAssetPath: landmarkerModelCdn, delegate: preferredDelegate },
          runningMode: 'IMAGE',
          numFaces: 1,
        });
      } catch {
        try {
          faceLandmarker = await FaceLandmarker.createFromOptions(visionTasks, {
            baseOptions: { modelAssetPath: landmarkerModelCdn, delegate: fallbackDelegate },
            runningMode: 'IMAGE',
            numFaces: 1,
          });
        } catch (e) {
          console.warn('Không thể khởi tạo FaceLandmarker:', e);
        }
      }

      onProgress?.('Đang tải mô hình Tách nền Selfie...');
      const tryLoadImageSegmenter = async (modelPath: string) => {
        try {
          return await ImageSegmenter.createFromOptions(visionTasks, {
            baseOptions: { modelAssetPath: modelPath, delegate: preferredDelegate },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          return await ImageSegmenter.createFromOptions(visionTasks, {
            baseOptions: { modelAssetPath: modelPath, delegate: fallbackDelegate },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }
      };

      try {
        imageSegmenter = await tryLoadImageSegmenter(selfieModelLocal);
      } catch {
        console.warn('Không tải được ImageSegmenter local, dùng CDN...');
        imageSegmenter = await tryLoadImageSegmenter(selfieModelCdn);
      }

      onProgress?.('Hoàn tất tải các mô hình AI!');
    } catch (error) {
      initPromise = null;
      console.error('Lỗi khi khởi tạo mô hình AI:', error);
      throw error;
    }
  })();

  return initPromise;
}

export function isLoaded(): boolean {
  return faceDetector !== null && imageSegmenter !== null;
}

function getElementDimensions(el: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement): { width: number; height: number } {
  if (el instanceof HTMLCanvasElement) {
    return { width: el.width, height: el.height };
  }
  if (el instanceof HTMLVideoElement) {
    return { width: el.videoWidth || el.width || 0, height: el.videoHeight || el.height || 0 };
  }
  return { width: el.naturalWidth || el.width || 0, height: el.naturalHeight || el.height || 0 };
}

function ensureCanvasSource(imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement): HTMLCanvasElement | HTMLVideoElement {
  if (imageElement instanceof HTMLCanvasElement || imageElement instanceof HTMLVideoElement) {
    return imageElement;
  }

  const dims = getElementDimensions(imageElement);
  if (dims.width <= 0 || dims.height <= 0) {
    // Return empty 1x1 canvas if image dimensions are not loaded yet
    const emptyCanvas = document.createElement('canvas');
    emptyCanvas.width = 1;
    emptyCanvas.height = 1;
    return emptyCanvas;
  }

  const canvas = document.createElement('canvas');
  const maxDim = Math.max(dims.width, dims.height);
  const scale = maxDim > 1280 ? 1280 / maxDim : 1;
  
  canvas.width = Math.max(1, Math.round(dims.width * scale));
  canvas.height = Math.max(1, Math.round(dims.height * scale));
  
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(imageElement, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

export async function detectFace(imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
  if (!faceDetector) {
    await initModels();
  }
  if (!faceDetector) {
    throw new Error('Chưa khởi tạo FaceDetector');
  }
  try {
    const source = ensureCanvasSource(imageElement);
    const faceResult = faceDetector.detect(source);
    const dims = getElementDimensions(source);
    const sourceWidth = dims.width;
    const sourceHeight = dims.height;

    if (faceResult && faceResult.detections && faceResult.detections.length > 1) {
      faceResult.detections.sort((a, b) => {
        const scoreA = (a.categories && a.categories[0]?.score) || 0.5;
        const scoreB = (b.categories && b.categories[0]?.score) || 0.5;
        const areaA = (a.boundingBox?.width || 0) * (a.boundingBox?.height || 0);
        const areaB = (b.boundingBox?.width || 0) * (b.boundingBox?.height || 0);
        return (scoreB * areaB) - (scoreA * areaA);
      });
    }

    return {
      faceResult,
      sourceWidth,
      sourceHeight,
    };
  } catch (err) {
    console.warn('Lỗi khi gọi MediaPipe detectFace:', err);
    return {
      faceResult: null,
      sourceWidth: 0,
      sourceHeight: 0,
    };
  }
}

export async function detectFaceLandmarks(imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
  if (!faceLandmarker) {
    try {
      await initModels();
    } catch (e) {
      console.warn('FaceLandmarker init skipped:', e);
    }
  }
  if (!faceLandmarker) return null;

  try {
    const source = ensureCanvasSource(imageElement);
    const result = faceLandmarker.detect(source);
    const dims = getElementDimensions(source);
    return {
      landmarksResult: result,
      sourceWidth: dims.width,
      sourceHeight: dims.height,
    };
  } catch (err) {
    console.warn('Lỗi khi gọi MediaPipe detectFaceLandmarks:', err);
    return null;
  }
}

export async function segmentSelfie(imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
  if (!imageSegmenter) {
    await initModels();
  }
  if (!imageSegmenter) {
    throw new Error('Chưa khởi tạo ImageSegmenter');
  }
  try {
    const source = ensureCanvasSource(imageElement);
    return imageSegmenter.segment(source);
  } catch (err) {
    console.warn('Lỗi khi gọi MediaPipe segmentSelfie:', err);
    return null;
  }
}

async function extractRgbaForWorker(
  imageSource: HTMLImageElement | HTMLCanvasElement | string,
  maxDimLimit: number = 1536
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number } | null> {
  let drawTarget: HTMLImageElement | HTMLCanvasElement;

  if (typeof imageSource === 'string') {
    const loaded = new Image();
    loaded.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      loaded.onload = () => resolve();
      loaded.onerror = (e) => reject(e);
      loaded.src = imageSource;
    });
    drawTarget = loaded;
  } else {
    drawTarget = imageSource;
  }

  const dims = getElementDimensions(drawTarget);
  if (dims.width <= 0 || dims.height <= 0) return null;

  const maxDim = Math.max(dims.width, dims.height);
  const scale = maxDim > maxDimLimit ? maxDimLimit / maxDim : 1;
  const width = Math.max(1, Math.round(dims.width * scale));
  const height = Math.max(1, Math.round(dims.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(drawTarget, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  return {
    rgba: imageData.data,
    width,
    height,
  };
}

function getBgWorker(): Worker {
  if (!bgWorkerInstance) {
    bgWorkerInstance = new Worker(new URL('../workers/bgRemoval.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return bgWorkerInstance;
}

async function segmentWithTransformersWorker(
  imageSource: HTMLImageElement | HTMLCanvasElement | string,
  modelKey: 'birefnet_lite' | 'ben2' | 'birefnet_portrait',
  device: 'webgpu' | 'wasm',
  onProgress?: (progressPct: number, status: string) => void
): Promise<HighQualitySegmentationResult | null> {
  const modelMeta = TRANSFORMERS_MODEL_MAP[modelKey];
  const dtype: 'fp16' | 'fp32' = device === 'webgpu' || modelKey === 'ben2' ? 'fp16' : 'fp32';

  onProgress?.(0, `Đang chuẩn bị mô hình ${modelMeta.label} (${device.toUpperCase()})...`);
  const pixels = await extractRgbaForWorker(imageSource);
  if (!pixels) return null;

  const worker = getBgWorker();
  const requestId = ++bgWorkerRequestId;

  return new Promise<HighQualitySegmentationResult | null>((resolve) => {
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      console.warn(`${modelMeta.label} worker timeout (120s)`);
      resolve(null);
    }, 120000);

    const cleanup = () => {
      clearTimeout(timeoutId);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const onMessage = (event: MessageEvent<BgWorkerResponse>) => {
      const msg = event.data;
      if (!msg || msg.requestId !== requestId) return;

      if (msg.type === 'progress') {
        onProgress?.(msg.progress, msg.status);
      } else if (msg.type === 'result') {
        if (settled) return;
        settled = true;
        cleanup();

        const normalized = new Float32Array(msg.maskData.length);
        for (let i = 0; i < msg.maskData.length; i++) {
          normalized[i] = normalizeRmbgAlpha(msg.maskData[i]);
        }

        resolve({
          maskData: normalized,
          width: msg.width,
          height: msg.height,
          engineLabel: `${modelMeta.label} (${device.toUpperCase()} ${dtype.toUpperCase()})`,
        });
      } else if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        console.warn(`Lỗi khi chạy mô hình ${modelMeta.label}:`, msg.error);
        resolve(null);
      }
    };

    const onError = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      console.warn(`Lỗi worker ${modelMeta.label}:`, err.message || err);
      resolve(null);
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    const req: BgWorkerRequest = {
      type: 'segment',
      requestId,
      modelId: modelMeta.id,
      device,
      dtype,
      rgba: pixels.rgba,
      width: pixels.width,
      height: pixels.height,
    };
    worker.postMessage(req, [pixels.rgba.buffer]);
  });
}

async function segmentWithImglyIsNet(
  imageSource: HTMLImageElement | HTMLCanvasElement | string,
  modelType: 'isnet_fp16' | 'isnet_quint8' = 'isnet_fp16',
  onProgress?: (progressPct: number, status: string) => void
): Promise<HighQualitySegmentationResult | null> {
  try {
    onProgress?.(0, `Đang chuẩn bị mô hình AI RMBG (${modelType})...`);

    let sourceInput: string | Blob = typeof imageSource === 'string' ? imageSource : '';
    if (imageSource instanceof HTMLImageElement) {
      if (!imageSource.complete || !imageSource.naturalWidth) {
        return null;
      }
      sourceInput = imageSource.src;
    } else if (imageSource instanceof HTMLCanvasElement) {
      const canvasBlob = await new Promise<Blob | null>((resolve) => imageSource.toBlob(resolve, 'image/png'));
      if (!canvasBlob) return null;
      sourceInput = canvasBlob;
    }

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('RMBG processing timeout (90s)')), 90000)
    );

    const blob = await Promise.race([
      removeBackground(sourceInput, {
        progress: (key, current, total) => {
          if (total > 0) {
            const pct = Math.round((current / total) * 100);
            onProgress?.(pct, `Đang tải mô hình AI RMBG (${modelType})...`);
          }
        },
        model: modelType,
        output: {
          format: 'image/png',
          quality: 1.0,
        },
      }),
      timeoutPromise,
    ]);

    const img = new Image();
    const url = URL.createObjectURL(blob);
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (e) => reject(e);
      img.src = url;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;

    const cutoutCanvas = document.createElement('canvas');
    cutoutCanvas.width = width;
    cutoutCanvas.height = height;
    const ctx = cutoutCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const maskData = new Float32Array(width * height);

    for (let i = 0; i < maskData.length; i++) {
      const rawAlpha = data[i * 4 + 3] / 255;
      maskData[i] = normalizeRmbgAlpha(rawAlpha);
    }

    return {
      cutoutCanvas,
      maskData,
      width,
      height,
      engineLabel: `RMBG IS-Net (${modelType === 'isnet_fp16' ? 'FP16 Heavy' : 'Quint8 Quantized'})`,
    };
  } catch (err) {
    console.warn('Lỗi khi chạy mô hình RMBG tách nền cao cấp:', err);
    return null;
  }
}

export async function segmentHighQuality(
  imageSource: HTMLImageElement | HTMLCanvasElement | string,
  onProgress?: (progressPct: number, status: string) => void,
  modelType: HighQualityBgModel = 'auto'
): Promise<HighQualitySegmentationResult | null> {
  if (modelType === 'isnet_fp16' || modelType === 'isnet_quint8') {
    return segmentWithImglyIsNet(imageSource, modelType, onProgress);
  }

  const webGpuAvailable = await hasWebGpuSupport();

  if (modelType === 'auto') {
    if (webGpuAvailable) {
      const biRefNetRes = await segmentWithTransformersWorker(imageSource, 'birefnet_lite', 'webgpu', onProgress);
      if (biRefNetRes) {
        return biRefNetRes;
      }
      onProgress?.(0, 'Chuyển sang mô hình dự phòng RMBG IS-Net...');
    }
    return segmentWithImglyIsNet(imageSource, 'isnet_fp16', onProgress);
  }

  const device: 'webgpu' | 'wasm' = webGpuAvailable ? 'webgpu' : 'wasm';
  const workerRes = await segmentWithTransformersWorker(imageSource, modelType, device, onProgress);
  if (workerRes) {
    return workerRes;
  }

  onProgress?.(0, 'Chuyển sang mô hình dự phòng RMBG IS-Net...');
  return segmentWithImglyIsNet(imageSource, 'isnet_fp16', onProgress);
}



/**
 * Applies segmentation mask to a canvas using bilinear sampling, smoothstep thresholding, and edge refinement.
 */
export function applyHighQualitySegmentationMask(
  ctx: CanvasRenderingContext2D,
  workWidth: number,
  workHeight: number,
  maskData: Float32Array,
  maskWidth: number,
  maskHeight: number,
  bgColor: string,
  edgeFeather: number = 0.5,
  upperHeadBounds?: UpperHeadBounds
) {
  const imgData = ctx.getImageData(0, 0, workWidth, workHeight);
  const data = imgData.data;
  const effectiveMask = upperHeadBounds
    ? pruneUpperBackgroundArtifacts(maskData, maskWidth, maskHeight, upperHeadBounds, data, workWidth, workHeight)
    : maskData;
  const [sourceBgR, sourceBgG, sourceBgB] = estimateSourceBackgroundRgb(data, workWidth, workHeight);

  let bgR = 255, bgG = 255, bgB = 255, bgA = 1;
  if (bgColor === 'transparent') {
    bgA = 0;
  } else {
    const hex = bgColor.replace('#', '');
    bgR = parseInt(hex.substring(0, 2), 16);
    bgG = parseInt(hex.substring(2, 4), 16);
    bgB = parseInt(hex.substring(4, 6), 16);
  }

  const lowThreshold = Math.max(0.02, 0.12 - edgeFeather * 0.05);
  const highThreshold = Math.min(0.98, 0.86 + edgeFeather * 0.05);
  const thresholdRange = highThreshold - lowThreshold || 1;

  for (let y = 0; y < workHeight; y++) {
    const yNorm = y / (workHeight - 1 || 1);
    for (let x = 0; x < workWidth; x++) {
      const xNorm = x / (workWidth - 1 || 1);
      const pixelIndex = (y * workWidth + x) * 4;

      // Bilinear mask interpolation for smooth sub-pixel confidence sampling
      const gx = xNorm * (maskWidth - 1);
      const gy = yNorm * (maskHeight - 1);
      const gx0 = Math.floor(gx);
      const gy0 = Math.floor(gy);
      const gx1 = Math.min(maskWidth - 1, gx0 + 1);
      const gy1 = Math.min(maskHeight - 1, gy0 + 1);
      const tx = gx - gx0;
      const ty = gy - gy0;

      const c00 = effectiveMask[gy0 * maskWidth + gx0] || 0;
      const c10 = effectiveMask[gy0 * maskWidth + gx1] || 0;
      const c01 = effectiveMask[gy1 * maskWidth + gx0] || 0;
      const c11 = effectiveMask[gy1 * maskWidth + gx1] || 0;

      const rawConfidence = (1 - tx) * (1 - ty) * c00 + tx * (1 - ty) * c10 + (1 - tx) * ty * c01 + tx * ty * c11;

      // Color-Guided Alpha Refinement for spotless background output
      let confidence = 0;
      const bgCutoff = Math.max(0.18, 0.25 - edgeFeather * 0.08);
      const fgCutoff = Math.min(0.92, 0.65 + edgeFeather * 0.10);

      if (rawConfidence <= bgCutoff) {
        confidence = 0;
      } else if (rawConfidence >= fgCutoff) {
        confidence = 1;
      } else {
        const normT = (rawConfidence - bgCutoff) / (fgCutoff - bgCutoff || 1);
        const smoothT = normT * normT * (3 - 2 * normT);

        // Color-guided edge matting: evaluate color distance to background wall
        const origR = data[pixelIndex];
        const origG = data[pixelIndex + 1];
        const origB = data[pixelIndex + 2];
        const colorDiffToBg = Math.hypot(origR - sourceBgR, origG - sourceBgG, origB - sourceBgB);

        if (colorDiffToBg < 24) {
          // Only suppress pixels matching the source backdrop. Comparing against
          // the requested white output used to erase light-colored clothing.
          confidence = smoothT * Math.pow(colorDiffToBg / 24, 1.5);
        } else {
          confidence = smoothT;
        }
      }

      const origR = data[pixelIndex];
      const origG = data[pixelIndex + 1];
      const origB = data[pixelIndex + 2];
      const origA = data[pixelIndex + 3] / 255;

      // Decontaminate foreground edge pixels from source backdrop color spill
      // (prevents dark/grey wall fringes around hair, ears, and light shirts)
      let fgR = origR;
      let fgG = origG;
      let fgB = origB;
      if (confidence > 0.04 && confidence < 0.92) {
        const effAlpha = Math.max(0.35, rawConfidence);
        const unmix = (c: number, bgC: number) =>
          Math.max(0, Math.min(255, (c - (1 - effAlpha) * bgC) / effAlpha));
        const decontamWeight = Math.min(1, (0.92 - confidence) / 0.55);
        fgR = origR * (1 - decontamWeight) + unmix(origR, sourceBgR) * decontamWeight;
        fgG = origG * (1 - decontamWeight) + unmix(origG, sourceBgG) * decontamWeight;
        fgB = origB * (1 - decontamWeight) + unmix(origB, sourceBgB) * decontamWeight;
      }

      const finalAlpha = origA * confidence + bgA * (1 - confidence);

      if (finalAlpha > 0.001) {
        data[pixelIndex] = Math.round(fgR * confidence + bgR * (1 - confidence));
        data[pixelIndex + 1] = Math.round(fgG * confidence + bgG * (1 - confidence));
        data[pixelIndex + 2] = Math.round(fgB * confidence + bgB * (1 - confidence));
        data[pixelIndex + 3] = Math.round(finalAlpha * 255);
      } else {
        data[pixelIndex + 3] = 0;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}
