import { useMemo, useState } from 'react';
import { differenceInYears, parseISO } from 'date-fns';
import { IconCamera, IconCameraOff, IconRun, IconUserPlus, IconMail, IconMapPin } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { EnrichedAngemeldeteKinder } from '@/types/enriched';
import { extractRecordId } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { appLabel, tx } from '@/i18n';
import { useClock, gruss, namen } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatCardRow, StatCard } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { Button } from '@/components/ui/button';
import { ChartWidget, type ChartRow, type ChartSegment } from '@/components/widgets/ChartWidget';
import { FamilienlaufAnmeldungQr } from '@/components/widgets/JoinQr';

type Filter = 'all' | 'ohneFoto' | 'nachmeldung' | 'jugend';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { anmeldungenDerEltern, angemeldeteKinder } = data;
  const clock = useClock();
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<ChartSegment<EnrichedAngemeldeteKinder> | null>(null);

  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'angemeldeteKinder' || top.record.fields.startpass_foto) return undefined;
      const go = flowActionFor('angemeldete_kinder', 'startpass_foto', top.record.record_id);
      return go ? { label: tx('Startpass-Foto nachtragen'), onClick: go } : undefined;
    },
  });
  const kinder = crud.enriched.angemeldeteKinder;

  const nachmeldungIds = useMemo(
    () => new Set(anmeldungenDerEltern.filter(a => a.fields.nachmeldung_vor_ort).map(a => a.record_id)),
    [anmeldungenDerEltern],
  );
  const isNachmeldung = (k: EnrichedAngemeldeteKinder) => {
    const id = extractRecordId(k.fields.anmeldung);
    return !!id && nachmeldungIds.has(id);
  };
  const hasPhoto = (k: EnrichedAngemeldeteKinder) => !!k.fields.startpass_foto;
  const ageOf = (k: EnrichedAngemeldeteKinder) =>
    k.fields.geburtsdatum ? differenceInYears(clock, parseISO(k.fields.geburtsdatum.slice(0, 10))) : null;
  const isJugendMail = (k: EnrichedAngemeldeteKinder) => (ageOf(k) ?? 0) >= 14 && !!k.fields.email_jugendlich;
  const fullName = (k: EnrichedAngemeldeteKinder) =>
    `${k.fields.kind_vorname ?? ''} ${k.fields.kind_nachname ?? ''}`.trim() || tx('Ohne Namen');

  const ohneFoto = kinder.filter(k => !hasPhoto(k));
  const nachmeldungen = kinder.filter(isNachmeldung);
  const jugend = kinder.filter(isJugendMail);

  const rows = useMemo<ChartRow<EnrichedAngemeldeteKinder>[]>(
    () => kinder.map(k => ({ id: `kind:${k.record_id}`, data: k })),
    [kinder],
  );

  const visible = kinder
    .filter(k => filter === 'all' || (filter === 'ohneFoto' ? !hasPhoto(k) : filter === 'nachmeldung' ? isNachmeldung(k) : isJugendMail(k)))
    .filter(k => !sel || sel.test({ id: `kind:${k.record_id}`, data: k }))
    .sort((a, b) => fullName(a).localeCompare(fullName(b)));

  const toggle = (f: Filter) => setFilter(cur => (cur === f ? 'all' : f));

  const contextLine = () => {
    if (kinder.length === 0) return tx('Noch keine Anmeldungen — teile den Link zum Anmeldeformular.');
    if (ohneFoto.length > 0)
      return tx`${countOf('angemeldete_kinder', kinder.length, appLabel('angemeldete_kinder'))} angemeldet — beim Startpass fehlt noch ${namen(ohneFoto.map(fullName))}.`;
    return tx`${countOf('angemeldete_kinder', kinder.length, appLabel('angemeldete_kinder'))} angemeldet, alle Startpässe liegen vor.`;
  };

  const startFlow = flowActionFor('angemeldete_kinder', 'startpass_foto', '');

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
        <p className="text-sm text-muted-foreground">{contextLine()}</p>
      </div>
      <Button asChild className="shrink-0">
        <a href="#/intents/nachmeldung-vor-ort">
          <IconUserPlus size={16} className="shrink-0" />
          <span>{tx('Nachmeldung vor Ort')}</span>
        </a>
      </Button>
    </div>
  );

  if (kinder.length === 0) {
    return (
      <div className="space-y-6">
        {header}
        <div className="rounded-[27px] bg-card shadow-lg p-8 flex flex-col items-center text-center gap-4 overflow-hidden">
          <IconRun size={48} className="text-muted-foreground" />
          <p className="max-w-md text-sm text-muted-foreground">
            {tx('Sobald Eltern ihre Kinder anmelden, siehst du hier alle Läufer, fehlende Startpässe und Nachmeldungen.')}
          </p>
          <FamilienlaufAnmeldungQr size={200} />
        </div>
        {crud.surfaces}
      </div>
    );
  }

  const listCard = (
    <div className="rounded-[27px] bg-card shadow-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          {tx('Angemeldete Kinder')} · {visible.length}
        </h2>
        {(filter !== 'all' || sel) && (
          <Button variant="ghost" size="sm" onClick={() => { setFilter('all'); setSel(null); }}>
            {tx('Filter zurücksetzen')}
          </Button>
        )}
      </div>
      {/* Mobile: Karten */}
      <div className="md:hidden divide-y divide-border mt-3">
        {visible.map(k => (
          <button key={k.record_id} type="button" onClick={() => crud.angemeldeteKinder.openDetail(k)}
            className="w-full text-left px-6 py-3 min-w-0 hover:bg-muted/50">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="font-medium truncate">{fullName(k)}</span>
              <span className="text-sm shrink-0">{k.fields.strecke?.label ?? '—'}</span>
            </div>
            <div className="text-xs text-muted-foreground truncate">
              {k.anmeldungName}
              {isNachmeldung(k) && <span className="text-amber-600"> · {tx('Nachmeldung')}</span>}
              {!hasPhoto(k) && <span className="text-destructive"> · {tx('Startpass fehlt')}</span>}
            </div>
          </button>
        ))}
      </div>
      {/* Desktop: Tabelle */}
      <div className="hidden md:block overflow-x-auto mt-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground border-b border-border">
              <th className="px-6 py-2 font-medium">{tx('Kind')}</th>
              <th className="px-3 py-2 font-medium">{tx('Alter')}</th>
              <th className="px-3 py-2 font-medium">{tx('Strecke')}</th>
              <th className="px-3 py-2 font-medium">{tx('Eltern')}</th>
              <th className="px-3 py-2 font-medium">{tx('Startpass')}</th>
              <th className="px-6 py-2 font-medium">{tx('Hinweis')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(k => {
              const age = ageOf(k);
              return (
                <tr key={k.record_id} onClick={() => crud.angemeldeteKinder.openDetail(k)}
                  className="border-b border-border last:border-0 cursor-pointer hover:bg-muted/50">
                  <td className="px-6 py-2.5 font-medium max-w-[14rem] truncate">{fullName(k)}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {age !== null ? age : '—'}
                    <span className="text-xs text-muted-foreground"> · {k.fields.geburtsdatum ? formatDate(k.fields.geburtsdatum) : ''}</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{k.fields.strecke?.label ?? '—'}</td>
                  <td className="px-3 py-2.5 max-w-[12rem] truncate">{k.anmeldungName}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {hasPhoto(k)
                      ? <span className="inline-flex items-center gap-1 text-emerald-600"><IconCamera size={14} className="shrink-0" />{tx('vorhanden')}</span>
                      : <span className="inline-flex items-center gap-1 text-destructive"><IconCameraOff size={14} className="shrink-0" />{tx('fehlt')}</span>}
                  </td>
                  <td className="px-6 py-2.5 text-xs text-muted-foreground">
                    {isNachmeldung(k) && <span className="text-amber-600">{tx('Nachmeldung vor Ort')}</span>}
                    {isJugendMail(k) && <span className="inline-flex items-center gap-1 ml-2"><IconMail size={12} className="shrink-0" />{k.fields.email_jugendlich}</span>}
                    {k.fields.email_jugendlich && !k.fields.email_jugendlich_erlaubt && (
                      <span className="text-destructive ml-2">{tx('E-Mail ohne Haken')}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {visible.length === 0 && (
        <p className="px-6 py-8 text-sm text-center text-muted-foreground">{tx('Keine Kinder für diesen Filter.')}</p>
      )}
      <div className="pb-3" />
    </div>
  );

  return (
    <div className="space-y-6">
      {header}
      <DashboardGrid
        variant="split"
        kpis={
          <StatCardRow>
            <StatCard
              title={tx('Ohne Startpass-Foto')}
              value={ohneFoto.length}
              description={ohneFoto.length > 0 ? tx('Am Lauftag nachfragen') : tx('Alles vollständig')}
              icon={<IconCameraOff size={18} className="text-muted-foreground" />}
              tone={ohneFoto.length > 0 ? 'warning' : 'default'}
              onClick={() => toggle('ohneFoto')}
              active={filter === 'ohneFoto'}
            />
            <StatCard
              title={tx('Nachmeldungen vor Ort')}
              value={nachmeldungen.length}
              description={nachmeldungen.length > 0 ? tx('Am Lauftag erfasst') : tx('Noch keine am Lauftag')}
              icon={<IconMapPin size={18} className="text-muted-foreground" />}
              onClick={() => toggle('nachmeldung')}
              active={filter === 'nachmeldung'}
            />
            <StatCard
              title={tx('Ab 14 mit eigener E-Mail')}
              value={jugend.length}
              description={jugend.length > 0 ? tx('Startunterlagen auch an Jugendliche') : tx('Keine gespeichert')}
              icon={<IconMail size={18} className="text-muted-foreground" />}
              onClick={() => toggle('jugend')}
              active={filter === 'jugend'}
            />
          </StatCardRow>
        }
        aside={
          <>
            <WorkList
              title={tx('Startpass fehlt')}
              items={ohneFoto.map(k => {
                const go = flowActionFor('angemeldete_kinder', 'startpass_foto', k.record_id);
                return {
                  id: k.record_id,
                  title: fullName(k),
                  secondLine: (
                    <>
                      <span className="font-medium text-destructive">{tx('Foto fehlt')}</span>
                      <span className="text-muted-foreground"> · {k.fields.strecke?.label ?? '—'} · {k.anmeldungName}</span>
                    </>
                  ),
                  action: go ? { label: tx('Nachtragen'), onClick: go } : undefined,
                };
              })}
              onItemClick={id => { const k = kinder.find(x => x.record_id === id); if (k) crud.angemeldeteKinder.openDetail(k); }}
              empty={{ text: tx('Alle Startpässe liegen vor.') }}
            />
            <ChartWidget<EnrichedAngemeldeteKinder>
              title={tx('Kinder pro Strecke')}
              rows={rows}
              dimension={{ kind: 'category', accessor: r => r.data.fields.strecke, label: tx('Strecke') }}
              measure={{ aggregate: 'sum', label: tx('Kinder'), value: () => 1, format: 'number' }}
              interaction={{ mode: 'filter', selectedKey: sel?.key ?? null, onSelect: setSel }}
              footer={<>{countOf('anmeldungen_der_eltern', anmeldungenDerEltern.length, appLabel('anmeldungen_der_eltern'))}</>}
            />
          </>
        }
        primary={listCard}
      />
      {crud.surfaces}
    </div>
  );
}
