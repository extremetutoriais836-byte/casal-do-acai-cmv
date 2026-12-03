import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * O alias "@/" é o mesmo do tsconfig; o Vitest não lê `paths` de lá, então
 * precisa ser repetido aqui ou os testes não acham os módulos.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**"],
  },
});
