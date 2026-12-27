export default function RulesPanel({ onClose, championships = [], isLoggedIn = false }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Regolamento On-The-Spot"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(17, 24, 39, 0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        zIndex: 50,
      }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 720,
          maxHeight: '88vh',
          overflowY: 'auto',
          margin: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 14,
            borderBottom: '1px solid #e5e7eb',
            paddingBottom: 10,
          }}
        >
          <h2 className="card-title" style={{ margin: 0 }}>
            Regolamento — On-The-Spot
          </h2>
          <button type="button" onClick={onClose} className="btn btn-outline btn-sm">
            Chiudi
          </button>
        </div>

        <div style={{ display: 'grid', gap: 16, fontSize: 14, lineHeight: 1.5, color: '#1f2937' }}>
          <section>
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>1. Come scegliere la formazione</h3>
            <p style={{ margin: '0 0 8px' }}>
              Per ogni campionato (WRC, ERC, CIAR) devi schierare <strong>4 piloti diversi</strong> scelti dall’elenco iscritti del rally:
            </p>
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              <li>
                <strong>1° Pilota (×3):</strong> i suoi punti nel rally vengono moltiplicati per 3.
              </li>
              <li>
                <strong>2° Pilota (×2):</strong> i suoi punti nel rally vengono moltiplicati per 2.
              </li>
              <li>
                <strong>3° Pilota (×1):</strong> ottiene i suoi punti base.
              </li>
              <li>
                <strong>Riserva:</strong> entra automaticamente in gioco solo se uno dei titolari risulta <strong>DNS</strong> (non partito).
              </li>
            </ul>
            <p style={{ margin: '8px 0 0', fontSize: 13, color: '#4b5563' }}>
              La formazione può essere salvata o modificata fino all’orario di <strong>chiusura (shakedown)</strong> indicato sopra il modulo. Dopo quel momento resta bloccata.
            </p>
          </section>

          <section>
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>2. Calcolo dei punti per rally</h3>
            <p style={{ margin: '0 0 8px' }}>
              Ogni pilota arrivato al traguardo (<strong>FIN</strong>) ottiene i punti della classifica finale:
            </p>
            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 13,
                  textAlign: 'center',
                }}
              >
                <thead>
                  <tr style={{ background: '#f3f4f6' }}>
                    {['1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°', '10°'].map((pos) => (
                      <th key={pos} style={{ border: '1px solid #e5e7eb', padding: '6px 4px' }}>
                        {pos}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {[25, 18, 15, 12, 10, 8, 6, 4, 2, 1].map((pts, i) => (
                      <td key={i} style={{ border: '1px solid #e5e7eb', padding: '6px 4px', fontWeight: 600 }}>
                        {pts}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 13, color: '#4b5563' }}>
              Dall’11ª posizione in poi, o in caso di ritiro/DNS, il punteggio base è <strong>0</strong>. Il totale del giocatore nel rally è dato dalla somma di <strong>(1° × 3) + (2° × 2) + (3° × 1)</strong> (più eventuali punti bonus prove/giornata previsti dal campionato).
            </p>
          </section>

          <section>
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>3. Classifica generale e scarti</h3>
            <p style={{ margin: '0 0 6px' }}>
              La classifica generale somma tutti i rally completati della stagione. Quando superi il numero di scarti previsti dal campionato, i tuoi peggiori risultati vengono esclusi automaticamente dal totale.
            </p>
            {championships.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: '#374151' }}>
                {championships.map((c) => (
                  <li key={c.id}>
                    <strong>{c.name}:</strong> {Number(c.drop_worst_count || 0)} scarti a fine stagione.
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: 12 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>4. Accesso e invio della formazione</h3>
            {isLoggedIn ? (
              <p style={{ margin: 0, fontSize: 13, color: '#166534' }}>
                Sei già connesso: chiudi questo pannello e seleziona i tuoi piloti nella sezione <strong>Formazione</strong> sotto il calendario.
              </p>
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: '#374151' }}>
                Per salvare la lineup devi accedere o registrarti nella box <strong>Accedi / Registrati</strong> in pagina. Le email di conferma e i promemoria possono finire in <strong>Spam / Posta indesiderata</strong>.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
