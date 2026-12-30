// Writes the licenses of everything inside the application to app/src/licenses/texts.json.
// Runs with ../../scripts/update-licenses.sh, after the bundle and the Gradle list exist.
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const [sourceMap, gradleList] = process.argv.slice(2);
const extras = JSON.parse(readFileSync('tools/licenses/components.json', 'utf8'));
const shared = name => readFileSync(`licenses/${name}.txt`, 'utf8');
const components = [];
const unknown = [];

function add(name, license, text) {
  if (text) components.push({ name, license, text: text.replaceAll('\r\n', '\n').trim() });
  else unknown.push(`${name} (${license})`);
}

const readableLicense = license => license.replace(/^\(|\)$/g, '').replaceAll('-', ' ');

/** Between licenses to choose from, the shortest one is used. */
function chosen(license) {
  const choices = license.replace(/[()]/g, '').split(/ OR |\//);
  return choices.includes('MIT') && !license.includes(' AND ') ? 'MIT' : license;
}

function licenseFile(folder, license) {
  const files = readdirSync(folder).filter(file => /^(licen[cs]e|copying)/i.test(file));
  const best = files.find(file => license === 'MIT' && /mit/i.test(file));
  const file = best ?? files.find(name => !/apache|unlicense/i.test(name)) ?? files[0];
  return file && join(folder, file);
}

function addJavaScript() {
  const map = JSON.parse(readFileSync(sourceMap, 'utf8'));
  const sources = (map.sections?.map(({ map: part }) => part) ?? [map]).flatMap(part => part.sources);
  const folders = new Set(
    sources
      .map(source => source.match(/(app\/.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1])
      .filter(Boolean)
      .map(folder => folder.slice(folder.lastIndexOf('app/node_modules'))),
  );
  if (!folders.size) throw new Error('No library found in the source map');
  for (const folder of folders) {
    const { name, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    const file = licenseFile(folder, license);
    const fallback = Object.entries(extras.javascript).find(([start]) => name.startsWith(start));
    add(name, license, file ? readFileSync(file, 'utf8') : fallback && shared(fallback[1]));
  }
}

const cargo = (...options) =>
  execFileSync('cargo', [...options, '--locked', '--manifest-path', 'rust/Cargo.toml'], {
    encoding: 'utf8',
    maxBuffer: 1e8,
  });

function addRust() {
  const target = ['--target', 'aarch64-linux-android'];
  const inside = ['-p', 'transit-bindings', '-e', 'normal,no-proc-macro', '--prefix', 'none', '-f', '{p}'];
  const lines = new Set(cargo('tree', ...inside, ...target).split('\n'));
  const used = new Set([...lines].map(line => line.split(' ').slice(0, 2).join(' ')));
  const { packages } = JSON.parse(cargo('metadata', '--format-version', '1'));
  for (const { name, version, license, manifest_path: manifest, repository, source } of packages) {
    if (!source || !used.has(`${name} v${version}`)) continue;
    const wanted = chosen(license);
    const file = licenseFile(dirname(manifest), wanted);
    const fallback = extras.rust[wanted];
    const text = file ? readFileSync(file, 'utf8') : fallback && shared(fallback);
    add(name, wanted, wanted.startsWith('MPL') && text ? `Source code: ${repository}\n\n${text}` : text);
  }
}

function pomLicense(group, name, version) {
  const cache = join(homedir(), '.gradle/caches/modules-2/files-2.1');
  const [file] = globSync(`${cache}/${group}/${name}/${version}/*/*.pom`);
  if (!file) return null;
  const pom = readFileSync(file, 'utf8');
  const license = pom.match(/<license>\s*(?:<[^n][^>]*>[^<]*<[^>]*>\s*)*<name>([^<]+)</)?.[1].trim();
  if (license) return license;
  const parent = pom.match(/<parent>([\s\S]*?)<\/parent>/)?.[1];
  const part = tag => parent?.match(new RegExp(`<${tag}>([^<]+)<`))?.[1].trim();
  return parent ? pomLicense(part('groupId'), part('artifactId'), part('version')) : null;
}

function addAndroid() {
  const lines = readFileSync(gradleList, 'utf8').split('\n');
  const libraries = new Map();
  for (const line of lines) {
    const [, asked, , used] = line.match(/--- ([\w.-]+:[\w.:-]+)( -> ([\w.:-]+))?/) ?? [];
    if (!asked) continue;
    // Gradle changes only the version, or the whole library.
    const [group, name, version] = (used?.includes(':') ? used : asked).split(':');
    libraries.set(`${group}:${name}`, [group, name, used && !used.includes(':') ? used : version]);
  }
  for (const [id, [group, name, version]] of libraries) {
    const known = Object.entries(extras.android).find(([start]) => id.startsWith(start))?.[1];
    const license = known?.license ?? pomLicense(group, name, version);
    const isApache = /apache/i.test(license ?? '');
    add(id, isApache ? 'Apache-2.0' : license, isApache ? shared('Apache-2.0') : known && shared(known.text));
  }
}

function grouped() {
  const groups = new Map();
  for (const { name, license, text } of components) {
    const group = groups.get(text) ?? { license: readableLicense(license), names: new Set(), text };
    group.names.add(name);
    groups.set(text, group);
  }
  const compare = (one, other) => (one.toLowerCase() < other.toLowerCase() ? -1 : 1);
  return [...groups.values()]
    .map(group => ({ ...group, names: [...group.names].sort(compare) }))
    .sort((one, other) => compare(one.names[0], other.names[0]));
}

addJavaScript();
addRust();
addAndroid();
extras.others.forEach(({ name, license, text }) => add(name, license, shared(text)));
if (unknown.length) {
  console.error(`Without a license text:\n${[...new Set(unknown)].sort().join('\n')}`);
  process.exit(1);
}
const groups = grouped();
writeFileSync('app/src/licenses/texts.json', `${JSON.stringify(groups, null, 1)}\n`);
console.log(`${groups.reduce((sum, { names }) => sum + names.length, 0)} components, ${groups.length} texts`);
