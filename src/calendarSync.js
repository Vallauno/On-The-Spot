export function normalizeRallyName(name = '') {
  return String(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(rally|rallye|season|round|\d{4})\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function isPlaceholderName(name = '') {
  const n = normalizeRallyName(name)
  return !n || ['tbd', 'tba', 'to be announced', 'da definire', 'da assegnare'].includes(n)
}

/**
 * Calcola il piano di sincronizzazione per una specifica (championshipId, seasonYear)
 * senza mai toccare rally di altre stagioni.
 */
export function buildCalendarDiff(existingRallies = [], incomingItems = [], seasonYear) {
  const seasonExisting = existingRallies.filter(
    (r) => Number(r.season_year) === Number(seasonYear)
  )

  const matchedExistingIds = new Set()
  const updates = []
  const inserts = []
  const unmatchedIncoming = []

  const byExternalId = new Map()
  const byNormName = new Map()

  for (const r of seasonExisting) {
    if (r.external_id) byExternalId.set(String(r.external_id).trim(), r)
    const key = normalizeRallyName(r.name)
    if (key && !byNormName.has(key)) byNormName.set(key, r)
  }

  for (const raw of incomingItems) {
    const extId = raw.external_id ? String(raw.external_id).trim() : ''
    const name = String(raw.name || '').trim()
    const norm = normalizeRallyName(name)

    let match = null
    let matchReason = null

    if (extId && byExternalId.has(extId)) {
      match = byExternalId.get(extId)
      matchReason = 'external_id'
    } else if (norm && !isPlaceholderName(name) && byNormName.has(norm)) {
      match = byNormName.get(norm)
      matchReason = 'name'
    }

    if (match && !matchedExistingIds.has(match.id)) {
      matchedExistingIds.add(match.id)
      updates.push({
        id: match.id,
        existingName: match.name,
        name: name || match.name,
        external_id: extId || match.external_id || null,
        rally_date: raw.rally_date || match.rally_date || null,
        lock_at: raw.lock_at || match.lock_at || null,
        status: raw.status || match.status || 'scheduled',
        preserve_lock: match.status === 'completed',
        matchReason,
      })
    } else if (isPlaceholderName(name)) {
      unmatchedIncoming.push({
        external_id: extId || null,
        name: name || 'TBD',
        rally_date: raw.rally_date || null,
        lock_at: raw.lock_at || null,
        status: raw.status || 'scheduled',
      })
    } else {
      inserts.push({
        external_id: extId || null,
        name,
        rally_date: raw.rally_date || null,
        lock_at: raw.lock_at || null,
        status: raw.status || 'scheduled',
      })
    }
  }

  // Rally della stagione presenti in DB ma assenti nel nuovo import -> conflitto da confermare
  const missingExisting = seasonExisting.filter((r) => !matchedExistingIds.has(r.id))

  return {
    updates,
    inserts,
    missingExisting,
    unmatchedIncoming,
  }
}