import { writeFile } from 'node:fs/promises';
import { instrumentCatalog } from './instrument-catalog';

await writeFile(new URL('../docs/instruments.md', import.meta.url), instrumentCatalog());
