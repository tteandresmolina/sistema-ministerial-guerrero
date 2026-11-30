// src/pages/MapaCalor.jsx
// Mapa de Calor v2 — Inteligencia Criminal Basada en Evidencia
// Filtros: fecha, delito, municipio, capas
// Popups con detalles del caso
// Panel de análisis por municipio y delito
// Fuentes: registros_911, escenas_crimen, detenidos, oficios_investigacion

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../supabaseClient';
import { RefreshCw, MapPin, Filter, X, Clock, BarChart3, ChevronDown, ChevronUp, Upload, Maximize2, Target, Flag, Info, Download, FileText, Save, Printer } from 'lucide-react';
import { TarjetaResumen, BarraSuperior, CapasPantalla } from './PantallaMapa';
import ImportarIncidenciaRegional from './ImportarIncidenciaRegional';
import ZonasAtencion from './ZonasAtencion';
import ResumenMando from './ResumenMando';
import { descargarMes } from './PegarTarjeta';
import ReglaMapa, { tiempoEntre, textoDistancia } from './ReglaMapa';
import RadioMapa from './RadioMapa';
import ReproducirMes from './ReproducirMes';
import SelectorPeriodo, { textoPeriodo as textoPeriodoFiltro } from './SelectorPeriodo';
import { clasificarDelito, MEDIOS_ORDEN } from './clasificarDelito';

// Colores por medio con la paleta oficial (guinda, navy, dorado y neutros de DESIGN.md); solo cambia lo que se ve
const COLOR_MEDIO = {
  'Arma de fuego': { bg: '#8b1e1e', tx: '#ffffff' },
  'Arma blanca': { bg: '#001a4d', tx: '#ffffff' },
  'Golpes': { bg: '#b69054', tx: '#001a4d' },
  'Desmembramiento, desollado o calcinado': { bg: '#1a1a1a', tx: '#ffffff' },
  'Torniquete': { bg: '#f5ede0', tx: '#001a4d' },
  'Por determinar': { bg: '#d9d9d9', tx: '#001a4d' },
};

const C = {
  darkBlue: '#001a4d', gold: '#b69054', lightGold: '#f5ede0',
  white: '#ffffff', bg: '#f5f5f5', gray: '#1a1a1a', lightGray: '#d9d9d9',
  green: '#28a745', red: '#dc3545', orange: '#fd7e14',
};

const FUENTES = [
  { key: 'registros_911', label: 'Reportes 911', color: '#dc3545', lat: 'coordenadas_lat', lng: 'coordenadas_lng', fecha: 'fecha_reporte', delito: 'incidencia_tipo', muni: 'municipio', desc: 'ubicacion_texto' },
  { key: 'escenas_crimen', label: 'Procesamiento del Lugar', color: '#fd7e14', lat: 'coordenadas_lat', lng: 'coordenadas_lng', fecha: 'fecha_procesamiento', delito: 'tipo_escena', muni: 'municipio', desc: 'descripcion_escena' },
  { key: 'detenidos', label: 'Detenidos', color: '#001a4d', lat: 'latitud', lng: 'longitud', fecha: 'fecha_deteccion', delito: 'delito', muni: 'region', desc: 'lugar_deteccion' },
  { key: 'oficios_investigacion', label: 'Oficios de Investigación', color: '#b69054', lat: 'coordenadas_lat', lng: 'coordenadas_lng', fecha: 'fecha_emision', delito: 'delito', muni: 'municipio', desc: 'lugar_hechos' },
  { key: 'incidencia_regional', label: 'Homicidios dolosos', color: '#8b1e1e', lat: 'coordenadas_lat', lng: 'coordenadas_lng', fecha: 'fecha', delito: 'delito', muni: 'zona', desc: 'lugar_hechos', region: 'region', hora: 'hora_conocimiento', conf: 'ubicacion_confirmada', arma: 'arma_calibre' },
];

// Las fuentes se muestran en dos grupos: lo que se captura en el sistema (por C.I.) y la estadística regional que llega en Excel
const GRUPOS_FUENTES = [
  { titulo: 'Captura del sistema', detalle: '911 y oficios, por C.I.', keys: ['registros_911', 'escenas_crimen', 'detenidos', 'oficios_investigacion'] },
  { titulo: 'Estadística regional', detalle: 'Excel mensual por región', keys: ['incidencia_regional'], importador: true },
];

// Calor tipo semáforo. El mapa y la leyenda usan los mismos colores y niveles:
// 1 caso verde, 2 amarillo, 3 naranja, 4 o más rojo (probado con el motor de dibujo real de leaflet.heat).
const NIVELES_CALOR = [
  { color: '#43a047', label: 'Baja', casos: '1 caso' },
  { color: '#fdd835', label: 'Media', casos: '2 casos' },
  { color: '#fb8c00', label: 'Alta', casos: '3 casos' },
  { color: '#e53935', label: 'Crítica', casos: '4 o más' },
];
const GRADIENTE_CALOR = { 0.30: NIVELES_CALOR[0].color, 0.51: NIVELES_CALOR[1].color, 0.66: NIVELES_CALOR[2].color, 0.76: NIVELES_CALOR[3].color };

// Radio del resplandor en píxeles. Sigue la distancia elegida (1 o 2 km): núcleo de un cuarto de la distancia en metros,
// pero nunca menor a 14 px por km, para que el resplandor se vea también en la vista de toda la ciudad.
function radioCalorPx(mapa, km) {
  var lat = mapa.getCenter().lat;
  var mpp = 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, mapa.getZoom());
  return Math.max(14 * km, Math.min(120, (km * 250) / mpp));
}

function distanciaMetros(a, b) {
  var R = 6371000, rad = Math.PI / 180;
  var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Casos de la misma capa a no más de radioM metros de cada punto (contándose él mismo). Con rejilla, para que escale a miles de casos.
export function contarCercanos(puntos, radioM) {
  var cuenta = new Array(puntos.length);
  if (puntos.length === 0) return cuenta;
  var kx = 111320 * Math.cos(puntos[0].lat * Math.PI / 180), ky = 110540, celda = radioM * 1.05;
  var xs = [], ys = [], rejilla = {}, i, j;
  for (i = 0; i < puntos.length; i++) {
    xs[i] = puntos[i].lng * kx; ys[i] = puntos[i].lat * ky;
    var k = Math.floor(xs[i] / celda) + ',' + Math.floor(ys[i] / celda) + ',' + puntos[i].fuente;
    (rejilla[k] = rejilla[k] || []).push(i);
  }
  for (i = 0; i < puntos.length; i++) {
    var cx = Math.floor(xs[i] / celda), cy = Math.floor(ys[i] / celda), n = 0;
    for (var dx = -1; dx <= 1; dx++) {
      for (var dy = -1; dy <= 1; dy++) {
        var lista = rejilla[(cx + dx) + ',' + (cy + dy) + ',' + puntos[i].fuente];
        if (!lista) continue;
        for (j = 0; j < lista.length; j++) { if (distanciaMetros(puntos[i], puntos[lista[j]]) <= radioM) n++; }
      }
    }
    cuenta[i] = n;
  }
  return cuenta;
}

// Las colonias/sectores del reporte regional pertenecen al municipio de Acapulco de Juárez,
// salvo Coyuca de Benítez y San Marcos, que son municipios aparte. Se amplía cuando lleguen otras regiones.
const MUNICIPIO_DE_SECTOR_APARTE = { 'coyuca de benítez': 'Coyuca de Benítez', 'coyuca de benitez': 'Coyuca de Benítez', 'san marcos': 'San Marcos' };
// Habitantes por municipio (INEGI): Acapulco, Encuesta Intercensal 2025 (767,454); Coyuca de Benítez y San Marcos, Censo 2020 (cuando se publiquen sus cifras 2025, se actualizan aquí)
const POBLACION_INEGI = { 'Acapulco de Juárez': 767454, 'Coyuca de Benítez': 73056, 'San Marcos': 50124 };
function municipioDeSector(sector, region) {
  var k = String(sector || '').trim().toLowerCase();
  if (!k) return '';
  if (region && region !== 'Región Acapulco') return ''; // otras regiones: su catálogo se carga cuando llegue su estadística
  return MUNICIPIO_DE_SECTOR_APARTE[k] || 'Acapulco de Juárez';
}

// Color suave tipo semáforo según el peso de la barra frente a la mayor
function colorSuave(valor, max) {
  var r = max > 0 ? valor / max : 0;
  return r >= 0.67 ? '#8b1e1e' : '#b69054';
}

// Ranking en barras: la etiqueta completa va arriba de la barra para que siempre se lea
function RankingBarras({ titulo, icono, items, numerar }) {
  var max = items.length > 0 ? Math.max.apply(null, items.map(function(i) { return i[1]; })) : 1;
  return (
    <div>
      <div style={{ ...TITULO_SECCION, display: 'flex', alignItems: 'center', gap: 8 }}>{icono} {titulo}</div>
      {items.length === 0 ? (
        <div style={{ fontSize: 16, color: C.gray, textAlign: 'center', padding: 20 }}>Sin datos</div>
      ) : (
        items.map(function(item, i) { return (
          <div key={item[0]} style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 17, fontWeight: 600, color: '#1a1a1a', lineHeight: 1.3 }}>
              <span>{numerar !== false && <span style={{ color: C.gray, fontWeight: 700 }}>#{i + 1} </span>}{item[0]}</span>
              <span style={{ fontWeight: 800, fontSize: 19 }}>{item[1]}</span>
            </div>
            <div style={{ height: 14, background: C.bg, borderRadius: 7, overflow: 'hidden', marginTop: 5 }}>
              <div style={{ width: (item[1] / max * 100) + '%', height: '100%', background: colorSuave(item[1], max), borderRadius: 7 }} />
            </div>
          </div>
        ); })
      )}
    </div>
  );
}

// Estado inicial de las capas: todas activas (se arma desde FUENTES para no repetir la lista)
function filtrosIniciales() {
  var f = {};
  FUENTES.forEach(function(x) { f[x.key] = true; });
  return f;
}

// Los textos de la base (incluye los que llegan de Excel) se escapan antes de entrar al popup HTML
function esc(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const inputStyle = { padding: '13px 14px', border: '2px solid #d9d9d9', borderRadius: 7, fontSize: 16, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box', minHeight: 44 };
const selectStyle = { ...inputStyle, backgroundColor: '#ffffff', cursor: 'pointer' };

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector('script[src="' + src + '"]')) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}

// El plugin de calor falla (y tumba la pantalla) si se le pide dibujar sobre un mapa de tamaño 0, que es lo que pasa
// con el mapa oculto en otra pestaña. Se le indica que en ese caso no dibuje nada.
function protegerCalorOculto() {
  if (!window.L || !window.L.HeatLayer || window.L.HeatLayer.prototype._protegido) return;
  var original = window.L.HeatLayer.prototype._redraw;
  window.L.HeatLayer.prototype._redraw = function() {
    var t = this._map && this._map.getSize();
    if (!t || !t.x || !t.y) { this._frame = null; return; }
    return original.apply(this, arguments);
  };
  window.L.HeatLayer.prototype._protegido = true;
}

function loadCSS(href) {
  if (document.querySelector('link[href="' + href + '"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = href;
  document.head.appendChild(l);
}

function TarjetaDato({ etiqueta, valor, detalle }) {
  return (
    <div style={{ background: '#ffffff', border: '1px solid #d9d9d9', borderRadius: 8, padding: 24 }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: C.gray }}>{etiqueta}</div>
      <div style={{ fontSize: 34, fontWeight: 800, color: C.darkBlue, lineHeight: 1.15, wordBreak: 'break-word' }}>{valor}</div>
      {detalle && <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 3 }}>{detalle}</div>}
    </div>
  );
}

// Una sola barra dividida por medio: se lee en segundos
function BarraMedios({ porMedio, total }) {
  var orden = MEDIOS_ORDEN.filter(function(m) { return porMedio[m]; });
  return (
    <div>
      <div style={{ display: 'flex', height: 56, borderRadius: 10, overflow: 'hidden' }}>
        {orden.map(function(m) { return (
          <div key={m} title={m + ': ' + porMedio[m]} style={{ width: (porMedio[m] / total * 100) + '%', minWidth: 44, background: COLOR_MEDIO[m].bg, color: COLOR_MEDIO[m].tx, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 800 }}>{porMedio[m]}</div>
        ); })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 26px', marginTop: 12, fontSize: 17, color: '#1a1a1a' }}>
        {orden.map(function(m) { return (
          <span key={m} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 18, height: 18, borderRadius: 4, background: COLOR_MEDIO[m].bg, display: 'inline-block', border: '1px solid #00000020' }} />
            {m} · <strong>{porMedio[m]}</strong> ({Math.round(porMedio[m] / total * 100)}%)
          </span>
        ); })}
      </div>
    </div>
  );
}

// Columnas para series cortas o largas (12 meses, 22 meses, 30 semanas). Se adaptan a la cantidad de columnas:
// reducen letra y separación, muestran solo las etiquetas que caben y agrupan el año. En pantallas angostas se desliza en horizontal.
function ColumnasSimples({ items, subtitulos, resaltadas, picos, anios, maxEtiquetas }) {
  var n = items.length;
  var max = Math.max.apply(null, items.map(function(i) { return i[1]; }).concat([1]));
  var gap = n <= 12 ? 14 : n <= 20 ? 8 : 3;
  var fNum = n <= 12 ? 22 : n <= 20 ? 17 : n <= 30 ? 14 : 12;
  var fLab = n <= 12 ? 17 : n <= 20 ? 14 : 12;
  var tope = maxEtiquetas || 14;
  var cada = Math.max(1, Math.ceil(n / tope));
  var verEtiqueta = function(i) { return i === n - 1 || (i % cada === 0 && n - 1 - i >= cada); };
  var minAncho = n > 12 ? n * 30 : 0;
  return (
    <div style={{ overflowX: minAncho ? 'auto' : 'visible' }}>
      <div style={{ minWidth: minAncho || undefined }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: gap, height: 190, borderBottom: '1px solid #d9d9d9', padding: '0 4px' }}>
          {items.map(function(it, ix) { return (
            <div key={ix} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
              <span style={{ fontSize: fNum, fontWeight: 800, color: '#1a1a1a', marginBottom: 4, lineHeight: 1 }}>{it[1]}</span>
              <div style={{ width: '100%', maxWidth: 80, height: (it[1] / max * 74) + '%', minHeight: 5, background: resaltadas && !resaltadas[ix] ? '#d9d9d9' : picos && picos[ix] ? '#8b1e1e' : '#8b1e1e', borderRadius: '5px 5px 0 0' }} />
            </div>
          ); })}
        </div>
        <div style={{ display: 'flex', gap: gap, padding: '8px 4px 0' }}>
          {items.map(function(it, i) { return (
            <div key={i} style={{ flex: 1, minWidth: 0, textAlign: 'center', minHeight: fLab * 2.6 }}>
              {verEtiqueta(i) && (
                <span style={{ display: 'block', position: 'relative', left: '50%', transform: 'translateX(-50%)', width: 'max-content', whiteSpace: 'nowrap' }}>
                  <span style={{ display: 'block', fontSize: fLab, fontWeight: 600, color: '#1a1a1a', lineHeight: 1.2 }}>{it[0]}</span>
                  {subtitulos && subtitulos[i] && <span style={{ display: 'block', fontSize: Math.max(n > 20 ? 10 : 11, fLab - 2), color: C.gray, lineHeight: 1.2 }}>{subtitulos[i]}</span>}
                </span>
              )}
            </div>
          ); })}
        </div>
        {anios && (
          <div style={{ display: 'flex', gap: 0, padding: '6px 4px 0' }}>
            {anios.reduce(function(grupos, a, i) { var u = grupos[grupos.length - 1]; if (u && u.a === a) u.n++; else grupos.push({ a: a, n: 1 }); return grupos; }, []).map(function(g, i) { return (
              <div key={i} style={{ flex: g.n, minWidth: 0, textAlign: 'center', borderTop: '2px solid #b69054', marginRight: 3, paddingTop: 3, fontSize: 16, fontWeight: 700, color: '#001a4d' }}>{g.a}</div>
            ); })}
          </div>
        )}
      </div>
    </div>
  );
}

// Línea de casos por semana en todo el historial (el pico se resalta con un aro dorado)
function LineaHistorica({ items }) {
  var W = 720, H = 250, pl = 30, pr = 24, pt = 34, pb = 46;
  var max = Math.max.apply(null, items.map(function(i) { return i[1]; }).concat([1]));
  var paso = items.length > 1 ? (W - pl - pr) / (items.length - 1) : 0;
  var pts = items.map(function(it, i) { return { x: items.length > 1 ? pl + i * paso : W / 2, y: pt + (H - pt - pb) * (1 - it[1] / max), n: it[1], l: it[0] }; });
  var cadaX = items.length > 14 ? 2 : 1;
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} style={{ width: '100%', display: 'block' }} role="img" aria-label="Casos por semana en todo el historial">
      <line x1={pl} y1={H - pb} x2={W - pr} y2={H - pb} stroke="#d9d9d9" strokeWidth="1.5" />
      <polyline points={pts.map(function(p) { return p.x + ',' + p.y; }).join(' ')} fill="none" stroke="#8b1e1e" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map(function(p, i) { return (
        <g key={i}>
          {p.n === max && items.length > 1 && <circle cx={p.x} cy={p.y} r="12" fill="none" stroke="#b69054" strokeWidth="3" />}
          <circle cx={p.x} cy={p.y} r="6" fill="#8b1e1e" />
          <text x={p.x} y={p.y - 16} textAnchor="middle" fontSize="19" fontWeight="800" fill="#1a1a1a">{p.n}</text>
          {i % cadaX === 0 && <text x={p.x} y={H - pb + 26} textAnchor="middle" fontSize="16" fill="#1a1a1a">{p.l}</text>}
        </g>
      ); })}
    </svg>
  );
}

// Al guardar la página como PDF o imprimirla, los navegadores quitan los colores de fondo por defecto (las columnas y las barras
// desaparecían y quedaban solo los números). Esto obliga a conservarlos y evita partir una gráfica entre dos hojas.
var CSS_IMPRESION = '@media print{*{-webkit-print-color-adjust:exact !important;print-color-adjust:exact !important;} .sin-corte{break-inside:avoid;page-break-inside:avoid;}}';

// Meses con datos: una casilla por mes hasta 12
function MedidorMeses({ n, meta }) {
  var casillas = [];
  for (var i = 0; i < meta; i++) casillas.push(i);
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {casillas.map(function(i) { return <div key={i} style={{ width: 34, height: 26, borderRadius: 5, background: i < n ? '#8b1e1e' : '#f5f5f5', border: '1px solid #00000015' }} />; })}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Proyección mensual de homicidios. Método simple y explicable: suavizado exponencial del ritmo por día (casos/día)
// de los meses COMPLETOS, con un rango probable del 80 %. Se comprueba contra los últimos 6 meses (respaldo).
// No usa estacionalidad: con menos de 2 años de historia sería una suposición.
// ---------------------------------------------------------------------------------------------------------
var MESES_MIN_PROYECCION = 12;
var SECTORES_LISTA = ['Renacimiento', 'Zapata', 'Costa Azul', 'Central', 'Mozimba', 'Coloso', 'Coyuca de Benítez', 'Barrios Históricos', 'Garita', 'Jardín', 'San Marcos'];
var ABR_MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
var MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function diasDelMes(clave) { return new Date(Date.UTC(Number(clave.slice(0, 4)), Number(clave.slice(5, 7)), 0)).getUTCDate(); }
function sumarMes(clave, k) { var y = Number(clave.slice(0, 4)), m = Number(clave.slice(5, 7)) - 1 + k; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); }
function abrevMes(clave) { return ABR_MES[Number(clave.slice(5, 7)) - 1]; }
function mesLargo(clave) { return MES_LARGO[Number(clave.slice(5, 7)) - 1] + ' ' + clave.slice(0, 4); }

export function proyectar(meses) {
  var completos = meses.filter(function(m) { return !m.parcial; });
  if (completos.length < MESES_MIN_PROYECCION) return { listo: false, completos: completos.length, faltan: MESES_MIN_PROYECCION - completos.length };
  var prom = function(a) { return a.reduce(function(s, x) { return s + x; }, 0) / a.length; };
  var tasas = completos.map(function(m) { return m.n / m.dias; });
  var inicio = prom(tasas.slice(0, 3));
  // alfa = el que menos se equivoca al pronosticar el mes siguiente dentro de la propia historia
  var mejor = null;
  [0.15, 0.25, 0.35, 0.5, 0.65].forEach(function(a) {
    var nivel = inicio, sse = 0, k = 0;
    for (var i = 3; i < tasas.length; i++) { var e = tasas[i] - nivel; sse += e * e; k++; nivel = a * tasas[i] + (1 - a) * nivel; }
    var rmse = Math.sqrt(sse / k);
    if (!mejor || rmse < mejor.rmse) mejor = { a: a, rmse: rmse };
  });
  var alfa = mejor.a;
  var niveles = [], errs = [], nivel = inicio;
  for (var i = 0; i < tasas.length; i++) { niveles.push(nivel); errs.push(tasas[i] - nivel); nivel = alfa * tasas[i] + (1 - alfa) * nivel; }
  var sigmaDe = function(hasta) { var e = errs.slice(3, hasta); if (e.length < 3) e = errs.slice(3); return Math.sqrt(prom(e.map(function(x) { return x * x; }))); };
  var sigma = sigmaDe(errs.length);
  var Z = 1.2816; // rango del 80 %
  // Respaldo: ¿qué tan bien habría funcionado con los últimos 6 meses?
  var cubiertos = 0, de = 0, sumaErr = 0;
  for (var j = Math.max(3, completos.length - 6); j < completos.length; j++) {
    var d = completos[j].dias, pred = niveles[j] * d, sd = sigmaDe(j) * d;
    var lo = Math.max(0, Math.round(pred - Z * sd)), hi = Math.round(pred + Z * sd);
    de++; sumaErr += Math.abs(completos[j].n - pred);
    if (completos[j].n >= lo && completos[j].n <= hi) cubiertos++;
  }
  // Mes en curso (parcial): se incorpora lo que ya pasó, con peso según los días transcurridos
  var ult = meses[meses.length - 1], parcial = null, nivelAct = nivel;
  if (ult.parcial) {
    var dm = diasDelMes(ult.clave), restante = dm - ult.dias, aEf = alfa * (ult.dias / dm);
    nivelAct = aEf * (ult.n / ult.dias) + (1 - aEf) * nivel;
    var cierre = ult.n + nivelAct * restante, sdc = sigma * restante;
    parcial = { clave: ult.clave, nActual: ult.n, dias: ult.dias, restante: restante, cierre: Math.round(cierre), lo: Math.max(ult.n, Math.round(cierre - Z * sdc)), hi: Math.round(cierre + Z * sdc) };
  }
  var futuros = [], base = ult.clave;
  for (var h = 1; h <= 3; h++) {
    var clave = sumarMes(base, h), dd = diasDelMes(clave), mu = nivelAct * dd, sdh = sigma * dd * Math.sqrt(1 + (h - 1) * alfa * alfa);
    futuros.push({ clave: clave, mu: Math.round(mu), lo: Math.max(0, Math.round(mu - Z * sdh)), hi: Math.round(mu + Z * sdh) });
  }
  var prom12 = prom(tasas.slice(-12)), razon = prom12 > 0 ? nivelAct / prom12 : 1;
  var tendencia = razon < 0.85 ? 'a la baja' : razon > 1.15 ? 'al alza' : 'estable';
  // Mismo periodo del año anterior (solo meses completos del último año con datos)
  var anio = completos[completos.length - 1].clave.slice(0, 4), prevAnio = String(Number(anio) - 1);
  var actuales = completos.filter(function(m) { return m.clave.slice(0, 4) === anio; });
  var previos = actuales.map(function(m) { return completos.filter(function(x) { return x.clave === prevAnio + m.clave.slice(4); })[0]; });
  var interanual = null;
  if (actuales.length >= 3 && previos.every(Boolean)) {
    var na = actuales.reduce(function(s, m) { return s + m.n; }, 0), da = actuales.reduce(function(s, m) { return s + m.dias; }, 0);
    var np = previos.reduce(function(s, m) { return s + m.n; }, 0), dp = previos.reduce(function(s, m) { return s + m.dias; }, 0);
    interanual = { anio: anio, previo: prevAnio, desde: actuales[0].clave, hasta: actuales[actuales.length - 1].clave, casos: na, casosPrevio: np, pct: np > 0 ? Math.round(((na / da) / (np / dp) - 1) * 100) : null };
  }
  return { listo: true, alfa: alfa, sigma: sigma, nivel: nivelAct, tendencia: tendencia, parcial: parcial, futuros: futuros, respaldo: { cubiertos: cubiertos, de: de, mae: de ? sumaErr / de : 0 }, interanual: interanual, tasaProm12: prom12, ultimoCompleto: completos[completos.length - 1].clave };
}

// Sectores que dejaron de reportar (último caso hace más de 45 días): la proyección podría quedar por debajo de lo real
export function sectoresSinCasosRecientes(listaPuntos, finISO) {
  var por = {};
  listaPuntos.forEach(function(p) { if (!p.sector || !p.fecha) return; var f = String(p.fecha).slice(0, 10); var o = por[p.sector] || (por[p.sector] = { n: 0, ultimo: '' }); o.n++; if (f > o.ultimo) o.ultimo = f; });
  return Object.keys(por).filter(function(s) { return por[s].n >= 8 && finISO && (Date.parse(finISO) - Date.parse(por[s].ultimo)) / 86400000 > 45; })
    .map(function(s) { return { sector: s, ultimo: por[s].ultimo, n: por[s].n, dias: Math.round((Date.parse(finISO) - Date.parse(por[s].ultimo)) / 86400000) }; })
    .sort(function(a, b) { return b.dias - a.dias; });
}

// Proyección en lenguaje llano: una fila por mes, con mínimo, más probable y máximo escritos en la propia gráfica
function ProyeccionClara({ reales, parcial, futuros, metodo }) {
  var [verMetodo, setVerMetodo] = useState(false);
  var cap = function(t) { return t.replace(/^./, function(c) { return c.toUpperCase(); }); };
  var nom = function(k) { return cap(mesLargo(k).split(' ')[0]); };
  var filas = [];
  var ult = reales.length ? reales[reales.length - 1] : null;
  if (ult) filas.push({ tipo: 'real', nombre: nom(ult.clave), sub: 'ya ocurrió', mu: ult.n });
  if (parcial) filas.push({ tipo: 'est', nombre: nom(parcial.clave), sub: 'cierre · lleva ' + parcial.nActual + ' en ' + parcial.dias + ' días', lo: parcial.lo, hi: parcial.hi, mu: parcial.cierre });
  futuros.forEach(function(f) { filas.push({ tipo: 'est', nombre: nom(f.clave) + ' ' + f.clave.slice(0, 4), sub: 'estimado', lo: f.lo, hi: f.hi, mu: f.mu }); });
  var base = reales.slice(-8), prom = base.length ? Math.round(base.reduce(function(a, r) { return a + r.n; }, 0) / base.length) : null;
  var max = Math.max.apply(null, filas.map(function(f) { return f.hi != null ? f.hi : f.mu; }).concat([prom || 1])) * 1.08;
  var pc = function(v) { return (v / max * 100) + '%'; };
  var G = '#8b1e1e', D = '#b69054';
  return (
    <div style={{ fontFamily: 'Arial, Helvetica, sans-serif', color: '#1a1a1a' }}>
      <div style={{ ...TITULO_SECCION, fontSize: 18 }}>Homicidios dolosos esperados por mes</div>
      <div style={{ fontSize: 16, color: '#1a1a1a', lineHeight: 1.5, marginBottom: 10 }}>
        <strong style={{ color: G }}>● Círculo</strong> = lo más probable. <strong style={{ color: '#001a4d' }}>Franja dorada</strong> = de cuántos a cuántos puede variar (mínimo a máximo, 8 de cada 10 veces).
        {prom ? <span> <strong>Línea punteada</strong> = promedio de los últimos {base.length} meses ({prom}).</span> : null}
      </div>
      <div style={{ position: 'relative', paddingTop: 22 }}>
        {prom ? (
          <div style={{ position: 'absolute', left: 'calc(170px + (100% - 170px) * ' + (prom / max) + ')', top: 0, bottom: 0, borderLeft: '3px dashed #001a4d', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: -2, left: 6, fontSize: 16, fontWeight: 800, color: '#001a4d', whiteSpace: 'nowrap' }}>Promedio {prom}</div>
          </div>
        ) : null}
        {filas.map(function(f, i) {
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', margin: '8px 0', minHeight: 64 }}>
              <div style={{ width: 170, flex: 'none', paddingRight: 8 }}>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{f.nombre}</div>
                <div style={{ fontSize: 16, color: '#1a1a1a' }}>{f.sub}</div>
              </div>
              <div style={{ position: 'relative', flex: 1, height: 64 }}>
                {f.tipo === 'est' && (
                  <div style={{ position: 'absolute', left: pc(f.lo), width: 'calc(' + pc(f.hi) + ' - ' + pc(f.lo) + ')', top: 14, height: 26, background: '#b69054', border: '2px solid ' + D, borderRadius: 8 }} />
                )}
                {f.tipo === 'est' && <div style={{ position: 'absolute', left: pc(f.lo), top: 42, transform: 'translateX(-50%)', fontSize: 16, fontWeight: 700, color: '#001a4d', whiteSpace: 'nowrap' }}>mín {f.lo}</div>}
                {f.tipo === 'est' && <div style={{ position: 'absolute', left: pc(f.hi), top: 42, transform: 'translateX(-50%)', fontSize: 16, fontWeight: 700, color: '#001a4d', whiteSpace: 'nowrap' }}>máx {f.hi}</div>}
                <div style={{ position: 'absolute', left: pc(f.mu), top: 9, transform: 'translateX(-50%)', width: 46, height: 46, boxSizing: 'border-box', borderRadius: '50%', background: f.tipo === 'real' ? '#ffffff' : G, border: '3px solid ' + G, color: f.tipo === 'real' ? G : '#fff', fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{f.mu}</div>
              </div>
            </div>
          );
        })}
      </div>
      {metodo && (
        <div style={{ marginTop: 12 }}>
          <button onClick={function() { setVerMetodo(!verMetodo); }} aria-expanded={verMetodo} style={{ background: '#fff', border: '2px solid #8b1e1e', color: '#8b1e1e', borderRadius: 6, padding: '10px 16px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><Info size={18} /> {verMetodo ? 'Ocultar: en qué se respalda ▲' : 'En qué se respalda ▼'}</button>
        </div>
      )}
      {metodo && verMetodo && (
        <div style={{ marginTop: 10, background: '#ffffffaa', border: '1px solid #b6905466', borderRadius: 8, padding: '12px 14px', fontSize: 16, lineHeight: 1.6, color: '#1a1a1a' }}>
          <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 0.5, textTransform: 'uppercase', color: '#8b1e1e', marginBottom: 4 }}>En qué se respalda</div>
          <div><strong>Método:</strong> suavizado exponencial simple del ritmo diario (homicidios dolosos por día) de {metodo.n} meses completos. Es un modelo estadístico, no una opinión.</div>
          <div><strong>Fórmula del nivel:</strong> nivel nuevo = α × ritmo del mes + (1 − α) × nivel anterior, con α = {metodo.alfa} (el valor que menos se equivocó con la propia historia).</div>
          <div><strong>Estimado del mes</strong> = nivel × días del mes.</div>
          <div><strong>Rango (mín. a máx.)</strong> = estimado ± 1.28 × σ × días del mes, con σ = {metodo.sigma.toFixed(2)} homicidios por día (error típico pasado). El 1.28 equivale al 80 %: 8 de cada 10 veces el mes cae dentro del rango.</div>
          {metodo.respaldo && metodo.respaldo.de > 0 && <div><strong>Comprobación:</strong> aplicado a los últimos {metodo.respaldo.de} meses, el rango acertó en {metodo.respaldo.cubiertos} de {metodo.respaldo.de}; error promedio de unos {Math.max(1, Math.round(metodo.respaldo.mae))} homicidios al mes.</div>}
          <div style={{ color: '#1a1a1a' }}>Es una referencia con base en los meses anteriores: no es una meta ni una certeza, y no considera hechos extraordinarios.</div>
        </div>
      )}
    </div>
  );
}

function GraficaProyeccion({ reales, parcial, futuros, uid }) {
  var idRayado = 'rayado-' + (uid || 'a');
  var cols = reales.map(function(r) { return { tipo: 'real', clave: r.clave, n: r.n }; });
  if (parcial) cols.push({ tipo: 'parcial', clave: parcial.clave, n: parcial.nActual, cierre: parcial.cierre, lo: parcial.lo, hi: parcial.hi });
  futuros.forEach(function(f) { cols.push({ tipo: 'futuro', clave: f.clave, mu: f.mu, lo: f.lo, hi: f.hi }); });
  var W = 900, H = 330, pl = 14, pr = 14, pt = 46, pb = 74;
  var max = Math.max.apply(null, cols.map(function(c) { return c.hi != null ? c.hi : c.n; }).concat([1])) * 1.1;
  var paso = (W - pl - pr) / cols.length, bw = Math.min(46, paso * 0.62), base = H - pb;
  var y = function(v) { return pt + (H - pt - pb) * (1 - v / max); };
  var iFut = cols.findIndex(function(c) { return c.tipo === 'futuro'; });
  var grupos = cols.reduce(function(g, c, i) { var a = c.clave.slice(0, 4), u = g[g.length - 1]; if (u && u.a === a) u.n++; else g.push({ a: a, n: 1, i: i }); return g; }, []);
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} style={{ width: '100%', display: 'block' }} role="img" aria-label="Casos por mes reales y proyección de los próximos meses">
      <defs>
        <pattern id={idRayado} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
          <rect width="7" height="7" fill="#f5ede0" /><line x1="0" y1="0" x2="0" y2="7" stroke="#b69054" strokeWidth="2.4" />
        </pattern>
      </defs>
      <line x1={pl} y1={base} x2={W - pr} y2={base} stroke="#d9d9d9" strokeWidth="1.5" />
      {iFut > 0 && <line x1={pl + iFut * paso} y1={pt - 22} x2={pl + iFut * paso} y2={base + 44} stroke="#b69054" strokeWidth="2" strokeDasharray="6 5" />}
      {iFut > 0 && <text x={pl + iFut * paso + 8} y={pt - 8} fontSize="16" fontWeight="800" fill="#001a4d">Estimado</text>}
      {cols.map(function(c, i) {
        var cx = pl + i * paso + paso / 2;
        var val = c.tipo === 'futuro' ? c.mu : c.n;
        return (
          <g key={i}>
            {c.tipo === 'parcial' && <rect x={cx - bw / 2} y={y(c.cierre)} width={bw} height={Math.max(0, base - y(c.cierre))} fill={'url(#' + idRayado + ')'} stroke="#8b1e1e" strokeWidth="2" strokeDasharray="5 4" rx="4" />}
            <rect x={cx - bw / 2} y={y(val)} width={bw} height={Math.max(3, base - y(val))} fill={c.tipo === 'futuro' ? 'url(#' + idRayado + ')' : c.tipo === 'parcial' ? '#8b1e1e' : '#8b1e1e'} stroke={c.tipo === 'futuro' ? '#b69054' : 'none'} strokeWidth="2" rx="4" />
            {c.hi != null && (
              <g stroke="#001a4d" strokeWidth="2.5" strokeLinecap="round">
                <line x1={cx + bw / 2 + 9} y1={y(c.hi)} x2={cx + bw / 2 + 9} y2={y(c.lo)} />
                <line x1={cx + bw / 2 + 4} y1={y(c.hi)} x2={cx + bw / 2 + 14} y2={y(c.hi)} />
                <line x1={cx + bw / 2 + 4} y1={y(c.lo)} x2={cx + bw / 2 + 14} y2={y(c.lo)} />
              </g>
            )}
            {c.tipo === 'futuro' && (base - y(val)) >= 30
              ? <text x={cx} y={y(val) + 22} textAnchor="middle" fontSize="19" fontWeight="800" fill="#001a4d">{val}</text>
              : <text x={cx} y={y(c.tipo === 'parcial' ? c.cierre : val) - 9} textAnchor="middle" fontSize="19" fontWeight="800" fill="#1a1a1a">{c.tipo === 'parcial' ? '≈' + c.cierre : val}</text>}
            <text x={cx} y={base + 22} textAnchor="middle" fontSize="16" fontWeight="600" fill="#1a1a1a">{abrevMes(c.clave)}</text>
            {c.tipo !== 'real' && c.hi != null && <text x={cx} y={base + 40} textAnchor="middle" fontSize="16" fill="#001a4d">{c.lo + '–' + c.hi}</text>}
          </g>
        );
      })}
      {grupos.map(function(g, k) { var x1 = pl + g.i * paso + 4, x2 = pl + (g.i + g.n) * paso - 4; return (
        <g key={k}><line x1={x1} y1={H - 14} x2={x2} y2={H - 14} stroke="#b69054" strokeWidth="2" /><text x={(x1 + x2) / 2} y={H + 1} textAnchor="middle" fontSize="16" fontWeight="700" fill="#001a4d">{g.a}</text></g>
      ); })}
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Estadística del mes: las tres categorías por separado, como las lleva la estadística mensual del regional
// (homicidios dolosos · homicidios culposos · muertes no constitutivas de delito), por sector y con totales.
// ---------------------------------------------------------------------------------------------------------
function EstadisticaMes({ dolosos, pendientes, culposos, rol, usuarioId, onCorte }) {
  var [mes, setMes] = useState(null);
  var [verSector, setVerSector] = useState(false);
  var [bajando, setBajando] = useState(false);
  var [errExcel, setErrExcel] = useState('');
  var [planilla, setPlanilla] = useState(null);      // { sector: { d, c, n } } de la planilla del coordinador (si ya se capturó)
  var [editando, setEditando] = useState(false);
  var [borrador, setBorrador] = useState({});
  var [msgP, setMsgP] = useState(null);
  var [guardandoP, setGuardandoP] = useState(false);
  var base = [];
  dolosos.forEach(function(p) { base.push({ f: String(p.fecha || '').slice(0, 7), s: p.sector || 'Sin sector', c: 'd' }); });
  culposos.forEach(function(p) { base.push({ f: String(p.fecha || '').slice(0, 7), s: p.sector || 'Sin sector', c: 'c' }); });
  pendientes.forEach(function(p) { base.push({ f: String(p.fecha || '').slice(0, 7), s: p.sector || 'Sin sector', c: 'n' }); });
  var claves = Array.from(new Set(base.map(function(x) { return x.f; }).filter(Boolean))).sort().slice(-6);
  var m = claves.length ? (mes && claves.indexOf(mes) >= 0 ? mes : claves[claves.length - 1]) : null;
  var puedeEditar = rol === 'mando' || rol === 'regional';

  useEffect(function() {
    var vivo = true;
    setPlanilla(null); setEditando(false); setMsgP(null);
    if (!m || !puedeEditar) return function() { vivo = false; };
    supabase.from('planilla_mensual').select('sector, dolosos, culposos, no_constitutivas').eq('mes', m).then(function(r) {
      if (!vivo || !r || r.error || !r.data || !r.data.length) return;
      var o = {}; r.data.forEach(function(x) { o[x.sector] = { d: x.dolosos, c: x.culposos, n: x.no_constitutivas }; });
      setPlanilla(o);
    }, function() {});
    return function() { vivo = false; };
  }, [m, puedeEditar]);

  if (!m) return null;
  var cuenta = {}, tot = { d: 0, c: 0, n: 0 };
  base.forEach(function(x) { if (x.f !== m) return; var r = cuenta[x.s] || (cuenta[x.s] = { d: 0, c: 0, n: 0 }); r[x.c]++; tot[x.c]++; });
  var sectores = Object.keys(cuenta);
  if (planilla) Object.keys(planilla).forEach(function(s) { if (sectores.indexOf(s) < 0) sectores.push(s); });
  var suma = function(s) { var r = cuenta[s] || { d: 0, c: 0, n: 0 }; return r.d + r.c + r.n; };
  var filas = sectores.sort(function(a, b) { return suma(b) - suma(a) || (a < b ? -1 : 1); });
  var totP = null;
  if (planilla) { totP = { d: 0, c: 0, n: 0 }; Object.keys(planilla).forEach(function(s) { totP.d += planilla[s].d || 0; totP.c += planilla[s].c || 0; totP.n += planilla[s].n || 0; }); }
  var bajar = function() {
    setBajando(true); setErrExcel('');
    Promise.resolve(descargarMes('Región Acapulco', m)).catch(function(e) { setErrExcel('No se pudo generar el Excel: ' + (e && e.message ? e.message : e)); }).then(function() { setBajando(false); });
  };
  var abrirCaptura = function() {
    var b = {};
    SECTORES_LISTA.concat(sectores.filter(function(s) { return SECTORES_LISTA.indexOf(s) < 0; })).forEach(function(s) { var p = planilla && planilla[s]; b[s] = { d: p && p.d != null ? String(p.d) : '', c: p && p.c != null ? String(p.c) : '', n: p && p.n != null ? String(p.n) : '' }; });
    setBorrador(b); setEditando(true); setVerSector(true); setMsgP(null);
  };
  var guardarPlanilla = function() {
    var num = function(x) { return x === '' || x == null ? null : Math.max(0, parseInt(x, 10) || 0); };
    var filasP = Object.keys(borrador).filter(function(s) { var b = borrador[s]; return b.d !== '' || b.c !== '' || b.n !== ''; })
      .map(function(s) { var b = borrador[s]; var f = { mes: m, sector: s, dolosos: num(b.d), culposos: num(b.c), no_constitutivas: num(b.n), updated_at: new Date().toISOString() }; if (usuarioId) f.capturado_por = usuarioId; return f; });
    if (!filasP.length) { setMsgP({ ok: false, t: 'Escribe al menos un número de la planilla.' }); return; }
    setGuardandoP(true);
    supabase.from('planilla_mensual').upsert(filasP, { onConflict: 'mes,sector' }).then(function(r) {
      setGuardandoP(false);
      if (r && r.error) { setMsgP({ ok: false, t: /does not exist|no existe/i.test(r.error.message) ? 'Falta crear la tabla: corre planilla_mensual.sql en Supabase.' : 'No se pudo guardar: ' + r.error.message }); return; }
      var o = {}; filasP.forEach(function(f) { o[f.sector] = { d: f.dolosos, c: f.culposos, n: f.no_constitutivas }; });
      setPlanilla(o); setEditando(false); setMsgP({ ok: true, t: 'Planilla guardada. Las diferencias aparecen en rojo.' });
    }, function(e) { setGuardandoP(false); setMsgP({ ok: false, t: 'No se pudo guardar: ' + (e && e.message ? e.message : e) }); });
  };
  var col = function(n, etq, color) { return (
    <div style={{ flex: '1 1 110px', minWidth: 100, textAlign: 'center' }}>
      <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.05, color: color }}>{n}</div>
      <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 2 }}>{etq}</div>
    </div>
  ); };
  var celda = { padding: '6px 8px', textAlign: 'right', fontSize: 16, borderTop: '1px solid #d9d9d9', verticalAlign: 'top' };
  // Una celda del sistema; si hay planilla, debajo va su cifra y la diferencia (verde ✓ si cuadra, rojo si no)
  var cel = function(s, p) {
    if (p == null || !planilla) return <td style={celda}>{s || ''}</td>;
    var dif = s - p;
    return (
      <td style={celda}>
        <div>{s}</div>
        {dif === 0 ? <div style={{ fontSize: 16, fontWeight: 800, color: '#001a4d' }}>✓ planilla {p}</div> : <div style={{ fontSize: 16, fontWeight: 800, color: '#8b1e1e' }}>planilla {p} · {dif > 0 ? '+' : '−'}{Math.abs(dif)}</div>}
      </td>
    );
  };
  var campoP = function(s, k) { return (
    <td style={{ ...celda, padding: '4px 6px' }}>
      <input type="number" min="0" inputMode="numeric" aria-label={'Planilla ' + s + ' ' + k} value={borrador[s] ? borrador[s][k] : ''}
        onChange={function(e) { var v = e.target.value; setBorrador(function(b) { var n = Object.assign({}, b); n[s] = Object.assign({}, n[s]); n[s][k] = v; return n; }); }}
        style={{ width: 62, padding: '6px 8px', fontSize: 16, border: '1.5px solid #b69054', borderRadius: 6, textAlign: 'right', boxSizing: 'border-box' }} />
    </td>
  ); };
  var filasEdicion = editando ? Object.keys(borrador) : [];
  return (
    <div style={{ marginTop: 12 }}>
      <PostIt titulo={'Estadística de ' + mesLargo(m)} fondo={PIT_ORO}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '2px 0 10px' }}>
          {claves.map(function(k) { return (
            <button key={k} onClick={function() { setMes(k); }} aria-pressed={k === m}
              style={{ padding: '10px 12px', borderRadius: 14, fontSize: 16, fontWeight: 700, cursor: 'pointer', minHeight: 44, border: k === m ? '2px solid #8b1e1e' : '1.5px solid #d9d9d9', background: k === m ? '#8b1e1e' : '#fff', color: k === m ? '#fff' : '#1a1a1a' }}>{abrevMes(k)} {k.slice(2, 4)}</button>
          ); })}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {col(tot.d, 'Homicidios dolosos', '#8b1e1e')}
          {col(tot.c, 'Homicidios culposos', '#001a4d')}
          {col(tot.n, 'No constitutivas de delito', '#1a1a1a')}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <button onClick={function() { setVerSector(!verSector); }} aria-expanded={verSector} style={{ background: 'none', border: '2px solid #8b1e1e', color: '#8b1e1e', borderRadius: 6, padding: '10px 16px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><BarChart3 size={18} /> {verSector ? 'Ocultar por sector ▲' : 'Ver por sector ▼'}</button>
          <button onClick={bajar} disabled={bajando} style={{ background: '#8b1e1e', border: '2px solid #8b1e1e', color: '#fff', borderRadius: 6, padding: '10px 16px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, opacity: bajando ? 0.6 : 1 }}><Download size={18} /> {bajando ? 'Generando…' : 'Descargar Excel del mes'}</button>
          {onCorte && <button onClick={function() { onCorte(m); }} style={{ background: 'none', border: '2px solid #001a4d', color: '#001a4d', borderRadius: 6, padding: '10px 16px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><FileText size={18} /> Corte de una página</button>}
          {puedeEditar && !editando && <button onClick={abrirCaptura} style={{ background: 'none', border: '2px solid #b69054', color: '#001a4d', borderRadius: 6, padding: '10px 16px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><FileText size={18} /> {planilla ? 'Editar planilla' : 'Comparar con la planilla'}</button>}
        </div>
        {errExcel && <div style={{ fontSize: 16, color: '#8b1e1e', marginTop: 6 }}>{errExcel}</div>}
        {msgP && <div role="status" style={{ fontSize: 16, fontWeight: 700, marginTop: 8, color: msgP.ok ? '#001a4d' : '#8b1e1e' }}>{msgP.t}</div>}
        {planilla && !editando && <div style={{ fontSize: 16, color: '#001a4d', marginTop: 6 }}>Comparado con la planilla del coordinador: debajo de cada cifra va la de la planilla y la diferencia.</div>}
        {verSector && !editando && (
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 360 }}>
              <thead><tr style={{ fontSize: 16, color: '#001a4d' }}>
                <th style={{ textAlign: 'left', padding: '4px 8px' }}>Sector</th><th style={{ padding: '4px 8px', textAlign: 'right' }}>Dolosos</th><th style={{ padding: '4px 8px', textAlign: 'right' }}>Culposos</th><th style={{ padding: '4px 8px', textAlign: 'right' }}>No const.</th>
              </tr></thead>
              <tbody>
                {filas.map(function(s) { var r = cuenta[s] || { d: 0, c: 0, n: 0 }, p = planilla && planilla[s]; return (
                  <tr key={s}><td style={{ ...celda, textAlign: 'left', fontWeight: 700 }}>{s}</td>{cel(r.d, p ? p.d : null)}{cel(r.c, p ? p.c : null)}{cel(r.n, p ? p.n : null)}</tr>
                ); })}
                <tr><td style={{ ...celda, textAlign: 'left', fontWeight: 800 }}>Total</td>{[['d'], ['c'], ['n']].map(function(k) { var s = tot[k[0]], p = totP ? totP[k[0]] : null; return <td key={k[0]} style={{ ...celda, fontWeight: 800 }}><div>{s}</div>{p != null && (s === p ? <div style={{ fontSize: 16, color: '#001a4d' }}>✓ planilla {p}</div> : <div style={{ fontSize: 16, color: '#8b1e1e' }}>planilla {p} · {s - p > 0 ? '+' : '−'}{Math.abs(s - p)}</div>)}</td>; })}</tr>
              </tbody>
            </table>
          </div>
        )}
        {editando && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#001a4d', marginBottom: 6 }}>Captura los números de la planilla del coordinador ({mesLargo(m)}). Deja en blanco lo que no traiga.</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 360 }}>
                <thead><tr style={{ fontSize: 16, color: '#001a4d' }}>
                  <th style={{ textAlign: 'left', padding: '4px 8px' }}>Sector</th><th style={{ padding: '4px 8px', textAlign: 'right' }}>Dolosos</th><th style={{ padding: '4px 8px', textAlign: 'right' }}>Culposos</th><th style={{ padding: '4px 8px', textAlign: 'right' }}>No const.</th>
                </tr></thead>
                <tbody>
                  {filasEdicion.map(function(s) { return <tr key={s}><td style={{ ...celda, textAlign: 'left', fontWeight: 700 }}>{s}</td>{campoP(s, 'd')}{campoP(s, 'c')}{campoP(s, 'n')}</tr>; })}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
              <button onClick={guardarPlanilla} disabled={guardandoP} style={{ background: '#8b1e1e', border: '2px solid #8b1e1e', color: '#fff', borderRadius: 6, padding: '10px 18px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, opacity: guardandoP ? 0.6 : 1 }}><Save size={18} /> {guardandoP ? 'Guardando…' : 'Guardar planilla'}</button>
              <button onClick={function() { setEditando(false); setMsgP(null); }} style={{ background: 'none', border: '2px solid #d9d9d9', color: '#1a1a1a', borderRadius: 6, padding: '10px 18px', fontSize: 16, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><X size={18} /> Cancelar</button>
            </div>
          </div>
        )}
      </PostIt>
    </div>
  );
}

// "Dónde": mosaico por sector (más oscuro = más casos) con el cambio de lo que va del año contra el mismo periodo del año anterior
var NOMBRE_CORTO = { 'Coyuca de Benítez': 'Coyuca', 'Barrios Históricos': 'Barrios', 'Costa Azul': 'C. Azul', 'Renacimiento': 'Renac.' };
function MosaicoSectores({ items, ytd, sinCasos, anioAct, hastaMes }) {
  var max = Math.max.apply(null, items.map(function(i) { return i[1]; }).concat([1]));
  var color = function(n) { var r = n / max; return r < 0.2 ? ['#f5f5f5', '#001a4d'] : r < 0.4 ? ['#f5f5f5', '#001a4d'] : r < 0.6 ? ['#8b1e1e', '#001a4d'] : r < 0.8 ? ['#8b1e1e', '#ffffff'] : ['#8b1e1e', '#ffffff']; };
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 6 }}>
        {items.map(function(it) {
          var c = color(it[1]), y = ytd[it[0]], aviso = sinCasos.some(function(s) { return s.sector === it[0]; });
          var pct = y && y.a0 > 0 ? Math.round((y.a1 / y.a0 - 1) * 100) : null;
          return (
            <div key={it[0]} title={it[0] + (pct !== null ? ': ' + y.a1 + ' en lo que va de ' + anioAct + ' contra ' + y.a0 + ' del mismo periodo de ' + (anioAct - 1) : '') + (aviso ? ' (sin casos recientes: revisar la captura)' : '')}
              style={{ background: c[0], color: c[1], borderRadius: 8, padding: '8px 4px', textAlign: 'center', minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{NOMBRE_CORTO[it[0]] || it[0]}{aviso ? ' ⚠' : ''}</div>
              <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.1 }}>{it[1]}</div>
              {pct !== null && <div style={{ fontSize: 16, fontWeight: 700 }}>{pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}% vs {anioAct - 1}</div>}
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8, fontSize: 16, color: '#001a4d', flexWrap: 'wrap' }}>
        <span>menos</span>
        {['#f5f5f5', '#f5f5f5', '#8b1e1e', '#8b1e1e', '#8b1e1e'].map(function(c) { return <span key={c} style={{ width: 18, height: 10, background: c, borderRadius: 2, display: 'inline-block' }} />; })}
        <span>más</span>
        {hastaMes > 0 && <span style={{ marginLeft: 8 }}>· el % compara enero–{ABR_MES[hastaMes - 1].toLowerCase()} {anioAct} con {anioAct - 1}</span>}
      </div>
    </div>
  );
}

// "Por sector": una mini gráfica de los últimos 12 meses de cada sector, todas con la misma escala vertical para poder compararlas
function TendenciaSectores({ series }) {
  var max = Math.max.apply(null, series.map(function(s) { return Math.max.apply(null, s[1]); }).concat([1]));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
      {series.map(function(s) { var total = s[1].reduce(function(a, b) { return a + b; }, 0); return (
        <div key={s[0]} style={{ background: '#ffffffaa', borderRadius: 8, padding: '8px 10px', minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#001a4d', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s[0]}</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#8b1e1e', lineHeight: 1.1 }}>{total}</div>
          <MiniLinea valores={s[1].concat([max]).slice(0, s[1].length)} techo={max} />
        </div>
      ); })}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Corte mensual de una página (para el Fiscal): se imprime o se guarda como PDF desde el navegador.
// Se dibuja como una capa aparte para que, al imprimir, solo salga esta hoja.
// ---------------------------------------------------------------------------------------------------------
var CSS_CORTE = '@media print { body > *:not(.corte-overlay) { display: none !important; } .corte-overlay { position: static !important; background: #fff !important; padding: 0 !important; overflow: visible !important; } .corte-pantalla { display: none !important; } .corte-pagina { width: 210mm !important; height: 296mm !important; min-height: 0 !important; max-width: none !important; box-shadow: none !important; margin: 0 !important; overflow: hidden !important; } @page { size: A4 portrait; margin: 0; } * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } }';
function CorteMensual({ mes, dolosos, pendientes, culposos, mesesHist, proyeccion, proyInicio, sinCasos, pendViejos, ahora, onCerrar }) {
  useEffect(function() {
    var f = function(e) { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', f);
    return function() { document.removeEventListener('keydown', f); };
  }, [onCerrar]);
  var delMes = function(l) { return l.filter(function(p) { return String(p.fecha || '').slice(0, 7) === mes; }); };
  var d = delMes(dolosos), c = delMes(culposos), n = delMes(pendientes);
  var cuenta = {};
  [[d, 'd'], [c, 'c'], [n, 'n']].forEach(function(par) { par[0].forEach(function(p) { var s = p.sector || 'Sin sector'; var r = cuenta[s] || (cuenta[s] = { d: 0, c: 0, n: 0 }); r[par[1]]++; }); });
  var filas = Object.keys(cuenta).sort(function(a, b) { var A = cuenta[a], B = cuenta[b]; return (B.d + B.c + B.n) - (A.d + A.c + A.n) || (a < b ? -1 : 1); });
  var buscar = function(k) { return mesesHist.filter(function(m) { return m.clave === k; })[0] || null; };
  var mm = buscar(mes), prev = buscar(sumarMes(mes, -1)), ant = buscar(sumarMes(mes, -12));
  var tasa = function(x) { return x && x.dias ? x.n / x.dias : null; };
  var cambio = function(a, b) { return a !== null && b !== null && b > 0 ? Math.round((a / b - 1) * 100) : null; };
  var vsPrev = mm && prev ? cambio(tasa(mm), tasa(prev)) : null;
  var vsAnio = mm && ant ? cambio(tasa(mm), tasa(ant)) : null;
  var flecha = function(p) { return (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p) + '%'; };
  var medios = {};
  d.forEach(function(p) { var k = p.medio || clasificarDelito(p.delito).medio; medios[k] = (medios[k] || 0) + 1; });
  var topMedios = Object.keys(medios).map(function(k) { return [k, medios[k]]; }).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 4);
  var sem = [0, 0, 0, 0, 0];
  d.forEach(function(p) { var dia = Number(String(p.fecha).slice(8, 10)); sem[Math.min(4, Math.floor((dia - 1) / 7))]++; });
  var semMax = Math.max.apply(null, sem.concat([1]));
  var sig = sumarMes(mes, 1), pr = null;
  if (proyeccion && proyeccion.listo) {
    if (proyeccion.parcial && proyeccion.parcial.clave === sig) pr = { t: 'cierre', lo: proyeccion.parcial.lo, hi: proyeccion.parcial.hi, mu: proyeccion.parcial.cierre, lleva: proyeccion.parcial.nActual, dias: proyeccion.parcial.dias };
    else { var f = proyeccion.futuros.filter(function(x) { return x.clave === sig; })[0]; if (f) pr = { t: 'estimado', lo: f.lo, hi: f.hi, mu: f.mu }; }
  }
  var dos = function(x) { return String(x).padStart(2, '0'); };
  var generado = dos(ahora.getDate()) + '/' + dos(ahora.getMonth() + 1) + '/' + ahora.getFullYear() + ' a las ' + dos(ahora.getHours()) + ':' + dos(ahora.getMinutes());
  var tdn = { padding: '0 6px', textAlign: 'right', fontSize: 16, borderTop: '1px solid #d9d9d9' };
  var cifra = function(num, etq, color, extra, peso) { return (
    <div style={{ flex: peso || 1, textAlign: 'center', padding: '4px 4px', border: '1px solid #d9d9d9', borderRadius: 8 }}>
      <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.05, color: color }}>{num}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#1a1a1a' }}>{etq}</div>
      {extra}
    </div>
  ); };
  var titulo = function(t) { return <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: '#001a4d', borderBottom: '3px solid #b69054', paddingBottom: 1, margin: '7px 0 4px' }}>{t}</div>; };
  var MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var fechaLarga = ahora.getDate() + ' de ' + MESES_L[ahora.getMonth()] + ' de ' + ahora.getFullYear();
  var claveHoy = ahora.getFullYear() + '-' + dos(ahora.getMonth() + 1);
  var mesAbierto = mes === claveHoy && ahora.getDate() < diasDelMes(mes);
  var ini12 = sumarMes(mes, -11);
  var tiene12 = mesesHist.some(function(m) { return m.clave <= ini12; });
  var porMun = {};
  Object.keys(POBLACION_INEGI).forEach(function(k) { porMun[k] = { mes: 0, a12: 0 }; });
  dolosos.forEach(function(p) { var r = porMun[p.municipio]; if (!r) return; var m = String(p.fecha || '').slice(0, 7); if (m === mes) r.mes++; if (m >= ini12 && m <= mes) r.a12++; });
  var popTotal = 0, mesTotal = 0, a12Total = 0;
  Object.keys(POBLACION_INEGI).forEach(function(k) { popTotal += POBLACION_INEGI[k]; mesTotal += porMun[k].mes; a12Total += porMun[k].a12; });
  var tasa100 = function(n, pob) { return (n / pob * 100000).toFixed(1); };
  var miles = function(x) { return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var cumplio = proyInicio ? (d.length >= proyInicio.lo && d.length <= proyInicio.hi) : null;
  var escala = proyInicio ? Math.max(proyInicio.hi, d.length, 1) * 1.08 : 1;
  return createPortal(
    <div className="corte-overlay" role="dialog" aria-modal="true" aria-label={'Corte mensual de ' + mesLargo(mes)} style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, background: '#f5f5f5', zIndex: 5000, overflowY: 'auto', padding: 16 }}>
      <style>{CSS_CORTE}</style>
      <div className="corte-pantalla" style={{ maxWidth: 794, margin: '0 auto 10px', display: 'flex', gap: 10, justifyContent: 'flex-end', alignItems: 'center' }}>
        <span style={{ flex: 1, fontSize: 16, color: '#001a4d' }}>Vista previa de la hoja. Al imprimir solo sale esta página.</span>
        <button onClick={function() { window.print(); }} style={{ background: '#8b1e1e', border: '2px solid #8b1e1e', color: '#fff', borderRadius: 6, padding: '10px 18px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><Printer size={18} /> Imprimir o guardar como PDF</button>
        <button onClick={onCerrar} style={{ background: '#fff', border: '2px solid #8b1e1e', color: '#8b1e1e', borderRadius: 6, padding: '10px 18px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><X size={18} /> Cerrar</button>
      </div>
      <div className="corte-pagina" style={{ width: 794, minHeight: 1123, maxWidth: '100%', margin: '0 auto', background: '#fff', fontFamily: 'Arial, Helvetica, sans-serif', fontSize: 16, color: '#1a1a1a', boxSizing: 'border-box', boxShadow: '0 2px 10px rgba(0,0,0,0.18)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ position: 'relative', height: 66 }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 25, height: 8, background: '#002060' }} />
          <img src="/membrete-encabezado.jpg" alt="Fiscalía General del Estado de Guerrero" style={{ position: 'relative', height: 66, width: 'auto', display: 'block', background: '#ffffff', marginLeft: 36 }} />
        </div>
        <div style={{ flex: 1, padding: '2px 36px 0' }}>
        <div style={{ textAlign: 'right', fontWeight: 700, fontSize: 16, lineHeight: 1.3 }}>
          <div>FISCALÍA GENERAL DEL ESTADO DE GUERRERO</div>
          <div>COORDINACIÓN GENERAL DE LA POLICÍA MINISTERIAL DEL ESTADO</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 16, marginTop: 2 }}><strong>ASUNTO:</strong> Corte mensual de homicidios · {mesLargo(mes)} · Región Acapulco</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 2 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>"2026, AÑO DE MARGARITA MAZA PARADA"</span>
          <span style={{ fontSize: 16 }}>Acapulco de Juárez, Guerrero, a {fechaLarga}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          {cifra(d.length, 'Homicidios dolosos', '#8b1e1e', (vsPrev !== null || vsAnio !== null) && (
            <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 2, lineHeight: 1.2 }}>
              <span>Por día: </span>
              {vsPrev !== null && <span>{flecha(vsPrev)} vs {abrevMes(sumarMes(mes, -1)).toLowerCase()}</span>}
              {vsPrev !== null && vsAnio !== null && <span> · </span>}
              {vsAnio !== null && <span>{flecha(vsAnio)} vs {abrevMes(sumarMes(mes, -12)).toLowerCase()} {sumarMes(mes, -12).slice(2, 4)}</span>}
            </div>
          ), 1.9)}
          {cifra(c.length, 'Homicidios culposos', '#001a4d')}
          {cifra(n.length, 'No constitutivas', '#1a1a1a')}
        </div>
        {titulo('Por sector')}
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ fontSize: 16, color: '#001a4d' }}>
            <th style={{ textAlign: 'left', padding: '1px 6px' }}>Sector</th><th style={{ textAlign: 'right', padding: '2px 6px' }}>Dolosos</th><th style={{ textAlign: 'right', padding: '2px 6px' }}>Culposos</th><th style={{ textAlign: 'right', padding: '2px 6px' }}>No constitutivas</th>
          </tr></thead>
          <tbody>
            {filas.map(function(s) { var r = cuenta[s]; return <tr key={s}><td style={{ ...tdn, textAlign: 'left', fontWeight: 700 }}>{s}</td><td style={{ ...tdn, fontWeight: 700 }}>{r.d || ''}</td><td style={tdn}>{r.c || ''}</td><td style={tdn}>{r.n || ''}</td></tr>; })}
            <tr><td style={{ ...tdn, textAlign: 'left', fontWeight: 800, borderTop: '2px solid #b69054' }}>Total</td><td style={{ ...tdn, fontWeight: 800, borderTop: '2px solid #b69054' }}>{d.length}</td><td style={{ ...tdn, fontWeight: 800, borderTop: '2px solid #b69054' }}>{c.length}</td><td style={{ ...tdn, fontWeight: 800, borderTop: '2px solid #b69054' }}>{n.length}</td></tr>
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            {titulo('Cómo')}
            {topMedios.length === 0 ? <div style={{ color: '#1a1a1a' }}>Sin homicidios dolosos en el mes.</div> : topMedios.map(function(m) { return (
              <div key={m[0]} style={{ display: 'flex', justifyContent: 'space-between', padding: '1px 0', fontSize: 16 }}><span>{m[0]}</span><strong>{m[1]} · {Math.round(m[1] / d.length * 100)}%</strong></div>
            ); })}
          </div>
          <div style={{ flex: 1 }}>
            {titulo('Semana a semana')}
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height: 62 }}>
              {sem.map(function(x, i) { return (
                <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 16 }}>
                  <div style={{ fontWeight: 700, lineHeight: '16px' }}>{x}</div>
                  <div style={{ background: '#8b1e1e', height: Math.max(2, Math.round(x / semMax * 40)), borderRadius: '3px 3px 0 0' }} />
                  <div style={{ color: '#1a1a1a', fontSize: 16 }}>{['1–7', '8–14', '15–21', '22–28', '29–31'][i]}</div>
                </div>
              ); })}
            </div>
          </div>
        </div>
        {proyInicio && (<div>
          {titulo('Proyección de ' + mesLargo(mes).split(' ')[0] + ': ' + (cumplio ? 'se cumplió' : 'fuera del rango'))}
          <div style={{ border: '2px solid ' + (cumplio ? '#001a4d' : '#8b1e1e'), borderRadius: 8, padding: '4px 14px' }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>
              Al iniciar el mes se esperaban entre <strong>{proyInicio.lo}</strong> y <strong>{proyInicio.hi}</strong> homicidios dolosos (lo más probable: <strong>{proyInicio.mu}</strong>).{' '}
              {mesAbierto ? 'Al corte del ' + ahora.getDate() + ' de ' + MESES_L[ahora.getMonth()] : 'Al cierre del mes'} {mesAbierto ? 'van' : 'hubo'} <strong>{d.length}</strong>: <strong style={{ color: cumplio ? '#001a4d' : '#8b1e1e' }}>{cumplio ? 'dentro del rango esperado' : 'fuera del rango esperado'}</strong>.
            </div>
            <div style={{ position: 'relative', height: 26, marginTop: 4 }}>
              <div style={{ position: 'absolute', top: 8, left: 0, right: 0, height: 10, background: '#f5f5f5', borderRadius: 5 }} />
              <div style={{ position: 'absolute', top: 8, height: 10, left: (proyInicio.lo / escala * 100) + '%', width: ((proyInicio.hi - proyInicio.lo) / escala * 100) + '%', background: '#b69054', borderRadius: 5 }} />
              <div style={{ position: 'absolute', top: 3, height: 20, width: 3, left: (proyInicio.mu / escala * 100) + '%', background: '#001a4d' }} />
              <div style={{ position: 'absolute', top: 1, left: 'calc(' + (d.length / escala * 100) + '% - 12px)', width: 24, height: 24, borderRadius: 12, background: '#8b1e1e', border: '2px solid #fff', boxSizing: 'border-box' }} />
            </div>
            <div style={{ fontSize: 16, display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}><span>mín {proyInicio.lo}</span><span>● real {d.length} · | más probable {proyInicio.mu}</span><span>máx {proyInicio.hi}</span></div>
          </div>
        </div>)}
        {pr && (<div>
          {titulo('Proyección de ' + mesLargo(sig).split(' ')[0])}
          <div style={{ fontSize: 16.5 }}>
            {pr.t === 'cierre'
              ? <span><strong style={{ textTransform: 'capitalize' }}>{mesLargo(sig)}</strong> cerraría con entre <strong>{pr.lo}</strong> y <strong>{pr.hi}</strong> homicidios dolosos (lo más probable: <strong>{pr.mu} homicidios dolosos</strong>); lleva {pr.lleva} en {pr.dias} días.</span>
              : <span><strong style={{ textTransform: 'capitalize' }}>{mesLargo(sig)}</strong>: entre <strong>{pr.lo}</strong> y <strong>{pr.hi}</strong> homicidios dolosos (lo más probable: <strong>{pr.mu} homicidios dolosos</strong>).</span>}
            {' '}{proyeccion.respaldo && proyeccion.respaldo.de > 0 ? <span>El rango acertó en {proyeccion.respaldo.cubiertos} de los últimos {proyeccion.respaldo.de} meses (error ≈ {Math.max(1, Math.round(proyeccion.respaldo.mae))} al mes). </span> : null}<span>Modelo estadístico (80 %): referencia, no una meta.</span>
          </div>
        </div>)}
        {tiene12 && (<div>
          {titulo('Tasa de homicidios dolosos por cada 100 mil habitantes')}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 16 }}>
            <thead><tr style={{ background: '#001a4d', color: '#ffffff' }}>
              <th style={{ padding: '1px 6px', textAlign: 'left' }}>Municipio</th>
              <th style={{ padding: '1px 6px', textAlign: 'right' }}>Habitantes</th>
              <th style={{ padding: '1px 6px', textAlign: 'right' }}>Dolosos {abrevMes(mes).toLowerCase()}</th>
              <th style={{ padding: '1px 6px', textAlign: 'right' }}>Dolosos {abrevMes(ini12).toLowerCase()} {ini12.slice(2, 4)}–{abrevMes(mes).toLowerCase()} {mes.slice(2, 4)}</th>
              <th style={{ padding: '1px 6px', textAlign: 'right' }}>Tasa</th>
            </tr></thead>
            <tbody>
              {Object.keys(POBLACION_INEGI).map(function(k) { return (
                <tr key={k}><td style={{ ...tdn, textAlign: 'left', fontWeight: 700 }}>{k}</td><td style={tdn}>{miles(POBLACION_INEGI[k])}</td><td style={tdn}>{porMun[k].mes}</td><td style={tdn}>{porMun[k].a12}</td><td style={{ ...tdn, fontWeight: 700 }}>{tasa100(porMun[k].a12, POBLACION_INEGI[k])}</td></tr>
              ); })}
              <tr style={{ borderTop: '2px solid #b69054' }}><td style={{ ...tdn, textAlign: 'left', fontWeight: 700 }}>Total</td><td style={{ ...tdn, fontWeight: 700 }}>{miles(popTotal)}</td><td style={{ ...tdn, fontWeight: 700 }}>{mesTotal}</td><td style={{ ...tdn, fontWeight: 700 }}>{a12Total}</td><td style={{ ...tdn, fontWeight: 700 }}>{tasa100(a12Total, popTotal)}</td></tr>
            </tbody>
          </table>
          <div style={{ fontSize: 16, marginTop: 2, fontWeight: 700 }}>Fórmula: tasa = (homicidios dolosos de los últimos 12 meses ÷ habitantes) × 100,000</div>
          <div style={{ fontSize: 16, marginTop: 2 }}>Población: INEGI, Encuesta Intercensal 2025 (Acapulco) y Censo 2020 (Coyuca y San Marcos).</div>
        </div>)}
        <div style={{ marginTop: 6, fontSize: 16, color: '#1a1a1a', lineHeight: 1.25 }}>Culposos y no constitutivas no entran a dolosos. Cifras capturadas por los sectores.<br />Generado el {generado} · Sistema Ministerial FGE Guerrero</div>
        </div>
        <div style={{ padding: '0 36px 10px', textAlign: 'center' }}>
          <img src="/membrete-pie.jpg" alt="" style={{ width: '100%', height: 14, display: 'block', marginBottom: 4 }} />
          <div style={{ fontSize: 16, lineHeight: 1.25 }}>Boulevard René Juárez Cisneros S/N Esq. Juan Jiménez Sánchez, Colonia El Potrerito C.P. 39089, Chilpancingo, Gro. Tel. 747-176-5206</div>
        </div>
      </div>
    </div>, document.body);
}

function BloqueProyeccion({ meses, sinCasos }) {
  var p = proyectar(meses);
  var caja = { marginTop: 30, padding: 18, background: '#f5f5f5', border: '1px solid #d9d9d9', borderRadius: 12 };
  if (!p.listo) {
    return (
      <div className="sin-corte" style={caja}>
        <div style={TITULO_SECCION}>Proyección</div>
        <MedidorMeses n={p.completos} meta={MESES_MIN_PROYECCION} />
        <div style={{ fontSize: 18, color: C.darkBlue, marginTop: 10 }}>Meses completos con datos: <strong>{p.completos} de {MESES_MIN_PROYECCION}</strong></div>
        <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 4, lineHeight: 1.5 }}>La proyección se activa con {MESES_MIN_PROYECCION} meses completos de historia. Con menos, sería una suposición y no un dato en el que un mando pueda apoyarse.</div>
      </div>
    );
  }
  var f1 = p.futuros[0];
  var puntosConf = (p.respaldo.cubiertos < p.respaldo.de * 0.6 ? -1 : 0) + (sinCasos.length > 0 ? -1 : 0);
  var confianza = puntosConf === 0 ? 'Alta' : puntosConf === -1 ? 'Media' : 'Baja';
  var colorConf = puntosConf === 0 ? '#001a4d' : puntosConf === -1 ? '#001a4d' : '#8b1e1e';
  var reales = meses.filter(function(m) { return !m.parcial; }).slice(-12).map(function(m) { return { clave: m.clave, n: m.n }; });
  var t = p.interanual;
  return (
    <div className="sin-corte" style={caja}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ ...TITULO_SECCION, marginBottom: 0 }}>Proyección</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: colorConf }}>Confianza: {confianza}</div>
      </div>
      <div style={{ fontSize: 22, color: C.darkBlue, marginTop: 8, lineHeight: 1.4 }}>
        Para <strong>{mesLargo(f1.clave)}</strong> se esperan entre <strong>{f1.lo}</strong> y <strong>{f1.hi}</strong> casos <span style={{ color: C.gray, fontSize: 18 }}>(lo más probable: {f1.mu})</span>.
      </div>
      {p.parcial && (
        <div style={{ fontSize: 18, color: C.darkBlue, marginTop: 6, lineHeight: 1.45 }}>
          <strong>{mesLargo(p.parcial.clave).split(' ')[0].replace(/^./, function(x) { return x.toUpperCase(); })}</strong> cerraría con unos <strong>{p.parcial.cierre}</strong> casos (lleva {p.parcial.nActual} en {p.parcial.dias} días; entre {p.parcial.lo} y {p.parcial.hi}).
        </div>
      )}
      <div style={{ fontSize: 18, color: C.darkBlue, marginTop: 6, lineHeight: 1.45 }}>
        Ritmo actual: <strong>{p.nivel.toFixed(1)}</strong> casos por día, {Math.abs(Math.round((p.nivel / p.tasaProm12 - 1) * 100))}% {p.nivel >= p.tasaProm12 ? 'más' : 'menos'} que el promedio de los últimos 12 meses: tendencia <strong>{p.tendencia}</strong>.
      </div>
      {t && t.pct !== null && (
        <div style={{ fontSize: 18, color: C.darkBlue, marginTop: 6, lineHeight: 1.45 }}>
          Frente a {t.previo}: de {nombreMes(t.desde).split(' ')[0].toLowerCase()} a {nombreMes(t.hasta).split(' ')[0].toLowerCase()} de {t.anio} hay <strong>{Math.abs(t.pct)}% {t.pct <= 0 ? 'menos' : 'más'}</strong> casos por día que en el mismo periodo ({t.casos} frente a {t.casosPrevio}).
        </div>
      )}
      <div style={{ marginTop: 14 }}><GraficaProyeccion uid="b" reales={reales} parcial={p.parcial} futuros={p.futuros} /></div>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 16, color: '#1a1a1a', marginTop: 6 }}>
        <span><span style={{ display: 'inline-block', width: 14, height: 14, background: '#8b1e1e', borderRadius: 3, verticalAlign: -2, marginRight: 6 }} />Casos reales</span>
        <span><span style={{ display: 'inline-block', width: 14, height: 14, background: 'repeating-linear-gradient(45deg, #b69054 0 2px, #f5ede0 2px 6px)', border: '2px solid #b69054', borderRadius: 3, verticalAlign: -2, marginRight: 6 }} />Estimado (rayado)</span>
        <span><span style={{ display: 'inline-block', width: 3, height: 16, background: '#001a4d', verticalAlign: -3, marginRight: 8 }} />Rango probable (8 de cada 10 veces)</span>
      </div>
      <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 12, lineHeight: 1.5 }}>
        <strong>Qué tan confiable es:</strong> aplicado a los últimos {p.respaldo.de} meses, el rango habría acertado en <strong>{p.respaldo.cubiertos} de {p.respaldo.de}</strong>, con un error promedio de unos <strong>{Math.round(p.respaldo.mae)}</strong> casos por mes.
      </div>
      {sinCasos.length > 0 && (
        <div role="status" style={{ marginTop: 10, background: '#f5ede0', border: '1px solid #b69054', borderRadius: 8, padding: '8px 12px', fontSize: 16, color: '#001a4d', lineHeight: 1.45 }}>
          <strong>Ojo con la captura:</strong> {sinCasos.map(function(s) { return s.sector + ' (último caso: ' + mesLargo(s.ultimo.slice(0, 7)) + ')'; }).join('; ')} no {sinCasos.length === 1 ? 'tiene' : 'tienen'} casos recientes. Si es falta de captura y no ausencia de homicidios, la proyección y la baja del año quedan por debajo de lo real.
        </div>
      )}
      <div style={{ fontSize: 16, color: C.gray, marginTop: 10, lineHeight: 1.45 }}>
        Estimación basada en el ritmo por día de los últimos meses. No considera operativos, cambios en la captura ni hechos extraordinarios; úsala como referencia, no como meta.
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Tablero ejecutivo: "post-its" con un número grande y casi nada de texto (estilo observatorio). Lo demás queda en "Ver análisis completo".
// ---------------------------------------------------------------------------------------------------------
// Marca de versión (chica, al final del panel): sirve para saber de un vistazo qué versión está publicada
var VERSION_PANEL = 'Panel 16 nov 2026 · resumen para mando';
var PIT_ORO = '#ffffff', PIT_GUINDA = '#ffffff', PIT_ARENA = '#ffffff';
var NUM_GRANDE = { fontSize: 46, fontWeight: 800, color: '#8b1e1e', lineHeight: 1.05 };
var NUM_MEDIO = { fontSize: 34, fontWeight: 800, color: '#8b1e1e', lineHeight: 1.1 };
// Título de sección oficial (DESIGN.md): mayúsculas, navy, línea dorada debajo
var TITULO_SECCION = { fontSize: 20, fontWeight: 700, letterSpacing: 0.5, color: '#001a4d', textTransform: 'uppercase', paddingBottom: 8, borderBottom: '3px solid #b69054', marginBottom: 16 };
var SUB_TABLERO = { fontSize: 16, color: '#1a1a1a' };

// Mini línea de tendencia (sparkline): forma de la serie, sin ejes ni números. Base en cero para no exagerar los cambios.
// parcial: el último valor real es de un mes en curso (se dibuja punteado y hueco). extra: valores estimados (punteado dorado).
function MiniLinea({ valores, extra, parcial, techo }) {
  var W = 160, H = 38, p = 4;
  var ext = extra || [];
  var todos = valores.concat(ext);
  if (todos.length < 2) return null;
  var max = Math.max.apply(null, todos.concat([1, techo || 0]));
  var x = function(i) { return p + i * (W - 2 * p) / (todos.length - 1); };
  var y = function(v) { return H - p - (H - 2 * p) * (v / max); };
  var n = valores.length;
  var tramoFirme = parcial && n > 2 ? valores.slice(0, n - 1) : valores;
  var pts = function(arr, desde) { return arr.map(function(v, i) { return x(desde + i) + ',' + y(v); }).join(' '); };
  var ult = n - 1;
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} style={{ width: '100%', height: 38, display: 'block' }} role="img" aria-label="Tendencia de los últimos meses">
      <polyline points={pts(tramoFirme, 0)} fill="none" stroke="#8b1e1e" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      {parcial && n > 2 && <line x1={x(n - 2)} y1={y(valores[n - 2])} x2={x(ult)} y2={y(valores[ult])} stroke="#8b1e1e" strokeWidth="2.4" strokeDasharray="3 4" strokeLinecap="round" />}
      {ext.length > 0 && <polyline points={x(ult) + ',' + y(valores[ult]) + ' ' + pts(ext, n)} fill="none" stroke="#b69054" strokeWidth="2.4" strokeDasharray="3 4" strokeLinecap="round" strokeLinejoin="round" />}
      <circle cx={x(ult)} cy={y(valores[ult])} r="3.6" fill={parcial ? '#ffffff' : '#8b1e1e'} stroke="#8b1e1e" strokeWidth="2" />
      {ext.length > 0 && <circle cx={x(todos.length - 1)} cy={y(todos[todos.length - 1])} r="3.6" fill="#ffffff" stroke="#b69054" strokeWidth="2" />}
    </svg>
  );
}

// "1 cada 19 h": el ritmo dicho como lo dicen los observatorios, en frecuencia y no en decimales
function frecuenciaTexto(porDia) {
  if (!porDia || porDia <= 0) return '—';
  if (porDia >= 1) { var h = Math.round(24 / porDia); return h <= 1 ? '1 por hora' : '1 cada ' + h + ' h'; }
  var d = Math.round(1 / porDia); return '1 cada ' + d + (d === 1 ? ' día' : ' días');
}

function PostIt({ titulo, fondo, children, ancho }) {
  return (
    <div className="sin-corte" style={{ background: '#ffffff', border: '1px solid #d9d9d9', borderRadius: 8, padding: 24, minWidth: 0, gridColumn: ancho ? '1 / -1' : undefined }}>
      <div style={TITULO_SECCION}>{titulo}</div>
      {children}
    </div>
  );
}

function ChipCambio({ pct, contra }) {
  var sube = pct >= 0;
  return <span style={{ display: 'inline-block', marginTop: 8, padding: '3px 10px', borderRadius: 14, fontSize: 16, fontWeight: 800, background: sube ? '#8b1e1e' : '#001a4d', color: '#fff' }}>{sube ? '▲' : '▼'} {Math.abs(pct)}% vs {contra.toLowerCase()} · por día</span>;
}

// "Dónde": las 5 colonias o sectores con más casos, solo nombre, barra y número
function MiniBarras({ items }) {
  var max = Math.max.apply(null, items.map(function(i) { return i[1]; }).concat([1]));
  return (
    <div>
      {items.map(function(it, i) { return (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: i ? 7 : 0 }}>
          <div style={{ width: '34%', fontSize: 16, fontWeight: 700, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it[0]}</div>
          <div style={{ flex: 1, background: '#00000010', borderRadius: 5, height: 18 }}><div style={{ width: (it[1] / max * 100) + '%', height: '100%', background: i === 0 ? '#8b1e1e' : '#8b1e1e', borderRadius: 5 }} /></div>
          <div style={{ width: 38, textAlign: 'right', fontSize: 18, fontWeight: 800, color: '#1a1a1a' }}>{it[1]}</div>
        </div>
      ); })}
    </div>
  );
}

// "Cómo": una sola barra con los tres medios más frecuentes y "otros"
function BarraApilada({ porMedio, total }) {
  var lista = MEDIOS_ORDEN.filter(function(m) { return porMedio[m] > 0; }).map(function(m) { return [m, porMedio[m]]; }).sort(function(a, b) { return b[1] - a[1]; });
  var top = lista.slice(0, 3), resto = lista.slice(3).reduce(function(s, x) { return s + x[1]; }, 0);
  var segs = top.concat(resto > 0 ? [['Otros', resto]] : []);
  var corto = function(m) { return m === 'Desmembramiento, desollado o calcinado' ? 'Desmembramiento' : m; };
  return (
    <div>
      <div style={{ display: 'flex', height: 38, borderRadius: 8, overflow: 'hidden' }}>
        {segs.map(function(s, i) { var p = Math.round(s[1] / total * 100); var c = COLOR_MEDIO[s[0]] || { bg: '#d9d9d9', tx: '#1a1a1a' }; return (
          <div key={i} style={{ width: (s[1] / total * 100) + '%', background: c.bg, color: c.tx, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800 }}>{p >= 9 ? p + '%' : ''}</div>
        ); })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 10 }}>
        {segs.map(function(s, i) { var c = COLOR_MEDIO[s[0]] || { bg: '#d9d9d9' }; return (
          <span key={i} style={{ fontSize: 16, color: '#1a1a1a' }}><span style={{ display: 'inline-block', width: 12, height: 12, background: c.bg, borderRadius: 3, marginRight: 6, verticalAlign: -1 }} /><strong>{corto(s[0])}</strong> {s[1]}</span>
        ); })}
      </div>
    </div>
  );
}

// "Cuándo": línea de las últimas semanas, sin una etiqueta por punto; solo el máximo y el último
function LineaSemanas({ items, parcial }) {
  var W = 560, H = 160, pl = 12, pr = 12, pt = 30, pb = 14;
  var max = Math.max.apply(null, items.map(function(i) { return i[1]; }).concat([1]));
  var paso = items.length > 1 ? (W - pl - pr) / (items.length - 1) : 0;
  var pts = items.map(function(it, i) { return { x: pl + i * paso, y: pt + (H - pt - pb) * (1 - it[1] / max), n: it[1] }; });
  var iMax = 0; pts.forEach(function(p, i) { if (p.n >= pts[iMax].n) iMax = i; });
  var ult = pts[pts.length - 1];
  var area = pts.length > 1 ? 'M' + pts[0].x + ',' + (H - pb) + ' L' + pts.map(function(p) { return p.x + ',' + p.y; }).join(' L') + ' L' + ult.x + ',' + (H - pb) + ' Z' : '';
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} style={{ width: '100%', display: 'block' }} role="img" aria-label="Casos por semana en las últimas semanas">
      <line x1={pl} y1={H - pb} x2={W - pr} y2={H - pb} stroke="#d9d9d9" strokeWidth="1.5" />
      {area && <path d={area} fill="#8b1e1e20" />}
      <polyline points={(parcial && pts.length > 2 ? pts.slice(0, -1) : pts).map(function(p) { return p.x + ',' + p.y; }).join(' ')} fill="none" stroke="#8b1e1e" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
      {parcial && pts.length > 2 && <line x1={pts[pts.length - 2].x} y1={pts[pts.length - 2].y} x2={ult.x} y2={ult.y} stroke="#8b1e1e" strokeWidth="3" strokeDasharray="5 6" strokeLinecap="round" />}
      <circle cx={pts[iMax].x} cy={pts[iMax].y} r="9" fill="none" stroke="#b69054" strokeWidth="3" />
      <circle cx={pts[iMax].x} cy={pts[iMax].y} r="5" fill="#8b1e1e" />
      <text x={pts[iMax].x} y={pts[iMax].y - 14} textAnchor="middle" fontSize="20" fontWeight="800" fill="#1a1a1a">{pts[iMax].n}</text>
      {iMax !== pts.length - 1 && <g><circle cx={ult.x} cy={ult.y} r="6" fill={parcial ? '#ffffff' : '#8b1e1e'} stroke="#8b1e1e" strokeWidth="3" /><text x={ult.x} y={ult.y - 12} textAnchor="end" fontSize="18" fontWeight="800" fill={parcial ? '#1a1a1a' : '#1a1a1a'}>{ult.n}{parcial ? '*' : ''}</text></g>}
    </svg>
  );
}

function fechaLarga(iso) {
  var p = String(iso).slice(0, 10).split('-');
  var m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return Number(p[2]) + ' de ' + (m[Number(p[1]) - 1] || p[1]);
}

// Para filtrar: en homicidios se usa la categoría (arma de fuego, torniquete...), no cada forma distinta de escribirla
function etiquetaDelito(p) {
  return p.fuente === 'incidencia_regional' ? clasificarDelito(p.delito).medio.toUpperCase() : String(p.delito || '').toUpperCase();
}

// "del 15 al 21 de octubre" / "del 29 de septiembre al 5 de octubre" / "el 26 de octubre"
function rangoLargo(a, b) {
  var m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var pa = a.split('-'), pb = b.split('-');
  if (a === b) return 'el ' + Number(pa[2]) + ' de ' + m[Number(pa[1]) - 1];
  if (pa[1] === pb[1]) return 'del ' + Number(pa[2]) + ' al ' + Number(pb[2]) + ' de ' + m[Number(pa[1]) - 1];
  return 'del ' + Number(pa[2]) + ' de ' + m[Number(pa[1]) - 1] + ' al ' + Number(pb[2]) + ' de ' + m[Number(pb[1]) - 1];
}

function nombreMes(k) {
  var m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var p = String(k).split('-');
  var n = m[Number(p[1]) - 1] || p[1];
  return n.charAt(0).toUpperCase() + n.slice(1) + ' ' + p[0];
}

export default function MapaCalor({ user, onIniciarProyecto, onImportar, seccion = 'mapa' }) {
  const mapRef = useRef(null);
  const [zonas, setZonas] = useState([]); // zonas de atención calculadas por el panel (se marcan siempre en el mapa)
  const [distanciaKm, setDistanciaKm] = useState(2); // distancia compartida: zonas, color de los puntos y resplandor
  const distanciaRef = useRef(2);
  distanciaRef.current = distanciaKm;
  const [focoSel, setFocoSel] = useState(null); // zona de atención elegida en el panel (para dibujarla en el mapa)
  const mapInstance = useRef(null);
  const layerGroup = useRef(null);
  const heatLayer = useRef(null);
  const [puntos, setPuntos] = useState([]);
  const [pendientes, setPendientes] = useState([]); // muertes no constitutivas de delito: aún no cuentan como homicidio doloso
  const [culposos, setCulposos] = useState([]);   // homicidios culposos: se llevan aparte, no son dolosos
  const [sinUbicar, setSinUbicar] = useState([]); // casos regionales sin coordenadas: no van al mapa, sí al panel de análisis
  const [loading, setLoading] = useState(true);
  const [leafletReady, setLeafletReady] = useState(false);

  const [filtros, setFiltros] = useState(filtrosIniciales);
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [filtroDelito, setFiltroDelito] = useState('');
  const [filtroMunicipio, setFiltroMunicipio] = useState('');
  const [presentacion, setPresentacion] = useState(false); // pantalla completa del mapa (para presentar)
  const [, setTick] = useState(0);
  const [reproDia, setReproDia] = useState(null); // reproducción del periodo: muestra los casos hasta este día (null = todos)
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false); // los filtros se muestran como una línea resumen y se abren si se piden
  const [capasAbiertas, setCapasAbiertas] = useState(false); // las capas del mapa se muestran solo si se piden
  const [corteMes, setCorteMes] = useState(null);   // mes (AAAA-MM) del corte de una página que está abierto
  const [verPendientes, setVerPendientes] = useState(true);   // capa aparte (gris): muertes no constitutivas de delito en espera de necropsia
  const [verCompleto, setVerCompleto] = useState(false);   // el panel abre en el tablero ejecutivo; el análisis detallado se pide
  const [chipAbierto, setChipAbierto] = useState(null);
  const [leyendaAbierta, setLeyendaAbierta] = useState(false);
  const [soloConfirmadas, setSoloConfirmadas] = useState(true); // el mapa y las zonas usan solo ubicaciones confirmadas; el panel cuenta todos los casos

  // Pantalla completa del mapa: Esc la cierra, y si el navegador salió de pantalla completa también se cierra
  const entrarPresentacion = function() {
    setPresentacion(true);
    try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function() {}); } catch (e) { /* sin pantalla completa del navegador: se usa la del sistema */ }
  };
  const salirPresentacion = function() {
    setPresentacion(false);
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function() {}); } catch (e) { /* nada */ }
  };
  useEffect(function() {
    if (!presentacion) return;
    var alTeclear = function(ev) { if (ev.key === 'Escape') setPresentacion(false); };
    var alCambiarPantalla = function() { if (!document.fullscreenElement) setPresentacion(false); };
    window.addEventListener('keydown', alTeclear);
    document.addEventListener('fullscreenchange', alCambiarPantalla);
    return function() { window.removeEventListener('keydown', alTeclear); document.removeEventListener('fullscreenchange', alCambiarPantalla); };
  }, [presentacion]);
  // El mapa cambia de tamaño al entrar o salir: se recalcula y se vuelve a encuadrar
  useEffect(function() {
    var t = setTimeout(function() { if (mapInstance.current) { mapInstance.current.invalidateSize(); setTick(function(x) { return x + 1; }); } }, 150);
    return function() { clearTimeout(t); };
  }, [presentacion]);

  const [stats, setStats] = useState({ total: 0, por_fuente: {} });
  const [delitosUnicos, setDelitosUnicos] = useState([]);
  const [municipiosUnicos, setMunicipiosUnicos] = useState([]);

  useEffect(() => {
    loadCSS('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css');
    loadScript('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js')
      .then(function() { return loadScript('https://cdnjs.cloudflare.com/ajax/libs/leaflet.heat/0.2.0/leaflet-heat.js'); })
      .then(function() { protegerCalorOculto(); setLeafletReady(true); })
      .catch(function(e) { console.error('Error cargando Leaflet:', e); });
  }, []);

  const cargarDatos = async () => {
    setLoading(true);
    const todos = [];
    const porFuente = {};
    const delitos = new Set();
    const municipios = new Set();
    let listaSinUbicar = [];
    let listaPendientes = [];
    let listaCulposos = [];

    for (const f of FUENTES) {
      const campos = f.lat + ', ' + f.lng + ', ' + f.fecha + ', ' + f.delito + ', ' + f.muni + ', ' + f.desc + (f.region ? ', ' + f.region : '');
      let resp = await supabase.from(f.key).select(campos + (f.hora ? ', ' + f.hora : '') + (f.conf ? ', ' + f.conf : '') + (f.arma ? ', ' + f.arma : '')).not(f.lat, 'is', null).not(f.lng, 'is', null);
      // Si la columna opcional de hora todavía no existe en la base, se reintenta sin ella: el mapa nunca debe quedar vacío
      if (resp.error && (f.hora || f.conf || f.arma)) resp = await supabase.from(f.key).select(campos).not(f.lat, 'is', null).not(f.lng, 'is', null);
      const data = resp.data;
      const coordsTodas = (data || []).map(function(r) {
        return {
          lat: parseFloat(r[f.lat]), lng: parseFloat(r[f.lng]), fuente: f.key,
          fecha: r[f.fecha] || '', delito: r[f.delito] || '', municipio: f.key === 'incidencia_regional' ? municipioDeSector(r[f.muni], r[f.region]) : (r[f.muni] || ''), sector: f.key === 'incidencia_regional' ? (r[f.muni] || '') : '', region: f.region ? (r[f.region] || '') : '', hora: f.hora ? String(r[f.hora] || '').slice(0, 5) : '', confirmada: f.conf ? r[f.conf] : null, arma: f.arma ? String(r[f.arma] || '').trim().toUpperCase() : '',
          descripcion: r[f.desc] || '', label: f.label, color: f.color,
        };
      }).filter(function(p) { return !isNaN(p.lat) && !isNaN(p.lng) && p.lat !== 0 && p.lng !== 0; });

      // Muerte no constitutiva de delito: se aparta (no cuenta como homicidio doloso hasta que el MP la reclasifique)
      const esPend = function(c) { return f.key === 'incidencia_regional' && clasificarDelito(c.delito).pendiente; };
      const esCulp = function(c) { return f.key === 'incidencia_regional' && clasificarDelito(c.delito).culposo; };
      const coords = coordsTodas.filter(function(c) { return !esPend(c) && !esCulp(c); });
      listaPendientes.push.apply(listaPendientes, coordsTodas.filter(esPend));
      listaCulposos.push.apply(listaCulposos, coordsTodas.filter(esCulp));
      coords.forEach(function(c) {
        if (c.delito) delitos.add(etiquetaDelito(c));
        if (c.municipio) municipios.add(c.municipio);
      });
      if (f.key === 'incidencia_regional') {
        // Casos del reporte regional que aún no tienen coordenadas: no se dibujan en el mapa, pero sí cuentan en el panel de análisis
        const base = f.fecha + ', ' + f.delito + ', ' + f.muni + ', ' + f.desc + ', ' + f.region;
        const filtroSU = f.lat + '.is.null,' + f.lng + '.is.null';
        let su = await supabase.from(f.key).select(base + ', ' + f.hora + ', ' + f.arma).or(filtroSU);
        if (su.error) su = await supabase.from(f.key).select(base).or(filtroSU);
        listaSinUbicar = (su.data || []).map(function(r) {
          return {
            lat: null, lng: null, sinUbicar: true, fuente: f.key, fecha: r[f.fecha] || '', delito: r[f.delito] || '',
            municipio: municipioDeSector(r[f.muni], r[f.region]), sector: r[f.muni] || '', region: r[f.region] || '',
            hora: r[f.hora] ? String(r[f.hora]).slice(0, 5) : '', arma: r[f.arma] ? String(r[f.arma]).trim().toUpperCase() : '',
            descripcion: r[f.desc] || '', label: f.label, color: f.color,
          };
        });
        listaPendientes.push.apply(listaPendientes, listaSinUbicar.filter(function(c) { return clasificarDelito(c.delito).pendiente; }));
        listaCulposos.push.apply(listaCulposos, listaSinUbicar.filter(function(c) { return clasificarDelito(c.delito).culposo; }));
        listaSinUbicar = listaSinUbicar.filter(function(c) { return !clasificarDelito(c.delito).pendiente && !clasificarDelito(c.delito).culposo; });
        listaSinUbicar.forEach(function(c) {
          if (c.delito) delitos.add(etiquetaDelito(c));
          if (c.municipio) municipios.add(c.municipio);
        });
      }
      porFuente[f.key] = coords.length;
      todos.push.apply(todos, coords);
    }

    setPuntos(todos);
    setSinUbicar(listaSinUbicar);
    setPendientes(listaPendientes);
    setCulposos(listaCulposos);
    setStats({ total: todos.length, por_fuente: porFuente });
    setDelitosUnicos(Array.from(delitos).sort());
    setMunicipiosUnicos(Array.from(municipios).sort());
    setLoading(false);
  };

  useEffect(function() { cargarDatos(); }, []);

  const pasaDemas = function(p) {
    if (filtroDelito && etiquetaDelito(p) !== filtroDelito) return false;
    if (filtroMunicipio && p.municipio !== filtroMunicipio) return false;
    return true;
  };
  const pasaFiltros = function(p) {
    if (fechaDesde && p.fecha && p.fecha < fechaDesde) return false;
    if (fechaHasta && p.fecha && p.fecha > fechaHasta) return false;
    return pasaDemas(p);
  };
  const puntosConUbicacion = puntos.filter(function(p) { return filtros[p.fuente] && pasaFiltros(p); });
  // Las ubicaciones aproximadas (colonia, sector, hospital, coordenada repetida) no son el lugar del hecho: dibujarlas
  // juntaría casos en un mismo punto y marcaría zonas calientes que no existen. Por eso, por defecto no se dibujan ni entran a las zonas.
  const puntosFiltrados = soloConfirmadas ? puntosConUbicacion.filter(function(p) { return p.confirmada !== false; }) : puntosConUbicacion;
  const nAproxOcultos = puntosConUbicacion.length - puntosFiltrados.length;
  // Con cientos de casos los números se encimaban y tapaban el mapa: se muestran solo cuando son pocos (el número sigue en cada ventana emergente)
  const LIMITE_NUMEROS = 90;
  const nHomDibujados = puntosFiltrados.filter(function(p) { return p.fuente === 'incidencia_regional'; }).length;
  const numerar = nHomDibujados <= LIMITE_NUMEROS;

  const analysisPorMunicipio = {};
  const analysisPorDelito = {};
  const analysisPorSector = {};
  const analysisPorArma = {};
  const analysisPorMes = {};
  // El panel cuenta todos los casos, con o sin ubicación; el mapa solo dibuja los ubicados
  const sinUbicarFiltrados = sinUbicar.filter(function(p) { return filtros[p.fuente] && pasaFiltros(p); });
  const puntosAnalisis = puntosConUbicacion.concat(sinUbicarFiltrados);   // el panel cuenta TODOS los casos, con o sin ubicación confirmada
  const pendientesFiltrados = pendientes.filter(function(p) { return filtros[p.fuente] && pasaFiltros(p); });
  // Se dibujan en una capa aparte (gris): no cuentan como homicidio, no entran a las zonas ni al mapa de calor
  const pendientesMapa = pendientesFiltrados.filter(function(p) { return p.lat != null && !isNaN(p.lat) && p.lng != null && !isNaN(p.lng); });
  const avisoPendientes = pendientesFiltrados.length > 0 ? (
    <div style={{ marginTop: 8, fontSize: 16, color: '#1a1a1a', background: '#f5f5f5', border: '1px solid #d9d9d9', borderRadius: 8, padding: '8px 12px' }}>
      <strong>{pendientesFiltrados.length} caso{pendientesFiltrados.length > 1 ? 's' : ''} en espera de necropsia</strong> (muerte no constitutiva de delito): no se cuenta{pendientesFiltrados.length > 1 ? 'n' : ''} como homicidio doloso hasta que el Ministerio Público los reclasifique.
    </div>
  ) : null;
  puntosAnalisis.forEach(function(p) {
    if (p.arma) analysisPorArma[p.arma] = (analysisPorArma[p.arma] || 0) + 1;
    var mk = p.fecha ? String(p.fecha).slice(0, 7) : '';
    if (mk) analysisPorMes[mk] = (analysisPorMes[mk] || 0) + 1;
    var m = p.municipio || 'Sin municipio';
    analysisPorMunicipio[m] = (analysisPorMunicipio[m] || 0) + 1;
    var d = p.delito || 'Sin tipificar';
    analysisPorDelito[d] = (analysisPorDelito[d] || 0) + 1;
    if (p.sector) analysisPorSector[p.sector] = (analysisPorSector[p.sector] || 0) + 1;
  });
  const topMunicipios = Object.entries(analysisPorMunicipio).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 10);
  const topDelitos = Object.entries(analysisPorDelito).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 10);
  const topSectores = Object.entries(analysisPorSector).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 10);
  const topArmas = Object.entries(analysisPorArma).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 10);
  const casosPorMes = Object.keys(analysisPorMes).sort().map(function(k) { return [nombreMes(k), analysisPorMes[k]]; });

  // Cómo ocurrieron los homicidios (la tipificación del MP se agrupa en categorías de análisis; el texto original no se toca)
  const homicidios = puntosAnalisis.filter(function(p) { return p.fuente === 'incidencia_regional'; });
  const porMedio = {}, variantesMedio = {};
  let nFosa = 0;
  homicidios.forEach(function(p) {
    var c = clasificarDelito(p.delito);
    porMedio[c.medio] = (porMedio[c.medio] || 0) + 1;
    var t = String(p.delito || '').trim() || '(sin tipificación)';
    variantesMedio[c.medio] = variantesMedio[c.medio] || {};
    variantesMedio[c.medio][t] = (variantesMedio[c.medio][t] || 0) + 1;
    if (c.hallazgo) nFosa++;
  });
  const medioTop = Object.entries(porMedio).filter(function(e) { return e[0] !== 'Por determinar'; }).sort(function(a, b) { return b[1] - a[1]; })[0] || null;

  // Historial completo: no depende de las fechas del filtro (sí de las capas, el delito y el municipio)
  const histFechas = puntos.concat(sinUbicar).filter(function(p) { return filtros[p.fuente] && pasaDemas(p) && p.fecha; }).map(function(p) { return String(p.fecha).slice(0, 10); }).sort();
  const histFin = histFechas[histFechas.length - 1] || '';
  const histIni = histFechas[0] ? histFechas[0].slice(0, 8) + '01' : '';
  const DIAH = 86400000;
  const porMesHist = {};
  histFechas.forEach(function(d) { var k = d.slice(0, 7); porMesHist[k] = (porMesHist[k] || 0) + 1; });
  // El mes "en curso" es el de HOY (no el del último caso capturado): un mes que ya terminó se trata como completo
  // aunque su último caso sea del día 27. (__AHORA__ solo lo usan las pruebas para fijar la fecha.)
  const reloj = (typeof globalThis !== 'undefined' && globalThis.__AHORA__) ? new Date(globalThis.__AHORA__) : new Date();
  const hoyClave = reloj.getFullYear() + '-' + String(reloj.getMonth() + 1).padStart(2, '0');
  const diaHoy = reloj.getDate();
  const mesesHist = Object.keys(porMesHist).sort().map(function(k) {
    var diasMes = new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0)).getUTCDate();
    var enCurso = k === hoyClave;
    var dias = enCurso ? Math.min(diasMes, diaHoy) : diasMes;
    return { clave: k, nombre: nombreMes(k).split(' ')[0], n: porMesHist[k], dias: dias, parcial: enCurso && dias < diasMes };
  });
  // Para proyectar: si el mes de hoy es el que sigue al último con casos y todavía no tiene ninguno, cuenta como mes en curso con 0 casos
  const ultMes = mesesHist[mesesHist.length - 1];
  const mesesProy = (ultMes && ultMes.clave < hoyClave && sumarMes(ultMes.clave, 1) === hoyClave)
    ? mesesHist.concat([{ clave: hoyClave, nombre: nombreMes(hoyClave).split(' ')[0], n: 0, dias: diaHoy, parcial: true }]) : mesesHist;
  // El tablero sigue el periodo elegido: si se filtra hasta una fecha, el "mes en foco" es el de esa fecha (p. ej. noviembre 2025); sin fecha final, el último mes
  const idxFoco = (function() {
    if (!mesesHist.length) return -1;
    if (!fechaHasta) return mesesHist.length - 1;
    var k = String(fechaHasta).slice(0, 7), r = -1;
    mesesHist.forEach(function(m, i) { if (m.clave <= k) r = i; });
    return r;
  })();
  const cambioRitmo = idxFoco >= 1 ? (function() {
    var a = mesesHist[idxFoco - 1], b = mesesHist[idxFoco];
    return { pct: Math.round(((b.n / b.dias) / (a.n / a.dias) - 1) * 100), contra: a.nombre, actual: b, ultimo: idxFoco === mesesHist.length - 1, idx: idxFoco };
  })() : null;
  // La línea por semana sigue el periodo elegido; sin periodo muestra todo el historial
  const hayFechas = !!(fechaDesde || fechaHasta);
  const semIni = hayFechas ? (fechaDesde && fechaDesde >= histIni ? fechaDesde : histIni) : histIni;
  const semFin = hayFechas ? (fechaHasta && fechaHasta < histFin ? fechaHasta : histFin) : histFin;
  let semHist = [], semMeta = [], ultimaSemanaParcial = false, semRecortada = false;
  if (semIni && semFin && semIni <= semFin) {
    var nSem = Math.floor((Date.parse(semFin) - Date.parse(semIni)) / (7 * DIAH)) + 1;
    var cs = []; for (var q = 0; q < nSem; q++) cs.push(0);
    histFechas.forEach(function(d) { if (d < semIni || d > semFin) return; var i = Math.floor((Date.parse(d) - Date.parse(semIni)) / (7 * DIAH)); if (i >= 0 && i < nSem) cs[i]++; });
    var abr = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    semMeta = cs.map(function(n, i) {
      var f1 = new Date(Date.parse(semIni) + 7 * i * DIAH), f2 = new Date(Math.min(Date.parse(semIni) + (7 * i + 6) * DIAH, Date.parse(semFin)));
      var et = f1.getUTCMonth() === f2.getUTCMonth()
        ? (f1.getUTCDate() === f2.getUTCDate() ? '' + f1.getUTCDate() : f1.getUTCDate() + '–' + f2.getUTCDate()) + ' ' + abr[f1.getUTCMonth()]
        : f1.getUTCDate() + ' ' + abr[f1.getUTCMonth()] + '–' + f2.getUTCDate() + ' ' + abr[f2.getUTCMonth()];
      return { ini: f1.toISOString().slice(0, 10), fin: f2.toISOString().slice(0, 10), n: n, et: et };
    }).slice(-26);
    semRecortada = nSem > 26;
    semHist = semMeta.map(function(m) { return [m.et, m.n]; });
    ultimaSemanaParcial = (Math.floor((Date.parse(semFin) - Date.parse(semIni)) / DIAH) % 7) < 6 && (!fechaHasta || fechaHasta >= histFin);
  }
  const maxSem = Math.max.apply(null, semHist.map(function(x) { return x[1]; }).concat([0]));
  const nPicos = semHist.filter(function(x) { return x[1] === maxSem && maxSem > 0; }).length;
  const picosMeta = semMeta.filter(function(m) { return m.n === maxSem && maxSem > 0; });
  // Repunte: semana con al menos 50% más casos que el promedio de las semanas completas (y mínimo 3 casos). Solo con 4 o más semanas
  const semCompletas = semMeta.filter(function(m, i) { return !(i === semMeta.length - 1 && ultimaSemanaParcial); });
  const promSem = semCompletas.length ? semCompletas.reduce(function(a, m) { return a + m.n; }, 0) / semCompletas.length : 0;
  const hayRepuntes = semMeta.length >= 4;
  const repuntes = hayRepuntes ? semMeta.filter(function(m) { return m.n >= promSem * 1.5 && m.n >= 3; }) : [];
  const semPicos = hayRepuntes
    ? semMeta.map(function(m) { return repuntes.indexOf(m) >= 0; })
    : semHist.map(function(x) { return semHist.length > 1 && maxSem > 0 && x[1] === maxSem; });
  const semSub = semMeta.map(function(m, i) { return hayRepuntes && repuntes.indexOf(m) >= 0 ? '▲ repunte' : (i === semMeta.length - 1 && ultimaSemanaParcial ? 'incompleta' : null); });
  // Meses que caen dentro del periodo elegido (se resaltan en las columnas por mes)
  const mesesResaltados = hayFechas ? mesesHist.map(function(m) { return m.clave >= (fechaDesde || '0000-00').slice(0, 7) && m.clave <= (fechaHasta || '9999-99').slice(0, 7); }) : null;

  // Periodo, ritmo y serie en el tiempo
  const proyeccion = proyectar(mesesProy);
  // "ene 2025 – oct 2026": lo que abarca el historial, en pocas palabras
  const resumenHistoria = mesesHist.length ? (mesesHist[0].clave.slice(0, 4) === mesesHist[mesesHist.length - 1].clave.slice(0, 4) ? ABR_MES[Number(mesesHist[0].clave.slice(5, 7)) - 1].toLowerCase() + ' – ' + ABR_MES[Number(mesesHist[mesesHist.length - 1].clave.slice(5, 7)) - 1].toLowerCase() + ' ' + mesesHist[0].clave.slice(0, 4) : ABR_MES[Number(mesesHist[0].clave.slice(5, 7)) - 1].toLowerCase() + ' ' + mesesHist[0].clave.slice(0, 4) + ' – ' + ABR_MES[Number(mesesHist[mesesHist.length - 1].clave.slice(5, 7)) - 1].toLowerCase() + ' ' + mesesHist[mesesHist.length - 1].clave.slice(0, 4)) : '';
  // Sectores que dejaron de reportar: advertencia para la proyección
  const dolososTodos = puntos.concat(sinUbicar).filter(function(p) { return p.fuente === 'incidencia_regional' && filtros[p.fuente] && p.fecha; });
  const sectoresSinCasos = sectoresSinCasosRecientes(puntos.concat(sinUbicar).filter(function(p) { return p.fuente === 'incidencia_regional' && filtros[p.fuente] && pasaDemas(p); }), histFin);
  const fechasAn = puntosAnalisis.map(function(p) { return p.fecha ? String(p.fecha).slice(0, 10) : ''; }).filter(Boolean).sort();
  const iniPeriodo = fechaDesde || fechasAn[0] || '';
  const finPeriodo = fechaHasta || fechasAn[fechasAn.length - 1] || '';
  const DIA = 86400000;
  const diasPeriodo = iniPeriodo && finPeriodo ? Math.round((Date.parse(finPeriodo) - Date.parse(iniPeriodo)) / DIA) + 1 : 0;
  const ritmo = puntosAnalisis.length >= 2 && diasPeriodo > 0 ? diasPeriodo / puntosAnalisis.length : null;
  const variosMeses = casosPorMes.length > 1;
  let serie = [];
  if (variosMeses) {
    var anios = {}; Object.keys(analysisPorMes).forEach(function(k) { anios[k.slice(0, 4)] = 1; });
    serie = casosPorMes.map(function(m) { return [Object.keys(anios).length > 1 ? m[0] : m[0].split(' ')[0], m[1]]; });
  } else if (iniPeriodo && diasPeriodo > 0) {
    var nBloques = Math.ceil(diasPeriodo / 7);
    var cuentas = []; for (var b = 0; b < nBloques; b++) cuentas.push(0);
    fechasAn.forEach(function(d) { var i = Math.floor((Date.parse(d) - Date.parse(iniPeriodo)) / (7 * DIA)); if (i >= 0 && i < nBloques) cuentas[i]++; });
    serie = cuentas.map(function(n, i) {
      var a = new Date(Date.parse(iniPeriodo) + 7 * i * DIA), z = new Date(Math.min(Date.parse(iniPeriodo) + (7 * i + 6) * DIA, Date.parse(finPeriodo)));
      return [a.getUTCDate() + ' al ' + z.getUTCDate(), n];
    });
  }

  useEffect(function() {
    if (!leafletReady || !mapRef.current || !window.L) return;
    // Mapa oculto (otra pestaña): mide 0 x 0 y el plugin de calor falla al dibujar. Se redibuja al volver.
    if (!mapRef.current.clientWidth || !mapRef.current.clientHeight) return;
    // Si el contenedor del mapa se volvió a crear (p. ej. tras "Actualizar" o tras importar), el mapa
    // anterior quedó pegado a un nodo que ya no existe: se descarta y se arma de nuevo sobre el actual.
    if (mapInstance.current && mapInstance.current.getContainer() !== mapRef.current) {
      try { mapInstance.current.remove(); } catch (e) { /* el nodo ya no existe */ }
      mapInstance.current = null; layerGroup.current = null; heatLayer.current = null;
    }
    if (!mapInstance.current) {
      mapInstance.current = window.L.map(mapRef.current, { center: [17.4, -99.5], zoom: 8, scrollWheelZoom: true });
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 18 }).addTo(mapInstance.current);
      layerGroup.current = window.L.layerGroup().addTo(mapInstance.current);
      // Al hacer zoom, el calor sigue cubriendo los mismos metros (los colores no dependen del acercamiento)
      mapInstance.current.on('zoomend', function() {
        if (heatLayer.current && heatLayer.current.setOptions && mapInstance.current) {
          var r = radioCalorPx(mapInstance.current, distanciaRef.current);
          heatLayer.current.setOptions({ radius: r, blur: r * 0.6 });
        }
      });
    }
    mapInstance.current.invalidateSize(false);
    layerGroup.current.clearLayers();
    if (heatLayer.current) { mapInstance.current.removeLayer(heatLayer.current); heatLayer.current = null; }
    // El resplandor aparece SOLO donde hay una zona de atención prioritaria (4 o más homicidios en un mes dentro de la
    // distancia elegida). Los demás puntos conservan su color de semáforo, sin resplandor.
    var heatData = [];
    (zonas || []).forEach(function(z) { (z.miembros || []).forEach(function(m) { heatData.push([m.lat, m.lng, 1]); }); });
    if (heatData.length > 0 && window.L.heatLayer) {
      heatLayer.current = window.L.heatLayer(heatData, {
        radius: radioCalorPx(mapInstance.current, distanciaKm), blur: radioCalorPx(mapInstance.current, distanciaKm) * 0.6,
        maxZoom: 1, max: 3.33, minOpacity: 0.05,
        gradient: GRADIENTE_CALOR,
      }).addTo(mapInstance.current);
    }
    // Con la reproducción activa solo se dibujan los casos hasta ese día (la numeración y los colores se calculan con lo visible)
    var vis = [], visPos = {};
    puntosFiltrados.forEach(function(p, i) { if (!reproDia || !p.fecha || String(p.fecha).slice(0, 10) <= reproDia) { visPos[i] = vis.length; vis.push(p); } });
    var cercVis = contarCercanos(vis, distanciaKm * 1000);
    // Numeración consecutiva de los homicidios: 1 = el más antiguo del periodo mostrado (por fecha y hora de conocimiento)
    var numeroDe = {}, anteriorDe = {}, homicidios = [];
    puntosFiltrados.forEach(function(p, i) { if (p.fuente === 'incidencia_regional') homicidios.push(i); });
    var llaveOrden = function(p) { return (p.fecha ? String(p.fecha).slice(0, 10) : '9999-99-99') + ' ' + (p.hora || '00:00'); };
    homicidios.sort(function(a, b) { var ka = llaveOrden(puntosFiltrados[a]), kb = llaveOrden(puntosFiltrados[b]); return ka < kb ? -1 : ka > kb ? 1 : a - b; });
    homicidios.forEach(function(i, k) { numeroDe[i] = k + 1; if (k > 0) anteriorDe[i] = homicidios[k - 1]; });
    puntosFiltrados.forEach(function(p, idx) {
      if (visPos[idx] === undefined) return;
      var nCercanos = cercVis[visPos[idx]];
      var nivel = NIVELES_CALOR[Math.min(nCercanos, 4) - 1];
      var num = numeroDe[idx];
      var ant = anteriorDe[idx] !== undefined ? puntosFiltrados[anteriorDe[idx]] : null;
      var enlaceAnterior = '';
      if (num && ant) {
        var dAnt = distanciaMetros({ lat: p.lat, lng: p.lng }, { lat: ant.lat, lng: ant.lng });
        var tAnt = tiempoEntre(ant, p);
        enlaceAnterior = '<div style="margin-top:6px;padding:6px 8px;background:#f5f5f5;border-left:4px solid #001a4d;border-radius:4px;font-size:16px;color:#1a1a1a">' +
          '<strong>Respecto al caso anterior (No. ' + (num - 1) + '):</strong><br>' + textoDistancia(dAnt) + (tAnt ? ' · ' + tAnt.texto + (tAnt.soloFechas ? ' (solo fechas)' : '') : '') + '</div>';
      }
      var popup = '<div style="font-family:Segoe UI,sans-serif;min-width:200px">' +
        (num ? '<div style="font-weight:800;font-size:16px;color:#001a4d;margin-bottom:2px">Homicidio No. ' + num + ' de ' + homicidios.length + '</div>' : '') +
        '<div style="font-weight:700;font-size:16px;color:' + p.color + ';margin-bottom:4px">' + esc(p.label) + '</div>' +
        (p.delito ? '<div style="font-size:16px;color:#8b1e1e;font-weight:600">' + esc(p.delito) + '</div>' : '') +
        (p.municipio ? '<div style="font-size:16px;color:#1a1a1a;margin-top:2px">📍 ' + esc(p.municipio) + '</div>' : '') +
        (p.fecha ? '<div style="font-size:16px;color:#1a1a1a">📅 ' + esc(p.fecha) + (p.hora ? ' · ' + esc(p.hora) + ' h' : '') + '</div>' : '') +
        '<div style="font-size:16px;font-weight:700;color:#1a1a1a;margin-top:3px">Casos en un radio de ' + distanciaKm + ' km: ' + nCercanos + ' (' + nivel.label + ')</div>' +
        enlaceAnterior +
        (p.descripcion ? '<div style="font-size:16px;color:#1a1a1a;margin-top:4px;max-width:220px;word-wrap:break-word">' + esc(p.descripcion.substring(0, 120)) + (p.descripcion.length > 120 ? '...' : '') + '</div>' : '') +
        '<div style="font-size:16px;color:#1a1a1a;margin-top:4px">Lat: ' + p.lat.toFixed(5) + ' · Lng: ' + p.lng.toFixed(5) + '</div></div>';
      window.L.circleMarker([p.lat, p.lng], { radius: num && numerar ? 13 : 8, fillColor: nivel.color, color: p.color, weight: 2.5, opacity: 1, fillOpacity: 0.95, fecha: p.fecha, hora: p.hora, confirmada: p.confirmada, num: num, sector: p.sector, delito: p.delito }).addTo(layerGroup.current).bindPopup(popup);
      if (num && numerar) {
        window.L.marker([p.lat, p.lng], { interactive: false, keyboard: false, icon: window.L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13],
          html: '<div style="width:26px;height:26px;line-height:26px;text-align:center;font:800 13px Segoe UI,sans-serif;color:#111;text-shadow:0 0 3px #fff,0 0 3px #fff">' + num + '</div>' }) }).addTo(layerGroup.current);
      }
    });
    // Todas las zonas de atención se marcan siempre (círculo punteado + etiqueta); la elegida se resalta
    (zonas || []).forEach(function(z) {
      var activa = focoSel && focoSel.clave === z.clave;
      var radio = Math.max(z.radioM + 150, 300);
      window.L.circle([z.centro.lat, z.centro.lng], { radius: radio, color: '#8b1e1e', weight: activa ? 3 : 2, opacity: activa ? 1 : 0.8, dashArray: activa ? '8 6' : '4 8', fillColor: '#8b1e1e', fillOpacity: activa ? 0.1 : 0.03, interactive: false }).addTo(layerGroup.current);
      var etiqueta = '<div style="transform:translate(-50%,-100%);background:#8b1e1e;color:#fff;font:700 12px Segoe UI,sans-serif;padding:2px 9px;border-radius:10px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.35)">Zona ' + z.numero + ' · ' + z.n + ' casos</div>';
      window.L.marker([z.centro.lat + radio / 111320, z.centro.lng], { interactive: false, keyboard: false, icon: window.L.divIcon({ className: '', iconSize: [0, 0], html: etiqueta }) }).addTo(layerGroup.current);
    });
    if (verPendientes) {
      pendientesMapa.forEach(function(p) {
        window.L.circleMarker([p.lat, p.lng], { radius: 7, fillColor: '#1a1a1a', color: '#ffffff', weight: 2, opacity: 1, fillOpacity: 0.9 })
          .addTo(layerGroup.current)
          .bindPopup('<div style="font-family:Segoe UI,sans-serif;min-width:190px">' +
            '<div style="font-weight:800;font-size:16px;color:#1a1a1a;margin-bottom:2px">En espera de necropsia</div>' +
            '<div style="font-size:16px;color:#1a1a1a">Muerte no constitutiva de delito: no cuenta como homicidio doloso.</div>' +
            (p.sector ? '<div style="font-size:16px;color:#1a1a1a;margin-top:3px">📍 ' + esc(p.sector) + '</div>' : '') +
            (p.fecha ? '<div style="font-size:16px;color:#1a1a1a">📅 ' + esc(String(p.fecha).slice(0, 10)) + '</div>' : '') +
            (p.descripcion ? '<div style="font-size:16px;color:#1a1a1a;margin-top:4px;max-width:220px;word-wrap:break-word">' + esc(String(p.descripcion).substring(0, 120)) + '</div>' : '') +
            '</div>');
      });
    }
    if (focoSel) {
      mapInstance.current.fitBounds(window.L.latLngBounds(focoSel.miembros.map(function(m) { return [m.lat, m.lng]; })), { padding: [70, 70], maxZoom: 15 });
    } else if (!reproDia && puntosFiltrados.length > 0) {
      var bounds = window.L.latLngBounds(puntosFiltrados.map(function(p) { return [p.lat, p.lng]; }));
      mapInstance.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
    }
  }, [leafletReady, puntosFiltrados, reproDia, numerar, verPendientes, pendientesMapa.length]);

  // Si cambian los filtros o las capas, la zona elegida ya no corresponde: se quita
  useEffect(function() { setFocoSel(null); setReproDia(null); }, [fechaDesde, fechaHasta, filtroDelito, filtroMunicipio, filtros]);

  // Al abrir la pestaña Importar, los mapas pequeños del importador (estuvieron ocultos) recalculan su tamaño
  useEffect(function() {
    if (seccion !== 'importar') return;
    var t = setTimeout(function() { window.dispatchEvent(new Event('resize')); }, 80);
    return function() { clearTimeout(t); };
  }, [seccion]);

  // Al volver a la pestaña del mapa, Leaflet recalcula su tamaño
  useEffect(function() {
    if (seccion !== 'mapa') return;
    var t = setTimeout(function() { if (mapInstance.current) mapInstance.current.invalidateSize(false); }, 60);
    return function() { clearTimeout(t); };
  }, [seccion]);

  useEffect(function() { return function() { if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; } }; }, []);

  var limpiarFiltros = function() { setFechaDesde(''); setFechaHasta(''); setFiltroDelito(''); setFiltroMunicipio(''); setFiltros(filtrosIniciales()); };
  var hayFiltrosActivos = fechaDesde || fechaHasta || filtroDelito || filtroMunicipio;
  var puntosMapa = reproDia ? puntosFiltrados.filter(function(p) { return !p.fecha || String(p.fecha).slice(0, 10) <= reproDia; }) : puntosFiltrados;
  var cuentaMes = {};
  puntos.concat(sinUbicar).forEach(function(p) { if (p.fecha) { var k = String(p.fecha).slice(0, 7); cuentaMes[k] = (cuentaMes[k] || 0) + 1; } });
  var mesesChips = Object.keys(cuentaMes).sort().map(function(k) { return { clave: k, n: cuentaMes[k] }; });
  var textoPeriodo = textoPeriodoFiltro(fechaDesde, fechaHasta);
  // Cifras al estilo de los módulos 911 y Primer Respondiente; se usan en la vista normal y en la pantalla completa
  var tarjetasResumen = [
    { icono: MapPin, color: '#b69054', valor: puntosMapa.length, etiqueta: 'Casos en el mapa' },
    { icono: Target, color: '#8b1e1e', valor: (zonas || []).length, etiqueta: 'Zonas de atención' },
    { icono: Clock, color: '#b69054', valor: ritmo ? (ritmo < 1 ? 'Más de 1 al día' : 'Cada ' + ritmo.toFixed(1) + ' días') : '—', etiqueta: 'Ritmo de homicidios' },
    { icono: Flag, color: '#001a4d', valor: topSectores[0] ? topSectores[0][0] : '—', etiqueta: 'Colonia con más casos' },
  ];
  // El título describe lo que se ve (la región de los casos), no la región del perfil de quien mira
  var regionesDatos = {};
  puntos.concat(sinUbicar).forEach(function(p) { if (p.fuente === 'incidencia_regional' && p.region) regionesDatos[p.region] = true; });
  var listaRegiones = Object.keys(regionesDatos);
  var alcancePantalla = (user && (user.rol === 'coordinador' || user.rol === 'agente') && user.zona) ? 'Coordinación ' + user.zona
    : listaRegiones.length === 1 ? listaRegiones[0]
    : listaRegiones.length > 1 ? 'Todas las regiones'
    : 'Estadística de homicidios';
  var textoDelito = filtroDelito ? filtroDelito.charAt(0) + filtroDelito.slice(1).toLowerCase() : 'Todos los delitos';

  // Avisos de una línea (tocar uno muestra su explicación). Sustituyen a los recuadros largos de texto.
  var chipsAviso = [];
  if (sectoresSinCasos.length) chipsAviso.push({ k: 'captura', t: '⚠ Captura: ' + sectoresSinCasos.map(function(x) { return x.sector; }).join(', '), x: 'Estos sectores no tienen casos recientes. Si es falta de captura y no ausencia de homicidios, las cifras y la proyección quedan por debajo de lo real.' });
  if (sinUbicarFiltrados.length) chipsAviso.push({ k: 'sinubicar', t: sinUbicarFiltrados.length + ' sin ubicar', x: 'Cuentan en las cifras pero no se dibujan en el mapa. Se ubican en la pestaña Importar → Revisar ubicaciones.' });
  if (soloConfirmadas && nAproxOcultos > 0) chipsAviso.push({ k: 'aprox', t: nAproxOcultos + ' con ubicación aproximada', x: 'Cuentan en las cifras, pero no se dibujan ni entran a las zonas hasta confirmar su ubicación (Importar → Revisar ubicaciones).' });
  if (pendientesFiltrados.length) chipsAviso.push({ k: 'necropsia', t: pendientesFiltrados.length + ' en espera de necropsia', x: 'Muerte no constitutiva de delito: no se cuenta como homicidio doloso hasta que el Ministerio Público la reclasifique.' });
  var renderChips = function() {
    if (!chipsAviso.length) return null;
    var sel = chipsAviso.filter(function(c) { return c.k === chipAbierto; })[0];
    return (
      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {chipsAviso.map(function(c) { return <button key={c.k} onClick={function() { setChipAbierto(chipAbierto === c.k ? null : c.k); }} style={{ background: c.k === 'captura' ? '#f5ede0' : '#fff', border: '1.5px solid ' + (c.k === 'captura' ? '#b69054' : '#d9d9d9'), borderRadius: 16, padding: '10px 14px', fontSize: 16, fontWeight: 700, color: '#001a4d', cursor: 'pointer', minHeight: 44 }}>{c.t}</button>; })}
        </div>
        {sel && <div role="status" style={{ marginTop: 8, fontSize: 16, color: '#001a4d', background: '#f5ede0', border: '1px solid #b69054', borderRadius: 8, padding: '8px 12px', lineHeight: 1.45 }}>{sel.x}</div>}
      </div>
    );
  };

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: seccion === 'importar' ? 'none' : 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {hayFiltrosActivos && (
            <button onClick={limpiarFiltros} style={{ background: '#ffffff', border: '2px solid #8b1e1e', borderRadius: 6, padding: '10px 12px', color: C.red, fontSize: 16, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 , minHeight: 44 }}>
              <X size={18} /> Limpiar filtros
            </button>
          )}
          <button onClick={cargarDatos} style={{ background: 'none', border: '1.5px solid #001a4d', borderRadius: 6, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: C.darkBlue, fontSize: 16, fontWeight: 600 , minHeight: 44 }}>
            <RefreshCw size={18} /> Actualizar
          </button>
        </div>
      </div>

      {seccion === 'mapa' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 16 }}>
          {tarjetasResumen.map(function(t) { return <TarjetaResumen key={t.etiqueta} icono={t.icono} color={t.color} valor={t.valor} etiqueta={t.etiqueta} />; })}
        </div>
      )}
      {seccion === 'mapa' && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <button onClick={function() { setCapasAbiertas(!capasAbiertas); }} aria-expanded={capasAbiertas}
              style={{ background: 'none', border: '1.5px solid #d9d9d9', borderRadius: 6, padding: '10px 14px', color: '#1a1a1a', fontSize: 16, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44 }}>
              Capas del mapa {capasAbiertas ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            <button onClick={entrarPresentacion} aria-label="Ver el mapa en pantalla completa"
              style={{ marginLeft: 'auto', background: C.darkBlue, border: '2px solid ' + C.darkBlue, borderRadius: 6, padding: '10px 18px', color: '#fff', fontSize: 16, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
              <Maximize2 size={18} /> Pantalla completa
            </button>
          </div>
          {capasAbiertas && (
            <div style={{ marginTop: 10, background: C.white, borderRadius: 8, padding: 24, border: '1px solid #d9d9d9' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {FUENTES.filter(function(f) { return puntos.some(function(p) { return p.fuente === f.key; }); }).map(function(f) {
                  var n = puntos.filter(function(p) { return p.fuente === f.key && pasaFiltros(p); }).length;
                  var on = filtros[f.key];
                  return (
                    <button key={f.key} onClick={function() { setFiltros(function(p) { var x = {}; Object.assign(x, p); x[f.key] = !p[f.key]; return x; }); }}
                      style={{ padding: '10px 14px', borderRadius: 6, fontSize: 16, fontWeight: 700, cursor: 'pointer', minHeight: 44, border: '1.5px solid ' + (on ? f.color : C.lightGray), background: on ? f.color + '15' : C.white, color: on ? f.color : C.gray }}>
                      {on ? '✓ ' : ''}{f.label} · {n}
                    </button>
                  );
                })}
              </div>
              {FUENTES.some(function(f) { return !puntos.some(function(p) { return p.fuente === f.key; }); }) && (
                <div style={{ fontSize: 16, color: C.gray, marginTop: 10 }}>
                  Sin datos todavía: {FUENTES.filter(function(f) { return !puntos.some(function(p) { return p.fuente === f.key; }); }).map(function(f) { return f.label; }).join(', ')}.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div style={{ background: hayFiltrosActivos ? C.lightGold : C.white, border: hayFiltrosActivos ? '1px solid #d9d9d9' : '1px solid transparent', borderRadius: 10, padding: 14, marginBottom: 14, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Filter size={17} color={C.gold} />
            {[
              { k: 'p', t: fechaDesde || fechaHasta ? textoPeriodo : (mesesHist.length ? 'Todo · ' + resumenHistoria : 'Todo el periodo'), activo: !!(fechaDesde || fechaHasta) },
              filtroDelito ? { k: 'd', t: filtroDelito.length > 30 ? filtroDelito.slice(0, 29) + '…' : filtroDelito, activo: true, ayuda: filtroDelito } : null,
              filtroMunicipio ? { k: 'm', t: filtroMunicipio, activo: true } : null,
            ].filter(Boolean).map(function(c) { return <span key={c.k} title={c.ayuda || c.t} style={{ fontSize: 16, fontWeight: 700, padding: '4px 12px', borderRadius: 14, background: c.activo ? '#ffffff' : '#fff', border: '1.5px solid ' + (c.activo ? '#b69054' : '#d9d9d9'), color: c.activo ? '#8b1e1e' : '#1a1a1a' }}>{c.t}</span>; })}
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 600, color: C.darkBlue, cursor: 'pointer' }}>
            <input type="checkbox" checked={soloConfirmadas} onChange={function(e) { setSoloConfirmadas(e.target.checked); }} style={{ width: 18, height: 18 }} />
            <span title="El mapa y las zonas usan solo ubicaciones confirmadas; el panel cuenta todos los casos">Solo confirmadas</span>
          </label>
          {pendientesFiltrados.length > 0 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 600, color: C.darkBlue, cursor: 'pointer' }}>
              <input type="checkbox" checked={verPendientes} onChange={function(e) { setVerPendientes(e.target.checked); }} style={{ width: 18, height: 18 }} />
              <span style={{ width: 12, height: 12, borderRadius: 6, background: '#1a1a1a', display: 'inline-block' }} />
              <span title="Muertes no constitutivas de delito: se ven en gris y no cuentan como homicidio ni entran a las zonas">En espera de necropsia ({pendientesMapa.length})</span>
            </label>
          )}
          <button onClick={function() { setFiltrosAbiertos(!filtrosAbiertos); }} aria-expanded={filtrosAbiertos}
            style={{ background: 'none', border: '1.5px solid #d9d9d9', borderRadius: 6, padding: '10px 14px', color: C.darkBlue, fontSize: 16, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44 }}>
            {filtrosAbiertos ? 'Cerrar' : 'Filtros'} {filtrosAbiertos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
        {filtrosAbiertos && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 14 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <SelectorPeriodo desde={fechaDesde} hasta={fechaHasta} meses={mesesChips} onCambiar={function(d, h) { setFechaDesde(d); setFechaHasta(h); }} />
          </div>
          <div>
            <label style={{ fontSize: 16, fontWeight: 600, color: C.gray, display: 'block', marginBottom: 2 }}>Delito</label>
            <select style={{ ...selectStyle, width: '100%' }} value={filtroDelito} onChange={function(e) { setFiltroDelito(e.target.value); }}>
              <option value="">— Todos —</option>
              {delitosUnicos.map(function(d) { return <option key={d} value={d}>{d}</option>; })}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 16, fontWeight: 600, color: C.gray, display: 'block', marginBottom: 2 }}>Municipio</label>
            <select style={{ ...selectStyle, width: '100%' }} value={filtroMunicipio} onChange={function(e) { setFiltroMunicipio(e.target.value); }}>
              <option value="">— Todos —</option>
              {municipiosUnicos.map(function(m) { return <option key={m} value={m}>{m}</option>; })}
            </select>
          </div>
        </div>
        )}
      </div>
      </div>

      <div style={{ display: seccion === 'mapa' ? 'block' : 'none' }}>
      {loading ? (
        <div style={{ background: C.white, borderRadius: 8, padding: 60, textAlign: 'center', color: C.gray, border: '1px solid #d9d9d9' }}>
          <RefreshCw size={28} color={C.gray} /><p style={{ marginTop: 10, fontSize: 16 }}>Cargando datos geográficos...</p>
        </div>
      ) : !leafletReady ? (
        <div style={{ background: C.white, borderRadius: 8, padding: 60, textAlign: 'center', color: C.gray, border: '1px solid #d9d9d9' }}>
          <MapPin size={28} color={C.gray} /><p style={{ marginTop: 10, fontSize: 16 }}>Cargando mapa...</p>
        </div>
      ) : (
        <div style={presentacion
          ? { position: 'fixed', inset: 0, zIndex: 90, background: '#001a4d', display: 'flex', flexDirection: 'column' }
          : { borderRadius: 12, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', border: '1px solid ' + C.lightGray }}>
          {presentacion && <BarraSuperior alcance={alcancePantalla} periodo={textoPeriodo} onSalir={salirPresentacion} />}
          <div style={presentacion ? { position: 'relative', flex: 1, minHeight: 0 } : undefined}>
            <div ref={mapRef} style={{ width: '100%', height: presentacion ? '100%' : 500 }} />
            {presentacion && (
              <CapasPantalla tarjetas={tarjetasResumen} niveles={NIVELES_CALOR} distanciaKm={distanciaKm} zonas={zonas}
                reproductor={<ReproducirMes fechas={puntosFiltrados.map(function(p) { return p.fecha; })} dia={reproDia} onDia={setReproDia} visibles={puntosMapa.length} total={puntosFiltrados.length} />} />
            )}
          </div>
        </div>
      )}

      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 14, fontSize: 16, color: C.gray, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700 }}>Casos a {distanciaKm} km:</span>
        {NIVELES_CALOR.map(function(n) { return (
          <span key={n.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 14, height: 14, borderRadius: 3, background: n.color, display: 'inline-block' }} />
            <strong style={{ color: '#1a1a1a' }}>{String(n.casos).replace(/ casos?$/, '')}</strong>
          </span>
        ); })}
        <button onClick={function() { setLeyendaAbierta(!leyendaAbierta); }} aria-label="Cómo leer el mapa" style={{ background: 'none', border: '1.5px solid #b69054', color: '#001a4d', borderRadius: 14, padding: '10px 12px', fontSize: 16, fontWeight: 800, cursor: 'pointer', minHeight: 44 }}>ⓘ Cómo leerlo</button>
      </div>
      {leyendaAbierta && (
        <div style={{ marginTop: 8, fontSize: 16, color: '#1a1a1a', lineHeight: 1.55, background: '#ffffff', borderRadius: 8, padding: '10px 14px' }}>
          <div>El color de cada punto indica cuántos casos hay a menos de {distanciaKm} km: {NIVELES_CALOR.map(function(n) { return n.label.toLowerCase() + ' (' + n.casos + ')'; }).join(', ')}.</div>
          <div>El resplandor marca solo las zonas de atención prioritaria.</div>
          <div>Los puntos grises son muertes no constitutivas de delito en espera de necropsia: no cuentan como homicidio ni entran a las zonas.</div>
          <div>{numerar ? 'El número en cada punto es el orden cronológico (1 = el más antiguo del periodo mostrado).' : 'Con más de ' + LIMITE_NUMEROS + ' casos los números se ocultan para que el mapa se lea; filtra por fechas para verlos.'}</div>
        </div>
      )}
      {renderChips()}
      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <ReglaMapa obtenerMapa={function() { return mapInstance.current; }} />
        <RadioMapa obtenerMapa={function() { return mapInstance.current; }} />
      </div>
      <div style={{ marginTop: 12 }}>
        <ReproducirMes
          fechas={puntosFiltrados.map(function(p) { return p.fecha; })}
          dia={reproDia} onDia={setReproDia}
          visibles={puntosMapa.length} total={puntosFiltrados.length} />
      </div>

      <div style={{ marginTop: 16 }}>
        <ZonasAtencion
          puntos={puntosMapa.filter(function(p) { return p.fuente === 'incidencia_regional'; })}
          seleccionada={focoSel && focoSel.clave}
          onSeleccionar={setFocoSel}
          onIniciarProyecto={onIniciarProyecto}
          onZonas={setZonas}
          km={distanciaKm}
          onKm={setDistanciaKm}
        />
      </div>
      </div>

      <div style={{ display: seccion === 'panel' ? 'block' : 'none' }}>
        <div style={{ background: C.white, borderRadius: 10, border: '1px solid #d9d9d9', padding: 22 }}>
          <style>{CSS_IMPRESION}</style>
          {puntosAnalisis.length === 0 ? (
            <div style={{ fontSize: 17, color: C.gray, textAlign: 'center', padding: 20 }}>Sin datos con estos filtros.</div>
          ) : (
            <>
              {(function() {
                var act = cambioRitmo ? cambioRitmo.actual : null;
                var esUltimo = !cambioRitmo || cambioRitmo.ultimo;
                var f1 = proyeccion.listo && esUltimo ? proyeccion.futuros[0] : null;
                // En los primeros 15 días del mes importa más cómo va a cerrar el mes en curso que el mes siguiente
                var cierreActual = esUltimo && proyeccion.listo && proyeccion.parcial && diaHoy <= 15 ? proyeccion.parcial : null;
                var mejorZona = zonas && zonas.length ? zonas[0] : null;
                var dia = act ? act.n / act.dias : null;
                // Lo que va del año contra el mismo periodo del año anterior, por sector (solo meses completos)
                var anioAct = act ? Number(act.clave.slice(0, 4)) : 0, hastaMes = act ? (act.parcial ? Number(act.clave.slice(5, 7)) - 1 : Number(act.clave.slice(5, 7))) : 0;
                var ytd = {};
                if (hastaMes > 0) dolososTodos.forEach(function(p) {
                  var f = String(p.fecha).slice(0, 10), a = Number(f.slice(0, 4)), mm = Number(f.slice(5, 7));
                  if (mm < 1 || mm > hastaMes || (a !== anioAct && a !== anioAct - 1)) return;
                  var y = ytd[p.sector] || (ytd[p.sector] = { a1: 0, a0: 0 }); if (a === anioAct) y.a1++; else y.a0++;
                });
                // Serie de los últimos 12 meses por sector (los meses sin casos cuentan 0)
                var finFoco = act ? cambioRitmo.idx + 1 : mesesHist.length, tramo12 = mesesHist.slice(Math.max(0, finFoco - 12), finFoco);
                var claves12 = tramo12.map(function(m) { return m.clave; });
                var porSec = {};
                dolososTodos.forEach(function(p) { var k = String(p.fecha).slice(0, 7), i = claves12.indexOf(k); if (i < 0 || !p.sector) return; var a = porSec[p.sector] || (porSec[p.sector] = claves12.map(function() { return 0; })); a[i]++; });
                var seriesSec = Object.keys(porSec).map(function(s) { return [s, porSec[s]]; }).filter(function(s) { return s[1].reduce(function(a, b) { return a + b; }, 0) >= 3; }).sort(function(a, b) { return b[1].reduce(function(x, y) { return x + y; }, 0) - a[1].reduce(function(x, y) { return x + y; }, 0); }).slice(0, 8);
                var claveAnt = act ? (Number(act.clave.slice(0, 4)) - 1) + act.clave.slice(4) : null;
                var mesAnt = claveAnt ? mesesHist.filter(function(m) { return m.clave === claveAnt; })[0] : null;
                var pctAnio = act && mesAnt && mesAnt.n > 0 ? Math.round(((act.n / act.dias) / (mesAnt.n / mesAnt.dias) - 1) * 100) : null;
                var serie12 = tramo12.map(function(m) { return m.n; });
                var tasa12 = tramo12.map(function(m) { return Math.round(m.n / m.dias * 100) / 100; });
                var realesProy = mesesHist.filter(function(m) { return !m.parcial; }).slice(-6).map(function(m) { return m.n; });
                var extraProy = proyeccion.listo ? (proyeccion.parcial ? [proyeccion.parcial.cierre] : []).concat([proyeccion.futuros[0].mu]) : [];
                return (
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
                      {act && (
                        <PostIt titulo={act.nombre + (act.parcial ? ' · al ' + act.dias : '')} fondo={PIT_ORO}>
                          <div style={NUM_GRANDE}>{act.n}</div>
                          <div style={{ fontSize: 16, color: '#1a1a1a' }}>homicidios</div>
                          {cambioRitmo && <ChipCambio pct={cambioRitmo.pct} contra={cambioRitmo.contra} />}
                          {pctAnio !== null && <div style={{ fontSize: 16, color: '#001a4d', marginTop: 5 }}>{pctAnio >= 0 ? '▲' : '▼'} {Math.abs(pctAnio)} % vs {ABR_MES[Number(claveAnt.slice(5, 7)) - 1].toLowerCase()} {claveAnt.slice(0, 4)} ({mesAnt.n}) · por día</div>}
                          <div style={{ marginTop: 6 }}><MiniLinea valores={serie12} parcial={act.parcial} /></div>
                        </PostIt>
                      )}
                      {esUltimo ? (
                      <PostIt titulo={cierreActual ? mesLargo(cierreActual.clave).split(' ')[0] + ' · cierre estimado' : f1 ? mesLargo(f1.clave).split(' ')[0] + ' · estimado' : 'Proyección'} fondo={PIT_GUINDA}>
                        {cierreActual ? <div><div style={NUM_GRANDE}>{cierreActual.lo}–{cierreActual.hi}</div><div style={{ fontSize: 16, color: '#1a1a1a' }}>probable <strong>{cierreActual.cierre}</strong> · lleva {cierreActual.nActual} en {cierreActual.dias} días</div></div>
                          : f1 ? <div><div style={NUM_GRANDE}>{f1.lo}–{f1.hi}</div><div style={{ fontSize: 16, color: '#1a1a1a' }}>probable <strong>{f1.mu}</strong></div></div>
                          : <div><div style={NUM_GRANDE}>—</div><div style={{ fontSize: 16, color: '#1a1a1a' }}>faltan {proyeccion.faltan} meses</div></div>}
                        {f1 && <div style={{ marginTop: 6 }}><MiniLinea valores={realesProy} extra={cierreActual ? [cierreActual.cierre] : extraProy} /></div>}
                      </PostIt>
                      ) : (
                      <PostIt titulo={'Periodo en revisión'} fondo={PIT_GUINDA}>
                        <div style={NUM_MEDIO}>{act ? act.nombre + ' ' + act.clave.slice(0, 4) : ''}</div>
                        <div style={{ fontSize: 16, color: '#1a1a1a' }}>mes ya cerrado: se muestran los datos reales, sin proyección</div>
                      </PostIt>
                      )}
                      {pendientesFiltrados.length > 0 && (function() {
                        var pendMes = act ? pendientesFiltrados.filter(function(p) { return String(p.fecha || '').slice(0, 7) === act.clave; }).length : 0;
                        return (
                          <PostIt titulo="En espera de necropsia" fondo={PIT_ARENA}>
                            <div style={NUM_GRANDE}>{pendMes}</div>
                            <div style={SUB_TABLERO}>{act ? act.nombre.toLowerCase() : 'este mes'}</div>
                            <div style={{ fontSize: 16, color: '#001a4d', marginTop: 5 }}>{pendientesFiltrados.length} en total</div>
                          </PostIt>
                        );
                      })()}
                      <PostIt titulo="Zonas de atención" fondo={PIT_ORO}>
                        <div style={NUM_GRANDE}>{zonas ? zonas.length : 0}</div>
                        <div style={{ fontSize: 16, color: '#1a1a1a' }}>{mejorZona ? <span>mayor: <strong>{mejorZona.corto || mejorZona.nombre || 'Zona 1'}</strong> · {mejorZona.n}</span> : 'sin zonas'}</div>
                      </PostIt>
                      {dia !== null && (
                        <PostIt titulo="Ritmo" fondo={PIT_ARENA}>
                          <div style={NUM_MEDIO}>{frecuenciaTexto(dia)}</div>
                          <div style={{ fontSize: 16, color: '#1a1a1a' }}>homicidio · {act.nombre.toLowerCase()}</div>
                          <div style={{ marginTop: 6 }}><MiniLinea valores={tasa12} parcial={act.parcial} /></div>
                        </PostIt>
                      )}
                    </div>
                    <EstadisticaMes dolosos={puntos.concat(sinUbicar).filter(function(p) { return p.fuente === 'incidencia_regional' && filtros[p.fuente]; })} pendientes={pendientes.filter(function(p) { return filtros[p.fuente]; })} culposos={culposos.filter(function(p) { return filtros[p.fuente]; })} rol={user && user.rol} usuarioId={user && user.id} onCorte={setCorteMes} />
                    {corteMes && <CorteMensual mes={corteMes} dolosos={puntos.concat(sinUbicar).filter(function(p) { return p.fuente === 'incidencia_regional' && filtros[p.fuente]; })} pendientes={pendientes.filter(function(p) { return filtros[p.fuente]; })} culposos={culposos.filter(function(p) { return filtros[p.fuente]; })} mesesHist={mesesHist} proyeccion={proyeccion} proyInicio={(function() { var pi = proyectar(mesesHist.filter(function(m) { return m.clave < corteMes; })); var f0 = pi.listo ? pi.futuros[0] : null; return f0 && f0.clave === corteMes ? f0 : null; })()} sinCasos={sectoresSinCasos} pendViejos={pendientes.filter(function(p) { return p.fecha && (reloj.getTime() - Date.parse(String(p.fecha).slice(0, 10))) / 86400000 >= 30; }).length} ahora={reloj} onCerrar={function() { setCorteMes(null); }} />}
                    <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                      {topSectores.length > 0 && <PostIt titulo="Dónde" fondo={PIT_ARENA}><MosaicoSectores items={topSectores} ytd={ytd} sinCasos={sectoresSinCasos} anioAct={anioAct} hastaMes={hastaMes} /></PostIt>}
                      {homicidios.length > 0 && <PostIt titulo="Cómo" fondo={PIT_GUINDA}><BarraApilada porMedio={porMedio} total={homicidios.length} /></PostIt>}
                      {seriesSec.length > 1 && <PostIt titulo="Por sector · 12 meses" fondo={PIT_ORO} ancho><TendenciaSectores series={seriesSec} /></PostIt>}
                      {semHist.length > 1 && <PostIt titulo={semRecortada ? 'Cuándo · últimas 26 semanas' : 'Cuándo · por semana'} fondo={PIT_ORO}><LineaSemanas items={semHist} parcial={ultimaSemanaParcial} />{ultimaSemanaParcial && <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 2 }}>* semana en curso, incompleta</div>}</PostIt>}
                      {proyeccion.listo && esUltimo && (
                        <PostIt titulo="Proyección" fondo={PIT_ARENA} ancho>
                          <ProyeccionClara reales={mesesHist.filter(function(m) { return !m.parcial; }).slice(-8).map(function(m) { return { clave: m.clave, n: m.n }; })} parcial={proyeccion.parcial} futuros={proyeccion.futuros} metodo={proyeccion.listo ? { alfa: proyeccion.alfa, sigma: proyeccion.sigma, n: mesesHist.filter(function(m) { return !m.parcial; }).length, respaldo: proyeccion.respaldo } : null} />
                          <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 6 }}>Es una estimación con base en los meses anteriores · en los últimos meses el rango acertó en <strong>{proyeccion.respaldo.cubiertos} de {proyeccion.respaldo.de}</strong> de los últimos meses</div>
                        </PostIt>
                      )}
                    </div>
                    {renderChips()}
                    <div style={{ marginTop: 16, textAlign: 'center' }}>
                      <button onClick={function() { setVerCompleto(!verCompleto); }} style={{ background: 'none', border: '2px solid #8b1e1e', color: '#8b1e1e', borderRadius: 6, padding: '10px 22px', fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}><BarChart3 size={18} /> {verCompleto ? 'Ocultar el análisis completo ▲' : 'Ver el análisis completo ▼'}</button>
                    </div>
                    <div style={{ marginTop: 10, textAlign: 'right', fontSize: 16, color: '#1a1a1a' }}>{VERSION_PANEL}</div>
                  </div>
                );
              })()}
              {verCompleto && (<>
              <div style={{ marginTop: 22, padding: 16, backgroundColor: C.lightGold, borderRadius: 10, border: '1px solid #d9d9d9' }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: C.gold, textTransform: 'uppercase', marginBottom: 6 }}>Lo más importante</div>
                <div style={{ fontSize: 19, color: C.darkBlue, lineHeight: 1.65 }}>
                  Se analizaron <strong>{puntosAnalisis.length}</strong> incidentes
                  {fechaDesde && fechaHasta ? ' entre ' + fechaLarga(fechaDesde) + ' y ' + fechaLarga(fechaHasta) : fechaDesde ? ' desde el ' + fechaLarga(fechaDesde) : fechaHasta ? ' hasta el ' + fechaLarga(fechaHasta) : ''}
                  {filtroMunicipio ? ' en ' + filtroMunicipio : ''}
                  {filtroDelito ? ' del tipo "' + filtroDelito + '"' : ''}.
                  {topSectores.length > 0 && <span> La colonia con más casos es <strong>{topSectores[0][0]}</strong> con {topSectores[0][1]}.</span>}
                  {medioTop && <span> Predomina el homicidio por <strong>{medioTop[0].toLowerCase()}</strong> ({medioTop[1]} de {homicidios.length}).</span>}
                  {sinUbicarFiltrados.length > 0 && <span> {sinUbicarFiltrados.length} todavía no tienen ubicación en el mapa.</span>}
                </div>
              </div>

              {avisoPendientes}
              <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                <TarjetaDato etiqueta="Casos en el periodo" valor={puntosAnalisis.length} detalle={iniPeriodo && finPeriodo ? 'Del ' + fechaLarga(iniPeriodo) + ' al ' + fechaLarga(finPeriodo) : null} />
                <TarjetaDato etiqueta="Ritmo" valor={ritmo ? (ritmo < 1 ? 'Más de uno por día' : 'Uno cada ' + ritmo.toFixed(1) + ' días') : '—'} detalle={diasPeriodo > 0 ? diasPeriodo + ' días analizados' : null} />
                <TarjetaDato etiqueta="Colonia con más casos" valor={topSectores[0] ? topSectores[0][0] : (topMunicipios[0] ? topMunicipios[0][0] : '—')} detalle={topSectores[0] ? topSectores[0][1] + ' de ' + puntosAnalisis.length : null} />
                {homicidios.length > 0 && <TarjetaDato etiqueta="Cómo ocurrieron" valor={medioTop ? medioTop[0] : 'Por determinar'} detalle={medioTop ? medioTop[1] + ' de ' + homicidios.length + ' (' + Math.round(medioTop[1] / homicidios.length * 100) + '%)' : null} />}
                {cambioRitmo && <TarjetaDato etiqueta={'Frente a ' + cambioRitmo.contra.toLowerCase()} valor={(cambioRitmo.pct >= 0 ? '▲ ' : '▼ ') + Math.abs(cambioRitmo.pct) + '%'} detalle={'casos por día en ' + cambioRitmo.actual.nombre.toLowerCase() + (cambioRitmo.actual.parcial ? ' (hasta el ' + Number(histFin.slice(8, 10)) + ')' : '')} />}
              </div>

              {homicidios.length > 0 && (
                <div style={{ marginTop: 28 }}>
                  <div style={TITULO_SECCION}>Cómo ocurrieron los homicidios</div>
                  <BarraMedios porMedio={porMedio} total={homicidios.length} />
                  {porMedio['Por determinar'] > 0 && <div style={{ fontSize: 16, color: C.gray, marginTop: 10 }}>"Por determinar": la tipificación del MP todavía no menciona el medio (por ejemplo, cuando falta el dictamen del perito).</div>}
                  {nFosa > 0 && <div style={{ fontSize: 16, color: C.gray, marginTop: 4 }}>{nFosa} caso{nFosa > 1 ? 's' : ''} correspondiente{nFosa > 1 ? 's' : ''} a hallazgo en fosa.</div>}
                  <details style={{ marginTop: 12 }}>
                    <summary style={{ cursor: 'pointer', fontSize: 17, fontWeight: 600, color: C.darkBlue }}>Ver cómo lo escribió el Ministerio Público</summary>
                    <div style={{ marginTop: 10, fontSize: 16, color: '#1a1a1a', lineHeight: 1.6 }}>
                      {MEDIOS_ORDEN.filter(function(m) { return variantesMedio[m]; }).map(function(m) { return (
                        <div key={m} style={{ marginBottom: 10 }}>
                          <strong style={{ color: C.darkBlue }}>{m}</strong>
                          {Object.entries(variantesMedio[m]).sort(function(a, b) { return b[1] - a[1]; }).map(function(e) { return <div key={e[0]} style={{ paddingLeft: 14 }}>{e[1]} · {e[0]}</div>; })}
                        </div>
                      ); })}
                    </div>
                  </details>
                </div>
              )}

              <div style={{ marginTop: 32, paddingTop: 22, borderTop: '2px solid #d9d9d9' }}>
                <div style={TITULO_SECCION}>Cómo ha cambiado</div>
                <div style={{ fontSize: 16, color: C.gray, marginBottom: 14 }}>La línea sigue el periodo que elijas. Las columnas por mes muestran todo el historial y resaltan el mes elegido.</div>
                <div>
                  <div style={{ ...TITULO_SECCION, fontSize: 18 }}>Casos por semana · {hayFechas ? textoPeriodo : semRecortada ? 'últimas 26 semanas' : 'todo el historial'}</div>
                  {semHist.length > 0 ? (
                    <>
                      <div style={{ fontSize: 16, color: C.gray, marginBottom: 10 }}>Cada columna suma los casos de esos 7 días (por ejemplo, "{semHist[0][0]}").</div>
                      <ColumnasSimples items={semHist} subtitulos={semSub} picos={semPicos} />
                      {semHist.length > 1 && maxSem > 0 && (
                        <div style={{ fontSize: 18, color: C.darkBlue, marginTop: 12, lineHeight: 1.5 }}>
                          {picosMeta.length === 1
                            ? <span>La semana con más casos fue <strong>{rangoLargo(picosMeta[0].ini, picosMeta[0].fin)}</strong>, con <strong>{maxSem}</strong>.</span>
                            : <span>Hay <strong>{picosMeta.length}</strong> semanas empatadas con más casos (<strong>{maxSem}</strong>): {picosMeta.map(function(m) { return rangoLargo(m.ini, m.fin); }).join('; ')}.</span>}
                        </div>
                      )}
                      {hayRepuntes && (
                        <div style={{ fontSize: 18, color: C.darkBlue, marginTop: 8, lineHeight: 1.5 }}>
                          {repuntes.length === 0
                            ? <span>No hubo repuntes: ninguna semana superó en 50% el promedio de <strong>{promSem.toFixed(1)}</strong> casos por semana.</span>
                            : <span>{repuntes.length === 1 ? 'Hubo 1 repunte' : 'Hubo ' + repuntes.length + ' repuntes'} (semana con al menos 50% más casos que el promedio de <strong>{promSem.toFixed(1)}</strong> por semana): {repuntes.map(function(m) { return rangoLargo(m.ini, m.fin) + ' (' + m.n + ')'; }).join('; ')}.</span>}
                        </div>
                      )}
                      {ultimaSemanaParcial && <div style={{ fontSize: 16, color: C.gray, marginTop: 4 }}>La última columna es una semana incompleta y no entra en el promedio.</div>}
                    </>
                  ) : (
                    <div style={{ fontSize: 17, color: C.gray, padding: '16px 0' }}>No hay casos en el periodo elegido.</div>
                  )}
                </div>
                <div className="sin-corte" style={{ marginTop: 26 }}>
                  {mesesHist.length > 0 && (
                    <div>
                      <div style={{ ...TITULO_SECCION, fontSize: 18 }}>Casos por mes</div>
                      <div style={{ fontSize: 16, color: C.gray, marginBottom: 10 }}>Debajo de cada mes, el cambio en casos por día frente al mes anterior.</div>
                      <ColumnasSimples maxEtiquetas={24} anios={mesesHist.map(function(m) { return m.clave.slice(0, 4); })} items={mesesHist.map(function(m) { return [abrevMes(m.clave), m.n]; })} subtitulos={mesesHist.map(function(m, i) { var partes = []; if (i > 0) { var ant = mesesHist[i - 1]; var pc = Math.round(((m.n / m.dias) / (ant.n / ant.dias) - 1) * 100); partes.push((pc >= 0 ? '▲' : '▼') + Math.abs(pc) + '%'); } if (m.parcial) partes.push('al ' + Number(histFin.slice(8, 10))); return partes.length ? partes.join(' ') : null; })} resaltadas={mesesResaltados} />
                    </div>
                  )}
                </div>
              </div>

              <BloqueProyeccion meses={mesesProy} sinCasos={sectoresSinCasos} />

              <div className="sin-corte" style={{ marginTop: 28, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 28 }}>
                <RankingBarras titulo="Colonias con más casos" icono={<MapPin size={20} color={C.gold} />} items={topSectores.slice(0, 8)} />
                {topMunicipios.length > 1 && <RankingBarras titulo="Municipios" icono={<MapPin size={20} color={C.gold} />} items={topMunicipios} />}
                {topArmas.length > 0 && <RankingBarras titulo="Arma o calibre" icono={<BarChart3 size={20} color={C.gold} />} items={topArmas} />}
              </div>

              <details style={{ marginTop: 24 }}>
                <summary style={{ cursor: 'pointer', fontSize: 17, fontWeight: 600, color: C.darkBlue }}>Ver la tipificación original completa (Top 10)</summary>
                <div style={{ marginTop: 12 }}>
                  <RankingBarras titulo="Tal como la escribió el MP" icono={<BarChart3 size={20} color={C.gold} />} items={topDelitos} />
                </div>
              </details>
              </>)}
            </>
          )}
        </div>
      </div>

      <div style={{ display: seccion === 'resumen' ? 'block' : 'none' }}>
        {(function() {
          var act = cambioRitmo ? cambioRitmo.actual : null;
          if (!act) return <div style={{ fontSize: 18, color: C.gray, textAlign: 'center', padding: 20 }}>Sin datos para el resumen.</div>;
          var delMes = function(l) { return l.filter(function(p) { return p.fuente === 'incidencia_regional' && String(p.fecha || '').slice(0, 7) === act.clave; }); };
          var dolMes = delMes(puntos.concat(sinUbicar)), culMes = delMes(culposos), ncMes = delMes(pendientes);
          var porSector = {}, porMed = {};
          dolMes.forEach(function(p) { var k = p.sector || 'Sin sector'; porSector[k] = (porSector[k] || 0) + 1; var m = p.medio || clasificarDelito(p.delito).medio; porMed[m] = (porMed[m] || 0) + 1; });
          var ordena = function(o, n) { return Object.keys(o).map(function(k) { return [k, o[k]]; }).sort(function(a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }).slice(0, n); };
          var completos = mesesHist.filter(function(m) { return !m.parcial && m.clave < act.clave; }).slice(-8);
          var prom8 = completos.length ? completos.reduce(function(a, m) { return a + m.n; }, 0) / completos.length : null;
          var proyMes = null, sig = [];
          if (proyeccion.listo && cambioRitmo.ultimo) {
            if (proyeccion.parcial) { var pp = proyeccion.parcial; proyMes = { nombre: mesLargo(pp.clave).split(' ')[0].replace(/^./, function(c) { return c.toUpperCase(); }), tipo: 'cierre', lo: pp.lo, hi: pp.hi, mu: pp.cierre, lleva: pp.nActual, dias: pp.dias }; }
            sig = proyeccion.futuros.slice(proyeccion.parcial ? 0 : 1, proyeccion.parcial ? 3 : 3).filter(function(f) { return !proyeccion.parcial || f.clave !== proyeccion.parcial.clave; }).map(function(f) { return { nombre: mesLargo(f.clave).split(' ')[0].replace(/^./, function(c) { return c.toUpperCase(); }), lo: f.lo, hi: f.hi, mu: f.mu }; });
            if (!proyeccion.parcial && proyeccion.futuros[0]) { var f0 = proyeccion.futuros[0]; proyMes = { nombre: mesLargo(f0.clave).split(' ')[0].replace(/^./, function(c) { return c.toUpperCase(); }), tipo: 'estimado', lo: f0.lo, hi: f0.hi, mu: f0.mu }; }
          }
          var dia = act.n / act.dias;
          return (
            <ResumenMando
              nombreMes={nombreMes(act.clave)} parcial={act.parcial} dia={act.dias} diasMes={diasDelMes(act.clave)}
              dolosos={dolMes.length} culposos={culMes.length} nc={ncMes.length}
              ritmo={dia > 0 ? 'un homicidio doloso ' + frecuenciaTexto(dia).replace(/^1 cada /, 'cada ').replace(/^1 por hora/, 'por hora') : ''}
              promedio8={prom8} meses8={completos.length}
              sectores={ordena(porSector, 6)} medios={ordena(porMed, 4)}
              proyMes={proyMes} siguientes={sig} respaldo={proyeccion.listo && cambioRitmo.ultimo ? proyeccion.respaldo : null}
              grafica={proyeccion.listo && cambioRitmo.ultimo ? <ProyeccionClara reales={mesesHist.filter(function(m) { return !m.parcial; }).slice(-8).map(function(m) { return { clave: m.clave, n: m.n }; })} parcial={proyeccion.parcial} futuros={proyeccion.futuros} metodo={proyeccion.listo ? { alfa: proyeccion.alfa, sigma: proyeccion.sigma, n: mesesHist.filter(function(m) { return !m.parcial; }).length, respaldo: proyeccion.respaldo } : null} /> : null}
              onCorte={function() { setCorteMes(act.clave); }}
              version={VERSION_PANEL}
            />
          );
        })()}
      </div>

      <div style={{ display: seccion === 'importar' ? 'block' : 'none' }}>
        {user && user.rol === 'mando' && <ImportarIncidenciaRegional enPestana perfil={user} onImportado={cargarDatos} leafletListo={leafletReady} />}
      </div>

      {stats.total === 0 && !loading && (
        <div style={{ marginTop: 14, padding: 14, background: '#ffffff', borderRadius: 8, border: '2px solid #8b1e1e', fontSize: 16, fontWeight: 700, color: '#8b1e1e' }}>
          No hay coordenadas registradas aún. El mapa se poblará automáticamente conforme se capturen registros con coordenadas.
        </div>
      )}
    </div>
  );
}
