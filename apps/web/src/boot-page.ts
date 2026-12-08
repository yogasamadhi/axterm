// Copyright (c) 2026 DeepSeek. SPDX-License-Identifier: MIT
// Adapted from packages/client/web/src/boot-page.ts at 8bd073392eef6f54e921a093b95076248eb08cbb.
/**
 * Framework-free boot page and failure report. It remains available when a
 * client plugin fails because React arrives only with the UI renderer.
 * @module @axterm/web/src/boot-page
 */
import type { LoaderEntryState } from './loader-status.ts';
import './boot-page.css';

/** Create a div with one module class and optional text. */
function div(className: string | undefined, text?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className ?? '';
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Kernel-owned page mounted below the application's root element. */
export class BootPage {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly wordmark: HTMLDivElement;
  private readonly spinner: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly states = new Map<string, LoaderEntryState>();
  private readonly active = new Set<string>();
  private total = 0;
  private failure: string | undefined;

  /**
   * Build and attach the boot page.
   * @param container - Application mount point.
   */
  constructor(container: HTMLElement) {
    this.root = div('ax-web-boot-page-boot');
    this.root.dataset.axtermBoot = '';
    this.card = div('ax-web-boot-page-card');
    this.wordmark = div('ax-web-boot-page-wordmark', 'AXTERM');
    this.spinner = div('ax-web-boot-page-spinner');
    this.spinner.dataset.axtermBootSpinner = '';
    this.hint = div('ax-web-boot-page-hint', 'Loading plugins…');
    this.card.append(this.wordmark, this.spinner, this.hint);
    this.root.append(this.card);
    container.append(this.root);
    this.updateProgress();
  }

  /**
   * Set the number of loader entries represented by the progress arc.
   * @param total - Complete boot roster size.
   */
  setTotal(total: number): void {
    this.total = total;
    this.updateProgress();
  }

  /**
   * Project one loader entry's fiber state.
   * @param id - Loader entry name.
   * @param state - Projected fiber state.
   */
  setState(id: string, state: LoaderEntryState): void {
    this.states.set(id, state);
    if (state === 'active') this.active.add(id);
    this.updateProgress();
    this.render();
  }

  /**
   * Display the boot failure report.
   * @param message - Failure report text.
   */
  fail(message: string): void {
    this.failure = message;
    this.render();
  }

  /** Detach the page before or after the UI renderer takes the mount point. */
  dispose(): void {
    this.root.remove();
  }

  /** Redraw the state-dependent content below the wordmark. */
  private render(): void {
    const failed = [...this.states].filter(([, state]) => state === 'failed').map(([id]) => id);
    if (this.failure === undefined && failed.length === 0) {
      if (this.spinner.parentElement !== this.card) {
        this.card.replaceChildren(this.wordmark, this.spinner, this.hint);
      }
      return;
    }
    const report = div('ax-web-boot-page-failed');
    report.append(div('ax-web-boot-page-failedTitle', 'Failed to load plugins'));
    for (const id of failed) report.append(div('ax-web-boot-page-failedItem', id));
    if (this.failure !== undefined) report.append(div('ax-web-boot-page-failedItem', this.failure));
    this.card.replaceChildren(this.wordmark, report);
  }

  /** Grow the rotating arc monotonically as loader entries activate. */
  private updateProgress(): void {
    const ratio = this.total === 0 ? 0 : Math.min(this.active.size / this.total, 1);
    this.spinner.style.setProperty(
      '--ax-angle-boot-progress',
      `${String(Math.round(72 + ratio * 216))}deg`,
    );
  }
}
