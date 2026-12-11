/**
 * Parser da sintaxe de select/filtros do PostgREST, compartilhado entre a
 * API /api/db (servidor) e o banco simulado do modo demonstração (navegador).
 */

export type SelectItem =
  | { type: "star" }
  | { type: "column"; name: string; alias?: string }
  | { type: "embed"; rel: string; alias?: string; hint?: string; items: SelectItem[] };

export function splitTopLevel(input: string, sep = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = "";
  for (const ch of input) {
    if (ch === '"') quoted = !quoted;
    if (!quoted) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === sep && depth === 0) {
        parts.push(cur);
        cur = "";
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** "*, operators(name), itens:reservation_items(*)" */
export function parseSelect(select: string): SelectItem[] {
  const clean = select.replace(/\s+/g, "");
  if (!clean) return [{ type: "star" }];

  return splitTopLevel(clean).map<SelectItem>((part) => {
    const open = part.indexOf("(");
    if (open > 0 && part.endsWith(")")) {
      let head = part.slice(0, open);
      const inner = part.slice(open + 1, -1);
      let alias: string | undefined;
      if (head.includes(":")) [alias, head] = head.split(":");
      // remove modificador !inner/!left e captura dica de FK
      const [rel, ...mods] = head.split("!");
      const hint = mods.find((m) => m !== "inner" && m !== "left");
      return { type: "embed", rel, alias, hint, items: parseSelect(inner) };
    }
    if (part === "*") return { type: "star" };
    let name = part.split("::")[0];
    let alias: string | undefined;
    if (name.includes(":")) [alias, name] = name.split(":");
    return { type: "column", name, alias };
  });
}
