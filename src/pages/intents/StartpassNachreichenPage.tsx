/**
 * Startpass-Foto nachtragen — 3-Schritt-Wizard.
 * Steps: 1) Kind ohne Startpass-Foto wählen → 2) Foto hochladen → 3) Prüfen & speichern.
 * Reads: angemeldete_kinder (kind_vorname, kind_nachname, strecke, anmeldung). Writes: angemeldete_kinder (update startpass_foto).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup } from '@/lib/journey';
import { useStartpassNachreichenFlow } from '@/lib/journey/flows/StartpassNachreichen';
import { tx } from '@/i18n';

export default function StartpassNachreichenPage() {
  const [step, setStep] = useState(1);
  const flow = useStartpassNachreichenFlow({
    steps: { angemeldete_kinder: 1, startpass_foto: 2 },
    items: {
      angemeldete_kinder: (r, ctx) => ({
        id: r.id,
        title: `${fieldText(r, 'kind_vorname')} ${fieldText(r, 'kind_nachname')}`.trim(),
        subtitle: [fieldLookup(r, 'strecke')?.label, ctx.ref('anmeldung')].filter(Boolean).join(' · '),
      }),
    },
    where: {
      angemeldete_kinder: r => !r.fields.startpass_foto,
    },
  });

  return (
    <IntentWizardShell
      title={tx('Startpass-Foto nachtragen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Für ein Kind ohne Startpass-Foto das Foto nachtragen, z. B. am Lauftag.'),
        needs: [tx('Name des Kindes'), tx('Foto des Startpasses')],
      }}
    >
      <WizardStep label={tx('Kind')} description={tx('Wähle das Kind, dem das Startpass-Foto fehlt.')}>
        <EntitySelectStep
          {...flow.picks.angemeldete_kinder.select}
          {...flow.pick('angemeldete_kinder')}
          searchPlaceholder={tx('Vor- oder Nachname …')}
          emptyText={tx('Alle Kinder haben schon ein Startpass-Foto.')}
        />
      </WizardStep>
      <WizardStep label={tx('Foto')} description={tx('Lade das Foto des Startpasses hoch (höchstens 5 MB).')} needs={['angemeldete_kinder']}>
        <div className="space-y-4">
          <Bound form={flow.forms.angemeldete_kinder} name="startpass_foto" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Das Foto wird am Kind gespeichert und steht für den Lauftag bereit.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Nachmeldung vor Ort erfassen'), href: '#/intents/nachmeldung-vor-ort' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
