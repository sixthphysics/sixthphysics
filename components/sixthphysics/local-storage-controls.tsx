'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, HardDrive, Lock, Trash2, X } from 'lucide-react';
import {
  clearAllSixthPhysicsStorage,
  isLocalStorageDisabled,
  setLocalStorageDisabled,
} from '@/lib/sixthphysics-web/progress-store';
import {
  SIXTHPHYSICS_LEGAL_PATH,
  SIXTHPHYSICS_LICENSE_URLS,
} from '@/lib/sixthphysics-web/seo';
import {
  STORAGE_DISABLED_KEY,
  STUDENT_PROGRESS_STORAGE_KEY,
  THEME_STORAGE_KEY,
} from '@/lib/sixthphysics-web/types';
import { cn } from '@/lib/utils';

export interface LocalStorageControlsProps {
  /** Controlled override when rendered inside SixthPhysicsShell */
  storageDisabled?: boolean;
  onToggleStorageDisabled?: (nextDisabled: boolean) => void;
  onClearAllSavedData?: () => void;
  showLegalLink?: boolean;
  className?: string;
}

export function LocalStorageControls({
  storageDisabled: controlledDisabled,
  onToggleStorageDisabled,
  onClearAllSavedData,
  showLegalLink = true,
  className,
}: LocalStorageControlsProps) {
  const [internalDisabled, setInternalDisabled] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (controlledDisabled === undefined) {
      setInternalDisabled(isLocalStorageDisabled());
    }
  }, [controlledDisabled]);

  const effectiveDisabled =
    controlledDisabled !== undefined ? controlledDisabled : internalDisabled;

  const handleToggle = () => {
    const nextDisabled = !effectiveDisabled;
    if (onToggleStorageDisabled) {
      onToggleStorageDisabled(nextDisabled);
    } else {
      setLocalStorageDisabled(nextDisabled);
      setInternalDisabled(nextDisabled);
    }
    setStatusMessage(
      nextDisabled
        ? 'Local saving turned off and saved browser keys cleared.'
        : 'Local progress saving re-enabled on this device.'
    );
  };

  const handleClear = () => {
    if (onClearAllSavedData) {
      onClearAllSavedData();
    } else {
      clearAllSixthPhysicsStorage();
    }
    setStatusMessage('All saved study progress and theme keys cleared.');
  };

  return (
    <div className={cn('space-y-3.5', className)}>
      <div className="rounded-2xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] p-4 text-[13.5px] leading-relaxed text-[var(--sp-muted)]">
        <p className="font-bold text-[var(--sp-ink)]">
          What stays on your device
        </p>
        <p className="mt-1">
          SixthPhysics has no user accounts, tracking cookies, or advertising.
          By default, your browser stores study progress (
          <code className="font-mono text-[12px] text-[var(--sp-ink)]">
            {STUDENT_PROGRESS_STORAGE_KEY}
          </code>
          : answered items, daily streak, mastery %, Saved, Needs review,
          active filters, and optional study preferences such as syllabus,
          exam date, and daily question goal) plus your theme preference (
          <code className="font-mono text-[12px] text-[var(--sp-ink)]">
            {THEME_STORAGE_KEY}
          </code>
          ) strictly in your browser&apos;s{' '}
          <code className="font-mono text-[12px] text-[var(--sp-ink)]">
            localStorage
          </code>
          .
        </p>
        <p className="mt-2">
          If you turn local saving off, existing progress and theme keys are
          deleted immediately and only a minimal objection marker (
          <code className="font-mono text-[12px] text-[var(--sp-ink)]">
            {STORAGE_DISABLED_KEY}
          </code>
          ) is retained so your preference is respected across reloads. When you
          explicitly click <strong>AI Grade</strong> on a written answer, only
          your typed physics working for that question is sent to our grading
          server (do not enter personal information).
        </p>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={!effectiveDisabled}
            data-testid="local-storage-toggle"
            onClick={handleToggle}
            className={cn(
              'sp-key sp-key--sm inline-flex h-10 items-center gap-2 rounded-xl px-4 text-[13.5px] font-extrabold',
              effectiveDisabled ? 'sp-key--neutral' : 'sp-key--primary'
            )}
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>
              Local Progress Storage:{' '}
              {effectiveDisabled ? 'Off' : 'On'}
            </span>
          </button>

          <button
            type="button"
            data-testid="clear-local-storage-button"
            onClick={handleClear}
            className="sp-key sp-key--neutral sp-key--sm inline-flex h-10 items-center gap-2 rounded-xl px-4 text-[13.5px] font-bold text-[var(--sp-danger-ink)]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Clear All Saved Progress</span>
          </button>
        </div>

        {showLegalLink && (
          <Link
            href={`${SIXTHPHYSICS_LEGAL_PATH}#privacy`}
            className="text-[13px] font-bold text-[var(--sp-accent)] hover:underline"
          >
            Read full Privacy Notice →
          </Link>
        )}
      </div>

      {statusMessage && (
        <div
          role="status"
          data-testid="local-storage-status"
          className="flex items-center gap-2 rounded-xl border-2 border-[var(--sp-success)]/40 bg-[var(--sp-success-tint)] px-3.5 py-2 text-[13px] font-semibold text-[var(--sp-success-ink)]"
        >
          <Check className="h-4 w-4 shrink-0" strokeWidth={2.75} aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}
    </div>
  );
}

export interface LocalStorageSettingsModalProps {
  open: boolean;
  onClose: () => void;
  storageDisabled: boolean;
  onToggleStorageDisabled: (nextDisabled: boolean) => void;
  onClearAllSavedData: () => void;
}

export function LocalStorageSettingsModal({
  open,
  onClose,
  storageDisabled,
  onToggleStorageDisabled,
  onClearAllSavedData,
}: LocalStorageSettingsModalProps) {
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

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-storage-settings-title"
      onClick={onClose}
    >
      <section
        className="sp-card w-full max-w-[600px] overflow-hidden rounded-2xl text-[var(--sp-ink)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="sp-keycap sp-keycap--selected" aria-hidden="true">
              <HardDrive className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="sp-storage-settings-title"
                className="text-[17px] font-extrabold tracking-tight text-[var(--sp-ink)]"
              >
                Local Storage &amp; Privacy Settings
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--sp-muted)]">
                UK PECR &amp; UK GDPR device storage controls
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close local storage settings"
            className="sp-key sp-key--neutral sp-key--sm inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" strokeWidth={2.75} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 bg-[var(--sp-bg)] p-5">
          <LocalStorageControls
            storageDisabled={storageDisabled}
            onToggleStorageDisabled={onToggleStorageDisabled}
            onClearAllSavedData={onClearAllSavedData}
            showLegalLink={true}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sp-border)] pt-3 text-[12px] text-[var(--sp-muted)]">
            <a
              href={SIXTHPHYSICS_LICENSE_URLS.repoLicense}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold hover:text-[var(--sp-ink)] hover:underline"
            >
              Licensing &amp; Required Notices
            </a>
            <button
              type="button"
              onClick={onClose}
              className="sp-key sp-key--neutral sp-key--sm rounded-xl px-4 py-1.5 text-[13px] font-bold"
            >
              Done
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
