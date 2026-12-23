import type { CoreFailure } from '../core/transitCore';

const en = {
  title: 'Walk from Praça da Liberdade',
  hint: 'Touch the map to choose where to go.',
  minutes: 'min',
  approximate:
    'Approximate, because the streets are not in the calculation yet.',
  samePlace: 'You are already there. Touch another point.',
  offline: 'Map and calculation are on this phone. No internet needed.',
  showWalk: 'Show the whole walk',
  tryAgain: 'Try again',
  preparing: 'Preparing the map',
  mapLabel: 'Map of the center of Belo Horizonte',
  walk: (distance: string, minutes: string) =>
    `${distance} on foot, about ${minutes} ${
      minutes === '1' ? 'minute' : 'minutes'
    }`,
  failures: {
    storage_full:
      'There is not enough space for the map. Free some space and try again.',
    core_unavailable:
      'This phone could not start the calculation. Install the app again.',
    unexpected: 'The map could not be opened. Try again.',
  } satisfies Record<CoreFailure, string>,
};

export type Messages = typeof en;

const pt: Messages = {
  title: 'A pé desde a Praça da Liberdade',
  hint: 'Toque no mapa para escolher aonde ir.',
  minutes: 'min',
  approximate: 'Aproximado, porque as ruas ainda não entram no cálculo.',
  samePlace: 'Você já está aí. Toque em outro ponto.',
  offline: 'O mapa e o cálculo estão neste celular. Não precisa de internet.',
  showWalk: 'Ver o trajeto inteiro',
  tryAgain: 'Tentar de novo',
  preparing: 'Preparando o mapa',
  mapLabel: 'Mapa do centro de Belo Horizonte',
  walk: (distance, minutes) =>
    `${distance} a pé, cerca de ${minutes} ${
      minutes === '1' ? 'minuto' : 'minutos'
    }`,
  failures: {
    storage_full: 'Falta espaço para o mapa. Libere espaço e tente de novo.',
    core_unavailable:
      'Este celular não conseguiu iniciar o cálculo. Instale o app de novo.',
    unexpected: 'Não foi possível abrir o mapa. Tente de novo.',
  },
};

export type Language = 'pt' | 'en';

export function languageOf(locale: string): Language {
  return locale.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

export function phoneLanguage(): Language {
  return languageOf(Intl.DateTimeFormat().resolvedOptions().locale);
}

export function messagesFor(language: Language): Messages {
  return language === 'pt' ? pt : en;
}

export function formatDistance(meters: number, language: Language): string {
  const tens = Math.max(10, Math.round(meters / 10) * 10);
  if (tens < 1000) return `${tens} m`;
  const kilometers = (meters / 1000).toFixed(1);
  return `${language === 'pt' ? kilometers.replace('.', ',') : kilometers} km`;
}

export function formatMinutes(seconds: number): string {
  return String(Math.max(1, Math.round(seconds / 60)));
}
