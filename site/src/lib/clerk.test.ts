/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { refusal } from "./clerk.ts";

const none = { status: null, error: null };

test("someone Clerk has not met is not turned away", () => {
  assert.equal(refusal({ status: "transferable", error: { code: "external_account_not_found" } }, none), undefined);
  assert.equal(refusal(none, { status: "transferable", error: { code: "external_account_exists" } }), undefined);
  assert.equal(refusal(undefined, none), undefined);
});

test("a cancelled or failed attempt says why", () => {
  assert.equal(refusal({ status: "unverified", error: { code: "oauth_access_denied" } }, none), "oauth_access_denied");
  assert.equal(refusal(none, { status: "failed", error: { code: "oauth_callback_invalid" } }), "oauth_callback_invalid");
});
