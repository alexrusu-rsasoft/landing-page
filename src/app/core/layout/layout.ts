import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { isActive, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter } from 'rxjs';
import { AnalyticsCta, AnalyticsService } from '../analytics.service';
import { CookieConsentService } from '../cookie-consent/cookie-consent.service';
import { CareersApplyModal } from '../../features/careers/careers-apply-modal.service';
import { PitchPassBooking } from '../../features/pitch-pass/landing/pitch-pass-booking.service';

const NAV_SECTION_IDS = ['services', 'projects', 'process', 'pricing'];

@Component({
  selector: 'app-layout',
  imports: [NgTemplateOutlet, RouterOutlet, RouterLink, TranslocoPipe],
  templateUrl: './layout.html',
  styleUrl: './layout.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Layout {
  readonly #analytics = inject(AnalyticsService);
  readonly #router = inject(Router);
  readonly #destroyRef = inject(DestroyRef);
  readonly #hostElement = inject(ElementRef<HTMLElement>);
  readonly #platformId = inject(PLATFORM_ID);
  readonly #careersApplyModal = inject(CareersApplyModal);
  readonly #pitchPassBooking = inject(PitchPassBooking);
  protected readonly cookieConsent = inject(CookieConsentService);

  protected readonly isContactPage = isActive('/contact', this.#router, {
    paths: 'subset',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored',
  });

  protected readonly isCareersPage = isActive('/careers', this.#router, {
    paths: 'subset',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored',
  });

  /** Exact match: only the public landing, not its sub-pages. */
  protected readonly isPitchPassPage = isActive('/pitch-pass', this.#router, {
    paths: 'exact',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored',
  });

  readonly currentYear = new Date().getFullYear();
  protected readonly mobileMenuOpen = signal(false);
  protected readonly activeSection = signal<string | null>(null);
  protected readonly showBackToTop = signal(false);

  private static readonly BACK_TO_TOP_SCROLL_THRESHOLD = 400;

  private readonly mobileMenuToggle = viewChild<ElementRef<HTMLButtonElement>>('mobileMenuToggle');
  private readonly mobileMenu = viewChild<ElementRef<HTMLElement>>('mobileMenu');

  #sectionObserver?: IntersectionObserver;
  readonly #visibleSections = new Set<string>();

  constructor() {
    if (isPlatformBrowser(this.#platformId)) {
      this.#router.events
        .pipe(filter((event) => event instanceof NavigationEnd))
        .subscribe(() => requestAnimationFrame(() => this.setupScrollSpy()));

      this.#destroyRef.onDestroy(() => this.#sectionObserver?.disconnect());
    }
  }

  /** Navbar clicks report as `<page>_navbar_<cta>_click`, labelled with which menu was used. */
  protected trackNavClick(cta: AnalyticsCta, menu: 'desktop' | 'mobile' | 'mobile_bar'): void {
    this.#analytics.trackClick('navbar', cta, menu);
  }

  /** On /pitch-pass the navbar CTA books a Pitch Pass: opens the calendar on that page. */
  protected goToPitchPassBooking(menu: 'desktop' | 'mobile_bar'): void {
    this.trackNavClick('book', menu);
    this.#pitchPassBooking.open();
  }

  protected openCareersApply(menu: 'desktop' | 'mobile'): void {
    this.#careersApplyModal.open('', 'navbar');
    this.trackNavClick('send_profile', menu);
  }

  protected toggleMobileMenu(): void {
    const opening = !this.mobileMenuOpen();
    this.mobileMenuOpen.set(opening);
    if (opening) {
      requestAnimationFrame(() =>
        this.mobileMenu()?.nativeElement.querySelector<HTMLElement>('a, button')?.focus(),
      );
    }
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  private closeMobileMenuAndReturnFocus(): void {
    this.closeMobileMenu();
    this.mobileMenuToggle()?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.mobileMenuOpen()) this.closeMobileMenuAndReturnFocus();
  }

  @HostListener('window:scroll')
  protected onWindowScroll(): void {
    this.showBackToTop.set(window.scrollY > Layout.BACK_TO_TOP_SCROLL_THRESHOLD);
  }

  protected scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * Highlights the nav link for whichever tracked section is currently
   * scrolled into view. Sections live inside lazily-loaded route content,
   * so the observer is torn down and rebuilt on every navigation.
   */
  private setupScrollSpy(): void {
    this.#sectionObserver?.disconnect();
    this.#visibleSections.clear();
    this.activeSection.set(null);

    const sections = NAV_SECTION_IDS.map(
      (id) => this.#hostElement.nativeElement.querySelector(`main #${id}`) as HTMLElement | null,
    ).filter((el): el is HTMLElement => !!el);

    if (sections.length === 0) return;

    this.#sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (entry.isIntersecting) {
            this.#visibleSections.add(id);
          } else {
            this.#visibleSections.delete(id);
          }
        }

        const topMost = NAV_SECTION_IDS.find((id) => this.#visibleSections.has(id));
        this.activeSection.set(topMost ?? null);
      },
      { root: null, rootMargin: '-100px 0px -70% 0px', threshold: 0 },
    );

    for (const section of sections) {
      this.#sectionObserver.observe(section);
    }
  }
}
