import { ChangeDetectionStrategy, Component, computed, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

export type MailProvider = 'gmail' | 'outlook';

interface Folder {
  key: string;
  icon: 'inbox' | 'star' | 'send' | 'spam';
  target?: true;
}

const FOLDERS: Record<MailProvider, Folder[]> = {
  gmail: [
    { key: 'inbox', icon: 'inbox' },
    { key: 'starred', icon: 'star' },
    { key: 'sent', icon: 'send' },
    { key: 'spam', icon: 'spam', target: true },
  ],
  outlook: [
    { key: 'inbox', icon: 'inbox' },
    { key: 'sent', icon: 'send' },
    { key: 'junk', icon: 'spam', target: true },
  ],
};

/**
 * "The invite is in your inbox, check spam": a drawn (not screenshotted) mail
 * client where a cursor moves from the inbox to the spam folder and the invite
 * shows up there. Folder names are the ones Gmail and Outlook use in each language.
 * The animation is CSS only and stops on the final frame for reduced motion.
 */
@Component({
  selector: 'app-inbox-helper',
  imports: [TranslocoPipe],
  templateUrl: './inbox-helper.html',
  styleUrl: './inbox-helper.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InboxHelper {
  readonly found = output<void>();
  readonly providerChange = output<MailProvider>();

  protected readonly providers: MailProvider[] = ['gmail', 'outlook'];
  protected readonly provider = signal<MailProvider>('gmail');
  protected readonly isFound = signal(false);
  protected readonly folders = computed(() => FOLDERS[this.provider()]);
  protected readonly targetRow = computed(() => this.folders().findIndex((f) => f.target));

  protected select(provider: MailProvider): void {
    if (provider === this.provider()) return;
    this.provider.set(provider);
    this.providerChange.emit(provider);
  }

  protected markFound(): void {
    if (this.isFound()) return;
    this.isFound.set(true);
    this.found.emit();
  }
}
