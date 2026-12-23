import { readFileSync } from 'fs';
import { join } from 'path';

export type Contract<Answer> = { question: object; answer: Answer };

/** The example files that the Rust tests also check. */
export function contract<Answer>(name: string): Contract<Answer> {
  const path = join(__dirname, '../../contracts', `${name}.json`);
  return JSON.parse(readFileSync(path, 'utf8'));
}
