import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const STYLES_PATH = path.join(ROOT, 'src', 'renderer', 'styles.css');
const COMPONENTS_DIR = path.join(ROOT, 'src', 'renderer', 'components');

function extractAlign(openTag: string): 'right' | 'center' | 'left' {
  if (/\btext-right\b/.test(openTag)) return 'right';
  if (/\btext-center\b/.test(openTag)) return 'center';
  return 'left';
}

describe('macOS Design System Table Alignment Guard Rules', () => {
  it('ensures CSS specificity allows th.text-right and th.text-center to override default .data-table th', () => {
    const css = fs.readFileSync(STYLES_PATH, 'utf-8');
    expect(css).toMatch(/\.data-table\s+th\.text-right[\s\S]*?text-align:\s*right;/);
    expect(css).toMatch(/\.data-table\s+th\.text-center[\s\S]*?text-align:\s*center;/);
  });

  it('enforces 1-to-1 column count and alignment parity between <th> and <td> in every .data-table', () => {
    const files = fs
      .readdirSync(COMPONENTS_DIR)
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => path.join(COMPONENTS_DIR, f));

    let checkedTables = 0;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const tables = Array.from(
        content.matchAll(/<table[^>]*className="[^"]*data-table[^"]*"[^>]*>([\s\S]*?)<\/table>/g),
      );
      for (const tableMatch of tables) {
        checkedTables++;
        const tableHtml = tableMatch[1];
        const thead = tableHtml.match(/<thead[^>]*>([\s\S]*?)<\/thead>/)?.[1] ?? '';
        const tbody = tableHtml.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/)?.[1] ?? '';

        const thTags = Array.from(thead.matchAll(/<th\b[^>]*>/g)).map((m) => m[0]);
        const tdTags = Array.from(tbody.matchAll(/<td\b[^>]*>/g)).map((m) => m[0]);

        const label = path.basename(filePath);
        expect(thTags.length, `${label}: <th> count should be > 0`).toBeGreaterThan(0);
        expect(tdTags.length, `${label}: <th> count must match <td> count`).toBe(thTags.length);

        thTags.forEach((thTag, idx) => {
          const thAlign = extractAlign(thTag);
          const tdAlign = extractAlign(tdTags[idx]);
          expect(
            tdAlign,
            `${label} column #${idx + 1}: <th> (${thAlign}) must match <td> (${tdAlign})`,
          ).toBe(thAlign);
        });
      }
    }

    expect(checkedTables).toBeGreaterThanOrEqual(4);
  });
});
