import assert from "node:assert/strict";
import { test } from "node:test";
import { hold, showing, switched } from "../src/lib/fresh.ts";

test("the page is loaded afresh once someone else has been signed in, but not over an unsaved recovery code", () => {
  // the first page, before anyone's is up
  assert.equal(switched(2), false);
  showing(1);
  showing(2);
  assert.equal(switched(1), false);
  hold(true);
  assert.equal(switched(2), false);
  // the first person is back, but the other one's data has been loaded
  assert.equal(switched(1), false);
  hold(false);
  assert.equal(switched(1), true);
});
