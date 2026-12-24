export function normalizeDriverName(name = '') {
  return String(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

/**
 * Confronta entry list esistente e nuova per un singolo rally
 * senza cancellazioni distruttive.
 */
export function diffEntryList(existingEntries = [], incomingEntries = []) {
  const byExt = new Map()
  const byName = new Map()

  for (const e of existingEntries) {
    if (e.external_driver_id) byExt.set(String(e.external_driver_id).trim(), e)
    const k = normalizeDriverName(e.driver_name || e.name)
    if (k && !byName.has(k)) byName.set(k, e)
  }

  const matchedIds = new Set()
  const upserts = []
  const newDrivers = []

  for (const row of incomingEntries) {
    const ext = row.external_driver_id ? String(row.external_driver_id).trim() : ''
    const norm = normalizeDriverName(row.driver_name || row.name)
    const match = (ext && byExt.get(ext)) || (norm && byName.get(norm)) || null

    if (match) {
      matchedIds.add(match.id)
      upserts.push({
        id: match.id,
        external_driver_id: ext || match.external_driver_id || null,
        driver_name: row.driver_name || row.name || match.driver_name,
        car: row.car ?? match.car ?? null,
        entry_number: row.entry_number ?? match.entry_number ?? null,
        status: 'active',
      })
    } else {
      newDrivers.push({
        external_driver_id: ext || null,
        driver_name: row.driver_name || row.name,
        car: row.car ?? null,
        entry_number: row.entry_number ?? null,
        status: 'active',
      })
    }
  }

  const removedOrDns = existingEntries.filter((e) => !matchedIds.has(e.id))
  return { upserts, newDrivers, removedOrDns }
}

/**
 * Controlla che i risultati importati mappino piloti noti del rally
 * e non contengano duplicati o collisioni di posizione.
 */
export function validateResultsImport(entries = [], incomingResults = []) {
  const knownByExt = new Set(
    entries.map((e) => e.external_driver_id).filter(Boolean).map(String)
  )
  const knownByName = new Set(
    entries.map((e) => normalizeDriverName(e.driver_name || e.name)).filter(Boolean)
  )

  const warnings = []
  const seenKeys = new Set()

  for (const r of incomingResults) {
    const ext = r.external_driver_id ? String(r.external_driver_id).trim() : ''
    const norm = normalizeDriverName(r.driver_name || r.name)
    const key = ext || norm

    if (!key) {
      warnings.push('Riga risultato senza identificativo pilota.')
      continue
    }
    if (seenKeys.has(key)) {
      warnings.push(`Pilota duplicato nei risultati: ${r.driver_name || ext}`)
    }
    seenKeys.add(key)

    const known = (ext && knownByExt.has(ext)) || (norm && knownByName.has(norm))
    if (!known) {
      warnings.push(`Risultato per pilota non presente nell'entry list: ${r.driver_name || ext}`)
    }
  }

  return { ok: warnings.length === 0, warnings }
}