import { useEffect, useMemo, useState } from 'react'

const FEED_ENDPOINT = import.meta.env.VITE_NEWS_FEED_URL || ''

function buildGoogleNewsUrl(query) {
  return `https://news.google.com/search?q=${encodeURIComponent(query)}&hl=it&gl=IT&ceid=IT:it`
}

export default function NewsSection({ championship, rally }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState(null)

  const query = useMemo(() => {
    const rallyTitle = rally?.name || rally?.title
    const champName = championship?.name || 'rally'
    if (rallyTitle) return `${rallyTitle} ${champName} rally`
    return `${champName} rally news`
  }, [championship?.name, rally?.name, rally?.title])

  const googleNewsUrl = useMemo(() => buildGoogleNewsUrl(query), [query])

  useEffect(() => {
    if (!FEED_ENDPOINT) {
      setItems([])
      setErr(null)
      return
    }

    let active = true
    async function loadFeed() {
      setLoading(true)
      setErr(null)
      try {
        const sep = FEED_ENDPOINT.includes('?') ? '&' : '?'
        const res = await fetch(`${FEED_ENDPOINT}${sep}q=${encodeURIComponent(query)}`)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!active) return
        setItems(Array.isArray(data?.items) ? data.items.slice(0, 6) : [])
      } catch (e) {
        if (!active) return
        setErr(e?.message || 'Impossibile caricare il feed RSS')
        setItems([])
      } finally {
        if (active) setLoading(false)
      }
    }

    loadFeed()
    return () => {
      active = false
    }
  }, [query])

  return (
    <section className="card">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 10,
        }}
      >
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>
            News — {rally?.name || rally?.title || championship?.name || 'Rally'}
          </h3>
          <p className="card-subtitle" style={{ margin: '2px 0 0' }}>
            Filtro: <code>{query}</code>
          </p>
        </div>

        <a
          href={googleNewsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-outline btn-sm"
        >
          Apri su Google News ↗
        </a>
      </div>

      {!FEED_ENDPOINT ? (
        <p className="card-subtitle" style={{ marginBottom: 0 }}>
          Feed RSS in-page non ancora collegato (imposta <code>VITE_NEWS_FEED_URL</code>). Puoi comunque consultare le news filtrate tramite il pulsante qui sopra.
        </p>
      ) : loading ? (
        <p className="card-subtitle" style={{ marginBottom: 0 }}>
          Caricamento ultime news...
        </p>
      ) : err ? (
        <p className="card-subtitle" style={{ marginBottom: 0 }}>
          Feed temporaneamente non disponibile ({err}). Usa il link a Google News qui sopra.
        </p>
      ) : items.length === 0 ? (
        <p className="card-subtitle" style={{ marginBottom: 0 }}>
          Nessun articolo recente trovato per questo filtro.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
          {items.map((item, idx) => (
            <li
              key={`${item.link || item.title}-${idx}`}
              style={{
                borderBottom: idx < items.length - 1 ? '1px solid #e5e7eb' : 'none',
                paddingBottom: idx < items.length - 1 ? 10 : 0,
              }}
            >
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontWeight: 600, textDecoration: 'none' }}
              >
                {item.title} ↗
              </a>
              <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                {[item.source, item.pubDate].filter(Boolean).join(' • ')}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
