#!/usr/bin/env node
import { tsImport } from 'tsx/esm/api';

await tsImport('./band-zero.ts', import.meta.url);
