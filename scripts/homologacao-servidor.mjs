// Ambiente de HOMOLOGAÇÃO LOCAL da MS Auto Details.
// Emula, só no seu computador, as partes do Supabase usadas pelo site (login, funções do banco e fotos)
// sobre um PostgreSQL embutido (PGlite). Não conecta ao Supabase real e não usa credenciais de produção.
import http from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dataDir = path.join(root, ".homologacao");
const port = Number(process.env.HOMOLOGACAO_PORTA || 54321);
// Conta fictícia, válida apenas neste ambiente local.
const LOGIN = { email: "teste@homologacao.local", password: "homologacao" };

if (process.argv.includes("--zerar")) rmSync(dataDir, { recursive: true, force: true });
mkdirSync(path.join(dataDir, "fotos"), { recursive: true });
const fresh = !existsSync(path.join(dataDir, "banco", "PG_VERSION"));
const db = new PGlite(path.join(dataDir, "banco"));
const schema = readFileSync(path.join(root, "supabase/schema.sql"), "utf8").replace("create extension if not exists pgcrypto;", "");
const adminId = "00000000-0000-4000-8000-000000000001";

if (fresh) {
  await db.exec(`create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;
    grant usage on schema public,auth,storage to anon,authenticated;grant select,insert,delete on storage.objects to authenticated;`);
}
await db.exec(schema); // reaplicável, como no Supabase
if (fresh) {
  await db.query("insert into auth.users values($1,$2)", [adminId, LOGIN.email]);
  await db.query("insert into ms_admin_users values($1)", [adminId]);
  await db.exec(readFileSync(path.join(root, "supabase/dados-ficticios.sql"), "utf8"));
  // Notas fiscais: na homologação, considera os ganhos fictícios dos últimos 90 dias.
  await db.exec("update invoice_settings set start_date=current_date-90 where id=1");
}

let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));
const ARG_TYPES = { p_action: "text", p_data: "jsonb", p_month: "text", p_token: "uuid", p_decision: "text", p_area: "text", p_since: "timestamptz" };
const typeOf = (fn, n) => (fn === "ms_notify_feed" && n === "p_token" ? "text" : ARG_TYPES[n]);
const ALLOWED = new Set(["ms_is_admin", "ms_services", "ms_dashboard", "ms_query", "ms_mutate", "ms_public_quote", "ms_respond_quote", "ms_read", "ms_ops", "ms_catalog", "ms_public_catalog", "ms_invoices", "ms_pix", "ms_tax", "ms_sales", "ms_loyalty", "ms_tracking", "ms_public_work_order", "ms_client_photos", "ms_assistant", "ms_combos", "ms_pricing", "ms_program", "ms_public_program", "ms_voice", "ms_notify_device", "ms_notify_feed"]);
const tokens = new Map();

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": type, "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}
async function body(req) { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); }
function session() {
  const access = randomUUID(), refresh = randomUUID();
  tokens.set(access, adminId); tokens.set(refresh, adminId);
  return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: "bearer" };
}
async function asUser(uid) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid || ""]);
  await db.exec(uid ? "set role authenticated" : "set role anon");
}

http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, "", "text/plain");
  const url = new URL(req.url, "http://localhost");
  const bearer = (req.headers.authorization || "").replace(/^Bearer /, "");
  const uid = tokens.get(bearer) || "";
  try {
    if (url.pathname === "/auth/v1/token") {
      const data = JSON.parse((await body(req)).toString() || "{}");
      if (url.searchParams.get("grant_type") === "password") {
        if (data.email !== LOGIN.email || data.password !== LOGIN.password) return send(res, 400, { error_description: "Credenciais inválidas" });
        return send(res, 200, session());
      }
      if (tokens.has(data.refresh_token)) return send(res, 200, session());
      return send(res, 400, { error_description: "Sessão expirada" });
    }
    if (url.pathname === "/auth/v1/logout") { tokens.delete(bearer); return send(res, 204, "", "text/plain"); }
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (rpc) {
      const fn = rpc[1];
      if (!ALLOWED.has(fn)) return send(res, 404, { message: "Função não encontrada" });
      const args = JSON.parse((await body(req)).toString() || "{}");
      const names = Object.keys(args);
      if (names.some((n) => !ARG_TYPES[n])) return send(res, 400, { message: "Parâmetro inválido" });
      const result = await serial(async () => {
        await asUser(uid);
        try {
          const sql = `select ${fn}(${names.map((n, i) => `${n}=>$${i + 1}::${typeOf(fn, n)}`).join(",")}) as r`;
          return (await db.query(sql, names.map((n) => ARG_TYPES[n] === "jsonb" ? JSON.stringify(args[n]) : args[n]))).rows[0].r;
        } finally { await db.exec("reset role"); }
      });
      return send(res, 200, result);
    }
    const service = url.pathname.match(/^\/storage\/v1\/object\/(public\/)?service-images\/(s\d+\/[0-9a-f-]{36}\.(jpg|png|webp))$/);
    if (service) {
      const file = path.join(dataDir, "fotos", "servico__" + service[2].replace("/", "__"));
      if (req.method === "GET" && service[1]) { if (!existsSync(file)) return send(res, 404, { message: "Imagem não encontrada" }); return send(res, 200, readFileSync(file), service[3] === "png" ? "image/png" : service[3] === "webp" ? "image/webp" : "image/jpeg"); }
      const allowed = await serial(async () => { await asUser(uid); try { return (await db.query("select ms_is_admin() ok")).rows[0].ok; } catch { return false; } finally { await db.exec("reset role"); } });
      if (!allowed) return send(res, 403, { message: "Sem permissão" });
      if (req.method === "POST") { writeFileSync(file, await body(req)); return send(res, 200, { Key: service[2] }); }
      if (req.method === "DELETE") { if (existsSync(file)) unlinkSync(file); return send(res, 200, {}); }
    }
    // Pasta pública das fotos de antes/depois que o cliente vê no acompanhamento.
    const shared = url.pathname.match(/^\/storage\/v1\/object\/(public\/)?os-cliente\/([0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp))$/);
    if (shared) {
      const file = path.join(dataDir, "fotos", "cliente__" + shared[2].replace("/", "__"));
      if (req.method === "GET" && shared[1]) { if (!existsSync(file)) return send(res, 404, { message: "Foto não encontrada" }); return send(res, 200, readFileSync(file), shared[3] === "png" ? "image/png" : shared[3] === "webp" ? "image/webp" : "image/jpeg"); }
      const allowed = await serial(async () => { await asUser(uid); try { return (await db.query("select ms_is_admin() ok")).rows[0].ok; } catch { return false; } finally { await db.exec("reset role"); } });
      if (!allowed) return send(res, 403, { message: "Sem permissão" });
      if (req.method === "POST") { writeFileSync(file, await body(req)); return send(res, 200, { Key: shared[2] }); }
      if (req.method === "DELETE") { if (existsSync(file)) unlinkSync(file); return send(res, 200, {}); }
    }
    const object = url.pathname.match(/^\/storage\/v1\/object\/(authenticated\/)?job-photos\/(.+)$/);
    if (object) {
      const key = decodeURIComponent(object[2]);
      if (!/^(v?\d+)\/[0-9a-f-]{36}$/.test(key)) return send(res, 400, { message: "Caminho inválido" });
      const file = path.join(dataDir, "fotos", key.replace("/", "__"));
      const allowed = await serial(async () => { await asUser(uid); try { return (await db.query("select ms_is_admin() ok")).rows[0].ok; } catch { return false; } finally { await db.exec("reset role"); } });
      if (!allowed) return send(res, 403, { message: "Sem permissão" });
      if (req.method === "POST") { writeFileSync(file, await body(req)); return send(res, 200, { Key: key }); }
      if (req.method === "DELETE") { if (existsSync(file)) unlinkSync(file); return send(res, 200, {}); }
      if (!existsSync(file)) return send(res, 404, { message: "Foto não encontrada" });
      return send(res, 200, readFileSync(file), req.headers["accept"]?.includes("image") ? "image/jpeg" : "application/octet-stream");
    }
    send(res, 404, { message: "Rota não emulada neste ambiente" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    send(res, /permission denied|administrador/.test(message) ? 403 : 400, { message });
  }
}).listen(port, () => {
  console.log(`\nHOMOLOGAÇÃO LOCAL — banco fictício em http://localhost:${port}`);
  console.log(`Login de teste: ${LOGIN.email} / ${LOGIN.password}`);
  console.log(fresh ? "Dados fictícios carregados." : "Banco local existente reaproveitado (use --zerar para recomeçar).\n");
});
