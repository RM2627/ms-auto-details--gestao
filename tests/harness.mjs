import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

/** Banco PostgreSQL local (PGlite) com Auth/Storage mínimos. Nunca acessa o Supabase real. */
export async function createDatabase() {
  const db = new PGlite();
  await db.exec(`
    create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema public,auth,storage to anon,authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8").replace("create extension if not exists pgcrypto;", "");
  await db.exec(schema);
  const admin = randomUUID(), other = randomUUID();
  await db.query("insert into auth.users values($1,'admin@example.test'),($2,'other@example.test')", [admin, other]);
  await db.query("insert into ms_admin_users values($1)", [admin]);
  async function as(role, uid = "") {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
    await db.exec(`set role ${role}`);
  }
  async function call(name, args = [], casts = []) {
    return (await db.query(`select ${name}(${args.map((_, i) => "$" + (i + 1) + (casts[i] ? "::" + casts[i] : "")).join(",")}) as result`, args)).rows[0].result;
  }
  const json = (fn) => (action, data = {}) => call(fn, [action, JSON.stringify(data)], ["text", "jsonb"]);
  return { db, schema, admin, other, as, call, mutate: json("ms_mutate"), query: json("ms_query"), ops: json("ms_ops"), read: json("ms_read"), dashboard: () => call("ms_dashboard") };
}
