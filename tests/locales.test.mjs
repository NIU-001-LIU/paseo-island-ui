import assert from "node:assert/strict";
import test from "node:test";
import { resources } from "../client/locales.ts";
import manifest from "../paseo-plugin.json" with { type: "json" };

test("Paseo desktop languages have complete UI and listing text with matching placeholders", () => {
  const locales = ["ar", "en", "es", "fr", "ja", "ko", "pt-BR", "ru", "zh-CN"];
  assert.deepEqual(Object.keys(resources).sort(), locales);
  const placeholders = text => text.match(/{{\w+}}/g)?.sort() ?? [];
  for (const [locale, labels] of Object.entries(resources)) {
    assert.ok((locale === "en" ? manifest : manifest.translations[locale]).description.trim());
    assert.deepEqual(Object.keys(labels).sort(), Object.keys(resources.en).sort(), locale);
    for (const [key, value] of Object.entries(labels)) {
      assert.ok(value.trim(), locale + "." + key);
      assert.deepEqual(placeholders(value), placeholders(resources.en[key]), locale + "." + key);
    }
  }
});
