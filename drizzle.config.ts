import { env } from "./src/validators/env"; // Importamos tu validador de Zod
import { defineConfig } from "drizzle-kit";

export default defineConfig({
    // 1. Dónde están tus archivos de esquema
    // Drizzle Kit leerá todos los exports de este archivo
    schema: "./src/db/db_schemas/_index.ts",

    // 2. Dónde quieres que se guarden los archivos .sql de migración
    out: "./drizzle",

    // 3. Dialecto de base de datos
    dialect: "postgresql",

    // 4. Credenciales (usando tu objeto env validado)
    dbCredentials: {
        url: env.DATABASE_URL,
    },

    // 5. Opciones extra de vanguardia
    verbose: true,     // Para ver todo lo que hace en la consola
    strict: true,      // Para que te avise si hay inconsistencias peligrosas
});