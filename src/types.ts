/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum PassportStandard {
  VIETNAM_4x6 = 'VIETNAM_4x6',
  VIETNAM_3x4 = 'VIETNAM_3x4',
  CHINA_VISA = 'CHINA_VISA',
  US_VISA = 'US_VISA',
  SCHENGEN = 'SCHENGEN',
  JAPAN_VISA = 'JAPAN_VISA',
  KOREA_VISA = 'KOREA_VISA',
  TAIWAN_VISA = 'TAIWAN_VISA',
  UK_PASSPORT = 'UK_PASSPORT',
  CANADA_PASSPORT = 'CANADA_PASSPORT',
  AUSTRALIA_PASSPORT = 'AUSTRALIA_PASSPORT',
  SINGAPORE_ICA = 'SINGAPORE_ICA',
  INDIA_PASSPORT = 'INDIA_PASSPORT',
  MALAYSIA_VISA = 'MALAYSIA_VISA',
  CUSTOM = 'CUSTOM',
}

export interface PhotoPreset {
  id: PassportStandard;
  name: string;
  country: string;
  widthMm: number;
  heightMm: number;
  aspectRatio: number; // width / height
  faceHeightMinPercent: number; // face height relative to total height
  faceHeightMaxPercent: number;
  defaultBgColor: string;
  description: string;
  overlaySpecs: {
    // Guidelines for overlay drawing
    headTopPercent: number; // top of head from top of photo
    chinPercent: number; // bottom of chin from top of photo
    eyeLinePercent: number; // eye line from top of photo
  };
}

export const PHOTO_PRESETS: Record<PassportStandard, PhotoPreset> = {
  [PassportStandard.VIETNAM_4x6]: {
    id: PassportStandard.VIETNAM_4x6,
    name: 'Ảnh Hộ chiếu Việt Nam (4x6 cm)',
    country: 'Việt Nam',
    widthMm: 40,
    heightMm: 60,
    aspectRatio: 2 / 3,
    faceHeightMinPercent: 58,
    faceHeightMaxPercent: 65,
    defaultBgColor: '#FFFFFF',
    description: 'Theo Cổng dịch vụ công Bộ Công An: ảnh 4x6 nền trắng, khuôn mặt chiếm khoảng 75% diện tích ảnh. Khung tự động giữ trọn cổ, cổ áo và vai; xuất 1200x1800px (300 DPI).',
    overlaySpecs: {
      // A 62% head-height crop preserves the official ~75% facial-area guidance
      // without producing the overly close, neck-cut framing rejected by reviewers.
      headTopPercent: 10,
      chinPercent: 72,
      eyeLinePercent: 40,
    }
  },
  [PassportStandard.VIETNAM_3x4]: {
    id: PassportStandard.VIETNAM_3x4,
    name: 'Ảnh Chứng chỉ / Hồ sơ Việt Nam (3x4 cm)',
    country: 'Việt Nam',
    widthMm: 30,
    heightMm: 40,
    aspectRatio: 3 / 4,
    faceHeightMinPercent: 70,
    faceHeightMaxPercent: 80,
    defaultBgColor: '#FFFFFF',
    description: 'Nền trắng hoặc nền xanh dương. Mặt chiếm 70%-80% chiều cao ảnh. Thường dùng cho chứng chỉ, bằng lái xe, thẻ học sinh/sinh viên.',
    overlaySpecs: {
      headTopPercent: 7,
      chinPercent: 82,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.CHINA_VISA]: {
    id: PassportStandard.CHINA_VISA,
    name: 'Ảnh Hộ chiếu / Visa Trung Quốc (3.3x4.8 cm)',
    country: 'Trung Quốc',
    widthMm: 33,
    heightMm: 48,
    aspectRatio: 3.3 / 4.8,
    faceHeightMinPercent: 60,
    faceHeightMaxPercent: 70,
    defaultBgColor: '#FFFFFF',
    description: 'Nền trắng tinh. Mặt hướng thẳng, đầu chiếm từ 28mm-33mm chiều cao ảnh (khoảng 60-70%). Chiều rộng đầu 15mm-22mm.',
    overlaySpecs: {
      headTopPercent: 8,
      chinPercent: 74,
      eyeLinePercent: 40,
    }
  },
  [PassportStandard.US_VISA]: {
    id: PassportStandard.US_VISA,
    name: 'Ảnh Hộ chiếu / Visa Mỹ (2x2 inch)',
    country: 'Hoa Kỳ (USA)',
    widthMm: 50.8,
    heightMm: 50.8,
    aspectRatio: 1,
    faceHeightMinPercent: 50,
    faceHeightMaxPercent: 69,
    defaultBgColor: '#FFFFFF',
    description: 'Nền trắng tinh theo chuẩn US State Dept: Đầu chiếm 50% đến 69% tổng chiều cao của ảnh. Mắt cách cạnh dưới từ 56% đến 69%.',
    overlaySpecs: {
      headTopPercent: 10,
      chinPercent: 72,
      eyeLinePercent: 40,
    }
  },
  [PassportStandard.SCHENGEN]: {
    id: PassportStandard.SCHENGEN,
    name: 'Ảnh Visa Châu Âu / Schengen (3.5x4.5 cm)',
    country: 'Châu Âu (EU)',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 3.5 / 4.5,
    faceHeightMinPercent: 70,
    faceHeightMaxPercent: 80,
    defaultBgColor: '#F0F0F0',
    description: 'Nền xám nhạt hoặc trắng nhạt chuẩn EU. Mặt chiếm 70% đến 80% (32mm - 36mm). Lưu ý: Đức từ 05/2025 chỉ nhận ảnh kỹ thuật số qua studio/quầy được cấp phép.',
    overlaySpecs: {
      headTopPercent: 6,
      chinPercent: 82,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.JAPAN_VISA]: {
    id: PassportStandard.JAPAN_VISA,
    name: 'Ảnh Visa / Hộ chiếu Nhật Bản (4.5x4.5 cm)',
    country: 'Nhật Bản',
    widthMm: 45,
    heightMm: 45,
    aspectRatio: 1,
    faceHeightMinPercent: 70,
    faceHeightMaxPercent: 80,
    defaultBgColor: '#FFFFFF',
    description: 'Nền trắng trơn. Khổ vuông 45x45mm, đầu (đỉnh tóc đến cằm) khoảng 34mm (±2mm), chiếm 70%-80% chiều cao ảnh, lộ rõ 2 tai.',
    overlaySpecs: {
      headTopPercent: 9,
      chinPercent: 83,
      eyeLinePercent: 44,
    }
  },
  [PassportStandard.KOREA_VISA]: {
    id: PassportStandard.KOREA_VISA,
    name: 'Ảnh Visa / Hộ chiếu Hàn Quốc (3.5x4.5 cm)',
    country: 'Hàn Quốc',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 35 / 45,
    faceHeightMinPercent: 70,
    faceHeightMaxPercent: 80,
    defaultBgColor: '#FFFFFF',
    description: 'Chuẩn KVAC / ĐSQ Hàn Quốc: nền trắng tinh (không dùng nền xanh/xám), đầu chiếm 70%-80% (32-36mm), rõ 2 tai, không đeo kính.',
    overlaySpecs: {
      headTopPercent: 6,
      chinPercent: 82,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.TAIWAN_VISA]: {
    id: PassportStandard.TAIWAN_VISA,
    name: 'Ảnh Visa / Hộ chiếu Đài Loan (3.5x4.5 cm)',
    country: 'Đài Loan',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 35 / 45,
    faceHeightMinPercent: 70,
    faceHeightMaxPercent: 80,
    defaultBgColor: '#FFFFFF',
    description: 'Chuẩn BOCA Đài Loan (ICAO): nền trắng tinh, đầu dài 32-36mm (70%-80%), rõ 2 tai, không chỉnh sửa làm đẹp.',
    overlaySpecs: {
      headTopPercent: 6,
      chinPercent: 82,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.UK_PASSPORT]: {
    id: PassportStandard.UK_PASSPORT,
    name: 'Ảnh Hộ chiếu / Visa Anh Quốc (3.5x4.5 cm)',
    country: 'Anh Quốc (UK)',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 35 / 45,
    faceHeightMinPercent: 64,
    faceHeightMaxPercent: 76,
    defaultBgColor: '#EDEDED',
    description: 'Chuẩn GOV.UK: nền kem nhạt hoặc xám nhạt, không bóng đổ. Chiều cao đầu từ 29mm-34mm (64%-76%), miệng khép, không đeo kính.',
    overlaySpecs: {
      headTopPercent: 10,
      chinPercent: 80,
      eyeLinePercent: 43,
    }
  },
  [PassportStandard.CANADA_PASSPORT]: {
    id: PassportStandard.CANADA_PASSPORT,
    name: 'Ảnh Hộ chiếu / Visa Canada (5x7 cm)',
    country: 'Canada',
    widthMm: 50,
    heightMm: 70,
    aspectRatio: 50 / 70,
    faceHeightMinPercent: 44,
    faceHeightMaxPercent: 52,
    defaultBgColor: '#FFFFFF',
    description: 'Khổ lớn 50x70mm, nền trắng/sáng. Chiều cao khuôn mặt (cằm đến đỉnh đầu) 31mm-36mm (44%-52% chiều cao ảnh), giữ trọn vai.',
    overlaySpecs: {
      headTopPercent: 16,
      chinPercent: 64,
      eyeLinePercent: 39,
    }
  },
  [PassportStandard.AUSTRALIA_PASSPORT]: {
    id: PassportStandard.AUSTRALIA_PASSPORT,
    name: 'Ảnh Hộ chiếu / Visa Úc (3.5x4.5 cm)',
    country: 'Úc (Australia)',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 35 / 45,
    faceHeightMinPercent: 71,
    faceHeightMaxPercent: 80,
    defaultBgColor: '#FFFFFF',
    description: 'Chuẩn Australian Passport Office (35-40 x 45-50mm): nền trắng hoặc xám rất nhạt, mặt 32-36mm (71%-80%), không đeo kính.',
    overlaySpecs: {
      headTopPercent: 6,
      chinPercent: 82,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.SINGAPORE_ICA]: {
    id: PassportStandard.SINGAPORE_ICA,
    name: 'Ảnh Hộ chiếu / Visa Singapore (3.5x4.5 cm)',
    country: 'Singapore',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 35 / 45,
    faceHeightMinPercent: 56,
    faceHeightMaxPercent: 78,
    defaultBgColor: '#FFFFFF',
    description: 'Chuẩn ICA Singapore: nền trắng trơn, đầu 25-35mm (56%-78% chiều cao ảnh), chụp trong 3 tháng gần nhất, tránh mặc áo trắng.',
    overlaySpecs: {
      headTopPercent: 9,
      chinPercent: 78,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.INDIA_PASSPORT]: {
    id: PassportStandard.INDIA_PASSPORT,
    name: 'Ảnh Hộ chiếu / e-Visa Ấn Độ (3.5x4.5 cm)',
    country: 'Ấn Độ (India)',
    widthMm: 35,
    heightMm: 45,
    aspectRatio: 35 / 45,
    faceHeightMinPercent: 80,
    faceHeightMaxPercent: 85,
    defaultBgColor: '#FFFFFF',
    description: 'Chuẩn ICAO mới (630x810px): nền trắng trơn, khuôn mặt cận chiếm 80%-85% chiều cao ảnh, không đeo kính.',
    overlaySpecs: {
      headTopPercent: 5,
      chinPercent: 87,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.MALAYSIA_VISA]: {
    id: PassportStandard.MALAYSIA_VISA,
    name: 'Ảnh Visa / Hộ chiếu Malaysia (3.5x5 cm)',
    country: 'Malaysia',
    widthMm: 35,
    heightMm: 50,
    aspectRatio: 35 / 50,
    faceHeightMinPercent: 60,
    faceHeightMaxPercent: 70,
    defaultBgColor: '#FFFFFF',
    description: 'Khổ 35x50mm, nền trắng trơn. Chiều cao đầu từ 30-35mm (chiếm 60%-70% chiều cao ảnh), mặc áo tối màu tương phản nền.',
    overlaySpecs: {
      headTopPercent: 10,
      chinPercent: 76,
      eyeLinePercent: 42,
    }
  },
  [PassportStandard.CUSTOM]: {
    id: PassportStandard.CUSTOM,
    name: 'Ảnh kích thước Tuỳ chỉnh',
    country: 'Tuỳ chọn',
    widthMm: 40,
    heightMm: 40,
    aspectRatio: 1,
    faceHeightMinPercent: 60,
    faceHeightMaxPercent: 70,
    defaultBgColor: '#FFFFFF',
    description: 'Tự do căn chỉnh tỉ lệ và chiều cao đầu phù hợp với nhu cầu riêng của bạn.',
    overlaySpecs: {
      headTopPercent: 8,
      chinPercent: 80,
      eyeLinePercent: 41,
    }
  }
};

export function getPresetForLanguage(lang: string): PhotoPreset {
  if (lang === 'vi') {
    return PHOTO_PRESETS[PassportStandard.VIETNAM_4x6];
  }
  if (lang === 'zh') {
    return PHOTO_PRESETS[PassportStandard.CHINA_VISA];
  }
  if (lang === 'en') {
    return PHOTO_PRESETS[PassportStandard.US_VISA];
  }
  return PHOTO_PRESETS[PassportStandard.VIETNAM_4x6];
}

export function detectInitialPreset(lang?: string): PhotoPreset {
  if (lang) {
    return getPresetForLanguage(lang);
  }
  if (typeof navigator !== 'undefined') {
    const browserLang = (navigator.language || (navigator as any).userLanguage || '').toLowerCase();
    if (browserLang.startsWith('zh')) {
      return PHOTO_PRESETS[PassportStandard.CHINA_VISA];
    }
    if (browserLang.startsWith('en')) {
      return PHOTO_PRESETS[PassportStandard.US_VISA];
    }
  }
  return PHOTO_PRESETS[PassportStandard.VIETNAM_4x6];
}

export interface ImageAdjustments {
  zoom: number;       // scale multiplier (e.g. 1.0 = fit)
  rotation: number;   // tilt angle in degrees (-45 to 45)
  offsetX: number;    // horizontal shift in px
  offsetY: number;    // vertical shift in px
  brightness: number; // 50 to 150 (percentage, default 100)
  contrast: number;   // 50 to 150 (percentage, default 100)
  saturation: number; // 0 to 200 (percentage, default 100)
}

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  zoom: 1.0,
  rotation: 0,
  offsetX: 0,
  offsetY: 0,
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

export interface BgColorOption {
  name: string;
  value: string;
  bgClass: string;
  borderClass: string;
}

export const BG_COLOR_OPTIONS: BgColorOption[] = [
  { name: 'Trắng', value: '#FFFFFF', bgClass: 'bg-white', borderClass: 'border-slate-300' },
  { name: 'Xanh nhạt', value: '#2B7FFF', bgClass: 'bg-[#2B7FFF]', borderClass: 'border-blue-400' },
  { name: 'Xanh đậm', value: '#002B7F', bgClass: 'bg-[#002B7F]', borderClass: 'border-indigo-900' },
  { name: 'Xám sáng', value: '#E5E7EB', bgClass: 'bg-gray-200', borderClass: 'border-gray-400' },
  { name: 'Trong suốt', value: 'transparent', bgClass: 'bg-slate-800', borderClass: 'border-slate-600' },
];
