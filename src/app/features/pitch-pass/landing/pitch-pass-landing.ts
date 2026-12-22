import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DomSanitizer, Meta, type SafeResourceUrl } from '@angular/platform-browser';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AnalyticsService } from '../../../core/analytics.service';
import { CookieConsentService } from '../../../core/cookie-consent/cookie-consent.service';
import { PitchPassBooking } from './pitch-pass-booking.service';
import { TrackSectionViewDirective } from '../../../shared/analytics/track-section-view.directive';

/**
 * Everything on this page you may need to change. Copy lives in
 * public/i18n/*.json under `pitchPassLanding`.
 */
export const PITCH_PASS_CONFIG = {
  /** Google Calendar appointment schedule, inline embed URL (keep `?gv=true`). Loaded only after a click on a booking button. */
  BOOKING_EMBED_URL:
    'https://calendar.google.com/calendar/appointments/schedules/AcZssZ1oNiQhHC7KJpRnRhmru-37TUJb5Ft28IJWlqg2p8tptB6dcKVmBWVB5kJVDj7DCyn3cmDBixWK?gv=true',
  /** Public booking page, opened in a new tab by the fallback link under the calendar. */
  BOOKING_LINK: 'https://calendar.app.google/TNXqBry3hSjv2y15A',
  /** YouTube or Vimeo link to Alex's explainer, under the hero. Empty hides it. */
  INTRO_VIDEO_URL: 'https://youtu.be/0aQjHi6rfjA',
  /** YouTube or Vimeo link to an anonymized example. Empty hides the "See a Pitch Pass" section. */
  EXAMPLE_VIDEO_URL: '',
  /** Absolute URL of the share image (1200×630). Empty uses the site's default og-image.png. */
  OG_IMAGE_URL: 'https://www.rsasoft.ro/pitch-pass-og.png',
  /** PLACEHOLDER: link to the Pitch Pass privacy notice. */
  PRIVACY_NOTICE_URL: '/privacy-policy',
  /** Where candidates withdraw consent. */
  PRIVACY_EMAIL: 'alex.rusu@rsasoft.ro',
  /** Where candidates send questions before booking. */
  CONTACT_EMAIL: 'alex.rusu@rsasoft.ro',
  /** Shown in the "Your interviewer" block. */
  INTERVIEWER_LINKEDIN_URL: 'https://www.linkedin.com/in/alexrusu-rsa/',
} as const;

const PAGE_URL = 'https://www.rsasoft.ro/pitch-pass';
const DEFAULT_OG_IMAGE = 'https://www.rsasoft.ro/og-image.png?v=2';
const TITLE = 'Pitch Pass | RSA SOFT';
const DESCRIPTION =
  'Introduce yourself once and send it to every recruiter. Pitch Pass is a 45-minute recorded interview for IT professionals, by RSA SOFT.';

/**
 * Turns a YouTube or Vimeo link into a no-tracking player URL (youtube-nocookie.com,
 * or Vimeo with dnt=1). Returns null for an empty or unrecognised link.
 */
export function videoEmbedUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
    const id = host === 'youtu.be' ? parts[0] : (url.searchParams.get('v') ?? parts[1]);
    return id && /^[\w-]{11}$/.test(id)
      ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`
      : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = parts.find((p) => /^\d+$/.test(p));
    if (!id) return null;
    const params = new URLSearchParams({ dnt: '1' });
    const hash = url.searchParams.get('h') ?? parts[parts.indexOf(id) + 1];
    if (hash && /^[\da-f]+$/i.test(hash)) params.set('h', hash);
    return `https://player.vimeo.com/video/${id}?${params}`;
  }
  return null;
}

/**
 * /pitch-pass: public landing page for candidates. Explains the Pitch Pass and ends
 * with the booking calendar, which loads from Google only after a click.
 */
@Component({
  selector: 'app-pitch-pass-landing',
  imports: [NgTemplateOutlet, TranslocoPipe, TrackSectionViewDirective],
  host: { class: 'block' },
  templateUrl: './pitch-pass-landing.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PitchPassLanding {
  readonly #analytics = inject(AnalyticsService);
  readonly #document = inject(DOCUMENT);

  protected readonly config = PITCH_PASS_CONFIG;
  readonly #sanitizer = inject(DomSanitizer);
  /** Privacy-friendly player URL for EXAMPLE_VIDEO_URL, or null to hide the section. */
  protected readonly exampleSrc = this.#videoSrc(PITCH_PASS_CONFIG.EXAMPLE_VIDEO_URL);
  /** Same for INTRO_VIDEO_URL. */
  protected readonly introSrc = this.#videoSrc(PITCH_PASS_CONFIG.INTRO_VIDEO_URL);
  readonly #transloco = inject(TranslocoService);
  readonly #activeLang = toSignal(this.#transloco.langChanges$, {
    initialValue: this.#transloco.getActiveLang(),
  });
  /** Google's calendar in the language of the page. */
  protected readonly bookingSrc = computed(() =>
    this.#sanitizer.bypassSecurityTrustResourceUrl(
      `${PITCH_PASS_CONFIG.BOOKING_EMBED_URL}&hl=${encodeURIComponent(this.#activeLang())}`,
    ),
  );
  protected readonly booking = inject(PitchPassBooking);
  /** Hides the loading message behind the calendar. */
  protected readonly calendarLoaded = signal(false);
  protected readonly cookieConsent = inject(CookieConsentService);
  /** Mobile booking bar: shown once the hero is scrolled past, hidden while #book is on screen. */
  protected readonly stickyBarVisible = signal(false);

  protected readonly steps = [1, 2, 3, 4];
  protected readonly benefits = [1, 2, 3, 4, 5];
  /** Display order; the numbers are the copy keys (cost.c3 …). */
  protected readonly costs = [3, 1, 2];
  protected readonly dataItems = [1, 2, 3];
  /** Display order; the numbers are the copy keys (faq.q7 …) and the analytics labels. */
  protected readonly faqs = [1, 7, 2, 3, 8, 4, 9, 11, 5, 10, 6];

  constructor() {
    this.#applyMeta();
    let frame = 0;
    const onScroll = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        this.#updateStickyBar();
      });
    };
    // Clicks inside a player don't reach this page, but they move focus into its iframe.
    const played = new Set<string>();
    const onBlur = (): void => {
      const id = this.#document.activeElement?.id;
      if ((id !== 'intro-frame' && id !== 'example-frame') || played.has(id)) return;
      played.add(id);
      this.track(id === 'intro-frame' ? 'intro_video' : 'featured_video', 'video');
    };
    afterNextRender(() => {
      window.addEventListener('blur', onBlur);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    });
    inject(DestroyRef).onDestroy(() => {
      this.booking.reset();
      if (typeof window === 'undefined') return;
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    });
  }

  /** Measured on scroll, not with an IntersectionObserver: hydration swaps the DOM once (see call-confirmed). */
  #updateStickyBar(): void {
    const hero = this.#document.getElementById('hero-cta');
    const book = this.#document.getElementById('book');
    if (!hero || !book) return;
    const pastHero = hero.getBoundingClientRect().bottom < 0;
    const bookInView = book.getBoundingClientRect().top < window.innerHeight;
    this.stickyBarVisible.set(pastHero && !bookInView);
  }

  /** The visitor has asked to book: that click is also the go-ahead to load Google's calendar. */
  protected goToBook(section: 'hero' | 'intro_video' | 'how_it_works' | 'sticky_bar'): void {
    this.#analytics.trackClick(section, 'book');
    this.booking.open();
  }

  protected showCalendar(): void {
    this.#analytics.trackClick('booking', 'show_times');
    this.booking.open();
  }

  /** Browsers also fire `load` for the empty frame, before it gets its address. */
  protected onCalendarLoad(event: Event): void {
    if ((event.target as HTMLIFrameElement).src) this.calendarLoaded.set(true);
  }

  #videoSrc(link: string): SafeResourceUrl | null {
    const src = videoEmbedUrl(link);
    return src ? this.#sanitizer.bypassSecurityTrustResourceUrl(src) : null;
  }

  protected track(
    section: 'booking' | 'consent' | 'featured_video' | 'intro_video' | 'interviewer',
    cta: 'booking_link' | 'email' | 'privacy_notice' | 'video' | 'linkedin',
  ): void {
    this.#analytics.trackClick(section, cta);
  }

  protected trackFaqOpen(event: Event, n: number): void {
    if ((event.target as HTMLDetailsElement).open) {
      this.#analytics.trackClick('faq', 'question', `q${n}`);
    }
  }

  /**
   * The site's default tags live in index.html. Set this page's own while it's shown
   * (they're baked into the prerendered HTML, which is what link previews read) and put
   * the defaults back when leaving, so other pages don't share Pitch Pass previews.
   */
  #applyMeta(): void {
    const meta = inject(Meta);
    const image = PITCH_PASS_CONFIG.OG_IMAGE_URL || DEFAULT_OG_IMAGE;
    const tags: [attr: 'name' | 'property', key: string, value: string][] = [
      ['name', 'description', DESCRIPTION],
      ['name', 'robots', 'index, follow'],
      ['property', 'og:type', 'website'],
      ['property', 'og:url', PAGE_URL],
      ['property', 'og:title', TITLE],
      ['property', 'og:description', DESCRIPTION],
      ['property', 'og:image', image],
      ['property', 'og:locale', 'en_US'],
      ['name', 'twitter:card', 'summary_large_image'],
      ['name', 'twitter:title', TITLE],
      ['name', 'twitter:description', DESCRIPTION],
      ['name', 'twitter:image', image],
    ];
    const previous = tags.map(([attr, key]) => meta.getTag(`${attr}="${key}"`)?.content ?? null);
    for (const [attr, key, value] of tags) meta.updateTag({ [attr]: key, content: value });

    const canonical = this.#document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const previousCanonical = canonical?.getAttribute('href') ?? null;
    canonical?.setAttribute('href', PAGE_URL);

    inject(DestroyRef).onDestroy(() => {
      tags.forEach(([attr, key], i) => {
        const value = previous[i];
        if (value === null) meta.removeTag(`${attr}="${key}"`);
        else meta.updateTag({ [attr]: key, content: value });
      });
      if (canonical && previousCanonical) canonical.setAttribute('href', previousCanonical);
    });
  }
}
