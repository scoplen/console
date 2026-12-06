// SPDX-License-Identifier: Apache-2.0
import { Button } from "~/components/ui/button";
import { ModalDialog } from "./dialog";
import { HostEgg } from "./host-egg";
import { Mark } from "./mark";
import { Segmented } from "./segmented";
import { useLocale, languageChoices, type LanguageChoice } from "~/lib/locale";
import {
  resolveScheme,
  themes,
  useAppearance,
  type SchemeChoice,
  type ThemeId,
} from "~/lib/theme";
import { cn } from "~/lib/utils";

const themeMeta: Record<
  ThemeId,
  { en: string; zh: string; descEn: string; descZh: string }
> = {
  paper: {
    en: "Paper",
    zh: "纸墨",
    descEn: "Warm stone & teal.",
    descZh: "暖纸、深墨与一抹青碧。",
  },
  brutal: {
    en: "Brutal",
    zh: "粗野",
    descEn: "Heavy ink & hard shadows.",
    descZh: "粗黑描边与硬朗投影。",
  },
  sakura: {
    en: "Sakura",
    zh: "樱",
    descEn: "Soft blossom & round edges.",
    descZh: "浅绯樱色与圆润边角。",
  },
  midnight: {
    en: "Midnight",
    zh: "午夜",
    descEn: "Deep navy & soft violet.",
    descZh: "深邃藏青与柔和浅紫。",
  },
  phosphor: {
    en: "Phosphor",
    zh: "荧光",
    descEn: "Green-screen terminal.",
    descZh: "老式绿屏终端微光。",
  },
};

/**
 * Live 5-theme & language chooser identical in craft to `scoplen/client`
 * (`client/web/app/src/settings.tsx`). Each card carries its own `data-theme`
 * and `data-scheme` so admins see every theme live before picking.
 */
export function AppearanceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const { choice: langChoice, setChoice: setLangChoice } = useLocale();
  const { appearance, scheme, setAppearance } = useAppearance();
  const darkOnly =
    themes.find((theme) => theme.id === appearance.theme)?.schemes.length === 1;

  const langNames: Record<LanguageChoice, string> = {
    system: t("Match system", "跟随系统"),
    en: "English",
    "zh-Hans": "简体中文",
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={t("Appearance & language", "外观与语言")}
      description={t(
        "Customize the console surface theme and display language for this browser.",
        "为当前浏览器定制控制台的主题材质与界面语言。",
      )}
      closeLabel={t("Close", "关闭")}
      mark={<Mark size="1.75rem" mood="awake" />}
      footer={
        <Button variant="primary" onClick={() => onOpenChange(false)}>
          {t("Done", "完成")}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-3 p-0 text-sm font-medium text-foreground">
            {t("Theme", "主题")}
          </legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {themes.map((theme) => (
              <ThemeCard
                key={theme.id}
                id={theme.id}
                checked={theme.id === appearance.theme}
                scheme={resolveScheme(
                  { theme: theme.id, scheme: appearance.scheme },
                  scheme,
                )}
                onChoose={() =>
                  setAppearance({ ...appearance, theme: theme.id })
                }
              />
            ))}
          </div>
        </fieldset>

        <div className="max-w-lg">
          <Segmented<SchemeChoice>
            legend={t("Light & dark mode", "深浅模式")}
            value={appearance.scheme}
            onChange={(next) => setAppearance({ ...appearance, scheme: next })}
            options={[
              { value: "system", label: t("Match system", "跟随系统") },
              { value: "light", label: t("Light", "浅色") },
              { value: "dark", label: t("Dark", "深色") },
            ]}
          />
          {darkOnly ? (
            <p className="mt-2 mb-0 text-xs text-muted-foreground">
              {t(
                "This theme has a dark look only.",
                "这个主题只有深色外观。",
              )}
            </p>
          ) : null}
        </div>

        <div className="max-w-lg">
          <Segmented<LanguageChoice>
            legend={t("Language", "语言")}
            value={langChoice}
            onChange={setLangChoice}
            options={languageChoices.map((value) => ({
              value,
              label: langNames[value],
            }))}
          />
        </div>
      </div>
    </ModalDialog>
  );
}

function ThemeCard({
  id,
  checked,
  scheme,
  onChoose,
}: {
  id: ThemeId;
  checked: boolean;
  scheme: "light" | "dark";
  onChoose: () => void;
}) {
  const { t } = useLocale();
  const meta = themeMeta[id];
  return (
    <label className="group flex cursor-pointer flex-col gap-2 rounded-lg p-1 has-focus-visible:outline-2 has-focus-visible:outline-ring">
      <input
        type="radio"
        name="scoplen-theme"
        value={id}
        checked={checked}
        onChange={onChoose}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        data-theme={id}
        data-scheme={scheme}
        className={cn(
          "relative flex h-24 flex-col gap-1.5 overflow-hidden rounded-lg border-(length:--scoplen-border-width) border-border p-2.5",
          "transition-transform duration-(--duration-state) ease-(--ease-spring) group-hover:-translate-y-0.5",
          checked && "outline-2 outline-offset-2 outline-primary",
        )}
      >
        <span className="flex items-center gap-1.5">
          <Mark size="0.875rem" className="text-primary" />
          <span className="h-1.5 w-10 rounded-full bg-inset" />
        </span>
        <span className="flex items-center gap-1.5 rounded-md border-(length:--scoplen-border-width) border-border bg-raised px-1.5 py-1 shadow-(--scoplen-shadow-card)">
          <HostEgg seed={`${id}-a`} size="0.875rem" active />
          <span className="h-1.5 w-12 rounded-full bg-foreground/60" />
        </span>
        <span className="flex items-center gap-1.5 px-1.5">
          <HostEgg seed={`${id}-b`} size="0.875rem" />
          <span className="h-1.5 w-9 rounded-full bg-muted-foreground/40" />
        </span>
        <span className="ui-control absolute right-2.5 bottom-2.5 rounded-sm bg-primary px-2 py-0.5 text-[0.625rem] font-medium text-primary-foreground">
          {t("Open", "打开")}
        </span>
      </span>
      <span className="px-0.5">
        <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          {t(meta.en, meta.zh)}
          {checked ? <span className="text-xs text-primary">✓</span> : null}
        </span>
        <span className="block text-xs text-muted-foreground">
          {t(meta.descEn, meta.descZh)}
        </span>
      </span>
    </label>
  );
}
