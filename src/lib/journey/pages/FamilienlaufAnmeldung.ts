/**
 * useFamilienlaufAnmeldungPage — the workings of the public page „familienlauf-anmeldung“, generated from the plan.
 *
 * Eltern melden ohne Login ein bis fünf Kinder in einem Formular an: Elterndaten mit Pflicht-Einwilligung zum Datenschutz, pro Kind Name, Geburtsdatum, Strecke und Foto des Startpasses. Die eigene E-Mail-Adresse eines Jugendlichen wird nur abgefragt und gespeichert, wenn der Haken beim Kind gesetzt ist. Wer den Startpass noch nicht hat, lässt das Foto leer und reicht es später nach.
 *
 * A surface draws what this returns and nothing else: it loads no config, makes no port,
 * reads no link and sends nothing itself.
 *
 *   const page = useFamilienlaufAnmeldungPage();
 *   switch (page.state) { case 'open': …; case 'sent': …; case 'empty': …; … }
 *
 * States: loading · unavailable (not published, or it could not be read — `retry`) ·
 * missing-link (opened without its record, or the record is gone) · empty (nothing to answer
 * right now) · open (the visitor makes the entry) · sent (just sent — `entry.another()`).
 */
import type { JourneyRecord } from '@/lib/journey';
import { usePublicEntry, type PublicEntryView } from '@/lib/journey/usePublicEntry';
import type { EntityKey } from '@/lib/journey/rules';
import type { PublicPageBase } from '@/lib/journey/usePublicPage';
import { frameHeading, frameState, usePageFacts, usePageFrame } from '@/lib/journey/pageFrame';
import { ENTRIES } from '@/config/entries';

export const FamilienlaufAnmeldungSlug = 'familienlauf-anmeldung';

export type FamilienlaufAnmeldungState = 'loading' | 'unavailable' | 'missing-link' | 'empty' | 'open' | 'sent';
export type FamilienlaufAnmeldungFactKey = never;

export interface FamilienlaufAnmeldungFact {
  key: FamilienlaufAnmeldungFactKey;
  /** the field's label in the structure */
  label: string;
  /** the value as text (dates and choices formatted); never empty — an empty field is no fact */
  text: string;
}

export interface FamilienlaufAnmeldungPage {
  state: FamilienlaufAnmeldungState;
  /** the link record's name, else the page's own title */
  heading: string;
  /** the page's sentence under the heading (the owner's words, Seitenverwaltung) */
  lead: string;
  /** what the page says about its link record, in the plan's order; only filled fields */
  facts: FamilienlaufAnmeldungFact[];
  fact(key: FamilienlaufAnmeldungFactKey): string;
  /** the link record, once read */
  record: JourneyRecord | null;
  /** the entry: the shown record, the visitor's input and send, what was sent, the entries so far */
  entry: PublicEntryView;
  retry(): void;
  base: PublicPageBase;
}

const FACTS: Array<{ key: FamilienlaufAnmeldungFactKey; label: string }> = [];
const HEAD: EntityKey | null = null;
/** the design's steps: the visitor fields each step asks — [] = one card (checked against the page before the code) */
const STEPS: string[][] = [];
/** the design's last step „Alles richtig?“ before the send */
const REVIEW = true;

export function useFamilienlaufAnmeldungPage(): FamilienlaufAnmeldungPage {
  // the frame (base, door, link record, facts), then the page's one section with its send
  const frame = usePageFrame(FamilienlaufAnmeldungSlug, HEAD);
  const { base, record } = frame;
  const entry = usePublicEntry({ port: base.port, spec: ENTRIES[FamilienlaufAnmeldungSlug], linkedId: base.linkedId, draftKey: FamilienlaufAnmeldungSlug, steps: STEPS, review: REVIEW });
  const { facts, fact } = usePageFacts(record, FACTS);
  const state: FamilienlaufAnmeldungState = frameState(base, frame.head)
    ?? (entry.status === 'loading' ? 'loading'
      : entry.status === 'error' ? 'unavailable'
        : entry.status === 'done' ? 'sent'
          : entry.status === 'empty' ? 'empty' : 'open');
  return {
    state,
    heading: frameHeading(base, record, null),
    lead: base.description,
    facts,
    fact,
    record,
    entry,
    retry: () => { frame.reloadHead(); entry.reload(); },
    base,
  };
}
