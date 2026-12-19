// Sobe o banco fictício local e o site em modo de desenvolvimento, já apontados um para o outro.
import { spawn } from "node:child_process";
const porta = process.env.HOMOLOGACAO_PORTA || "54321";
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${porta}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_homologacao_local", NEXT_PUBLIC_BASE_PATH: "", NEXT_PUBLIC_AMBIENTE: "homologacao" };
const extra = process.argv.slice(2);
const banco = spawn(process.execPath, ["scripts/homologacao-servidor.mjs", ...extra], { stdio: "inherit", env });
const site = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "dev", "-p", process.env.PORT || "3000"], { stdio: "inherit", env });
const sair = () => { banco.kill(); site.kill(); process.exit(); };
process.on("SIGINT", sair); process.on("SIGTERM", sair);
banco.on("exit", (c) => { if (c) { console.error("O banco de homologação parou."); site.kill(); process.exit(c); } });
