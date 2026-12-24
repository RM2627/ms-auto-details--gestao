import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = { items: [{ description: "Lavagem completa", quantity: 1, unitPriceCents: 7000 }], travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } };

test("fotos de antes e depois no link do cliente", async () => {
  const { db, admin, other, as, call, ops } = await createDatabase();
  const photos = (action, data) => call("ms_client_photos", [action, JSON.stringify(data)], ["text", "jsonb"]);
  await as("authenticated", admin);
  const clientId = (await ops("client_save", { data: { name: "Carla Dias" } })).id;
  const q = (await ops("quote_save", { data: { clientId, calculation: calc } })).id;
  const r = await ops("quote_approve", { id: q, data: { schedule: { date: "2026-12-26", time: "09:00", durationMinutes: "60" }, openWorkOrder: true } });
  await db.exec("reset role");
  const token = (await db.query("select public_token from work_orders where appointment_id=$1", [r.appointment_id])).rows[0].public_token;
  const add = async (id, stage) => db.query("insert into job_photos(id,appointment_id,stage,object_key,content_type,size) values($1,$2,$3,$4,'image/jpeg',1000)", [id, r.appointment_id, stage, `${r.appointment_id}/${id}`]);
  const antes = "11111111-1111-4111-8111-111111111111", depois = "22222222-2222-4222-8222-222222222222", durante = "33333333-3333-4333-8333-333333333333";
  await add(antes, "before"); await add(depois, "after"); await add(durante, "during");

  await as("authenticated", other);
  await assert.rejects(photos("share", { id: antes, key: `${token}/${antes}.jpg` }), /administrador/);
  await as("authenticated", admin);
  await assert.rejects(photos("share", { id: antes, key: `00000000-0000-0000-0000-000000000000/${antes}.jpg` }), /inválido/);
  await assert.rejects(photos("share", { id: durante, key: `${token}/${durante}.jpg` }), /antes e depois/);
  await photos("share", { id: depois, key: `${token}/${depois}.jpg` });
  await photos("share", { id: antes, key: `${token}/${antes}.jpg` });

  await as("anon");
  let pub = await call("ms_public_work_order", [token], ["uuid"]);
  assert.deepEqual(pub.photos.map((p) => p.stage), ["before", "after"], "antes primeiro");
  assert.equal(pub.photos[0].key, `${token}/${antes}.jpg`);
  await assert.rejects(db.query("select * from job_photos"), /permission denied/);

  await as("authenticated", admin);
  assert.equal((await photos("unshare", { id: antes })).key, `${token}/${antes}.jpg`);
  await as("anon");
  pub = await call("ms_public_work_order", [token], ["uuid"]);
  assert.equal(pub.photos.length, 1);
});
