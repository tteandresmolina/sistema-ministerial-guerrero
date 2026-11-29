// src/pages/AnalisisSARA.jsx
// Tab 8 — Análisis SARA (Cross-Case Problem Solving)
// Scanning → Analysis → Response → Assessment

import React, { useState } from 'react';
import {
  Search, BarChart3, Zap, CheckCircle, Plus, ChevronLeft, RefreshCw,
  Target, FileText, MapPin, Clock, Users, AlertTriangle, ArrowRight,
  Filter, Eye, Briefcase, Flag, ChevronDown, ClipboardList, CheckSquare, Triangle, Trash2, Upload
} from 'lucide-react';
import { useAnalisisSARA } from '../hooks/useAnalisisSARA';
import MapaCalor from './MapaCalor';
import TrianguloProblema from './TrianguloProblema';
import ChecklistCHEERS from './ChecklistCHEERS';
import NotaUso from './NotaUso';
import ErrorPestana from './ErrorPestana';
const COLORS = { primary: '#001a4d', gold: '#b69054', white: '#ffffff' };

// Interruptor del Mapa de Calor: false = el botón y el mapa no aparecen (p. ej. durante el demo); true = se muestran.
// No borra ningún dato: solo oculta la herramienta. Para activarlo, cambia false por true y sube el archivo.
const MOSTRAR_MAPA_CALOR = true;

// Pestañas horizontales de la sección (cada una abre con su objetivo y su uso en dos líneas)
const TABS = [
  { key: 'mapa', label: 'Mapa y zonas', icon: MapPin },
  { key: 'panel', label: 'Panel de análisis', icon: BarChart3 },
  { key: 'resumen', label: 'Resumen para mando', icon: FileText },
  { key: 'plan', label: 'Plan de acción', icon: ClipboardList },
  { key: 'cheers', label: 'Checklist CHEERS', icon: CheckSquare },
  { key: 'triangulo', label: 'Triángulo del problema', icon: Triangle },
]
  .concat([{ key: 'importar', label: 'Importar', icon: Upload }])
  .filter((t) => MOSTRAR_MAPA_CALOR || (t.key !== 'mapa' && t.key !== 'panel' && t.key !== 'resumen' && t.key !== 'importar'));

// Ficha oficial: blanca, borde fino, esquinas de 8 px, 24 px de relleno, 16 px entre fichas
const cardStyle = {
  background: COLORS.white, borderRadius: 8, padding: 24,
  border: '1px solid #d9d9d9', marginBottom: 16
};
// Título de sección oficial: mayúsculas, navy, línea dorada debajo
const tituloSeccion = { fontSize: 20, fontWeight: 700, letterSpacing: 0.5, color: COLORS.primary, textTransform: 'uppercase', paddingBottom: 8, borderBottom: '3px solid ' + COLORS.gold, marginBottom: 16 };
const labelStyle = {
  display: 'block', fontWeight: 700, fontSize: 16, color: COLORS.primary, marginBottom: 6
};
const inputStyle = {
  width: '100%', padding: '13px 14px', borderRadius: 7,
  border: '2px solid #d9d9d9', fontSize: 16, boxSizing: 'border-box',
  outline: 'none', fontFamily: 'inherit', minHeight: 44
};
const selectStyle = { ...inputStyle, background: COLORS.white };
const textareaStyle = { ...inputStyle, minHeight: 70, resize: 'vertical' };
const btnPrimary = {
  background: COLORS.primary, color: COLORS.white, border: 'none', borderRadius: 6,
  padding: '14px 26px', fontWeight: 700, fontSize: 16, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44
};
const btnSecondary = {
  ...btnPrimary, background: 'transparent', color: COLORS.primary,
  border: `2px solid ${COLORS.gold}`
};
const badge = (color) => ({
  display: 'inline-block', padding: '4px 12px', borderRadius: 999,
  fontSize: 16, fontWeight: 700, color: color === '#b69054' ? COLORS.primary : COLORS.white, background: color,
  textTransform: 'uppercase', letterSpacing: 0.5
});

// Cada fase es un componente propio: sus hooks (useState) deben vivir en un componente, no en una función de dibujo
// Botón de eliminar con doble confirmación (evita borrar por un clic accidental)
function BotonEliminar({ onConfirmar }) {
  const [confirmando, setConfirmando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const base = { padding: '10px 16px', borderRadius: 6, fontSize: 16, fontWeight: 700, cursor: 'pointer', minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6 };
  if (!confirmando) {
    return (
      <button onClick={(e) => { e.stopPropagation(); setConfirmando(true); }}
        style={{ ...base, background: 'transparent', color: '#8b1e1e', border: '1.5px solid #8b1e1e' }}>
        <Trash2 size={18} /> Eliminar
      </button>
    );
  }
  return (
    <div onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: '#ffffff', border: '1.5px solid #8b1e1e', borderRadius: 8, padding: '6px 10px' }}>
      <span style={{ fontSize: 16, fontWeight: 700, color: '#8b1e1e' }}>¿Eliminar este plan de acción? No se puede deshacer.</span>
      <button disabled={eliminando} onClick={async (e) => { e.stopPropagation(); setEliminando(true); const ok = await onConfirmar(); if (!ok) { setEliminando(false); setConfirmando(false); } }}
        style={{ ...base, background: '#8b1e1e', color: '#fff', border: 'none', opacity: eliminando ? 0.6 : 1 }}>
        {eliminando ? 'Eliminando…' : 'Sí, eliminar'}
      </button>
      <button disabled={eliminando} onClick={(e) => { e.stopPropagation(); setConfirmando(false); }}
        style={{ ...base, background: 'transparent', color: '#1a1a1a', border: '1.5px solid #d9d9d9' }}>
        Cancelar
      </button>
    </div>
  );
}

function FaseScanning({ p, onGuardar }) {
    const [form, setForm] = useState({
      scanning_problema: p.scanning_problema || '',
      scanning_datos_fuente: p.scanning_datos_fuente || '',
      scanning_periodo_analisis: p.scanning_periodo_analisis || '',
      scanning_patron_identificado: p.scanning_patron_identificado || '',
      scanning_frecuencia: p.scanning_frecuencia || '',
      scanning_zona_concentracion: p.scanning_zona_concentracion || '',
      scanning_victimas_perfil: p.scanning_victimas_perfil || '',
      scanning_sospechosos_perfil: p.scanning_sospechosos_perfil || '',
      scanning_horarios_patron: p.scanning_horarios_patron || ''
    });

    return (
      <div style={{ ...cardStyle, borderLeft: '4px solid #b69054' }}>
        <div style={{ ...tituloSeccion, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Search size={18} /> Paso 1: Identificar el problema (Scanning)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Problema Identificado</label>
            <textarea style={textareaStyle} value={form.scanning_problema} onChange={e => setForm({ ...form, scanning_problema: e.target.value })}
              placeholder="Describe el problema criminal persistente identificado..." />
          </div>
          <div>
            <label style={labelStyle}>Fuentes de Datos Consultadas</label>
            <input style={inputStyle} value={form.scanning_datos_fuente} onChange={e => setForm({ ...form, scanning_datos_fuente: e.target.value })}
              placeholder="Reportes 911, oficios MP, estadísticas..." />
          </div>
          <div>
            <label style={labelStyle}>Período de Análisis</label>
            <input style={inputStyle} value={form.scanning_periodo_analisis} onChange={e => setForm({ ...form, scanning_periodo_analisis: e.target.value })}
              placeholder="Ej: Enero-Junio 2026" />
          </div>
          <div>
            <label style={labelStyle}>Patrón Identificado</label>
            <input style={inputStyle} value={form.scanning_patron_identificado} onChange={e => setForm({ ...form, scanning_patron_identificado: e.target.value })}
              placeholder="Ej: Cluster de robos en horario nocturno" />
          </div>
          <div>
            <label style={labelStyle}>Frecuencia del Problema</label>
            <input style={inputStyle} value={form.scanning_frecuencia} onChange={e => setForm({ ...form, scanning_frecuencia: e.target.value })}
              placeholder="Ej: 15 incidentes/mes, tendencia creciente" />
          </div>
          <div>
            <label style={labelStyle}>Zona de Concentración</label>
            <input style={inputStyle} value={form.scanning_zona_concentracion} onChange={e => setForm({ ...form, scanning_zona_concentracion: e.target.value })}
              placeholder="Ej: Blvd. Vicente Guerrero, Col. Renacimiento" />
          </div>
          <div>
            <label style={labelStyle}>Horarios con Mayor Incidencia</label>
            <input style={inputStyle} value={form.scanning_horarios_patron} onChange={e => setForm({ ...form, scanning_horarios_patron: e.target.value })}
              placeholder="Ej: 20:00 - 02:00 hrs" />
          </div>
          <div>
            <label style={labelStyle}>Perfil de Víctimas</label>
            <input style={inputStyle} value={form.scanning_victimas_perfil} onChange={e => setForm({ ...form, scanning_victimas_perfil: e.target.value })}
              placeholder="Ej: Transeúntes, usuarios de cajeros" />
          </div>
          <div>
            <label style={labelStyle}>Perfil de Sospechosos</label>
            <input style={inputStyle} value={form.scanning_sospechosos_perfil} onChange={e => setForm({ ...form, scanning_sospechosos_perfil: e.target.value })}
              placeholder="Ej: Hombres 18-25 años, en motocicleta" />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button style={btnPrimary} onClick={() => onGuardar(form)}>
            <FileText size={14} /> Guardar paso 1
          </button>
        </div>
      </div>
    );
}

// Cada fase es un componente propio: sus hooks (useState) deben vivir en un componente, no en una función de dibujo
function FaseAnalysis({ p, onGuardar }) {
    const [form, setForm] = useState({
      analysis_causas_raiz: p.analysis_causas_raiz || '',
      analysis_factores_contribuyentes: p.analysis_factores_contribuyentes || '',
      analysis_triangulo_delito: p.analysis_triangulo_delito || '',
      analysis_victima_perfil_detallado: p.analysis_victima_perfil_detallado || '',
      analysis_agresor_perfil_detallado: p.analysis_agresor_perfil_detallado || '',
      analysis_lugar_caracteristicas: p.analysis_lugar_caracteristicas || '',
      analysis_oportunidades_intervencion: p.analysis_oportunidades_intervencion || '',
      analysis_hipotesis: p.analysis_hipotesis || ''
    });

    return (
      <div style={{ ...cardStyle, borderLeft: '4px solid #b69054' }}>
        <div style={{ ...tituloSeccion, display: 'flex', alignItems: 'center', gap: 8 }}>
          <BarChart3 size={18} /> Paso 2: Analizar causas y factores (Analysis)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Causas Raíz del Problema</label>
            <textarea style={textareaStyle} value={form.analysis_causas_raiz} onChange={e => setForm({ ...form, analysis_causas_raiz: e.target.value })}
              placeholder="¿Por qué ocurre este problema? Causas estructurales..." />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Factores Contribuyentes</label>
            <textarea style={textareaStyle} value={form.analysis_factores_contribuyentes} onChange={e => setForm({ ...form, analysis_factores_contribuyentes: e.target.value })}
              placeholder="Falta de iluminación, baja presencia policial, falta de cámaras..." />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Triángulo del Delito (Víctima + Agresor + Lugar)</label>
            <textarea style={textareaStyle} value={form.analysis_triangulo_delito} onChange={e => setForm({ ...form, analysis_triangulo_delito: e.target.value })}
              placeholder="Análisis de la convergencia espacio-temporal de víctima, agresor y lugar..." />
          </div>
          <div>
            <label style={labelStyle}>Perfil Detallado de Víctimas</label>
            <textarea style={{ ...textareaStyle, minHeight: 55 }} value={form.analysis_victima_perfil_detallado} onChange={e => setForm({ ...form, analysis_victima_perfil_detallado: e.target.value })} />
          </div>
          <div>
            <label style={labelStyle}>Perfil Detallado de Agresores</label>
            <textarea style={{ ...textareaStyle, minHeight: 55 }} value={form.analysis_agresor_perfil_detallado} onChange={e => setForm({ ...form, analysis_agresor_perfil_detallado: e.target.value })} />
          </div>
          <div>
            <label style={labelStyle}>Características del Lugar</label>
            <textarea style={{ ...textareaStyle, minHeight: 55 }} value={form.analysis_lugar_caracteristicas} onChange={e => setForm({ ...form, analysis_lugar_caracteristicas: e.target.value })} />
          </div>
          <div>
            <label style={labelStyle}>Oportunidades de Intervención</label>
            <textarea style={{ ...textareaStyle, minHeight: 55 }} value={form.analysis_oportunidades_intervencion} onChange={e => setForm({ ...form, analysis_oportunidades_intervencion: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Hipótesis de Trabajo</label>
            <textarea style={textareaStyle} value={form.analysis_hipotesis} onChange={e => setForm({ ...form, analysis_hipotesis: e.target.value })}
              placeholder="Si implementamos X, entonces Y debería reducirse porque Z..." />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button style={{ ...btnPrimary, background: '#8b1e1e' }} onClick={() => onGuardar(form)}>
            <FileText size={14} /> Guardar paso 2
          </button>
        </div>
      </div>
    );
}

// Cada fase es un componente propio: sus hooks (useState) deben vivir en un componente, no en una función de dibujo
function FaseResponse({ p, onGuardar }) {
    const [form, setForm] = useState({
      response_estrategia: p.response_estrategia || '',
      response_recursos_necesarios: p.response_recursos_necesarios || '',
      response_coordinacion_externa: p.response_coordinacion_externa || ''
    });

    return (
      <div style={{ ...cardStyle, borderLeft: '4px solid #b69054' }}>
        <div style={{ ...tituloSeccion, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Zap size={18} /> Paso 3: Responder con una estrategia (Response)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Estrategia de Respuesta</label>
            <textarea style={{ ...textareaStyle, minHeight: 90 }} value={form.response_estrategia} onChange={e => setForm({ ...form, response_estrategia: e.target.value })}
              placeholder="Describe la estrategia: patrullaje focalizado, operativos, coordinación con C4..." />
          </div>
          <div>
            <label style={labelStyle}>Recursos Necesarios</label>
            <textarea style={textareaStyle} value={form.response_recursos_necesarios} onChange={e => setForm({ ...form, response_recursos_necesarios: e.target.value })}
              placeholder="Personal, vehículos, tecnología, presupuesto..." />
          </div>
          <div>
            <label style={labelStyle}>Coordinación con Otras Instituciones</label>
            <textarea style={textareaStyle} value={form.response_coordinacion_externa} onChange={e => setForm({ ...form, response_coordinacion_externa: e.target.value })}
              placeholder="Policía Municipal, Guardia Nacional, C4, SSPE..." />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button style={{ ...btnPrimary, background: '#8b1e1e' }} onClick={() => onGuardar(form)}>
            <FileText size={14} /> Guardar paso 3
          </button>
        </div>
      </div>
    );
}

// Cada fase es un componente propio: sus hooks (useState) deben vivir en un componente, no en una función de dibujo
function FaseAssessment({ p, onGuardar }) {
    const [form, setForm] = useState({
      assessment_resultado_general: p.assessment_resultado_general || '',
      assessment_lecciones_aprendidas: p.assessment_lecciones_aprendidas || '',
      assessment_recomendaciones: p.assessment_recomendaciones || '',
      assessment_requiere_nuevo_ciclo: p.assessment_requiere_nuevo_ciclo || false
    });

    return (
      <div style={{ ...cardStyle, borderLeft: '4px solid #b69054' }}>
        <div style={{ ...tituloSeccion, display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle size={18} /> Paso 4: Evaluar resultados (Assessment)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Resultado General de la Intervención</label>
            <textarea style={{ ...textareaStyle, minHeight: 90 }} value={form.assessment_resultado_general} onChange={e => setForm({ ...form, assessment_resultado_general: e.target.value })}
              placeholder="¿Se redujo el problema? ¿En qué porcentaje? ¿Hubo efectos no deseados?" />
          </div>
          <div>
            <label style={labelStyle}>Lecciones Aprendidas</label>
            <textarea style={textareaStyle} value={form.assessment_lecciones_aprendidas} onChange={e => setForm({ ...form, assessment_lecciones_aprendidas: e.target.value })}
              placeholder="¿Qué funcionó? ¿Qué no? ¿Qué se haría diferente?" />
          </div>
          <div>
            <label style={labelStyle}>Recomendaciones para el Futuro</label>
            <textarea style={textareaStyle} value={form.assessment_recomendaciones} onChange={e => setForm({ ...form, assessment_recomendaciones: e.target.value })}
              placeholder="Acciones recomendadas para mantener los resultados o mejorarlos..." />
          </div>
          <div>
            <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={form.assessment_requiere_nuevo_ciclo}
                onChange={e => setForm({ ...form, assessment_requiere_nuevo_ciclo: e.target.checked })}
                style={{ width: 16, height: 16 }} />
              ¿Requiere un nuevo ciclo SARA? (El problema persiste o se transformó)
            </label>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button style={{ ...btnPrimary, background: '#001a4d' }} onClick={() => onGuardar(form)}>
            <FileText size={14} /> Guardar paso 4
          </button>
        </div>
      </div>
    );
}

export default function AnalisisSARA({ user }) {
  const hook = useAnalisisSARA(user);
  const {
    proyectos, loading, error, setError,
    filtroFase, setFiltroFase, filtroPrioridad, setFiltroPrioridad,
    fetchProyectos, crearProyecto, actualizarProyecto, eliminarProyecto, avanzarFase,
    FASES: FASES_HOOK, getPrioridadColor: getPrioridadColorHook, getFaseInfo: getFaseInfoHook, getProgreso, formatFecha
  } = hook;
  // Solo cambia el color mostrado: se usan los tres colores institucionales (DESIGN.md)
  const COLOR_FASE = { scanning: '#001a4d', analysis: '#b69054', response: '#8b1e1e', assessment: '#001a4d', cerrado: '#1a1a1a' };
  const FASES = FASES_HOOK.map((f) => ({ ...f, color: COLOR_FASE[f.key] || '#1a1a1a' }));
  const getFaseInfo = (fase) => FASES.find((f) => f.key === fase) || FASES[0];
  const getPrioridadColor = (p) => ({ baja: '#1a1a1a', media: '#001a4d', alta: '#b69054', critica: '#8b1e1e' }[p] || '#1a1a1a');

  const [vista, setVista] = useState('listado');
  const [proyectoActivo, setProyectoActivo] = useState(null);
// Si se llega desde un acceso del Inicio, se abre directo la pestaña pedida (solo una vez)
  const [tab, setTab] = useState(() => {
    try {
      const t = sessionStorage.getItem('saraTab');
      if (t) { sessionStorage.removeItem('saraTab'); if (TABS.some((x) => x.key === t && (x.key !== 'importar' || user?.rol === 'mando'))) return t; }
    } catch (e) { /* sin almacenamiento */ }
    return MOSTRAR_MAPA_CALOR ? 'mapa' : 'plan';
  });
  const [visitadas, setVisitadas] = useState({ [MOSTRAR_MAPA_CALOR ? 'mapa' : 'plan']: true });
  const abrirTab = (k) => { setTab(k); setVisitadas((v) => (v[k] ? v : { ...v, [k]: true })); };
  const emptyProyecto = {
    titulo: '', descripcion: '', categoria_delito: '', zona_geografica: '',
    prioridad: 'media', scanning_problema: ''
  };
  const [formProyecto, setFormProyecto] = useState(emptyProyecto);

  const handleCrear = async () => {
    if (!formProyecto.titulo || !formProyecto.categoria_delito) {
      setError('Título y categoría de delito son obligatorios');
      return;
    }
    const result = await crearProyecto(formProyecto);
    if (result) {
      setFormProyecto(emptyProyecto);
      setVista('listado');
    }
  };

  // Viene del checklist CHEERS: abre "Nuevo proyecto" con el problema, la zona, la prioridad y el resumen ya llenos
  const handleIniciarDesdeCheers = (d) => {
    abrirTab('plan');
    setProyectoActivo(null);
    setFormProyecto({ ...emptyProyecto, titulo: d.problema || '', categoria_delito: d.categoria || '', zona_geografica: d.zona || '', prioridad: d.prioridad, scanning_problema: d.problema || '', descripcion: d.resumen, ...(d.extra || {}) });
    setVista('nuevo');
    setTimeout(() => { const el = document.getElementById('sara-form-nuevo'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150);
  };

  // Solo el rol mando ve el botón de eliminar; además la base de datos exige su propia política de borrado
  const puedeEliminar = user?.rol === 'mando';
  const handleEliminar = async (p) => {
    const ok = await eliminarProyecto(p.id);
    if (ok) { setProyectoActivo(null); setVista('listado'); }
    return ok;
  };

  const handleVerProyecto = (p) => {
    setProyectoActivo(p);
    setVista('detalle');
  };

  const handleGuardarFase = async (campos) => {
    if (!proyectoActivo) return;
    const ok = await actualizarProyecto(proyectoActivo.id, campos);
    if (ok) {
      setProyectoActivo(prev => ({ ...prev, ...campos }));
    }
  };

  const handleAvanzar = async () => {
    if (!proyectoActivo) return;
    const ok = await avanzarFase(proyectoActivo);
    if (ok) {
      const faseInfo = getFaseInfo(proyectoActivo.fase_actual);
      const orden = FASES.map(f => f.key);
      const idx = orden.indexOf(proyectoActivo.fase_actual);
      const siguiente = orden[idx + 1];
      setProyectoActivo(prev => ({
        ...prev,
        fase_actual: siguiente,
        [`${prev.fase_actual}_completado`]: true,
        [`${prev.fase_actual}_fecha_completado`]: new Date().toISOString()
      }));
    }
  };

  // ============================================================================
  // RENDER: PROGRESO VISUAL
  // ============================================================================
  const renderProgreso = (proyecto) => {
    const progreso = getProgreso(proyecto);
    return (
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        {FASES.slice(0, 4).map((f, i) => {
          const completada = proyecto[`${f.key}_completado`];
          const esActual = proyecto.fase_actual === f.key;
          return (
            <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%', display: 'flex',
                alignItems: 'center', justifyContent: 'center', fontSize: 16,
                background: completada ? f.color : esActual ? f.color + '22' : '#d9d9d9',
                color: completada ? COLORS.white : esActual ? f.color : '#1a1a1a',
                border: esActual ? `2px solid ${f.color}` : '2px solid transparent',
                fontWeight: 800
              }}>
                {completada ? '✓' : f.icon}
              </div>
              {i < 3 && (
                <div style={{
                  width: 20, height: 2,
                  background: completada ? f.color : '#d9d9d9'
                }} />
              )}
            </div>
          );
        })}
        <span style={{ fontSize: 16, color: '#1a1a1a', marginLeft: 6 }}>{progreso}%</span>
      </div>
    );
  };

  // ============================================================================
  // RENDER: LISTADO
  // ============================================================================
  const renderListado = () => (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: COLORS.primary, fontSize: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Target size={22} color={COLORS.gold} />
            Plan de acción
          </h2>
          <div style={{ fontSize: 16, color: '#1a1a1a' }}>
            Método SARA · Identificar → Analizar → Responder → Evaluar
          </div>
        </div>
        {['mando','regional','coordinador','direccion_general','coordinador_regional','coordinador_zona'].includes(user?.rol) && (
          <button style={btnPrimary} onClick={() => { setFormProyecto(emptyProyecto); setVista('nuevo'); }}>
            <Plus size={15} /> Nuevo plan de acción
          </button>
        )}
      </div>

      {/* Filtros */}
      <div style={{ ...cardStyle, display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ flex: '0 0 160px' }}>
          <label style={labelStyle}>Fase</label>
          <select style={selectStyle} value={filtroFase} onChange={e => setFiltroFase(e.target.value)}>
            <option value="todos">Todas</option>
            {FASES.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </div>
        <div style={{ flex: '0 0 140px' }}>
          <label style={labelStyle}>Prioridad</label>
          <select style={selectStyle} value={filtroPrioridad} onChange={e => setFiltroPrioridad(e.target.value)}>
            <option value="todos">Todas</option>
            <option value="critica">Crítica</option>
            <option value="alta">Alta</option>
            <option value="media">Media</option>
            <option value="baja">Baja</option>
          </select>
        </div>
        <button style={btnSecondary} onClick={fetchProyectos}>
          <RefreshCw size={18} /> Buscar
        </button>
      </div>

      {/* Resumen por fase */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 14 }}>
        {FASES.slice(0, 4).map(f => {
          const count = proyectos.filter(p => p.fase_actual === f.key).length;
          return (
            <div key={f.key} style={{ ...cardStyle, marginBottom: 0, padding: 12, textAlign: 'center', borderTop: `3px solid ${f.color}`, cursor: 'pointer' }}
              onClick={() => setFiltroFase(filtroFase === f.key ? 'todos' : f.key)}>
              <div style={{ fontSize: 20, marginBottom: 2 }}>{f.icon}</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: f.color }}>{count}</div>
              <div style={{ fontSize: 16, color: '#1a1a1a', fontWeight: 600 }}>{f.label}</div>
            </div>
          );
        })}
      </div>

      {/* Lista */}
      {proyectos.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 40, color: '#1a1a1a' }}>
          <Target size={40} style={{ marginBottom: 10, opacity: 0.4 }} />
          <div style={{ fontSize: 16 }}>Aún no hay planes de acción. Crea uno desde una zona del mapa o con el botón "Nuevo plan de acción".</div>
        </div>
      ) : (
        proyectos.map(p => {
          const faseInfo = getFaseInfo(p.fase_actual);
          return (
            <div key={p.id} style={{ ...cardStyle, cursor: 'pointer', borderLeft: `4px solid ${faseInfo.color}`, transition: 'box-shadow 0.2s' }}
              onClick={() => handleVerProyecto(p)}
              onMouseOver={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.12)'}
              onMouseOut={e => e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.07)'}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: 16, color: COLORS.primary }}>{p.titulo}</span>
                    <span style={badge(faseInfo.color)}>{faseInfo.icon} {faseInfo.label}</span>
                    <span style={badge(getPrioridadColor(p.prioridad))}>{p.prioridad}</span>
                  </div>
                  <div style={{ fontSize: 16, color: '#1a1a1a', marginBottom: 4 }}>
                    <strong>Delito:</strong> {p.categoria_delito}
                    {p.zona_geografica && <> · <strong>Zona:</strong> {p.zona_geografica}</>}
                  </div>
                  {p.descripcion && <div style={{ fontSize: 16, color: '#1a1a1a' }}>{p.descripcion.substring(0, 100)}{p.descripcion.length > 100 ? '...' : ''}</div>}
                </div>
                <div style={{ textAlign: 'right' }}>
                  {renderProgreso(p)}
                  <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 6 }}>{formatFecha(p.created_at)}</div>
                  <div style={{ fontSize: 16, color: '#1a1a1a' }}>{p.nombre_creador}</div>
                  {puedeEliminar && <div style={{ marginTop: 8 }}><BotonEliminar onConfirmar={() => handleEliminar(p)} /></div>}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  // ============================================================================
  // RENDER: NUEVO PROYECTO
  // ============================================================================
  const renderFormNuevo = () => (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <button style={btnSecondary} onClick={() => setVista('listado')}>
          <ChevronLeft size={18} /> Volver
        </button>
        <h3 id="sara-form-nuevo" style={{ ...tituloSeccion, margin: 0, flex: 1 }}>Nuevo plan de acción</h3>
      </div>

      <div style={cardStyle}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Título del plan *</label>
            <input style={inputStyle} placeholder="Ej: Incremento de robo a transeúnte en Zona Renacimiento"
              value={formProyecto.titulo} onChange={e => setFormProyecto({ ...formProyecto, titulo: e.target.value })} />
          </div>
          <div>
            <label style={labelStyle}>Categoría de Delito *</label>
            <input style={inputStyle} placeholder="Ej: Robo a transeúnte"
              value={formProyecto.categoria_delito} onChange={e => setFormProyecto({ ...formProyecto, categoria_delito: e.target.value })} />
          </div>
          <div>
            <label style={labelStyle}>Zona Geográfica</label>
            <input style={inputStyle} placeholder="Ej: Sector Renacimiento, Acapulco"
              value={formProyecto.zona_geografica} onChange={e => setFormProyecto({ ...formProyecto, zona_geografica: e.target.value })} />
          </div>
          <div>
            <label style={labelStyle}>Prioridad</label>
            <select style={selectStyle} value={formProyecto.prioridad}
              onChange={e => setFormProyecto({ ...formProyecto, prioridad: e.target.value })}>
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>Problema inicial</label>
            <input style={inputStyle} placeholder="Describe el patrón detectado"
              value={formProyecto.scanning_problema} onChange={e => setFormProyecto({ ...formProyecto, scanning_problema: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Descripción General</label>
            <textarea style={textareaStyle} placeholder="Contexto y justificación del análisis..."
              value={formProyecto.descripcion} onChange={e => setFormProyecto({ ...formProyecto, descripcion: e.target.value })} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 18, justifyContent: 'flex-end' }}>
          <button style={btnSecondary} onClick={() => setVista('listado')}>Cancelar</button>
          <button style={btnPrimary} onClick={handleCrear} disabled={loading}>
            <Target size={15} /> {loading ? 'Creando...' : 'Crear plan de acción'}
          </button>
        </div>
      </div>
    </div>
  );

  // ============================================================================
  // RENDER: DETALLE DEL PROYECTO
  // ============================================================================
  const renderDetalle = () => {
    if (!proyectoActivo) return null;
    const p = proyectoActivo;
    const faseInfo = getFaseInfo(p.fase_actual);

    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <button style={btnSecondary} onClick={() => { setVista('listado'); setProyectoActivo(null); }}>
            <ChevronLeft size={18} /> Volver
          </button>
          <div style={{ flex: 1 }}>
            <span style={{ fontWeight: 800, fontSize: 16, color: COLORS.primary }}>{p.titulo}</span>
            <span style={{ marginLeft: 10, ...badge(faseInfo.color) }}>{faseInfo.icon} {faseInfo.label}</span>
            <span style={{ marginLeft: 6, ...badge(getPrioridadColor(p.prioridad)) }}>{p.prioridad}</span>
          </div>
          {puedeEliminar && <BotonEliminar onConfirmar={() => handleEliminar(p)} />}
        </div>

        {/* Progreso visual grande */}
        <div style={{ ...cardStyle, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {FASES.slice(0, 4).map((f, i) => {
              const completada = p[`${f.key}_completado`];
              const esActual = p.fase_actual === f.key;
              return (
                <React.Fragment key={f.key}>
                  <div style={{ textAlign: 'center', flex: '0 0 auto' }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: '50%', margin: '0 auto 6px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 18, fontWeight: 800,
                      background: completada ? f.color : esActual ? f.color + '15' : '#f5f5f5',
                      color: completada ? COLORS.white : esActual ? f.color : '#d9d9d9',
                      border: esActual ? `3px solid ${f.color}` : '3px solid transparent',
                      transition: 'all 0.3s'
                    }}>
                      {completada ? '✓' : f.icon}
                    </div>
                    <div style={{ fontSize: 16, fontWeight: esActual ? 800 : 500, color: esActual ? f.color : completada ? f.color : '#1a1a1a' }}>
                      {f.label}
                    </div>
                    <div style={{ fontSize: 16, color: '#1a1a1a' }}>{f.desc}</div>
                    {p[`${f.key}_fecha_completado`] && (
                      <div style={{ fontSize: 16, color: '#1a1a1a', marginTop: 2 }}>
                        {formatFecha(p[`${f.key}_fecha_completado`])}
                      </div>
                    )}
                  </div>
                  {i < 3 && (
                    <div style={{ flex: 1, height: 3, background: completada ? f.color : '#d9d9d9', margin: '0 6px', borderRadius: 2, alignSelf: 'center', marginBottom: 30 }} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Contenido de la fase actual */}
        {p.fase_actual === 'scanning' && <FaseScanning key={p.id} p={p} onGuardar={handleGuardarFase} />}
        {p.fase_actual === 'analysis' && <FaseAnalysis key={p.id} p={p} onGuardar={handleGuardarFase} />}
        {p.fase_actual === 'response' && <FaseResponse key={p.id} p={p} onGuardar={handleGuardarFase} />}
        {p.fase_actual === 'assessment' && <FaseAssessment key={p.id} p={p} onGuardar={handleGuardarFase} />}
        {p.fase_actual === 'cerrado' && renderCerrado(p)}

        {/* Botón avanzar fase */}
        {p.fase_actual !== 'cerrado' && (
          <div style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 16, color: '#1a1a1a' }}>
              Cuando completes esta fase, avanza a la siguiente
            </span>
            <button style={{ ...btnPrimary, background: faseInfo.color, color: faseInfo.color === '#b69054' ? '#001a4d' : '#ffffff' }} onClick={handleAvanzar}>
              Avanzar a {FASES[FASES.findIndex(f => f.key === p.fase_actual) + 1]?.label || 'Cerrar'} <ArrowRight size={15} />
            </button>
          </div>
        )}
      </div>
    );
  };

  // === FASE: SCANNING ===

  // === FASE: ANALYSIS ===

  // === FASE: RESPONSE ===

  // === FASE: ASSESSMENT ===

  // === CERRADO ===
  const renderCerrado = (p) => (
    <div style={{ ...cardStyle, background: '#f5f5f5', textAlign: 'center', padding: 30 }}>
      <CheckCircle size={40} color="#001a4d" style={{ marginBottom: 10 }} />
      <div style={{ fontSize: 16, fontWeight: 800, color: COLORS.primary, marginBottom: 6 }}>Plan de acción completado</div>
      <div style={{ fontSize: 16, color: '#1a1a1a' }}>
        Los 4 pasos fueron completados. {p.assessment_requiere_nuevo_ciclo ? 'Se recomienda iniciar un nuevo plan de acción.' : 'Revisa la evaluación para confirmar si el problema se resolvió.'}
      </div>
    </div>
  );

  // ============================================================================
  // RENDER PRINCIPAL
  // ============================================================================
  return (
    <div style={{ padding: '10px 0' }}>
      {error && (
        <div style={{ ...cardStyle, background: '#ffffff', borderLeft: '4px solid #b69054', display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#8b1e1e', fontSize: 16 }}>{error}</span>
          <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8b1e1e', fontSize: 20, fontWeight: 700, minHeight: 44, minWidth: 44 }}>✕</button>
        </div>
      )}

{/* Encabezado de la sección */}
      <div style={{ marginBottom: 12 }}>
        <h2 style={{ ...tituloSeccion, fontSize: 28, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Target size={28} color={COLORS.gold} /> Análisis Criminal
        </h2>
        <div style={{ fontSize: 18, fontWeight: 600, color: '#1a1a1a' }}>Dónde y cuándo ocurre el delito, y qué hacemos al respecto.</div>
        {/* Alcance de lo que ve cada persona: lo decide la base de datos, aquí solo se le explica */}
        {(user?.rol === 'coordinador' || user?.rol === 'agente') && (
          <div style={{ marginTop: 8, fontSize: 16, fontWeight: 600, color: user?.zona ? '#001a4d' : '#001a4d', background: user?.zona ? '#f5f5f5' : '#f5ede0', border: '1px solid ' + (user?.zona ? '#d9d9d9' : '#b69054'), borderRadius: 8, padding: '8px 12px', display: 'inline-block' }}>
            {user?.zona
              ? 'Estás viendo tu coordinación de zona: ' + user.zona
              : 'Tu cuenta no tiene coordinación de zona asignada, por eso no verás casos. Pide a la Subcoordinación Administrativa que la registre.'}
          </div>
        )}
        {user?.rol === 'regional' && (
          <div style={{ marginTop: 8, fontSize: 16, fontWeight: 600, color: '#001a4d', background: '#f5f5f5', border: '1px solid #d9d9d9', borderRadius: 8, padding: '8px 12px', display: 'inline-block' }}>
            Vista regional: todas las coordinaciones de {user?.region || 'tu región'}, en conjunto
          </div>
        )}
      </div>

      {/* Botones de sección con el mismo estilo que Detenidos y Víctimas y Testigos */}
      <div role="tablist" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {TABS.filter((t) => t.key !== 'importar' || user?.rol === 'mando').map((t) => {
          const Icono = t.icon; const activa = tab === t.key;
          return (
            <button key={t.key} role="tab" aria-selected={activa} onClick={() => abrirTab(t.key)}
              style={{ padding: '10px 20px', borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, border: activa ? '2px solid #b69054' : '1px solid #d9d9d9', background: activa ? '#f5ede0' : '#ffffff', color: '#001a4d', fontSize: 16, fontWeight: 700 }}>
              <Icono size={18} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* Mapa y panel comparten datos y filtros: se mantienen montados y solo cambia lo que se ve */}
      {MOSTRAR_MAPA_CALOR && visitadas.mapa && (
        <div style={{ display: tab === 'mapa' || tab === 'panel' || tab === 'resumen' || tab === 'importar' ? 'block' : 'none' }}>
          {tab === 'importar'
            ? <NotaUso objetivo="Alimentar el mapa con los homicidios dolosos: el Excel del regional (histórico) o la tarjeta informativa (tiempo real)." uso="Importar Excel: sube el mes completo. Pegar tarjeta informativa: pega el texto, revisa y guarda. Si falta un punto, corrígelo en Revisar ubicaciones." />
            : tab === 'resumen'
              ? <NotaUso objetivo="Dar al mando el panorama del mes en una sola pantalla." uso="Cada bloque dice qué muestra. La hoja de una página se imprime o se guarda como PDF." />
              : tab === 'panel'
              ? <NotaUso objetivo="Comparar qué municipios, colonias y delitos tienen más incidencia." uso="Usa los mismos filtros del mapa; las gráficas cambian al instante." />
              : <NotaUso objetivo="Ver dónde se concentran los homicidios y qué zonas requieren atención prioritaria." uso="Elige fechas o delito en los filtros y presiona una zona para verla en el mapa." />}
          <ErrorPestana>
            <MapaCalor user={user} seccion={tab === 'panel' ? 'panel' : tab === 'resumen' ? 'resumen' : tab === 'mapa' ? 'mapa' : tab === 'importar' ? 'importar' : 'oculto'} onIniciarProyecto={handleIniciarDesdeCheers} onImportar={() => abrirTab('importar')} />
          </ErrorPestana>
        </div>
      )}

      {visitadas.cheers && (
        <div style={{ display: tab === 'cheers' ? 'block' : 'none' }}>
          <ErrorPestana><ChecklistCHEERS onIniciarProyecto={handleIniciarDesdeCheers} /></ErrorPestana>
        </div>
      )}
      {visitadas.triangulo && (
        <div style={{ display: tab === 'triangulo' ? 'block' : 'none' }}>
          <ErrorPestana><TrianguloProblema /></ErrorPestana>
        </div>
      )}

      {tab === 'plan' && (
        <ErrorPestana>
          {vista === 'listado' && <NotaUso objetivo="Documentar y dar seguimiento a lo que se hará en una zona." uso="Se abre desde una zona del mapa o desde el checklist, y avanza en 4 pasos: Identificar, Analizar, Responder y Evaluar (método SARA)." />}
          {vista === 'listado' && renderListado()}
          {vista === 'nuevo' && renderFormNuevo()}
          {vista === 'detalle' && renderDetalle()}
        </ErrorPestana>
      )}

      {loading && (
        <div style={{ textAlign: 'center', padding: 20, color: '#1a1a1a' }}>
          <RefreshCw size={20} style={{ animation: 'spin 1s linear infinite' }} />
          <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
        </div>
      )}
    </div>
  );
}
