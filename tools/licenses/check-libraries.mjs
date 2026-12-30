// Every native library of an APK needs a known content, with its licenses inside the application.
import { globSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = path => JSON.parse(readFileSync(join(here, path), 'utf8'));
const contents = read('libraries.json');
const shown = new Set(read('../../app/src/licenses/texts.json').flatMap(({ names }) => names));

const libraries = new Set(globSync(`${process.argv[2]}/**/*.so`).map(file => basename(file)));
const problems = [...libraries].flatMap(library => {
  if (!contents[library]) return [`${library} has unknown contents: add it to tools/licenses/libraries.json`];
  return contents[library].filter(name => !shown.has(name)).map(name => `${library}: no license of ${name}`);
});
if (!libraries.size) problems.push('No native library found');
problems.forEach(problem => console.error(problem));
process.exit(problems.length ? 1 : 0);
