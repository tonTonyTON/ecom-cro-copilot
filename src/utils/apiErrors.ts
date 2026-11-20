import type { AuditLanguage } from '../types/audit.ts';

const MESSAGES: Record<'tooLarge' | 'rateLimited' | 'network', Record<AuditLanguage, string>> = {
  tooLarge: {
    pl: 'Pliki są zbyt duże. Dołącz maksymalnie 2 zrzuty ekranu (do 4 MB każdy) lub zmniejsz ich rozmiar i spróbuj ponownie.',
    uk: 'Файли завеликі. Додайте щонайбільше 2 скриншоти (до 4 МБ кожен) або зменште їхній розмір і спробуйте ще раз.',
    en: 'The files are too large. Attach at most 2 screenshots (up to 4 MB each) or reduce their size and try again.',
  },
  rateLimited: {
    pl: 'Przekroczono limit zapytań. Odczekaj kilka minut i spróbuj ponownie.',
    uk: 'Перевищено ліміт запитів. Зачекайте кілька хвилин і спробуйте ще раз.',
    en: 'Request limit exceeded. Please wait a few minutes and try again.',
  },
  network: {
    pl: 'Błąd sieci — nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.',
    uk: 'Помилка мережі — не вдалося з’єднатися із сервером. Перевірте з’єднання та спробуйте ще раз.',
    en: 'Network error — could not reach the server. Check your connection and try again.',
  },
};

/** Localized message for HTTP statuses the UI must explain itself; otherwise the server's message. */
export function describeHttpError(
  status: number,
  language: AuditLanguage,
  serverMessage?: string,
): string {
  if (status === 413) return MESSAGES.tooLarge[language];
  if (status === 429) return MESSAGES.rateLimited[language];
  return serverMessage || `HTTP ${status}`;
}

export function describeNetworkError(language: AuditLanguage): string {
  return MESSAGES.network[language];
}

/** Reads a JSON body without throwing — proxies may answer 413/429/5xx with HTML or plain text. */
export async function readJsonSafe<T>(response: Response): Promise<Partial<T>> {
  try {
    return (await response.json()) as Partial<T>;
  } catch {
    return {};
  }
}
