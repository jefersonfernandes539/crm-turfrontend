// Gera a migração base com o schema do CRM lido do Postgres do Supabase.
// Não precisa de pg_dump: lê o catálogo do Postgres e monta o DDL.
//
// Uso:  SUPABASE_DB_URL no .env.local  →  npm run db:dump-schema
// Saída: db/migrations/20261125000050_crm_base.sql
//
// O que fica de fora (o app novo não usa): RLS, policies, grants,
// publicações do Realtime, e as tabelas criadas por outras migrações
// (app_users, schema_migrations, lodging_*).
// FKs para auth.users viram FKs para public.app_users.
import { writeFile } from "node:fs/promises";
import pg from "pg";

try { process.loadEnvFile(".env.local"); } catch { /* usa variáveis do ambiente */ }

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL não definido (.env.local).");
  console.error("Supabase → Project Settings → Database → Connection string (URI).");
  process.exit(1);
}

const OUT = "db/migrations/20261125000050_crm_base.sql";
const SKIP_TABLES = new Set(["app_users", "schema_migrations", "lodging_units", "lodging_stays"]);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
const q = async (sql, params) => (await client.query(sql, params)).rows;

const warnings = [];
const ident = (s) => (/^[a-z_][a-z0-9_]*$/.test(s) ? s : `"${s.replaceAll('"', '""')}"`);

// Troca referências do Supabase por equivalentes que existem no Neon.
function clean(sql, where) {
  let out = sql
    .replaceAll("extensions.uuid_generate_v4()", "gen_random_uuid()")
    .replaceAll("uuid_generate_v4()", "gen_random_uuid()")
    .replace(/\bextensions\./g, "")
    .replace(/\bauth\.users\b/g, "public.app_users");
  if (/\bauth\.(uid|role|jwt)\s*\(/.test(out)) {
    warnings.push(`${where} usa auth.uid()/role()/jwt() — no app novo isso retorna NULL; revise.`);
  }
  if (/\bstorage\./.test(out)) warnings.push(`${where} referencia o schema storage do Supabase; revise.`);
  return out;
}

// Objetos que pertencem a extensões (não recriar à mão)
const extDeps = `select objid from pg_depend where deptype = 'e'`;

// ---------- enums ----------
const enums = await q(`
  select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
    from pg_type t
    join pg_enum e on e.enumtypid = t.oid
   where t.typnamespace = 'public'::regnamespace
     and t.oid not in (${extDeps})
   group by t.typname order by t.typname`);

// ---------- tabelas e colunas ----------
const tables = (await q(`
  select c.oid, c.relname as name
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
     and c.oid not in (${extDeps})
   order by c.relname`)).filter((t) => !SKIP_TABLES.has(t.name));
const tableOids = tables.map((t) => t.oid);

const columns = await q(`
  select a.attrelid as oid, a.attname as name,
         format_type(a.atttypid, a.atttypmod) as type,
         a.attnotnull as not_null, a.attidentity as identity, a.attgenerated as generated,
         pg_get_expr(d.adbin, d.adrelid) as default_expr
    from pg_attribute a
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = any($1) and a.attnum > 0 and not a.attisdropped
   order by a.attrelid, a.attnum`, [tableOids]);

// ---------- sequências avulsas (serial / nextval) ----------
const sequences = await q(`
  select c.relname as name, s.seqstart as start, s.seqincrement as inc,
         s.seqmin as min, s.seqmax as max, s.seqcache as cache, s.seqcycle as cycle,
         dep.refobjid::regclass::text as owned_table, a.attname as owned_col
    from pg_class c
    join pg_sequence s on s.seqrelid = c.oid
    left join pg_depend dep on dep.objid = c.oid and dep.deptype = 'a'
                           and dep.classid = 'pg_class'::regclass
    left join pg_attribute a on a.attrelid = dep.refobjid and a.attnum = dep.refobjsubid
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
     and not exists (select 1 from pg_depend i where i.objid = c.oid and i.deptype = 'i')
   order by c.relname`);

// ---------- constraints ----------
const constraints = await q(`
  select c.conrelid as oid, c.conname as name, c.contype as type,
         pg_get_constraintdef(c.oid) as def
    from pg_constraint c
   where c.conrelid = any($1) and c.contype in ('p', 'u', 'c', 'f', 'x')
   order by c.conrelid, c.contype, c.conname`, [tableOids]);

// ---------- índices que não são de constraint ----------
const indexes = await q(`
  select i.indrelid as oid, pg_get_indexdef(i.indexrelid) as def
    from pg_index i
   where i.indrelid = any($1)
     and not exists (select 1 from pg_constraint c where c.conindid = i.indexrelid)
   order by i.indrelid, i.indexrelid`, [tableOids]);

// ---------- funções ----------
const functions = await q(`
  select p.proname as name, pg_get_functiondef(p.oid) as def
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
     and p.oid not in (${extDeps})
   order by p.proname`);

// ---------- views ----------
const views = await q(`
  select c.relname as name, c.relkind as kind, pg_get_viewdef(c.oid, true) as def
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
     and c.oid not in (${extDeps})
   order by c.oid`);

// ---------- triggers ----------
const triggers = await q(`
  select t.tgrelid as oid, t.tgname as name, pg_get_triggerdef(t.oid) as def
    from pg_trigger t
   where t.tgrelid = any($1) and not t.tgisinternal
   order by t.tgrelid, t.tgname`, [tableOids]);

const extensions = await q(`select extname from pg_extension
  where extname not in ('plpgsql', 'pg_graphql', 'pg_stat_statements', 'supabase_vault', 'pgsodium', 'pgjwt', 'pg_net', 'pgcrypto', 'uuid-ossp')
  order by extname`);

const rls = await q(`select relname from pg_class
  where relnamespace = 'public'::regnamespace and relrowsecurity order by relname`);

await client.end();

// ---------- monta o SQL ----------
const nameOf = new Map(tables.map((t) => [t.oid, t.name]));
const L = [];
L.push(
  "-- =====================================================================",
  "-- Schema base do CRM (vendas, vouchers, reservas, parceiros...)",
  "-- Gerado por scripts/dump-schema.mjs a partir do Supabase em " + new Date().toISOString().slice(0, 10) + ".",
  "-- Sem RLS/policies/grants: o controle de acesso é feito em /api/db.",
  "--",
  "-- Num banco restaurado do dump do Supabase essas tabelas já existem:",
  "-- o db:migrate só registra esta migração, sem executá-la.",
  "-- skip-if-exists: public." + (tables.find((t) => t.name === "vouchers")?.name ?? tables[0]?.name),
  "-- =====================================================================",
  "",
  "create extension if not exists pgcrypto;",
  ""
);

if (enums.length) {
  L.push("-- Tipos");
  for (const e of enums) {
    const labels = e.labels.map((l) => `'${l.replaceAll("'", "''")}'`).join(", ");
    L.push(`create type public.${ident(e.name)} as enum (${labels});`);
  }
  L.push("");
}

const looseSeqs = sequences; // as de identity já foram excluídas na consulta
if (looseSeqs.length) {
  L.push("-- Sequências");
  for (const s of looseSeqs) {
    L.push(`create sequence public.${ident(s.name)} increment ${s.inc} minvalue ${s.min} maxvalue ${s.max} start ${s.start} cache ${s.cache}${s.cycle ? " cycle" : ""};`);
  }
  L.push("");
}

// Funções antes das tabelas: defaults e triggers podem depender delas.
// (check_function_bodies = off evita erro se a função cita tabela ainda não criada)
if (functions.length) {
  L.push("-- Funções", "set check_function_bodies = off;", "");
  for (const f of functions) L.push(clean(f.def.trim(), `função ${f.name}`) + ";", "");
  L.push("set check_function_bodies = on;", "");
}

L.push("-- Tabelas");
for (const t of tables) {
  const cols = columns.filter((c) => c.oid === t.oid).map((c) => {
    let line = `  ${ident(c.name)} ${c.type}`;
    if (c.generated === "s") line += ` generated always as (${clean(c.default_expr, `${t.name}.${c.name}`)}) stored`;
    else if (c.identity === "a") line += " generated always as identity";
    else if (c.identity === "d") line += " generated by default as identity";
    else if (c.default_expr) line += ` default ${clean(c.default_expr, `${t.name}.${c.name}`)}`;
    if (c.not_null) line += " not null";
    return line;
  });
  L.push(`create table public.${ident(t.name)} (`, cols.join(",\n"), ");", "");
}

for (const s of looseSeqs.filter((s) => s.owned_table && s.owned_col)) {
  L.push(`alter sequence public.${ident(s.name)} owned by ${s.owned_table}.${ident(s.owned_col)};`);
}
if (looseSeqs.length) L.push("");

const addConstraints = (types, title) => {
  const list = constraints.filter((c) => types.includes(c.type));
  if (!list.length) return;
  L.push(`-- ${title}`);
  for (const c of list) {
    L.push(`alter table public.${ident(nameOf.get(c.oid))} add constraint ${ident(c.name)} ${clean(c.def, `constraint ${c.name}`)};`);
  }
  L.push("");
};
addConstraints(["p", "u", "x"], "Chaves primárias e únicas");
addConstraints(["c"], "Checks");
addConstraints(["f"], "Chaves estrangeiras");

if (indexes.length) {
  L.push("-- Índices");
  for (const i of indexes) L.push(clean(i.def, "índice") + ";");
  L.push("");
}

if (views.length) {
  L.push("-- Views");
  for (const v of views) {
    const kw = v.kind === "m" ? "materialized view" : "view";
    L.push(`create ${kw} public.${ident(v.name)} as`, clean(v.def.trim().replace(/;$/, ""), `view ${v.name}`) + ";", "");
  }
}

if (triggers.length) {
  L.push("-- Triggers");
  for (const t of triggers) L.push(clean(t.def, `trigger ${t.name}`) + ";");
  L.push("");
}

await writeFile(OUT, L.join("\n"));

console.log(`✔ ${OUT}`);
console.log(`  ${tables.length} tabelas, ${enums.length} enums, ${functions.length} funções, ${views.length} views, ${triggers.length} triggers, ${indexes.length} índices`);
console.log(`  tabelas: ${tables.map((t) => t.name).join(", ")}`);
if (rls.length) console.log(`  RLS removido de: ${rls.map((r) => r.relname).join(", ")}`);
if (extensions.length) console.log(`  ⚠ extensões no Supabase não recriadas: ${extensions.map((e) => e.extname).join(", ")}`);
for (const w of new Set(warnings)) console.log(`  ⚠ ${w}`);
