import { fireEvent, screen } from '@testing-library/react-native';
import {
  firstNames,
  paragraphsOf,
  readLicenses,
} from '../src/licenses/licenses';
import { preparePhone, start } from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

beforeEach(preparePhone);
afterEach(() => jest.useRealTimers());

it('has a text for everything inside the app', () => {
  const names = readLicenses().flatMap(group => group.names);
  expect(new Set(names).size).toBe(names.length);
  expect(readLicenses().every(({ text }) => text.length > 500)).toBe(true);
  expect(names).toEqual(
    expect.arrayContaining([
      'Anybody',
      'com.squareup.okhttp3:okhttp',
      'ed25519-dalek',
      'HarfBuzz',
      'libffi',
      'libjpeg-turbo',
      'net.java.dev.jna:jna',
      'org.maplibre.gl:android-sdk-opengl',
      'phoenix',
      'react-native',
      'Rust standard library',
      'uniffi_core',
    ]),
  );
});

it('joins the lines that were cut in the file', () => {
  expect(paragraphsOf('  One\n  text.\n\n\n=====\n\n2. Other\n')).toEqual([
    'One text.',
    '2. Other',
  ]);
});

it('shortens a long list of names', () => {
  expect(firstNames(['a', 'b'])).toEqual({ shown: 'a, b', others: 0 });
  expect(firstNames(['a', 'b', 'c', 'd', 'e'])).toEqual({
    shown: 'a, b, c',
    others: 2,
  });
});

it('opens the licenses and goes back', async () => {
  await start();
  await fireEvent.press(screen.getByLabelText('About the app and the data'));
  await fireEvent.press(screen.getByText('See the licenses'));
  const [{ names, license, text }] = readLicenses();
  const { shown, others } = firstNames(names);
  const title = others ? `${shown} and ${others} more` : shown;
  await fireEvent.press(screen.getByText(title));
  expect(screen.getByRole('header', { name: license })).toBeOnTheScreen();
  expect(screen.getByText(paragraphsOf(text)[0])).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Back'));
  expect(screen.getByRole('header', { name: 'Licenses' })).toBeOnTheScreen();
});
