import fs from 'node:fs';
import path from 'node:path';
import { getFallbackQuestions } from '@/lib/sixthphysics-web';

const FORBIDDEN_COPYRIGHT_REGEX =
  /©\s*(IBO|AQA|Pearson|OCR|Cambridge|WJEC|Eduqas|NCUK|College\s*Board)|International Baccalaureate Organization|\b(SPECIMEN PAPER|EXAMINATION PAPER)\b/i;

const FORBIDDEN_SERIAL_HEADER_REGEX =
  /\b([MN](?:1[0-9]|2[0-9])\/\d\/[A-Z0-9]+|740[78]\/[123]|H[15]5[67]\/\d{2}|9PH0\/\d{2}|9702\/\d{2}|WPH1[1-6]\/\d{2})\b/;

const FORBIDDEN_SVG_EXTERNAL_OR_RASTER_REGEX =
  /<image\b|xlink:href\s*=|https?:\/\/[^"'>]*?(ibo|aqa|pearson|ocr|cambridge|wjec|eduqas|ncuk|collegeboard)/i;

interface BankItemLike {
  id: string;
  stem?: string;
  workedSolution?: string;
  options?: Array<{ text?: string; feedback?: string }>;
  parts?: Array<{
    prompt?: string;
    expectedAnswer?: string;
    workingSteps?: string[];
    visual?: { svgMarkup?: string };
  }>;
  markScheme?: Array<{ criterion?: string }>;
  visual?: { svgMarkup?: string };
}

function assertItemsPassBrandGuard(items: readonly BankItemLike[]) {
  const violations: string[] = [];

  for (const item of items) {
    const textPayload = JSON.stringify({
      stem: item.stem,
      workedSolution: item.workedSolution,
      options: item.options,
      parts: item.parts?.map((pt) => ({
        prompt: pt.prompt,
        expectedAnswer: pt.expectedAnswer,
        workingSteps: pt.workingSteps,
      })),
      markScheme: item.markScheme,
    });

    const copyMatch = textPayload.match(FORBIDDEN_COPYRIGHT_REGEX);
    if (copyMatch) {
      violations.push(`${item.id}: forbidden copyright phrase "${copyMatch[0]}"`);
    }

    const serialMatch = textPayload.match(FORBIDDEN_SERIAL_HEADER_REGEX);
    if (serialMatch) {
      violations.push(`${item.id}: forbidden official serial "${serialMatch[0]}"`);
    }

    const svgStrings = [
      item.visual?.svgMarkup ?? '',
      ...(item.parts ?? []).map((pt) => pt.visual?.svgMarkup ?? ''),
    ].filter(Boolean);

    for (const svg of svgStrings) {
      const svgMatch = svg.match(FORBIDDEN_SVG_EXTERNAL_OR_RASTER_REGEX);
      if (svgMatch) {
        violations.push(`${item.id}: forbidden SVG embed "${svgMatch[0]}"`);
      }
    }
  }

  expect(violations).toEqual([]);
}

describe('Clean-room brand, copyright & SVG isolation guard', () => {
  it('ensures fallback bank items contain zero third-party copyright notices, official paper serials, or embedded logos', () => {
    const fallbackItems = getFallbackQuestions();
    expect(fallbackItems.length).toBeGreaterThan(0);
    assertItemsPassBrandGuard(fallbackItems);
  });

  it('ensures all compiled dataset items (when present locally) pass the clean-room brand & SVG guard', () => {
    const allItemsPath = path.join(
      process.cwd(),
      'dataset',
      'sixthphysics-bank',
      'bank',
      'all-items.json'
    );
    if (!fs.existsSync(allItemsPath)) {
      return;
    }

    const parsed = JSON.parse(fs.readFileSync(allItemsPath, 'utf8')) as
      | BankItemLike[]
      | { items?: BankItemLike[] };
    const items = Array.isArray(parsed) ? parsed : (parsed.items ?? []);
    expect(items.length).toBeGreaterThan(0);
    assertItemsPassBrandGuard(items);
  });
});
