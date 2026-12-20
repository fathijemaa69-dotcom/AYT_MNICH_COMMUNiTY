import { useState } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { LANGUAGE_LABELS } from '../../lib/i18n.ts';
import type { LanguageCode, ThemePreset } from '../../types.ts';

const PRESETS: Array<{ id: ThemePreset; name: string; colors: string }> = [
  { id: 'obsidian', name: 'Obsidian Violet', colors: 'from-violet-600 to-blue-600' },
  { id: 'midnight', name: 'Midnight Blue', colors: 'from-blue-600 to-indigo-600' },
  { id: 'aurora', name: 'Aurora Cyan', colors: 'from-cyan-500 to-violet-600' },
  { id: 'crimson', name: 'Crimson Pulse', colors: 'from-pink-600 to-violet-600' },
  { id: 'emerald', name: 'Emerald Horizon', colors: 'from-emerald-500 to-blue-600' },
];

export function OnboardingModal() {
  const {
    showOnboarding,
    setShowOnboarding,
    language,
    setLanguage,
    themePreset,
    setThemePreset,
    colorMode,
    setColorMode,
    savePreferences,
    firebaseUser,
    toast,
  } = useApp();

  const [step, setStep] = useState(0);

  if (!showOnboarding) return null;

  const finish = async () => {
    if (firebaseUser) {
      await savePreferences({ onboardingCompleted: true });
    }
    setShowOnboarding(false);
    toast('Workspace preferences saved.', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl ayt-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Quick Setup Guide
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Step {step + 1} of 3
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowOnboarding(false)}
            aria-label="Close guide"
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-6">
          {step === 0 && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-semibold">Choose your language</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                AYT MNICH COMMUNITY adapts layout direction automatically for Arabic (RTL) and Latin languages (LTR).
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    className={`p-3 rounded-xl border text-start transition-colors ${
                      language === code
                        ? 'border-violet-500 bg-violet-500/10 text-violet-700 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-semibold">{LANGUAGE_LABELS[code].native}</div>
                    <div className="text-xs text-slate-500">{LANGUAGE_LABELS[code].label}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-semibold">Personalize your look</h3>
              <div className="flex gap-2">
                {(['dark', 'light'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setColorMode(m)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium border ${
                      colorMode === m
                        ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {m === 'dark' ? 'Dark Mode' : 'Light Mode'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setThemePreset(preset.id)}
                    className={`p-3 rounded-xl border text-start transition-colors ${
                      themePreset === preset.id
                        ? 'border-violet-500 bg-violet-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className={`h-5 w-full rounded-md bg-gradient-to-r ${preset.colors} mb-2`} />
                    <div className="text-xs font-medium">{preset.name}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                You’re ready to explore
              </h3>
              <ul className="space-y-2.5">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                  <span>All 20 modular sections are wired in the sidebar — live Part 01 features and honestly labeled upcoming modules.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                  <span>Posts published to the Social Feed stay permanently stored in PostgreSQL unless you delete them.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                  <span>Server channels and direct messages update in real time over WebSockets.</span>
                </li>
              </ul>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => (step > 0 ? setStep((s) => s - 1) : setShowOnboarding(false))}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            {step === 0 ? 'Skip' : 'Back'}
          </button>
          <button
            type="button"
            onClick={() => (step < 2 ? setStep((s) => s + 1) : finish())}
            className="ayt-btn-primary px-5 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5"
          >
            <span>{step < 2 ? 'Next' : 'Finish'}</span>
            {step < 2 && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
