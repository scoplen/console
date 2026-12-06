// SPDX-License-Identifier: Apache-2.0
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export const languageChoices = ["system", "en", "zh-Hans"] as const;
export type LanguageChoice = (typeof languageChoices)[number];
export type ResolvedLanguage = "en" | "zh";

const storageKey = "scoplen.language";

function detectSystemLanguage(): ResolvedLanguage {
  if (typeof navigator === "undefined") return "en";
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function readLanguageChoice(): LanguageChoice {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === "en" || stored === "zh-Hans" || stored === "system") {
      return stored;
    }
    return "system";
  } catch {
    return "system";
  }
}

function writeLanguageChoice(choice: LanguageChoice) {
  try {
    localStorage.setItem(storageKey, choice);
  } catch {
    // Storage may be unavailable in restricted sessions.
  }
}

export function resolveLanguage(choice: LanguageChoice): ResolvedLanguage {
  return choice === "system"
    ? detectSystemLanguage()
    : choice === "zh-Hans"
      ? "zh"
      : "en";
}

interface LocaleContextValue {
  choice: LanguageChoice;
  language: ResolvedLanguage;
  setChoice: (choice: LanguageChoice) => void;
  setLanguage: (lang: ResolvedLanguage) => void;
  t: (english: string, chinese: string) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  choice: "system",
  language: "en",
  setChoice: () => {},
  setLanguage: () => {},
  t: (english) => english,
});

export function LocaleProvider({
  children,
  initial,
}: {
  children: ReactNode;
  initial?: LanguageChoice;
}) {
  const [choice, setState] = useState<LanguageChoice>(
    () => initial ?? readLanguageChoice(),
  );
  const language = resolveLanguage(choice);

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-Hans" : "en";
  }, [language]);

  const setChoice = useCallback((next: LanguageChoice) => {
    setState(next);
    writeLanguageChoice(next);
  }, []);

  const setLanguage = useCallback(
    (next: ResolvedLanguage) => {
      setChoice(next === "zh" ? "zh-Hans" : "en");
    },
    [setChoice],
  );

  const t = useCallback(
    (english: string, chinese: string) =>
      language === "zh" ? chinese : english,
    [language],
  );

  const value = useMemo(
    () => ({ choice, language, setChoice, setLanguage, t }),
    [choice, language, setChoice, setLanguage, t],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export const useLocale = () => useContext(LocaleContext);
