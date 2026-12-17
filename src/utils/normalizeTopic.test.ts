import { test } from "node:test";
import assert from "node:assert/strict";
import { similarTopicMessage, validateNewTopic } from "./normalizeTopic.ts";
import { TAXONOMY_DEFINITIONS } from "../lib/taxonomyData.ts";

const presets = TAXONOMY_DEFINITIONS.flatMap((c) => c.subcategories.flatMap((s) => s.topics));

test("сокращённое название языка распознаётся в каталоге", () => {
  for (const input of ["Английский", "английский", " 🇬🇧 АНГЛИЙСКИЙ  язык ", "английский!"]) {
    const result = validateNewTopic(input, presets);
    assert.equal(result.isValid, false);
    assert.equal(result.error, similarTopicMessage.ru);
  }
});

test("сравнение названий не блокирует самостоятельные темы", () => {
  assert.equal(validateNewTopic("Деловой английский", ["🇬🇧 Английский язык"]).isValid, true);
  assert.equal(validateNewTopic("C++", ["C#"]).isValid, true);
  assert.equal(validateNewTopic("  web   дизайн", ["🎨 Web дизайн"]).duplicate, true);
});
