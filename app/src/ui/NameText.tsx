import { useState } from 'react';
import type { TextProps } from 'react-native';
import { StyleSheet, Text } from 'react-native';
import { type } from '../theme/theme';

/** The usual width of a letter, compared with its height. */
const LETTER = 0.52;
const WIDE_LETTER = 0.62;

type Props = Omit<TextProps, 'children' | 'onLayout'> & { children: string };

/**
 * The name of a place. It grows with the text of the phone only while its longest word fits in one line.
 * It needs a width that does not depend on the text.
 */
export function NameText({ children, style, ...others }: Props) {
  const [room, setRoom] = useState<number | null>(null);
  const { fontSize = 16, fontFamily } = StyleSheet.flatten(style) ?? {};
  const letter = fontFamily === type.title.fontFamily ? WIDE_LETTER : LETTER;
  const longest = Math.max(...children.split(/\s+/).map(word => word.length));
  const largest = room
    ? Math.max(1, room / (longest * fontSize * letter))
    : undefined;

  return (
    <Text
      {...others}
      maxFontSizeMultiplier={largest}
      onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
      style={style}
    >
      {children}
    </Text>
  );
}
