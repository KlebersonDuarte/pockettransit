import { readdirSync } from 'node:fs';
import { join, parse } from 'node:path';

// The bundler of the phone and the tests choose in a different order.
it('has no two files that the same import could mean', () => {
  const source = join(__dirname, '../src');
  const names = readdirSync(source, { recursive: true, encoding: 'utf8' })
    .map(file => parse(file))
    .filter(({ ext }) => ['.js', '.json', '.ts', '.tsx'].includes(ext))
    .map(({ dir, name }) => join(dir, name));
  const repeated = names.filter((name, index) => names.indexOf(name) < index);
  expect(names.length).toBeGreaterThan(50);
  expect(repeated).toEqual([]);
});
