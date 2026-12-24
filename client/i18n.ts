import { defineTranslations, type PluginClientContext } from "@getpaseo/plugin/client";
import { resources } from "./locales";

export const messages = defineTranslations({ resources });
export type Translate = (key: keyof typeof resources.en, value?: string) => string;

// DOM controls live outside React. Resolve their labels in the current app language.
export function translator(client: PluginClientContext): Translate {
  return (key, value = "") => client.i18n.t(messages, key, { value });
}
