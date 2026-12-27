/**
 * Extracts dominant brand colors from an uploaded logo image File using HTML5 Canvas.
 * Filters out transparent, near-white, near-black, and near-grey background pixels
 * so the suggested theme color matches the hospital's actual logo mark.
 */
function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function getSaturationAndLightness(r: number, g: number, b: number): { s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

function colorDistance(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export interface ExtractedLogoPalette {
  primary: string | null;
  palette: string[];
}

export async function extractColorsFromImageFile(file: File, maxColors = 5): Promise<ExtractedLogoPalette> {
  if (typeof document === "undefined") {
    return { primary: null, palette: [] };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const size = 96;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ primary: null, palette: [] });
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize RGB into buckets of 24 to group similar shades
        const buckets = new Map<string, { r: number; g: number; b: number; count: number; score: number }>();

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];

          // Ignore transparent pixels
          if (a < 180) continue;

          const { s, l } = getSaturationAndLightness(r, g, b);

          // Skip near-white backgrounds and near-black outlines/text
          if (l > 0.92 || l < 0.08) continue;

          // Strongly favor saturated brand colors over greys
          if (s < 0.12) continue;

          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;

          // Weight pixel by saturation & mid-range lightness for crisp UI theme picks
          const lightnessWeight = 1 - Math.abs(l - 0.45);
          const weight = 0.5 + s * 1.5 + Math.max(0, lightnessWeight) * 0.6;

          const existing = buckets.get(key);
          if (existing) {
            existing.r += r;
            existing.g += g;
            existing.b += b;
            existing.count += 1;
            existing.score += weight;
          } else {
            buckets.set(key, { r, g, b, count: 1, score: weight });
          }
        }

        URL.revokeObjectURL(objectUrl);

        if (buckets.size === 0) {
          resolve({ primary: null, palette: [] });
          return;
        }

        // Rank by weighted score and deduplicate visually close colors
        const sorted = Array.from(buckets.values())
          .map((bucket) => ({
            rgb: [bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count] as [number, number, number],
            score: bucket.score,
          }))
          .sort((a, b) => b.score - a.score);

        const picked: [number, number, number][] = [];
        for (const candidate of sorted) {
          if (picked.every((existing) => colorDistance(existing, candidate.rgb) > 48)) {
            picked.push(candidate.rgb);
            if (picked.length >= maxColors) break;
          }
        }

        const hexPalette = picked.map(([r, g, b]) => rgbToHex(r, g, b));
        resolve({
          primary: hexPalette[0] || null,
          palette: hexPalette,
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ primary: null, palette: [] });
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ primary: null, palette: [] });
    };

    img.src = objectUrl;
  });
}
