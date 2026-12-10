/**
 * Modo demonstração: com NEXT_PUBLIC_DEMO_MODE=true o app inteiro roda no
 * navegador com dados fictícios (sem banco, sem R2, sem AUTH_SECRET).
 * Tudo o que o visitante cria/edita fica só no localStorage dele.
 */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export const DEMO_CREDENTIALS = {
  email: "demo@turhost.demo",
  password: "demo1234",
} as const;

export const DEMO_USER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: DEMO_CREDENTIALS.email,
  user_metadata: { name: "Visitante Demo" },
};
