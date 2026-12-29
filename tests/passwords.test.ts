import assert from "node:assert/strict";
import { pbkdf2Sync } from "node:crypto";
import { test } from "node:test";
import { isCommon } from "../src/server/commonPasswords.server.ts";
import { hashPassword, outdated, verifyPassword } from "../src/server/passwords.server.ts";

const url = (b: Buffer) => b.toString("base64url");
const pass = (password: string, salt: Buffer) => pbkdf2Sync(password, salt, 100_000, 32, "sha256");
const salt = Buffer.from("0123456789abcdef");

test("a new hash is six passes, each salted with the last one's result", async () => {
  const stored = await hashPassword("correct horse");
  const [scheme, iterations, salt, hash] = stored.split("$");
  assert.equal(scheme, "pbkdf2-passes");
  assert.equal(iterations, "600000");
  let last: Buffer = Buffer.from(salt, "base64url");
  assert.equal(last.length, 16);
  for (let i = 0; i < 6; i++) last = pass("correct horse", last);
  assert.equal(hash, url(last));
  assert.equal(outdated(stored), false);
  assert.equal(await verifyPassword("correct horse", stored), true);
  assert.equal(await verifyPassword("Correct horse", stored), false);
  assert.notEqual(await hashPassword("correct horse"), stored);
});

test("hashes from before still verify, and are outdated", async () => {
  const stored = `pbkdf2$100000$${url(salt)}$${url(pass("password", salt))}`;
  assert.equal(await verifyPassword("password", stored), true);
  assert.equal(await verifyPassword("passwore", stored), false);
  assert.equal(outdated(stored), true);
});

test("a hash that isn't one of ours never verifies", async () => {
  const hash = url(pass("password", salt));
  for (const stored of ["", "!", `pbkdf2$0$${url(salt)}$${hash}`, `pbkdf2$x$${url(salt)}$${hash}`, `pbkdf2$100000$${url(salt)}$`, `md5$100000$${url(salt)}$${hash}`]) {
    assert.equal(await verifyPassword("password", stored), false, stored);
  }
});

test("common passwords are found whatever their capitals", () => {
  for (const p of ["password", "PassWord123", "QWERTYUIOP", "12345678", "liverpool1", "pa$$w0rd"]) assert.equal(isCommon(p), true, p);
  for (const p of ["correct horse", "tomato-ladder-42", "", "constructor"]) assert.equal(isCommon(p), false, p);
});
