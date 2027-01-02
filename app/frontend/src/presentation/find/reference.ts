// «Ин 3:16», «Пс 22» или «1 Кор 13:4-7». Сервер узнаёт адрес так же, см. ADDRESS в backend/manual_search.py.
export function looksLikeReference(query: string) {
  return /\p{L}\.?\s*\d+(?:(?:\s*[:.,]\s*|\s+)\d+(?:\s*[-–—]\s*\d+)?)?$/u.test(query.trim())
}
