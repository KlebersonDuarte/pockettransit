import { fireEvent, render, screen } from '@testing-library/react-native';
import { type } from '../src/theme/theme';
import { NameText } from '../src/ui/NameText';

const largestIn = async (width: number, name: string) => {
  await render(<NameText style={type.title}>{name}</NameText>);
  await fireEvent(screen.getByText(name), 'layout', {
    nativeEvent: { layout: { width } },
  });
  return screen.getByText(name).props.maxFontSizeMultiplier;
};

it('keeps a long word in one line on a narrow phone', async () => {
  const largest = await largestIn(196, 'Rua dos Goitacazes, 778');
  expect(largest).toBeGreaterThan(1.3);
  expect(largest).toBeLessThan(1.6);
});

it('follows the text of the phone when the words are short', async () => {
  expect(await largestIn(280, 'Rua Bahia, 10')).toBeGreaterThan(2);
});

it('never makes the text smaller than usual', async () => {
  expect(await largestIn(100, 'Expedicionários')).toBe(1);
});
