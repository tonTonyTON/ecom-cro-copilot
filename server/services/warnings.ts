import type { AuditLanguage } from '../../src/types/audit.ts';

export type WarningCode =
  | 'grounding_quota_fallback'
  | 'metadata_blocked'
  | 'metadata_unavailable'
  | 'jsonld_parse_failed'
  | 'dns_unresolved'
  | 'no_grounding_sources'
  | 'pillar_count_normalized'
  | 'items_count_low'
  | 'model_retry_used'
  | 'model_fallback_used';

export interface AuditWarning {
  code: WarningCode;
  /** Optional detail interpolated into the message (e.g. HTTP status). */
  detail?: string;
}

const MESSAGES: Record<WarningCode, Record<AuditLanguage, string>> = {
  grounding_quota_fallback: {
    pl: 'Limit Google Search Grounding został wyczerpany — audyt oparto na metadanych strony i slugu URL, bez wyszukiwania na żywo.',
    uk: 'Ліміт Google Search Grounding вичерпано — аудит базується на метаданих сторінки та slug URL, без живого пошуку.',
    en: 'Google Search grounding quota was reached — the audit relies on page metadata and URL slug, without live search.',
  },
  metadata_blocked: {
    pl: 'Strona zablokowała pobranie HTML (ochrona anty-botowa lub błąd HTTP) — sygnały PL/EU nie zostały zweryfikowane w kodzie strony.',
    uk: 'Сторінка заблокувала завантаження HTML (антибот-захист або помилка HTTP) — сигнали PL/EU не перевірено в коді сторінки.',
    en: 'The page blocked the HTML fetch (anti-bot protection or HTTP error) — PL/EU signals were not verified in page code.',
  },
  metadata_unavailable: {
    pl: 'Nie udało się pobrać metadanych strony (timeout lub błąd sieci) — analiza opiera się na pozostałych źródłach.',
    uk: 'Не вдалося отримати метадані сторінки (тайм-аут або помилка мережі) — аналіз спирається на інші джерела.',
    en: 'Page metadata could not be fetched (timeout or network error) — analysis relies on the remaining sources.',
  },
  jsonld_parse_failed: {
    pl: 'Część danych strukturalnych JSON-LD jest niepoprawna i została pominięta.',
    uk: 'Частину структурованих даних JSON-LD пошкоджено, її пропущено.',
    en: 'Some JSON-LD structured data was malformed and was skipped.',
  },
  dns_unresolved: {
    pl: 'Nie udało się zweryfikować adresu DNS domeny przed pobraniem strony.',
    uk: 'Не вдалося перевірити DNS-адресу домену перед завантаженням сторінки.',
    en: 'The domain’s DNS could not be verified before fetching the page.',
  },
  no_grounding_sources: {
    pl: 'Brak źródeł z wyszukiwania na żywo — wnioski nie zostały potwierdzone zewnętrznie.',
    uk: 'Немає джерел із живого пошуку — висновки не підтверджено зовнішньо.',
    en: 'No live-search sources were returned — findings are not externally confirmed.',
  },
  pillar_count_normalized: {
    pl: 'Model zwrócił nieprawidłową liczbę filarów — wynik został znormalizowany (część filarów może być pominięta).',
    uk: 'Модель повернула неправильну кількість критеріїв — результат нормалізовано (частину може бути пропущено).',
    en: 'The model returned an unexpected number of pillars — the result was normalized (some pillars may be missing).',
  },
  items_count_low: {
    pl: 'Model zwrócił mniej punktów tarcia lub quick wins niż oczekiwano.',
    uk: 'Модель повернула менше точок тертя або quick wins, ніж очікувалося.',
    en: 'The model returned fewer friction points or quick wins than expected.',
  },
  model_retry_used: {
    pl: 'Pierwsza odpowiedź modelu nie przeszła walidacji schematu — użyto jednego ponownego wywołania.',
    uk: 'Перша відповідь моделі не пройшла валідацію схеми — виконано один повторний виклик.',
    en: 'The first model response failed schema validation — one retry was used.',
  },
  model_fallback_used: {
    pl: 'Główny model AI był niedostępny lub przeciążony — analizę wykonał model zapasowy.',
    uk: 'Основна модель ШІ була недоступна або перевантажена — аналіз виконала резервна модель.',
    en: 'The primary AI model was unavailable or overloaded — the analysis was performed by a backup model.',
  },
};

export function renderWarning(warning: AuditWarning, language: AuditLanguage): string {
  const base = MESSAGES[warning.code][language];
  return warning.detail ? `${base} (${warning.detail})` : base;
}
