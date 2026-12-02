import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, ExternalLink, Lock, Mail } from 'lucide-react';
import { LocalStorageControls } from '@/components/sixthphysics/local-storage-controls';
import {
  SIXTHPHYSICS_EXTERNAL_LINKS,
  SIXTHPHYSICS_IBO_VERBATIM_DISCLAIMER,
  SIXTHPHYSICS_LEGAL_EMAIL,
  SIXTHPHYSICS_LICENSE_URLS,
  SIXTHPHYSICS_OFFICIAL_BOARD_LINKS,
  SYLLABUS_SEO_LIST,
  buildLegalMetadata,
} from '@/lib/sixthphysics-web/seo';

export const metadata: Metadata = buildLegalMetadata();

export default function LegalPage() {
  return (
    <div className="min-h-screen bg-[var(--sp-bg)] text-[var(--sp-ink)]">
      <header className="sticky top-0 z-30 border-b-2 border-[var(--sp-border)] bg-[var(--sp-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 rounded-xl py-0.5 text-left"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--sp-accent)] text-white shadow-[0_3px_0_var(--sp-accent-lip)] transition-transform duration-100 group-hover:-translate-y-px"
            >
              <svg
                viewBox="0 0 20 20"
                fill="none"
                className="h-5 w-5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="10" cy="10" r="6.5" strokeOpacity="0.45" />
                <path d="M4.2 10c1.8-3.4 3.9-3.4 5.8 0s4 3.4 5.8 0" />
              </svg>
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-[var(--sp-ink)]">
              SixthPhysics
            </span>
          </Link>

          <nav
            aria-label="Legal and study navigation"
            className="flex flex-wrap items-center gap-1.5"
          >
            {SYLLABUS_SEO_LIST.map((item) => (
              <Link
                key={item.syllabus}
                href={item.path}
                className="rounded-xl border-2 border-transparent px-3 py-1.5 text-[13px] font-semibold text-[var(--sp-muted)] transition-colors hover:border-[var(--sp-border)] hover:bg-[var(--sp-surface-subtle)] hover:text-[var(--sp-ink)]"
              >
                {item.navLabel}
              </Link>
            ))}
            <Link
              href="/"
              className="sp-key sp-key--primary ml-1 inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-extrabold"
            >
              Practice Desk
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-[1100px] space-y-8 px-4 py-8 sm:px-6 sm:py-12"
      >
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-[13px] font-semibold text-[var(--sp-muted)]"
        >
          <Link href="/" className="hover:text-[var(--sp-ink)]">
            SixthPhysics
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-[var(--sp-ink)]">Legal, Privacy &amp; IP Notice</span>
        </nav>

        <section className="sp-card p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sp-border)] bg-[var(--sp-accent-tint)] px-3 py-1 text-[12px] font-bold text-[var(--sp-accent-ink)]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              UK GDPR · PECR · Clean-Room IP Notice
            </span>
            <span className="inline-flex items-center rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3 py-1 text-[12px] font-semibold text-[var(--sp-muted)]">
              Last updated: December 2026
            </span>
          </div>

          <h1 className="mt-4 text-[26px] leading-tight font-extrabold tracking-tight text-[var(--sp-ink)] sm:text-[34px]">
            Legal, Privacy, Trademark &amp; Copyright Notices
          </h1>
          <p className="mt-2.5 max-w-[74ch] text-[15px] leading-relaxed text-[var(--sp-muted)]">
            SixthPhysics (<strong className="text-[var(--sp-ink)]">https://sixthphysics.co.uk</strong>)
            is an independent, non-commercial UK educational project generating
            original, solver-verified physics practice materials for pre-university
            students aged 16–18.
          </p>

          <div className="mt-5 flex flex-wrap gap-2 text-[13px] font-bold">
            <a
              href="#trademarks"
              className="rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3 py-1.5 hover:border-[var(--sp-accent)]"
            >
              1. Non-Affiliation &amp; Trademarks
            </a>
            <a
              href="#copyright-takedown"
              className="rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3 py-1.5 hover:border-[var(--sp-accent)]"
            >
              2. Copyright &amp; Direct Takedown
            </a>
            <a
              href="#privacy"
              className="rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3 py-1.5 hover:border-[var(--sp-accent)]"
            >
              3. Privacy &amp; Local Storage
            </a>
            <a
              href="#disclaimer"
              className="rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3 py-1.5 hover:border-[var(--sp-accent)]"
            >
              4. Accuracy &amp; Liability
            </a>
            <a
              href="#licensing"
              className="rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3 py-1.5 hover:border-[var(--sp-accent)]"
            >
              5. Licensing Boundaries
            </a>
          </div>
        </section>

        {/* 1. Independence, Non-Affiliation & Trademark Notice */}
        <section id="trademarks" className="sp-card space-y-3.5 p-6 sm:p-8">
          <h2 className="text-[20px] font-extrabold text-[var(--sp-ink)]">
            1. Independence, Non-Affiliation &amp; Trademark Notice
          </h2>
          <p className="rounded-xl border-2 border-[var(--sp-accent)]/30 bg-[var(--sp-accent-tint)] p-4 text-[14.5px] font-semibold leading-relaxed text-[var(--sp-ink)]">
            {SIXTHPHYSICS_IBO_VERBATIM_DISCLAIMER}
          </p>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            SixthPhysics is not affiliated with, authorised by, sponsored by, or
            endorsed by AQA (Assessment and Qualifications Alliance), Pearson
            Education Limited (Pearson Edexcel), Cambridge OCR (Oxford Cambridge
            and RSA Examinations), Cambridge Assessment International Education,
            WJEC CBAC Limited (WJEC / Eduqas), or NCUK Ltd (Northern Consortium
            UK).
          </p>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            All third-party qualification titles, exam board names, and
            specification codes appear solely in plain text to describe
            curriculum compatibility and intended study use under honest
            descriptive practice (Section 11(2) of the UK Trade Marks Act 1994
            and US nominative fair use). SixthPhysics uses no exam board logos or
            official cover branding. Always verify authoritative specifications,
            constants, and past papers on official exam board websites:
          </p>
          <ul className="grid grid-cols-1 gap-2 pt-1 text-[13.5px] sm:grid-cols-2">
            {SIXTHPHYSICS_OFFICIAL_BOARD_LINKS.map((board) => (
              <li key={board.id}>
                <a
                  href={board.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-3.5 py-2.5 font-semibold text-[var(--sp-ink)] transition-colors hover:border-[var(--sp-accent)]"
                >
                  <span className="min-w-0 truncate">{board.label}</span>
                  <ExternalLink
                    className="h-3.5 w-3.5 shrink-0 text-[var(--sp-muted)]"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>

        {/* 2. Copyright, Data Provenance & Direct Takedown Policy */}
        <section
          id="copyright-takedown"
          className="sp-card space-y-3.5 p-6 sm:p-8"
        >
          <h2 className="text-[20px] font-extrabold text-[var(--sp-ink)]">
            2. Copyright, Clean-Room Provenance &amp; Direct Takedown Policy
          </h2>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            Every practice question, worked solution, mark scheme, and SVG
            figure on SixthPhysics is synthetically generated and verified
            through our deterministic TypeScript physics solvers and clean-room
            pipeline. We do not host, copy, scrape, or fine-tune on copyrighted
            past examination papers, official mark schemes, examiner reports, or
            official data booklets. Full pipeline checksums and lineage records
            are published in{' '}
            <a
              href={SIXTHPHYSICS_LICENSE_URLS.provenance}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[var(--sp-accent)] hover:underline"
            >
              docs/PROVENANCE.md
            </a>
            .
          </p>

          <div className="rounded-2xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] p-4 text-[14px] leading-relaxed text-[var(--sp-muted)]">
            <h3 className="flex items-center gap-2 text-[15px] font-extrabold text-[var(--sp-ink)]">
              <Mail className="h-4 w-4 text-[var(--sp-accent)]" aria-hidden="true" />
              Direct Good-Faith IP Resolution (Before Platform Escalation)
            </h3>
            <p className="mt-1.5">
              If you are a rights holder or authorised representative and believe
              that any text, equation layout, SVG diagram, syllabus label, or
              dataset entry on{' '}
              <strong className="text-[var(--sp-ink)]">sixthphysics.co.uk</strong>,{' '}
              <strong className="text-[var(--sp-ink)]">github.com/sixthphysics</strong>,
              or our Hugging Face repositories inadvertently infringes your
              copyright or trade mark rights, please email us directly first:
            </p>
            <p className="mt-2 font-semibold text-[var(--sp-ink)]">
              Direct IP &amp; Takedown Contact:{' '}
              <a
                href={`mailto:${SIXTHPHYSICS_LEGAL_EMAIL}?subject=IP%20Notice%20%E2%80%93%20SixthPhysics`}
                className="text-[var(--sp-accent)] underline"
              >
                {SIXTHPHYSICS_LEGAL_EMAIL}
              </a>
            </p>
            <p className="mt-1.5">
              Please include: (1) identification of the copyrighted work or
              trade mark, (2) the exact URL, file path, or question ID, (3) a
              brief explanation of the concern, and (4) your name, organisation,
              and reply email. We aim to acknowledge receipt within{' '}
              <strong className="text-[var(--sp-ink)]">24 hours</strong> and
              resolve substantiated concerns (by editing, clarifying, or
              permanently removing the item) within{' '}
              <strong className="text-[var(--sp-ink)]">48 hours</strong>.
              Nothing in this policy limits statutory rights under UK law or 17
              U.S.C. § 512.
            </p>
          </div>
        </section>

        {/* 3. Privacy & Browser Local Storage Notice */}
        <section id="privacy" className="sp-card space-y-4 p-6 sm:p-8">
          <h2 className="text-[20px] font-extrabold text-[var(--sp-ink)]">
            3. Privacy &amp; Browser Local Storage Notice (UK GDPR &amp; PECR)
          </h2>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            SixthPhysics is built to be privacy-first for pre-university
            students (including ages 16–18 under the UK ICO Children&apos;s
            Code). We do not require accounts, run advertisements, set tracking
            cookies, or collect analytics profiles. Contact for privacy
            inquiries or data rights requests:{' '}
            <a
              href={`mailto:${SIXTHPHYSICS_LEGAL_EMAIL}`}
              className="font-bold text-[var(--sp-accent)] hover:underline"
            >
              {SIXTHPHYSICS_LEGAL_EMAIL}
            </a>
            .
          </p>

          <LocalStorageControls showLegalLink={false} />

          <div className="space-y-3 text-[14px] leading-relaxed text-[var(--sp-muted)]">
            <div>
              <h3 className="font-extrabold text-[var(--sp-ink)]">
                Hosting &amp; Server Security Logs (GitHub Pages)
              </h3>
              <p className="mt-1">
                This static site is hosted on GitHub Pages, operated by GitHub,
                Inc. (USA) and GitHub B.V. (Netherlands). When your browser loads
                a page, GitHub&apos;s servers automatically log technical
                connection data (IP address, timestamp, requested URL, and user
                agent) strictly for security and abuse prevention under
                legitimate interests (Article 6(1)(f) UK GDPR). SixthPhysics
                maintainers have no access to GitHub Pages visitor IP logs.
                GitHub, Inc. participates in the UK Extension to the EU-U.S. Data
                Privacy Framework alongside Standard Contractual Clauses.
              </p>
            </div>

            <div>
              <h3 className="font-extrabold text-[var(--sp-ink)]">
                Optional Written-Answer AI Grading
              </h3>
              <p className="mt-1">
                Practising questions, checking MCQs, self-marking, and exporting
                PDF papers run 100% locally in your browser. Only when you
                explicitly click <strong>AI Grade</strong> or{' '}
                <strong>AI Grade all written</strong> on a structured question
                are the question ID, syllabus tag, and your typed physics working
                sent over HTTPS to our grading endpoint (
                <code className="font-mono text-[12px] text-[var(--sp-ink)]">
                  apicuts.ai/v1/public/sixthphysics/grade
                </code>
                ) solely to evaluate against the mark scheme. Please never enter
                your name, email, school, or other personal information into
                answer boxes.
              </p>
            </div>

            <div>
              <h3 className="font-extrabold text-[var(--sp-ink)]">
                Your UK Data Protection Rights &amp; Fonts
              </h3>
              <p className="mt-1">
                All fonts and KaTeX math stylesheets are self-hosted on{' '}
                <strong className="text-[var(--sp-ink)]">sixthphysics.co.uk</strong>{' '}
                with zero external font CDNs. Under the UK GDPR you have rights
                of access, correction, erasure, restriction, and objection
                (fulfillable immediately via <strong>Clear All Saved Progress</strong>{' '}
                above or by emailing{' '}
                <a
                  href={`mailto:${SIXTHPHYSICS_LEGAL_EMAIL}`}
                  className="font-semibold text-[var(--sp-accent)] hover:underline"
                >
                  {SIXTHPHYSICS_LEGAL_EMAIL}
                </a>
                ), and the right to lodge a complaint with the UK Information
                Commissioner&apos;s Office (ICO) at{' '}
                <a
                  href="https://ico.org.uk/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--sp-accent)] hover:underline"
                >
                  https://ico.org.uk/
                </a>
                .
              </p>
            </div>
          </div>
        </section>

        {/* 4. Educational Accuracy & Limitation of Liability */}
        <section id="disclaimer" className="sp-card space-y-3 p-6 sm:p-8">
          <h2 className="text-[20px] font-extrabold text-[var(--sp-ink)]">
            4. Educational Accuracy &amp; Limitation of Liability
          </h2>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            All questions, worked solutions, mark schemes, SVG diagrams, and
            quick-reference equation sheets on SixthPhysics are unofficial
            synthetic practice aids provided free of charge for revision. They do
            not predict future examination papers and do not replace formal
            classroom teaching, official specifications, or official examination
            data booklets.
          </p>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            Although every item passes deterministic physics solver and
            verification checks, synthetic language generation can occasionally
            introduce edge-case ambiguities or typographical flaws. The website,
            software, dataset, and model weights are provided on an &ldquo;as
            is&rdquo; and &ldquo;as available&rdquo; basis without warranties of
            any kind to the fullest extent permitted by law.
          </p>
          <p className="text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
            <strong className="text-[var(--sp-ink)]">
              Statutory Carve-Out (England &amp; Wales):
            </strong>{' '}
            Nothing in this disclaimer excludes or restricts liability for death
            or personal injury caused by negligence, for fraud or fraudulent
            misrepresentation, or for any other liability that cannot lawfully
            be excluded or restricted under the laws of England and Wales
            (including Section 2 of the Unfair Contract Terms Act 1977 and
            Section 65 of the Consumer Rights Act 2015, where applicable).
          </p>
        </section>

        {/* 5. Licensing Boundaries */}
        <section id="licensing" className="sp-card space-y-3 p-6 sm:p-8">
          <h2 className="text-[20px] font-extrabold text-[var(--sp-ink)]">
            5. Three-Tier Licensing Boundaries
          </h2>
          <ul className="space-y-2 text-[14px] leading-relaxed text-[var(--sp-muted)]">
            <li>
              <strong className="text-[var(--sp-ink)]">
                Source Code (
                <a
                  href={SIXTHPHYSICS_EXTERNAL_LINKS.githubRepo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--sp-accent)] hover:underline"
                >
                  sixthphysics/sixthphysics
                </a>
                ):
              </strong>{' '}
              Source-available (non-commercial) under{' '}
              <a
                href={SIXTHPHYSICS_LICENSE_URLS.code}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--sp-accent)] hover:underline"
              >
                PolyForm Noncommercial License 1.0.0
              </a>
              .
            </li>
            <li>
              <strong className="text-[var(--sp-ink)]">
                Question Bank, Benchmarks &amp; SVG Diagrams (
                <a
                  href={SIXTHPHYSICS_EXTERNAL_LINKS.huggingFaceDataset}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--sp-accent)] hover:underline"
                >
                  d4ydy/sixthphysics-bench-and-bank
                </a>
                ):
              </strong>{' '}
              Licensed under{' '}
              <a
                href={SIXTHPHYSICS_LICENSE_URLS.content}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--sp-accent)] hover:underline"
              >
                Creative Commons Attribution-NonCommercial-ShareAlike 4.0
                International (CC BY-NC-SA 4.0)
              </a>
              .
            </li>
            <li>
              <strong className="text-[var(--sp-ink)]">
                Fine-Tuned Model Weights (
                <a
                  href={SIXTHPHYSICS_EXTERNAL_LINKS.huggingFaceLora}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--sp-accent)] hover:underline"
                >
                  LoRA
                </a>{' '}
                &amp;{' '}
                <a
                  href={SIXTHPHYSICS_EXTERNAL_LINKS.huggingFaceGguf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--sp-accent)] hover:underline"
                >
                  GGUF
                </a>
                ):
              </strong>{' '}
              Open-weight under{' '}
              <a
                href={SIXTHPHYSICS_LICENSE_URLS.model}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--sp-accent)] hover:underline"
              >
                Apache License 2.0
              </a>{' '}
              (derived from Qwen/Qwen3.5-9B, Copyright 2026 Alibaba Cloud).
            </li>
          </ul>
          <p className="text-[13.5px] text-[var(--sp-muted)]">
            Full licensing schedules and required notices are published in{' '}
            <a
              href={SIXTHPHYSICS_LICENSE_URLS.repoLicense}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[var(--sp-accent)] hover:underline"
            >
              NOTICE.md
            </a>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
