import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

export default function StandingsBoard({ championshipId, championshipName }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!championshipId) return
    let active = true

    async function loadStandings() {
      setLoading(true)
      setError(null)

      // 1. Recupera i rally del campionato
      const { data: rallies, error: rErr } = await supabase
        .from('rallies')
        .select('id')
        .eq('championship_id', championshipId)

      if (!active) return
      if (rErr) {
        setError(rErr.message)
        setLoading(false)
        return
      }

      const rallyIds = (rallies || []).map((r) => r.id)
      if (rallyIds.length === 0) {
        setRows([])
        setLoading(false)
        return
      }

      // 2. Recupera i punteggi per quei rally
      const { data: scores, error: sErr } = await supabase
        .from('user_rally_scores')
        .select('user_id, rally_id, total_points')
        .in('rally_id', rallyIds)

      if (!active) return
      if (sErr) {
        setError(sErr.message)
        setLoading(false)
        return
      }

      const totalsByUser = new Map()
      for (const s of scores || []) {
        totalsByUser.set(s.user_id, (totalsByUser.get(s.user_id) || 0) + (s.total_points || 0))
      }

      const userIds = [...totalsByUser.keys()]
      if (userIds.length === 0) {
        setRows([])
        setLoading(false)
        return
      }

      // 3. Recupera gli alias (se RLS limita profiles al solo utente loggato, usa fallback)
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, alias')
        .in('id', userIds)

      const aliasMap = new Map((profiles || []).map((p) => [p.id, p.alias]))

      const leaderboard = userIds
        .map((uid) => ({
          userId: uid,
          alias: aliasMap.get(uid) || `Giocatore ${uid.slice(0, 6)}`,
          points: totalsByUser.get(uid) || 0,
        }))
        .sort((a, b) => b.points - a.points)

      setRows(leaderboard)
      setLoading(false)
    }

    loadStandings()
    return () => {
      active = false
    }
  }, [championshipId])

  return (
    <section style={{ marginTop: 20, border: '1px solid #e5e7eb', borderRadius: 8, padding: 16 }}>
      <h3 style={{ marginTop: 0 }}>Classifica — {championshipName}</h3>

      {error && <p style={{ color: '#991b1b' }}>Errore: {error}</p>}

      {loading ? (
        <p style={{ color: '#6b7280' }}>Caricamento classifica...</p>
      ) : rows.length === 0 ? (
        <p style={{ color: '#6b7280' }}>
          Nessun punteggio registrato ancora per questo campionato.
        </p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #e5e7eb', textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>#</th>
              <th style={{ padding: '8px 6px' }}>Giocatore</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Punti</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.userId} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={{ padding: '8px 6px', fontWeight: 600 }}>{idx + 1}</td>
                <td style={{ padding: '8px 6px' }}>{r.alias}</td>
                <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700 }}>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}