import type { DbError } from "./types";
import { DEMO_MODE } from "@/utils/demo";

const demoFiles = () => import("./demo/engine").then((m) => m.demoFiles);
/** Data URLs dos uploads da demo, para getPublicUrl (síncrono) */
const demoUrlCache = new Map<string, string>();

/**
 * Arquivos no Cloudflare R2. Cada "bucket" vira um prefixo dentro de um
 * único bucket R2: vouchers/partners/foto.png
 */
const publicBase = () => {
  const configured = process.env.NEXT_PUBLIC_STORAGE_PUBLIC_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  // Sem domínio público configurado, os arquivos são servidos pela própria app
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/api/storage/file`;
};

const encodePath = (p: string) =>
  p.split("/").map(encodeURIComponent).join("/");

function bucket(name: string) {
  return {
    async upload(
      path: string,
      file: Blob,
      opts?: { upsert?: boolean; contentType?: string }
    ): Promise<{ data: { path: string } | null; error: DbError | null }> {
      if (DEMO_MODE) {
        const key = `${name}/${path}`;
        demoUrlCache.set(key, await (await demoFiles()).save(key, file));
        return { data: { path }, error: null };
      }
      const form = new FormData();
      form.append("bucket", name);
      form.append("path", path);
      form.append("upsert", String(!!opts?.upsert));
      if (opts?.contentType) form.append("contentType", opts.contentType);
      form.append("file", file);

      const res = await fetch("/api/storage/upload", {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { data: null, error: body.error ?? { message: "Falha no upload" } };
      }
      return { data: { path }, error: null };
    },

    getPublicUrl(path: string) {
      if (DEMO_MODE) {
        const key = `${name}/${path}`;
        const raw = typeof window !== "undefined" ? localStorage.getItem("turhost_demo_files_v1") : null;
        const stored = demoUrlCache.get(key) ?? (raw ? JSON.parse(raw)[key] : undefined);
        return { data: { publicUrl: stored ?? "/default_avatar.svg" } };
      }
      return { data: { publicUrl: `${publicBase()}/${name}/${encodePath(path)}` } };
    },

    async download(path: string): Promise<{ data: Blob | null; error: DbError | null }> {
      if (DEMO_MODE) {
        const url = (await demoFiles()).url(`${name}/${path}`);
        if (!url) return { data: null, error: { message: "Arquivo não encontrado (404)" } };
        return { data: await (await fetch(url)).blob(), error: null };
      }
      const res = await fetch(`/api/storage/file/${name}/${encodePath(path)}`, {
        credentials: "same-origin",
      });
      if (!res.ok) {
        return { data: null, error: { message: `Arquivo não encontrado (${res.status})` } };
      }
      return { data: await res.blob(), error: null };
    },

    async remove(paths: string[]): Promise<{ data: null; error: DbError | null }> {
      if (DEMO_MODE) {
        (await demoFiles()).remove(paths.map((p) => `${name}/${p}`));
        return { data: null, error: null };
      }
      const res = await fetch("/api/storage/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ bucket: name, paths }),
      });
      const body = await res.json().catch(() => ({}));
      return { data: null, error: res.ok ? null : body.error ?? { message: "Falha ao remover" } };
    },
  };
}

export const storage = { from: bucket };
