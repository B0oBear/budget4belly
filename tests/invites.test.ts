import assert from "node:assert/strict";
import { test } from "node:test";
import { inviteLink, inviteMail, inviteText } from "../src/lib/invites.ts";

const link = inviteLink("https://example.com", "ABCD-EFGH");

test("the code in an invite link is never sent to the server with the page's address", () => {
  const url = new URL(link);
  assert.equal(url.pathname, "/signup");
  assert.equal(url.hash, "#ABCD-EFGH");
  assert.equal(url.search, "");
});

test("an email with an invite keeps its address and the whole link", () => {
  const url = new URL(inviteMail("a+b&cc=x@example.com", link));
  assert.equal(decodeURIComponent(url.pathname), "a+b&cc=x@example.com");
  assert.deepEqual([...url.searchParams.keys()], ["subject", "body"]);
  assert.equal(url.searchParams.get("body")!.replace(/\r\n/g, "\n"), inviteText(link));
});
