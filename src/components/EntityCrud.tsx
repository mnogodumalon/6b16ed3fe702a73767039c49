/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'anmeldungenDerEltern'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.anmeldungenDerEltern.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.anmeldungenDerEltern.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.anmeldungenDerEltern.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.anmeldungenDerEltern              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   anmeldungen_der_eltern: eltern_vorname, eltern_nachname, eltern_email, eltern_handy, nachmeldung_vor_ort, datenschutz  ·  ← angemeldete_kinder (list + contextual +)
 *   angemeldete_kinder: anmeldung, kind_vorname, kind_nachname, geburtsdatum, strecke, startpass_foto, email_jugendlich_erlaubt, email_jugendlich  ·  → anmeldungen_der_eltern
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { AnmeldungenDerEltern, AngemeldeteKinder } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichAngemeldeteKinder } from '@/lib/enrich';
import type { EnrichedAngemeldeteKinder } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { AnmeldungenDerElternDialog, type AnmeldungenDerElternDialogDefaults } from '@/components/dialogs/AnmeldungenDerElternDialog';
import { AnmeldungenDerElternDetails } from '@/components/details/AnmeldungenDerElternDetails';
import { AngemeldeteKinderDialog, type AngemeldeteKinderDialogDefaults } from '@/components/dialogs/AngemeldeteKinderDialog';
import { AngemeldeteKinderDetails } from '@/components/details/AngemeldeteKinderDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'anmeldungenDerEltern'; record: AnmeldungenDerEltern }
  | { type: 'angemeldeteKinder'; record: EnrichedAngemeldeteKinder };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  anmeldungenDerEltern: EntityCrudApi<AnmeldungenDerEltern, AnmeldungenDerElternDialogDefaults>;
  angemeldeteKinder: EntityCrudApi<AngemeldeteKinder, AngemeldeteKinderDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { anmeldungenDerEltern: AnmeldungenDerEltern[]; angemeldeteKinder: EnrichedAngemeldeteKinder[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [anmeldungenDerElternDialog, setAnmeldungenDerElternDialog] = useState<{ defaults?: AnmeldungenDerElternDialogDefaults; editing?: AnmeldungenDerEltern } | null>(null);
  const [angemeldeteKinderDialog, setAngemeldeteKinderDialog] = useState<{ defaults?: AngemeldeteKinderDialogDefaults; editing?: AngemeldeteKinder } | null>(null);
  const enrichedAngemeldeteKinder = useMemo(() => enrichAngemeldeteKinder(data.angemeldeteKinder, { anmeldungenDerElternMap: data.anmeldungenDerElternMap }), [data.angemeldeteKinder, data.anmeldungenDerElternMap]);

  function detailAnmeldungenDerEltern(record: AnmeldungenDerEltern, push = false) {
    const item: OverlayItem = { type: 'anmeldungenDerEltern', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitAnmeldungenDerEltern(fields: AnmeldungenDerEltern['fields']) {
    const editing = anmeldungenDerElternDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setAnmeldungenDerEltern(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateAnmeldungenDerElternEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('anmeldungen_der_eltern')} — ${t('crud_updated')}`, async () => {
        data.setAnmeldungenDerEltern(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateAnmeldungenDerElternEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('anmeldungen_der_eltern', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createAnmeldungenDerElternEntry(fields);
      undoToast(`${appLabel('anmeldungen_der_eltern')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('anmeldungen_der_eltern', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailAngemeldeteKinder(record: AngemeldeteKinder, push = false) {
    const rec = enrichedAngemeldeteKinder.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'angemeldeteKinder', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitAngemeldeteKinder(fields: AngemeldeteKinder['fields']) {
    const editing = angemeldeteKinderDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setAngemeldeteKinder(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateAngemeldeteKinderEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('angemeldete_kinder')} — ${t('crud_updated')}`, async () => {
        data.setAngemeldeteKinder(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateAngemeldeteKinderEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('angemeldete_kinder', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createAngemeldeteKinderEntry(fields);
      undoToast(`${appLabel('angemeldete_kinder')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('angemeldete_kinder', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <AnmeldungenDerElternDialog
        open={anmeldungenDerElternDialog !== null}
        onClose={() => setAnmeldungenDerElternDialog(null)}
        onSubmit={submitAnmeldungenDerEltern}
        defaultValues={anmeldungenDerElternDialog?.defaults}
        recordId={anmeldungenDerElternDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['AnmeldungenDerEltern']}
        enablePhotoLocation={AI_PHOTO_LOCATION['AnmeldungenDerEltern']}
      />
      <AngemeldeteKinderDialog
        open={angemeldeteKinderDialog !== null}
        onClose={() => setAngemeldeteKinderDialog(null)}
        onSubmit={submitAngemeldeteKinder}
        defaultValues={angemeldeteKinderDialog?.defaults}
        recordId={angemeldeteKinderDialog?.editing?.record_id}
        anmeldungenDerElternList={data.anmeldungenDerEltern}
        enablePhotoScan={AI_PHOTO_SCAN['AngemeldeteKinder']}
        enablePhotoLocation={AI_PHOTO_LOCATION['AngemeldeteKinder']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'anmeldungenDerEltern') {
            return (
              <>
                <RecordHeader title={displayNameOf('anmeldungen_der_eltern', top.record.fields as Record<string, unknown>) || appLabel('anmeldungen_der_eltern')} subtitle={undefined} />
                <AnmeldungenDerElternDetails
                  record={top.record}
                  angemeldeteKinderList={data.angemeldeteKinder}
                  onOpenAngemeldeteKinder={(r) => detailAngemeldeteKinder(r, true)}
                  onAddAngemeldeteKinder={perms.canWrite('angemeldete_kinder') ? () => setAngemeldeteKinderDialog({ defaults: { anmeldung: createRecordUrl(APP_IDS.ANMELDUNGEN_DER_ELTERN, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'angemeldeteKinder') {
            return (
              <>
                <RecordHeader title={displayNameOf('angemeldete_kinder', top.record.fields as Record<string, unknown>) || appLabel('angemeldete_kinder')} subtitle={top.record.fields.geburtsdatum ? formatDate(top.record.fields.geburtsdatum) : undefined} />
                <AngemeldeteKinderDetails
                  record={top.record}
                  anmeldungenDerElternList={data.anmeldungenDerEltern}
                  onOpenAnmeldungenDerEltern={(r) => detailAnmeldungenDerEltern(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'anmeldungenDerEltern') return perms.canWrite('anmeldungen_der_eltern');
          if (top.type === 'angemeldeteKinder') return perms.canWrite('angemeldete_kinder');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'anmeldungenDerEltern') setAnmeldungenDerElternDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'angemeldeteKinder') setAngemeldeteKinderDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    anmeldungenDerEltern: {
      openCreate: (defaults?: AnmeldungenDerElternDialogDefaults) => (perms.canWrite('anmeldungen_der_eltern') ? setAnmeldungenDerElternDialog({ defaults }) : refuse()),
      openEdit: (record: AnmeldungenDerEltern) => (perms.canWrite('anmeldungen_der_eltern') ? setAnmeldungenDerElternDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: AnmeldungenDerEltern) => detailAnmeldungenDerEltern(record, false),
      canWrite: perms.canWrite('anmeldungen_der_eltern'),
    },
    angemeldeteKinder: {
      openCreate: (defaults?: AngemeldeteKinderDialogDefaults) => (perms.canWrite('angemeldete_kinder') ? setAngemeldeteKinderDialog({ defaults }) : refuse()),
      openEdit: (record: AngemeldeteKinder) => (perms.canWrite('angemeldete_kinder') ? setAngemeldeteKinderDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: AngemeldeteKinder) => detailAngemeldeteKinder(record, false),
      canWrite: perms.canWrite('angemeldete_kinder'),
    },
    enriched: { anmeldungenDerEltern: data.anmeldungenDerEltern, angemeldeteKinder: enrichedAngemeldeteKinder },
  };
}
