import { useState } from 'react'

export default function CalendarSyncModal({
  diff,
  onConfirm,
  onCancel,
  busy = false,
}) {
  const [decisions, setDecisions] = useState(() => {
    const initial = {}
    for (const r of diff.missingExisting || []) {
      initial[r.id] = { action: 'postpone', linkIncomingIndex: '' }
    }
    return initial
  })

  const setAction = (id, action) => {
    setDecisions((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), action },
    }))
  }

  const setLinkTarget = (id, indexStr) => {
    setDecisions((prev) => ({
      ...prev,
      [id]: { action: 'link', linkIncomingIndex: indexStr },
    }))
  }

  const handleConfirm = () => {
    const resolutions = []
    const linkedInsertIndices = new Set()

    for (const r of diff.missingExisting || []) {
      const d = decisions[r.id] || { action: 'postpone' }
      if (d.action === 'link' && d.linkIncomingIndex !== '') {
        const idx = Number(d.linkIncomingIndex)
        const target = diff.inserts[idx]
        if (target) {
          linkedInsertIndices.add(idx)
          resolutions.push({
            existing_id: r.id,
            action: 'link',
            new_name: target.name,
            new_external_id: target.external_id,
            new_rally_date: target.rally_date,
          })
          continue
        }
      }
      resolutions.push({
        existing_id: r.id,
        action: d.action === 'link' ? 'keep' : d.action,
      })
    }

    const finalInserts = (diff.inserts || []).filter((_, i) => !linkedInsertIndices.has(i))
    onConfirm({
      updates: diff.updates || [],
      inserts: finalInserts,
      resolutions,
    })
  }

  return (
    <div
      style={{
        border: '2px solid #111827',
        borderRadius: 8,
        padding: 16,
        background: '#fffbeb',
        marginTop: 14,
      }}
    >
      <h4 style={{ marginTop: 0 }}>Verifica aggiornamento calendario</h4>
      <p style={{ fontSize: 13, color: '#374151', marginTop: 0 }}>
        Aggiornamenti sicuri (punti e formazioni preservati): <strong>{diff.updates.length}</strong> •
        Nuovi rally: <strong>{diff.inserts.length}</strong> •
        Da verificare: <strong>{diff.missingExisting.length}</strong>
      </p>

      {diff.unmatchedIncoming?.length > 0 && (
        <div style={{ fontSize: 12, color: '#92400e', marginBottom: 10 }}>
          Nota: {diff.unmatchedIncoming.length} voce/voci segnaposto (TBD/da definire) non verranno
          abbinate automaticamente per nome.
        </div>
      )}

      {diff.missingExisting.map((r) => {
        const d = decisions[r.id] || { action: 'postpone', linkIncomingIndex: '' }
        return (
          <div
            key={r.id}
            style={{
              background: '#fff',
              border: '1px solid #d1d5db',
              borderRadius: 6,
              padding: 10,
              marginBottom: 8,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 8,
              alignItems: 'center',
            }}
          >
            <div>
              <strong>{r.name}</strong>{' '}
              <span style={{ fontSize: 12, color: '#6b7280' }}>
                ({r.rally_date || 'senza data'} • stato attuale: {r.status})
              </span>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={d.action}
                onChange={(e) => setAction(r.id, e.target.value)}
                style={{ padding: 5, fontSize: 12 }}
              >
                <option value="postpone">Segna rinviato (mantieni dati)</option>
                <option value="cancel">Segna annullato (escludi)</option>
                <option value="keep">Mantieni invariato</option>
                <option value="link">Collega / rinomina a nuovo rally…</option>
              </select>

              {d.action === 'link' && (
                <select
                  value={d.linkIncomingIndex}
                  onChange={(e) => setLinkTarget(r.id, e.target.value)}
                  style={{ padding: 5, fontSize: 12 }}
                >
                  <option value="">Scegli rally importato…</option>
                  {(diff.inserts || []).map((ins, i) => (
                    <option key={i} value={i}>
                      {ins.name} ({ins.rally_date || 'no data'})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )
      })}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          type="button"
          disabled={busy}
          onClick={handleConfirm}
          style={{
            padding: '8px 14px',
            background: '#111827',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          {busy ? 'Applicazione...' : 'Conferma e applica'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          style={{ padding: '8px 14px', cursor: 'pointer' }}
        >
          Annulla
        </button>
      </div>
    </div>
  )
}