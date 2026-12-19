import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

// Simula a produção atual: aplica o esquema ANTERIOR, cria dados com as funções antigas
// e só então aplica o esquema novo, como será feito no Supabase.
test("migração a partir do esquema em produção preserva e integra os dados", async () => {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;
    grant usage on schema public,auth,storage to anon,authenticated;grant select,insert,delete on storage.objects to authenticated;`);
  const load = (p) => readFileSync(new URL(p, import.meta.url), "utf8").replace("create extension if not exists pgcrypto;", "");
  await db.exec(load("./fixtures/schema-producao-anterior.sql"));
  const admin = randomUUID();
  await db.query("insert into auth.users values($1,'a@example.test')", [admin]);
  await db.query("insert into ms_admin_users values($1)", [admin]);
  const as = async () => { await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]); await db.exec("set role authenticated"); };
  const call = async (fn, a, d) => (await as(), await db.query(`select ${fn}($1::text,$2::jsonb) r`, [a, JSON.stringify(d)])).rows[0].r;
  await as();
  const client = await call("ms_mutate", "operation_client", { data: { name: "Antigo" } });
  const linkQuote = await call("ms_mutate", "create_quotes", { data: { clientId: client.id, date: "2026-10-01", service: "Lavagem", amountCents: 5000 } });
  const internal = await call("ms_mutate", "create_quotes", { data: { clientId: client.id, date: "2026-10-02", service: "Polimento", amountCents: 9000 } });
  const pending = await call("ms_mutate", "create_quotes", { data: { clientId: client.id, date: "2026-10-03", service: "Higienização", amountCents: 7000 } });
  await db.exec("reset role");
  const token = (await db.query("select public_token from quotes where id=$1", [linkQuote.id])).rows[0].public_token;
  await db.exec("reset role");await db.exec("set role anon");
  await db.query("select ms_respond_quote($1::uuid,'aprovado')", [token]);
  await as();
  await call("ms_mutate", "update_quotes", { id: internal.id, status: "aprovado", data: { date: "2026-10-05", time: "09:00" } });
  await db.exec("reset role");
  const before = (await db.query("select count(*)::int n, sum(amount_cents)::int s from incomes")).rows[0];

  await db.exec("reset role");
  await db.exec(load("../supabase/schema.sql"));
  const rows = (await db.query("select id,status,decision_source,decided_at from quotes order by id")).rows;
  assert.equal(rows.find((r) => r.id === linkQuote.id).decision_source, "cliente_link");
  assert.ok(rows.find((r) => r.id === linkQuote.id).decided_at);
  assert.equal(rows.find((r) => r.id === internal.id).decision_source, "interno");
  assert.equal(rows.find((r) => r.id === internal.id).decided_at, null, "data desconhecida não é inventada");
  assert.equal(rows.find((r) => r.id === pending.id).decision_source, null);
  const after = (await db.query("select count(*)::int n, sum(amount_cents)::int s from incomes")).rows[0];
  assert.deepEqual(after, before, "nenhum valor lançado é apagado ou duplicado");
  await db.exec("reset role");
  const appt = (await db.query("select id from appointments where quote_id=$1", [internal.id])).rows[0].id;
  const wo = await call("ms_ops", "work_order_open", { id: appt });
  assert.ok(wo.number);
  const v = await call("ms_ops", "vehicle_save", { data: { clientId: client.id, model: "Carro" } });
  await call("ms_ops", "appointment_vehicle", { id: appt, data: { vehicleId: v.id } });
  assert.equal((await call("ms_read", "work_order", { id: appt })).vehicle.model, "Carro");
  await db.close();
});
