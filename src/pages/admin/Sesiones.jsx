import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import ActionMenu from '../../components/ui/ActionMenu.jsx';
import DualScrollTable from '../../components/ui/DualScrollTable.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import MetodoPagoSelect from '../../components/ui/MetodoPagoSelect.jsx';
import PacienteAutocomplete from '../../components/ui/PacienteAutocomplete.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import CargaRapidaModal from './CargaRapidaModal.jsx';

import { useAuth } from '../../hooks/useAuth.js';
import { useConsultorio } from '../../hooks/useConsultorio.js';
import { useOverlayClose } from '../../hooks/useOverlayClose.js';
import {
  ESTADOS_PACIENTE,
  ESTADOS_PAGO_SESION,
  ESTADOS_USUARIO,
  formatoARS,
  ROLES,
  TIPOS_METODO_PAGO,
} from '../../lib/constants.js';
import { getMetodosPaciente, suscribirPacientesConsultorio } from '../../lib/pacientes.js';
import { suscribirMiembrosConsultorio, suscribirProfesionales } from '../../lib/profesionales.js';
import {
  nombreMetodoDeSesion,
  calcularSplit,
  crearSesion,
  actualizarSesion,
  editarMontoLiquidado,
  eliminarSesion,
  finDeMes,
  getCantidadSesiones,
  inicioDeMes,
  liquidarMontoSesion,
  marcarSesionDebida,
  marcarSesionPagada,
  marcarSesionesMesPagadas,
  nombreDelMes,
  suscribirSesionesConsultorio,
  totalesGlobales,
  validarFechaContraConsultorio,
} from '../../lib/sesiones.js';
import { marcarPendientesComoObsoletas } from '../../lib/solicitudes.js';

import './Sesiones.css';
import { nombrePaciente } from '../../lib/pacientes.js';

/* ============================================================
   Iconos
   ============================================================ */
const PlusIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 4v16m8-8H4" />
  </svg>
);
const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
const ChevronLeft = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 18 9 12 15 6" />
  </svg>
);
const ChevronRight = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);
const EditIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);
const TrashIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-2 14a2 2 0 01-2 2H9a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
  </svg>
);
const CopyIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
  </svg>
);
const CheckIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);
const RevertIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="1 4 1 10 7 10" />
    <path d="M3.51 15a9 9 0 102.13-9.36L1 10" />
  </svg>
);
const LockIcon = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0110 0v4" />
  </svg>
);

/* ============================================================
   Helpers
   ============================================================ */
/* Nombre para ordenar alfabeticamente. Si el paciente ya no existe, se usa
   el id para que el orden siga siendo estable en vez de saltar. */
function nombreDePaciente(pac, fallback = '') {
  return pac ? nombrePaciente(pac) : String(fallback);
}

function nombreProfesional(p) {
  return p?.displayName || p?.email || '—';
}
function inicialesPaciente(p) {
  return ((p.apellido?.[0] ?? '') + (p.nombre?.[0] ?? '')).toUpperCase() || '·';
}

function formatoFechaHoraCorta(date) {
  if (!date) return '—';
  const d = date.toDate ? date.toDate() : new Date(date);
  const dia = d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
  const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  return { dia, hora };
}


/* Cuando se marco pagada, en corto. Va en la fila misma: es lo que se
   pregunta cuando alguien discute un pago, y hasta ahora habia que abrir
   el modal de edicion para verlo.

   El anio solo aparece si no es el corriente: la tabla ya esta parada en
   un mes, asi que repetirlo seria ruido. Las sesiones marcadas pagadas
   antes de que existiera fechaPago no tienen el dato y no muestran nada —
   mejor vacio que una fecha inventada. */
function fechaDePagoCorta(sesion) {
  const f = sesion?.fechaPago;
  if (!f) return null;
  const d = f.toDate ? f.toDate() : new Date(f);
  if (!(d instanceof Date) || isNaN(d.getTime())) return null;
  const corta = d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
  const anio = d.getFullYear();
  const dia = anio === new Date().getFullYear() ? corta : `${corta} ${String(anio).slice(-2)}`;
  const larga = d.toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });

  /* A quien se le pago, recortado. En una celda angosta un "Adriana
     Barrozo" entero empuja la columna, y con dos o tres admins las
     primeras cuatro letras ya alcanzan para distinguirlos. El nombre
     completo queda en el title, que es donde se va a mirar si hay duda. */
  const receptor = (sesion.receptorNombre || '').trim();
  const corto = receptor.length > 4 ? `${receptor.slice(0, 4)}...` : receptor;

  return {
    dia,
    larga,
    receptor,
    texto: corto ? `pago ${dia} ${corto}` : `pago ${dia}`,
    title: receptor ? `Pagada el ${larga} · ${receptor}` : `Pagada el ${larga}`,
  };
}

function dateAInputValue(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Igual que dateAInputValue pero solo día (para <input type="date">)
function dateAInputValueDia(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/* ============================================================
   Pagina principal
   ============================================================ */
export default function Sesiones() {
  const { user } = useAuth();
  const { consultorio, loading: loadingConsultorio } = useConsultorio();

  const [mes, setMes] = useState(() => inicioDeMes(new Date()));

  const [sesiones, setSesiones] = useState([]);
  const [pacientes, setPacientes] = useState([]);
  const [profesionales, setProfesionales] = useState([]);
  const [loadingSesiones, setLoadingSesiones] = useState(true);

  const [busqueda, setBusqueda] = useState('');
  const [filtroProfesional, setFiltroProfesional] = useState('todos');
  const [filtroMetodo, setFiltroMetodo] = useState('todos');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  // 'fecha' es el orden natural del registro; 'paciente' sirve para cotejar
  // contra una lista de nombres, que es como llegan las obras sociales.
  const [orden, setOrden] = useState('fecha');

  const [editando, setEditando] = useState(null);
  const [liquidando, setLiquidando] = useState(null);
  const [pagarMesOpen, setPagarMesOpen] = useState(false);
  const [cargaRapidaOpen, setCargaRapidaOpen] = useState(false);
  const [liquidarMasivoOpen, setLiquidarMasivoOpen] = useState(false);
  const [quienRecibioSesion, setQuienRecibioSesion] = useState(null); // sesion pendiente de receptor

  // Admins del consultorio (dinamicos desde Firestore) para "¿Quién recibió?"
  const [miembros, setMiembros] = useState([]);
  const admins = useMemo(
    () => miembros.filter((m) => m.rol === 'admin' || m.esAdminDelConsultorio),
    // Nota: coadmin (rol='coadmin') queda excluido del reparto y de "¿Quién recibió?"
    [miembros],
  );

  // Si venimos del Dashboard con state { abrirNueva: true }, abrimos
  // el modal de nueva sesion automaticamente y limpiamos el state.
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.state?.abrirNueva) {
      setEditando('nueva');
      navigate(location.pathname, { replace: true, state: {} });
    }
    // navigate es estable en react-router v6 y pathname no cambia mientras
    // se esta en esta pagina, asi que declararlas no altera cuando corre.
  }, [location.state?.abrirNueva, location.pathname, navigate]);

  // sesion a la que vamos a cargarle el monto

  useEffect(() => {
    if (!user?.consultorioId) return;
    setLoadingSesiones(true);
    const desde = inicioDeMes(mes);
    const hasta = finDeMes(mes);
    const unsub = suscribirSesionesConsultorio(
      user.consultorioId,
      (data) => {
        setSesiones(data);
        setLoadingSesiones(false);
      },
      { desde, hasta },
    );
    return unsub;
  }, [user?.consultorioId, mes]);

  useEffect(() => {
    if (!user?.consultorioId) return;
    return suscribirPacientesConsultorio(user.consultorioId, setPacientes);
  }, [user?.consultorioId]);

  useEffect(() => {
    if (!user?.consultorioId) return;
    return suscribirProfesionales(user.consultorioId, setProfesionales);
  }, [user?.consultorioId]);

  useEffect(() => {
    if (!user?.consultorioId) return;
    return suscribirMiembrosConsultorio(user.consultorioId, setMiembros);
  }, [user?.consultorioId]);

  const profesionalesActivos = useMemo(
    () => profesionales.filter((p) => p.estado === ESTADOS_USUARIO.ACTIVO),
    [profesionales],
  );

  const pacientesActivos = useMemo(
    () => pacientes.filter((p) => p.estado === ESTADOS_PACIENTE.ACTIVO),
    [pacientes],
  );

  const metodos = useMemo(
    () => consultorio?.metodosPagoPaciente ?? [],
    [consultorio?.metodosPagoPaciente],
  );

  // Un solo mapa id -> metodo para toda la pantalla: lo usan la tabla, la
  // carga rapida y el modal de liquidacion.
  const mapaMetodos = useMemo(
    () => Object.fromEntries(metodos.map((m) => [m.id, m])),
    [metodos],
  );

  const mapaProfesionales = useMemo(() => {
    const m = {};
    for (const p of profesionales) m[p.uid] = p;
    return m;
  }, [profesionales]);

  const mapaPacientes = useMemo(() => {
    const m = {};
    for (const p of pacientes) m[p.id] = p;
    return m;
  }, [pacientes]);

  const sesionesFiltradas = useMemo(() => {
    let list = sesiones;

    if (filtroProfesional !== 'todos') {
      list = list.filter((s) => s.profesionalUid === filtroProfesional);
    }
    if (filtroMetodo !== 'todos') {
      list = list.filter((s) => s.metodoPagoId === filtroMetodo);
    }
    if (filtroEstado !== 'todos') {
      list = list.filter((s) => s.estadoPago === filtroEstado);
    }

    const q = busqueda.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => {
        const pac = mapaPacientes[s.pacienteId];
        const prof = mapaProfesionales[s.profesionalUid];
        const pacStr = pac ? `${pac.nombre ?? ''} ${pac.apellido ?? ''} ${pac.dni ?? ''}`.toLowerCase() : '';
        const profStr = prof ? `${prof.displayName ?? ''} ${prof.email ?? ''}`.toLowerCase() : '';
        return pacStr.includes(q) || profStr.includes(q);
      });
    }

    if (orden === 'paciente') {
      list = [...list].sort((a, b) => nombreDePaciente(mapaPacientes[a.pacienteId], a.pacienteId)
        .localeCompare(nombreDePaciente(mapaPacientes[b.pacienteId], b.pacienteId), 'es', { sensitivity: 'base' }));
    }

    /* Agrupa por metodo dejando las filas del mismo metodo juntas: primero
       los de pago inmediato y despues los diferidos, cada bloque alfabetico,
       y adentro de cada metodo los pacientes tambien alfabeticos.

       El orden inmediato -> diferido no es alfabetico a proposito: son dos
       realidades distintas. Lo inmediato ya se cobro y tiene numeros; lo
       diferido espera a que la obra social liquide y muestra guiones. Verlos
       mezclados obliga a saltear filas todo el tiempo.

       El nombre sale de nombreMetodoDeSesion y no del que quedo guardado en
       la sesion: si se renombro el metodo, el guardado es el viejo y dos
       tandas del mismo metodo se ordenarian por separado. */
    if (orden === 'metodo') {
      const esDiferido = (x) => (x.metodoPagoTipo === TIPOS_METODO_PAGO.DIFERIDO ? 1 : 0);
      list = [...list].sort((a, b) => {
        const porTipo = esDiferido(a) - esDiferido(b);
        if (porTipo !== 0) return porTipo;

        const porMetodo = nombreMetodoDeSesion(a, mapaMetodos)
          .localeCompare(nombreMetodoDeSesion(b, mapaMetodos), 'es', { sensitivity: 'base' });
        if (porMetodo !== 0) return porMetodo;

        return nombreDePaciente(mapaPacientes[a.pacienteId], a.pacienteId)
          .localeCompare(nombreDePaciente(mapaPacientes[b.pacienteId], b.pacienteId), 'es', { sensitivity: 'base' });
      });
    }

    return list;
  }, [sesiones, busqueda, filtroProfesional, filtroMetodo, filtroEstado, orden,
    mapaPacientes, mapaProfesionales, mapaMetodos]);

  const stats = useMemo(() => totalesGlobales(sesionesFiltradas), [sesionesFiltradas]);
  const cobrado = stats.totalConsultorio - stats.debido;

  /* El coadmin entra a esta pantalla igual que el admin (ProtectedRoute lo
     deja pasar), asi que no alcanza con estar en /admin para asumir admin. */
  const esAdminEstricto = user?.rol === ROLES.ADMIN || user?.rol === ROLES.SUPERADMIN;

  /* ---- Handlers ---- */

  async function handleGuardar(input) {
    if (editando === 'nueva') {
      await crearSesion(input, user.uid);
    } else {
      await actualizarSesion(editando.id, input, user.uid);
      try {
        await marcarPendientesComoObsoletas({
          consultorioId: user.consultorioId,
          sesionId: editando.id,
          motivo: 'La sesión fue modificada directamente por el administrador.',
          adminUid: user.uid,
          adminNombre: user.displayName || user.email,
        });
      } catch (err) {
        console.error('Error marcando solicitudes como obsoletas:', err);
      }
    }
    setEditando(null);
  }

  async function handleEliminar(sesion) {
    const pac = mapaPacientes[sesion.pacienteId];
    const ok = confirm(
      `¿Eliminar la sesión del ${formatoFechaHoraCorta(sesion.fecha).dia} con ${pac ? nombrePaciente(pac) : 'el paciente'}?\n\nEsta acción no se puede deshacer.`,
    );
    if (!ok) return;
    try {
      try {
        await marcarPendientesComoObsoletas({
          consultorioId: user.consultorioId,
          sesionId: sesion.id,
          motivo: 'La sesión fue eliminada directamente por el administrador.',
          adminUid: user.uid,
          adminNombre: user.displayName || user.email,
        });
      } catch (err) {
        console.error('Error marcando solicitudes como obsoletas:', err);
      }
      await eliminarSesion(sesion.id);
    } catch (err) {
      alert(err.message || 'No se pudo eliminar la sesión.');
    }
  }

  async function handleTogglePagado(sesion) {
    if (sesion.estadoPago === ESTADOS_PAGO_SESION.DEBIDO) {
      if (admins.length === 1) {
        // Un solo admin → no preguntar, asignar automáticamente
        const admin = admins[0];
        try {
          await marcarSesionPagada(sesion.id, user.uid, {
            uid: admin.uid,
            nombre: admin.displayName || admin.email || admin.uid,
          });
        } catch (err) {
          alert(err.message || 'No se pudo cambiar el estado.');
        }
      } else {
        // Más de un admin → preguntar quién recibió
        setQuienRecibioSesion(sesion);
      }
    } else {
      try {
        await marcarSesionDebida(sesion.id, user.uid);
      } catch (err) {
        alert(err.message || 'No se pudo cambiar el estado.');
      }
    }
  }

  async function handleConfirmarReceptor(receptor, fechaPago) {
    if (!quienRecibioSesion) return;
    try {
      await marcarSesionPagada(quienRecibioSesion.id, user.uid, receptor, fechaPago ?? null);
    } catch (err) {
      alert(err.message || 'No se pudo marcar como pagada.');
    } finally {
      setQuienRecibioSesion(null);
    }
  }

  // Abre el modal de liquidacion para cargar el monto de una sesion
  // de obra social que estaba en pendiente_monto. El admin siempre
  // puede liquidar directo.
  function handleAbrirLiquidar(sesion) {
    setLiquidando(sesion);
  }

  async function handleConfirmarLiquidar(valor) {
    if (!liquidando) return;
    if (liquidando.estadoPago === ESTADOS_PAGO_SESION.PENDIENTE_MONTO) {
      await liquidarMontoSesion(liquidando.id, valor, user.uid);
    } else {
      // Ya estaba liquidada (debido) — corregimos el monto
      await editarMontoLiquidado(liquidando.id, valor, user.uid);
    }
    setLiquidando(null);
  }

  if (loadingConsultorio) {
    return (
      <div className="cp-sesiones">
        <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
          <Spinner size={24} />
        </div>
      </div>
    );
  }

  const hayPrereqs = profesionalesActivos.length > 0
    && pacientesActivos.length > 0
    && metodos.length > 0;

  return (
    <div className="cp-sesiones">
      <header className="cp-sesiones-header">
        <div>
          <h1 className="cp-page-title">Sesiones</h1>
          <p className="cp-page-sub">
            Registro de sesiones del consultorio. {stats.cantidad === 0
              ? 'Sin sesiones este mes.'
              : `${stats.cantidad} sesione${stats.cantidad === 1 ? '' : 's'} en ${nombreDelMes(mes)}${stats.cantidad !== stats.cantidadRegistros ? ` (${stats.cantidadRegistros} registro${stats.cantidadRegistros === 1 ? '' : 's'})` : ''}.`
            }
          </p>
          <SelectorMes mes={mes} setMes={setMes} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch' }}>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button
              variant="secondary"
              onClick={() => setCargaRapidaOpen(true)}
              disabled={!hayPrereqs}
              style={{ flex: 1 }}
            >
              Carga rápida
            </Button>
            <Button
              variant="primary"
              icon={<PlusIcon />}
              onClick={() => setEditando('nueva')}
              disabled={!hayPrereqs}
              style={{ flex: 1 }}
            >
              Registrar sesión
            </Button>
          </div>
          <Button
            variant="secondary"
            type="button"
            onClick={() => setPagarMesOpen(true)}
            disabled={!hayPrereqs}
          >
            Marcar mes como pagado
          </Button>
          <Button
            variant="secondary"
            type="button"
            onClick={() => setLiquidarMasivoOpen(true)}
            disabled={!hayPrereqs}
          >
            Liquidar sesiones OS
          </Button>
        </div>
      </header>

      {!hayPrereqs && (
        <div className="cp-sesiones-empty">
          <div className="cp-sesiones-empty__mark">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h2 className="cp-sesiones-empty__title">Falta configuración previa</h2>
          <p className="cp-sesiones-empty__desc">
            Para registrar sesiones necesitás tener al menos un profesional activo,
            un paciente cargado y un método de pago configurado.
          </p>
        </div>
      )}

      {hayPrereqs && (
        <>
          <StatsCards stats={stats} cobrado={cobrado} />

          <div className="cp-sesiones-filtros">
            <div className="cp-sesiones-filtros__search">
              <SearchIcon />
              <input
                type="text"
                placeholder="Buscar por paciente, profesional o DNI…"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
            <select
              className="cp-sesiones-filtros__select"
              value={filtroProfesional}
              onChange={(e) => setFiltroProfesional(e.target.value)}
            >
              <option value="todos">Todos los profesionales</option>
              {profesionalesActivos.map((p) => (
                <option key={p.uid} value={p.uid}>{nombreProfesional(p)}</option>
              ))}
            </select>
            <MetodoPagoSelect
              className="cp-sesiones-filtros__select"
              metodos={metodos}
              value={filtroMetodo}
              onChange={(e) => setFiltroMetodo(e.target.value)}
            >
              <option value="todos">Todos los métodos</option>
            </MetodoPagoSelect>
            <select
              className="cp-sesiones-filtros__select"
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
            >
              <option value="todos">Todos los estados</option>
              <option value={ESTADOS_PAGO_SESION.PENDIENTE_MONTO}>A liquidar</option>
              <option value={ESTADOS_PAGO_SESION.DEBIDO}>Deben</option>
              <option value={ESTADOS_PAGO_SESION.PAGADO}>Pagadas</option>
            </select>
            <select
              className="cp-sesiones-filtros__select"
              value={orden}
              onChange={(e) => setOrden(e.target.value)}
              aria-label="Ordenar sesiones"
            >
              <option value="fecha">Por fecha</option>
              <option value="paciente">Por paciente (A-Z)</option>
              <option value="metodo">Por método de pago</option>
            </select>
          </div>

          {loadingSesiones ? (
            <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
              <Spinner size={24} label="Cargando sesiones…" />
            </div>
          ) : sesiones.length === 0 ? (
            <div className="cp-sesiones-empty">
              <div className="cp-sesiones-empty__mark">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 7V3m8 4V3M3 11h18M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h2 className="cp-sesiones-empty__title">Sin sesiones en {nombreDelMes(mes)}</h2>
              <p className="cp-sesiones-empty__desc">
                Cuando se registren sesiones de este mes, las vas a ver acá con el desglose
                de cuánto va al consultorio y cuánto al profesional.
              </p>
              <Button variant="primary" icon={<PlusIcon />} onClick={() => setEditando('nueva')}>
                Registrar primera sesión
              </Button>
            </div>
          ) : sesionesFiltradas.length === 0 ? (
            <div className="cp-sesiones-empty">
              <p className="cp-sesiones-empty__desc">
                Ninguna sesión coincide con los filtros aplicados.
              </p>
            </div>
          ) : (
            <>
              {/* Solo el admin: el coadmin no reparte plata ni maneja las
                  listas que se le pasan a la obra social. */}
              {esAdminEstricto && (
                <div className="cp-sesiones-tabla-barra">
                  <BotonCopiarTabla
                    sesiones={sesionesFiltradas}
                    mapaPacientes={mapaPacientes}
                    mes={mes}
                  />
                </div>
              )}
              <TablaSesiones
                sesiones={sesionesFiltradas}
                mapaPacientes={mapaPacientes}
                mapaProfesionales={mapaProfesionales}
                mapaMetodos={mapaMetodos}
                onEditar={(s) => setEditando(s)}
                onEliminar={handleEliminar}
                onTogglePagado={handleTogglePagado}
                onLiquidar={handleAbrirLiquidar}
                puedeCopiar={esAdminEstricto}
              />
            </>
          )}
        </>
      )}

      {cargaRapidaOpen && (
        <CargaRapidaModal
          mesContexto={mes}
          esAdmin
          profesionales={profesionalesActivos}
          pacientes={pacientesActivos}
          mapaMetodos={mapaMetodos}
          metodos={metodos}
          consultorioId={user.consultorioId}
          uid={user.uid}
          onClose={() => setCargaRapidaOpen(false)}
        />
      )}

      {editando && (
        <SesionModal
          sesion={editando === 'nueva' ? null : editando}
          profesionales={profesionalesActivos}
          pacientes={pacientesActivos}
          metodos={metodos}
          esAdmin
          consultorio={consultorio}
          consultorioId={user.consultorioId}
          onClose={() => setEditando(null)}
          onGuardar={handleGuardar}
        />
      )}

      {liquidando && (
        <LiquidarMontoModal
          sesion={liquidando}
          paciente={mapaPacientes[liquidando.pacienteId]}
          mapaMetodos={mapaMetodos}
          esCorreccion={liquidando.estadoPago === ESTADOS_PAGO_SESION.DEBIDO}
          onClose={() => setLiquidando(null)}
          onConfirmar={handleConfirmarLiquidar}
        />
      )}

      {quienRecibioSesion && (
        <QuienRecibioModal
          admins={admins}
          sesion={quienRecibioSesion}
          paciente={mapaPacientes[quienRecibioSesion.pacienteId]}
          onClose={() => setQuienRecibioSesion(null)}
          onConfirmar={handleConfirmarReceptor}
        />
      )}

      {liquidarMasivoOpen && (
        <LiquidarMasivoModal
          consultorioId={user.consultorioId}
          profesionales={profesionalesActivos}
          mapaPacientes={mapaPacientes}
          mapaMetodos={mapaMetodos}
          uid={user.uid}
          onClose={() => setLiquidarMasivoOpen(false)}
        />
      )}

      {pagarMesOpen && (
        <PagarMesModal
          consultorioId={user.consultorioId}
          profesionales={profesionalesActivos}
          pacientes={pacientesActivos}
          mapaPacientes={mapaPacientes}
          mapaMetodos={mapaMetodos}
          admins={admins}
          uid={user.uid}
          onClose={() => setPagarMesOpen(false)}
        />
      )}
    </div>
  );
}

/* ============================================================
   Copiar la tabla como lista de pacientes
   ----------------------------------------------------------------
   Lo que se copia va a un chat, no a una planilla: el mes como titulo y
   una linea por registro con el paciente y cuantas sesiones tiene. Nada
   de plata — es la lista para chequear contra la planilla de la obra
   social o para pasarle al profesional.

   Copia lo que se esta viendo, filtros y orden incluidos: si la tabla
   esta filtrada por profesional, la lista sale de ese profesional.
   ============================================================ */
function nombreDeMesSolo(mes) {
  const m = mes.toLocaleDateString('es-AR', { month: 'long' });
  return m.charAt(0).toUpperCase() + m.slice(1);
}

function nombreYApellido(pac, fallback) {
  if (!pac) return fallback || 'Paciente eliminado';
  const s = `${pac.nombre ?? ''} ${pac.apellido ?? ''}`.trim();
  return s || fallback || 'Paciente';
}

/* El estado, en una palabra sola. El badge de la tabla dice "Debe" /
   "Pagada" / "A liquidar", pero en la lista conviene que no tenga espacios:
   se lee de un vistazo pegada al parentesis. */
const ESTADO_EN_LISTA = {
  [ESTADOS_PAGO_SESION.PAGADO]: 'Pago',
  [ESTADOS_PAGO_SESION.DEBIDO]: 'NoPago',
  [ESTADOS_PAGO_SESION.PENDIENTE_MONTO]: 'PorLiquidar',
};

/* La lista se lee de arriba hacia abajo buscando lo que falta, asi que lo
   cerrado va primero y lo que se debe queda al final, que es donde se mira.
   El sort de JS es estable: dentro de cada estado se mantiene el orden de
   la tabla (fecha, paciente o metodo, lo que este elegido). */
const ORDEN_ESTADO_LISTA = {
  [ESTADOS_PAGO_SESION.PAGADO]: 0,
  [ESTADOS_PAGO_SESION.PENDIENTE_MONTO]: 1,
  [ESTADOS_PAGO_SESION.DEBIDO]: 2,
};

/* conEstado false es la lista pelada (paciente y cantidad, sin Pago/NoPago
   ni total), para pasarle al profesional o a la obra social sin mostrar
   quien debe. Mantiene el mismo orden que la otra: asi las dos versiones
   de un mismo mes se pueden comparar renglon por renglon. */
function textoTablaSesiones(sesiones, mapaPacientes, mes, { conEstado = true } = {}) {
  const ordenadas = [...sesiones].sort(
    (a, b) => (ORDEN_ESTADO_LISTA[a.estadoPago] ?? 9) - (ORDEN_ESTADO_LISTA[b.estadoPago] ?? 9),
  );
  const lineas = ordenadas.map((s, i) => {
    const nombre = nombreYApellido(mapaPacientes[s.pacienteId], s.pacienteNombre);
    const base = `${i + 1}- ${nombre}(${getCantidadSesiones(s)})`;
    if (!conEstado) return base;
    const estado = ESTADO_EN_LISTA[s.estadoPago] || s.estadoPago;
    return `${base} ${estado}`;
  });

  if (!conEstado) return `${nombreDeMesSolo(mes)}:\n${lineas.join('\n')}`;

  /* Cierra con lo que todavia no entro, en la parte del consultorio: es el
     numero que se busca despues de leer la lista. Las de obra social sin
     monto no suman — todavia no se sabe cuanto van a liquidar — y por eso
     el total dice "NoPago" y no "lo que falta". */
  const totalNoPago = ordenadas
    .filter((s) => s.estadoPago === ESTADOS_PAGO_SESION.DEBIDO)
    .reduce((acc, s) => acc + (Number(s.montoConsultorio) || 0), 0);

  return `${nombreDeMesSolo(mes)}:\n${lineas.join('\n')}`
    + `\n\nTotal NoPago (al consultorio): ${formatoARS.format(totalNoPago)}`;
}

/* Una fila sola, en una frase. Es para pegar en un chat cuando se discute
   una sesion puntual: quien, cuantas, cuanto y como se reparte.

   El apellido va primero y sin coma, que es como se nombra al paciente
   cuando se lo escribe en una frase. Los montos van pegados al signo
   ("$151.699") porque es un texto para leer, no una planilla. */
function textoFilaSesion(sesion, mapaPacientes) {
  const pac = mapaPacientes[sesion.pacienteId];
  const nombre = pac
    ? `${pac.apellido ?? ''} ${pac.nombre ?? ''}`.trim()
    : (sesion.pacienteNombre || 'Paciente eliminado');
  const cantidad = getCantidadSesiones(sesion);
  const sesiones = `${cantidad} ${cantidad === 1 ? 'sesión' : 'sesiones'}`;
  const plata = (n) => formatoARS.format(Number(n) || 0).replace(/\s/g, '');

  /* Una de obra social sin liquidar tiene los tres montos en cero. Decir
     "le corresponde $0 al consultorio" seria mentir: todavia no se sabe. */
  if (sesion.estadoPago === ESTADOS_PAGO_SESION.PENDIENTE_MONTO) {
    return `${nombre} | ${sesiones} | sin monto liquidado todavía.`;
  }

  return `${nombre} | ${sesiones} | ${plata(sesion.valorTotal)}, `
    + `le corresponde ${plata(sesion.montoConsultorio)} al consultorio `
    + `y ${plata(sesion.montoProfesional)} al profesional.`;
}

function BotonCopiarFila({ sesion, mapaPacientes }) {
  const [copiado, setCopiado] = useState(false);

  function copiar() {
    navigator.clipboard.writeText(textoFilaSesion(sesion, mapaPacientes)).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    }).catch(() => {
      console.error('No se pudo copiar al portapapeles');
    });
  }

  return (
    <button
      className={`cp-icon-btn ${copiado ? 'cp-icon-btn--success' : ''}`}
      onClick={copiar}
      title="Copiar el detalle de esta sesión"
      aria-label="Copiar detalle de la sesión"
    >
      {copiado ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}

/* Dos formas de copiar la misma lista, elegidas en el momento: con el
   estado de cada uno y el total (para el consultorio) o solo pacientes y
   cantidades (para mandar afuera). */
const FORMAS_DE_COPIAR = [
  { id: 'con-estado', titulo: 'Con Pago / NoPago y total', conEstado: true },
  { id: 'solo-lista', titulo: 'Solo pacientes y sesiones', conEstado: false },
];

function BotonCopiarTabla({ sesiones, mapaPacientes, mes }) {
  const [copiado, setCopiado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  // Se cierra al tocar afuera o con Escape, como cualquier menu.
  useEffect(() => {
    if (!abierto) return undefined;
    function afuera(e) {
      if (ref.current && !ref.current.contains(e.target)) setAbierto(false);
    }
    function escape(e) { if (e.key === 'Escape') setAbierto(false); }
    document.addEventListener('mousedown', afuera);
    document.addEventListener('touchstart', afuera);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', afuera);
      document.removeEventListener('touchstart', afuera);
      document.removeEventListener('keydown', escape);
    };
  }, [abierto]);

  function copiar(conEstado) {
    setAbierto(false);
    navigator.clipboard.writeText(textoTablaSesiones(sesiones, mapaPacientes, mes, { conEstado })).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    }).catch(() => {
      console.error('No se pudo copiar al portapapeles');
    });
  }

  return (
    <div className="cp-copiar-tabla-wrap" ref={ref}>
      <button
        type="button"
        className="cp-copiar-tabla"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        title={`Copiar los ${sesiones.length} pacientes de la tabla con su cantidad de sesiones`}
      >
        {copiado ? '¡Copiado!' : 'Copiar lista'}
        <span className="cp-copiar-tabla__flecha" aria-hidden="true">▾</span>
      </button>
      {abierto && (
        <div className="cp-copiar-tabla__menu" role="menu">
          {FORMAS_DE_COPIAR.map((f) => (
            <button
              key={f.id}
              type="button"
              role="menuitem"
              className="cp-copiar-tabla__opcion"
              data-forma={f.id}
              onClick={() => copiar(f.conEstado)}
            >
              {f.titulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Selector de mes
   ============================================================ */
function SelectorMes({ mes, setMes }) {
  const hoy = inicioDeMes(new Date());
  const esEsteMes = mes.getFullYear() === hoy.getFullYear() && mes.getMonth() === hoy.getMonth();

  function prev() {
    setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1));
  }
  function next() {
    setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1));
  }

  return (
    <div className="cp-mes-selector cp-mes-selector--bajo-titulo">
      <button className="cp-mes-selector__btn" onClick={prev} aria-label="Mes anterior">
        <ChevronLeft />
      </button>
      <span className="cp-mes-selector__label">{nombreDelMes(mes)}</span>
      <button className="cp-mes-selector__btn" onClick={next} aria-label="Mes siguiente">
        <ChevronRight />
      </button>
      {!esEsteMes && (
        <button className="cp-mes-selector__hoy" onClick={() => setMes(hoy)}>
          Hoy
        </button>
      )}
    </div>
  );
}

/* ============================================================
   Stats cards
   ============================================================ */
function StatsCards({ stats, cobrado }) {
  return (
    <div className="cp-sesiones-stats">
      <div className="cp-stat">
        <div className="cp-stat__label">Sesiones</div>
        <div className="cp-stat__value">{stats.cantidad}</div>
        <div className="cp-stat__hint">
          en el mes seleccionado
          {stats.cantidad !== stats.cantidadRegistros && ` · ${stats.cantidadRegistros} registro${stats.cantidadRegistros === 1 ? '' : 's'}`}
        </div>
      </div>
      <div className="cp-stat">
        <div className="cp-stat__label">Facturación total</div>
        <div className="cp-stat__value">{formatoARS.format(stats.valorTotal)}</div>
        <div className="cp-stat__hint">suma del valor de todas las sesiones</div>
      </div>
      <div className="cp-stat cp-stat--debido">
        <div className="cp-stat__label">Por cobrar</div>
        <div className="cp-stat__value">{formatoARS.format(stats.debido)}</div>
        <div className="cp-stat__hint">sesiones aún no pagadas al consultorio</div>
      </div>
      <div className="cp-stat cp-stat--success">
        <div className="cp-stat__label">Cobrado</div>
        <div className="cp-stat__value">{formatoARS.format(cobrado)}</div>
        <div className="cp-stat__hint">ya recibido por el consultorio</div>
      </div>
    </div>
  );
}

/* ============================================================
   Badge "×N" para sesiones agrupadas
   ----------------------------------------------------------------
   Se muestra al lado del nombre del paciente o de la fecha cuando
   el doc representa mas de 1 encuentro. Visualmente discreto.
   ============================================================ */
export function GroupBadge({ cantidad }) {
  const c = Number(cantidad) || 1;
  if (c <= 1) return null;
  return (
    <span
      className="cp-group-badge"
      title={`Este registro representa ${c} sesiones agrupadas`}
    >
      ×{c}
    </span>
  );
}

/* ============================================================
   Tabla de sesiones (vista admin)
   ============================================================ */
function TablaSesiones({ sesiones, mapaPacientes, mapaProfesionales, mapaMetodos, onEditar, onEliminar, onTogglePagado, onLiquidar, puedeCopiar }) {
  return (
    <DualScrollTable className="cp-compact-list">
      <table className="cp-table cp-sesiones-tabla">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Profesional</th>
            <th>Paciente</th>
            <th>Método</th>
            <th className="cp-num-col">Valor</th>
            <th className="cp-num-col">Consultorio</th>
            <th className="cp-num-col">Profesional</th>
            <th>Estado</th>
            <th aria-label="Acciones" />
          </tr>
        </thead>
        <tbody>
          {sesiones.map((s) => {
            const pac = mapaPacientes[s.pacienteId];
            const prof = mapaProfesionales[s.profesionalUid];
            const f = formatoFechaHoraCorta(s.fecha);
            const pagada = s.estadoPago === ESTADOS_PAGO_SESION.PAGADO;
            const pendienteMonto = s.estadoPago === ESTADOS_PAGO_SESION.PENDIENTE_MONTO;
            const cantidad = getCantidadSesiones(s);
            const pagoEl = pagada ? fechaDePagoCorta(s) : null;

            return (
              <tr
                key={s.id}
                className={`cp-sesiones-tabla__row ${pagada ? 'cp-sesiones-tabla__row--pagada' : ''} ${pendienteMonto ? 'cp-sesiones-tabla__row--pendiente-monto' : ''}`}
                onClick={() => onEditar(s)}
              >
                <td data-label="Fecha">
                  <div className="cp-fecha-cell">
                    <div className="cp-fecha-cell__dia">{f.dia}</div>
                    <div className="cp-fecha-cell__hora">{f.hora}</div>
                  </div>
                </td>
                <td data-label="Profesional" style={{ fontSize: 13.5 }}>
                  {prof ? nombreProfesional(prof) : (s.profesionalNombre || <span style={{ color: 'var(--cp-text-faint)' }}>—</span>)}
                </td>
                <td data-label="Paciente">
                  {pac ? (
                    <div className="cp-prof-cell">
                      <Avatar initials={inicialesPaciente(pac)} size={28} />
                      <div>
                        <div className="cp-prof-name" style={{ fontSize: 13.5 }}>
                          {nombrePaciente(pac)}
                          <GroupBadge cantidad={cantidad} />
                        </div>
                      </div>
                    </div>
                  ) : <span style={{ color: 'var(--cp-text-muted)', fontSize: 13 }}>{s.pacienteNombre || 'Paciente eliminado'}</span>}
                </td>
                <td data-label="Método" style={{ fontSize: 13 }}>
                  {nombreMetodoDeSesion(s, mapaMetodos)}
                  {s.metodoPagoTipo === TIPOS_METODO_PAGO.DIFERIDO && (
                    <span className="cp-badge cp-badge--diferido" style={{ marginLeft: 6 }}>diferido</span>
                  )}
                </td>
                <td data-label="Valor" className="cp-num">
                  {pendienteMonto ? (
                    <span style={{ color: 'var(--cp-text-faint)', fontStyle: 'italic' }}>—</span>
                  ) : (
                    <>
                      {formatoARS.format(s.valorTotal)}
                      {cantidad > 1 && s.valorSesion ? (
                        <div style={{ fontSize: 11, color: 'var(--cp-text-muted)', marginTop: 2 }}>
                          {formatoARS.format(s.valorSesion)} c/u
                        </div>
                      ) : null}
                    </>
                  )}
                </td>
                <td data-label="Consultorio" className="cp-num" style={{ color: 'var(--cp-accent)' }}>
                  {pendienteMonto ? <span style={{ color: 'var(--cp-text-faint)' }}>—</span> : formatoARS.format(s.montoConsultorio)}
                </td>
                <td data-label="Profesional" className="cp-num" style={{ color: 'var(--cp-success)' }}>
                  {pendienteMonto ? <span style={{ color: 'var(--cp-text-faint)' }}>—</span> : formatoARS.format(s.montoProfesional)}
                </td>
                <td data-label="Estado">
                  {pendienteMonto ? (
                    <span className="cp-badge cp-badge--pendiente-monto">
                      <span className="cp-badge__dot" />
                      Pendiente liquidar
                    </span>
                  ) : (
                    <span className={`cp-badge ${pagada ? 'cp-badge--pagada' : 'cp-badge--debido'}`}>
                      <span className="cp-badge__dot" />
                      {pagada ? 'Pagada' : 'Debe'}
                    </span>
                  )}
                  {pagada && pagoEl && (
                    <span className="cp-fecha-pago" title={pagoEl.title}>
                      {pagoEl.texto}
                    </span>
                  )}
                </td>
                <td className="cp-sesiones-tabla__actions-cell" onClick={(e) => e.stopPropagation()}>
                  <div className="cp-sesiones-tabla__actions">
                    {pendienteMonto ? (
                      <button
                        className="cp-icon-btn cp-icon-btn--success"
                        onClick={() => onLiquidar(s)}
                        title="Liquidar monto de obra social"
                        aria-label="Liquidar monto"
                      >
                        <CheckIcon />
                      </button>
                    ) : (
                      <>
                        {/* Sesión diferida ya liquidada: mostrar ✓ para marcar pagada + lápiz para corregir monto */}
                        {s.metodoPagoTipo === TIPOS_METODO_PAGO.DIFERIDO && !pagada && (
                          <button
                            className="cp-icon-btn"
                            onClick={() => onLiquidar(s)}
                            title="Corregir monto liquidado"
                            aria-label="Corregir monto"
                          >
                            <EditIcon />
                          </button>
                        )}
                        <button
                          className={`cp-icon-btn ${pagada ? '' : 'cp-icon-btn--success'}`}
                          onClick={() => onTogglePagado(s)}
                          title={pagada ? 'Marcar como debe' : 'Marcar como pagada'}
                          aria-label={pagada ? 'Marcar como debe' : 'Marcar como pagada'}
                        >
                          {pagada ? <RevertIcon /> : <CheckIcon />}
                        </button>
                      </>
                    )}
                    <button
                      className="cp-icon-btn"
                      onClick={() => onEditar(s)}
                      title="Editar"
                      aria-label="Editar"
                    >
                      <EditIcon />
                    </button>
                    {puedeCopiar && (
                      <BotonCopiarFila sesion={s} mapaPacientes={mapaPacientes} />
                    )}
                    <button
                      className="cp-icon-btn cp-icon-btn--danger"
                      onClick={() => onEliminar(s)}
                      title="Eliminar"
                      aria-label="Eliminar"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </td>

                {/* ── Mobile-only tds: fila compacta tipo lista ─────────
                    En mobile (<=640px) ocultamos todos los tds de arriba
                    y mostramos estos 3 que forman la fila compacta. */}
                <td className="cp-td-mobile-main" onClick={() => onEditar(s)}>
                  <div className="cp-row-mobile__top">
                    {pac ? (
                      <div className="cp-prof-cell">
                        <Avatar initials={inicialesPaciente(pac)} size={26} />
                        <div className="cp-prof-name">
                          {nombrePaciente(pac)}
                          {cantidad > 1 && <GroupBadge cantidad={cantidad} />}
                        </div>
                      </div>
                    ) : <span style={{ color: 'var(--cp-text-muted)', fontSize: 13 }}>{s.pacienteNombre || 'Paciente eliminado'}</span>}
                  </div>
                  <div className="cp-row-mobile__mid">
                    {f.dia} {f.hora}
                    {' · '}
                    {prof ? nombreProfesional(prof) : (s.profesionalNombre || '—')}
                  </div>
                  <div className="cp-row-mobile__bot">
                    {nombreMetodoDeSesion(s, mapaMetodos)}
                    {!pendienteMonto && ` · ${formatoARS.format(s.valorTotal)}`}
                    {!pendienteMonto && s.montoProfesional !== s.valorTotal && ` (prof: ${formatoARS.format(s.montoProfesional)})`}
                    {/* En mobile el badge vive en su propia celda angosta, asi
                        que la fecha de pago entra en esta linea. */}
                    {pagada && pagoEl && (
                      <span className="cp-fecha-pago cp-fecha-pago--inline" title={pagoEl.title}>
                        {pagoEl.texto}
                      </span>
                    )}
                  </div>
                </td>
                <td className="cp-td-mobile-badge">
                  {pendienteMonto ? (
                    <span className="cp-badge cp-badge--pendiente-monto" style={{ fontSize: 11 }}>
                      <span className="cp-badge__dot" />
                      A liquidar
                    </span>
                  ) : (
                    <span className={`cp-badge ${pagada ? 'cp-badge--pagada' : 'cp-badge--debido'}`} style={{ fontSize: 11 }}>
                      <span className="cp-badge__dot" />
                      {pagada ? 'Pagada' : 'Debe'}
                    </span>
                  )}
                </td>
                <td className="cp-td-mobile-actions" onClick={(e) => e.stopPropagation()}>
                  <ActionMenu
                    items={[
                      ...(pendienteMonto ? [{
                        label: 'Liquidar monto',
                        icon: <CheckIcon />,
                        onClick: () => onLiquidar(s),
                      }] : [
                        ...(s.metodoPagoTipo === TIPOS_METODO_PAGO.DIFERIDO && !pagada ? [{
                          label: 'Corregir monto',
                          icon: <EditIcon />,
                          onClick: () => onLiquidar(s),
                        }] : []),
                        {
                          label: pagada ? 'Marcar debe' : 'Marcar pagada',
                          icon: pagada ? <RevertIcon /> : <CheckIcon />,
                          onClick: () => onTogglePagado(s),
                        },
                      ]),
                      { label: 'Editar', icon: <EditIcon />, onClick: () => onEditar(s) },
                      /* En mobile los botones de fila viven en este menu, asi
                         que el de copiar entra aca, tambien antes de borrar. */
                      ...(puedeCopiar ? [{
                        label: 'Copiar detalle',
                        icon: <CopyIcon />,
                        onClick: () => {
                          navigator.clipboard.writeText(textoFilaSesion(s, mapaPacientes))
                            .catch(() => console.error('No se pudo copiar al portapapeles'));
                        },
                      }] : []),
                      { label: 'Eliminar', icon: <TrashIcon />, onClick: () => onEliminar(s), danger: true },
                    ]}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DualScrollTable>
  );
}

/* ============================================================
   Modal de alta/edicion de sesion
   ----------------------------------------------------------------
   Reutilizable entre admin y profesional.
   - Admin ve dropdown de profesional al inicio
   - Profesional NO ve ese dropdown
   - Profesional NO puede editar el método de pago (lo configura el admin
     en la ficha del paciente). Se muestra como solo lectura con candado.
   - Campo nuevo "Cantidad de sesiones" debajo de la hora (default 1).
     Si cantidad > 1 el doc representa N encuentros agrupados.
   - El campo de valor pasa de "valor total" a "valor por sesión",
     con el total mostrado debajo (valor × cantidad).
   - Validacion fecha mínima vs consultorio.createdAt.
   - modoSolicitud=true: ajusta copy de titulo/subtitulo/boton.
   ============================================================ */
export function SesionModal({
  sesion,
  profesionales,
  pacientes,
  metodos,
  esAdmin,
  consultorio,
  consultorioId,
  profesionalUidFijo,
  modoSolicitud = false,
  onClose,
  onGuardar,
}) {
  const esNueva = !sesion;

  const [profesionalUid, setProfesionalUid] = useState(
    sesion?.profesionalUid ?? profesionalUidFijo ?? (esNueva ? '' : profesionales[0]?.uid ?? '')
  );
  const [pacienteId, setPacienteId] = useState(sesion?.pacienteId ?? '');

  // Pacientes filtrados por el profesional seleccionado (solo en alta nueva).
  // Un paciente "pertenece" a un profesional si su profesionalesUids incluye
  // ese uid (campo array en Firestore). Si no hay profesional elegido, no
  // mostramos pacientes. Si es edicion, mostramos todos (no bloqueamos).
  const pacientesFiltrados = useMemo(() => {
    if (!esNueva) return pacientes;
    if (!profesionalUid) return [];
    return pacientes.filter((p) => {
      const uids = p.profesionalesUids || (p.profesionalUid ? [p.profesionalUid] : []);
      return uids.includes(profesionalUid);
    });
  }, [pacientes, profesionalUid, esNueva]);

  // Al cambiar el profesional en alta nueva, limpiar el paciente seleccionado
  // (porque el paciente anterior puede no pertenecer al nuevo profesional).
  const handleCambiarProfesional = (uid) => {
    setProfesionalUid(uid);
    if (esNueva) {
      setPacienteId('');
      setMetodoId('');
      setValorSesion('');
    }
  };
  const [fechaInput, setFechaInput] = useState(() => {
    if (sesion?.fecha) {
      const d = sesion.fecha.toDate ? sesion.fecha.toDate() : new Date(sesion.fecha);
      return dateAInputValue(d);
    }
    return dateAInputValue(new Date());
  });
  const [metodoId, setMetodoId] = useState(sesion?.metodoPagoId ?? '');

  // Métodos disponibles según el paciente seleccionado.
  // Si el paciente tiene 1 método → se muestra solo informativo (no selector).
  // Si tiene 2+ → selector obligatorio (arranca vacío para que elija).
  const pacienteActual = pacientes.find((p) => p.id === pacienteId);
  const metodosPaciente = useMemo(() => {
    if (!pacienteActual) return [];
    const ids = getMetodosPaciente(pacienteActual);
    return metodos.filter((m) => ids.includes(m.id));
  }, [pacienteActual, metodos]);
  const tieneMultiMetodo = metodosPaciente.length > 1;

  // Cantidad de sesiones — default 1, mínimo 1
  const [cantidad, setCantidad] = useState(() => {
    if (sesion?.cantidadSesiones) return String(sesion.cantidadSesiones);
    return '1';
  });

  // Valor por sesión (unitario).
  const [valorSesion, setValorSesion] = useState(() => {
    if (sesion?.valorSesion !== undefined && sesion?.valorSesion !== null) {
      return String(sesion.valorSesion);
    }
    if (sesion?.valorTotal !== undefined && sesion?.valorTotal !== null) {
      const c = sesion.cantidadSesiones || 1;
      return String(c > 0 ? Math.round(sesion.valorTotal / c) : sesion.valorTotal);
    }
    return '';
  });

  const [notas, setNotas] = useState(sesion?.notas ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Al elegir paciente en alta nueva: pre-cargar método si tiene solo 1
  useEffect(() => {
    if (!pacienteId || !esNueva) return;
    const pac = pacientes.find((p) => p.id === pacienteId);
    if (!pac) return;
    const ids = getMetodosPaciente(pac);
    if (ids.length === 1) {
      // Un solo método → se pre-selecciona automáticamente
      setMetodoId(ids[0]);
    } else {
      // Más de uno → el usuario debe elegir, arranca vacío
      setMetodoId('');
    }
  }, [pacienteId, esNueva]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-cargar valor default del metodo (solo en alta nueva, solo si vacio)
  useEffect(() => {
    if (!metodoId || !esNueva) return;
    const m = metodos.find((x) => x.id === metodoId);
    // Si el metodo es diferido (obra social), el valor se carga despues
    // via "Liquidar monto" — limpiamos el campo para que la sesion se
    // cree como pendiente_monto.
    if (m?.tipo === TIPOS_METODO_PAGO.DIFERIDO) {
      setValorSesion('');
      return;
    }
    if (m && !valorSesion) {
      setValorSesion(String(m.valorSesionDefault ?? ''));
    }
  }, [metodoId, esNueva]);   // eslint-disable-line react-hooks/exhaustive-deps

  const metodoSeleccionado = metodos.find((m) => m.id === metodoId);
  const porcentaje = Number(metodoSeleccionado?.porcentajeConsultorio ?? 0);
  const cantidadNum = Math.max(1, Math.floor(Number(cantidad) || 1));
  const valorSesionNum = Number(valorSesion) || 0;
  const valorTotal = valorSesionNum * cantidadNum;
  const split = calcularSplit(valorTotal, porcentaje);

  // Cuando el metodo es diferido (obra social), no se carga valor en el
  // momento — la obra social informa el monto despues. Esto cambia varias
  // cosas en el modal: ocultamos el input de valor, no mostramos preview
  // de split, y la sesion se guardara en estado pendiente_monto.
  const esDiferido = metodoSeleccionado?.tipo === TIPOS_METODO_PAGO.DIFERIDO;

  // Solo permitimos editar valor en una sesion existente que no sea diferida
  // pendiente_monto. Si la sesion ya tiene monto liquidado (estadoPago=debido)
  // se puede editar normalmente como antes.

  // El profesional NO puede editar el método de pago. Lo configura el
  // admin en la ficha del paciente. Lo mostramos como solo lectura.

  /* ---- Copy dinamico segun modo ---- */
  const titulo = esNueva
    ? (modoSolicitud ? 'Solicitar nueva sesión' : 'Registrar sesión')
    : (modoSolicitud ? 'Solicitar modificación' : 'Editar sesión');

  const subtitulo = esNueva
    ? (modoSolicitud
      ? 'Cargá los datos de la sesión que querés crear. La solicitud quedará pendiente de aprobación del administrador.'
      : 'Cargá los datos de la sesión. El cálculo del split se hace automáticamente según el método.')
    : (modoSolicitud
      ? 'Modificá los datos de esta sesión. Los cambios quedarán pendientes de aprobación del administrador.'
      : 'Modificá los datos de esta sesión.');

  const labelBoton = submitting
    ? 'Enviando…'
    : esNueva
      ? (modoSolicitud ? 'Enviar solicitud' : 'Registrar sesión')
      : (modoSolicitud ? 'Enviar solicitud de cambio' : 'Guardar cambios');

  async function onSubmit(e) {
    e.preventDefault();
    setError('');

    const fecha = fechaInput ? new Date(fechaInput) : null;

    if (!profesionalUid) { setError('Tenés que elegir un profesional'); return; }
    if (!pacienteId) { setError('Tenés que elegir un paciente'); return; }
    if (!metodoSeleccionado) { setError('Tenés que elegir un método de pago'); return; }
    if (!fecha || isNaN(fecha.getTime())) { setError('Fecha y hora inválidas'); return; }

    // Validación de fecha mínima contra creación del consultorio
    try {
      validarFechaContraConsultorio(fecha, consultorio);
    } catch (err) {
      setError(err.message);
      return;
    }

    if (cantidadNum < 1) { setError('La cantidad de sesiones debe ser al menos 1'); return; }
    if (!esDiferido && valorSesionNum < 0) { setError('El valor por sesión no puede ser negativo'); return; }
    if (!esDiferido && valorSesionNum === 0) { setError('Tenés que ingresar un valor para la sesión'); return; }

    setSubmitting(true);
    try {
      const prof = profesionales.find((p) => p.uid === profesionalUid);
      const pac = pacientes.find((p) => p.id === pacienteId);
      await onGuardar({
        consultorioId,
        profesionalUid,
        profesionalNombre: prof ? (prof.displayName || prof.email || '') : '',
        pacienteId,
        pacienteNombre: pac ? `${pac.apellido ?? ''} ${pac.nombre ?? ''}`.trim() : '',
        fecha,
        metodo: metodoSeleccionado,
        valorSesion: esDiferido ? undefined : valorSesionNum,
        cantidadSesiones: cantidadNum,
        notas,
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar la sesión');
      setSubmitting(false);
    }
  }

  const overlayProps = useOverlayClose(onClose);

  return (
    <div className="cp-modal-overlay" {...overlayProps}>
      <div className="cp-modal cp-modal--wide" onClick={(e) => e.stopPropagation()}>
        <button className="cp-modal__close" onClick={onClose} aria-label="Cerrar">×</button>

        <h2 className="cp-modal__title">{titulo}</h2>
        <p className="cp-modal__sub">{subtitulo}</p>

        <form className="cp-modal__form" onSubmit={onSubmit}>
          {esAdmin && (
            <div>
              <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>
                Profesional
              </label>
              <select
                className="cp-select"
                value={profesionalUid}
                onChange={(e) => handleCambiarProfesional(e.target.value)}
                required
              >
                <option value="" disabled>Elegir profesional…</option>
                {profesionales.map((p) => (
                  <option key={p.uid} value={p.uid}>{nombreProfesional(p)}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>
              Paciente
              {esAdmin && esNueva && !profesionalUid && (
                <span style={{ color: 'var(--cp-text-faint)', fontWeight: 400, marginLeft: 8, fontSize: 12 }}>
                  — elegí un profesional primero
                </span>
              )}
              {esAdmin && esNueva && profesionalUid && pacientesFiltrados.length === 0 && (
                <span style={{ color: 'var(--cp-warning, #b8860b)', fontWeight: 400, marginLeft: 8, fontSize: 12 }}>
                  — este profesional no tiene pacientes asignados
                </span>
              )}
            </label>
            <PacienteAutocomplete
              pacientes={pacientesFiltrados}
              value={pacienteId}
              onChange={setPacienteId}
              profesionalUid={profesionalUid}
              placeholder={esAdmin && esNueva && !profesionalUid ? 'Elegí un profesional primero' : 'Ingrese DNI o nombre'}
              required
              disabled={esAdmin && esNueva && !profesionalUid}
            />
          </div>

          <div className="cp-sesion-modal__row-2">
            <Input
              name="fecha"
              type="datetime-local"
              label="Fecha y hora"
              value={fechaInput}
              onChange={(e) => setFechaInput(e.target.value)}
              required
            />

            <Input
              name="cantidad"
              type="number"
              label="Cantidad de sesiones"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              min="1"
              step="1"
              required
              hint={cantidadNum > 1
                ? `Este registro representa ${cantidadNum} encuentros agrupados.`
                : 'Si cargás un grupo (ej: 8 sesiones del mes), aumentá este valor.'}
            />
          </div>

          <div>
            <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>
              Método de pago
            </label>
            {!pacienteId ? (
              <div style={{ fontSize: 13, color: 'var(--cp-text-faint)', padding: '8px 0' }}>
                — elegí un paciente primero
              </div>
            ) : metodosPaciente.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--cp-danger)', padding: '8px 0' }}>
                Este paciente no tiene métodos de pago configurados.
              </div>
            ) : !tieneMultiMetodo ? (
              // Un solo método → readonly informativo
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '8px 12px', background: 'var(--cp-surface-sunken)',
                borderRadius: 'var(--cp-radius-sm)', fontSize: 13.5,
                color: 'var(--cp-text)', border: '1px solid var(--cp-border)',
              }}>
                {metodosPaciente[0]?.nombre}
                {!esAdmin && (
                  <span style={{ marginLeft: 4, fontSize: 11, color: 'var(--cp-text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <LockIcon /> Configurado por el administrador
                  </span>
                )}
              </div>
            ) : (
              // Más de un método → selector obligatorio (vacío por defecto)
              <select
                className="cp-select"
                value={metodoId}
                onChange={(e) => setMetodoId(e.target.value)}
                required
              >
                <option value="" disabled>Seleccionar método de pago…</option>
                {metodosPaciente.map((m) => (
                  <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
              </select>
            )}
          </div>

          {esDiferido ? (
            <div className="cp-aviso-diferido">
              <div className="cp-aviso-diferido__icon" aria-hidden>⏳</div>
              <div className="cp-aviso-diferido__body">
                <div className="cp-aviso-diferido__title">Sesión de obra social</div>
                <div className="cp-aviso-diferido__text">
                  El valor de esta sesión se carga después, cuando la obra social informe el monto.
                  Mientras tanto, la sesión queda como <strong>pendiente de liquidar</strong> y no
                  suma al cobro pendiente. Cuando llegue el monto, hacé click en el ✓ de la sesión
                  para liquidarla.
                </div>
              </div>
            </div>
          ) : (
            <Input
              name="valorSesion"
              type="number"
              label="Valor por sesión"
              value={valorSesion}
              onChange={(e) => setValorSesion(e.target.value)}
              min="0"
              step="any"
              required
              hint={metodoSeleccionado
                ? cantidadNum > 1
                  ? `Total: ${formatoARS.format(valorTotal)} (${cantidadNum} × ${formatoARS.format(valorSesionNum)})`
                  : `Default del método: ${formatoARS.format(metodoSeleccionado.valorSesionDefault ?? 0)} — podés cargar cualquier monto si esta sesión fue distinta.`
                : 'Elegí un método primero para ver el valor sugerido.'}
            />
          )}

          {metodoSeleccionado && valorTotal > 0 && !esDiferido && (
            <div className="cp-split-preview">
              <div className="cp-split-preview__col cp-split-preview__col--profesional">
                <span className="cp-split-preview__label">Para el profesional</span>
                <span className="cp-split-preview__value">{formatoARS.format(split.montoProfesional)}</span>
              </div>
              <div className="cp-split-preview__col cp-split-preview__col--consultorio">
                <span className="cp-split-preview__label">Para el consultorio ({porcentaje}%)</span>
                <span className="cp-split-preview__value">{formatoARS.format(split.montoConsultorio)}</span>
              </div>
              {metodoSeleccionado.tipo === TIPOS_METODO_PAGO.DIFERIDO && (
                <div className="cp-split-preview__hint">
                  Este método es <strong>diferido</strong>: el cobro se realiza cuando la obra social libera el lote.
                </div>
              )}
            </div>
          )}

          <div>
            <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>
              Notas internas (opcional)
            </label>
            <textarea
              className="cp-textarea"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              rows="2"
              placeholder="Cualquier dato relevante de esta sesión"
            />
          </div>

          {error && <div className="cp-modal__error">{error}</div>}

          <div className="cp-modal__actions">
            <Button variant="secondary" type="button" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" disabled={submitting}>
              {submitting
                ? <><Spinner size={14} /> {labelBoton}</>
                : labelBoton}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================
   Modal de liquidacion de monto (obra social)
   ----------------------------------------------------------------
   Aparece cuando el user (admin o profesional con edicion directa)
   hace click en el ✓ de una sesion en estado pendiente_monto.
   El profesional sin edicion directa tiene su propia version (ver
   LiquidarMontoSolicitudModal en MisSesiones).

   Pide el valor TOTAL liquidado por la obra social, muestra preview
   del split usando el % del metodo (snapshot guardado en la sesion),
   y al confirmar llama al onConfirmar que internamente actualiza la
   sesion via liquidarMontoSesion().
   ============================================================ */
export function LiquidarMontoModal({ sesion, paciente, mapaMetodos, modoSolicitud, esCorreccion, onClose, onConfirmar }) {
  // Si es correccion, pre-llenamos con el monto actual
  const [valor, setValor] = useState(esCorreccion && sesion?.valorTotal ? String(sesion.valorTotal) : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const valorNum = Number(valor) || 0;
  const porcentaje = Number(sesion?.porcentajeConsultorio) || 0;
  const split = calcularSplit(valorNum, porcentaje);
  const cantidad = getCantidadSesiones(sesion);
  const nombreMetodo = nombreMetodoDeSesion(sesion, mapaMetodos);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!valorNum || valorNum <= 0) {
      setError('Ingresá un valor mayor a cero');
      return;
    }
    setSubmitting(true);
    try {
      await onConfirmar(valorNum);
    } catch (err) {
      setError(err.message || 'No se pudo liquidar el monto');
      setSubmitting(false);
    }
  }

  const nombrePac = paciente
    ? `${paciente.nombre || ''} ${paciente.apellido || ''}`.trim() || 'Paciente'
    : 'Paciente eliminado';

  const titulo = esCorreccion
    ? 'Corregir monto liquidado'
    : modoSolicitud ? 'Solicitar liquidación de monto' : 'Liquidar monto';

  const labelBoton = submitting
    ? (modoSolicitud ? 'Enviando…' : esCorreccion ? 'Guardando…' : 'Liquidando…')
    : (modoSolicitud ? 'Enviar solicitud' : esCorreccion ? 'Guardar corrección' : 'Liquidar');

  const overlayProps = useOverlayClose(onClose);

  return (
    <div className="cp-modal-overlay" {...overlayProps}>
      <div className="cp-modal" onClick={(e) => e.stopPropagation()}>
        <button className="cp-modal__close" onClick={onClose} aria-label="Cerrar">×</button>

        <h2 className="cp-modal__title">{titulo}</h2>
        <p className="cp-modal__sub">
          {esCorreccion
            ? `Corregí el monto liquidado por ${nombreMetodo}. Solo disponible mientras la sesión no esté pagada.`
            : modoSolicitud
              ? `Cargá el monto que liquidó la obra social. La solicitud quedará pendiente hasta que el administrador la apruebe.`
              : `Cargá el monto que liquidó la obra social ${nombreMetodo} por la sesión de ${nombrePac}${cantidad > 1 ? ` (${cantidad} sesiones)` : ''}.`}
        </p>

        <form className="cp-modal__form" onSubmit={onSubmit}>
          <Input
            name="valorLiquidado"
            type="number"
            label="Valor total liquidado"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            min="0"
            step="any"
            autoFocus
            required
            hint={cantidad > 1
              ? `Se va a dividir entre ${cantidad} sesiones automáticamente`
              : 'Lo que efectivamente pagó la obra social por esta sesión'}
          />

          {valorNum > 0 && (
            <div className="cp-split-preview">
              <div className="cp-split-preview__col cp-split-preview__col--profesional">
                <span className="cp-split-preview__label">Para el profesional</span>
                <span className="cp-split-preview__value">{formatoARS.format(split.montoProfesional)}</span>
              </div>
              <div className="cp-split-preview__col cp-split-preview__col--consultorio">
                <span className="cp-split-preview__label">Para el consultorio ({porcentaje}%)</span>
                <span className="cp-split-preview__value">{formatoARS.format(split.montoConsultorio)}</span>
              </div>
            </div>
          )}

          {error && <div className="cp-modal__error">{error}</div>}

          <div className="cp-modal__actions">
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={submitting || !valorNum}>
              {submitting ? <><Spinner size={14} /> {labelBoton}</> : labelBoton}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================
   Modal "¿Quién recibió el dinero?"
   ----------------------------------------------------------------
   Aparece antes de marcar una sesión individual como pagada.
   Muestra los admins del consultorio como opciones. Al confirmar
   guarda receptorUid + receptorNombre en la sesión.
   ============================================================ */
export function QuienRecibioModal({ admins, sesion, paciente, onClose, onConfirmar }) {
  const overlayProps = useOverlayClose(onClose);
  const [receptorUid, setReceptorUid] = useState(admins[0]?.uid ?? '');
  const [fechaPagoInput, setFechaPagoInput] = useState(() => dateAInputValueDia(new Date()));
  const [submitting, setSubmitting] = useState(false);

  const nombrePac = paciente
    ? `${paciente.nombre || ''} ${paciente.apellido || ''}`.trim()
    : 'Paciente';

  async function handleConfirmar() {
    const admin = admins.find((a) => a.uid === receptorUid);
    if (!admin) return;
    const fechaPago = fechaPagoInput ? new Date(fechaPagoInput + 'T12:00:00') : new Date();
    setSubmitting(true);
    try {
      await onConfirmar({
        uid: admin.uid,
        nombre: admin.displayName || admin.email || admin.uid,
      }, fechaPago);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cp-modal-overlay" {...overlayProps}>
      <div className="cp-modal" onClick={(e) => e.stopPropagation()}>
        <button className="cp-modal__close" onClick={onClose} aria-label="Cerrar">×</button>
        <h2 className="cp-modal__title">¿Quién recibió el dinero?</h2>
        <p className="cp-modal__sub">
          Sesión de <strong>{nombrePac}</strong> · {formatoARS.format(sesion?.montoConsultorio || 0)} para el consultorio
        </p>
        <div className="cp-modal__form">
          <div className="cp-quien-recibio__opciones">
            {admins.length === 0 ? (
              <p style={{ color: 'var(--cp-text-muted)', fontSize: 13.5 }}>
                No hay admins registrados en el consultorio.
              </p>
            ) : admins.map((a) => (
              <label
                key={a.uid}
                className={`cp-quien-recibio__opcion ${receptorUid === a.uid ? 'cp-quien-recibio__opcion--active' : ''}`}
              >
                <input
                  type="radio"
                  name="receptor"
                  value={a.uid}
                  checked={receptorUid === a.uid}
                  onChange={() => setReceptorUid(a.uid)}
                />
                <Avatar initials={(a.displayName || a.email || '?')[0].toUpperCase()} size={32} />
                <span className="cp-quien-recibio__nombre">
                  {a.displayName || a.email}
                </span>
              </label>
            ))}
          </div>
          <div>
            <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>
              ¿Cuándo se pagó?
            </label>
            <input
              className="cp-input"
              type="date"
              value={fechaPagoInput}
              max={dateAInputValueDia(new Date())}
              onChange={(e) => setFechaPagoInput(e.target.value)}
            />
            <div className="cp-hint" style={{ fontSize: 12, color: 'var(--cp-text-muted)', marginTop: 5 }}>
              Por defecto es hoy. Podés poner una fecha anterior si el pago entró otro día.
            </div>
          </div>
          <div className="cp-modal__actions">
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleConfirmar}
              disabled={submitting || !receptorUid || admins.length === 0}
            >
              {submitting ? <><Spinner size={14} /> Guardando…</> : 'Confirmar'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Modal "Pagar mes"
   ----------------------------------------------------------------
   Permite al admin seleccionar un profesional y un mes, ver el
   resumen de sesiones por paciente y marcar todas como pagadas
   de una vez (excepto las de obra social sin valor).
   ============================================================ */
/* Fila de paciente en el selector de "marcar mes como pagado".
   Compacta pero con lo que hace falta para decidir: quien es, cuantas
   sesiones se cobran, por que metodo y cuanto. Lo que esta a liquidar se
   muestra aparte porque NO entra en el pago. */
function FilaPacientePago({ fila, mapaMetodos, accion, onClick }) {
  const nombre = fila.pac
    ? `${fila.pac.apellido ?? ''}${fila.pac.apellido && fila.pac.nombre ? ', ' : ''}${fila.pac.nombre ?? ''}`.trim()
    : (fila.pacienteNombre || 'Paciente eliminado');

  // Los metodos de las sesiones que SI se cobran.
  const metodos = [...new Set(fila.debidas.map((x) => nombreMetodoDeSesion(x, mapaMetodos)))];

  return (
    <button
      type="button"
      className={`cp-sel__fila ${accion === '×' ? 'cp-sel__fila--on' : ''}`}
      onClick={onClick}
      aria-label={`${accion === '×' ? 'Sacar del pago a' : 'Sumar al pago a'} ${nombre}`}
    >
      <Avatar initials={(nombre[0] || '?').toUpperCase()} size={24} />
      <span className="cp-sel__info">
        <span className="cp-sel__nombre">{nombre}</span>
        <span className="cp-sel__meta">
          {fila.debidas.length} {fila.debidas.length === 1 ? 'sesión' : 'sesiones'}
          {metodos.length > 0 && ` · ${metodos.join(' / ')}`}
          {fila.aLiquidar.length > 0 && (
            <span className="cp-sel__liq"> · {fila.aLiquidar.length} sin liquidar</span>
          )}
        </span>
      </span>
      <span className="cp-sel__monto">{formatoARS.format(fila.totalDebe)}</span>
      <span className="cp-sel__accion" aria-hidden="true">{accion}</span>
    </button>
  );
}

/* Lo que se copia termina pegado en la planilla del consultorio, asi que
   sale como TSV: una fila por paciente y cuatro columnas (nombre, metodo,
   total que se le cobra al paciente, parte del consultorio).

   Los montos van pelados a proposito. Con el formato lindo ("$ 48.000") la
   planilla los toma como texto, quedan alineados a la izquierda y despues no
   suman; sin puntos ni signo entran como numero. Se redondean porque un
   decimal con punto se lee como separador de miles y multiplica por mil. */
function filasComoTsv(filas, mapaMetodos) {
  return filas.map((r) => {
    const nombre = nombreDePaciente(r.pac, r.pacienteNombre || 'Paciente eliminado');
    const metodos = [...new Set(r.debidas.map((s) => nombreMetodoDeSesion(s, mapaMetodos)))].join(' / ');
    const total = r.debidas.reduce((acc, s) => acc + (s.valorTotal || 0), 0);
    return [nombre, metodos, Math.round(total), Math.round(r.totalDebe)].join('\t');
  }).join('\n');
}

function BotonCopiarColumna({ filas, mapaMetodos, queCopia }) {
  const [copiado, setCopiado] = useState(false);

  function copiar() {
    navigator.clipboard.writeText(filasComoTsv(filas, mapaMetodos)).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    }).catch(() => {
      console.error('No se pudo copiar al portapapeles');
    });
  }

  if (filas.length === 0) return null;

  return (
    <button
      type="button"
      className="cp-sel__copiar"
      onClick={copiar}
      title={`Copiar ${queCopia} para pegar en la planilla`}
    >
      {copiado ? '¡Copiado!' : 'Copiar'}
    </button>
  );
}

export function PagarMesModal({ consultorioId, profesionales, mapaPacientes, mapaMetodos, admins, uid, onClose }) {
  const overlayProps = useOverlayClose(onClose);
  const [profUid, setProfUid] = useState('');
  const [mes, setMes] = useState(() => inicioDeMes(new Date()));
  const [sesiones, setSesiones] = useState([]);
  const [loadingSes, setLoadingSes] = useState(false);
  const [receptorUid, setReceptorUid] = useState(admins[0]?.uid ?? '');
  const [fechaPagoInput, setFechaPagoInput] = useState(() => dateAInputValueDia(new Date()));
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  // Cargar sesiones del profesional+mes elegido
  useEffect(() => {
    if (!profUid || !consultorioId) { setSesiones([]); return; }
    setLoadingSes(true);
    const desde = inicioDeMes(mes);
    const hasta = finDeMes(mes);
    const unsub = suscribirSesionesConsultorio(
      consultorioId,
      (data) => {
        setSesiones(data.filter((s) => s.profesionalUid === profUid));
        setLoadingSes(false);
      },
      { desde, hasta },
    );
    return unsub;
  }, [consultorioId, profUid, mes]);

  // Agrupar por paciente
  const porPaciente = useMemo(() => {
    const map = {};
    for (const s of sesiones) {
      if (!map[s.pacienteId]) map[s.pacienteId] = { sesiones: [] };
      map[s.pacienteId].sesiones.push(s);
    }
    return Object.entries(map).map(([pacienteId, { sesiones: ss }]) => {
      const pac = mapaPacientes[pacienteId];
      const debidas = ss.filter((s) => s.estadoPago === ESTADOS_PAGO_SESION.DEBIDO);
      const aLiquidar = ss.filter((s) => s.estadoPago === ESTADOS_PAGO_SESION.PENDIENTE_MONTO);
      const pagadas = ss.filter((s) => s.estadoPago === ESTADOS_PAGO_SESION.PAGADO);
      const totalDebe = debidas.reduce((acc, s) => acc + (s.montoConsultorio || 0), 0);
      return { pacienteId, pac, debidas, aLiquidar, pagadas, totalDebe };
    }).filter((r) => r.debidas.length > 0 || r.aLiquidar.length > 0)
    // Alfabetico: la lista salia en el orden en que Firestore devolvio las
    // sesiones, o sea sin orden util para buscar un paciente.
      .sort((a, b) => nombreDePaciente(a.pac, a.pacienteId)
        .localeCompare(nombreDePaciente(b.pac, b.pacienteId), 'es', { sensitivity: 'base' }));
  }, [sesiones, mapaPacientes]);

  /* Solo los que tienen algo que cobrar entran en la seleccion. Un paciente
     con todo a liquidar aparece en la lista pero no se puede marcar: no hay
     monto todavia. */
  const pagables = useMemo(
    () => porPaciente.filter((r) => r.debidas.length > 0),
    [porPaciente],
  );

  /* Que metodos hay entre lo cobrable, con cuantos pacientes cada uno. Un
     paciente con sesiones de dos metodos cuenta en los dos: en la practica
     es raro, pero si pasa tiene que poder alcanzarse desde cualquiera. */
  const grupos = useMemo(() => {
    const m = new Map();
    for (const r of pagables) {
      for (const ses of r.debidas) {
        const id = ses.metodoPagoId || '__sin__';
        if (!m.has(id)) {
          m.set(id, { id, nombre: nombreMetodoDeSesion(ses, mapaMetodos), pacientes: new Set() });
        }
        m.get(id).pacientes.add(r.pacienteId);
      }
    }
    return [...m.values()]
      .map((g) => ({ ...g, cantidad: g.pacientes.size }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  }, [pagables, mapaMetodos]);

  /* Arranca con todo marcado: el caso normal es cobrar el mes entero, y
     obligar a tildar trece pacientes para eso seria trabajo de mas. */
  const [elegidos, setElegidos] = useState(() => new Set());
  const [tocado, setTocado] = useState(false);

  useEffect(() => {
    if (tocado) return;
    setElegidos(new Set(pagables.map((r) => r.pacienteId)));
  }, [pagables, tocado]);

  // Cambiar de profesional o de mes empieza de cero.
  useEffect(() => { setTocado(false); }, [profUid, mes]);

  function alternar(pacienteId) {
    setTocado(true);
    setElegidos((prev) => {
      const n = new Set(prev);
      if (n.has(pacienteId)) n.delete(pacienteId); else n.add(pacienteId);
      return n;
    });
  }

  function elegirGrupo(g) {
    setTocado(true);
    setElegidos(new Set(g ? g.pacientes : pagables.map((r) => r.pacienteId)));
  }

  const sinMarcar = useMemo(
    () => pagables.filter((r) => !elegidos.has(r.pacienteId)),
    [pagables, elegidos],
  );
  const aMarcar = useMemo(
    () => pagables.filter((r) => elegidos.has(r.pacienteId)),
    [pagables, elegidos],
  );

  const sesionesPagables = useMemo(
    () => aMarcar.flatMap((r) => r.debidas),
    [aMarcar],
  );
  const totalAPagar = useMemo(
    () => sesionesPagables.reduce((acc, s) => acc + (s.montoConsultorio || 0), 0),
    [sesionesPagables],
  );
  const totalALiquidar = useMemo(
    () => porPaciente.reduce((acc, r) => acc + r.aLiquidar.length, 0),
    [porPaciente],
  );

  async function handlePagar() {
    const admin = admins.find((a) => a.uid === receptorUid);
    if (!admin || sesionesPagables.length === 0) return;
    // Guardar los valores ANTES del batch porque el live listener
    // va a actualizar sesiones[] y recalcular sesionesPagables a 0
    const cantidadPagada = sesionesPagables.length;
    const totalPagado = totalAPagar;
    const fechaPago = fechaPagoInput ? new Date(fechaPagoInput + 'T12:00:00') : new Date();
    setSubmitting(true);
    try {
      await marcarSesionesMesPagadas(
        sesionesPagables.map((s) => s.id),
        uid,
        { uid: admin.uid, nombre: admin.displayName || admin.email || admin.uid },
        fechaPago,
      );
      setDone({ cantidad: cantidadPagada, total: totalPagado });
    } catch (err) {
      alert(err.message || 'No se pudieron marcar las sesiones como pagadas.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cp-modal-overlay" {...overlayProps}>
      <div className="cp-modal cp-modal--wide" onClick={(e) => e.stopPropagation()}>
        <button className="cp-modal__close" onClick={onClose} aria-label="Cerrar">×</button>
        <h2 className="cp-modal__title">Marcar mes como pagado</h2>
        <p className="cp-modal__sub">
          Seleccioná un profesional y un mes para ver las sesiones pendientes de pago.
        </p>

        {done ? (
          <div className="cp-modal__form">
            <div className="cp-pagar-mes__done">
              <div style={{ fontSize: 48 }}>✓</div>
              <div style={{ fontWeight: 500, fontSize: 16 }}>
                {done.cantidad} paciente{done.cantidad === 1 ? '' : 's'} marcado{done.cantidad === 1 ? '' : 's'} como pagado{done.cantidad === 1 ? '' : 's'}
              </div>
              <div style={{ color: 'var(--cp-text-muted)', fontSize: 13.5 }}>
                Total: {formatoARS.format(done.total)}
              </div>
            </div>
            <div className="cp-modal__actions">
              <Button variant="primary" onClick={onClose}>Cerrar</Button>
            </div>
          </div>
        ) : (
          <div className="cp-modal__form">
            {/* Filtros */}
            <div className="cp-pagar-mes__filtros">
              <div style={{ flex: 1 }}>
                <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>Profesional</label>
                <select
                  className="cp-select"
                  value={profUid}
                  onChange={(e) => setProfUid(e.target.value)}
                >
                  <option value="">Elegir profesional…</option>
                  {profesionales.map((p) => (
                    <option key={p.uid} value={p.uid}>{p.displayName || p.email}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>Mes</label>
                <SelectorMesPagarMes mes={mes} setMes={setMes} />
              </div>
            </div>

            {/* Lista por paciente */}
            {!profUid ? (
              <p style={{ color: 'var(--cp-text-faint)', fontSize: 13.5, textAlign: 'center', padding: '24px 0' }}>
                Elegí un profesional para ver sus sesiones
              </p>
            ) : loadingSes ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}>
                <Spinner size={20} />
              </div>
            ) : porPaciente.length === 0 ? (
              <p style={{ color: 'var(--cp-text-muted)', fontSize: 13.5, textAlign: 'center', padding: '24px 0' }}>
                No hay sesiones pendientes en {nombreDelMes(mes)}
              </p>
            ) : (
              <>
                {/* Atajos por metodo. Sin esto, cobrar solo lo de una obra
                    social obligaba a destildar de a uno. */}
                {grupos.length > 1 && (
                  <div className="cp-sel__atajos" role="group" aria-label="Seleccionar por método">
                    <button
                      type="button"
                      className="cp-sel__atajo"
                      onClick={() => elegirGrupo(null)}
                    >
                      Todos <span className="cp-sel__atajo-n">{pagables.length}</span>
                    </button>
                    {grupos.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className="cp-sel__atajo"
                        onClick={() => elegirGrupo(g)}
                        title={`Marcar solo los de ${g.nombre}`}
                      >
                        {g.nombre} <span className="cp-sel__atajo-n">{g.cantidad}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="cp-sel">
                  <div className="cp-sel__col">
                    <div className="cp-sel__head">
                      <span>Sin marcar</span>
                      <span className="cp-sel__head-fin">
                        <BotonCopiarColumna
                          filas={sinMarcar}
                          mapaMetodos={mapaMetodos}
                          queCopia="los que quedan sin marcar"
                        />
                        <span className="cp-sel__n">{sinMarcar.length}</span>
                      </span>
                    </div>
                    <div className="cp-sel__lista">
                      {sinMarcar.length === 0 ? (
                        <p className="cp-sel__vacio">Todos van a quedar pagados.</p>
                      ) : sinMarcar.map((r) => (
                        <FilaPacientePago
                          key={r.pacienteId}
                          fila={r}
                          mapaMetodos={mapaMetodos}
                          accion="+"
                          onClick={() => alternar(r.pacienteId)}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="cp-sel__col">
                    <div className="cp-sel__head">
                      <span>Se marcan como pagados</span>
                      <span className="cp-sel__head-fin">
                        <BotonCopiarColumna
                          filas={aMarcar}
                          mapaMetodos={mapaMetodos}
                          queCopia="los que se marcan como pagados"
                        />
                        <span className="cp-sel__n cp-sel__n--on">{aMarcar.length}</span>
                      </span>
                    </div>
                    <div className="cp-sel__lista">
                      {aMarcar.length === 0 ? (
                        <p className="cp-sel__vacio">Elegí de la izquierda a quién cobrarle.</p>
                      ) : aMarcar.map((r) => (
                        <FilaPacientePago
                          key={r.pacienteId}
                          fila={r}
                          mapaMetodos={mapaMetodos}
                          accion="×"
                          onClick={() => alternar(r.pacienteId)}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="cp-sel__total">
                  <span className="cp-sel__total-label">
                    Total a pagar
                    {aMarcar.length !== pagables.length && (
                      <span className="cp-sel__total-nota">
                        {' '}· {aMarcar.length} de {pagables.length} pacientes
                      </span>
                    )}
                  </span>
                  <strong className="cp-sel__total-val">{formatoARS.format(totalAPagar)}</strong>
                </div>

                {totalALiquidar > 0 && (
                  <div className="cp-aviso-diferido">
                    <div className="cp-aviso-diferido__icon">⚠</div>
                    <div className="cp-aviso-diferido__body">
                      <div className="cp-aviso-diferido__title">
                        {totalALiquidar} paciente{totalALiquidar === 1 ? '' : 's'} de obra social sin liquidar
                      </div>
                      <div className="cp-aviso-diferido__text">
                        Estas sesiones no tienen valor aún (probablemente la obra social todavía no informó el monto). No se pueden marcar como pagadas hasta que tengan valor. Quedarán pendientes.
                      </div>
                    </div>
                  </div>
                )}

                {/* ¿Quién recibió? — solo si hay más de 1 admin */}
                {admins.length > 1 && (
                  <div>
                    <label className="cp-field__label" style={{ display: 'block', marginBottom: 8 }}>
                      ¿Quién recibió el dinero?
                    </label>
                    <div className="cp-quien-recibio__opciones">
                      {admins.map((a) => (
                        <label
                          key={a.uid}
                          className={`cp-quien-recibio__opcion ${receptorUid === a.uid ? 'cp-quien-recibio__opcion--active' : ''}`}
                        >
                          <input
                            type="radio"
                            name="receptor-mes"
                            value={a.uid}
                            checked={receptorUid === a.uid}
                            onChange={() => setReceptorUid(a.uid)}
                          />
                          <Avatar initials={(a.displayName || a.email || '?')[0].toUpperCase()} size={28} />
                          <span>{a.displayName || a.email}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                {/* ¿Cuándo se pagó? — siempre visible si hay sesiones pagables */}
                {sesionesPagables.length > 0 && (
                  <div>
                    <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>
                      ¿Cuándo se pagó?
                    </label>
                    <input
                      className="cp-input"
                      type="date"
                      value={fechaPagoInput}
                      max={dateAInputValueDia(new Date())}
                      onChange={(e) => setFechaPagoInput(e.target.value)}
                    />
                    <div className="cp-hint" style={{ fontSize: 12, color: 'var(--cp-text-muted)', marginTop: 5 }}>
                      Por defecto es hoy. Podés poner una fecha anterior si el pago entró otro día.
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="cp-modal__actions">
              <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
              {sesionesPagables.length > 0 && (
                <Button
                  type="button"
                  variant="primary"
                  onClick={handlePagar}
                  disabled={submitting || !receptorUid}
                >
                  {submitting
                    ? <><Spinner size={14} /> Procesando…</>
                    : `Marcar ${sesionesPagables.length} paciente${sesionesPagables.length === 1 ? '' : 's'} como pagado${sesionesPagables.length === 1 ? '' : 's'}`}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* Selector de mes de los modales de cobro (marcar mes pagado y liquidar OS).
   Antes la flecha de avanzar se deshabilitaba en el mes en curso. Ese tope
   estaba mal para estas dos pantallas: las sesiones se pueden registrar con
   fecha futura (turnos ya agendados, paquetes cargados por adelantado), y si
   un paciente paga antes no habia forma de marcarlas. Los dos modales avisan
   solos cuando el mes elegido no tiene nada, asi que abrir el futuro no
   ensucia nada. */
function SelectorMesPagarMes({ mes, setMes }) {
  function anterior() {
    setMes((m) => { const d = new Date(m); d.setMonth(d.getMonth() - 1); return inicioDeMes(d); });
  }
  function siguiente() {
    setMes((m) => { const d = new Date(m); d.setMonth(d.getMonth() + 1); return inicioDeMes(d); });
  }
  const esEsteMes = inicioDeMes(new Date()).getTime() === mes.getTime();
  return (
    <div className="cp-mes-selector">
      <button type="button" className="cp-mes-selector__btn" onClick={anterior} aria-label="Mes anterior">‹</button>
      <span className="cp-mes-selector__label">{nombreDelMes(mes)}</span>
      <button type="button" className="cp-mes-selector__btn" onClick={siguiente} aria-label="Mes siguiente">›</button>
      {!esEsteMes && (
        <button
          type="button"
          className="cp-mes-selector__hoy"
          onClick={() => setMes(inicioDeMes(new Date()))}
        >
          Hoy
        </button>
      )}
    </div>
  );
}

/* ============================================================
   Modal: Liquidar masivo — cargar montos de obras sociales
   ----------------------------------------------------------------
   Lista las sesiones del mes que todavia no tienen monto. Son siempre de
   obra social (diferidas): las de pago inmediato nacen con monto y nunca
   llegan aca.

   La obra social paga lo mismo a todos los pacientes que tienen la misma
   cantidad de sesiones, asi que la lista se agrupa por obra social y
   cantidad, de todas las profesionales juntas. El monto que se escribe en
   el encabezado de un grupo se copia a todos sus pacientes; cada fila
   sigue editable para las excepciones, y vaciarla la deja afuera.

   Profesional, obra social y cantidad solo filtran lo que se ve. Se
   liquida todo lo que tiene monto, este a la vista o no, y el boton lo
   avisa para que no haya sorpresas.
   ============================================================ */
const TODAS = 'todas';

function claveGrupoLiquidar(s) {
  return `${s.metodoPagoId || s.metodoPagoNombre || '?'}|${getCantidadSesiones(s)}`;
}

/* El monto que comparten todas las filas del grupo, o '' si alguna esta
   vacia o tiene otro. Es lo que muestra el encabezado: asi no hace falta
   guardar el monto del grupo aparte y nunca dice algo distinto de las
   filas que tiene abajo. */
function montoComun(sesiones, montos) {
  const primero = montos[sesiones[0]?.id] || '';
  return sesiones.every((s) => (montos[s.id] || '') === primero) ? primero : '';
}

export function LiquidarMasivoModal({ consultorioId, profesionales, mapaPacientes, mapaMetodos, uid, onClose }) {
  /* Con un monto por grupo se cargan decenas de pacientes de una: un clic
     afuera del modal no puede tirar todo eso sin avisar. */
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  function intentarCerrar() {
    if (!done && !submitting && conMonto.length > 0) setConfirmarCierre(true);
    else onClose();
  }
  const overlayProps = useOverlayClose(intentarCerrar);
  const [profUid, setProfUid] = useState(TODAS);
  const [metodoId, setMetodoId] = useState(TODAS);
  const [cantidad, setCantidad] = useState(TODAS);
  const [mes, setMes] = useState(() => inicioDeMes(new Date()));
  const [sesiones, setSesiones] = useState([]);
  const [loadingSes, setLoadingSes] = useState(false);
  const [montos, setMontos] = useState({}); // sesionId → string
  /* Profesionales que no entran en "Todas" en esta carga: las que la obra
     social les liquida con otros montos. Es la excepcion, asi que el panel
     arranca cerrado. Elegirlas una por una en el select las sigue mostrando,
     para poder cargarles sus montos aparte. */
  const [excluidas, setExcluidas] = useState([]);
  const [verExcluir, setVerExcluir] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);

  // Una sola suscripcion al mes, sin importar la profesional elegida: el
  // filtro de profesional es de lo que se ve, no de lo que se lee.
  useEffect(() => {
    if (!consultorioId) { setSesiones([]); return undefined; }
    setLoadingSes(true);
    const unsub = suscribirSesionesConsultorio(
      consultorioId,
      (data) => {
        setSesiones(data.filter((s) => s.estadoPago === ESTADOS_PAGO_SESION.PENDIENTE_MONTO));
        setLoadingSes(false);
      },
      { desde: inicioDeMes(mes), hasta: finDeMes(mes) },
    );
    return unsub;
  }, [consultorioId, mes]);

  // Los montos son del mes que se esta mirando: al cambiarlo se empieza de cero.
  function cambiarMes(valor) {
    setMes(valor);
    setMontos({});
  }

  const mapaProfs = useMemo(
    () => Object.fromEntries(profesionales.map((p) => [p.uid, p])),
    [profesionales],
  );
  const nombreProf = (s) => {
    const p = mapaProfs[s.profesionalUid];
    return p ? (p.displayName || p.email) : (s.profesionalNombre || 'Profesional');
  };

  // Las que tienen algo pendiente en el mes, para elegir cuales excluir.
  const profsConPendientes = useMemo(() => {
    const m = new Map();
    for (const s of sesiones) {
      const prev = m.get(s.profesionalUid);
      const p = mapaProfs[s.profesionalUid];
      const nombre = prev?.nombre ?? (p ? (p.displayName || p.email) : (s.profesionalNombre || 'Profesional'));
      m.set(s.profesionalUid, { uid: s.profesionalUid, nombre, cant: (prev?.cant ?? 0) + 1 });
    }
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  }, [sesiones, mapaProfs]);

  /* Excluirla tambien borra lo que ya tenia cargado: si el monto de un
     grupo le llego antes de excluirla, es justo el que no le corresponde. */
  function alternarExcluida(uidProf) {
    if (!excluidas.includes(uidProf)) {
      setMontos((prev) => {
        const nuevo = { ...prev };
        for (const s of sesiones) if (s.profesionalUid === uidProf) delete nuevo[s.id];
        return nuevo;
      });
    }
    setExcluidas((prev) => (prev.includes(uidProf) ? prev.filter((u) => u !== uidProf) : [...prev, uidProf]));
  }

  const deLaProfesional = useMemo(
    () => (profUid === TODAS
      ? sesiones.filter((s) => !excluidas.includes(s.profesionalUid))
      : sesiones.filter((s) => s.profesionalUid === profUid)),
    [sesiones, profUid, excluidas],
  );

  // Las obras sociales que tienen algo pendiente con la profesional elegida.
  const obrasSociales = useMemo(() => {
    const m = new Map();
    for (const s of deLaProfesional) {
      const id = s.metodoPagoId || s.metodoPagoNombre || '?';
      const prev = m.get(id);
      m.set(id, { id, nombre: prev?.nombre ?? nombreMetodoDeSesion(s, mapaMetodos), cant: (prev?.cant ?? 0) + 1 });
    }
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [deLaProfesional, mapaMetodos]);

  /* Si la obra social elegida no tiene nada con esta profesional o en este
     mes, se muestran todas: si no, la lista quedaria vacia con el select
     diciendo "Todas", porque no hay opcion que mostrar. */
  const metodoIdEf = obrasSociales.some((o) => o.id === metodoId) ? metodoId : TODAS;

  const visibles = useMemo(
    () => (metodoIdEf === TODAS
      ? deLaProfesional
      : deLaProfesional.filter((s) => (s.metodoPagoId || s.metodoPagoNombre || '?') === metodoIdEf)),
    [deLaProfesional, metodoIdEf],
  );

  const cantidades = useMemo(() => {
    const m = new Map();
    for (const s of visibles) {
      const c = getCantidadSesiones(s);
      m.set(c, (m.get(c) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [visibles]);

  // Si la cantidad elegida no existe con los otros filtros, se muestran todas.
  const cantidadEf = cantidades.some(([c]) => c === cantidad) ? cantidad : TODAS;

  const grupos = useMemo(() => {
    const enVista = cantidadEf === TODAS
      ? visibles
      : visibles.filter((s) => getCantidadSesiones(s) === cantidadEf);
    const m = new Map();
    for (const s of enVista) {
      const k = claveGrupoLiquidar(s);
      if (!m.has(k)) {
        m.set(k, { clave: k, metodo: nombreMetodoDeSesion(s, mapaMetodos), cantidad: getCantidadSesiones(s), sesiones: [] });
      }
      m.get(k).sesiones.push(s);
    }
    /* Alfabetico por paciente dentro de cada grupo: con 50 pacientes de
       APROSS no hay otra forma de encontrar uno. */
    const porNombre = (a, b) => nombreDePaciente(mapaPacientes[a.pacienteId], a.pacienteNombre || a.pacienteId)
      .localeCompare(nombreDePaciente(mapaPacientes[b.pacienteId], b.pacienteNombre || b.pacienteId), 'es', { sensitivity: 'base' });
    return [...m.values()]
      .map((g) => ({ ...g, sesiones: g.sesiones.sort(porNombre) }))
      .sort((a, b) => a.metodo.localeCompare(b.metodo, 'es') || a.cantidad - b.cantidad);
  }, [visibles, cantidadEf, mapaPacientes, mapaMetodos]);

  function aplicarAlGrupo(grupo, valor) {
    setMontos((prev) => {
      const nuevo = { ...prev };
      for (const s of grupo.sesiones) nuevo[s.id] = valor;
      return nuevo;
    });
  }

  const conMonto = sesiones.filter((s) => Number(montos[s.id]) > 0);
  const totalALiquidar = conMonto.reduce((acc, s) => acc + Number(montos[s.id]), 0);
  const idsEnVista = new Set(grupos.flatMap((g) => g.sesiones.map((s) => s.id)));
  const ocultas = conMonto.filter((s) => !idsEnVista.has(s.id)).length;

  async function handleGuardar() {
    if (!conMonto.length) return;
    setSubmitting(true);
    let ok = 0;
    const errores = [];
    await Promise.all(conMonto.map(async (s) => {
      try {
        await liquidarMontoSesion(s.id, Number(montos[s.id]), uid);
        ok++;
      } catch (err) {
        errores.push({ id: s.id, msg: err.message });
      }
    }));
    setSubmitting(false);
    setDone({ ok, errores });
  }

  return (
    <div className="cp-modal-overlay" {...overlayProps}>
      <div className="cp-modal cp-modal--wide" onClick={(e) => e.stopPropagation()}>
        <button className="cp-modal__close" onClick={intentarCerrar} aria-label="Cerrar">×</button>
        <h2 className="cp-modal__title">Liquidar sesiones de obra social</h2>
        <p className="cp-modal__sub">
          Cargá el monto de las sesiones que todavía no tienen valor. El monto de un grupo se copia
          a todos sus pacientes; podés cambiar o vaciar cualquiera antes de liquidar.
        </p>

        {done ? (
          <div className="cp-modal__form" style={{ textAlign: 'center', padding: '24px 0' }}>
            <div style={{ fontSize: 40 }}>{done.errores.length === 0 ? '✓' : '⚠'}</div>
            <div style={{ fontWeight: 500, fontSize: 16, margin: '8px 0' }}>
              {done.ok} paciente{done.ok === 1 ? '' : 's'} liquidado{done.ok === 1 ? '' : 's'}
            </div>
            {done.errores.length > 0 && (
              <div style={{ color: 'var(--cp-danger)', fontSize: 13 }}>
                {done.errores.length} con error
              </div>
            )}
            <div className="cp-modal__actions" style={{ justifyContent: 'center', marginTop: 16 }}>
              <Button variant="primary" onClick={onClose}>Cerrar</Button>
            </div>
          </div>
        ) : (
          <div className="cp-modal__form">
            <div className="cp-pagar-mes__filtros">
              <div style={{ flex: 1 }}>
                <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>Profesional</label>
                <select className="cp-select" value={profUid} onChange={(e) => setProfUid(e.target.value)}>
                  <option value={TODAS}>Todas las profesionales</option>
                  {profesionales.map((p) => (
                    <option key={p.uid} value={p.uid}>{p.displayName || p.email}</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>Obra social</label>
                <select className="cp-select" value={metodoIdEf} onChange={(e) => setMetodoId(e.target.value)}>
                  <option value={TODAS}>Todas las obras sociales</option>
                  {obrasSociales.map((o) => (
                    <option key={o.id} value={o.id}>{o.nombre} ({o.cant})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="cp-field__label" style={{ display: 'block', marginBottom: 6 }}>Mes</label>
                <SelectorMesPagarMes mes={mes} setMes={cambiarMes} />
              </div>
            </div>

            {profUid === TODAS && profsConPendientes.length > 1 && (
              <div className="cp-liquidar-masivo__excluir">
                <div className="cp-liquidar-masivo__excluir-barra">
                  <button
                    type="button"
                    className="cp-liquidar-masivo__excluir-btn"
                    onClick={() => setVerExcluir((v) => !v)}
                    aria-expanded={verExcluir}
                  >
                    Excluir profesionales {verExcluir ? '▴' : '▾'}
                  </button>
                  {excluidas.length > 0 && (
                    <span className="cp-liquidar-masivo__excluir-resumen">
                      Sin {profsConPendientes.filter((p) => excluidas.includes(p.uid)).map((p) => p.nombre).join(', ')}
                    </span>
                  )}
                </div>
                {verExcluir && (
                  <div className="cp-liquidar-masivo__excluir-lista" role="group" aria-label="Profesionales excluidas de esta carga">
                    {profsConPendientes.map((p) => {
                      const fuera = excluidas.includes(p.uid);
                      return (
                        <button
                          key={p.uid}
                          type="button"
                          className={`cp-liquidar-masivo__chip ${fuera ? 'cp-liquidar-masivo__chip--fuera' : ''}`}
                          aria-pressed={fuera}
                          title={fuera ? 'Volver a incluirla' : 'Excluirla de esta carga'}
                          onClick={() => alternarExcluida(p.uid)}
                        >
                          {p.nombre}
                          <span className="cp-liquidar-masivo__chip-cant">{p.cant}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {!loadingSes && cantidades.length > 1 && (
              <div className="cp-liquidar-masivo__cantidades" role="group" aria-label="Cantidad de sesiones">
                {[[TODAS, visibles.length], ...cantidades].map(([c, n]) => (
                  <button
                    key={c}
                    type="button"
                    className={`cp-liquidar-masivo__chip ${cantidadEf === c ? 'cp-liquidar-masivo__chip--on' : ''}`}
                    aria-pressed={cantidadEf === c}
                    onClick={() => setCantidad(c)}
                  >
                    {c === TODAS ? 'Todas' : `${c} ${c === 1 ? 'sesión' : 'sesiones'}`}
                    <span className="cp-liquidar-masivo__chip-cant">{n}</span>
                  </button>
                ))}
              </div>
            )}

            {loadingSes ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
                <Spinner size={20} />
              </div>
            ) : sesiones.length === 0 ? (
              <p style={{ color: 'var(--cp-text-muted)', fontSize: 13.5, textAlign: 'center', padding: '20px 0' }}>
                No hay sesiones pendientes de liquidar en {nombreDelMes(mes)}
              </p>
            ) : grupos.length === 0 ? (
              <p style={{ color: 'var(--cp-text-muted)', fontSize: 13.5, textAlign: 'center', padding: '20px 0' }}>
                Ninguna sesión pendiente con estos filtros
              </p>
            ) : (
              <div className="cp-liquidar-masivo__lista">
                {grupos.map((g) => {
                  const comun = montoComun(g.sesiones, montos);
                  const mezclado = !comun && g.sesiones.some((s) => montos[s.id]);
                  const porSesion = Number(comun) > 0 && g.cantidad > 1 ? Number(comun) / g.cantidad : 0;
                  return (
                    <section key={g.clave} className="cp-liquidar-masivo__grupo" data-grupo={g.clave}>
                      <div className="cp-liquidar-masivo__grupo-head">
                        <div className="cp-liquidar-masivo__grupo-titulo">
                          <span className="cp-liquidar-masivo__grupo-nombre">
                            {metodoIdEf === TODAS && `${g.metodo} · `}
                            {g.cantidad} {g.cantidad === 1 ? 'sesión' : 'sesiones'}
                          </span>
                          <span className="cp-liquidar-masivo__grupo-cant">
                            {g.sesiones.length} paciente{g.sesiones.length === 1 ? '' : 's'}
                            {porSesion > 0 && ` · ${formatoARS.format(porSesion)} por sesión`}
                          </span>
                        </div>
                        <label className="cp-liquidar-masivo__monto">
                          <span className="cp-liquidar-masivo__monto-label">Monto por paciente</span>
                          <span style={{ fontSize: 13, color: 'var(--cp-text-muted)' }}>$</span>
                          <input
                            type="number"
                            className="cp-input"
                            placeholder={mezclado ? 'Varios' : 'Monto'}
                            value={comun}
                            onChange={(e) => aplicarAlGrupo(g, e.target.value)}
                            min="1"
                            step="any"
                            aria-label={`Monto para los ${g.sesiones.length} pacientes de ${g.metodo} con ${g.cantidad} sesiones`}
                            onKeyDown={(e) => [',', 'e', 'E'].includes(e.key) && e.preventDefault()}
                          />
                        </label>
                      </div>
                      {g.sesiones.map((s) => {
                        const pac = mapaPacientes[s.pacienteId];
                        const nombre = pac ? `${pac.apellido || ''} ${pac.nombre || ''}`.trim() : (s.pacienteNombre || '—');
                        return (
                          <div key={s.id} className="cp-liquidar-masivo__row">
                            <div className="cp-prof-cell" style={{ flex: 1, minWidth: 0 }}>
                              <Avatar initials={pac ? `${(pac.apellido || '')[0] || ''}${(pac.nombre || '')[0] || ''}`.toUpperCase() : '?'} size={28} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 500 }}>{nombre}</div>
                                {profUid === TODAS && (
                                  <div style={{ fontSize: 12, color: 'var(--cp-text-muted)' }}>{nombreProf(s)}</div>
                                )}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 13, color: 'var(--cp-text-muted)' }}>$</span>
                              <input
                                type="number"
                                className="cp-input"
                                placeholder="Monto"
                                value={montos[s.id] || ''}
                                onChange={(e) => setMontos((prev) => ({ ...prev, [s.id]: e.target.value }))}
                                min="1"
                                step="any"
                                style={{ width: 110, textAlign: 'right' }}
                                onKeyDown={(e) => [',', 'e', 'E'].includes(e.key) && e.preventDefault()}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </section>
                  );
                })}
              </div>
            )}

            {ocultas > 0 && (
              <p className="cp-liquidar-masivo__aviso">
                Incluye {ocultas} paciente{ocultas === 1 ? '' : 's'} con monto que no
                {ocultas === 1 ? ' se ve' : ' se ven'} con los filtros actuales.
              </p>
            )}

            {confirmarCierre ? (
              <div className="cp-modal__actions cp-liquidar-masivo__confirmar" role="alert">
                <span className="cp-liquidar-masivo__confirmar-txt">
                  Tenés {conMonto.length} monto{conMonto.length === 1 ? '' : 's'} cargado{conMonto.length === 1 ? '' : 's'} sin
                  liquidar. Si cerrás, se pierde{conMonto.length === 1 ? '' : 'n'}.
                </span>
                <Button type="button" variant="ghost" onClick={() => setConfirmarCierre(false)}>Seguir cargando</Button>
                <Button type="button" variant="danger" onClick={onClose}>Cerrar sin liquidar</Button>
              </div>
            ) : (
              <div className="cp-modal__actions">
                <Button type="button" variant="ghost" onClick={intentarCerrar} disabled={submitting}>Cancelar</Button>
                {conMonto.length > 0 && (
                  <Button type="button" variant="primary" onClick={handleGuardar} disabled={submitting}>
                    {submitting
                      ? <><Spinner size={14} /> Guardando…</>
                      : `Liquidar ${conMonto.length} paciente${conMonto.length === 1 ? '' : 's'} · ${formatoARS.format(totalALiquidar)}`}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
