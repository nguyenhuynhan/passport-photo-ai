/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createServer } from 'vite';
import puppeteer, { Browser } from 'puppeteer';
import path from 'path';
import fs from 'fs';

const LOCAL_SCREENSHOT_DIR = path.resolve(process.cwd(), 'screenshots');

function resolveChromeExecutable(): string | undefined {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : undefined,
  ].filter((p): p is string => Boolean(p));

  return candidates.find((p) => fs.existsSync(p));
}

interface ModelRunSpec {
  label: string;
  query: string;
  screenshotFile: string;
  timeoutMs: number;
}

interface ModelRunResult {
  label: string;
  activeEngine: string;
  elapsedMs: number;
  screenshotFile: string;
}

async function captureModelRun(browser: Browser, serverUrl: string, spec: ModelRunSpec): Promise<ModelRunResult> {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });

  const start = Date.now();
  await page.goto(`${serverUrl}${spec.query}`, { waitUntil: 'domcontentloaded' });

  await page.waitForFunction(
    () => {
      const editorTest = (window as any).passportEditorTest;
      return editorTest && editorTest.hasCompletedAI() === true && !editorTest.isProcessing();
    },
    { timeout: spec.timeoutMs }
  );

  const elapsedMs = Date.now() - start;
  await new Promise((r) => setTimeout(r, 800));

  const activeEngine = await page.evaluate(() => {
    const editorTest = (window as any).passportEditorTest;
    return editorTest?.getActiveEngineUsed?.() || 'Unknown';
  });

  const screenshotPath = path.join(LOCAL_SCREENSHOT_DIR, spec.screenshotFile);
  const editorEl = await page.$('#photo_editor_section');
  if (editorEl) {
    await editorEl.screenshot({ path: screenshotPath });
  } else {
    await page.screenshot({ path: screenshotPath, fullPage: false });
  }

  await page.close();
  console.log(`  ✅ ${spec.label}: screenshots/${spec.screenshotFile} | Engine="${activeEngine}" | ${elapsedMs}ms`);

  return {
    label: spec.label,
    activeEngine,
    elapsedMs,
    screenshotFile: spec.screenshotFile,
  };
}

async function runModelComparisonSuite() {
  console.log('===========================================================');
  console.log('PASSPORT PHOTO AI - AUTOMATED ALL-MODEL COMPARISON SUITE');
  console.log('===========================================================\n');

  fs.mkdirSync(LOCAL_SCREENSHOT_DIR, { recursive: true });

  console.log('[1/3] Starting local Vite server on port 3338...');
  const server = await createServer({
    configFile: path.resolve(process.cwd(), 'vite.config.ts'),
    server: { port: 3338, host: 'localhost' },
  });
  await server.listen();
  const address = server.httpServer?.address();
  const actualPort = typeof address === 'object' && address ? address.port : 3338;
  const serverUrl = `http://localhost:${actualPort}`;

  const executablePath = resolveChromeExecutable();
  const browser = await puppeteer.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--enable-unsafe-webgpu',
      '--use-angle=vulkan',
      '--enable-features=Vulkan',
    ],
  });

  const specs: ModelRunSpec[] = [
    {
      label: 'BiRefNet-Lite (1024x1024 ONNX)',
      query: '?autotest=true&fastMode=false&modelType=birefnet_lite',
      screenshotFile: 'compare_model_0_birefnet_lite.png',
      timeoutMs: 120000,
    },
    {
      label: 'RMBG IS-Net FP16 (1024x1024 Heavy)',
      query: '?autotest=true&fastMode=false&modelType=isnet_fp16',
      screenshotFile: 'compare_model_1_rmbg_fp16.png',
      timeoutMs: 90000,
    },
    {
      label: 'RMBG IS-Net Quint8 (1024x1024 Quantized)',
      query: '?autotest=true&fastMode=false&modelType=isnet_quint8',
      screenshotFile: 'compare_model_2_rmbg_quint8.png',
      timeoutMs: 90000,
    },
    {
      label: 'MediaPipe SelfieSegmenter (256x256 Fast)',
      query: '?autotest=true&fastMode=true',
      screenshotFile: 'compare_model_3_mediapipe_fast.png',
      timeoutMs: 60000,
    },
  ];

  try {
    console.log('[2/3] Running all models in headless browser...');
    const results: ModelRunResult[] = [];
    for (const spec of specs) {
      results.push(await captureModelRun(browser, serverUrl, spec));
    }

    console.log('\n[3/3] BENCHMARK COMPARISON REPORT:');
    console.log('-----------------------------------------------------------');
    for (const r of results) {
      console.log(`• ${r.label} => Active: ${r.activeEngine} | ~${r.elapsedMs}ms`);
    }
    console.log('-----------------------------------------------------------');
  } finally {
    await browser.close();
    await server.close();
  }

  console.log('\n🎉 ALL-MODEL COMPARISON TEST COMPLETED SUCCESSFULLY!');
}

runModelComparisonSuite().catch((err) => {
  console.error('❌ Comparison script failed:', err);
  process.exit(1);
});
