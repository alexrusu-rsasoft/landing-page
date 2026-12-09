import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { AnalyticsService, type AnalyticsSection } from '../../core/analytics.service';
import { TrackSectionViewDirective } from '../../shared/analytics/track-section-view.directive';
import {
  CASE_VIDEO_IDS,
  FAQ_VIDEO_IDS,
  TESTIMONIAL_VIDEO_ID,
  WELCOME_VIDEO_ID,
  youtubeEmbedUrl,
} from './call-confirmed-videos';
import { InboxHelper, type MailProvider } from './inbox-helper/inbox-helper';

/**
 * The checkpoints in the sticky progress bar, in page order. `booked` starts ticked
 * (they just booked, and a bar that starts with progress gets finished more often
 * than one starting at zero); the rest tick when the visitor scrolls past the end of
 * their step, `invite` also on the "found it" button.
 */
export type ProgressStep = 'booked' | 'invite' | 'video' | 'faq' | 'results' | 'prep';
const PROGRESS_STEPS: { id: ProgressStep; anchor: string }[] = [
  { id: 'booked', anchor: 'hero' },
  { id: 'invite', anchor: 'hero' },
  { id: 'video', anchor: 'welcome' },
  { id: 'faq', anchor: 'faq' },
  { id: 'results', anchor: 'results' },
  { id: 'prep', anchor: 'before-call' },
];
const CONFETTI_COLORS = ['#2b5494', '#10b981', '#f59e0b', '#f43f5e', '#6366f1', '#0ea5e9'];

/**
 * The page people land on after booking a call. Four steps, top to bottom:
 * welcome video, FAQ videos, results, and what to know before showing up.
 * Video IDs live in call-confirmed-videos.ts.
 */
@Component({
  selector: 'app-call-confirmed',
  imports: [NgTemplateOutlet, RouterLink, TranslocoPipe, TrackSectionViewDirective, InboxHelper],
  host: { class: 'block' },
  templateUrl: './call-confirmed.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CallConfirmed {
  readonly #analytics = inject(AnalyticsService);
  readonly #document = inject(DOCUMENT);
  readonly #sanitizer = inject(DomSanitizer);
  readonly #videosPlayed = new Set<string>();

  /** Alex's own profile, not the company page: the footer asks visitors to message him directly. */
  protected readonly linkedinUrl = 'https://www.linkedin.com/in/alexrusu-rsa/';

  // Built once: a new SafeResourceUrl on every change detection would reload the iframes.
  protected readonly welcomeVideo = this.#embed(WELCOME_VIDEO_ID);
  protected readonly testimonialVideo = this.#embed(TESTIMONIAL_VIDEO_ID);
  protected readonly faqs = FAQ_VIDEO_IDS.map((id, i) => ({ n: i + 1, video: this.#embed(id) }));
  protected readonly cases = CASE_VIDEO_IDS.map((id, i) => ({ n: i + 1, video: this.#embed(id) }));

  protected readonly rules = [1, 2, 3, 4];
  protected readonly fitItems = [1, 2, 3, 4];

  protected readonly progressSteps = PROGRESS_STEPS;
  readonly #done = signal<ReadonlySet<ProgressStep>>(new Set(['booked']));
  protected readonly doneCount = computed(() => this.#done().size);
  protected readonly ready = computed(() => this.#done().size === PROGRESS_STEPS.length);
  /** The visitor clicked "found it" on the inbox helper, not just scrolled past it. */
  protected readonly inviteConfirmed = signal(false);
  #celebrated = false;

  constructor() {
    const onBlur = (): void => this.#onWindowBlur();
    let frame = 0;
    const onScroll = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        this.#checkProgress();
      });
    };
    afterNextRender(() => {
      window.addEventListener('blur', onBlur);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    });
    inject(DestroyRef).onDestroy(() => {
      if (typeof window === 'undefined') return;
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    });
  }

  protected isDone(step: ProgressStep): boolean {
    return this.#done().has(step);
  }

  protected onInviteFound(): void {
    this.#analytics.trackClick('hero', 'invite_found');
    this.inviteConfirmed.set(true);
    this.#complete('invite');
  }

  protected onMailTab(provider: MailProvider): void {
    this.#analytics.trackClick('hero', 'mail_tab', provider);
  }

  /**
   * Scrolls to a step. Not an `href="#…"` link: with `<base href="/">` that resolves
   * to `/#…` and leaves for the landing page.
   */
  protected goToStep(step: ProgressStep, anchor: string): void {
    this.#analytics.trackClick('progress', 'step', step);
    this.#document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected trackFaqOpen(event: Event, n: number): void {
    if ((event.target as HTMLDetailsElement).open) {
      this.#analytics.trackClick('faq', 'question', `q${n}`);
    }
  }

  protected trackLinkedin(): void {
    this.#analytics.trackClick('footer', 'linkedin');
  }

  protected trackReschedule(): void {
    this.#analytics.trackClick('footer', 'reschedule');
  }

  /**
   * Ticks off every step whose end marker (`data-progress-step`) is above 85% of the
   * viewport height. Measured on scroll with a fresh query each time, not with an
   * IntersectionObserver: right after the first render the page's DOM is swapped once
   * (hydration), which left an observer watching detached nodes that never fired.
   */
  #checkProgress(): void {
    const line = window.innerHeight * 0.85;
    this.#document.querySelectorAll<HTMLElement>('[data-progress-step]').forEach((el) => {
      if (el.getBoundingClientRect().top < line) {
        this.#complete(el.dataset['progressStep'] as ProgressStep);
      }
    });
  }

  #complete(step: ProgressStep): void {
    if (this.#done().has(step)) return;
    this.#done.update((done) => new Set(done).add(step));
    if (this.ready() && !this.#celebrated) {
      this.#celebrated = true;
      this.#analytics.trackProgressComplete(this.inviteConfirmed());
      this.#confetti();
    }
  }

  /** A short burst from the top of the screen; skipped for reduced motion. */
  #confetti(): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = this.#document.createElement('div');
    layer.className = 'confetti-layer';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 90; i++) {
      const piece = this.#document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 240}px`);
      piece.style.setProperty('--spin', `${(Math.random() - 0.5) * 1440}deg`);
      piece.style.animationDelay = `${Math.random() * 400}ms`;
      piece.style.animationDuration = `${1800 + Math.random() * 1400}ms`;
      layer.appendChild(piece);
    }
    this.#document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 3800);
  }

  #embed(id: string): SafeResourceUrl | null {
    return id ? this.#sanitizer.bypassSecurityTrustResourceUrl(youtubeEmbedUrl(id)) : null;
  }

  /**
   * Clicking into a cross-origin YouTube iframe moves focus out of the window, so
   * the focused iframe is the video the visitor just started. Its data attributes
   * say which one. Alt-tab also blurs the window but leaves focus off any iframe.
   */
  #onWindowBlur(): void {
    setTimeout(() => {
      const el = this.#document.activeElement;
      if (!(el instanceof HTMLIFrameElement)) return;
      const section = el.dataset['videoSection'] as AnalyticsSection | undefined;
      const label = el.dataset['videoLabel'];
      if (!section || !label || this.#videosPlayed.has(label)) return;
      this.#videosPlayed.add(label);
      this.#analytics.trackVideoPlay(section, label);
    });
  }
}
