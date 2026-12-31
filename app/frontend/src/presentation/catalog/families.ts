import type { Catalog, CatalogSong, Edition } from '../../transport/catalog'

// Сохраняем идентификатор исходной записи даже для уже подготовленной копии Agape.
export function unified(local:CatalogSong[], remote:CatalogSong[], groups:Catalog['groups']) {
  const copies = new Map(local.filter(s => s.imported).map(s => [s.id,s]))
  const rows = new Map<string,CatalogSong>()
  for (const song of local) if (!song.imported) rows.set('l:'+song.id, song)
  for (const song of remote) {
    const copy = song.presentation && copies.get(song.presentation)
    rows.set('a:'+song.id, copy ? {...copy, changed:song.changed} : song)
  }
  for (const group of groups ?? []) {
    if (group.length < 2 || !group.every(entry => rows.has(entry.key))) continue
    const editions:Edition[] = group.map(({key,label}) => ({song:rows.get(key)!, label}))
    const first = editions[0].song
    rows.set(group[0].key, {...first, editions})
    for (const entry of group.slice(1)) rows.delete(entry.key)
  }
  // Разные разбиения либо стили сохраняют отдельные карточки. Исходники остаются в библиотеке.
  const seen = new Set<string>()
  return Array.from(rows.values()).filter(song=>{
    if (song.editions || !song.layout_key) return true
    const key=JSON.stringify([song.title,song.layout_key])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
