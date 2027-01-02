export function preferredFirst<T extends {reference:string; translation:string}>(rows:T[], preferred:string) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.reference)
    if (!group) groups.set(row.reference, [row])
    else if (row.translation === preferred) group.unshift(row)
    else group.push(row)
  }
  return [...groups.values()].flat()
}
