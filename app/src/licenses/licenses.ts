export type LicenseGroup = { license: string; names: string[]; text: string };

const SHOWN_NAMES = 3;

let groups: LicenseGroup[] | null = null;

/** The texts are long, so they are only read by who opens the screen. */
export function readLicenses(): LicenseGroup[] {
  groups ??= require('./licenses.json') as LicenseGroup[];
  return groups;
}

export function firstNames(names: string[]) {
  return {
    shown: names.slice(0, SHOWN_NAMES).join(', '),
    others: Math.max(0, names.length - SHOWN_NAMES),
  };
}

/** Text of a file cut at 80 columns, joined again to fit the screen. */
export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map(paragraph =>
      paragraph
        .split('\n')
        .map(line => line.trim())
        .join(' ')
        .trim(),
    )
    .filter(paragraph => /[\p{L}\d]/u.test(paragraph));
}
