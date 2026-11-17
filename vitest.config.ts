import { defineConfig } from 'vitest/config';
// Plazos holgados: en una máquina cargada (sharp, argon2) los 5 s por defecto dan falsos fallos.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30000, hookTimeout: 30000 } });
