import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_TOTAL_BANK_ITEMS,
  SYLLABUS_SEO_CONFIGS,
  type SyllabusSeoCounts,
} from '@/lib/sixthphysics-web/seo';
import {
  SYLLABUS_IDS,
  type PublicBankManifest,
  type SyllabusId,
} from '@/lib/sixthphysics-web/types';

interface LoadedManifestSummary {
  totalItems: number;
  generatedAt?: string;
  syllabi: Record<SyllabusId, SyllabusSeoCounts>;
}

let cachedSummary: LoadedManifestSummary | null = null;

function buildDefaultSummary(): LoadedManifestSummary {
  const syllabi = Object.fromEntries(
    SYLLABUS_IDS.map((sid) => [sid, SYLLABUS_SEO_CONFIGS[sid].defaultCounts]),
  ) as Record<SyllabusId, SyllabusSeoCounts>;
  return {
    totalItems: DEFAULT_TOTAL_BANK_ITEMS,
    syllabi,
  };
}

export function loadSeoBankCounts(): LoadedManifestSummary {
  if (cachedSummary) {
    return cachedSummary;
  }

  const manifestPath = path.join(
    process.cwd(),
    'public',
    'sixthphysics-data',
    'manifest.json'
  );

  if (!fs.existsSync(manifestPath)) {
    cachedSummary = buildDefaultSummary();
    return cachedSummary;
  }

  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PublicBankManifest>;
    const defaults = buildDefaultSummary();

    const syllabi: Record<SyllabusId, SyllabusSeoCounts> = {
      ...defaults.syllabi,
    };

    for (const id of SYLLABUS_IDS) {
      const entry = parsed.syllabi?.[id];
      if (!entry) {
        continue;
      }
      const topicCounts: Record<string, number> = {
        ...defaults.syllabi[id].topicCounts,
      };
      for (const topic of entry.topics ?? []) {
        topicCounts[topic.id] = topic.questionCount;
      }
      syllabi[id] = {
        questionCount: entry.questionCount ?? defaults.syllabi[id].questionCount,
        mcqCount: entry.mcqCount ?? defaults.syllabi[id].mcqCount,
        structuredCount:
          entry.structuredCount ?? defaults.syllabi[id].structuredCount,
        countsByLevel:
          entry.countsByLevel ?? defaults.syllabi[id].countsByLevel,
        topicCounts,
      };
    }

    cachedSummary = {
      totalItems: parsed.totalItems ?? defaults.totalItems,
      generatedAt: parsed.generatedAt,
      syllabi,
    };
    return cachedSummary;
  } catch {
    cachedSummary = buildDefaultSummary();
    return cachedSummary;
  }
}
