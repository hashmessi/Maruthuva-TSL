// usage: node train/extract.mjs <in.json {clips:[]}> <out.json {X:[[...]]}>
import { readFileSync, writeFileSync } from 'node:fs';
import { features } from '../js/services/signFeatures.js';

const [inp, outp] = process.argv.slice(2);
if (!inp || !outp) { console.error('usage: extract.mjs <in> <out>'); process.exit(2); }
const { clips } = JSON.parse(readFileSync(inp, 'utf8'));
writeFileSync(outp, JSON.stringify({ X: clips.map((c) => features(c.frames, c.aspect)) }));
