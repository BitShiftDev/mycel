import { Service, signal } from '@angular/core';

/** Stand der PDFs in der Volltextsuche, damit Suchansichten neu suchen und Lücken nennen. */
@Service()
export class PdfSearchStatus {
  /** So viele PDFs warten noch darauf, gelesen zu werden. */
  readonly waiting = signal(0);
  /** Zählt Änderungen an den durchsuchbaren PDFs. */
  readonly version = signal(0);

  update(waiting: number): void {
    this.waiting.set(waiting);
    this.version.update((version) => version + 1);
  }
}
