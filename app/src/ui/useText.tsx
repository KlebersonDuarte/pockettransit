import type { ReactNode } from 'react';
import { createContext, useContext, useMemo, useState } from 'react';
import type { Language, Messages } from '../text/messages';
import { messagesFor, phoneLanguage } from '../text/messages';

type Text = { language: Language; messages: Messages };

const TextContext = createContext<Text>({
  language: 'en',
  messages: messagesFor('en'),
});

export function TextProvider({ children }: { children: ReactNode }) {
  const [language] = useState(phoneLanguage);
  const value = useMemo(
    () => ({ language, messages: messagesFor(language) }),
    [language],
  );
  return <TextContext.Provider value={value}>{children}</TextContext.Provider>;
}

export const useText = () => useContext(TextContext);
