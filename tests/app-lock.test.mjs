import assert from "node:assert/strict";
import test from "node:test";
import { shouldLock } from "../lib/app-lock.ts";

test("quando pedir a digital", () => {
  const on = (m) => ({ enabled: true, credentialId: "x", delayMinutes: m });
  const now = 1_000_000_000;
  assert.equal(shouldLock({ enabled: false, credentialId: "", delayMinutes: 0 }, 0, now, true), false, "desligado nunca bloqueia");
  assert.equal(shouldLock(on(0), now - 1000, now, true), true, "'toda vez': ao abrir");
  assert.equal(shouldLock(on(0), now - 1000, now, false), true, "'toda vez': ao voltar");
  assert.equal(shouldLock(on(5), now - 60_000, now, true), false, "voltou em 1 min com 5 min de folga");
  assert.equal(shouldLock(on(5), now - 6 * 60_000, now, false), true, "ficou 6 min fora");
  assert.equal(shouldLock(on(5), 0, now, true), true, "primeira vez abrindo");
});
