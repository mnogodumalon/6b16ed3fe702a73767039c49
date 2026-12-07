/**
 * Nachmeldung vor Ort — 3-Schritt-Wizard für den Lauftag im Vereinsheim.
 * Steps: 1) Elternangaben + Datenschutz → 2) Ein bis fünf Kinder (Strecke, Startpass-Foto, Jugendlichen-E-Mail ab 14) → 3) Prüfen & speichern.
 * Reads: — (keine Auswahl nötig). Writes: anmeldungen_der_eltern, angemeldete_kinder (über den Flow-Hook).
 * Composes: IntentWizardShell, WizardStep, Bound, ListEntries, StepNav, SummaryStep, SuccessStep.
 */
import { useRef, useState } from 'react';
import { differenceInYears, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { Bound } from '@/components/blocks/Bound';
import { ListEntries } from '@/components/blocks/ListEntries';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { useNachmeldungVorOrtFlow } from '@/lib/journey/flows/NachmeldungVorOrt';
import { tx } from '@/i18n';

export default function NachmeldungVorOrtPage() {
  const [step, setStep] = useState(1);
  const countRef = useRef(0);
  const consentRef = useRef(false);

  const flow = useNachmeldungVorOrtFlow({
    steps: {
      eltern_vorname: 1, eltern_nachname: 1, eltern_email: 1, eltern_handy: 1, datenschutz: 1,
      kind_vorname: 2, kind_nachname: 2, geburtsdatum: 2, strecke: 2,
      startpass_foto: 2, email_jugendlich_erlaubt: 2, email_jugendlich: 2,
    },
    check: () => {
      if (!consentRef.current) return tx('Ohne Einwilligung zum Datenschutz kann die Nachmeldung nicht gespeichert werden.');
      if (countRef.current < 1 || countRef.current > 5) return tx('Pro Familie sind ein bis fünf Kinder möglich.');
      return null;
    },
  });

  const eltern = flow.forms.anmeldungen_der_eltern;
  const kind = flow.forms.angemeldete_kinder;
  const kinder = flow.lists.angemeldete_kinder;
  countRef.current = kinder.count;
  consentRef.current = eltern.get('datenschutz') === true;

  const birth = kind.get('geburtsdatum');
  const age = typeof birth === 'string' && birth ? differenceInYears(new Date(), parseISO(birth)) : null;
  const isTeen = age !== null && age >= 14;
  const teenAllowed = kind.get('email_jugendlich_erlaubt') === true;

  return (
    <IntentWizardShell
      title={tx('Nachmeldung vor Ort')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine Familie am Lauftag mit Eltern und Kindern in einem Durchgang nachmelden.'),
        needs: [tx('Name, E-Mail und Handynummer der Eltern'), tx('Name, Geburtsdatum und Strecke jedes Kindes'), tx('Startpass, falls vorhanden')],
      }}
    >
      <WizardStep label={tx('Eltern')} description={tx('Wer meldet die Kinder an? Bitte Kontaktdaten und Einwilligung erfassen.')}>
        <div className="space-y-4">
          <Bound form={eltern} name="eltern_vorname" />
          <Bound form={eltern} name="eltern_nachname" />
          <Bound form={eltern} name="eltern_email" />
          <Bound form={eltern} name="eltern_handy" />
          <Bound form={eltern} name="datenschutz" />
          <StepNav hideBack onNext={() => flow.validateStep(1)} nextStepLabel={tx('Kinder')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Kinder')} description={tx('Jedes Kind einzeln erfassen und hinzufügen — ein bis fünf Kinder pro Familie.')}>
        <div className="space-y-4">
          <ListEntries list={kinder} addLabel={tx('Kind hinzufügen')}>
            <Bound form={kind} name="kind_vorname" />
            <Bound form={kind} name="kind_nachname" />
            <Bound form={kind} name="geburtsdatum" />
            <Bound form={kind} name="strecke" />
            <Bound form={kind} name="startpass_foto" hint={tx('Falls der Startpass schon vorliegt — sonst später am Kind nachreichen.')} />
            {isTeen && (
              <>
                <Bound form={kind} name="email_jugendlich_erlaubt" />
                {teenAllowed && <Bound form={kind} name="email_jugendlich" />}
              </>
            )}
          </ListEntries>
          <p className="text-xs text-muted-foreground">
            {tx`${kinder.count} von höchstens 5 Kindern erfasst`}
          </p>
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => {
              if (!flow.validateStep(2)) return false;
              if (kinder.count > 5) return tx('Pro Familie sind ein bis fünf Kinder möglich.');
              return true;
            }}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')} description={tx('Alles richtig? Dann speichern.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Die Familie wird als Nachmeldung vor Ort gespeichert, alle Kinder sind direkt angemeldet.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Startpass-Foto nachtragen'), href: '#/intents/startpass-nachreichen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
