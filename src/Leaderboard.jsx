import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'

export default function Leaderboard({ championships = [], currentUserId = null }) {
  const [championshipId, setChampionshipId] = useState(championships[0]?.id || 'wrc')
  const [view, setView] = useState('overall') // 'overall' | 'rally'
  const [rallies, setRallies] = useState([])
  const [selectedRallyId, setSelectedRallyId] = useState('')
  const [scores, setScores] = useState([])
  const [profiles, setProfiles] = useState({})
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState(null)

  const currentChamp = championships.find((c) => c.id === championshipId)
  const seasonYear = Number(currentChamp?.season_year || new Date().getFullYear())
  const dropWorstCount = Number(currentChamp?.drop_worst_count || 0)

  useEffect(() => {
    let active = true

    async function load() {
      setLoading(true)
      setErr(null)

      // 1. Rally completati del campionato E della stagione corrente
      const { data: rallyData, error: rallyErr } = await supabase
        .from('rallies')
        .select('id, name, rally_date, season_year, status')
        .eq('championship_id', championshipId)
        .eq('season_year', seasonYear)
        .eq('status', 'completed')
        .order('rally_date', { ascending: false, nullsFirst: false })

      if (rallyErr) {
        if (active) setErr(rallyErr.message)
        setLoading(false)
        return
      }

      const rallyList = rallyData || []
      if (active) {
        setRallies(rallyList)
        setSelectedRallyId((prev) =>
          rallyList.some((r) => r.id === prev) ? prev : rallyList[0]?.id || ''
        )
      }

      if (rallyList.length === 0) {
        if (active) {
          setScores([])
          setLoading(false)
        }
        return
      }

      // 2. Punteggi solo dei rally di quella stagione
      const rallyIds = rallyList.map((r) => r.id)
      const { data: scoreData, error: scoreErr } = await supabase
        .from('user_rally_scores')
        .select('rally_id, user_id, total_points, breakdown')
        .in('rally_id', rallyIds)

      if (scoreErr) {
        if (active) setErr(scoreErr.message)
        setLoading(false)
        return
      }

      const rows = scoreData || []
      if (active) setScores(rows)

      // 3. Alias giocatori da profiles
      const userIds = [...new Set(rows.map((r) => r.user_id))]
      if (userIds.length > 0) {
        const { data: profData } = await supabase
          .from('profiles')
          .select('id, alias, email')
          .in('id', userIds)

        if (active && profData) {
          const map = {}
          for (const p of profData) {
            map[p.id] = p.alias || p.email || p.id.slice(0, 8)
          }
          setProfiles(map)
        }
      }

      if (active) setLoading(false)
    }

    load()
    return () => {
      active = false
    }
  }, [championshipId, seasonYear])

  const getPlayerName = (userId) => profiles[userId] || `${userId.slice(0, 8)}…`

  const overallRows = useMemo(() => {
    const byUser = new Map()
    for (const s of scores) {
      const list = byUser.get(s.user_id) || []
      list.push(Number(s.total_points || 0))
      byUser.set(s.user_id, list)
    }

    const rows = []
    for (const [user_id, ptsList] of byUser.entries()) {
      const sorted = [...ptsList].sort((a, b) => a - b)
      const canDrop = dropWorstCount > 0 && sorted.length > dropWorstCount
      const dropped = canDrop ? sorted.slice(0, dropWorstCount) : []
      const kept = canDrop ? sorted.slice(dropWorstCount) : sorted
      const total = kept.reduce((acc, v) => acc + v, 0)
      const rawTotal = sorted.reduce((acc, v) => acc + v, 0)
      rows.push({
        user_id,
        total,
        rawTotal,
        droppedCount: dropped.length,
        rallies: sorted.length,
      })
    }

    return rows.sort((a, b) => b.total - a.total)
  }, [scores, dropWorstCount])

  const rallyRows = useMemo(() => {
    return scores
      .filter((s) => s.rally_id === selectedRallyId)
      .sort((a, b) => Number(b.total_points || 0) - Number(a.total_points || 0))
  }, [scores, selectedRallyId])

  const tabStyle = (active) => ({
    padding: '6px 12px',
    borderRadius: 6,
    border: active ? '2px solid #111827' : '1px solid #d1d5db',
    background: active ? '#111827' : '#fff',
    color: active ? '#fff' : '#111827',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: 13,
  })

  return (
    <section
      style={{
        marginTop: 24,
        border: '1px solid #e5e7eb',
        borderRadius: 8,
        padding: 16,
        background: '#fff',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <h3 style={{ margin: 0 }}>Classifica — Stagione {seasonYear}</h3>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={championshipId}
            onChange={(e) => setChampionshipId(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
          >
            {championships.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.season_year})
              </option>
            ))}
          </select>

          <button type="button" onClick={() => setView('overall')} style={tabStyle(view === 'overall')}>
            Generale
          </button>
          <button type="button" onClick={() => setView('rally')} style={tabStyle(view === 'rally')}>
            Per Rally
          </button>
        </div>
      </div>

      {view === 'rally' && rallies.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <select
            value={selectedRallyId}
            onChange={(e) => setSelectedRallyId(e.target.value)}
            style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }}
          >
            {rallies.map((r) => (
              <option key={r.id} value={r.id}>
                {r.rally_date ? `${r.rally_date} — ` : ''}
                {r.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {err && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: 8, borderRadius: 6 }}>
          Errore: {err}
        </div>
      )}

      {loading ? (
        <p style={{ color: '#6b7280', fontSize: 14 }}>Caricamento classifica...</p>
      ) : view === 'overall' ? (
        overallRows.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: 14 }}>
            Nessun rally completato per {currentChamp?.name || championshipId} {seasonYear}.
          </p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>
                <th style={{ padding: '8px 6px' }}>Pos</th>
                <th style={{ padding: '8px 6px' }}>Giocatore</th>
                <th style={{ padding: '8px 6px', textAlign: 'center' }}>Gare</th>
                <th style={{ padding: '8px 6px', textAlign: 'right' }}>Punti</th>
              </tr>
            </thead>
            <tbody>
              {overallRows.map((row, i) => {
                const isMe = currentUserId && row.user_id === currentUserId
                return (
                  <tr
                    key={row.user_id}
                    style={{
                      borderBottom: '1px solid #f3f4f6',
                      background: isMe ? '#eff6ff' : 'transparent',
                      fontWeight: isMe ? 600 : 400,
                    }}
                  >
                    <td style={{ padding: '8px 6px' }}>{i + 1}°</td>
                    <td style={{ padding: '8px 6px' }}>
                      {getPlayerName(row.user_id)} {isMe ? '(tu)' : ''}
                    </td>
                    <td style={{ padding: '8px 6px', textAlign: 'center' }}>{row.rallies}</td>
                    <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700 }}>
                      {row.total}
                      {row.droppedCount > 0 && (
                        <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 400, marginLeft: 6 }}>
                          ({row.rawTotal} − scarti)
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )
      ) : rallyRows.length === 0 ? (
        <p style={{ color: '#6b7280', fontSize: 14 }}>Nessun punteggio registrato per questo rally.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>
              <th style={{ padding: '8px 6px' }}>Pos</th>
              <th style={{ padding: '8px 6px' }}>Giocatore</th>
              <th style={{ padding: '8px 6px', textAlign: 'center' }}>×3</th>
              <th style={{ padding: '8px 6px', textAlign: 'center' }}>×2</th>
              <th style={{ padding: '8px 6px', textAlign: 'center' }}>×1</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Tot</th>
            </tr>
          </thead>
          <tbody>
            {rallyRows.map((row, i) => {
              const bd = row.breakdown || {}
              const isMe = currentUserId && row.user_id === currentUserId
              return (
                <tr
                  key={row.user_id}
                  style={{
                    borderBottom: '1px solid #f3f4f6',
                    background: isMe ? '#eff6ff' : 'transparent',
                    fontWeight: isMe ? 600 : 400,
                  }}
                >
                  <td style={{ padding: '8px 6px' }}>{i + 1}°</td>
                  <td style={{ padding: '8px 6px' }}>
                    {getPlayerName(row.user_id)}{' '}
                    {bd.reserve_used && (
                      <span
                        style={{
                          fontSize: 11,
                          background: '#fef3c7',
                          color: '#92400e',
                          padding: '2px 6px',
                          borderRadius: 4,
                          marginLeft: 4,
                        }}
                      >
                        Riserva
                      </span>
                    )}
                  </td>
                  <td style={{ padding: '8px 6px', textAlign: 'center' }}>{bd.starter_1_pts ?? 0}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'center' }}>{bd.starter_2_pts ?? 0}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'center' }}>{bd.starter_3_pts ?? 0}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700 }}>
                    {row.total_points}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}