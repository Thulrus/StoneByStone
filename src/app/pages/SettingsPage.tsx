import { Trans, useLingui } from '@lingui/react/macro';
import { AboutPanel } from '../../features/settings/AboutPanel';
import { CemeteryDefaultsForm } from '../../features/settings/CemeteryDefaultsForm';
import { ContributorForm } from '../../features/settings/ContributorForm';
import { StoragePanel } from '../../features/settings/StoragePanel';
import { LOCALE_NAMES, SUPPORTED_LOCALES } from '../../i18n/locales';
import { RadioGroup } from '../../ui/RadioGroup';
import { Link } from 'react-router';
import { HELP_PATH } from '../paths';
import { usePrefs, type ThemePref } from '../prefs';

export function SettingsPage() {
  const { t } = useLingui();
  const { theme, setTheme, locale, setLocale, holdStillSeconds, setHoldStillSeconds } = usePrefs();

  const themes: Array<{ value: ThemePref; label: string }> = [
    { value: 'system', label: t`Match device` },
    { value: 'light', label: t`Light` },
    { value: 'dark', label: t`Dark` },
    { value: 'sunlight', label: t`Sunlight (high contrast)` },
  ];

  const locales = [
    { value: 'auto', label: t`Match device` },
    ...SUPPORTED_LOCALES.map((l) => ({ value: l as string, label: LOCALE_NAMES[l] })),
  ];

  return (
    <div className="flex max-w-prose flex-col gap-8">
      <h1 className="text-2xl font-bold">
        <Trans>Settings</Trans>
      </h1>
      <ContributorForm />
      <RadioGroup
        legend={t`Theme`}
        name="theme"
        value={theme}
        options={themes}
        onChange={setTheme}
      />
      <RadioGroup
        legend={t`Language`}
        name="locale"
        value={locale}
        options={locales}
        onChange={setLocale}
      />
      <RadioGroup
        legend={t`GPS "Hold still" time`}
        name="hold-still"
        value={String(holdStillSeconds)}
        options={[5, 10, 20, 30].map((n) => ({ value: String(n), label: t`${n} seconds` }))}
        onChange={(v) => setHoldStillSeconds(Number(v))}
      />
      <CemeteryDefaultsForm />
      <StoragePanel />
      <section className="flex flex-col gap-2" aria-labelledby="help-heading">
        <h2 id="help-heading" className="text-lg font-semibold">
          <Trans>Help</Trans>
        </h2>
        <Link to={HELP_PATH} className="self-start text-primary underline">
          <Trans>Caring for the stones, and asking permission</Trans>
        </Link>
      </section>
      <AboutPanel />
    </div>
  );
}
