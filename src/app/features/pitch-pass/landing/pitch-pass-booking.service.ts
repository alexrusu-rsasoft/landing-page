import { DOCUMENT, Injectable, Injector, afterNextRender, inject, signal } from '@angular/core';

/**
 * The booking calendar on /pitch-pass, opened by the page's own buttons and by the navbar.
 * It comes from Google, so it loads only after a click.
 */
@Injectable({ providedIn: 'root' })
export class PitchPassBooking {
  readonly #document = inject(DOCUMENT);
  readonly #injector = inject(Injector);
  readonly #shown = signal(false);

  /** Whether the calendar is on the page. */
  readonly shown = this.#shown.asReadonly();

  /** Loads the calendar and scrolls to it. */
  open(): void {
    this.#shown.set(true);
    // Only once the calendar is on the page: without it the page is too short to scroll that far.
    afterNextRender(
      () => {
        // On phones past the section's text, so the dates are on screen.
        const target = window.innerWidth < 640 ? 'booking-calendar' : 'book';
        this.#document.getElementById(target)?.scrollIntoView({ block: 'start' });
        // Keyboard and screen reader users go on in the calendar, not at the button they left.
        this.#document.getElementById('booking-frame')?.focus({ preventScroll: true });
      },
      { injector: this.#injector },
    );
  }

  /** Leaving the page: the next visit asks for a click again. */
  reset(): void {
    this.#shown.set(false);
  }
}
