// src/pages/ResumenMando.jsx
// Resumen para mando: una sola pantalla, letra grande, cada bloque con una frase que dice qué muestra.
// No calcula nada: recibe todo de MapaCalor (mismas cifras que el panel de análisis).
// Diseño según DESIGN.md: navy #001a4d, dorado #b69054, guinda #8b1e1e; fichas blancas con borde fino.

import React from 'react';
import { FileText } from 'lucide-react';

var G = '#8b1e1e';      // guinda
var D = '#b69054';      // dorado
var N = '#001a4d';      // navy
var TXT = '#1a1a1a';
var BORDE = '#d9d9d9';

// Ficha: blanca, borde fino, esquinas de 8 px, 24 px de relleno
var caja = function() {
  return { background: '#ffffff', border: '1px solid ' + BORDE, borderRadius: 8, padding: 24 };
};
// Título de sección: mayúsculas, navy, línea dorada debajo
var tituloBloque = { fontSize: 20, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: N, paddingBottom: 8, borderBottom: '3px solid ' + D, marginBottom: 16 };
var explica = { fontSize: 18, fontWeight: 600, color: TXT, lineHeight: 1.5, marginBottom: 16 };

function Cifra({ n, etiqueta, color, nota }) {
  return (
    <div style={{ flex: '1 1 150px', textAlign: 'center', padding: '6px 4px' }}>
      <div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1.05, color: color }}>{n}</div>
      <div style={{ fontSize: 18, fontWeight: 700, color: TXT }}>{etiqueta}</div>
      {nota && <div style={{ fontSize: 16, fontWeight: 600, color: TXT, marginTop: 2 }}>{nota}</div>}
    </div>
  );
}

function Barras({ items, total, color }) {
  var max = Math.max.apply(null, items.map(function(x) { return x[1]; }).concat([1]));
  return (
    <div>
      {items.map(function(x) {
        return (
          <div key={x[0]} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 0' }}>
            <div style={{ width: 150, fontSize: 18, fontWeight: 700, color: TXT }}>{x[0]}</div>
            <div style={{ flex: 1, background: '#f5f5f5', borderRadius: 6, height: 26 }}>
              <div style={{ width: Math.max(4, Math.round(x[1] / max * 100)) + '%', background: color, height: 26, borderRadius: 6 }} />
            </div>
            <div style={{ width: 96, fontSize: 18, fontWeight: 700, color: TXT, textAlign: 'right' }}>
              {x[1]}{total ? ' · ' + Math.round(x[1] / total * 100) + '%' : ''}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ResumenMando(p) {
  var cortes = p.parcial ? 'al ' + p.dia : 'completo';
  var ritmoTxt = p.ritmo || '';
  var proy = p.proyMes;      // { nombre, lo, hi, mu, lleva, dias, tipo }
  var sig = p.siguientes || [];
  var r = p.respaldo;

  return (
    <div style={{ fontFamily: 'Arial, Helvetica, sans-serif', color: TXT }}>
      <div style={{ background: N, color: '#fff', borderRadius: 8, borderBottom: '4px solid ' + D, padding: 24, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 1, color: D }}>FISCALÍA GENERAL DEL ESTADO DE GUERRERO · REGIÓN ACAPULCO</div>
        <div style={{ fontSize: 30, fontWeight: 700 }}>Homicidios · {p.nombreMes}{p.parcial ? ' (' + cortes + ')' : ''}</div>
      </div>

      {/* 1. El mes */}
      <div style={caja()}>
        <div style={tituloBloque}>Lo que va del mes</div>
        <div style={explica}>
          <strong>Dolosos</strong>: homicidios con intención. <strong>Culposos</strong>: por accidente, casi todos de tránsito.
          <strong> No constitutivas</strong>: muertes sin delito (enfermedad, ahogamiento, otras). Solo los dolosos entran a la gráfica y a la proyección.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Cifra n={p.dolosos} etiqueta="Homicidios dolosos" color={G} />
          <Cifra n={p.culposos} etiqueta="Homicidios culposos" color={N} />
          <Cifra n={p.nc} etiqueta="No constitutivas" color={TXT} />
        </div>
        {ritmoTxt && (
          <div style={{ marginTop: 10, fontSize: 19, lineHeight: 1.5 }}>
            <strong>Ritmo:</strong> {ritmoTxt}.{' '}
            {p.promedio8 ? <span>El promedio de los últimos {p.meses8} meses es de <strong>{Math.round(p.promedio8)}</strong> al mes{p.parcial ? <span>; en estos {p.dia} días lo normal serían unos <strong>{Math.round(p.promedio8 * p.dia / p.diasMes)}</strong>.</span> : '.'}</span> : null}
          </div>
        )}
      </div>

      {/* 2. Dónde y cómo */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, marginTop: 16 }}>
        <div style={caja()}>
          <div style={tituloBloque}>Dónde</div>
          <div style={explica}>Homicidios dolosos de {p.nombreMes.split(' ')[0].toLowerCase()} por sector.</div>
          {p.sectores && p.sectores.length > 0
            ? <Barras items={p.sectores} color={G} />
            : <div style={{ fontSize: 18 }}>Sin casos en el mes.</div>}
        </div>
        <div style={caja()}>
          <div style={tituloBloque}>Cómo</div>
          <div style={explica}>Con qué se cometieron los homicidios dolosos del mes.</div>
          {p.medios && p.medios.length > 0
            ? <Barras items={p.medios} total={p.dolosos} color={G} />
            : <div style={{ fontSize: 18 }}>Sin casos en el mes.</div>}
        </div>
      </div>

      {/* 3. Proyección */}
      {(p.grafica || proy || sig.length > 0) && (
      <div style={{ ...caja(), marginTop: 16 }}>
        <div style={tituloBloque}>Qué se espera</div>
        <div style={explica}>
          Cuántos homicidios dolosos se esperan en los próximos meses, según el comportamiento de los meses anteriores.
        </div>
        {p.grafica}
        <div style={{ fontSize: 20, lineHeight: 1.6, marginTop: 12 }}>
          {proy && (
            <div>
              <strong>{proy.nombre}</strong> {proy.tipo === 'cierre' ? 'cerraría' : 'tendría'} entre <strong>{proy.lo}</strong> y <strong>{proy.hi}</strong> homicidios dolosos;
              {' '}lo más probable es <strong style={{ color: G }}>{proy.mu} homicidios dolosos</strong>.
              {proy.tipo === 'cierre' && <span> Lleva {proy.lleva} en {proy.dias} días.</span>}
            </div>
          )}
          {sig.map(function(s) {
            return (
              <div key={s.nombre}>
                <strong>{s.nombre}</strong>: entre <strong>{s.lo}</strong> y <strong>{s.hi}</strong>, lo más probable <strong style={{ color: G }}>{s.mu} homicidios dolosos</strong>.
              </div>
            );
          })}
        </div>
      </div>
      )}

      <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: TXT }}>Cifras con base en lo capturado por los sectores. Los casos con carpeta pendiente se cuentan; los que no tuvieron diligencias, no.</div>
        {p.onCorte && (
          <button onClick={p.onCorte} style={{ background: N, border: '2px solid ' + N, color: '#fff', borderRadius: 6, padding: '12px 24px', fontSize: 18, fontWeight: 700, cursor: 'pointer', minHeight: 48, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <FileText size={20} /> Hoja de una página (PDF)
          </button>
        )}
      </div>
      <div style={{ marginTop: 8, textAlign: 'right', fontSize: 16, color: TXT }}>{p.version}</div>
    </div>
  );
}
