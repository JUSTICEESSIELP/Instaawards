// Field validation is adapted from Formloom's schema.ts and engine.ts.
// Copyright (c) 2026 Formloom contributors. See FORMLOOM-LICENSE.

const maxLengths = { short_text: 240, long_text: 1200, url: 300, dropdown: 80 };
const fieldId = /^[a-zA-Z0-9_-]{1,64}$/;
const text = (value, max) => typeof value === "string" && value.length <= max ? value.trim() : "";

export function normalizeFields(fields) {
  if (!Array.isArray(fields) || fields.length > 8) return null;
  const normalized = [];
  const ids = new Set();
  for (const field of fields) {
    if (!field || typeof field.id !== "string" || !fieldId.test(field.id) || ids.has(field.id)
        || typeof field.type !== "string" || !Object.hasOwn(maxLengths, field.type) || typeof field.required !== "boolean") return null;
    const title = text(field.title, 100);
    if (!title) return null;
    const { id, type, required } = field;
    const definition = { id, type, title, required };
    if (type === "dropdown") {
      if (!Array.isArray(field.choices) || field.choices.length < 2 || field.choices.length > 10) return null;
      const choices = field.choices.map(choice => text(choice, maxLengths.dropdown));
      if (choices.some(choice => !choice) || new Set(choices).size !== choices.length) return null;
      definition.choices = choices;
    }
    ids.add(id);
    normalized.push(definition);
  }
  return normalized;
}

function validateAnswer(field, value) {
  if (value === undefined || (typeof value === "string" && !value.trim())) {
    return field.required ? "Please answer “" + field.title + "”." : null;
  }
  const limit = maxLengths[field.type];
  if (typeof value !== "string" || value.length > limit) {
    return "Use up to " + limit + " characters for “" + field.title + "”.";
  }
  if (field.type === "dropdown" && !field.choices.includes(value.trim())) {
    return "Choose a listed option for “" + field.title + "”.";
  }
  if (field.type === "url") {
    try {
      const url = new URL(value.trim());
      if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return null;
    } catch {}
    return "Enter an HTTP or HTTPS link for “" + field.title + "”.";
  }
  return null;
}

export function validateIntakeResponses(fields, answers = {}) {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return { error: "Check your chapter answers." };
  const ids = new Set(fields.map(field => field.id));
  if (Object.keys(answers).some(id => !ids.has(id))) return { error: "Check your chapter answers against the current form." };
  const responses = [];
  for (const field of fields) {
    const value = Object.hasOwn(answers, field.id) ? answers[field.id] : undefined;
    const error = validateAnswer(field, value);
    if (error) return { error };
    responses.push({ id: field.id, title: field.title, type: field.type, value: value?.trim() || "" });
  }
  return { responses };
}
