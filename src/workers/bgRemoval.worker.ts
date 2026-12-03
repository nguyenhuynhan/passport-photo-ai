/// <reference lib="webworker" />
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { env, pipeline, RawImage } from '@huggingface/transformers';

// Allow downloading ONNX models from Hugging Face Hub and cache them in browser Cache Storage
env.allowLocalModels = false;

export type TransformersBgModelId =
  | 'onnx-community/BiRefNet_lite-ONNX'
  | 'onnx-community/BEN2-ONNX'
  | 'onnx-community/BiRefNet-portrait-ONNX';

export interface BgWorkerRequest {
  type: 'segment';
  requestId: number;
  modelId: TransformersBgModelId;
  device: 'webgpu' | 'wasm';
  dtype: 'fp16' | 'fp32';
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

export type BgWorkerResponse =
  | {
      type: 'progress';
      requestId: number;
      progress: number;
      status: string;
    }
  | {
      type: 'result';
      requestId: number;
      maskData: Float32Array;
      width: number;
      height: number;
    }
  | {
      type: 'error';
      requestId: number;
      error: string;
    };

type SegmenterFn = (input: RawImage) => Promise<Array<{ mask: RawImage }>>;

let cachedKey: string | null = null;
let cachedSegmenter: SegmenterFn | null = null;
let loadingPromise: Promise<SegmenterFn> | null = null;

async function getSegmenter(
  modelId: TransformersBgModelId,
  device: 'webgpu' | 'wasm',
  dtype: 'fp16' | 'fp32',
  requestId: number
): Promise<SegmenterFn> {
  const key = `${modelId}::${device}::${dtype}`;
  if (cachedKey === key && cachedSegmenter) {
    return cachedSegmenter;
  }

  if (loadingPromise && cachedKey === key) {
    return loadingPromise;
  }

  cachedKey = key;
  cachedSegmenter = null;

  const fileProgress = new Map<string, { loaded: number; total: number }>();

  loadingPromise = (async () => {
    const seg = (await pipeline('image-segmentation', modelId, {
      device,
      dtype,
      progress_callback: (info: any) => {
        if (!info || typeof info !== 'object') return;
        if (info.status === 'progress' && info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
          fileProgress.set(info.file, { loaded: info.loaded, total: info.total });
          let totalLoaded = 0;
          let totalBytes = 0;
          for (const entry of fileProgress.values()) {
            totalLoaded += entry.loaded;
            totalBytes += entry.total;
          }
          const pct = totalBytes > 0 ? Math.min(99, Math.round((totalLoaded / totalBytes) * 100)) : 0;
          self.postMessage({
            type: 'progress',
            requestId,
            progress: pct,
            status: `Đang tải mô hình ${modelId.split('/')[1]} (${device.toUpperCase()})...`,
          } satisfies BgWorkerResponse);
        } else if (info.status === 'ready') {
          self.postMessage({
            type: 'progress',
            requestId,
            progress: 99,
            status: `Đang khởi tạo ${modelId.split('/')[1]} (${device.toUpperCase()})...`,
          } satisfies BgWorkerResponse);
        }
      },
    })) as unknown as SegmenterFn;

    cachedSegmenter = seg;
    loadingPromise = null;
    return seg;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    cachedKey = null;
    cachedSegmenter = null;
    loadingPromise = null;
    throw err;
  }
}

self.onmessage = async (event: MessageEvent<BgWorkerRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'segment') return;

  const { requestId, modelId, device, dtype, rgba, width, height } = msg;

  try {
    const segmenter = await getSegmenter(modelId, device, dtype, requestId);

    self.postMessage({
      type: 'progress',
      requestId,
      progress: 99,
      status: `Đang tách nền độ phân giải cao (${modelId.split('/')[1]})...`,
    } satisfies BgWorkerResponse);

    const rawRgb = new RawImage(rgba, width, height, 4).rgb();
    const outputs = await segmenter(rawRgb);

    const first = Array.isArray(outputs) ? outputs[0] : outputs;
    const maskImage: RawImage | undefined = first?.mask;
    if (!maskImage || !maskImage.data) {
      throw new Error('Segmentation pipeline returned empty mask');
    }

    const maskWidth = maskImage.width;
    const maskHeight = maskImage.height;
    const channels = maskImage.channels || 1;
    const pixelCount = maskWidth * maskHeight;
    const maskData = new Float32Array(pixelCount);

    for (let i = 0; i < pixelCount; i++) {
      maskData[i] = maskImage.data[i * channels] / 255;
    }

    const response: BgWorkerResponse = {
      type: 'result',
      requestId,
      maskData,
      width: maskWidth,
      height: maskHeight,
    };
    self.postMessage(response, [maskData.buffer]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({
      type: 'error',
      requestId,
      error: message,
    } satisfies BgWorkerResponse);
  }
};
