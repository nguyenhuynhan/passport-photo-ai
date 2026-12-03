/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from '@google/genai';

export interface GeminiLandmarks {
  normTopHeadY: number;   // 0.0 to 1.0
  normEyeCenterY: number; // 0.0 to 1.0
  normChinY: number;      // 0.0 to 1.0
  normFaceCenterX: number;// 0.0 to 1.0
}

/**
 * Uses Gemini Vision API (Interactions API) to analyze portrait photos and detect normalized landmark coordinates
 * (top of head/hair, eye line, chin, face center X) without any hardcoded geometric multipliers.
 */
export async function detectLandmarksWithGemini(
  base64Image: string,
  apiKey: string
): Promise<GeminiLandmarks | null> {
  try {
    const ai = new GoogleGenAI({ apiKey });
    const mimeMatch = base64Image.match(/^data:(image\/\w+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const cleanBase64 = base64Image.replace(/^data:image\/\w+;base64,/, '');

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'Analyze this portrait photo for official passport photo alignment. Return JSON with normalized 0.0 to 1.0 coordinates for: 1) topHeadY (topmost edge of hair or head), 2) eyeCenterY (eye pupil line), 3) chinY (bottom tip of chin), 4) faceCenterX (center line of face between eyes).',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            topHeadY: { type: 'number', description: 'Normalized Y of top of hair/head (0.0 to 1.0)' },
            eyeCenterY: { type: 'number', description: 'Normalized Y of eye line center (0.0 to 1.0)' },
            chinY: { type: 'number', description: 'Normalized Y of chin bottom (0.0 to 1.0)' },
            faceCenterX: { type: 'number', description: 'Normalized X of face center (0.0 to 1.0)' },
          },
          required: ['topHeadY', 'eyeCenterY', 'chinY', 'faceCenterX'],
        },
      },
    });

    const jsonText = interaction.output_text;
    if (jsonText) {
      const parsed = JSON.parse(jsonText);
      return {
        normTopHeadY: Math.max(0.01, Math.min(0.95, parsed.topHeadY)),
        normEyeCenterY: Math.max(0.05, Math.min(0.95, parsed.eyeCenterY)),
        normChinY: Math.max(0.10, Math.min(0.99, parsed.chinY)),
        normFaceCenterX: Math.max(0.05, Math.min(0.95, parsed.faceCenterX)),
      };
    }
  } catch (err) {
    console.warn('Lỗi khi gọi Gemini Vision AI Landmark Detection:', err);
  }
  return null;
}
