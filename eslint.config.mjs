// Same rules the Obsidian plugin review uses (eslint-plugin-obsidianmd).
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  // Build output and Node scripts are not plugin code.
  globalIgnores(['node_modules', 'main.js', 'esbuild.config.mjs', 'scripts', '.visual', 'samples', 'test','vitest.config.ts']),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.*'],
        },
      },
    },
  },
]);
