import type { DbResponse, Filter, FilterOp, QueryDescriptor } from "../types";
import { parseSelect, splitTopLevel, type SelectItem } from "../select-parser";
import { createDemoSeed, type DemoStore } from "./seed";

/**
 * Banco simulado do modo demonstração. Executa no navegador o mesmo
 * QueryDescriptor que a rota /api/db traduz para SQL, sobre tabelas em
 * memória persistidas no localStorage do visitante.
 */

type Row = Record<string, any>;

const STORE_KEY = "turhost_demo_db_v1";
const FILES_KEY = "turhost_demo_files_v1";
const SEEDED_AT_KEY = "turhost_demo_seeded_at";
/** As datas dos dados fictícios são relativas: renova após alguns dias */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

class DemoError extends Error {
  constructor(message: string, public code = "PGRST100", public status = 400) {
    super(message);
  }
}

/* ------------------------------------------------------------------ */
/* Relacionamentos (equivalente às FKs do banco)                       */
/* ------------------------------------------------------------------ */

type Relation = {
  table: string;
  column: string;
  ref: string;
  refColumn: string;
  onDelete: "restrict" | "cascade" | "set null";
};

const RELATIONS: Relation[] = [
  { table: "pricebook", column: "partner_id", ref: "operators", refColumn: "id", onDelete: "cascade" },
  { table: "reservations", column: "operator_id", ref: "operators", refColumn: "id", onDelete: "restrict" },
  { table: "reservations", column: "seller_id", ref: "sellers", refColumn: "id", onDelete: "set null" },
  { table: "reservation_items", column: "reservation_id", ref: "reservations", refColumn: "id", onDelete: "cascade" },
  { table: "reservation_items", column: "pricebook_id", ref: "pricebook", refColumn: "id", onDelete: "set null" },
  { table: "passengers", column: "reservation_id", ref: "reservations", refColumn: "id", onDelete: "cascade" },
  { table: "vouchers", column: "vendedor_id", ref: "sellers", refColumn: "id", onDelete: "set null" },
  { table: "voucher_itens", column: "voucher_id", ref: "vouchers", refColumn: "id", onDelete: "cascade" },
  { table: "lodging_stays", column: "unit_id", ref: "lodging_units", refColumn: "id", onDelete: "restrict" },
  { table: "lodging_stays", column: "seller_id", ref: "sellers", refColumn: "id", onDelete: "set null" },
];

/** Colunas únicas usadas em upsert/validação */
const UNIQUE: Record<string, string[]> = {
  sellers: ["name"],
};

const randomCode = () => Math.random().toString(16).slice(2, 8).toUpperCase();

const DEFAULTS: Record<string, () => Row> = {
  operators: () => ({ active: true, photo_url: null }),
  sellers: () => ({ active: true, photo_url: null }),
  pricebook: () => ({ active: true }),
  lodging_units: () => ({
    type: "private_room",
    booking_mode: "exclusive",
    capacity: 1,
    price_mode: "per_unit",
    nightly_rate: 0,
    description: null,
    active: true,
    sort_order: 0,
  }),
  lodging_stays: () => ({
    code: randomCode(),
    adults: 1,
    children: 0,
    status: "reserved",
    nightly_rate: 0,
    total: 0,
    paid_amount: 0,
    checked_in_at: null,
    checked_out_at: null,
  }),
};

/* ------------------------------------------------------------------ */
/* Persistência                                                        */
/* ------------------------------------------------------------------ */

let store: DemoStore | null = null;

const canPersist = () => typeof window !== "undefined" && !!window.localStorage;

function load(): DemoStore {
  if (store) return store;
  if (canPersist()) {
    try {
      const seededAt = Number(localStorage.getItem(SEEDED_AT_KEY) || 0);
      const raw = localStorage.getItem(STORE_KEY);
      if (raw && Date.now() - seededAt < MAX_AGE_MS) store = JSON.parse(raw);
    } catch {
      store = null;
    }
  }
  if (!store) {
    store = createDemoSeed();
    if (canPersist()) localStorage.setItem(SEEDED_AT_KEY, String(Date.now()));
    persist();
  }
  return store;
}

function persist() {
  if (!canPersist() || !store) return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Cota do localStorage estourada: segue só em memória
  }
}

export function resetDemoData() {
  store = createDemoSeed();
  if (canPersist()) localStorage.setItem(SEEDED_AT_KEY, String(Date.now()));
  persist();
  if (canPersist()) localStorage.removeItem(FILES_KEY);
}

const tableRows = (table: string): Row[] => {
  const s = load();
  if (table === "app_users") throw new DemoError(`Tabela "${table}" não encontrada`, "42P01", 404);
  if (!s[table]) s[table] = [];
  return s[table];
};

const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/* ------------------------------------------------------------------ */
/* Filtros                                                             */
/* ------------------------------------------------------------------ */

const isNumeric = (v: unknown) =>
  typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)));

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b) ? 0 : String(a) < String(b) ? -1 : 1;
  if (isNumeric(a) && isNumeric(b) && (typeof a === "number" || typeof b === "number")) {
    return Number(a) - Number(b);
  }
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

const likeToRegex = (pattern: string, insensitive: boolean) =>
  new RegExp(
    "^" +
      pattern
        .replace(/\*/g, "%")
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/%/g, ".*")
        .replace(/_/g, ".") +
      "$",
    insensitive ? "is" : "s"
  );

function matchOp(row: Row, column: string, op: FilterOp, value: unknown): boolean {
  const v = row[column];
  switch (op) {
    case "eq":
      return value === null ? v == null : v != null && compare(v, value) === 0;
    case "neq":
      return value === null ? v != null : v != null && compare(v, value) !== 0;
    case "gt":
      return v != null && compare(v, value) > 0;
    case "gte":
      return v != null && compare(v, value) >= 0;
    case "lt":
      return v != null && compare(v, value) < 0;
    case "lte":
      return v != null && compare(v, value) <= 0;
    case "like":
    case "ilike":
      return v != null && likeToRegex(String(value), op === "ilike").test(String(v));
    case "is": {
      const s = String(value).toLowerCase();
      if (s === "null") return v == null;
      if (s === "true") return v === true;
      if (s === "false") return v === false;
      return v == null;
    }
    case "in":
      return v != null && (Array.isArray(value) ? value : []).some((x) => compare(v, x) === 0);
    default:
      throw new DemoError(`Operador não suportado: ${op}`);
  }
}

function matchOr(row: Row, expr: string): boolean {
  return splitTopLevel(expr).some((cond) => {
    if (cond.startsWith("and(") && cond.endsWith(")")) {
      return splitTopLevel(cond.slice(4, -1)).every((c) => matchCond(row, c));
    }
    return matchCond(row, cond);
  });
}

function matchCond(row: Row, cond: string): boolean {
  const [column, ...rest] = cond.split(".");
  let negate = false;
  if (rest[0] === "not") {
    negate = true;
    rest.shift();
  }
  const op = rest.shift() as FilterOp;
  let raw = rest.join(".");
  let value: unknown = raw;
  if (op === "in") {
    raw = raw.replace(/^\(|\)$/g, "");
    value = splitTopLevel(raw).map((v) => v.replace(/^"|"$/g, ""));
  } else if (raw.startsWith('"') && raw.endsWith('"')) {
    value = raw.slice(1, -1);
  }
  const ok = matchOp(row, column, op, value);
  return negate ? !ok : ok;
}

function applyFilters(rows: Row[], filters: Filter[] = []): Row[] {
  return rows.filter((row) =>
    filters.every((f) => {
      if (f.kind === "or") return matchOr(row, f.expr);
      const ok = matchOp(row, f.column, f.op, f.value);
      return f.kind === "not" ? !ok : ok;
    })
  );
}

/* ------------------------------------------------------------------ */
/* Projeção (select com embeds)                                        */
/* ------------------------------------------------------------------ */

function project(table: string, row: Row, items: SelectItem[]): Row {
  const out: Row = {};
  for (const item of items) {
    if (item.type === "star") {
      Object.assign(out, clone(row));
    } else if (item.type === "column") {
      out[item.alias ?? item.name] = clone(row[item.name] ?? null);
    } else {
      const name = item.alias ?? item.rel;
      const hintOk = (r: Relation) => !item.hint || r.column === item.hint || r.refColumn === item.hint;

      const m2o = RELATIONS.find((r) => r.table === table && r.ref === item.rel && hintOk(r));
      if (m2o) {
        const target = tableRows(item.rel).find((t) => t[m2o.refColumn] === row[m2o.column]);
        out[name] = target ? project(item.rel, target, item.items) : null;
        continue;
      }
      const o2m = RELATIONS.find((r) => r.table === item.rel && r.ref === table && hintOk(r));
      if (o2m) {
        out[name] = tableRows(item.rel)
          .filter((t) => t[o2m.column] === row[o2m.refColumn])
          .map((t) => project(item.rel, t, item.items));
        continue;
      }
      throw new DemoError(`Nenhum relacionamento entre "${table}" e "${item.rel}"`, "PGRST200");
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Regras de integridade                                               */
/* ------------------------------------------------------------------ */

const nightsBetween = (from: string, to: string) => {
  const days: string[] = [];
  const d = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  while (d < end) {
    days.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return days;
};

/** Mesmo comportamento do trigger lodging_check_availability */
function checkLodging(stay: Row) {
  if (!(stay.check_out > stay.check_in)) {
    throw new DemoError("A data de saída deve ser posterior à de entrada.", "23514");
  }
  const people = Number(stay.adults || 0) + Number(stay.children || 0);
  if (people <= 0) throw new DemoError("Informe ao menos um hóspede.", "23514");
  if (stay.status === "cancelled") return;

  const unit = tableRows("lodging_units").find((u) => u.id === stay.unit_id);
  if (!unit) throw new DemoError("Acomodação não encontrada.", "23503");

  const others = tableRows("lodging_stays").filter(
    (s) => s.unit_id === stay.unit_id && s.id !== stay.id && s.status !== "cancelled"
  );

  if (unit.booking_mode === "exclusive") {
    if (people > unit.capacity) {
      throw new DemoError(`Acomodação "${unit.name}" comporta no máximo ${unit.capacity} pessoas.`, "P0001");
    }
    if (others.some((s) => s.check_in < stay.check_out && s.check_out > stay.check_in)) {
      throw new DemoError(`Acomodação "${unit.name}" já está ocupada nesse período.`, "P0001");
    }
  } else {
    const peak = Math.max(
      0,
      ...nightsBetween(stay.check_in, stay.check_out).map((d) =>
        others
          .filter((s) => s.check_in <= d && s.check_out > d)
          .reduce((acc, s) => acc + Number(s.adults || 0) + Number(s.children || 0), 0)
      )
    );
    if (peak + people > unit.capacity) {
      throw new DemoError(
        `Capacidade de "${unit.name}" excedida: ${peak} de ${unit.capacity} vagas já ocupadas no período.`,
        "P0001"
      );
    }
  }
}

function checkUnique(table: string, row: Row) {
  for (const col of UNIQUE[table] ?? []) {
    if (row[col] == null) continue;
    const dup = tableRows(table).some((r) => r.id !== row.id && r[col] === row[col]);
    if (dup) {
      throw new DemoError(
        `duplicate key value violates unique constraint "${table}_${col}_key"`,
        "23505",
        409
      );
    }
  }
}

function validate(table: string, row: Row) {
  checkUnique(table, row);
  if (table === "lodging_stays") checkLodging(row);
}

function removeRows(table: string, toDelete: Row[]) {
  const ids = new Set(toDelete.map((r) => r.id));
  for (const rel of RELATIONS.filter((r) => r.ref === table)) {
    const children = tableRows(rel.table).filter((c) =>
      toDelete.some((p) => c[rel.column] != null && c[rel.column] === p[rel.refColumn])
    );
    if (!children.length) continue;
    if (rel.onDelete === "restrict") {
      throw new DemoError(
        `update or delete on table "${table}" violates foreign key constraint on table "${rel.table}"`,
        "23503"
      );
    }
    if (rel.onDelete === "set null") children.forEach((c) => (c[rel.column] = null));
    else removeRows(rel.table, children);
  }
  const s = load();
  s[table] = tableRows(table).filter((r) => !ids.has(r.id));
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => ((Math.random() * 16) | 0).toString(16));

/* ------------------------------------------------------------------ */
/* Execução                                                            */
/* ------------------------------------------------------------------ */

function run(d: QueryDescriptor): { data: unknown; count: number | null } {
  const rows = tableRows(d.table);
  const returning =
    d.select === null || d.select === undefined ? (d.action === "select" ? "*" : null) : d.select || "*";
  const items = returning ? parseSelect(returning) : null;
  const shape = (list: Row[]) => (items ? list.map((r) => project(d.table, r, items)) : null);

  if (d.action === "select") {
    let result = applyFilters(rows, d.filters);
    const count = d.count === "exact" ? result.length : null;
    if (d.head) return { data: null, count };

    const order = d.order ?? [];
    if (order.length) {
      result = [...result].sort((a, b) => {
        for (const o of order) {
          const av = a[o.column];
          const bv = b[o.column];
          const aNull = av == null;
          const bNull = bv == null;
          if (aNull || bNull) {
            if (aNull && bNull) continue;
            // Postgres: nulls last em asc, first em desc (salvo nullsFirst)
            const nullsFirst = o.nullsFirst ?? o.ascending === false;
            return aNull === nullsFirst ? -1 : 1;
          }
          const c = compare(av, bv);
          if (c !== 0) return o.ascending === false ? -c : c;
        }
        return 0;
      });
    }
    const offset = d.offset ?? 0;
    if (offset || d.limit !== undefined) {
      result = result.slice(offset, d.limit !== undefined ? offset + d.limit : undefined);
    }
    return { data: shape(result), count };
  }

  const now = new Date().toISOString();

  if (d.action === "insert" || d.action === "upsert") {
    const input = (Array.isArray(d.values) ? d.values : [d.values]).filter(Boolean) as Row[];
    if (!input.length) throw new DemoError("Nada para inserir");

    const conflictCols =
      d.action === "upsert" ? (d.onConflict ? d.onConflict.split(",").map((c) => c.trim()) : ["id"]) : [];
    const written: Row[] = [];
    // Trabalha numa cópia: se alguma linha falhar, nada é gravado
    const draft = clone(rows);
    const s = load();
    const original = s[d.table];
    s[d.table] = draft;

    try {
      for (const values of input) {
        const existing = conflictCols.length
          ? draft.find((r) => conflictCols.every((c) => values[c] !== undefined && r[c] === values[c]))
          : undefined;

        if (existing) {
          if (d.ignoreDuplicates) continue;
          const next: Row = { ...existing, ...clone(values), id: existing.id };
          if ("updated_at" in existing) next.updated_at = now;
          validate(d.table, next);
          Object.assign(existing, next);
          written.push(existing);
          continue;
        }

        const row: Row = {
          ...(DEFAULTS[d.table]?.() ?? {}),
          id: newId(),
          created_at: now,
          ...(d.table.startsWith("lodging_") ? { updated_at: now } : {}),
          ...clone(values),
        };
        validate(d.table, row);
        draft.push(row);
        written.push(row);
      }
    } catch (e) {
      s[d.table] = original;
      throw e;
    }
    persist();
    return { data: shape(written), count: d.count === "exact" ? written.length : null };
  }

  if (d.action === "update") {
    if (!d.filters?.length) throw new DemoError("UPDATE exige pelo menos um filtro");
    const values = (d.values ?? {}) as Row;
    if (!Object.keys(values).length) throw new DemoError("Nada para atualizar");

    const targets = applyFilters(rows, d.filters);
    const updated = targets.map((r) => {
      const next = { ...r, ...clone(values) };
      if ("updated_at" in r) next.updated_at = now;
      validate(d.table, next);
      return next;
    });
    targets.forEach((r, i) => Object.assign(r, updated[i]));
    persist();
    return { data: shape(targets), count: d.count === "exact" ? targets.length : null };
  }

  if (d.action === "delete") {
    if (!d.filters?.length) throw new DemoError("DELETE exige pelo menos um filtro");
    const targets = applyFilters(rows, d.filters);
    const snapshot = clone(load());
    try {
      removeRows(d.table, targets);
    } catch (e) {
      store = snapshot;
      throw e;
    }
    persist();
    return { data: shape(targets), count: d.count === "exact" ? targets.length : null };
  }

  throw new DemoError(`Ação inválida: ${String(d.action)}`);
}

export async function runDemoQuery(d: QueryDescriptor): Promise<DbResponse<any>> {
  // Pequena latência para os skeletons/loaders aparecerem como no real
  await new Promise((r) => setTimeout(r, 120));
  try {
    const { data, count } = run(d);
    return { data, count, error: null, status: 200 };
  } catch (e) {
    const err = e instanceof DemoError ? e : new DemoError(e instanceof Error ? e.message : "Erro na demonstração", "500", 500);
    return {
      data: null,
      count: null,
      status: err.status,
      error: { message: err.message, code: err.code, details: null, hint: null },
    };
  }
}

/* ------------------------------------------------------------------ */
/* Arquivos (fotos de parceiros/vendedores)                            */
/* ------------------------------------------------------------------ */

function loadFiles(): Record<string, string> {
  if (!canPersist()) return {};
  try {
    return JSON.parse(localStorage.getItem(FILES_KEY) || "{}");
  } catch {
    return {};
  }
}

const memoryFiles: Record<string, string> = {};

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(b);
  });

export const demoFiles = {
  async save(key: string, file: Blob) {
    const url = await blobToDataUrl(file);
    memoryFiles[key] = url;
    const files = { ...loadFiles(), [key]: url };
    try {
      localStorage.setItem(FILES_KEY, JSON.stringify(files));
    } catch {
      // Imagem grande demais para o localStorage: vale só nesta aba
    }
    return url;
  },
  url(key: string): string | null {
    return memoryFiles[key] ?? loadFiles()[key] ?? null;
  },
  remove(keys: string[]) {
    const files = loadFiles();
    keys.forEach((k) => {
      delete files[k];
      delete memoryFiles[k];
    });
    try {
      localStorage.setItem(FILES_KEY, JSON.stringify(files));
    } catch {
      /* ignora */
    }
  },
};
