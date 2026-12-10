"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { DEMO_CREDENTIALS, DEMO_MODE } from "@/utils/demo";
import { routes } from "@/utils/constants/routes/routes";

/** Link direto para a demonstração: entra sem formulário e abre o painel. */
export default function DemoEntry() {
  const router = useRouter();
  const { onLogin } = useAuth();

  useEffect(() => {
    if (!DEMO_MODE) {
      router.replace(routes.public.auth.login);
      return;
    }
    onLogin({ ...DEMO_CREDENTIALS }).then(() => router.replace("/dashboard"));
  }, [onLogin, router]);

  return (
    <div className="flex min-h-screen items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      Preparando a demonstração...
    </div>
  );
}
