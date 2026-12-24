import { useTranslation } from "react-i18next";
import { LANGUAGES, changeLanguage, type Language } from "@/i18n";
import { cn } from "@/lib/utils";
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "./ui/dropdown-menu";

const LANGUAGE_NAMES = { sr: "Srpski", hu: "Magyar", en: "English" } as const;

export function LanguageSwitcher({ className }: { className?: string }) {
  const { i18n, t } = useTranslation();

  return (
    <div role="group" aria-label={t("Language")} className={cn("flex gap-1", className)}>
      {LANGUAGES.map((language) => {
        const active = i18n.resolvedLanguage === language;
        return (
          <button
            key={language}
            type="button"
            lang={language}
            title={LANGUAGE_NAMES[language]}
            aria-label={LANGUAGE_NAMES[language]}
            aria-pressed={active}
            onClick={() => changeLanguage(language)}
            className={cn(
              "h-8 rounded-md border px-2 text-xs font-semibold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "border-foreground bg-foreground text-background"
                : "border-input bg-card text-muted-foreground hover:border-foreground hover:text-foreground",
            )}
          >
            {language}
          </button>
        );
      })}
    </div>
  );
}

/** The same choice as menu items: a menu only lets the keyboard reach those. */
export function LanguageMenuItems({ className }: { className?: string }) {
  const { i18n, t } = useTranslation();

  return (
    <DropdownMenuRadioGroup
      aria-label={t("Language")}
      value={i18n.resolvedLanguage}
      onValueChange={(language) => changeLanguage(language as Language)}
      className={className}
    >
      {LANGUAGES.map((language) => (
        <DropdownMenuRadioItem
          key={language}
          value={language}
          lang={language}
          // The menu stays open, so the theme can be set in the same visit.
          onSelect={(event) => event.preventDefault()}
        >
          {LANGUAGE_NAMES[language]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}
