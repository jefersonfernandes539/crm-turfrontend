// Sobe o app em modo demonstração (sem banco/R2), em qualquer SO:
//   npm run dev:demo
import { spawn } from "node:child_process";

const child = spawn("npx", ["next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, NEXT_PUBLIC_DEMO_MODE: "true" },
});
child.on("exit", (code) => process.exit(code ?? 0));
