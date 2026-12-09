/*
 * YouTube video IDs for /call-confirmed (the part after `v=` in a YouTube link).
 * Leave an ID empty until that video is recorded: the page then shows the
 * written version instead, so it never shows an empty player.
 */

/** Step 1: the welcome video. Until it exists, Alex's written welcome is shown. */
export const WELCOME_VIDEO_ID = '';

/**
 * Step 2: one short video per question, in the order of `dashboard.faq.q1`…`q6`.
 * A question without a video shows its written answer.
 */
export const FAQ_VIDEO_IDS: readonly string[] = ['', '', '', '', '', ''];

/** Step 3: the client testimonial shown above the result cards. */
export const TESTIMONIAL_VIDEO_ID = 'zX4mr8UGlP8';

/** Step 3: one case study video per result card (`callConfirmed.results.case1`…`case4`). */
export const CASE_VIDEO_IDS: readonly string[] = ['', '', '', ''];

export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?modestbranding=1&rel=0`;
}
