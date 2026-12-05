import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { contactLocale, contactOutcome, contactPayload } from "../src/lib/contact.ts";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const FILLED = {
  kind: "bug",
  email: " ada@example.com ",
  name: "",
  message: "\nThe repository moved.\n",
  locale: "fr",
  website: "",
};

const SUBJECTS = {
  question: "Question",
  bug: "Bug report",
  security: "Security",
  privacy: "Privacy",
  other: "Other",
} as const;

function payloadOf(fields: Record<string, string>) {
  return contactPayload(form(fields), SUBJECTS);
}

describe("contactPayload", () => {
  test("trims the fields and presets the product", () => {
    assert.deepEqual(payloadOf(FILLED), {
      product: "awesome_alternatives",
      kind: "bug",
      subject: "Bug report",
      message: "The repository moved.",
      email: "ada@example.com",
      locale: "fr",
      website: "",
    });
  });

  test("sends a name only when one was given", () => {
    assert.equal(payloadOf({ ...FILLED, name: " Ada " })?.name, "Ada");
    assert.ok(!("name" in (payloadOf({ ...FILLED, name: "   " }) ?? {})));
  });

  test("refuses an email or message made of blanks", () => {
    for (const key of ["email", "message"]) {
      assert.equal(payloadOf({ ...FILLED, [key]: "  \n " }), undefined, key);
    }
  });

  test("takes the subject from the kind, whatever the form carried", () => {
    assert.equal(payloadOf({ ...FILLED, kind: "privacy", subject: "ignored" })?.subject, "Privacy");
  });

  test("refuses a kind the API does not know", () => {
    assert.equal(payloadOf({ ...FILLED, kind: "billing" }), undefined);
    assert.equal(payloadOf({ ...FILLED, kind: "" }), undefined);
  });

  test("passes the honeypot through untouched so the API can drop bots", () => {
    assert.equal(payloadOf({ ...FILLED, website: " spam.example " })?.website, " spam.example ");
  });

  test("falls back to English for a locale the API does not answer in", () => {
    assert.equal(payloadOf({ ...FILLED, locale: "de" })?.locale, "en");
    assert.equal(payloadOf({ ...FILLED, locale: "" })?.locale, "en");
  });
});

test("only the French pages ask for a French acknowledgement", () => {
  assert.equal(contactLocale("fr"), "fr");
  assert.equal(contactLocale("en"), "en");
  assert.equal(contactLocale("es"), "en");
  assert.equal(contactLocale("de"), "en");
});

describe("contactOutcome", () => {
  test("an accepted message carries its reference", () => {
    assert.deepEqual(contactOutcome(202, { reference: "01J9Z" }), { state: "sent", reference: "01J9Z" });
    assert.deepEqual(contactOutcome(202, null), { state: "sent", reference: "" });
    assert.deepEqual(contactOutcome(202, { reference: 42 }), { state: "sent", reference: "" });
  });

  test("rate limits and validation failures get their own message", () => {
    assert.deepEqual(contactOutcome(429, null), { state: "error", reason: "tooMany" });
    assert.deepEqual(contactOutcome(422, { error: "subject" }), { state: "error", reason: "invalid" });
  });

  test("any other status falls back to the generic failure", () => {
    for (const status of [400, 403, 500, 502]) {
      assert.deepEqual(contactOutcome(status, null), { state: "error", reason: "failed" });
    }
  });
});
