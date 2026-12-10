"use client";

import { useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DEMO_MODE } from "@/utils/demo";

/** Selo do modo demonstração + botão para voltar aos dados fictícios originais. */
export function DemoBadge() {
  const [resetting, setResetting] = useState(false);
  if (!DEMO_MODE) return null;

  const reset = async () => {
    setResetting(true);
    const { resetDemoData } = await import("@/services/db/demo/engine");
    resetDemoData();
    window.location.reload();
  };

  return (
    <div className="flex items-center gap-2">
      <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#f8b00e]/15 px-2.5 py-1 text-xs font-medium text-[#b07a00] dark:text-[#f8b00e]">
        <Sparkles className="size-3" />
        Demonstração · dados fictícios
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={reset}
            disabled={resetting}
            aria-label="Restaurar dados da demonstração"
          >
            <RotateCcw className={resetting ? "size-4 animate-spin" : "size-4"} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Restaurar dados da demonstração</TooltipContent>
      </Tooltip>
    </div>
  );
}
