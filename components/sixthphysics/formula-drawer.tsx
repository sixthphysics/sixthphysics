'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import type {
  EquationSpec,
  SyllabusId,
} from '@/lib/constants/syllabi';
import {
  groupEquationsBySixthPhysicsDomain,
  SYLLABUS_CATALOGUES,
  SYLLABUS_CONSTANTS,
  type SixthPhysicsDomainEquationEntry,
} from '@/lib/sixthphysics-web/formula-reference';
import {
  SIXTHPHYSICS_LEGAL_PATH,
  SIXTHPHYSICS_OFFICIAL_BOARD_LINKS,
} from '@/lib/sixthphysics-web/seo';
import { MathText, renderLatexToHtml } from '@/components/sixthphysics/math-text';
import { cn } from '@/lib/utils';

export interface FormulaDrawerProps {
  open: boolean;
  onClose: () => void;
  activeSyllabus: SyllabusId;
  activeLevel?: string;
}

const SYLLABUS_SHORT_LABELS: Record<SyllabusId, string> = {
  ib: 'IB Physics (2025 conventions)',
  alevel: 'UK A-Level (AQA / OCR / Edexcel / CIE)',
  ncuk: 'NCUK IFY (IFYPH005 conventions)',
  caie: 'CAIE International (9702 conventions)',
  'edexcel-ial': 'Pearson Edexcel IAL (WPH11–16)',
  ap1: 'AP Physics 1 (Fall 2024 CED)',
  ap2: 'AP Physics 2 (Fall 2024 CED)',
};

const GRAVITY_CALLOUT: Record<
  SyllabusId,
  { badge: string; detail: string }
> = {
  ib: {
    badge: 'g = 9.8 m s⁻²',
    detail:
      'IB 2025 numerical convention · First law Q = ΔU + W (W = +PΔV work by gas)',
  },
  alevel: {
    badge: 'g = 9.81 m s⁻²',
    detail:
      'UK A-Level convention · Quote final answers to minimum s.f. of data',
  },
  ncuk: {
    badge: 'g = 9.81 m s⁻²',
    detail:
      'NCUK IFYPH005 convention · First law ΔU = ΔQ + ΔW (+ΔW work on gas) · 3 s.f. answers',
  },
  caie: {
    badge: 'g = 9.81 m s⁻²',
    detail:
      'CAIE 9702 convention · T/K = T/°C + 273.15 · First law ΔU = q + w (+w work on system)',
  },
  'edexcel-ial': {
    badge: 'g = 9.81 m s⁻²',
    detail:
      'Pearson Edexcel IAL WPH11–16 convention · Match s.f. to supplied data',
  },
  ap1: {
    badge: 'g = 9.8 m s⁻²',
    detail:
      'AP Physics 1 Fall 2024 CED (Units 1–8 incl. Fluids) · 10 m s⁻² permitted · Algebra-based',
  },
  ap2: {
    badge: 'g = 9.8 m s⁻²',
    detail:
      'AP Physics 2 Fall 2024 CED (Units 9–15) · First law ΔU = Q + W (W = −PΔV work on gas)',
  },
};

type LevelFilterMode =
  | 'ALL'
  | 'SL'
  | 'HL_ONLY'
  | 'Y12'
  | 'Y13_ONLY'
  | 'IFY-S1'
  | 'IFY-S2'
  | 'AS'
  | 'A2_ONLY'
  | 'IAS'
  | 'IA2_ONLY';

function deriveInitialLevelFilter(
  syllabus: SyllabusId,
  activeLevel?: string
): LevelFilterMode {
  if (!activeLevel) return 'ALL';
  const normalized = activeLevel.trim().toUpperCase();
  if (normalized === 'ALL' || normalized === '') return 'ALL';

  if (syllabus === 'ib') {
    if (normalized === 'SL') return 'SL';
    return 'ALL';
  }
  if (syllabus === 'alevel') {
    if (normalized === 'Y12' || normalized === 'AS') return 'Y12';
    return 'ALL';
  }
  if (syllabus === 'ncuk') {
    if (normalized === 'S1' || normalized === 'IFY-S1') return 'IFY-S1';
    if (normalized === 'S2' || normalized === 'IFY-S2') return 'IFY-S2';
    return 'ALL';
  }
  if (syllabus === 'caie') {
    if (normalized === 'AS') return 'AS';
    return 'ALL';
  }
  if (syllabus === 'edexcel-ial') {
    if (normalized === 'IAS' || normalized === 'AS') return 'IAS';
    return 'ALL';
  }
  return 'ALL';
}

function getLevelPills(
  syllabus: SyllabusId
): Array<{ id: LevelFilterMode; label: string }> {
  if (syllabus === 'ib') {
    return [
      { id: 'ALL', label: 'All (SL + HL)' },
      { id: 'SL', label: 'SL core' },
      { id: 'HL_ONLY', label: 'HL only' },
    ];
  }
  if (syllabus === 'alevel') {
    return [
      { id: 'ALL', label: 'All (Y12 + Y13)' },
      { id: 'Y12', label: 'Y12 (AS)' },
      { id: 'Y13_ONLY', label: 'Y13 only' },
    ];
  }
  if (syllabus === 'caie') {
    return [
      { id: 'ALL', label: 'All (AS + A2)' },
      { id: 'AS', label: 'AS (Topics 1–11)' },
      { id: 'A2_ONLY', label: 'A2 only (Topics 12–25)' },
    ];
  }
  if (syllabus === 'edexcel-ial') {
    return [
      { id: 'ALL', label: 'All (IAS + IA2)' },
      { id: 'IAS', label: 'IAS (Units 1–3)' },
      { id: 'IA2_ONLY', label: 'IA2 only (Units 4–6)' },
    ];
  }
  if (syllabus === 'ap1') {
    return [{ id: 'ALL', label: 'AP Physics 1 (Units 1–8)' }];
  }
  if (syllabus === 'ap2') {
    return [{ id: 'ALL', label: 'AP Physics 2 (Units 9–15)' }];
  }
  return [
    { id: 'ALL', label: 'All IFY' },
    { id: 'IFY-S1', label: 'Semester 1' },
    { id: 'IFY-S2', label: 'Semester 2' },
  ];
}

function matchesEquationLevel(
  eq: EquationSpec,
  subLevelsCovered: readonly string[],
  filter: LevelFilterMode
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'SL') return eq.level === 'SL' && subLevelsCovered.includes('SL');
  if (filter === 'HL_ONLY') return eq.level === 'HL';
  if (filter === 'Y12') return eq.level === 'Y12' && subLevelsCovered.includes('Y12');
  if (filter === 'Y13_ONLY') return eq.level === 'Y13';
  if (filter === 'IFY-S1') {
    return eq.level === 'IFY-S1' || subLevelsCovered.includes('IFY-S1');
  }
  if (filter === 'IFY-S2') {
    return eq.level === 'IFY-S2' || subLevelsCovered.includes('IFY-S2');
  }
  if (filter === 'AS') return eq.level === 'AS' && subLevelsCovered.includes('AS');
  if (filter === 'A2_ONLY') return eq.level === 'A2';
  if (filter === 'IAS') return eq.level === 'IAS' && subLevelsCovered.includes('IAS');
  if (filter === 'IA2_ONLY') return eq.level === 'IA2';
  return true;
}

export function FormulaDrawer({
  open,
  onClose,
  activeSyllabus,
  activeLevel,
}: FormulaDrawerProps) {
  const [selectedSyllabus, setSelectedSyllabus] =
    useState<SyllabusId>(activeSyllabus);
  const [levelFilter, setLevelFilter] = useState<LevelFilterMode>(() =>
    deriveInitialLevelFilter(activeSyllabus, activeLevel)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [constantsExpanded, setConstantsExpanded] = useState(true);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedSyllabus(activeSyllabus);
    setLevelFilter(deriveInitialLevelFilter(activeSyllabus, activeLevel));
  }, [activeSyllabus, activeLevel]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const catalogue = SYLLABUS_CATALOGUES[selectedSyllabus];
  const constantsList = SYLLABUS_CONSTANTS[selectedSyllabus];
  const gravityInfo = GRAVITY_CALLOUT[selectedSyllabus];
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredConstants = useMemo(() => {
    if (!normalizedQuery) return constantsList;
    return constantsList.filter(
      (c) =>
        c.name.toLowerCase().includes(normalizedQuery) ||
        c.symbolLatex.toLowerCase().includes(normalizedQuery) ||
        c.valueText.toLowerCase().includes(normalizedQuery) ||
        c.siUnit.toLowerCase().includes(normalizedQuery)
    );
  }, [constantsList, normalizedQuery]);

  const domainGroups = useMemo(() => {
    const matchedEntries: SixthPhysicsDomainEquationEntry[] = [];

    for (const topic of catalogue.topics) {
      const topicMatchesQuery =
        normalizedQuery.length > 0 &&
        (topic.title.toLowerCase().includes(normalizedQuery) ||
          topic.code.toLowerCase().includes(normalizedQuery));

      for (const sub of topic.subtopics) {
        const subMatchesQuery =
          normalizedQuery.length > 0 &&
          (sub.title.toLowerCase().includes(normalizedQuery) ||
            sub.code.toLowerCase().includes(normalizedQuery));

        const matchedEquations = sub.equations.filter((eq) => {
          if (!matchesEquationLevel(eq, sub.levelsCovered, levelFilter)) {
            return false;
          }
          if (!normalizedQuery || topicMatchesQuery || subMatchesQuery) {
            return true;
          }
          const haystack = [
            eq.label,
            eq.plainText,
            eq.latex,
            eq.siUnitsSummary,
            eq.notes ?? '',
            ...(eq.variables ?? []).flatMap((v) => [
              v.symbol,
              v.meaning,
              v.siUnit,
            ]),
          ]
            .join(' ')
            .toLowerCase();

          return haystack.includes(normalizedQuery);
        });

        for (const eq of matchedEquations) {
          matchedEntries.push({
            equation: eq,
            subtopicId: sub.id,
            subtopicCode: sub.code,
            subtopicTitle: sub.title,
            topicId: topic.id,
            topicCode: topic.code,
            topicTitle: topic.title,
          });
        }
      }
    }

    return groupEquationsBySixthPhysicsDomain(matchedEntries);
  }, [catalogue, levelFilter, normalizedQuery]);

  const totalMatchingEquations = useMemo(
    () =>
      domainGroups.reduce((acc, group) => acc + group.entries.length, 0),
    [domainGroups]
  );

  const officialBoardLinks = useMemo(() => {
    if (selectedSyllabus === 'ib') {
      return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter((item) => item.id === 'ib');
    }
    if (selectedSyllabus === 'ncuk') {
      return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter(
        (item) => item.id === 'ncuk'
      );
    }
    if (selectedSyllabus === 'caie') {
      return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter(
        (item) => item.id === 'cambridge-intl'
      );
    }
    if (selectedSyllabus === 'edexcel-ial') {
      return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter(
        (item) => item.id === 'pearson-ial'
      );
    }
    if (selectedSyllabus === 'ap1') {
      return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter(
        (item) => item.id === 'ap-physics-1'
      );
    }
    if (selectedSyllabus === 'ap2') {
      return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter(
        (item) => item.id === 'ap-physics-2'
      );
    }
    return SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.filter(
      (item) =>
        item.id === 'aqa' ||
        item.id === 'pearson' ||
        item.id === 'ocr' ||
        item.id === 'cambridge-intl' ||
        item.id === 'wjec'
    );
  }, [selectedSyllabus]);

  if (!open) {
    return null;
  }

  const levelPills = getLevelPills(selectedSyllabus);
  const showConstantsBody =
    constantsExpanded || (normalizedQuery.length > 0 && filteredConstants.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`${SYLLABUS_SHORT_LABELS[selectedSyllabus]} unofficial quick-reference formula drawer`}
      onClick={onClose}
    >
      <aside
        className="sp-card flex h-full w-full max-w-[560px] flex-col overflow-hidden rounded-none text-[var(--sp-ink)] sm:m-3 sm:h-[calc(100%-1.5rem)] sm:rounded-[1.25rem]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header & controls */}
        <div className="border-b-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-4 pt-4 pb-3.5 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="sp-keycap sp-keycap--selected" aria-hidden="true">
                <BookOpen className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[17px] font-extrabold tracking-tight text-[var(--sp-ink)]">
                  Unofficial Quick-Reference Equations
                </h2>
                <p className="mt-0.5 truncate text-[13px] text-[var(--sp-muted)]">
                  {SYLLABUS_SHORT_LABELS[selectedSyllabus]} ·{' '}
                  <span className="font-semibold tabular-nums">
                    {totalMatchingEquations}{' '}
                    {totalMatchingEquations === 1 ? 'equation' : 'equations'}
                  </span>{' '}
                  across {domainGroups.length}{' '}
                  {domainGroups.length === 1 ? 'domain' : 'domains'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close formula drawer"
              className="sp-key sp-key--neutral sp-key--sm inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            >
              <X className="h-4 w-4" aria-hidden="true" strokeWidth={2.75} />
            </button>
          </div>

          <p
            data-testid="formula-drawer-unofficial-banner"
            className="mt-2.5 rounded-xl border border-[var(--sp-warn)]/40 bg-[var(--sp-warn-tint)] px-3 py-2 text-[12px] font-semibold leading-snug text-[var(--sp-warn-ink)]"
          >
            Unofficial Quick-Reference Physics Equations — Grouped by SixthPhysics
            physics domains for study convenience. Always verify against your
            official exam board data booklet.
          </p>

          {/* Syllabus tabs */}
          <div
            className="sp-seg mt-3 flex w-full"
            role="tablist"
            aria-label="Select syllabus reference"
          >
            {(['ib', 'alevel', 'ncuk'] as const).map((syl) => {
              const isActive = selectedSyllabus === syl;
              return (
                <button
                  key={syl}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setSelectedSyllabus(syl);
                    setLevelFilter('ALL');
                  }}
                  className="sp-seg-item flex-1 px-3 py-2 text-[13px]"
                >
                  {syl === 'ib'
                    ? 'IB Physics'
                    : syl === 'alevel'
                      ? 'A-Level'
                      : 'NCUK'}
                </button>
              );
            })}
          </div>

          {/* Level filter */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {levelPills.map((pill) => {
              const active = levelFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLevelFilter(pill.id)}
                  className={cn(
                    'sp-key sp-key--sm rounded-full px-3 py-1 text-[12.5px] font-bold',
                    active ? 'sp-key--selected' : 'sp-key--neutral text-[var(--sp-muted)]'
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Search */}
          <div className="relative mt-3.5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--sp-muted)]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search formulas, symbols or units"
              aria-label="Search formulas, symbols, or units"
              className="sp-well w-full rounded-2xl py-2.5 pr-10 pl-10 text-sm font-medium text-[var(--sp-ink)] placeholder:text-[var(--sp-muted)] focus:border-[var(--sp-accent)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear formula search"
                className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--sp-track)] text-[var(--sp-muted)] transition-colors hover:text-[var(--sp-ink)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2.75} />
              </button>
            )}
          </div>

          {/* Gravity & sign convention */}
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12.5px]">
            <span className="sp-chip sp-chip--accent tabular-nums">
              <MathText text={gravityInfo.badge} />
            </span>
            <span className="leading-snug text-[var(--sp-muted)]">
              <MathText text={gravityInfo.detail} />
            </span>
          </div>
        </div>

        {/* Scrollable booklet content */}
        <div className="flex-1 space-y-6 overflow-y-auto bg-[var(--sp-bg)] px-4 py-5 sm:px-5">
          {/* Fundamental constants */}
          {filteredConstants.length > 0 && (
            <section className="sp-card overflow-hidden rounded-2xl">
              <button
                type="button"
                onClick={() => setConstantsExpanded((prev) => !prev)}
                aria-expanded={showConstantsBody}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--sp-surface-subtle)]"
              >
                <span className="flex items-center gap-2 text-[15px] font-extrabold text-[var(--sp-ink)]">
                  Fundamental constants
                  <span className="sp-chip tabular-nums text-[var(--sp-muted)]">
                    {filteredConstants.length}
                  </span>
                </span>
                {showConstantsBody ? (
                  <ChevronDown
                    className="h-5 w-5 text-[var(--sp-muted)]"
                    aria-hidden="true"
                    strokeWidth={2.5}
                  />
                ) : (
                  <ChevronRight
                    className="h-5 w-5 text-[var(--sp-muted)]"
                    aria-hidden="true"
                    strokeWidth={2.5}
                  />
                )}
              </button>

              {showConstantsBody && (
                <div className="divide-y-2 divide-[var(--sp-surface-subtle)] border-t-2 border-[var(--sp-border)]">
                  {filteredConstants.map((constant) => (
                    <div
                      key={`${selectedSyllabus}-${constant.symbolLatex}-${constant.name}`}
                      className={cn(
                        'grid grid-cols-[52px_1fr_auto] items-center gap-2.5 px-4 py-2.5 text-[13px]',
                        constant.highlight && 'bg-[var(--sp-accent-tint)]'
                      )}
                    >
                      <span
                        className="font-semibold text-[var(--sp-ink)]"
                        dangerouslySetInnerHTML={{
                          __html: renderLatexToHtml(constant.symbolLatex, {
                            displayMode: false,
                          }),
                        }}
                      />
                      <span className="text-[var(--sp-muted)]">
                        {constant.name}
                      </span>
                      <span className="text-right font-bold tabular-nums text-[var(--sp-ink)]">
                        <MathText
                          text={`${constant.valueText} ${constant.siUnit}`.trim()}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Physics-domain equation groups */}
          {domainGroups.length === 0 ? (
            <div className="sp-well p-7 text-center">
              <p className="text-[15px] font-extrabold text-[var(--sp-ink)]">
                No formulas match &ldquo;{searchQuery.trim()}&rdquo;
              </p>
              <p className="mx-auto mt-1.5 max-w-[40ch] text-[13px] text-[var(--sp-muted)]">
                Try a symbol like λ or E_k, a topic code, or a unit.
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="sp-key sp-key--neutral mt-4 inline-flex items-center rounded-xl px-4 py-2 text-[13px] font-extrabold"
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            domainGroups.map((domain) => (
              <section key={domain.domainId} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex min-w-0 items-center gap-2 text-[15px] font-extrabold text-[var(--sp-ink)]">
                    <span className="sp-chip sp-chip--accent shrink-0 tabular-nums">
                      Domain {domain.domainCode}
                    </span>
                    <span className="truncate">{domain.domainTitle}</span>
                  </h3>
                  <span className="sp-chip shrink-0 tabular-nums text-[var(--sp-muted)]">
                    {domain.entries.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {domain.entries.map((entry) => {
                    const eq = entry.equation;
                    return (
                      <article
                        key={eq.id}
                        className="sp-card rounded-2xl p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[14px] font-bold text-[var(--sp-ink)]">
                              {eq.label}
                            </p>
                            <p className="mt-0.5 text-[11.5px] font-medium text-[var(--sp-muted)]">
                              {entry.subtopicCode} · {entry.subtopicTitle}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="sp-chip text-[11.5px]">
                              {eq.level}
                            </span>
                            <span
                              className={cn(
                                'sp-chip text-[11.5px]',
                                eq.inDataBooklet
                                  ? 'sp-chip--success'
                                  : 'sp-chip--warn'
                              )}
                            >
                              {eq.inDataBooklet ? 'Reference' : 'Recall'}
                            </span>
                          </div>
                        </div>

                        <div
                          className="sp-well my-2.5 overflow-x-auto rounded-xl px-3 py-2 text-sm text-[var(--sp-ink)]"
                          dangerouslySetInnerHTML={{
                            __html: renderLatexToHtml(eq.latex, {
                              displayMode: true,
                            }),
                          }}
                        />

                        {eq.variables && eq.variables.length > 0 ? (
                          <ul className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-[var(--sp-muted)]">
                            {eq.variables.map((v) => (
                              <li key={`${eq.id}-${v.symbol}`}>
                                <MathText
                                  text={`${v.symbol}: ${v.meaning} (${v.siUnit})`}
                                />
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[12px] text-[var(--sp-muted)]">
                            <MathText text={eq.siUnitsSummary} />
                          </p>
                        )}

                        {eq.notes && (
                          <p className="mt-1.5 text-[12px] text-[var(--sp-muted)]">
                            <MathText text={eq.notes} />
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}

          {/* Official board links */}
          <section
            data-testid="formula-drawer-official-links"
            className="sp-well rounded-2xl p-4 text-[12.5px]"
          >
            <h3 className="font-extrabold text-[var(--sp-ink)]">
              Official Exam Board Specifications &amp; Data Booklets
            </h3>
            <p className="mt-1 leading-relaxed text-[var(--sp-muted)]">
              For authoritative examination tables, always consult the official
              publication from your awarding body:
            </p>
            <ul className="mt-2.5 space-y-1.5">
              {officialBoardLinks.map((board) => (
                <li key={board.id}>
                  <a
                    href={board.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-[var(--sp-accent-ink)] underline decoration-[var(--sp-line-strong)] underline-offset-2 hover:text-[var(--sp-ink)]"
                  >
                    <span>{board.label}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                  <span className="text-[var(--sp-muted)]"> — {board.note}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[11.5px] text-[var(--sp-muted)]">
              SixthPhysics is an independent resource and is not affiliated with
              or endorsed by any awarding body.{' '}
              <Link
                href={`${SIXTHPHYSICS_LEGAL_PATH}#trademarks`}
                onClick={onClose}
                className="font-semibold underline hover:text-[var(--sp-ink)]"
              >
                Trademark &amp; Independence Notice
              </Link>
              .
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
