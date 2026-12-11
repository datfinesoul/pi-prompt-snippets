import { renderPreviews } from './preview-host.mjs';

const args = process.argv.slice(2);
let width = 88;
let rows = 24;
let valid = args.length % 2 === 0;
const seen = new Set();
for (let index = 0; index < args.length; index += 2) {
  const key = args[index];
  const value = Number(args[index + 1]);
  if (!['--width', '--rows'].includes(key) || seen.has(key) || !Number.isInteger(value)) valid = false;
  seen.add(key);
  if (key === '--width') width = value;
  if (key === '--rows') rows = value;
}
if (!valid || width < 20 || width > 240 || rows < 12 || rows > 80) {
  console.error('Usage: npm run preview -- [--width 20..240] [--rows 12..80]');
  process.exitCode = 1;
} else {
  try {
    const samples = await renderPreviews(width, rows);
    console.log(samples.map(({ label, lines }) => `${label}\n${lines.join('\n')}\n`).join('\n'));
  } catch (error) {
    console.error(`Cannot generate previews: ${error.message}`);
    process.exitCode = 1;
  }
}
