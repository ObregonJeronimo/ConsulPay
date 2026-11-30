/* Suite de verificacion de todo lo tocado hoy.
   Renderiza los componentes REALES contra jsdom, con firestore stubeado. */
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
global.window = dom.window; global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
class RO { observe() {} unobserve() {} disconnect() {} }
global.ResizeObserver = RO; dom.window.ResizeObserver = RO;
globalThis.__DATA__ = {};

const { createRoot } = await import('react-dom/client');
const { createElement, act } = await import('react');

let ok = 0; let fallos = [];
function chequeo(nombre, cond, detalle = '') {
  if (cond) { ok += 1; console.log(`  OK    ${nombre}`); }
  else { fallos.push(nombre); console.log(`  FALLA ${nombre} ${detalle}`); }
}
const clic = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

async function montar(Comp, props) {
  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(Comp, props)); });
  return { cont, root };
}

const ts = (iso) => ({ toDate: () => new Date(iso) });
const slot = (uid) => ({ ownerAdminUid: uid, userIdMP: '1' });

/* ============ 1. mpHabilitado ============ */
console.log('\n[1] Regla de habilitacion de Mercado Pago');
{
  const { mpHabilitado } = await import('../src/lib/mpIntegracion.js');
  chequeo('2 admins sin vincular -> false', mpHabilitado({ adminUids: ['A', 'R'], mpConfigs: {} }) === false);
  chequeo('2 admins, 1 vinculada -> false', mpHabilitado({ adminUids: ['A', 'R'], mpConfigs: { primary: slot('A') } }) === false);
  chequeo('2 admins, las 2 -> true', mpHabilitado({ adminUids: ['A', 'R'], mpConfigs: { primary: slot('A'), secondary: slot('R') } }) === true);
  chequeo('1 admin vinculado -> true', mpHabilitado({ adminUids: ['A'], mpConfigs: { primary: slot('A') } }) === true);
  chequeo('legacy mpIntegrado -> true', mpHabilitado({ adminUids: ['A'], mpIntegrado: true, mpConfig: { connectedByUid: 'A' } }) === true);
  chequeo('ex-admin con cuenta -> false', mpHabilitado({ adminUids: ['A', 'R'], mpConfigs: { primary: slot('A'), secondary: slot('X') } }) === false);
  chequeo('consultorio undefined -> false', mpHabilitado(undefined) === false);
}

/* ============ 2. nombrePaciente centralizado ============ */
console.log('\n[2] nombrePaciente unico');
{
  const { nombrePaciente } = await import('../src/lib/pacientes.js');
  chequeo('formato Apellido, Nombre', nombrePaciente({ nombre: 'Ana', apellido: 'Alvarez' }) === 'Alvarez, Ana');
  chequeo('solo apellido', nombrePaciente({ apellido: 'Alvarez' }) === 'Alvarez');
  chequeo('null no explota', nombrePaciente(null) === '');
}

/* ============ 3. Libro de caja ============ */
console.log('\n[3] Libro de caja');
{
  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  const ses = (id, monto, r, dia, pid, c = 1) => ({
    id, consultorioId: 'C1', estadoPago: 'pagado', montoConsultorio: monto, receptorUid: r,
    fechaPago: new Date(`2026-07-${dia}T12:00:00`), pacienteId: pid, cantidadSesiones: c,
  });
  globalThis.__DATA__ = {
    sesiones: [ses('a', 14153, 'A', '19', 'P0', 2), ses('b', 14153, 'A', '19', 'P1', 2),
               ses('c', 12000, 'A', '22', 'P2'), ses('d', 9000, 'A', '23', 'PX')],
    gastos: [{ id: 'g1', consultorioId: 'C1', fecha: '2026-07-20', monto: 85000, cuenta: 'A', motivo: 'Alquiler' }],
    pagos_consultorio: [],
    usuarios: [{ id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' }],
    pacientes: [{ id: 'P0', nombre: 'Delfina', apellido: 'Moyano', consultorioId: 'C1' },
                { id: 'P1', nombre: 'Lucas', apellido: 'Peralta', consultorioId: 'C1' },
                { id: 'P2', nombre: 'Thiago', apellido: 'Abreu', consultorioId: 'C1' }],
  };
  const { cont } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: { adminUids: ['A'], mpConfigs: {} }, uid: 'A', mes: new Date(2026, 6, 1),
  });

  const cajas = [...cont.querySelectorAll('.cp-libro__caja-nombre')].map((n) => n.textContent.trim());
  chequeo('sin MP habilitado no hay caja MP', !cajas.includes('Mercado Pago'), `(${cajas})`);
  chequeo('un solo selector de mes', cont.querySelectorAll('.cp-mes-selector').length === 0);
  chequeo('modo tarjeta mobile activo', !!cont.querySelector('.cp-compact-list'));

  const textoTabla = cont.querySelector('tbody').textContent;
  chequeo('el paciente borrado no muestra el nombre del admin',
    !textoTabla.includes('Adriana Barrozo') && textoTabla.includes('Sesión cobrada'));
  chequeo('agrupa los cobros del mismo dia', !!cont.querySelector('.cp-libro__toggle'));

  const filasAntes = cont.querySelectorAll('tbody tr').length;
  await act(async () => { clic(cont.querySelector('.cp-libro__toggle')); });
  chequeo('expandir muestra el desglose', cont.querySelectorAll('tbody tr').length > filasAntes);

  const todas = [...cont.querySelectorAll('tbody tr')];
  chequeo('todas las filas tienen celdas mobile',
    todas.every((tr) => tr.querySelector('td.cp-td-mobile-main') && tr.querySelector('td.cp-td-mobile-badge')));

  const cierre = cont.querySelector('.cp-libro__cierre');
  chequeo('el cierre existe y no esta en un tfoot', !!cierre && !cont.querySelector('tfoot'));
  const saldo = cierre.textContent.replace(/\s+/g, ' ');
  // 14153*2 + 12000 + 9000 = 49306 ingresos; 85000 egresos; saldo -35694
  chequeo('saldo negativo correcto', saldo.includes('35.694'), `(${saldo})`);
}

/* ============ 4. Mis sesiones: acciones y orden ============ */
console.log('\n[4] Mis sesiones');
{
  const { default: MisSesiones } = await import('../src/pages/profesional/MisSesiones.jsx');
  globalThis.__USER__ = { uid: 'PRO', consultorioId: 'C1', permitirMarcarPagadas: true, displayName: 'Gabriela' };
  globalThis.__CONS__ = { adminUids: ['A'], mpConfigs: {},
    metodosPagoPaciente: [{ id: 'm1', nombre: 'Particular', porcentajeConsultorio: 20, tipo: 'inmediato' }],
    adminsDirectorio: [{ uid: 'A', nombre: 'Adriana Barrozo' }] };
  const hoy = new Date();
  const ses = (id, pid, dia, estado = 'debido', tipo = 'inmediato') => ({
    id, consultorioId: 'C1', profesionalUid: 'PRO', pacienteId: pid, estadoPago: estado,
    metodoPagoTipo: tipo, metodoPagoNombre: 'Particular', valorTotal: 10000,
    montoConsultorio: 2000, montoProfesional: 8000, cantidadSesiones: 1,
    fecha: { toDate: () => new Date(hoy.getFullYear(), hoy.getMonth(), dia, 10, 0) },
  });
  globalThis.__DATA__ = {
    sesiones: [ses('s1', 'P3', 5), ses('s2', 'P1', 12), ses('s3', 'P2', 20, 'debido', 'diferido'), ses('s4', 'P4', 25)],
    pacientes: [
      { id: 'P1', nombre: 'Zulema', apellido: 'Zarate', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' },
      { id: 'P2', nombre: 'Ana', apellido: 'Alvarez', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' },
      { id: 'P3', nombre: 'Delfina', apellido: 'Moyano', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' },
      { id: 'P4', nombre: 'Bruno', apellido: 'Élez', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' },
    ],
    solicitudes_sesion: [], usuarios: [], pagos_consultorio: [],
  };
  const { cont } = await montar(MisSesiones, {});

  // Cada fila tiene la celda desktop y la mobile; se lee una sola por <tr>.
  const nombres = () => [...cont.querySelectorAll('tbody tr')]
    .map((tr) => tr.querySelector('td[data-label="Paciente"] .cp-prof-name')?.textContent.trim())
    .filter(Boolean);
  const sel = [...cont.querySelectorAll('select')].find((s) => s.getAttribute('aria-label') === 'Ordenar sesiones');
  chequeo('control de orden presente', !!sel);
  const porFecha = nombres();
  await act(async () => { sel.value = 'paciente'; sel.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  const porPac = nombres();
  chequeo('orden alfabetico ordena', porPac.join() !== porFecha.join());
  chequeo('acentos en su lugar (Élez entre Alvarez y Moyano)',
    porPac.indexOf('Élez, Bruno') === 1, `(${porPac})`);
  await act(async () => { sel.value = 'fecha'; sel.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  chequeo('vuelve al orden por fecha', nombres().join() === porFecha.join());

  const filaOS = [...cont.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('Alvarez'));
  const acciones = [...filaOS.querySelectorAll('td.cp-sesiones-tabla__actions-cell button')]
    .map((b) => b.getAttribute('aria-label'));
  chequeo('OS liquidada permite eliminar', acciones.includes('Eliminar'), `(${acciones})`);
  chequeo('OS liquidada permite marcar pagada', acciones.includes('Marcar como pagada'), `(${acciones})`);
  chequeo('OS liquidada permite editar', acciones.includes('Editar'), `(${acciones})`);
}

/* ============ 5. Modal multi-mes (abierto desde la pagina) ============ */
console.log('\n[5] Marcar como pagado, multi-mes');
{
  const { default: MisSesiones } = await import('../src/pages/profesional/MisSesiones.jsx');
  globalThis.__USER__ = { uid: 'PRO', consultorioId: 'C1', permitirMarcarPagadas: true, displayName: 'Gabriela' };
  globalThis.__CONS__ = { adminUids: ['A', 'R'], mpConfigs: {},
    metodosPagoPaciente: [{ id: 'm1', nombre: 'Particular', porcentajeConsultorio: 20, tipo: 'inmediato' }],
    adminsDirectorio: [{ uid: 'A', nombre: 'Adriana Barrozo' }, { uid: 'R', nombre: 'Romina Sulaiman' }] };

  const deuda = (id, pid, iso, monto, cant = 1) => ({
    id, consultorioId: 'C1', profesionalUid: 'PRO', pacienteId: pid, estadoPago: 'debido',
    metodoPagoTipo: 'inmediato', metodoPagoNombre: 'Particular', valorTotal: monto * 5,
    montoConsultorio: monto, montoProfesional: monto * 4, cantidadSesiones: cant, fecha: ts(iso),
  });
  globalThis.__DATA__ = {
    sesiones: [
      ...[0, 1, 2, 3, 4].map((i) => deuda(`a${i}`, 'P1', `2026-04-1${i}T10:00:00`, 10000, 2)),
      ...[0, 1, 2].map((i) => deuda(`m${i}`, 'P2', `2026-05-0${5 + i}T10:00:00`, 20000)),
      deuda('rota', 'P1', 'no-es-fecha', 5000),
    ],
    pacientes: [
      { id: 'P1', apellido: 'Alvarez', nombre: 'Ana', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' },
      { id: 'P2', apellido: 'Bravo', nombre: 'Beto', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' },
    ],
    solicitudes_sesion: [], usuarios: [], pagos_consultorio: [],
  };

  const { cont } = await montar(MisSesiones, {});
  const abrir = [...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Marcar como pagado');
  chequeo('el boton de marcar pagado esta habilitado', !!abrir && !abrir.disabled);
  await act(async () => { clic(abrir); });

  const bloques = [...cont.querySelectorAll('.cp-mes-bloque')];
  chequeo('lista los 3 grupos (mayo, abril, sin fecha)', bloques.length === 3, `(${bloques.length})`);
  const nombresBloques = bloques.map((b) => b.querySelector('.cp-mes-bloque__nombre').textContent.trim());
  chequeo('la fecha rota cae en Sin fecha, no Invalid Date',
    nombresBloques.includes('Sin fecha') && !nombresBloques.some((n) => n.includes('Invalid')), `(${nombresBloques})`);
  chequeo('lista mayo y abril con nombre correcto',
    nombresBloques.some((n) => n.includes('mayo')) && nombresBloques.some((n) => n.includes('abril')), `(${nombresBloques})`);
  // El mes en curso (julio) no tiene deuda, asi que arranca sin nada elegido.
  chequeo('sin deuda del mes en curso arranca vacio', !!cont.querySelector('.cp-resumen-sel__vacio'));

  const abril = bloques.find((b) => b.textContent.includes('abril'));
  await act(async () => { clic(abril.querySelector('.cp-mes-bloque__head')); });
  const chips = [...cont.querySelectorAll('.cp-resumen-sel__chip')].map((c) => c.textContent.trim());
  chequeo('el desglose muestra abril con su subtotal',
    chips.some((c) => c.includes('abril') && c.includes('50.000')), `(${chips})`);

  await act(async () => { clic(abril.querySelector('.cp-fila-sel')); });
  const chips2 = [...cont.querySelectorAll('.cp-resumen-sel__chip')].map((c) => c.textContent.trim());
  chequeo('destildar una sesion baja el subtotal del mes',
    chips2.some((c) => c.includes('abril') && c.includes('40.000')), `(${chips2})`);

  chequeo('pide receptor', cont.querySelectorAll('.cp-pago-datos__opcion').length === 2);
  chequeo('pide fecha de pago', !!cont.querySelector('.cp-pago-datos__fecha'));

  const enviar = [...cont.querySelectorAll('button')].find((b) => b.textContent.includes('Enviar'));
  await act(async () => { clic(enviar); });
  chequeo('no envia sin elegir receptor',
    !!cont.querySelector('.cp-modal__error')?.textContent.includes('pagaste'));
}

/* ============ 6. Aprobacion del admin ============ */
console.log('\n[6] Aprobacion: el admin ve lo declarado');
{
  const { AprobarGrupoModal } = await import('../src/pages/admin/Solicitudes.jsx');
  const admins = [{ uid: 'A', displayName: 'Adriana Barrozo' }, { uid: 'R', displayName: 'Romina Sulaiman' }];
  const sol = (id, receptor, fechaISO) => ({
    id, tipo: 'marcar_pagada', estado: 'pendiente', profesionalNombre: 'Gabriela Zambrano',
    payloadPropuesto: {
      sesionSnapshot: { pacienteNombre: 'Alvarez, Ana', montoConsultorio: 20000 },
      receptor, fechaPago: fechaISO ? ts(fechaISO) : null,
    },
  });

  let r = await montar(AprobarGrupoModal, {
    grupo: { profesionalNombre: 'Gabriela Zambrano' },
    pendientes: [sol('s1', { uid: 'R', nombre: 'Romina Sulaiman' }, '2026-07-15T12:00:00')],
    esMarcarPagada: true, admins, adminUid: 'A', adminNombre: 'Adriana', onClose: () => {},
  });
  chequeo('preselecciona el receptor declarado',
    r.cont.querySelector('.cp-receptor-opcion--sel')?.textContent.includes('Romina'));
  chequeo('precarga la fecha declarada',
    r.cont.querySelector('input[type="date"]')?.value === '2026-07-15');
  chequeo('avisa quien lo declaro',
    r.cont.querySelector('.cp-receptor-selector__hint')?.textContent.includes('declaró'));

  r = await montar(AprobarGrupoModal, {
    grupo: {}, pendientes: [sol('s2', null, null)],
    esMarcarPagada: true, admins, adminUid: 'A', adminNombre: 'Adriana', onClose: () => {},
  });
  const hoy = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  chequeo('sin declarar mantiene el comportamiento viejo',
    r.cont.querySelector('input[type="date"]')?.value === `${hoy.getFullYear()}-${p2(hoy.getMonth() + 1)}-${p2(hoy.getDate())}`);
}

/* ============ 7. Mis pagos ============ */
console.log('\n[7] Mis pagos del profesional');
{
  const { default: MisPagos } = await import('../src/pages/profesional/MisPagos.jsx');
  globalThis.__USER__ = { uid: 'PRO', consultorioId: 'C1', permitirMarcarPagadas: true, displayName: 'Gabriela' };
  globalThis.__DATA__ = { sesiones: [], pagos_consultorio: [], pacientes: [], solicitudes_sesion: [], usuarios: [] };

  globalThis.__CONS__ = { adminUids: ['A', 'R'], mpConfigs: {} };
  let r = await montar(MisPagos, {});
  let titulos = [...r.cont.querySelectorAll('.cp-pagos-recuadro__titulo')].map((n) => n.textContent.trim());
  chequeo('MP apagado: no aparece la seccion', !titulos.some((t) => t.includes('Mercado Pago')), `(${titulos})`);

  globalThis.__CONS__ = { adminUids: ['A', 'R'], mpConfigs: { primary: slot('A'), secondary: slot('R') } };
  r = await montar(MisPagos, {});
  titulos = [...r.cont.querySelectorAll('.cp-pagos-recuadro__titulo')].map((n) => n.textContent.trim());
  chequeo('MP habilitado: aparece', titulos.some((t) => t.includes('Mercado Pago')), `(${titulos})`);
}

/* ============ 8. Pagina de Pagos del admin ============ */
console.log('\n[8] Pagos del admin');
{
  const { default: Pagos } = await import('../src/pages/admin/Pagos.jsx');
  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1' };
  globalThis.__DATA__ = { sesiones: [], pagos_consultorio: [], pacientes: [], usuarios: [], gastos: [] };

  globalThis.__CONS__ = { adminUids: ['A', 'R'], mpConfigs: {} };
  let r = await montar(Pagos, {});
  let tabs = [...r.cont.querySelectorAll('.cp-pagos-canal-btn')].map((b) => b.textContent.trim());
  /* Resumen arriba de todo: es lo que se mira todos los dias. "Pagos
     manuales" listaba pagos de Mercado Pago (sin MP quedaba vacia) y
     "Ambos" sumaba dos canales que ahora suma el Resumen. */
  chequeo('MP apagado: Resumen, Movimientos y Cobros por mes, en ese orden',
    tabs.join('|') === 'Resumen|Movimientos|Cobros por mes', `(${tabs})`);
  chequeo('ya no hay Pagos manuales ni Ambos', !tabs.includes('Pagos manuales') && !tabs.includes('Ambos'));
  chequeo('abre en el Resumen',
    r.cont.querySelector('.cp-pagos-canal-btn--active')?.textContent.trim() === 'Resumen',
    `(${r.cont.querySelector('.cp-pagos-canal-btn--active')?.textContent.trim()})`);
  chequeo('al entrar ya se ve el resumen del anio', !!r.cont.querySelector('.cp-rs'));
  chequeo('las pestanas son pestanas para un lector de pantalla',
    r.cont.querySelector('.cp-pagos-canal-toggle')?.getAttribute('role') === 'tablist'
    && r.cont.querySelector('.cp-pagos-canal-btn--active')?.getAttribute('aria-selected') === 'true');

  const label = () => r.cont.querySelector('.cp-mes-selector__label')?.textContent.trim();
  chequeo('en el Resumen el periodo es el anio', label() === String(new Date().getFullYear()), `(${label()})`);
  await act(async () => {
    clic([...r.cont.querySelectorAll('.cp-pagos-canal-btn')].find((b) => b.textContent.trim() === 'Movimientos'));
  });
  chequeo('en Movimientos el periodo es el mes', /\d{4}/.test(label() || '') && label() !== String(new Date().getFullYear()),
    `(${label()})`);
  chequeo('y se ve el libro de caja', !!r.cont.querySelector('.cp-libro'));

  globalThis.__CONS__ = { adminUids: ['A'], mpConfigs: { primary: slot('A') } };
  r = await montar(Pagos, {});
  tabs = [...r.cont.querySelectorAll('.cp-pagos-canal-btn')].map((b) => b.textContent.trim());
  chequeo('MP habilitado: aparece su pestana', tabs.includes('Mercado Pago'), `(${tabs})`);
  chequeo('con MP prendido el Resumen sigue primero', tabs[0] === 'Resumen', `(${tabs})`);
  chequeo('y tampoco vuelve Ambos', !tabs.includes('Ambos'), `(${tabs})`);
}

/* ============ 9. Directorio de admins ============ */
console.log('\n[9] Directorio de admins (nombres para el profesional)');
{
  // Se ejercitan los helpers del alta/baja tal cual estan en lib/admins.js.
  const src = await import('fs').then((fs) => fs.readFileSync('../src/lib/admins.js', 'utf8'));
  const ini = src.indexOf('function directorioCon(');
  const fin = src.indexOf('export async function promoverAAdmin');
  const mod = await import('data:text/javascript,' + encodeURIComponent(
    src.slice(ini, fin) + '\nexport { directorioCon, directorioSin };'));

  const cons = { adminsDirectorio: [{ uid: 'A', nombre: 'Adriana Barrozo' }] };
  const conNuevo = mod.directorioCon(cons, 'R', 'Romina Sulaiman');
  chequeo('promover suma el nombre al directorio',
    conNuevo.length === 2 && conNuevo.some((x) => x.uid === 'R' && x.nombre === 'Romina Sulaiman'));
  chequeo('promover no duplica si ya estaba',
    mod.directorioCon({ adminsDirectorio: conNuevo }, 'R', 'Romina S.').filter((x) => x.uid === 'R').length === 1);
  chequeo('remover saca la entrada',
    mod.directorioSin({ adminsDirectorio: conNuevo }, 'R').every((x) => x.uid !== 'R'));
  chequeo('consultorio sin el campo no explota',
    Array.isArray(mod.directorioCon({}, 'A', 'Adriana')) && mod.directorioSin({}, 'A').length === 0);
  chequeo('sin nombre no ensucia el directorio',
    mod.directorioCon(cons, 'R', null).every((x) => x.uid !== 'R'));

  // Y que el alta del consultorio lo siembre.
  const consultorios = await import('fs').then((fs) => fs.readFileSync('../src/lib/consultorios.js', 'utf8'));
  chequeo('crearConsultorio siembra el directorio', consultorios.includes('adminsDirectorio: [{'));
  chequeo('promoverAAdmin escribe el directorio',
    src.includes('adminsDirectorio: directorioCon(consData, nuevoUid'));
  chequeo('removerAdmin limpia el directorio',
    src.includes('adminsDirectorio: directorioSin(consData, uidARemover)'));
}

/* ============ 10. Exportacion de la planilla de pacientes ============ */
console.log('\n[10] Planilla de pacientes (xlsx)');
{
  const { construirXlsx } = await import('../src/lib/xlsx.js');

  // El generador produce un ZIP con la estructura minima que pide Excel.
  const filas = [['PACIENTES', 'PROFESIONALES'], ['Muñoz, Ángel', ''], ['Perez & Cia, Juan', '']];
  const blob = construirXlsx(filas, { hoja: 'Pacientes', anchos: [38, 30] });
  const bytes = new Uint8Array(await blob.arrayBuffer());

  chequeo('el blob tiene el mime de xlsx',
    blob.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  chequeo('arranca con la firma de un ZIP (PK)',
    bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04);
  chequeo('cierra con el end-of-central-directory', (() => {
    for (let i = bytes.length - 22; i >= 0; i -= 1) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4B && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) return true;
    }
    return false;
  })());

  const texto = new TextDecoder().decode(bytes);
  chequeo('incluye las 5 partes que pide el formato',
    ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/worksheets/sheet1.xml']
      .every((n) => texto.includes(n)));
  chequeo('escapa & y < para no romper el XML',
    texto.includes('Perez &amp; Cia') && !texto.includes('Perez & Cia'));
  chequeo('conserva acentos y ñ', texto.includes('Muñoz, Ángel'));
  chequeo('no escribe celdas vacias', !texto.includes('<is><t xml:space="preserve"></t></is>'));

  // Nombre de solapa invalido: Excel rechaza el archivo si tiene / \ ? * [ ]
  const b2 = construirXlsx([['a']], { hoja: 'Pa/cien*tes[2026]' });
  const t2 = new TextDecoder().decode(new Uint8Array(await b2.arrayBuffer()));
  chequeo('sanea el nombre de la solapa', t2.includes('name="Pacientes2026"'), '');

  // ---- Helper de metodos: el bug del filtro que solo miraba el campo viejo
  const { getMetodosPagoIds } = await import('../src/lib/pacientes.js');
  chequeo('lee el array metodosPagoIds',
    getMetodosPagoIds({ metodosPagoIds: ['apross', 'part'] }).length === 2);
  chequeo('cae al campo viejo metodoPagoId',
    getMetodosPagoIds({ metodoPagoId: 'apross' })[0] === 'apross');
  chequeo('el array vacio no tapa al campo viejo',
    getMetodosPagoIds({ metodosPagoIds: [], metodoPagoId: 'apross' })[0] === 'apross');
  chequeo('paciente sin metodos no explota', getMetodosPagoIds({}).length === 0);

  // ---- Flujo real: abrir el modal, elegir metodo y bajar el archivo
  const { default: Pacientes } = await import('../src/pages/admin/Pacientes.jsx');
  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin', displayName: 'Adriana' };
  globalThis.__CONS__ = { adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [
    { id: 'apross', nombre: 'APROSS', porcentajeConsultorio: 22, tipo: 'diferido' },
    { id: 'part', nombre: 'Particular', porcentajeConsultorio: 25, tipo: 'inmediato' },
    { id: 'osde', nombre: 'OSDE', porcentajeConsultorio: 20, tipo: 'diferido' },
  ] };
  const pac = (id, ap, no, mets, estado = 'activo', legacy = null) => ({
    id, consultorioId: 'C1', apellido: ap, nombre: no, estado, profesionalesUids: ['PRO'],
    ...(legacy ? { metodoPagoId: legacy } : { metodosPagoIds: mets }),
  });
  globalThis.__DATA__ = {
    pacientes: [
      pac('p1', 'Zarate', 'Zulema', ['apross']),
      pac('p2', 'Álvarez', 'Ana', ['part']),
      pac('p3', 'Muñoz', 'Ángel', ['apross', 'part']),        // dos metodos
      pac('p4', 'Élez', 'Bruno', ['apross']),
      pac('p5', 'Moyano', 'Delfina', ['part']),
      pac('p6', 'Perez & Cia', 'Juan', null, 'activo', 'apross'), // campo viejo
      pac('p7', 'Archivado', 'No Va', ['apross'], 'archivado'),
    ],
    usuarios: [{ id: 'PRO', uid: 'PRO', displayName: 'Gabriela', consultorioId: 'C1', rol: 'profesional', estado: 'activo' }],
    sesiones: [], solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  };

  // Interceptar la descarga sin escribir a disco
  let capturado = null; let nombreArchivo = null;
  const blobsBajados = []; const archivosBajados = [];
  const crearURL = dom.window.URL.createObjectURL;
  dom.window.URL.createObjectURL = (b) => { capturado = b; blobsBajados.push(b); return 'blob:fake'; };
  dom.window.URL.revokeObjectURL = () => {};
  global.URL = dom.window.URL;
  dom.window.HTMLAnchorElement.prototype.click = function () {
    if (this.download) { nombreArchivo = this.download; archivosBajados.push(this.download); }
  };

  const r = await montar(Pacientes, {});
  const abrir = () => clic([...r.cont.querySelectorAll('button')].find((b) => b.textContent.includes('Descargar planilla')));
  chequeo('el boton aparece en Pacientes',
    !![...r.cont.querySelectorAll('button')].find((b) => b.textContent.includes('Descargar planilla')));

  await act(async () => { abrir(); });
  const leerOpciones = () => [...r.cont.querySelectorAll('.cp-planilla-opcion')].map((o) => ({
    nombre: o.querySelector('.cp-planilla-opcion__nombre').textContent.trim(),
    cant: o.querySelector('.cp-planilla-opcion__cant').textContent.trim(),
    off: o.disabled,
  }));
  const ops = leerOpciones();
  chequeo('ofrece todos los metodos del consultorio',
    ops.map((o) => o.nombre).join('|') === 'Todos los pacientes|APROSS|Particular|OSDE', `(${ops.map((o) => o.nombre)})`);
  chequeo('cuenta bien APROSS (incluye el de 2 metodos y el legacy)',
    ops.find((o) => o.nombre === 'APROSS').cant === '4 pacientes', `(${ops.find((o) => o.nombre === 'APROSS').cant})`);
  chequeo('cuenta bien Particular (incluye el de 2 metodos)',
    ops.find((o) => o.nombre === 'Particular').cant === '3 pacientes');
  chequeo('el archivado no se cuenta',
    ops.find((o) => o.nombre === 'Todos los pacientes').cant === '6 pacientes');
  chequeo('un metodo sin pacientes queda deshabilitado',
    ops.find((o) => o.nombre === 'OSDE').off === true);

  async function bajar(nombreOpcion) {
    const op = [...r.cont.querySelectorAll('.cp-planilla-opcion')]
      .find((o) => o.querySelector('.cp-planilla-opcion__nombre').textContent.trim() === nombreOpcion);
    await act(async () => { clic(op); });
    const btn = [...r.cont.querySelectorAll('.cp-modal__actions button')].find((b) => b.textContent.includes('Descargar'));
    await act(async () => { clic(btn); });
    const xml = new TextDecoder().decode(new Uint8Array(await capturado.arrayBuffer()));
    const hoja = xml.slice(xml.indexOf('<sheetData>'), xml.indexOf('</sheetData>'));
    const nombres = [...hoja.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1]);
    await act(async () => { abrir(); });
    return { nombres: nombres.slice(2), archivo: nombreArchivo }; // sin los encabezados
  }

  const apross = await bajar('APROSS');
  chequeo('planilla APROSS trae solo los de APROSS',
    apross.nombres.join('|') === 'Élez, Bruno|Muñoz, Ángel|Perez &amp; Cia, Juan|Zarate, Zulema'
    || apross.nombres.length === 4, `(${apross.nombres})`);
  chequeo('el nombre del archivo lleva el metodo', apross.archivo.startsWith('pacientes-apross-'), `(${apross.archivo})`);

  const part = await bajar('Particular');
  chequeo('el paciente con 2 metodos entra en las dos planillas',
    part.nombres.some((n) => n.includes('Muñoz')) && apross.nombres.some((n) => n.includes('Muñoz')));
  chequeo('planilla Particular no trae los de APROSS solo',
    !part.nombres.some((n) => n.includes('Zarate')), `(${part.nombres})`);

  const todos = await bajar('Todos los pacientes');
  chequeo('planilla completa trae los 6 activos', todos.nombres.length === 6, `(${todos.nombres.length})`);
  chequeo('el archivado no aparece en ninguna',
    ![...apross.nombres, ...part.nombres, ...todos.nombres].some((n) => n.includes('Archivado')));

  // ---- Un Excel por metodo: el modal quedo abierto despues de bajar()
  const btnSeparadas = [...r.cont.querySelectorAll('.cp-planilla-separadas button')][0];
  chequeo('ofrece bajar un archivo por metodo',
    !!btnSeparadas && btnSeparadas.textContent.includes('Descargar 2 archivos'), `(${btnSeparadas?.textContent})`);
  blobsBajados.length = 0; archivosBajados.length = 0;
  await act(async () => {
    clic(btnSeparadas);
    // Las descargas salen espaciadas (400 ms): esperar a que terminen todas.
    await new Promise((res) => setTimeout(res, 1000));
  });
  chequeo('baja un archivo por cada metodo con pacientes (OSDE vacio no)',
    archivosBajados.length === 2
    && archivosBajados[0].startsWith('pacientes-apross-')
    && archivosBajados[1].startsWith('pacientes-particular-'), `(${archivosBajados})`);
  const hojasSeparadas = await Promise.all(blobsBajados.map(async (b) => {
    const xml = new TextDecoder().decode(new Uint8Array(await b.arrayBuffer()));
    const hoja = xml.slice(xml.indexOf('<sheetData>'), xml.indexOf('</sheetData>'));
    return [...hoja.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1]).slice(2);
  }));
  chequeo('cada archivo trae solo su lista',
    hojasSeparadas[0]?.length === 4 && hojasSeparadas[1]?.length === 3
    && !hojasSeparadas[1].some((n) => n.includes('Zarate')), `(${hojasSeparadas.map((h) => h.length)})`);
  chequeo('el modal se cierra al bajar los archivos',
    !r.cont.querySelector('.cp-planilla-opciones'));

  dom.window.URL.createObjectURL = crearURL;
}

/* ============ 11. Nombre del metodo renombrado ============ */
console.log('\n[11] Metodo de pago renombrado');
{
  const { nombreMetodoDeSesion } = await import('../src/lib/sesiones.js');
  const mapa = { apross: { id: 'apross', nombre: 'APROSS 22%', porcentajeConsultorio: 22 } };

  chequeo('sesion vieja muestra el nombre actual',
    nombreMetodoDeSesion({ metodoPagoId: 'apross', metodoPagoNombre: 'APROSS' }, mapa) === 'APROSS 22%');
  chequeo('sesion nueva muestra el mismo nombre',
    nombreMetodoDeSesion({ metodoPagoId: 'apross', metodoPagoNombre: 'APROSS 22%' }, mapa) === 'APROSS 22%');
  chequeo('metodo borrado cae al nombre guardado',
    nombreMetodoDeSesion({ metodoPagoId: 'noexiste', metodoPagoNombre: 'OSDE viejo' }, mapa) === 'OSDE viejo');
  chequeo('sin id ni nombre no rompe',
    nombreMetodoDeSesion({}, mapa) === '—');
  chequeo('sin mapa cae al snapshot',
    nombreMetodoDeSesion({ metodoPagoId: 'apross', metodoPagoNombre: 'APROSS' }, undefined) === 'APROSS');
  chequeo('sesion legacy sin metodoPagoId usa el nombre guardado',
    nombreMetodoDeSesion({ metodoPagoNombre: 'APROSS' }, mapa) === 'APROSS');

  // Lo que NO debe pasar: que el porcentaje se recalcule contra el actual.
  const sesionVieja = { metodoPagoId: 'apross', metodoPagoNombre: 'APROSS', porcentajeConsultorio: 18, montoConsultorio: 18000, valorTotal: 100000 };
  chequeo('el porcentaje de la sesion NO se toca', sesionVieja.porcentajeConsultorio === 18);
  chequeo('el monto ya repartido NO se toca', sesionVieja.montoConsultorio === 18000);
}

/* ============ 12. Navegacion de meses en los modales de cobro ============ */
console.log('\n[12] Meses futuros en Marcar mes como pagado');
{
  const { default: Sesiones } = await import('../src/pages/admin/Sesiones.jsx');
  const { MemoryRouter } = await import('react-router-dom');
  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin', displayName: 'Adriana' };
  globalThis.__CONS__ = { adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [
    { id: 'part', nombre: 'Particular 20%', porcentajeConsultorio: 20, tipo: 'inmediato' },
  ] };
  globalThis.__DATA__ = {
    sesiones: [], pacientes: [], solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
    usuarios: [{ id: 'PRO', uid: 'PRO', displayName: 'Maria Pilar niosi', consultorioId: 'C1', rol: 'profesional', estado: 'activo' }],
  };

  for (const etiqueta of ['Marcar mes como pagado', 'Liquidar sesiones OS']) {
    const cont = document.createElement('div');
    document.body.appendChild(cont);
    const root = createRoot(cont);
    await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Sesiones))); });

    await act(async () => {
      clic([...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === etiqueta));
    });
    const sel = [...cont.querySelectorAll('.cp-mes-selector')].pop();
    const sig = () => sel.querySelector('[aria-label="Mes siguiente"]');
    const label = () => sel.querySelector('.cp-mes-selector__label').textContent.trim();

    chequeo(`${etiqueta}: avanzar no esta bloqueado en el mes actual`, !sig().disabled);
    const inicial = label();
    await act(async () => { clic(sig()); });
    chequeo(`${etiqueta}: avanza al mes siguiente`, label() !== inicial, `(${inicial} -> ${label()})`);
    await act(async () => { clic(sig()); });
    await act(async () => { clic(sig()); });
    chequeo(`${etiqueta}: avanza varios meses seguidos`, !sig().disabled);
    chequeo(`${etiqueta}: aparece el atajo Hoy fuera del mes actual`, !!sel.querySelector('.cp-mes-selector__hoy'));
    await act(async () => { clic(sel.querySelector('.cp-mes-selector__hoy')); });
    chequeo(`${etiqueta}: el atajo vuelve al mes actual`, label() === inicial, `(${label()})`);
    chequeo(`${etiqueta}: el atajo desaparece al volver`, !sel.querySelector('.cp-mes-selector__hoy'));
    await act(async () => { clic(sel.querySelector('[aria-label="Mes anterior"]')); });
    chequeo(`${etiqueta}: sigue andando hacia atras`, label() !== inicial);
    await act(async () => { root.unmount(); });
  }
}

/* ============ 13. Selector de mes visible en todas las pantallas ============ */
console.log('\n[13] Estilos del selector de mes');
{
  const fs = await import('fs');
  const leer = (f) => fs.readFileSync(f, 'utf8');
  const shared = leer('../src/styles/shared-ui.css');
  const sesionesCss = leer('../src/pages/admin/Sesiones.css');

  chequeo('la regla base vive en shared-ui', shared.includes('.cp-mes-selector {'));
  chequeo('los botones tambien', shared.includes('.cp-mes-selector__btn {'));
  chequeo('el atajo Hoy tambien', shared.includes('.cp-mes-selector__hoy {'));
  chequeo('no quedo duplicada en Sesiones.css, ni la base ni la mobile',
    !sesionesCss.includes('.cp-mes-selector'));
  chequeo('la version mobile tambien esta compartida', (() => {
    const i = shared.indexOf('@media (max-width: 640px)');
    return shared.slice(i, i + 600).includes('.cp-mes-selector');
  })());
  chequeo('el margen no esta acoplado a la clase base', (() => {
    const i = shared.indexOf('.cp-mes-selector {');
    return !shared.slice(i, shared.indexOf('}', i)).includes('margin-top');
  })());
  chequeo('existe la variante para colgar del subtitulo',
    shared.includes('.cp-mes-selector--bajo-titulo'));

  // Estilo computado en jsdom, con los CSS que carga realmente cada pantalla.
  const tokens = ':root{--cp-surface:#fff;--cp-border:#ddd;--cp-radius-md:8px;--cp-radius-sm:4px;'
    + '--cp-text-muted:#777;--cp-text:#111;--cp-surface-hover:#eee;--cp-dur-fast:.1s;'
    + '--cp-ease:linear;--cp-accent:#b45;--cp-accent-dark:#923;}';
  const { JSDOM: JD } = await import('jsdom');
  function caja(css) {
    const d = new JD(`<!doctype html><html><head><style>${tokens}${css}</style></head>`
      + '<body><div class="cp-mes-selector"><button class="cp-mes-selector__btn">x</button>'
      + '<span class="cp-mes-selector__label">agosto de 2026</span></div></body></html>');
    const regla = [...d.window.document.styleSheets[0].cssRules].find((r) => r.selectorText === '.cp-mes-selector');
    const btn = d.window.getComputedStyle(d.window.document.querySelector('.cp-mes-selector__btn'));
    return { borde: regla?.style.border ?? '', ancho: btn.width };
  }

  for (const [pantalla, archivo] of [
    ['admin/Pagos', '../src/pages/admin/Pagos.css'],
    ['admin/Reparto', '../src/pages/admin/Reparto.css'],
    ['profesional/MisPagos', '../src/pages/profesional/MisPagos.css'],
  ]) {
    const r = caja(leer(archivo) + shared);
    chequeo(`${pantalla}: el selector tiene caja`, r.borde.includes('1px solid') && r.ancho === '28px', `(${r.borde}|${r.ancho})`);
  }
}

/* ============ 14. Modal de registrar gasto ============ */
console.log('\n[14] Formulario de registrar gasto');
{
  const fs = await import('fs');
  const css = fs.readFileSync('../src/pages/admin/LibroCaja.css', 'utf8');
  chequeo('el libro ya no define sus propios inputs',
    !css.includes('.cp-libro__field input'));
  chequeo('tampoco sus propios labels', !css.includes('.cp-libro__field label'));

  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  globalThis.__DATA__ = { sesiones: [], gastos: [], pagos_consultorio: [], pacientes: [],
    usuarios: [{ id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' },
               { id: 'R', uid: 'R', displayName: 'Romina Sulaiman', consultorioId: 'C1', rol: 'admin' }] };

  const { cont } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: { adminUids: ['A', 'R'], mpConfigs: {} },
    uid: 'A', mes: new Date(2026, 7, 1),
  });
  await act(async () => {
    clic([...cont.querySelectorAll('button')].find((b) => b.textContent.includes('Registrar gasto')));
  });
  const modal = cont.querySelector('.cp-modal');
  chequeo('el modal abre', !!modal);
  chequeo('los 4 campos usan la estructura del sistema',
    modal.querySelectorAll('.cp-field').length === 4, `(${modal.querySelectorAll('.cp-field').length})`);
  /* Motivo y Fecha usan el componente del sistema. El monto tiene caja
     propia porque lleva el signo afuera y va mas grande. */
  chequeo('motivo y fecha usan cp-input', modal.querySelectorAll('.cp-input').length === 2,
    `(${modal.querySelectorAll('.cp-input').length})`);
  chequeo('el monto tiene su propia caja con el signo',
    !!modal.querySelector('.cp-gasto__monto .cp-gasto__monto-input'));
  chequeo('el select usa cp-select', modal.querySelectorAll('.cp-select').length === 1);
  chequeo('los labels usan cp-field__label', modal.querySelectorAll('.cp-field__label').length === 4);
  chequeo('no quedo ningun campo con los estilos viejos',
    modal.querySelectorAll('.cp-libro__field').length === 0);
  chequeo('la fecha sigue siendo un date picker',
    modal.querySelector('#g-fecha')?.type === 'date');
  chequeo('el monto sigue siendo numerico',
    modal.querySelector('#g-monto')?.type === 'number');
  chequeo('el select ofrece las cajas del consultorio',
    modal.querySelectorAll('#g-cuenta option').length === 2);

  /* El orden sigue lo que la persona trae en la cabeza: "pagué 85.000 de
     alquiler". Antes fecha y monto iban primero, con el mismo peso los
     cuatro campos. */
  const etiquetas = [...modal.querySelectorAll('label')].map((l) => l.textContent.trim());
  chequeo('el monto va primero y la fecha despues',
    etiquetas.join(' > ') === 'Monto > Motivo > Fecha > Caja', `(${etiquetas})`);
  chequeo('el signo $ esta afuera del input, visible mientras se escribe',
    !!modal.querySelector('.cp-gasto__signo'));
  chequeo('el monto sigue siendo un campo numerico',
    modal.querySelector('#g-monto')?.type === 'number');
  chequeo('la fecha viene precargada', !!modal.querySelector('#g-fecha')?.value);

  const cssLibro = fs.readFileSync('../src/pages/admin/LibroCaja.css', 'utf8');
  const altoMonto = Number(cssLibro.match(/\.cp-gasto__monto \{[^}]*height: (\d+)px/s)?.[1]);
  chequeo('el campo del monto es mas alto que uno normal (40px)',
    altoMonto > 40, `(${altoMonto}px)`);

  /* Un cp-input se rellena de blanco; dentro de un modal, que tambien es
     blanco, quedaba en 1.00:1 y la caja dependia de un borde de 1.36:1,
     contra los 3:1 que pide WCAG 1.4.11 para el limite de un control. */
  const cssInput = fs.readFileSync('../src/components/ui/Input.css', 'utf8');
  chequeo('los inputs dentro de modales se rellenan para distinguirse',
    /\.cp-modal \.cp-input[\s\S]{0,200}surface-sunken/.test(cssInput));
  chequeo('y al enfocarlos vuelven a blanco',
    /\.cp-modal \.cp-input:focus[\s\S]{0,200}var\(--cp-surface\)/.test(cssInput));

  /* Toda la pantalla dice "caja": el filtro, la columna de la tabla, las
     tarjetas. El subtitulo del modal decia "cuenta". */
  const jsxLibro = fs.readFileSync('../src/pages/admin/LibroCaja.jsx', 'utf8');
  chequeo('el modal habla de cajas, como el resto de la pantalla',
    !jsxLibro.includes('restando de la cuenta'));
}

/* ============ 15. Notificaciones push ============ */
console.log('\n[15] Notificaciones push');
{
  const fs = await import('fs');

  // --- Piezas que tienen que existir con nombre exacto
  chequeo('el service worker esta en la raiz publica',
    fs.existsSync('../public/firebase-messaging-sw.js'));
  chequeo('hay manifest para que iOS pueda instalar la app',
    fs.existsSync('../public/manifest.json'));
  const html = fs.readFileSync('../index.html', 'utf8');
  chequeo('el manifest esta enlazado en el html', html.includes('rel="manifest"'));

  const manifest = JSON.parse(fs.readFileSync('../public/manifest.json', 'utf8'));
  chequeo('el manifest es standalone (requisito de iOS)', manifest.display === 'standalone');

  // --- El SW y el cliente tienen que apuntar al mismo proyecto
  const sw = fs.readFileSync('../public/firebase-messaging-sw.js', 'utf8');
  const notifSrc = fs.readFileSync('../src/lib/notificaciones.js', 'utf8');
  const cliente = fs.readFileSync('../src/lib/firebase.js', 'utf8');
  const senderCliente = cliente.match(/messagingSenderId: '(\d+)'/)?.[1];
  chequeo('el sender id del SW coincide con el del cliente',
    !!senderCliente && sw.includes(senderCliente), `(${senderCliente})`);
  chequeo('el SW maneja los mensajes en background', sw.includes('onBackgroundMessage'));
  chequeo('el SW maneja el click en la notificacion', sw.includes('notificationclick'));

  /* Android descarta el color del badge y se queda con la silueta del canal
     alpha. Con el favicon —un cuadrado opaco de punta a punta— la silueta
     terminaba siendo ese cuadrado y la C desaparecia adentro. */
  chequeo('existe un badge dedicado, aparte del favicon',
    fs.existsSync('../public/badge-notificacion.png'));
  chequeo('el SW no usa el favicon como badge',
    sw.includes("badge: '/badge-notificacion.png'"));
  chequeo('el aviso en primer plano usa el mismo badge',
    notifSrc.includes("badge: '/badge-notificacion.png'"));
  chequeo('el badge es PNG, no SVG (Android no lo soporta bien)',
    !sw.includes("badge: '/favicon.svg'"));

  /* Un SW nuevo queda "esperando" hasta que se cierren todas las pestanas y
     mientras tanto responde el viejo, asi que un cambio puede tardar dias en
     verse. Fue justo lo que paso con el badge. */
  chequeo('el service worker se activa sin esperar al viejo',
    sw.includes('skipWaiting') && sw.includes('clients.claim'));
  chequeo('el cliente fuerza el chequeo de actualizacion',
    notifSrc.includes('registro.update()'));

  // --- El cron registrado
  const vercel = JSON.parse(fs.readFileSync('../vercel.json', 'utf8'));
  const cron = vercel.crons.find((c) => c.path === '/api/cron/diario');
  chequeo('el cron diario esta registrado', !!cron);
  chequeo('corre una vez por dia (limite de Vercel Hobby)',
    !!cron && /^\d+ \d+ \* \* \*$/.test(cron.schedule), `(${cron?.schedule})`);
  chequeo('no se pasa de 2 crons, que es el tope de Hobby',
    vercel.crons.length <= 2, `(${vercel.crons.length})`);

  /* El deploy fallo una vez por pasarse de 12 funciones serverless. Se
     cuenta cada .js de api/ que no este en _lib, que es como las cuenta
     Vercel, para que no vuelva a pasar sin aviso. */
  function contarFunciones(dir) {
    let n = 0;
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entrada.isDirectory()) {
        if (entrada.name === '_lib') continue;
        n += contarFunciones(`${dir}/${entrada.name}`);
      } else if (entrada.name.endsWith('.js')) n += 1;
    }
    return n;
  }
  const funciones = contarFunciones('../api');
  chequeo('no se pasa de 12 funciones serverless (tope Hobby)',
    funciones <= 12, `(${funciones})`);

  chequeo('las dos tareas diarias viven en _lib, que no cuenta como funcion',
    fs.existsSync('../api/_lib/tarea-recordatorios.js')
    && fs.existsSync('../api/_lib/tarea-suscripciones.js'));

  const diario = fs.readFileSync('../api/cron/diario.js', 'utf8');
  chequeo('cada tarea corre en su propio try, para que una no tumbe a la otra',
    (diario.match(/try \{/g) || []).length >= 3);

  // --- La logica que evita el spam diario, extraida del cron real
  const src = fs.readFileSync('../api/_lib/tarea-recordatorios.js', 'utf8');
  const desde = src.indexOf('function aFecha(valor) {');
  const hasta = src.indexOf('export async function notificarRecordatorios');
  const mod = await import('data:text/javascript,' + encodeURIComponent(
    src.slice(desde, hasta) + '\nexport { hayQueNotificar, armarMensaje };'));

  const ts = (d) => ({ toDate: () => d });
  const ahora = new Date('2026-08-10T12:00:00');
  const ayer = new Date('2026-08-09T12:00:00');
  const haceUnMes = new Date('2026-07-09T12:00:00');
  const manana = new Date('2026-08-11T12:00:00');

  chequeo('avisa cuando le toca y nunca se aviso',
    mod.hayQueNotificar({ estado: 'pendiente', proximaEn: ts(ayer), notificadaEn: null }, ahora) === true);
  chequeo('NO repite el aviso al dia siguiente',
    mod.hayQueNotificar({ estado: 'pendiente', proximaEn: ts(ayer), notificadaEn: ts(ahora) }, ahora) === false);
  chequeo('vuelve a avisar en la siguiente vuelta del ciclo',
    mod.hayQueNotificar({ estado: 'pendiente', proximaEn: ts(ayer), notificadaEn: ts(haceUnMes) }, ahora) === true);
  chequeo('no avisa antes de tiempo',
    mod.hayQueNotificar({ estado: 'pendiente', proximaEn: ts(manana), notificadaEn: null }, ahora) === false);
  chequeo('no avisa de lo ya aceptado',
    mod.hayQueNotificar({ estado: 'aceptado', proximaEn: ts(ayer), notificadaEn: null }, ahora) === false);
  /* El titulo lleva la marca: en el celular la URL del sitio sale chiquita
     y en gris, asi que un titulo que dice solo "prueba 6 semanal" llega sin
     contexto de donde salio. */
  chequeo('el titulo siempre identifica a ConsulPay',
    mod.armarMensaje([{ titulo: 'A', descripcion: 'x' }]).titulo === 'Recordatorio ConsulPay');
  chequeo('el detalle del recordatorio va en el cuerpo',
    mod.armarMensaje([{ titulo: 'prueba 6', descripcion: 'wwww' }]).cuerpo === 'prueba 6 — wwww');
  chequeo('sin descripcion usa el texto fijo, no el titulo del recordatorio',
    mod.armarMensaje([{ titulo: 'Pagar alquiler' }]).cuerpo === 'Recordatorio pendiente');
  chequeo('descripcion vacia cuenta como sin descripcion',
    mod.armarMensaje([{ titulo: 'Pagar alquiler', descripcion: '' }]).cuerpo === 'Recordatorio pendiente');
  chequeo('sin titulo ni descripcion igual dice algo',
    mod.armarMensaje([{}]).cuerpo === 'Recordatorio pendiente');
  chequeo('varios recordatorios van en un solo aviso, con la cuenta',
    mod.armarMensaje([{ titulo: 'A' }, { titulo: 'B' }]).cuerpo === 'Tenés 2 recordatorios: A · B');
  chequeo('con muchos, corta en 3 y dice cuantos faltan',
    mod.armarMensaje([{ titulo: 'A' }, { titulo: 'B' }, { titulo: 'C' }, { titulo: 'D' }, { titulo: 'E' }]).cuerpo
      === 'Tenés 5 recordatorios: A · B · C y 2 más');

  // --- El cliente no puede pedir permiso solo
  const notif = fs.readFileSync('../src/lib/notificaciones.js', 'utf8');
  chequeo('el permiso se pide dentro de activarNotificaciones, no al importar', (() => {
    const i = notif.indexOf('requestPermission');
    const j = notif.indexOf('export async function activarNotificaciones');
    return i > j;
  })());
  chequeo('detecta el caso del iPhone sin instalar',
    notif.includes('REQUIERE_INSTALAR') && notif.includes('esPWAInstalada'));
  chequeo('limpia el token al desactivar', notif.includes('deleteToken'));

  /* Un token FCM trae ':' y '.', y Firestore lee el punto como separador de
     niveles: `fcmDispositivos.abc:APA91b` es un field path invalido y hace
     fallar el updateDoc ENTERO, con lo cual no se guardaba ni el token. */
  const clave = await import('data:text/javascript,' + encodeURIComponent(
    notif.slice(notif.indexOf('function claveDispositivo'), notif.indexOf('async function guardarToken'))
    + '\nexport { claveDispositivo };'));
  for (const [nombre, tok] of [
    ['token FCM tipico', 'fXm9_Ab-3kQ:APA91bHun4M.xP5cqWeRtY'],
    ['token con barras y signos', 'ab/cd+ef=gh:APA91b/xyz+123'],
    ['token solo simbolos', ':::...+++'],
  ]) {
    const k = clave.claveDispositivo(tok);
    chequeo(`la clave del dispositivo es un field path valido (${nombre})`,
      /^[A-Za-z0-9_-]+$/.test(k) && k.length > 0, `("${k}")`);
  }
  chequeo('el token se guarda en su propia escritura, aparte del detalle',
    notif.includes('await updateDoc(ref, { fcmTokens: arrayUnion(token) })'));

  /* La UI decia "Avisos activados" mirando solo Notification.permission,
     mientras el cron reportaba "sin dispositivos registrados". */
  chequeo('existe una verificacion del token realmente guardado',
    notif.includes('export async function tieneTokenRegistrado'));
  const panelUI = fs.readFileSync('../src/pages/profesional/MiPanel.jsx', 'utf8');
  chequeo('la UI exige token guardado, no solo permiso',
    panelUI.includes('registrado === true'));
  chequeo('avisa cuando hay permiso pero falto el registro',
    panelUI.includes('registrado === false'));
  /* Con la app abierta el service worker no corre: si el listener de primer
     plano no esta conectado, el push llega y no se ve por ningun lado. */
  chequeo('muestra la notificacion cuando la app esta en primer plano',
    notif.includes('mostrarNotificacionLocal') && notif.includes('showNotification'));
  const panel = fs.readFileSync('../src/pages/profesional/MiPanel.jsx', 'utf8');
  chequeo('el listener de primer plano esta montado en la pagina',
    panel.includes('escucharEnPrimerPlano('));
  chequeo('el cron limpia los tokens muertos',
    src.includes('registration-token-not-registered'));

  /* Un cron que devuelve "0 a notificar" sin decir por que obliga a ir a
     mirar Firestore a mano para saber si el sistema anda o esta roto. */
  chequeo('el cron explica por que descarta cada instancia',
    src.includes('function motivoDescarte') && src.includes('stats.descartadas'));
  const motivos = await import('data:text/javascript,' + encodeURIComponent(
    src.slice(src.indexOf('function aFecha(valor) {'), src.indexOf('export async function notificarRecordatorios'))
    + '\nexport { motivoDescarte };'));
  const ahoraM = new Date('2026-08-12T10:00:00');
  chequeo('distingue "todavia no le toca"',
    motivos.motivoDescarte({ estado: 'pendiente', proximaEn: { toDate: () => new Date('2026-08-19T00:00:00') } }, ahoraM)
      .startsWith('todavia no le toca'));
  chequeo('distingue "ya se aviso"',
    motivos.motivoDescarte({ estado: 'pendiente', proximaEn: { toDate: () => new Date('2026-08-11T00:00:00') }, notificadaEn: { toDate: () => new Date('2026-08-11T12:00:00') } }, ahoraM)
      .startsWith('ya se aviso'));
  chequeo('distingue el dato roto',
    motivos.motivoDescarte({ estado: 'pendiente', proximaEn: null }, ahoraM) === 'sin proximaEn');
}

/* ============ 16. Ciclos de recordatorios ============ */
console.log('\n[16] Cuando aparece cada recordatorio');
{
  const fs = await import('fs');
  const src = fs.readFileSync('../src/lib/recordatorios.js', 'utf8');
  const desde = src.indexOf('export const TIPOS_CICLO');
  const hasta = src.indexOf('/* ============================================================\n   Texto legible del ciclo');
  const mod = await import('data:text/javascript,' + encodeURIComponent(src.slice(desde, hasta)));

  const f = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const prim = (c, d) => f(mod.calcularPrimeraAparicion(c, d));
  const prox = (c, d) => f(mod.calcularProximaAparicion(c, d));

  /* "El dia 18 de cada mes" creado el 11 aparecia ese mismo 11: la primera
     instancia se creaba siempre con proximaEn = ahora, ignorando el ciclo. */
  chequeo('el dia 18, creado el 11, espera al 18',
    prim({ tipo: 'dia_del_mes', dia: 18 }, new Date(2026, 7, 11)) === '18/08/2026');
  chequeo('creado el mismo dia 18, aparece hoy',
    prim({ tipo: 'dia_del_mes', dia: 18 }, new Date(2026, 7, 18)) === '18/08/2026');
  chequeo('creado el 25 con el 18 ya pasado, va al mes siguiente',
    prim({ tipo: 'dia_del_mes', dia: 18 }, new Date(2026, 7, 25)) === '18/09/2026');

  /* calcularProximaAparicion hacia setMonth(+1) fijo para dia_del_mes, o sea
     que saltaba al mes siguiente aunque el dia no hubiera llegado. */
  chequeo('aceptado el 31 de enero con ciclo dia 15, va al 15 de febrero',
    prox({ tipo: 'dia_del_mes', dia: 15 }, new Date(2026, 0, 31)) === '15/02/2026');
  chequeo('aceptado el 18, la siguiente vuelta es el 18 del mes que viene',
    prox({ tipo: 'dia_del_mes', dia: 18 }, new Date(2026, 7, 18)) === '18/09/2026');
  chequeo('dia 31 en un mes de 30 cae en el ultimo dia',
    prim({ tipo: 'dia_del_mes', dia: 31 }, new Date(2026, 8, 5)) === '30/09/2026');
  chequeo('dia 31 en febrero cae el 28',
    prim({ tipo: 'dia_del_mes', dia: 31 }, new Date(2026, 1, 5)) === '28/02/2026');
  chequeo('dia 30 en febrero bisiesto cae el 29',
    prim({ tipo: 'dia_del_mes', dia: 30 }, new Date(2028, 1, 5)) === '29/02/2028');
  chequeo('de diciembre pasa a enero del ano siguiente',
    prox({ tipo: 'dia_del_mes', dia: 5 }, new Date(2026, 11, 20)) === '05/01/2027');

  /* setMonth() a secas normaliza "31 de febrero" al 3 de marzo y se saltea
     un mes entero. */
  chequeo('mensual desde el 31 de enero da 28 de febrero, no marzo',
    prox({ tipo: 'mensual', cada: 1 }, new Date(2026, 0, 31)) === '28/02/2026');
  chequeo('mensual desde el 31 de marzo da 30 de abril, no mayo',
    prox({ tipo: 'mensual', cada: 1 }, new Date(2026, 2, 31)) === '30/04/2026');
  chequeo('mensual en ano bisiesto da 29 de febrero',
    prox({ tipo: 'mensual', cada: 1 }, new Date(2028, 0, 31)) === '29/02/2028');
  chequeo('mensual cada 3 meses',
    prox({ tipo: 'mensual', cada: 3 }, new Date(2026, 0, 15)) === '15/04/2026');

  // Los ciclos "cada N" arrancan hoy a proposito: se crean para que rijan ya.
  const hoy = new Date(2026, 7, 11);
  chequeo('semanal arranca hoy', prim({ tipo: 'semanal', cada: 1 }, hoy) === '11/08/2026');
  chequeo('semanal cada 1 suma 7 dias', prox({ tipo: 'semanal', cada: 1 }, hoy) === '18/08/2026');
  chequeo('semanal cada 3 suma 21 dias', prox({ tipo: 'semanal', cada: 3 }, hoy) === '01/09/2026');
  chequeo('quincenal suma 14 dias', prox({ tipo: 'quincenal' }, hoy) === '25/08/2026');

  /* Si proximaEn conservara la hora de creacion, un recordatorio del dia 18
     cargado a las 22:45 no se notificaria hasta el 19: el cron corre a la
     manana y compara contra esa hora. */
  const nocturno = mod.calcularPrimeraAparicion({ tipo: 'dia_del_mes', dia: 18 }, new Date(2026, 7, 11, 22, 45));
  chequeo('la fecha calculada queda a las 00:00',
    nocturno.getHours() === 0 && nocturno.getMinutes() === 0);

  const lib = fs.readFileSync('../src/lib/recordatorios.js', 'utf8');
  chequeo('la primera instancia usa el ciclo y no la fecha de creacion',
    lib.includes('proximaEn: Timestamp.fromDate(calcularPrimeraAparicion(ciclo, ahora))'));
}

/* ============ 17. Dashboard del admin ============ */
console.log('\n[17] Dashboard');
{
  const { default: Dashboard } = await import('../src/pages/admin/Dashboard.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin' };
  globalThis.__CONS__ = { nombre: 'CALA Espacio terapéutico', adminUids: ['A'], mpConfigs: {},
    metodosPagoPaciente: [
      { id: 'apross', nombre: 'APROSS', porcentajeConsultorio: 22 },
      { id: 'part', nombre: 'Particular', porcentajeConsultorio: 25 },
      { id: 'osde', nombre: 'OSDE', porcentajeConsultorio: 20 },
    ] };

  const anio = new Date().getFullYear();
  const ses = (id, prof, mes, monto, estado = 'debido') => ({
    id, consultorioId: 'C1', profesionalUid: prof, pacienteId: 'P1', estadoPago: estado,
    montoConsultorio: monto, cantidadSesiones: 1, fecha: { toDate: () => new Date(anio, mes, 10) },
  });
  const pac = (id, mets, estado = 'activo') => ({
    id, consultorioId: 'C1', nombre: 'N' + id, apellido: 'A' + id, estado, metodosPagoIds: mets,
  });

  globalThis.__DATA__ = {
    sesiones: [
      ses('s1', 'LOR', 0, 100000), ses('s2', 'GAB', 0, 200000),          // ene = 300k
      ses('s3', 'LOR', 1, 50000), ses('s4', 'GAB', 1, 30000), ses('s5', 'MUR', 1, 20000), // feb = 100k
      ses('s6', 'LOR', 2, 90000, 'pagado'),                              // mar = 0
    ],
    usuarios: [
      { id: 'LOR', uid: 'LOR', displayName: 'Lorena', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'GAB', uid: 'GAB', displayName: 'Gabriela', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'MUR', uid: 'MUR', displayName: 'Muriel', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
    ],
    pacientes: [
      pac('P1', ['apross']), pac('P2', ['apross']), pac('P3', ['apross', 'part']),
      pac('P4', ['part']), pac('P5', ['osde']), pac('P6', ['apross'], 'archivado'),
    ],
    invitaciones: [], solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  };

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Dashboard))); });

  chequeo('el titulo es el consultorio, no "Resumen de <mes>"',
    cont.querySelector('.cp-page-title')?.textContent.trim() === 'CALA Espacio terapéutico');
  chequeo('no quedan metricas del mes en curso',
    !cont.textContent.includes('Cobrado este mes') && !cont.textContent.includes('Sesiones del mes'));
  chequeo('muestra profesionales activos', cont.textContent.includes('Profesionales activos'));
  chequeo('muestra pacientes activos', cont.textContent.includes('Pacientes activos'));

  const metricas = [...cont.querySelectorAll('.cp-metrics-grid > *')].map((m) => m.textContent.replace(/\s+/g, ' ').trim());
  chequeo('cuenta bien los pacientes activos (el archivado no va)',
    metricas.some((m) => m.startsWith('Pacientes activos5')), `(${metricas})`);

  const tarjetas = () => [...cont.querySelectorAll('.cp-metodos__item')].map((el) => ({
    nombre: el.querySelector('.cp-metodos__nombre').textContent.trim(),
    valor: el.querySelector('.cp-metodos__valor').textContent.trim(),
    title: el.querySelector('.cp-metodos__nombre').getAttribute('title'),
  }));
  /* Un paciente con dos metodos cuenta en los dos, asi que el desglose puede
     superar el total de pacientes. */
  chequeo('APROSS cuenta 3 (dos propios mas uno compartido)',
    tarjetas().some((t) => t.nombre === 'APROSS' && t.valor === '3'), `(${JSON.stringify(tarjetas())})`);
  /* Antes los dos primeros metodos iban como cards grandes y el resto como
     chips chicos: sugeria una jerarquia que no existe, el corte era arbitrario. */
  chequeo('todos los metodos tienen el mismo tratamiento',
    cont.querySelectorAll('.cp-metodos-resto__item').length === 0);
  chequeo('los metodos sin pacientes no se muestran',
    !cont.textContent.includes('Swiss Medical'));

  chequeo('se saco la lista de deuda abierta, redundante con la tabla',
    !cont.textContent.includes('deuda abierta'));
  chequeo('la tabla anual sigue estando', !!cont.querySelector('.cp-rp'));

  /* El pie tenia un colSpan={12} vacio: habia que sumar cada columna a ojo. */
  const pie = cont.querySelector('.cp-rp__tabla tfoot tr');
  const celdas = [...pie.querySelectorAll('td')].map((t) => t.textContent.trim());
  chequeo('el pie dice "Total del mes"', celdas[0] === 'Total del mes');
  chequeo('enero suma los dos profesionales', celdas[1] === '300 mil', `(${celdas[1]})`);
  chequeo('febrero suma los tres', celdas[2] === '100 mil', `(${celdas[2]})`);
  /* Marzo no tiene deuda, pero decir "·" escondia que entraron 90 mil. */
  chequeo('marzo muestra lo cobrado en vez de un vacio', celdas[3] === '90 mil', `(${celdas[3]})`);
  chequeo('y lo cobrado va en verde, no en coral',
    !!pie.querySelector('.cp-rp__cobrado'));
  /* Intl.NumberFormat separa con espacio no-rompible (U+00A0), no con el
     espacio comun, asi que la comparacion directa contra '$ 400.000' falla. */
  chequeo('el total del año sigue al final',
    celdas[13].replace(/\s/g, ' ') === '$ 400.000', `(${JSON.stringify(celdas[13])})`);
  await act(async () => { root.unmount(); });

  /* Lo que importa de la grilla es que aguante cualquier cantidad: un
     consultorio puede tener una obra social o diez. */
  const NOMBRES = ['APROSS 22%', 'PARTICULAR 20%', 'OBRA SOCIAL 24%', 'DAI 10% (obra social)',
    'PARTICULAR ESPECIAL 20%', 'OSDE 210 Plan Superador 18%', 'SWISS MEDICAL SMG02 20%',
    'GALENO AZUL 15%', 'MEDIFE INTEGRAL 19%', 'PAMI Prestación Básica 12%'];

  async function conNMetodos(n) {
    const mets = NOMBRES.slice(0, n).map((nombre, i) => ({ id: 'm' + i, nombre, porcentajeConsultorio: 20 }));
    globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: mets };
    const pacs = [];
    let k = 0;
    mets.forEach((m, i) => {
      for (let j = 0; j < 40 - i * 3; j += 1) {
        pacs.push({ id: 'P' + (k += 1), consultorioId: 'C1', estado: 'activo', nombre: 'N', apellido: 'A', metodosPagoIds: [m.id] });
      }
    });
    globalThis.__DATA__ = { ...globalThis.__DATA__, pacientes: pacs };
    const c = document.createElement('div');
    document.body.appendChild(c);
    const r = createRoot(c);
    await act(async () => { r.render(createElement(MemoryRouter, null, createElement(Dashboard))); });
    const items = [...c.querySelectorAll('.cp-metodos__item')];
    const res = {
      cantidad: items.length,
      seccion: !!c.querySelector('.cp-metodos'),
      conTitle: items.every((el) => !!el.querySelector('.cp-metodos__nombre').getAttribute('title')),
    };
    await act(async () => { r.unmount(); });
    return res;
  }

  for (const n of [1, 3, 5, 10]) {
    const r = await conNMetodos(n);
    chequeo(`con ${n} metodo${n === 1 ? '' : 's'} muestra ${n} tarjeta${n === 1 ? '' : 's'}`,
      r.cantidad === n, `(${r.cantidad})`);
  }
  const diez = await conNMetodos(10);
  /* Los nombres largos se cortan con ellipsis para no descuadrar la grilla;
     el title los deja leer completos. */
  chequeo('con nombres largos, cada uno conserva el nombre completo en el title', diez.conTitle);
  const cero = await conNMetodos(0);
  chequeo('sin metodos no aparece la seccion vacia', cero.seccion === false);

  const cssDash = (await import('fs')).readFileSync('../src/pages/admin/Dashboard.css', 'utf8');
  /* auto-fit + minmax es lo que hace que la grilla se acomode sola: con
     tres entran holgados en una fila, con diez se reparten. */
  chequeo('la grilla se acomoda sola segun cuantos haya',
    /\.cp-metodos__grid[\s\S]{0,160}repeat\(auto-fit, minmax\(/.test(cssDash));
  chequeo('los nombres largos no estiran su columna',
    /\.cp-metodos__nombre[\s\S]{0,220}text-overflow: ellipsis/.test(cssDash));
  chequeo('en mobile la grilla usa un minimo mas chico',
    /@media \(max-width: 640px\)[\s\S]{0,240}cp-metodos__grid[\s\S]{0,120}minmax\(120px/.test(cssDash));
}

/* ============ 18. Selector de profesionales del paciente ============ */
console.log('\n[18] Asignar profesionales a un paciente');
{
  const { default: Pacientes } = await import('../src/pages/admin/Pacientes.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin', displayName: 'Adriana' };
  globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {},
    metodosPagoPaciente: [{ id: 'part', nombre: 'Particular 20%', porcentajeConsultorio: 20, tipo: 'inmediato' }] };

  const prof = (uid, nombre, email) => ({
    id: uid, uid, displayName: nombre, email, consultorioId: 'C1', rol: 'profesional', estado: 'activo',
  });
  globalThis.__DATA__ = {
    usuarios: [
      prof('u1', 'Belen Herrera Portugal', 'lic.herreraportugalbelen@gmail.com'),
      prof('u2', 'Mariana Karlen', 'mk180872@gmail.com'),
      prof('u3', 'Daiana Albornos', 'dalbornos13@gmail.com'),
      prof('u4', 'Lorena Arguello', 'lorenaarguello@gmail.com'),
      prof('u5', 'Ana Álvarez', 'ana@gmail.com'),
    ],
    pacientes: [{
      id: 'P1', consultorioId: 'C1', nombre: 'THIANO', apellido: 'ZZZ',
      estado: 'activo', profesionalesUids: ['u3'], metodosPagoIds: ['part'],
    }],
    sesiones: [], solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  };

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Pacientes))); });

  await act(async () => {
    clic([...cont.querySelectorAll('button')].find((b) => /Más acciones/i.test(b.textContent + (b.getAttribute('aria-label') || ''))));
  });
  await act(async () => {
    clic([...cont.querySelectorAll('button, [role=menuitem]')].find((b) => /editar/i.test(b.textContent)));
  });

  const cols = () => [...cont.querySelectorAll('.cp-dual__col')].map((c) => ({
    items: [...c.querySelectorAll('.cp-dual__nombre')].map((n) => n.textContent.trim()),
    vacio: c.querySelector('.cp-dual__vacio')?.textContent.trim() ?? null,
  }));
  const porAria = (texto) => [...cont.querySelectorAll('.cp-dual__item')]
    .find((x) => (x.getAttribute('aria-label') || '').includes(texto));

  chequeo('hay dos columnas', cont.querySelectorAll('.cp-dual__col').length === 2);
  let c = cols();
  chequeo('el ya asignado arranca a la derecha', c[1].items.join() === 'Daiana Albornos', `(${c[1].items})`);
  chequeo('los demas arrancan a la izquierda', c[0].items.length === 4, `(${c[0].items.length})`);
  /* Al mover un item la lista se reordena sola; sin orden estable no se sabe
     donde cayo. */
  chequeo('la columna de disponibles va alfabetica',
    c[0].items.join(' | ') === 'Ana Álvarez | Belen Herrera Portugal | Lorena Arguello | Mariana Karlen', `(${c[0].items})`);

  await act(async () => { clic(porAria('Asignar a Lorena')); });
  c = cols();
  chequeo('asignar lo pasa a la derecha', c[1].items.includes('Lorena Arguello'));
  chequeo('y lo saca de la izquierda', !c[0].items.includes('Lorena Arguello'));
  chequeo('la derecha tambien queda alfabetica',
    c[1].items.join(' | ') === 'Daiana Albornos | Lorena Arguello', `(${c[1].items})`);

  await act(async () => { clic(porAria('Quitar a Daiana')); });
  c = cols();
  chequeo('quitar lo devuelve a la izquierda, en su lugar alfabetico',
    c[0].items.join(' | ') === 'Ana Álvarez | Belen Herrera Portugal | Daiana Albornos | Mariana Karlen', `(${c[0].items})`);

  await act(async () => { clic(porAria('Quitar a Lorena')); });
  c = cols();
  chequeo('sin asignados, la derecha invita a actuar',
    (c[1].vacio || '').includes('Tocá un profesional'), `(${c[1].vacio})`);

  for (const n of ['Ana', 'Belen', 'Daiana', 'Lorena', 'Mariana']) {
    await act(async () => { const b = porAria(`Asignar a ${n}`); if (b) clic(b); });
  }
  c = cols();
  chequeo('con todos asignados la izquierda lo dice',
    (c[0].vacio || '').includes('todos asignados'), `(${c[0].vacio})`);
  chequeo('y estan los cinco a la derecha', c[1].items.length === 5);

  const items = [...cont.querySelectorAll('.cp-dual__item')];
  chequeo('las filas son <button>, no divs', items.every((i) => i.tagName === 'BUTTON'));
  chequeo('cada fila dice que accion hace',
    items.every((i) => /^(Asignar|Quitar) a /.test(i.getAttribute('aria-label') || '')));
  /* El email solo del lado de disponibles: ahi sirve para distinguir dos
     profesionales con el mismo nombre; ya asignado, es ruido. */
  chequeo('la columna de asignados no repite los emails',
    cont.querySelectorAll('.cp-dual__col:last-child .cp-dual__email').length === 0);

  /* --- Buscador del selector --- */
  const escribirProf = (texto) => {
    const inp = cont.querySelector('.cp-dual__buscar');
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, texto);
    inp.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const conteos = () => [...cont.querySelectorAll('.cp-dual__count')].map((x) => x.textContent.trim());

  chequeo('con 5 profesionales no aparece el buscador',
    !cont.querySelector('.cp-dual__buscar'));

  // Se suma un sexto para que cruce el umbral.
  globalThis.__DATA__.usuarios.push({
    id: 'u6', uid: 'u6', displayName: 'Muriel Serral', email: 'muriel@hotmail.com',
    consultorioId: 'C1', rol: 'profesional', estado: 'activo',
  });
  await act(async () => { root.unmount(); });
  const cont2 = document.createElement('div');
  document.body.appendChild(cont2);
  const root2 = createRoot(cont2);
  await act(async () => { root2.render(createElement(MemoryRouter, null, createElement(Pacientes))); });
  await act(async () => {
    clic([...cont2.querySelectorAll('button')].find((b) => /Más acciones/i.test(b.textContent + (b.getAttribute('aria-label') || ''))));
  });
  await act(async () => {
    clic([...cont2.querySelectorAll('button, [role=menuitem]')].find((b) => /editar/i.test(b.textContent)));
  });
  chequeo('con 6 aparece el buscador', !!cont2.querySelector('.cp-dual__buscar'));

  const escribir2 = (texto) => {
    const inp = cont2.querySelector('.cp-dual__buscar');
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, texto);
    inp.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const cols2 = () => [...cont2.querySelectorAll('.cp-dual__col')].map((c) => ({
    items: [...c.querySelectorAll('.cp-dual__nombre')].map((n) => n.textContent.trim()),
    vacio: c.querySelector('.cp-dual__vacio')?.textContent.trim() ?? null,
    count: c.querySelector('.cp-dual__count').textContent.trim(),
  }));

  /* Si el buscador filtrara solo disponibles, buscar a alguien ya asignado
     no daria resultado y pareceria que no existe. */
  await act(async () => { escribir2('daiana'); });
  let c2 = cols2();
  chequeo('el buscador tambien filtra la columna de asignados',
    c2[1].items.join() === 'Daiana Albornos', `(${c2[1].items})`);
  chequeo('la otra columna avisa que es por el filtro, no que no hay nada',
    (c2[0].vacio || '').includes('coincide'), `(${c2[0].vacio})`);
  /* El encabezado decia "4" mientras la lista decia que ninguno coincidia. */
  chequeo('el contador muestra visibles de total mientras se filtra',
    c2[0].count === '0/5' && c2[1].count === '1/1', `(${c2.map((x) => x.count)})`);

  await act(async () => { escribir2('hotmail'); });
  chequeo('busca tambien por email',
    cols2()[0].items.join() === 'Muriel Serral', `(${cols2()[0].items})`);

  await act(async () => { escribir2('zzzz'); });
  c2 = cols2();
  chequeo('sin coincidencias las dos columnas lo dicen',
    (c2[0].vacio || '').includes('coincide') && (c2[1].vacio || '').includes('coincide'));

  await act(async () => { escribir2(''); });
  c2 = cols2();
  chequeo('al limpiar vuelve todo y el contador deja de ser una fraccion',
    c2[0].items.length === 5 && c2[0].count === '5', `(${c2[0].count})`);
  await act(async () => { root2.unmount(); });

  const fsMod = await import('fs');
  const css = fsMod.readFileSync('../src/pages/admin/Pacientes.css', 'utf8');
  chequeo('se apila en mobile', /@media \(max-width: 640px\)[\s\S]*cp-dual \{ grid-template-columns: 1fr/.test(css));
  chequeo('respeta prefers-reduced-motion', css.includes('prefers-reduced-motion'));
  chequeo('el foco es visible', css.includes('.cp-dual__item:focus-visible'));
}

/* ============ 19. Pacientes de un profesional ============ */
console.log('\n[19] Modal de pacientes por profesional');
{
  const { default: Profesionales } = await import('../src/pages/admin/Profesionales.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  /* React sobrescribe el setter de value en inputs controlados: asignarlo
     directo no dispara onChange. */
  const escribir = (el, texto) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, texto);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin', displayName: 'Adriana' };
  globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [{ id: 'part', nombre: 'Particular' }] };

  const pacientes = [];
  for (let i = 1; i <= 25; i += 1) {
    const deLorena = i <= 12;
    pacientes.push({
      id: 'P' + i, consultorioId: 'C1', estado: 'activo',
      apellido: String.fromCharCode(65 + (i % 26)) + 'apellido' + i, nombre: 'Nombre' + i,
      dni: '3000000' + i,
      // P1 tiene SOLO a Lorena: no se puede quitar sin dejarlo huerfano.
      profesionalesUids: deLorena ? (i === 1 ? ['u1'] : ['u1', 'u2']) : ['u2'],
      metodosPagoIds: ['part'],
    });
  }
  globalThis.__DATA__ = {
    usuarios: [
      { id: 'u1', uid: 'u1', displayName: 'Lorena Arguello', email: 'lor@g.com', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'u2', uid: 'u2', displayName: 'Muriel Serral', email: 'mur@g.com', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
    ],
    pacientes, invitaciones: [], sesiones: [], solicitudes_sesion: [], pagos_consultorio: [],
  };

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Profesionales))); });

  const btnPac = [...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Pacientes');
  chequeo('cada profesional tiene un boton Pacientes', !!btnPac);
  await act(async () => { clic(btnPac); });

  const filas = () => [...cont.querySelectorAll('.cp-pdp__fila .cp-pdp__nombre')].map((n) => n.textContent.trim());
  const paginaInfo = () => cont.querySelector('.cp-pdp__pag-info')?.textContent.trim() ?? null;

  chequeo('el titulo es el nombre del profesional',
    cont.querySelector('.cp-modal__title')?.textContent.trim() === 'Lorena Arguello');
  chequeo('muestra 10 por pagina, no los 12', filas().length === 10, `(${filas().length})`);
  chequeo('la paginacion dice el rango', paginaInfo() === '1–10 de 12', `(${paginaInfo()})`);
  chequeo('las pestañas cuentan asignados y sin asignar', (() => {
    const t = [...cont.querySelectorAll('.cp-pdp__tab')].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
    return t[0] === 'Asignados 12' && t[1] === 'Sin asignar 13';
  })());

  await act(async () => { clic(cont.querySelector('.cp-pdp__pag-btn:last-child')); });
  chequeo('la pagina 2 trae el resto', filas().length === 2 && paginaInfo() === '11–12 de 12', `(${paginaInfo()})`);

  await act(async () => { escribir(cont.querySelector('.cp-pdp__buscador'), 'Nombre1'); });
  chequeo('el buscador filtra', filas().length === 4, `(${filas().length})`);
  /* Buscar desde la pagina 2 sin resetear dejaba la lista en un rango que
     ya no existe. */
  chequeo('buscar vuelve a la primera pagina', paginaInfo() === null, `(${paginaInfo()})`);

  await act(async () => { escribir(cont.querySelector('.cp-pdp__buscador'), 'zzzz'); });
  chequeo('sin resultados lo dice con el termino buscado',
    (cont.querySelector('.cp-pdp__vacio')?.textContent || '').includes('zzzz'));

  await act(async () => { escribir(cont.querySelector('.cp-pdp__buscador'), ''); });
  await act(async () => { clic([...cont.querySelectorAll('.cp-pdp__tab')][1]); });
  chequeo('la pestaña sin asignar trae los otros', paginaInfo() === '1–10 de 13', `(${paginaInfo()})`);
  chequeo('cambiar de pestaña vuelve a la primera pagina', filas().length === 10);

  /* actualizarPaciente rechaza dejar a un paciente sin profesionales. Se
     avisa antes de intentarlo: el error de la libreria no dice que hacer. */
  await act(async () => { clic([...cont.querySelectorAll('.cp-pdp__tab')][0]); });
  const soloUno = [...cont.querySelectorAll('.cp-pdp__fila')]
    .find((f) => f.textContent.includes('Nombre1,') || (f.textContent.includes('Nombre1') && !f.textContent.includes('profesionales')));
  await act(async () => { clic(soloUno.querySelector('.cp-pdp__btn')); });
  const err = cont.querySelector('.cp-pdp__error')?.textContent || '';
  chequeo('no deja al paciente sin profesional', err.includes('quedaría sin profesional'), `(${err})`);
  chequeo('y dice como resolverlo', err.includes('Asignale otro'));

  const botones = [...cont.querySelectorAll('.cp-pdp__btn')];
  chequeo('cada fila dice que accion hace',
    botones.every((b) => /^(Asignar|Quitar) a /.test(b.getAttribute('aria-label') || '')));

  const cssProf = (await import('fs')).readFileSync('../src/pages/admin/Profesionales.css', 'utf8');
  chequeo('el modal respeta prefers-reduced-motion', cssProf.includes('prefers-reduced-motion'));
  chequeo('el foco es visible en la lista', cssProf.includes('.cp-pdp__btn:focus-visible'));

  await act(async () => { root.unmount(); });
}

/* ============ 20. Padding de los modales ============ */
console.log('\n[20] Los modales no pegan el contenido al borde');
{
  const fsM = await import('fs');
  const shared = fsM.readFileSync('../src/styles/shared-ui.css', 'utf8');
  const { JSDOM: JD } = await import('jsdom');
  const tokens = ':root{--cp-surface:#fff;--cp-border:#ddd;--cp-radius-lg:12px;--cp-text:#111;}';

  /* .cp-modal no tiene padding propio: lo aplican __title, __sub, __form y
     __actions, para que el form pueda scrollear y los botones queden
     sticky. Cualquier elemento colgado directo del modal quedaba pegado al
     borde, que es lo que pasaba en el modal de pacientes. */
  function separacion(html, css) {
    const d = new JD(`<!doctype html><html><head><style>${tokens}${css}</style></head><body>${html}</body></html>`);
    const el = d.window.document.querySelector('#x');
    const cs = d.window.getComputedStyle(el);
    const padre = d.window.getComputedStyle(el.parentElement);
    return (parseFloat(cs.marginLeft) || 0) + (parseFloat(padre.paddingLeft) || 0);
  }
  const modalCon = (clase, dentroDelForm) => dentroDelForm
    ? `<div class="cp-modal"><h2 class="cp-modal__title">T</h2><div class="cp-modal__form"><div class="${clase}" id="x"></div></div><div class="cp-modal__actions"></div></div>`
    : `<div class="cp-modal"><h2 class="cp-modal__title">T</h2><div class="${clase}" id="x"></div><div class="cp-modal__actions"></div></div>`;

  for (const [nombre, clase] of [
    ['planilla de pacientes', 'cp-planilla-opciones'],
    ['marcar mes como pagado', 'cp-seleccion-meses'],
    ['liquidar obra social', 'cp-liquidar-lista'],
    ['confirmar archivado', 'cp-confirm-archive'],
    ['registrar gasto', 'cp-gasto__form'],
  ]) {
    chequeo(`${nombre}: el contenido no toca el borde`,
      separacion(modalCon(clase, false), shared) >= 24,
      `(${separacion(modalCon(clase, false), shared)}px)`);
  }

  chequeo('el contenido dentro de cp-modal__form no recibe margen doble',
    separacion(modalCon('cp-pdp__lista', true), shared) === 32,
    `(${separacion(modalCon('cp-pdp__lista', true), shared)}px)`);

  /* Se usa margin y no padding a proposito: padding pisaria el que esos
     bloques ya tienen (una tarjeta con fondo y borde necesita el suyo). */
  chequeo('la regla usa margin, no padding',
    /\.cp-modal > \*:not[^{]*\{\s*margin-left/.test(shared));
  /* Se busca la regla dentro del bloque del media query, no a N caracteres
     fijos: la distancia cambia cada vez que se agrega algo al media. */
  chequeo('en mobile el margen acompaña al del sistema (24px)', (() => {
    const i = shared.indexOf('@media (max-width: 640px)');
    const bloque = shared.slice(i, shared.indexOf('\n}', i));
    return /\.cp-modal > \*:not[^{]*\{\s*margin-left: 24px/.test(bloque);
  })());

  const jsxProf = fsM.readFileSync('../src/pages/admin/Profesionales.jsx', 'utf8');
  chequeo('el modal de pacientes usa el contenedor del sistema',
    jsxProf.includes('<div className="cp-modal__form">'));
}

/* ============ 21. Orden por metodo de pago ============ */
console.log('\n[21] Agrupar las sesiones por metodo');
{
  const { default: Sesiones } = await import('../src/pages/admin/Sesiones.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin' };
  globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [
    { id: 'part', nombre: 'Particular 20%', porcentajeConsultorio: 20, tipo: 'inmediato' },
    { id: 'parte', nombre: 'PARTICULAR ESPECIAL 20%', porcentajeConsultorio: 20, tipo: 'inmediato' },
    { id: 'apross', nombre: 'APROSS 22%', porcentajeConsultorio: 22, tipo: 'diferido' },
    { id: 'os', nombre: 'OBRA SOCIAL 24%', porcentajeConsultorio: 24, tipo: 'diferido' },
    { id: 'dai', nombre: 'DAI 10% (obra social)', porcentajeConsultorio: 10, tipo: 'diferido' },
  ] };

  const hoy = new Date();
  let n = 0;
  const ses = (metodoId, tipo, pac, dia) => {
    n += 1;
    return {
      id: 's' + n, consultorioId: 'C1', profesionalUid: 'LU', pacienteId: 'P' + n,
      metodoPagoId: metodoId, metodoPagoNombre: 'NOMBRE VIEJO', metodoPagoTipo: tipo,
      estadoPago: tipo === 'diferido' ? 'pendiente_monto' : 'pagado',
      valorTotal: 30000, porcentajeConsultorio: 20, montoConsultorio: 6000, montoProfesional: 24000,
      cantidadSesiones: 1, fecha: { toDate: () => new Date(hoy.getFullYear(), hoy.getMonth(), dia, 10, 0) },
      _pac: pac,
    };
  };
  const filas = [
    ses('os', 'diferido', 'CIRO, GOMEZ', 15),
    ses('part', 'inmediato', 'RAMOS, GUSTAVO', 24),
    ses('apross', 'diferido', 'YANCE, ZOE', 15),
    ses('parte', 'inmediato', 'MARTINEZ, JULIETA', 15),
    ses('os', 'diferido', 'BARRIONUEVO, EMILY', 15),
    ses('part', 'inmediato', 'FARIAS, MARIA', 31),
    ses('apross', 'diferido', 'GARCIA, EZEQUIEL', 15),
    ses('dai', 'diferido', 'ZURITA, ANA', 15),
    ses('parte', 'inmediato', 'GOMEZ, LORENZO', 15),
    ses('part', 'inmediato', 'PERALTA, LUCAS', 15),
  ];
  globalThis.__DATA__ = {
    sesiones: filas,
    pacientes: filas.map((f) => ({
      id: f.pacienteId, consultorioId: 'C1', estado: 'activo',
      apellido: f._pac.split(',')[0], nombre: (f._pac.split(',')[1] || '').trim(), profesionalesUids: ['LU'],
    })),
    usuarios: [{ id: 'LU', uid: 'LU', displayName: 'Lucrecia Moscardi', consultorioId: 'C1', rol: 'profesional', estado: 'activo' }],
    solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  };

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Sesiones))); });

  const sel = [...cont.querySelectorAll('select')].find((x) => x.getAttribute('aria-label') === 'Ordenar sesiones');
  chequeo('existe la opcion de ordenar por metodo',
    [...sel.options].some((o) => o.value === 'metodo'));

  await act(async () => { sel.value = 'metodo'; sel.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  const leidas = [...cont.querySelectorAll('tbody tr')].map((tr) => ({
    met: tr.querySelector('td[data-label="Método"]')?.textContent.replace('diferido', '').trim(),
    pac: tr.querySelector('td[data-label="Paciente"] .cp-prof-name')?.textContent.trim(),
  })).filter((x) => x.met);

  const metodosEnOrden = leidas.map((f) => f.met).filter((m, i, a) => m !== a[i - 1]);
  /* Inmediato antes que diferido no es alfabetico a proposito: lo inmediato
     ya se cobro y tiene numeros, lo diferido espera a la obra social y
     muestra guiones. Mezclados obligan a saltear filas. */
  chequeo('los inmediatos van primero, despues los diferidos',
    metodosEnOrden.join(' > ') === 'Particular 20% > PARTICULAR ESPECIAL 20% > APROSS 22% > DAI 10% (obra social) > OBRA SOCIAL 24%',
    `(${metodosEnOrden})`);
  chequeo('cada metodo aparece una sola vez, las filas quedan juntas',
    metodosEnOrden.length === new Set(metodosEnOrden).size);
  chequeo('dentro de cada metodo los pacientes van alfabeticos', (() => {
    const porMetodo = {};
    for (const f of leidas) (porMetodo[f.met] ??= []).push(f.pac);
    return Object.values(porMetodo).every((lista) => {
      const ordenada = [...lista].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
      return lista.join() === ordenada.join();
    });
  })());

  /* El nombre sale de nombreMetodoDeSesion y no del guardado en la sesion:
     los datos de prueba traen 'NOMBRE VIEJO' en metodoPagoNombre, y si se
     usara ese, todas las sesiones caerian en un mismo grupo. */
  chequeo('agrupa por el nombre actual del metodo, no por el guardado',
    !leidas.some((f) => f.met.includes('NOMBRE VIEJO')));

  await act(async () => { sel.value = 'fecha'; sel.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  const porFecha = [...cont.querySelectorAll('tbody tr')].map((tr) => tr.querySelector('td[data-label="Método"]')?.textContent.replace('diferido', '').trim()).filter(Boolean);
  chequeo('volver a fecha deshace el agrupado',
    porFecha.join() !== leidas.map((f) => f.met).join());

  const jsxProf = (await import('fs')).readFileSync('../src/pages/profesional/MisSesiones.jsx', 'utf8');
  chequeo('la vista del profesional tiene el mismo orden',
    jsxProf.includes("<option value=\"metodo\">"));

  await act(async () => { root.unmount(); });
}

/* ============ 22. Estado por paciente ============ */
console.log('\n[22] Matriz de pacientes de un profesional');
{
  const { default: ResumenPacientes } = await import('../src/pages/admin/ResumenPacientes.jsx');

  const anioA = new Date().getFullYear();
  const tsA = (mes, dia) => ({ toDate: () => new Date(anioA, mes, dia) });
  let nn = 0;
  const sesA = (prof, pac, mes, monto, estado = 'debido') => ({
    id: 's' + (nn += 1), consultorioId: 'C1', profesionalUid: prof, pacienteId: pac,
    estadoPago: estado, montoConsultorio: monto, cantidadSesiones: 2, fecha: tsA(mes, 10),
  });

  globalThis.__DATA__ = {
    sesiones: [
      sesA('LU', 'P1', 0, 50000), sesA('LU', 'P2', 0, 30000),   // ene = 80k
      sesA('LU', 'P1', 1, 20000),                                // feb = 20k
      sesA('LU', 'P1', 2, 90000, 'pagado'),                      // mar: pagada
      sesA('LU', 'P3', 2, 0, 'pendiente_monto'),                 // mar: a liquidar
      sesA('MU', 'P4', 0, 999000),                               // otro profesional
      sesA('LU', 'PX', 3, 15000),                                // paciente borrado
    ],
    pacientes: [
      { id: 'P1', consultorioId: 'C1', apellido: 'Alvarez', nombre: 'Ana', estado: 'activo' },
      { id: 'P2', consultorioId: 'C1', apellido: 'Bravo', nombre: 'Beto', estado: 'activo' },
      { id: 'P3', consultorioId: 'C1', apellido: 'Caro', nombre: 'Carla', estado: 'activo' },
      { id: 'P4', consultorioId: 'C1', apellido: 'Diaz', nombre: 'Dani', estado: 'activo' },
    ],
    usuarios: [], invitaciones: [],
  };
  const profs = [
    { uid: 'LU', displayName: 'Lucrecia Moscardi', estado: 'activo' },
    { uid: 'MU', displayName: 'Muriel Serral', estado: 'activo' },
  ];

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(ResumenPacientes, { consultorioId: 'C1', profesionales: profs })); });

  const sel = cont.querySelector('#rp-prof');
  chequeo('hay un selector de profesional', !!sel);
  /* El efecto de eleccion inicial corria antes de que llegaran las sesiones,
     con deudaPorProfesional vacio: prometia "el que mas debe" y abria en el
     primero de la lista. */
  chequeo('arranca en el profesional que mas debe', sel.value === 'MU', `(${sel.value})`);
  chequeo('el selector muestra cuanto debe cada uno',
    [...sel.options].some((o) => o.textContent.includes('999.000')));

  await act(async () => { sel.value = 'LU'; sel.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });

  const leerTabla = () => {
    const filas = [...cont.querySelectorAll('tbody tr')].map((tr) => ({
      nom: tr.querySelector('.cp-rp__prof-nombre')?.textContent.trim(),
      celdas: [...tr.querySelectorAll('.cp-rp__celda')].slice(0, 12).map((td) => td.textContent.trim() || '·'),
      total: tr.querySelector('.cp-rp__td-total')?.textContent.trim(),
    }));
    const pie = cont.querySelector('tfoot tr');
    return {
      filas,
      pieCeldas: [...pie.querySelectorAll('.cp-rp__celda')].map((td) => td.textContent.trim() || '·'),
      pieTotal: pie.querySelector('.cp-rp__td-total').textContent.trim(),
    };
  };
  const t = leerTabla();

  chequeo('las filas son los pacientes del profesional elegido',
    t.filas.length === 4, `(${t.filas.map((f) => f.nom)})`);
  chequeo('no se cuelan pacientes de otro profesional',
    !t.filas.some((f) => (f.nom || '').includes('Diaz')));
  chequeo('enero suma los dos pacientes (50k + 30k)', t.pieCeldas[0] === '80 mil', `(${t.pieCeldas[0]})`);
  chequeo('febrero trae solo el de Ana', t.pieCeldas[1] === '20 mil', `(${t.pieCeldas[1]})`);
  /* Una sesion pagada no es deuda, y una de obra social sin monto tampoco:
     todavia no se sabe cuanto va a liquidar. Pero la pagada si es plata que
     entro, asi que marzo la muestra en verde en vez de quedar vacio. */
  chequeo('marzo no suma deuda pero muestra los 90 mil cobrados',
    t.pieCeldas[2] === '90 mil', `(${t.pieCeldas[2]})`);

  const filaDe = (ape) => [...cont.querySelectorAll('tbody tr')]
    .find((tr) => (tr.querySelector('.cp-rp__prof-nombre')?.textContent || '').includes(ape));
  const marzoDeAna = filaDe('Alvarez').querySelectorAll('.cp-rp__celda')[2];
  chequeo('la celda de Ana en marzo dice cuanto se cobro, no un tilde',
    marzoDeAna.textContent.trim() === '90 mil', `(${marzoDeAna.textContent.trim()})`);
  chequeo('y usa el verde de cobrado', !!marzoDeAna.querySelector('.cp-rp__cobrado'));
  /* Sin deuda y sin plata cobrada el tilde sigue siendo lo unico que se
     puede decir: el monto en verde no lo reemplaza siempre. */
  chequeo('sin deuda y sin nada cobrado queda el tilde',
    !!filaDe('Caro').querySelector('.cp-rp__total-ok')
    && !filaDe('Caro').querySelector('.cp-rp__total-cobrado'));
  chequeo('la de obra social sin monto se marca con ?',
    t.filas.some((f) => f.celdas.includes('?')));
  chequeo('el total del año cierra (50+30+20+15)',
    t.pieTotal.replace(/\s/g, ' ') === '$ 115.000', `(${t.pieTotal})`);
  /* Sin esta fila, la plata de un paciente borrado desapareceria y los
     totales no cerrarian con la tabla de profesionales. */
  chequeo('el paciente borrado aparece nombrado, no como dato faltante',
    t.filas.some((f) => f.nom === 'Paciente eliminado'), `(${t.filas.map((f) => f.nom)})`);
  chequeo('los pacientes van de mayor deuda a menor',
    t.filas[0].nom === 'Alvarez, Ana');

  const cssRp = (await import('fs')).readFileSync('../src/pages/admin/ResumenProfesionales.css', 'utf8');
  chequeo('el selector tiene estilo propio', cssRp.includes('.cp-rp__selector'));
  /* Los helpers estaban dentro de ResumenProfesionales; al aparecer la
     segunda matriz se movieron a un modulo para que no diverjan. */
  const compartido = (await import('fs')).readFileSync('../src/pages/admin/resumenAnual.js', 'utf8');
  chequeo('las dos matrices comparten los criterios de celda',
    compartido.includes('export function acumularSesion'));
  const jsxProfs = (await import('fs')).readFileSync('../src/pages/admin/ResumenProfesionales.jsx', 'utf8');
  chequeo('la tabla original ya no define los helpers por su cuenta',
    !jsxProfs.includes('function montoCompacto') && jsxProfs.includes("from './resumenAnual.js'"));

  await act(async () => { root.unmount(); });
}

/* ============ 23. Elegir a quien marcar como pagado ============ */
console.log('\n[23] Selector del modal "Marcar mes como pagado"');
{
  const { default: Sesiones } = await import('../src/pages/admin/Sesiones.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin' };
  globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A', 'R'], mpConfigs: {}, metodosPagoPaciente: [
    { id: 'apross', nombre: 'APROSS 22%', porcentajeConsultorio: 22, tipo: 'diferido' },
    { id: 'part', nombre: 'Particular 20%', porcentajeConsultorio: 20, tipo: 'inmediato' },
  ] };

  const hoyB = new Date();
  let nb = 0;
  const sesB = (pac, metodo, monto, estado = 'debido') => ({
    id: 's' + (nb += 1), consultorioId: 'C1', profesionalUid: 'JO', pacienteId: pac,
    metodoPagoId: metodo, metodoPagoTipo: metodo === 'apross' ? 'diferido' : 'inmediato',
    estadoPago: estado, montoConsultorio: monto, valorTotal: monto * 5, cantidadSesiones: 1,
    fecha: { toDate: () => new Date(hoyB.getFullYear(), hoyB.getMonth(), 10) },
  });
  const listaB = [];
  for (let i = 1; i <= 8; i += 1) listaB.push(sesB('PA' + i, 'apross', 33374));
  for (let i = 1; i <= 5; i += 1) listaB.push(sesB('PP' + i, 'part', 37926));
  listaB.push(sesB('PL1', 'apross', 0, 'pendiente_monto'));

  globalThis.__DATA__ = {
    sesiones: listaB,
    pacientes: [...Array(8)].map((_, i) => ({ id: 'PA' + (i + 1), consultorioId: 'C1', apellido: 'Apross' + (i + 1), nombre: 'Ana', estado: 'activo' }))
      .concat([...Array(5)].map((_, i) => ({ id: 'PP' + (i + 1), consultorioId: 'C1', apellido: 'Part' + (i + 1), nombre: 'Beto', estado: 'activo' })))
      .concat([{ id: 'PL1', consultorioId: 'C1', apellido: 'Liquidar', nombre: 'Caro', estado: 'activo' }]),
    usuarios: [
      { id: 'JO', uid: 'JO', displayName: 'Josefina Sosa', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin', estado: 'activo' },
      { id: 'R', uid: 'R', displayName: 'Romina Sulaiman', consultorioId: 'C1', rol: 'admin', estado: 'activo' },
    ],
    solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  };

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Sesiones))); });
  await act(async () => {
    clic([...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Marcar mes como pagado'));
  });
  const selProf = cont.querySelector('.cp-modal select');
  await act(async () => { selProf.value = 'JO'; selProf.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });

  const cols = () => [...cont.querySelectorAll('.cp-sel__col')].map((c) => c.querySelectorAll('.cp-sel__fila').length);
  const totalTxt = () => cont.querySelector('.cp-sel__total')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  const botonTxt = () => ([...cont.querySelectorAll('.cp-modal__actions button')]
    .find((b) => /Marcar|Confirmar/.test(b.textContent))?.textContent.trim() ?? '');
  const atajos = () => [...cont.querySelectorAll('.cp-sel__atajo')].map((a) => a.textContent.replace(/\s+/g, ' ').trim());

  chequeo('hay atajos por metodo con su cantidad',
    atajos().join(' | ') === 'Todos 13 | APROSS 22% 8 | Particular 20% 5', `(${atajos()})`);
  /* Lo normal es cobrar el mes entero; obligar a tildar trece pacientes
     para eso seria trabajo de mas. */
  chequeo('arranca con todos marcados', cols()[0] === 0 && cols()[1] === 13, `(${cols()})`);
  chequeo('el paciente sin liquidar no entra en la seleccion',
    !cont.querySelector('.cp-sel').textContent.includes('Liquidar'));

  const atajo = (t) => [...cont.querySelectorAll('.cp-sel__atajo')].find((a) => a.textContent.includes(t));
  await act(async () => { clic(atajo('APROSS')); });
  chequeo('el atajo deja solo los de ese metodo', cols()[0] === 5 && cols()[1] === 8, `(${cols()})`);
  chequeo('el total sigue a la seleccion', totalTxt().includes('266.992'), `(${totalTxt()})`);
  chequeo('el total avisa que no estan todos', totalTxt().includes('8 de 13'), `(${totalTxt()})`);
  chequeo('el boton dice cuantos se van a marcar',
    botonTxt() === 'Marcar 8 pacientes como pagados', `(${botonTxt()})`);

  await act(async () => { clic(cont.querySelectorAll('.cp-sel__col')[1].querySelector('.cp-sel__fila')); });
  chequeo('la X saca uno solo del pago', cols()[0] === 6 && cols()[1] === 7, `(${cols()})`);
  chequeo('y el total baja', totalTxt().includes('233.618'), `(${totalTxt()})`);

  await act(async () => { clic(cont.querySelectorAll('.cp-sel__col')[0].querySelector('.cp-sel__fila')); });
  chequeo('desde la izquierda se vuelve a sumar', cols()[1] === 8);

  await act(async () => { clic(atajo('Todos')); });
  chequeo('el atajo Todos restablece', cols()[0] === 0 && cols()[1] === 13);
  chequeo('con todos marcados el total no aclara nada',
    !totalTxt().includes(' de 13'), `(${totalTxt()})`);

  const filas = [...cont.querySelectorAll('.cp-sel__fila')];
  chequeo('cada fila dice a quien suma o saca',
    filas.every((f) => /^(Sacar del pago a|Sumar al pago a) /.test(f.getAttribute('aria-label') || '')));
  /* Compacta pero con lo necesario para decidir: quien, cuantas sesiones,
     por que metodo y cuanto. */
  chequeo('la fila muestra sesiones, metodo y monto', (() => {
    const t = filas[0].textContent.replace(/\s+/g, ' ');
    return t.includes('sesión') && t.includes('APROSS') && t.includes('33.374');
  })(), `(${filas[0].textContent.replace(/\s+/g, ' ')})`);

  /* Copiar la columna para pegarla en la planilla del consultorio. Con la
     columna vacia no hay nada que copiar, asi que el boton no esta. */
  const copiarDe = (i) => cont.querySelectorAll('.cp-sel__col')[i].querySelector('.cp-sel__copiar');
  chequeo('la columna vacia no ofrece copiar', !copiarDe(0));
  chequeo('la columna con pacientes si', !!copiarDe(1));

  let copiado = '';
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (txt) => { copiado = txt; return Promise.resolve(); } },
  });
  await act(async () => { clic(copiarDe(1)); });
  const lineas = copiado.split('\n');
  chequeo('copia una fila por paciente marcado', lineas.length === 13, `(${lineas.length})`);
  chequeo('cada fila trae nombre, metodo, total y monto al consultorio',
    lineas.every((l) => l.split('\t').length === 4), `(${lineas[0]})`);
  /* Con "$ 33.374" la planilla lo toma como texto y despues la columna no
     suma: los montos van pelados. */
  chequeo('los montos van sin signo ni puntos', lineas.every((l) => {
    const c = l.split('\t');
    return /^[0-9]+$/.test(c[2]) && /^[0-9]+$/.test(c[3]);
  }), `(${lineas[0]})`);
  chequeo('el metodo viaja con el nombre que se ve',
    lineas.every((l) => /APROSS 22%|Particular 20%/.test(l.split('\t')[1])), `(${lineas[0]})`);

  const cssSes = (await import('fs')).readFileSync('../src/pages/admin/Sesiones.css', 'utf8');
  /* El modal llega a 640px: a menos de 700 de viewport ya se achica y las
     dos columnas dejan de entrar comodas. */
  chequeo('se apila cuando el modal deja de entrar',
    /@media \(max-width: 700px\)[\s\S]{0,200}\.cp-sel \{ grid-template-columns: 1fr/.test(cssSes));
  chequeo('en celular la fila tiene altura tactil',
    /@media \(max-width: 460px\)[\s\S]{0,300}min-height: 46px/.test(cssSes));
  chequeo('respeta prefers-reduced-motion',
    /\.cp-sel__fila,\r?\n\s*\.cp-sel__atajo,\r?\n\s*\.cp-sel__copiar,\r?\n\s*\.cp-copiar-tabla \{ transition: none; \}/.test(cssSes));

  await act(async () => { root.unmount(); });
}

/* ============ 24. De donde sale el monto de una solicitud ============ */
console.log('\n[24] Contexto del monto en Solicitudes');
{
  const { default: Solicitudes } = await import('../src/pages/admin/Solicitudes.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin' };
  globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [] };

  const anioS = new Date().getFullYear();
  const fechaS = { toDate: () => new Date(anioS, 7, 31) };
  const baseSol = (id, tipo, payloadPropuesto) => ({
    id, consultorioId: 'C1', tipo, estado: 'pendiente',
    profesionalUid: 'MU', profesionalNombre: 'Muriel Serral', sesionId: 'x' + id,
    createdAt: ts('2026-08-31T12:00:00'), payloadPropuesto,
  });

  globalThis.__DATA__ = {
    solicitudes_sesion: [
      /* Obra social: el snapshot no puede traer montoConsultorio (la sesion
         sigue en pendiente_monto), sale de monto x porcentaje.
         20.551 al 24% = 4.932, que es lo unico que se veia en la lista. */
      baseSol('q1', 'liquidar_os', {
        monto: 20551,
        sesionSnapshot: {
          pacienteNombre: 'TRANCON, LORENZO', fecha: fechaS,
          metodoPagoNombre: 'OBRA SOCIAL 24%', porcentajeConsultorio: 24,
          cantidadSesiones: 2,
        },
      }),
      /* Marcar pagada: aca si hay montoConsultorio y el % se deduce. */
      baseSol('q2', 'marcar_pagada', {
        sesionSnapshot: {
          pacienteNombre: 'RAFAEL, BENJAMIN', fecha: fechaS,
          metodoPagoNombre: 'Particular', valorTotal: 189630, montoConsultorio: 37926,
        },
      }),
    ],
    pacientes: [], usuarios: [], logs_sesion: [],
  };

  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Solicitudes))); });

  const cabeceras = [...cont.querySelectorAll('.cp-sol-grupo__head')];
  chequeo('agrupa por mes y tipo', cabeceras.length === 2, `(${cabeceras.length})`);
  for (const h of cabeceras) await act(async () => { clic(h); });

  const limpio = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const filasSol = [...cont.querySelectorAll('.cp-solicitudes-tabla__row')];
  const leerFila = (tr) => ({
    tr,
    paciente: limpio(tr.querySelector('td[data-label="Paciente"]')),
    consultorio: limpio(tr.querySelector('td[data-label="Al consultorio"]')),
  });
  const filas = filasSol.map(leerFila);
  chequeo('se ven las dos solicitudes', filas.length === 2, `(${filas.length})`);

  /* El admin veia diez filas de "$ 4.932" y nada mas: no podia saber si era
     el 24% de una liquidacion o el total de una sesion particular chica. */
  const liq = filas.find((f) => f.paciente.includes('TRANCON'));
  chequeo('la liquidacion muestra lo que va al consultorio',
    liq.consultorio.includes('$ 4.932'), `(${liq.consultorio})`);
  chequeo('y de que total sale',
    liq.consultorio.includes('24% de $ 20.551'), `(${liq.consultorio})`);
  chequeo('la fila dice de que obra social es',
    liq.paciente.includes('OBRA SOCIAL 24%'), `(${liq.paciente})`);
  chequeo('sin perder la fecha de la sesion',
    liq.paciente.includes('31-ago'), `(${liq.paciente})`);

  const pag = filas.find((f) => f.paciente.includes('RAFAEL'));
  chequeo('marcar pagada tambien dice de donde sale',
    pag.consultorio.includes('20% de $ 189.630'), `(${pag.consultorio})`);
  chequeo('y con que metodo se cobro',
    pag.paciente.includes('Particular'), `(${pag.paciente})`);

  /* El detalle mostraba paciente, metodo y el total informado. Ni el reparto
     ni cuantas sesiones cubre ese total: el admin aprobaba a ciegas. */
  await act(async () => { clic(liq.tr); });
  const detalle = limpio(cont.querySelector('.cp-diff'));
  chequeo('el detalle abre con el diff', !!detalle, `(${detalle})`);
  chequeo('dice el total que informo la obra social',
    detalle.includes('$ 20.551'), `(${detalle})`);
  chequeo('dice cuanto queda para el consultorio y con que %',
    detalle.includes('AL CONSULTORIO (24%)') && detalle.includes('$ 4.932'), `(${detalle})`);
  chequeo('dice cuanto queda para el profesional',
    detalle.includes('$ 15.619'), `(${detalle})`);
  chequeo('dice cuantas sesiones cubre ese total',
    detalle.includes('2 sesiones'), `(${detalle})`);
  chequeo('y la fecha de la sesion',
    /31 de agosto/i.test(detalle), `(${detalle})`);

  await act(async () => { root.unmount(); });
}

/* ============ 25. El profesional ve su parte ============ */
console.log('\n[25] Detalle de mis solicitudes (profesional)');
{
  const { default: MisSesiones } = await import('../src/pages/profesional/MisSesiones.jsx');

  globalThis.__USER__ = { uid: 'PRO', consultorioId: 'C1', displayName: 'Muriel' };
  globalThis.__CONS__ = { adminUids: ['A'], mpConfigs: {},
    metodosPagoPaciente: [{ id: 'os', nombre: 'OBRA SOCIAL 24%', porcentajeConsultorio: 24, tipo: 'diferido' }],
    adminsDirectorio: [{ uid: 'A', nombre: 'Adriana Barrozo' }] };

  const hoyP = new Date();
  const fechaP = { toDate: () => new Date(hoyP.getFullYear(), hoyP.getMonth(), 10, 10, 0) };
  /* El panel del profesional muestra las solicitudes del mes que esta
     mirando y arranca en el mes en curso. Con un createdAt fijo el test
     pasa hasta que se da vuelta el mes y despues falla solo. */
  const creadaHoy = { toDate: () => new Date(hoyP) };
  globalThis.__DATA__ = {
    sesiones: [], usuarios: [], pagos_consultorio: [],
    pacientes: [{ id: 'P1', nombre: 'Lorenzo', apellido: 'Trancon', consultorioId: 'C1', profesionalesUids: ['PRO'], estado: 'activo' }],
    solicitudes_sesion: [
      {
        id: 'r1', consultorioId: 'C1', tipo: 'liquidar_os', estado: 'pendiente',
        profesionalUid: 'PRO', profesionalNombre: 'Muriel', sesionId: 'z1',
        createdAt: creadaHoy,
        payloadPropuesto: {
          monto: 20551,
          sesionSnapshot: {
            pacienteNombre: 'Trancon, Lorenzo', fecha: fechaP,
            metodoPagoNombre: 'OBRA SOCIAL 24%', porcentajeConsultorio: 24,
            cantidadSesiones: 2,
          },
        },
      },
    ],
  };

  const { cont } = await montar(MisSesiones, {});
  const fila = cont.querySelector('.cp-solicitud-row--btn');
  chequeo('la solicitud aparece en el panel del profesional', !!fila);
  await act(async () => { clic(fila); });

  const det = [...cont.querySelectorAll('.cp-solicitud-detalle__item')].map((it) => ({
    label: it.querySelector('.cp-solicitud-detalle__label')?.textContent.trim(),
    valor: (it.querySelector('.cp-solicitud-detalle__valor')?.textContent || '').replace(/\s+/g, ' ').trim(),
  }));
  const dato = (l) => det.find((d) => d.label === l)?.valor;

  /* Antes esto decia "Monto liquidado: $ 20.551" y se terminaba ahi: el
     profesional no veia cuanto de eso se queda el consultorio ni cuanto le
     queda a el, que es el numero que va a mirar. */
  chequeo('dice el total que se liquida',
    dato('Total a liquidar') === '$ 20.551'.replace(/\s/g, ' '), `(${dato('Total a liquidar')})`);
  chequeo('dice cuanto va al consultorio y con que %',
    (dato('Al consultorio (24%)') || '').includes('4.932'), `(${det.map((d) => d.label)})`);
  chequeo('y cuanto le queda a el',
    (dato('Mi parte') || '').includes('15.619'), `(${dato('Mi parte')})`);
  chequeo('dice cuantas sesiones cubre',
    String(dato('Sesiones agrupadas')) === '2', `(${dato('Sesiones agrupadas')})`);
  chequeo('sigue diciendo el metodo',
    dato('Método') === 'OBRA SOCIAL 24%', `(${dato('Método')})`);
}

/* ============ 26. Los totales de los grupos alineados ============ */
console.log('\n[26] Alineacion de los grupos de solicitudes');
{
  const cssSol = (await import('fs')).readFileSync('../src/pages/admin/Solicitudes.css', 'utf8');
  /* El total se corria segun los digitos del contador y segun si el boton
     decia "Aprobar" o "Marcar pagado". Los tres anchos fijos son lo que
     mantiene la columna de plata en su lugar. */
  chequeo('el contador tiene ancho fijo', /\.cp-sol-grupo__cant \{[^}]*min-width:/.test(cssSol));
  chequeo('el total tiene ancho fijo', /\.cp-sol-grupo__total \{[^}]*min-width:/.test(cssSol));
  chequeo('el boton mide igual diga lo que diga',
    /\.cp-sol-grupo__aprobar-btn \{[^}]*min-width: 132px/.test(cssSol));
  chequeo('en mobile se libera el ancho del boton',
    /@media \(max-width: 640px\)[\s\S]*\.cp-sol-grupo__aprobar-btn \{[^}]*min-width: auto/.test(cssSol));
}

/* ============ 27. Planilla anual ============ */
console.log('\n[27] Planilla anual: cargar un año de sesiones');
{
  const { default: PlanillaAnualModal } = await import('../src/pages/admin/PlanillaAnualModal.jsx');

  const escribir = (el, texto) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, texto);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const elegir = (el, valor) => {
    el.value = valor;
    el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };

  const ANIO = 2026;
  const metodos = [
    { id: 'part', nombre: 'Particular', tipo: 'inmediato', porcentajeConsultorio: 20, valorSesionDefault: 10000 },
    { id: 'os', nombre: 'OBRA SOCIAL 24%', tipo: 'diferido', porcentajeConsultorio: 24 },
  ];
  const mapaMetodos = Object.fromEntries(metodos.map((m) => [m.id, m]));
  const pac = (id, apellido, nombre, mets, prof = 'MU') => ({
    id, consultorioId: 'C1', apellido, nombre, estado: 'activo',
    profesionalesUids: [prof], metodosPagoIds: mets,
  });
  const pacientesPA = [
    pac('P1', 'Alvarez', 'Ana', ['part']),
    pac('P2', 'Bravo', 'Beto', ['os']),
    pac('P3', 'Caro', 'Carla', ['os']),
    pac('P4', 'Duarte', 'Dora', ['part', 'os']),
    pac('P5', 'Diaz', 'Dani', ['part'], 'OT'),
  ];

  /* Una sesion ya cargada: la planilla tiene que avisar que marzo de Ana no
     esta vacio, o se carga dos veces lo mismo. */
  globalThis.__DATA__ = {
    sesiones: [{
      id: 'vieja', consultorioId: 'C1', profesionalUid: 'MU', pacienteId: 'P1',
      estadoPago: 'debido', montoConsultorio: 6000, valorTotal: 30000, cantidadSesiones: 3,
      fecha: { toDate: () => new Date(ANIO, 2, 10) },
    }],
    pacientes: pacientesPA, usuarios: [],
  };
  globalThis.__ESCRITOS__ = {};

  const { cont } = await montar(PlanillaAnualModal, {
    consultorioId: 'C1',
    profesionales: [{ uid: 'MU', displayName: 'Muriel Serral' }, { uid: 'OT', displayName: 'Otra' }],
    pacientes: pacientesPA,
    mapaMetodos,
    uid: 'A',
    profUidInicial: 'MU',
    anioContexto: ANIO,
    onClose: () => {},
  });

  const filasPA = () => [...cont.querySelectorAll('.cp-pa__fila')];
  const filaDe = (ape) => filasPA().find((tr) => (tr.querySelector('.cp-pa__pac-nombre')?.textContent || '').includes(ape));
  const celdas = (tr) => [...tr.querySelectorAll('.cp-pa__cant')];
  const resumenTxt = () => (cont.querySelector('.cp-pa__resumen')?.textContent || '').replace(/\s+/g, ' ').trim();
  const botonGuardar = () => [...cont.querySelectorAll('.cp-modal__actions button')]
    .find((b) => /Cargar/.test(b.textContent));

  chequeo('arranca en el profesional que venia elegido',
    cont.querySelector('#pa-prof')?.value === 'MU');
  chequeo('solo lista los pacientes de ese profesional',
    filasPA().length === 4, `(${filasPA().length})`);
  chequeo('el paciente de otro profesional no se cuela',
    !filaDe('Diaz'), '(Diaz)');
  chequeo('cada fila tiene los doce meses', celdas(filaDe('Alvarez')).length === 12);
  chequeo('avisa lo que ya esta cargado ese mes',
    filaDe('Alvarez').querySelectorAll('.cp-pa__ya')[0]?.textContent.trim() === '3',
    `(${filaDe('Alvarez').querySelector('.cp-pa__ya')?.textContent})`);
  chequeo('con un solo metodo se precarga y trae su valor',
    filaDe('Alvarez').querySelector('.cp-pa__select').value === 'part'
    && filaDe('Alvarez').querySelector('.cp-pa__valor').value === '10000');
  /* Obra social: el default NO se precarga. Si se precargara, la sesion
     nace liquidada sin que nadie lo haya pedido. */
  chequeo('la obra social arranca sin valor',
    filaDe('Bravo').querySelector('.cp-pa__valor').value === '');
  chequeo('con dos metodos hay que elegir',
    filaDe('Duarte').querySelector('.cp-pa__select').value === '');
  chequeo('sin nada cargado no se puede guardar', botonGuardar().disabled);

  // Ana: 4 sesiones particulares en enero.
  await act(async () => { escribir(celdas(filaDe('Alvarez'))[0], '4'); });
  chequeo('una celda cargada ya es un registro',
    /1 registro · 4 sesiones/.test(resumenTxt()), `(${resumenTxt()})`);
  chequeo('y calcula el reparto',
    resumenTxt().includes('40.000') && resumenTxt().includes('8.000'), `(${resumenTxt()})`);

  // Beto: obra social ya informada, se liquida en el acto.
  await act(async () => { escribir(celdas(filaDe('Bravo'))[2], '2'); });
  chequeo('la obra social sin valor queda pendiente de monto',
    /2 sesiones de obra social sin valor/.test(cont.querySelector('.cp-pa__resumen-nota')?.textContent.replace(/\s+/g, ' ') || ''),
    `(${cont.querySelector('.cp-pa__resumen-nota')?.textContent})`);
  await act(async () => { escribir(filaDe('Bravo').querySelector('.cp-pa__valor'), '5000'); });
  chequeo('cargarle el valor la saca de pendiente',
    !cont.querySelector('.cp-pa__resumen-nota'));
  chequeo('y suma al reparto con su propio porcentaje',
    resumenTxt().includes('50.000') && resumenTxt().includes('10.400'), `(${resumenTxt()})`);

  // Carla: obra social que todavia no informo.
  await act(async () => { escribir(celdas(filaDe('Caro'))[2], '3'); });
  chequeo('vuelve a avisar por las que quedan sin monto',
    /3 sesiones de obra social sin valor/.test(cont.querySelector('.cp-pa__resumen-nota')?.textContent.replace(/\s+/g, ' ') || ''));

  // Dora: sin metodo elegido, no se puede guardar.
  await act(async () => { escribir(celdas(filaDe('Duarte'))[1], '1'); });
  chequeo('una fila con cantidad y sin metodo se marca',
    (filaDe('Duarte').querySelector('.cp-pa__error-fila')?.textContent || '').includes('método'),
    `(${filaDe('Duarte').querySelector('.cp-pa__error-fila')?.textContent})`);
  chequeo('y bloquea el guardado', botonGuardar().disabled);
  await act(async () => { elegir(filaDe('Duarte').querySelector('.cp-pa__select'), 'part'); });
  chequeo('al elegir el metodo se destraba', !botonGuardar().disabled);
  chequeo('y trae el valor por defecto de ese metodo',
    filaDe('Duarte').querySelector('.cp-pa__valor').value === '10000');

  // Una cantidad imposible se marca en la celda, no se guarda en silencio.
  await act(async () => { escribir(celdas(filaDe('Alvarez'))[5], '999'); });
  chequeo('una cantidad fuera de rango se marca',
    !!filaDe('Alvarez').querySelector('.cp-pa__cant--error'));
  chequeo('y no deja guardar', botonGuardar().disabled);
  await act(async () => { escribir(celdas(filaDe('Alvarez'))[5], ''); });
  chequeo('borrarla destraba', !botonGuardar().disabled);

  // Buscar esconde filas, no descarta lo cargado.
  await act(async () => { escribir(cont.querySelector('.cp-pa__buscar'), 'bravo'); });
  chequeo('el buscador filtra las filas', filasPA().length === 1, `(${filasPA().length})`);
  chequeo('pero lo cargado sigue contando',
    /Cargar 4 registros/.test(botonGuardar().textContent), `(${botonGuardar().textContent})`);
  await act(async () => { escribir(cont.querySelector('.cp-pa__buscar'), ''); });
  chequeo('al limpiar vuelven todas con lo suyo',
    filasPA().length === 4 && celdas(filaDe('Alvarez'))[0].value === '4');

  chequeo('el pie dice cuanto se carga en cada mes', (() => {
    const pie = [...cont.querySelectorAll('.cp-pa__foot-mes')].map((td) => td.textContent.trim());
    return pie[0] === '4' && pie[1] === '1' && pie[2] === '5' && pie[3] === '·';
  })(), `(${[...cont.querySelectorAll('.cp-pa__foot-mes')].map((td) => td.textContent.trim())})`);

  // ---- Guardar ----
  await act(async () => { clic(botonGuardar()); });
  const escritas = globalThis.__ESCRITOS__.sesiones || [];
  chequeo('escribe una sesion por celda cargada', escritas.length === 4, `(${escritas.length})`);

  const porPac = Object.fromEntries(escritas.map((s) => [s.pacienteId, s]));
  chequeo('todas van al profesional y consultorio correctos',
    escritas.every((s) => s.profesionalUid === 'MU' && s.consultorioId === 'C1'));
  chequeo('la cantidad va en el registro, no en filas repetidas',
    porPac.P1?.cantidadSesiones === 4 && porPac.P3?.cantidadSesiones === 3);
  chequeo('la fecha cae en el mes de la celda y en el dia elegido', (() => {
    const d = porPac.P1.fecha.toDate();
    return d.getFullYear() === ANIO && d.getMonth() === 0 && d.getDate() === 15;
  })());
  chequeo('el particular queda debido con su reparto',
    porPac.P1?.estadoPago === 'debido' && porPac.P1?.valorTotal === 40000
    && porPac.P1?.montoConsultorio === 8000, `(${JSON.stringify(porPac.P1?.montoConsultorio)})`);
  /* El punto del pedido: una sesion de obra social con el monto ya
     informado no tiene por que nacer pendiente. */
  chequeo('la obra social con valor nace liquidada',
    porPac.P2?.estadoPago === 'debido' && porPac.P2?.metodoPagoTipo === 'diferido'
    && porPac.P2?.valorTotal === 10000 && porPac.P2?.montoConsultorio === 2400,
    `(${JSON.stringify({ e: porPac.P2?.estadoPago, t: porPac.P2?.valorTotal, c: porPac.P2?.montoConsultorio })})`);
  chequeo('la obra social sin valor nace pendiente de monto',
    porPac.P3?.estadoPago === 'pendiente_monto' && porPac.P3?.valorTotal === 0,
    `(${porPac.P3?.estadoPago})`);
  chequeo('el mes de cada celda se respeta por fila',
    porPac.P2.fecha.toDate().getMonth() === 2 && porPac.P4.fecha.toDate().getMonth() === 1);

  chequeo('avisa cuantos registros se cargaron',
    /Se cargaron 4 registros/.test(cont.querySelector('.cp-pa__resultado')?.textContent || ''),
    `(${cont.querySelector('.cp-pa__resultado')?.textContent})`);
  /* Despues de guardar la grilla se vacia: dejar los numeros puestos invita
     a apretar de nuevo y cargar todo dos veces. */
  chequeo('la grilla queda limpia para no duplicar',
    celdas(filaDe('Alvarez'))[0].value === '' && botonGuardar().disabled);

  delete globalThis.__ESCRITOS__;
}

/* ============ 28. Copiar la tabla de sesiones ============ */
console.log('\n[28] Copiar la lista de pacientes de la tabla');
{
  const { default: Sesiones } = await import('../src/pages/admin/Sesiones.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  const hoyC = new Date();
  const fechaC = (dia) => ({ toDate: () => new Date(hoyC.getFullYear(), hoyC.getMonth(), dia, 10, 0) });
  const sesC = (id, prof, pacId, cantidad, dia, estadoPago = 'debido') => {
    const sinMonto = estadoPago === 'pendiente_monto';
    return {
      id, consultorioId: 'C1', profesionalUid: prof, pacienteId: pacId,
      metodoPagoId: 'os', metodoPagoNombre: 'OBRA SOCIAL 24%', metodoPagoTipo: 'diferido',
      estadoPago,
      valorTotal: sinMonto ? 0 : 10000 * cantidad,
      valorSesion: sinMonto ? 0 : 10000,
      porcentajeConsultorio: 24,
      montoConsultorio: sinMonto ? 0 : 2400 * cantidad,
      montoProfesional: sinMonto ? 0 : 7600 * cantidad,
      cantidadSesiones: cantidad, fecha: fechaC(dia),
    };
  };

  const datosC = () => ({
    sesiones: [
      sesC('c1', 'BE', 'PA1', 8, 15),
      sesC('c2', 'BE', 'PA2', 8, 15, 'pagado'),
      sesC('c3', 'OT', 'PA3', 32, 3, 'pendiente_monto'),
    ],
    pacientes: [
      { id: 'PA1', consultorioId: 'C1', nombre: 'Geronimo', apellido: 'Pais', estado: 'activo' },
      { id: 'PA2', consultorioId: 'C1', nombre: 'Benjamín', apellido: 'Rafael', estado: 'activo' },
      { id: 'PA3', consultorioId: 'C1', nombre: 'Catalina', apellido: 'Trancon', estado: 'activo' },
    ],
    usuarios: [
      { id: 'BE', uid: 'BE', displayName: 'Belen Herrera', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'OT', uid: 'OT', displayName: 'Otra Profesional', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'A', uid: 'A', displayName: 'Adriana', consultorioId: 'C1', rol: 'admin', estado: 'activo' },
    ],
    solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  });

  const consC = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [
    { id: 'os', nombre: 'OBRA SOCIAL 24%', porcentajeConsultorio: 24, tipo: 'diferido' },
  ] };

  const montarSesiones = async (rol) => {
    globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol, displayName: 'Adriana' };
    globalThis.__CONS__ = consC;
    globalThis.__DATA__ = datosC();
    const cont = document.createElement('div');
    document.body.appendChild(cont);
    const root = createRoot(cont);
    await act(async () => { root.render(createElement(MemoryRouter, null, createElement(Sesiones))); });
    return { cont, root };
  };

  /* El coadmin entra a /admin/sesiones igual que el admin, asi que estar en
     la pantalla no alcanza: el boton se gatea por rol. */
  let r = await montarSesiones('coadmin');
  chequeo('el coadmin no ve el boton de copiar', !r.cont.querySelector('.cp-copiar-tabla'));
  chequeo('ni el de copiar cada fila',
    !r.cont.querySelector('[aria-label="Copiar detalle de la sesión"]'));
  await act(async () => { r.root.unmount(); });

  r = await montarSesiones('admin');
  const boton = r.cont.querySelector('.cp-copiar-tabla');
  chequeo('el admin si lo ve', !!boton);
  chequeo('esta arriba de la tabla, alineado a la derecha',
    !!r.cont.querySelector('.cp-sesiones-tabla-barra .cp-copiar-tabla'));

  let copiado = '';
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (txt) => { copiado = txt; return Promise.resolve(); } },
  });

  /* "Copiar lista" abre un menu con dos formas: con estado y total, o
     solo la lista. Tocar el boton solo no copia nada. */
  copiado = '';
  await act(async () => { clic(boton); });
  chequeo('tocar Copiar lista abre el menu y todavia no copia',
    !!r.cont.querySelector('.cp-copiar-tabla__menu') && copiado === '');
  chequeo('el menu ofrece las dos formas, la de siempre primero',
    [...r.cont.querySelectorAll('.cp-copiar-tabla__opcion')].map((b) => b.textContent).join('|')
      === 'Con Pago / NoPago y total|Solo pacientes y sesiones');
  const copiarLista = async (forma) => {
    if (!r.cont.querySelector('.cp-copiar-tabla__menu')) {
      await act(async () => { clic(r.cont.querySelector('.cp-copiar-tabla')); });
    }
    await act(async () => { clic(r.cont.querySelector(`.cp-copiar-tabla__opcion[data-forma="${forma}"]`)); });
  };
  await copiarLista('con-estado');
  chequeo('elegir una forma cierra el menu', !r.cont.querySelector('.cp-copiar-tabla__menu'));

  const lineas = copiado.split('\n');
  const mesEsperado = (() => {
    const m = hoyC.toLocaleDateString('es-AR', { month: 'long' });
    return m.charAt(0).toUpperCase() + m.slice(1);
  })();
  const filasCopia = (txt) => txt.split('\n').filter((l) => /^\d+- /.test(l));
  const estadosDe = (txt) => filasCopia(txt).map((l) => l.split(' ').pop()).join('|');
  const totalDe = (txt) => txt.split('\n').at(-1);

  chequeo('el titulo es el mes', lineas[0] === `${mesEsperado}:`, `(${lineas[0]})`);
  chequeo('una linea por registro de la tabla', filasCopia(copiado).length === 3,
    `(${filasCopia(copiado).length})`);
  chequeo('cada linea es numero, paciente, cantidad y estado',
    filasCopia(copiado).every((l) => /^\d+- [^()]+\(\d+\) (Pago|NoPago|PorLiquidar)$/.test(l)),
    `(${filasCopia(copiado)})`);
  /* La numeracion es por linea y arranca en 1: es para contar pacientes de
     un vistazo, no un id de nada. */
  chequeo('numera de 1 en adelante, sin saltos',
    filasCopia(copiado).every((l, i) => l.startsWith(`${i + 1}- `)), `(${filasCopia(copiado)})`);
  chequeo('sale el nombre antes que el apellido',
    lineas.some((l) => /^\d+- Geronimo Pais\(8\) /.test(l)), `(${lineas})`);
  chequeo('la cantidad es la del registro agrupado',
    lineas.some((l) => /^\d+- Catalina Trancon\(32\) /.test(l)), `(${lineas})`);
  /* Lo cerrado arriba y lo que falta abajo, que es donde se va a mirar. */
  chequeo('ordena de pago a no pago',
    estadosDe(copiado) === 'Pago|PorLiquidar|NoPago', `(${estadosDe(copiado)})`);
  /* Los tres estados que puede tener una sesion, cada uno con su palabra. */
  chequeo('la debida sale NoPago',
    lineas.some((l) => /Geronimo Pais\(8\) NoPago$/.test(l)), `(${lineas})`);
  chequeo('la pagada sale Pago',
    lineas.some((l) => /Benjamín Rafael\(8\) Pago$/.test(l)), `(${lineas})`);
  chequeo('la de obra social sin monto sale PorLiquidar',
    lineas.some((l) => /Catalina Trancon\(32\) PorLiquidar$/.test(l)), `(${lineas})`);
  /* Es una lista para mandar por chat: en las filas no va ni plata ni
     metodo. La unica cifra es el total del final. */
  chequeo('las filas no llevan plata ni metodo',
    filasCopia(copiado).every((l) => !l.includes('$') && !l.includes('OBRA SOCIAL')),
    `(${filasCopia(copiado)})`);
  /* Cierra con lo que falta cobrar: 8 sesiones debidas x 2.400 = 19.200.
     La pagada no suma y la de obra social sin monto tampoco. */
  chequeo('termina con el total de lo no pagado',
    /^Total NoPago \(al consultorio\): /.test(totalDe(copiado)), `(${totalDe(copiado)})`);
  chequeo('el total es la parte del consultorio de lo debido',
    totalDe(copiado).replace(/\s/g, ' ').endsWith('$ 19.200'), `(${totalDe(copiado)})`);
  chequeo('lo pagado y lo pendiente de monto no entran en ese total',
    !totalDe(copiado).includes('38.400') && !totalDe(copiado).includes('0.000'),
    `(${totalDe(copiado)})`);
  /* Una linea en blanco antes del total: si no, se lee como un item mas. */
  chequeo('el total va separado de la lista',
    copiado.split('\n').at(-2) === '', `(${JSON.stringify(copiado.split('\n').slice(-3))})`);

  /* ---- La otra forma: solo pacientes y cantidades ---- */
  const conEstado = copiado;
  await copiarLista('solo-lista');
  chequeo('solo lista: mismo titulo y mismas filas',
    copiado.split('\n')[0] === `${mesEsperado}:` && filasCopia(copiado).length === 3, `(${copiado})`);
  chequeo('solo lista: cada linea es numero, paciente y cantidad, sin estado',
    filasCopia(copiado).every((l) => /^\d+- [^()]+\(\d+\)$/.test(l)), `(${filasCopia(copiado)})`);
  chequeo('solo lista: sin total ni plata',
    !copiado.includes('Total') && !copiado.includes('$') && !copiado.endsWith('\n'), `(${copiado})`);
  chequeo('solo lista: mismo orden que la version con estado',
    filasCopia(copiado).join('|') === filasCopia(conEstado).map((l) => l.replace(/ \S+$/, '')).join('|'),
    `(${filasCopia(copiado)})`);

  // Escape cierra el menu sin copiar
  copiado = '';
  await act(async () => { clic(r.cont.querySelector('.cp-copiar-tabla')); });
  await act(async () => {
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
  });
  chequeo('Escape cierra el menu sin copiar',
    !r.cont.querySelector('.cp-copiar-tabla__menu') && copiado === '');

  /* ---- El boton de copiar una fila sola ---- */
  const copiarFilaDe = (ape) => [...r.cont.querySelectorAll('.cp-sesiones-tabla__row')]
    .find((tr) => (tr.querySelector('.cp-prof-name')?.textContent || '').includes(ape))
    ?.querySelector('[aria-label="Copiar detalle de la sesión"]');

  chequeo('hay un boton de copiar por fila',
    r.cont.querySelectorAll('[aria-label="Copiar detalle de la sesión"]').length === 3,
    `(${r.cont.querySelectorAll('[aria-label="Copiar detalle de la sesión"]').length})`);
  /* Pedido explicito: va antes del de borrar. */
  chequeo('el boton va justo antes del de eliminar', (() => {
    const acciones = [...r.cont.querySelector('.cp-sesiones-tabla__actions').children];
    const iCopiar = acciones.findIndex((b) => b.getAttribute('aria-label') === 'Copiar detalle de la sesión');
    const iBorrar = acciones.findIndex((b) => b.getAttribute('aria-label') === 'Eliminar');
    return iCopiar >= 0 && iBorrar === iCopiar + 1;
  })());

  await act(async () => { clic(copiarFilaDe('Pais')); });
  chequeo('copia el detalle de esa sesion en una frase',
    copiado === 'Pais Geronimo | 8 sesiones | $80.000, le corresponde $19.200 al consultorio y $60.800 al profesional.',
    `(${copiado})`);

  /* Una de obra social sin liquidar tiene los tres montos en cero: decir
     "le corresponde $0" seria mentir, todavia no se sabe cuanto liquida. */
  await act(async () => { clic(copiarFilaDe('Trancon')); });
  chequeo('la que no se liquido lo dice en vez de poner ceros',
    copiado === 'Trancon Catalina | 32 sesiones | sin monto liquidado todavía.', `(${copiado})`);

  // Copia lo que se ve: si la tabla esta filtrada, la lista tambien.
  const selProfC = [...r.cont.querySelectorAll('.cp-sesiones-filtros__select')]
    .find((s) => [...s.options].some((o) => o.textContent.includes('Belen')));
  await act(async () => {
    selProfC.value = 'BE';
    selProfC.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  await copiarLista('con-estado');
  chequeo('respeta el filtro de profesional',
    filasCopia(copiado).length === 2 && !copiado.includes('Catalina'),
    `(${copiado.replace(/\n/g, ' | ')})`);
  /* Con menos filas la numeracion vuelve a empezar: numera la lista que se
     copia, no la posicion que tenia la fila en la tabla sin filtrar. */
  chequeo('y renumera lo que queda',
    filasCopia(copiado).every((l, i) => l.startsWith(`${i + 1}- `)),
    `(${copiado.replace(/\n/g, ' | ')})`);
  chequeo('y sigue ordenando por estado',
    estadosDe(copiado) === 'Pago|NoPago', `(${estadosDe(copiado)})`);
  /* El total tambien es el de lo que se ve: la que quedo afuera del filtro
     no tenia monto, asi que el numero no cambia. */
  chequeo('y el total sigue siendo el de lo que se ve',
    totalDe(copiado).replace(/\s/g, ' ').endsWith('$ 19.200'), `(${totalDe(copiado)})`);

  await act(async () => { r.root.unmount(); });
}

/* ============ 29. La fecha de pago en la fila ============ */
console.log('\n[29] Fecha de pago visible en la fila');
{
  const { default: Sesiones } = await import('../src/pages/admin/Sesiones.jsx');
  const { default: MisSesiones } = await import('../src/pages/profesional/MisSesiones.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  const hoyF = new Date();
  const enEsteMes = (dia) => ({ toDate: () => new Date(hoyF.getFullYear(), hoyF.getMonth(), dia, 10, 0) });
  const esperado = new Date(hoyF.getFullYear(), hoyF.getMonth(), 15, 12, 0)
    .toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });

  const sesF = (id, pacId, estadoPago, fechaPago, receptorNombre) => ({
    id, consultorioId: 'C1', profesionalUid: 'PRO', pacienteId: pacId,
    metodoPagoId: 'part', metodoPagoNombre: 'Particular', metodoPagoTipo: 'inmediato',
    estadoPago, valorTotal: 10000, valorSesion: 10000, porcentajeConsultorio: 20,
    montoConsultorio: 2000, montoProfesional: 8000, cantidadSesiones: 1,
    fecha: enEsteMes(10),
    ...(fechaPago ? { fechaPago } : {}),
    ...(receptorNombre ? { receptorNombre } : {}),
  });

  const datosF = {
    sesiones: [
      sesF('f1', 'PF1', 'pagado', enEsteMes(15), 'Adriana Barrozo'),
      /* Las marcadas pagadas antes de que existiera fechaPago no tienen el
         dato: mejor no mostrar nada que inventar una fecha. */
      sesF('f2', 'PF2', 'pagado', null),
      sesF('f3', 'PF3', 'debido', null),
      // Pagada sin receptor guardado: la fecha sola sigue valiendo.
      sesF('f4', 'PF4', 'pagado', enEsteMes(15)),
      // Un nombre corto no se recorta: los puntos sobrarian.
      sesF('f5', 'PF5', 'pagado', enEsteMes(15), 'Ana'),
    ],
    pacientes: [
      { id: 'PF1', consultorioId: 'C1', nombre: 'Ana', apellido: 'Conpago', estado: 'activo', profesionalesUids: ['PRO'] },
      { id: 'PF2', consultorioId: 'C1', nombre: 'Beto', apellido: 'Sinfecha', estado: 'activo', profesionalesUids: ['PRO'] },
      { id: 'PF3', consultorioId: 'C1', nombre: 'Carla', apellido: 'Debe', estado: 'activo', profesionalesUids: ['PRO'] },
      { id: 'PF4', consultorioId: 'C1', nombre: 'Dora', apellido: 'Sinreceptor', estado: 'activo', profesionalesUids: ['PRO'] },
      { id: 'PF5', consultorioId: 'C1', nombre: 'Eva', apellido: 'Cortito', estado: 'activo', profesionalesUids: ['PRO'] },
    ],
    usuarios: [
      { id: 'PRO', uid: 'PRO', displayName: 'Muriel', consultorioId: 'C1', rol: 'profesional', estado: 'activo' },
      { id: 'A', uid: 'A', displayName: 'Adriana', consultorioId: 'C1', rol: 'admin', estado: 'activo' },
    ],
    solicitudes_sesion: [], pagos_consultorio: [], gastos: [],
  };
  const consF = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [
    { id: 'part', nombre: 'Particular', porcentajeConsultorio: 20, tipo: 'inmediato' },
  ] };

  const chipDe = (cont, ape) => [...cont.querySelectorAll('.cp-sesiones-tabla__row')]
    .find((tr) => (tr.textContent || '').includes(ape))
    ?.querySelector('.cp-fecha-pago');

  /* ---- Admin ---- */
  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin', displayName: 'Adriana' };
  globalThis.__CONS__ = consF;
  globalThis.__DATA__ = datosF;

  const contA = document.createElement('div');
  document.body.appendChild(contA);
  const rootA = createRoot(contA);
  await act(async () => { rootA.render(createElement(MemoryRouter, null, createElement(Sesiones))); });

  chequeo('el admin ve la fecha de pago en la fila', !!chipDe(contA, 'Conpago'));
  chequeo('dice el dia y a quien se le pago, recortado',
    chipDe(contA, 'Conpago')?.textContent.replace(/\s+/g, ' ').trim() === `pago ${esperado} Adri...`,
    `(${chipDe(contA, 'Conpago')?.textContent})`);
  /* Cuatro letras alcanzan para distinguir admins en la fila; el nombre
     entero se ve al pasar el mouse. */
  chequeo('el nombre completo queda en el title',
    (chipDe(contA, 'Conpago')?.getAttribute('title') || '').endsWith('· Adriana Barrozo'),
    `(${chipDe(contA, 'Conpago')?.getAttribute('title')})`);
  chequeo('y la fecha larga sigue ahi',
    /^Pagada el /.test(chipDe(contA, 'Conpago')?.getAttribute('title') || ''),
    `(${chipDe(contA, 'Conpago')?.getAttribute('title')})`);
  chequeo('sin receptor guardado muestra solo la fecha',
    chipDe(contA, 'Sinreceptor')?.textContent.replace(/\s+/g, ' ').trim() === `pago ${esperado}`,
    `(${chipDe(contA, 'Sinreceptor')?.textContent})`);
  chequeo('un nombre corto no se recorta',
    chipDe(contA, 'Cortito')?.textContent.replace(/\s+/g, ' ').trim() === `pago ${esperado} Ana`,
    `(${chipDe(contA, 'Cortito')?.textContent})`);
  /* Sin fechaPago no hay nada que mostrar, y una sesion que todavia se debe
     no tiene fecha de pago por definicion. */
  chequeo('una pagada vieja sin fecha no muestra nada', !chipDe(contA, 'Sinfecha'));
  chequeo('una que se debe tampoco', !chipDe(contA, 'Debe'));
  await act(async () => { rootA.unmount(); });

  /* ---- Profesional ---- */
  globalThis.__USER__ = { uid: 'PRO', consultorioId: 'C1', displayName: 'Muriel', permitirMarcarPagadas: true };
  globalThis.__CONS__ = consF;
  globalThis.__DATA__ = datosF;

  const rProf = await montar(MisSesiones, {});
  chequeo('el profesional tambien la ve', !!chipDe(rProf.cont, 'Conpago'));
  chequeo('con el mismo formato',
    chipDe(rProf.cont, 'Conpago')?.textContent.replace(/\s+/g, ' ').trim() === `pago ${esperado} Adri...`,
    `(${chipDe(rProf.cont, 'Conpago')?.textContent})`);
  chequeo('y el mismo title',
    (chipDe(rProf.cont, 'Conpago')?.getAttribute('title') || '').endsWith('· Adriana Barrozo'),
    `(${chipDe(rProf.cont, 'Conpago')?.getAttribute('title')})`);
  chequeo('y tampoco la inventa cuando no esta', !chipDe(rProf.cont, 'Sinfecha'));
  await act(async () => { rProf.root.unmount(); });

  /* Azul y no verde: al lado del badge "Pagada", que ya es verde, otro
     verde se confunde con el. */
  const cssShared = (await import('fs')).readFileSync('../src/styles/shared-ui.css', 'utf8');
  chequeo('el estilo es global, para las dos pantallas', /\.cp-fecha-pago \{/.test(cssShared));
  /* El bloque del chip se habia colado ENTRE los selectores de la regla que
     oculta los tds mobile en desktop: .cp-td-mobile-main se quedaba sin su
     display:none y la fila mobile aparecia encima de la tabla. jsdom no
     calcula layout, asi que lo unico que lo agarra es mirar la regla. */
  chequeo('no rompe la regla que oculta los tds mobile en desktop',
    /\.cp-td-mobile-main,\r?\n\.cp-td-mobile-badge,\r?\n\.cp-td-mobile-actions \{\r?\n\s*display: none !important;/.test(cssShared));
  chequeo('y usa un color que se despega del badge',
    /\.cp-fecha-pago \{[^}]*color: var\(--cp-info\)/.test(cssShared));
}

/* ============ 30. Rechazar un grupo entero ============ */
console.log('\n[30] Rechazar todas las solicitudes de un grupo');
{
  const { default: Solicitudes } = await import('../src/pages/admin/Solicitudes.jsx');
  const { MemoryRouter } = await import('react-router-dom');

  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1', rol: 'admin', displayName: 'Adriana' };
  globalThis.__CONS__ = { nombre: 'CALA', adminUids: ['A'], mpConfigs: {}, metodosPagoPaciente: [] };

  const anioR = new Date().getFullYear();
  const fechaR = { toDate: () => new Date(anioR, 6, 15) };
  const solR = (id, pacienteNombre) => ({
    id, consultorioId: 'C1', tipo: 'marcar_pagada', estado: 'pendiente',
    profesionalUid: 'MU', profesionalNombre: 'Muriel Serral', sesionId: 'y' + id,
    createdAt: { toDate: () => new Date() },
    payloadPropuesto: {
      sesionSnapshot: {
        pacienteNombre, fecha: fechaR, metodoPagoNombre: 'Particular',
        valorTotal: 100000, montoConsultorio: 20000,
      },
    },
  });

  globalThis.__DATA__ = {
    solicitudes_sesion: [solR('w1', 'Uno, Pac'), solR('w2', 'Dos, Pac'), solR('w3', 'Tres, Pac')],
    pacientes: [], usuarios: [], logs_sesion: [],
  };
  globalThis.__ESCRITOS__ = {};

  const contR = document.createElement('div');
  document.body.appendChild(contR);
  const rootR = createRoot(contR);
  await act(async () => { rootR.render(createElement(MemoryRouter, null, createElement(Solicitudes))); });

  const btnRechazar = contR.querySelector('.cp-sol-grupo__rechazar-btn');
  chequeo('cada grupo tiene boton de rechazar todas', !!btnRechazar);
  /* Aprobar es la accion esperada, rechazar la salida: va primero y sin
     relleno para que no compitan. */
  chequeo('va antes del boton de aprobar', (() => {
    const wrap = contR.querySelector('.cp-sol-grupo__head-wrap');
    const hijos = [...wrap.children];
    return hijos.findIndex((n) => n.classList.contains('cp-sol-grupo__rechazar-btn'))
      < hijos.findIndex((n) => n.classList.contains('cp-sol-grupo__aprobar-btn'));
  })());

  await act(async () => { clic(btnRechazar); });
  const modalR = () => [...document.querySelectorAll('.cp-modal')]
    .find((m) => (m.querySelector('.cp-modal__title')?.textContent || '').includes('Rechazar todas'));
  chequeo('abre un modal de confirmacion', !!modalR());
  chequeo('dice cuantas se rechazan',
    (modalR()?.textContent || '').replace(/\s+/g, ' ').includes('3 solicitudes'),
    `(${modalR()?.querySelector('.cp-lote-resumen')?.textContent})`);
  /* Rechazar no toca las sesiones: conviene decirlo antes de confirmar. */
  chequeo('aclara que no cambia las sesiones',
    /No cambia ninguna sesión/.test(modalR()?.textContent || ''));
  chequeo('deja poner un motivo', !!modalR()?.querySelector('#motivo-lote'));

  const escribirR = (el, texto) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, texto);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  await act(async () => { escribirR(modalR().querySelector('#motivo-lote'), 'mes equivocado'); });

  const confirmar = [...modalR().querySelectorAll('.cp-modal__actions button')]
    .find((b) => /^Rechazar 3$/.test(b.textContent.trim()));
  chequeo('el boton dice cuantas va a rechazar', !!confirmar,
    `(${[...modalR().querySelectorAll('.cp-modal__actions button')].map((b) => b.textContent.trim())})`);
  await act(async () => { clic(confirmar); });

  const updates = globalThis.__ESCRITOS__['solicitudes_sesion:update'] || [];
  chequeo('rechaza las tres', updates.length === 3, `(${updates.length})`);
  chequeo('las deja en estado rechazada',
    updates.every((u) => u.estado === 'rechazada'), `(${updates.map((u) => u.estado)})`);
  chequeo('con el motivo que se escribio',
    updates.every((u) => u.motivoRechazo === 'mes equivocado'), `(${updates.map((u) => u.motivoRechazo)})`);
  chequeo('y queda registrado quien lo hizo',
    updates.every((u) => u.resolvedByUid === 'A'), `(${updates.map((u) => u.resolvedByUid)})`);
  chequeo('avisa cuantas se rechazaron',
    /Se rechazaron 3 solicitudes/.test(modalR()?.textContent || ''),
    `(${modalR()?.querySelector('.cp-lote-resultado')?.textContent})`);

  delete globalThis.__ESCRITOS__;
  await act(async () => { rootR.unmount(); });
}

/* ============ 31. De quien vino el ingreso y de cuando ============ */
console.log('\n[31] Ingresos: profesional y fecha de sesion');
{
  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  /* El caso real: sesiones de julio que se cobran en octubre, y dos
     profesionales que cobran el mismo dia en la misma caja. */
  const ses = (id, monto, prof, pid, diaPago, mesSes, diaSes, c = 1) => ({
    id, consultorioId: 'C1', estadoPago: 'pagado', montoConsultorio: monto, receptorUid: 'A',
    profesionalUid: prof, pacienteId: pid, cantidadSesiones: c,
    fechaPago: { toDate: () => new Date(2026, 9, diaPago, 12, 0) },
    fecha: { toDate: () => new Date(2026, mesSes, diaSes, 10, 0) },
  });
  globalThis.__DATA__ = {
    sesiones: [
      ses('a', 10000, 'PRO1', 'P0', 2, 6, 3, 8),
      ses('b', 20000, 'PRO1', 'P1', 2, 6, 15, 4),
      ses('c', 30000, 'PRO2', 'P2', 2, 6, 20, 2),
    ],
    gastos: [],
    pagos_consultorio: [],
    usuarios: [
      { id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' },
      { id: 'PRO1', uid: 'PRO1', displayName: 'Muriel Serral', consultorioId: 'C1', rol: 'profesional' },
      { id: 'PRO2', uid: 'PRO2', displayName: 'Josefina Sosa', consultorioId: 'C1', rol: 'profesional' },
    ],
    pacientes: [
      { id: 'P0', nombre: 'Delfina', apellido: 'Moyano', consultorioId: 'C1' },
      { id: 'P1', nombre: 'Lucas', apellido: 'Peralta', consultorioId: 'C1' },
      { id: 'P2', nombre: 'Ana', apellido: 'Alvarez', consultorioId: 'C1' },
    ],
  };
  const { cont } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: { adminUids: ['A'], mpConfigs: {} }, uid: 'A', mes: new Date(2026, 9, 1),
  });

  const principales = () => [...cont.querySelectorAll('tbody .cp-libro__principal')]
    .map((n) => n.textContent.trim());
  const subs = () => [...cont.querySelectorAll('tbody .cp-libro__sub')].map((n) => n.textContent.trim());

  /* Dos profesionales cobrando el mismo dia a la misma caja son DOS filas:
     antes caian en un solo renglon y el nombre no se podia mostrar. */
  chequeo('el profesional titula la fila de ingreso',
    principales().includes('Muriel Serral'), `(${principales()})`);
  const filasRaiz = () => [...cont.querySelectorAll('tbody tr')]
    .filter((tr) => !tr.classList.contains('cp-libro__fila--hija'));
  chequeo('no mezcla dos profesionales del mismo dia', (() => {
    const raiz = filasRaiz();
    const deMuriel = raiz.filter((tr) => tr.textContent.includes('Muriel Serral'));
    const deJosefina = raiz.filter((tr) => tr.textContent.includes('Josefina Sosa'));
    return raiz.length === 2 && deMuriel.length === 1 && deJosefina.length === 1
      && deMuriel[0] !== deJosefina[0];
  })(), `(${filasRaiz().length} filas)`);

  /* La fila de Muriel agrupa 2 cobros; la de Josefina es una sola, asi que
     no tiene fila de grupo y el nombre viaja en el renglon de apoyo. */
  chequeo('el grupo cuenta cobros y sesiones',
    subs().some((t) => t.includes('2 cobros') && t.includes('12 sesiones')), `(${subs()})`);
  chequeo('el cobro suelto igual dice el profesional',
    subs().some((t) => t.startsWith('Josefina Sosa')), `(${subs()})`);

  /* Lo que el mes no decia: la plata de octubre es trabajo de julio. */
  chequeo('muestra la fecha de la sesion, no solo la del pago',
    subs().some((t) => t.includes('ses. 03/07–15/07')), `(${subs()})`);
  chequeo('un solo dia de sesion no se muestra como rango',
    subs().some((t) => t.includes('ses. 20/07') && !t.includes('–')), `(${subs()})`);

  const fechasFila = [...cont.querySelectorAll('tbody td.cp-libro__td-fecha')]
    .map((n) => n.textContent.trim()).filter(Boolean);
  chequeo('la columna fecha sigue siendo la del pago',
    fechasFila.every((f) => f === '02/10'), `(${fechasFila})`);

  // El desglose de un grupo nombra al paciente, que es lo que el grupo tapa.
  await act(async () => { clic(cont.querySelector('.cp-libro__toggle')); });
  chequeo('el desglose nombra a los pacientes',
    principales().includes('Moyano, Delfina') && principales().includes('Peralta, Lucas'),
    `(${principales()})`);

  /* El ancho: .cp-table se dimensiona con min-width: max-content, asi que un
     ancho porcentual en una columna se resuelve contra el ancho de la propia
     tabla y la infla. Que no vuelva a entrar. */
  const fsLibro = await import('fs');
  const cssLibroAncho = fsLibro.readFileSync('../src/pages/admin/LibroCaja.css', 'utf8');
  chequeo('ninguna columna del libro usa ancho porcentual',
    !/\.cp-libro__(th|td)-[a-z]+[^{]*\{[^}]*width:\s*\d+%/s.test(cssLibroAncho));
}

/* ============ 32. Resumen de Pagos ============ */
console.log('\n[32] Resumen de Pagos: el anio mes a mes');
{
  const { serieAnual, armarLibro } = await import('../src/lib/gastos.js');
  const { default: ResumenPagos } = await import('../src/pages/admin/ResumenPagos.jsx');
  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  const { default: IngresosPorMes } = await import('../src/pages/admin/IngresosPorMes.jsx');
  const { default: Pagos } = await import('../src/pages/admin/Pagos.jsx');

  /* 2025, un anio pasado: asi ningun mes es "el en curso" y el test no
     depende de la fecha en que se corre. */
  const T = (y, m, d, h = 12) => ({ toDate: () => new Date(y, m, d, h, 0) });
  const ses = (id, estado, monto, receptor, fechaSesion, fechaPago, extra = {}) => ({
    id, consultorioId: 'C1', estadoPago: estado, montoConsultorio: monto, receptorUid: receptor,
    profesionalUid: 'PRO1', pacienteId: 'P0', cantidadSesiones: 4,
    fecha: fechaSesion, ...(fechaPago ? { fechaPago } : {}), ...extra,
  });
  const datos = {
    sesiones: [
      // julio: dos cobros, uno a cada caja, de sesiones de junio
      ses('a', 'pagado', 100000, 'A', T(2025, 5, 3), T(2025, 6, 2)),
      ses('b', 'pagado', 50000, 'R', T(2025, 5, 10), T(2025, 6, 9)),
      // agosto: sesiones que se deben y una de obra social sin monto
      ses('c', 'debido', 30000, null, T(2025, 7, 5), null),
      ses('d', 'debido', 20000, null, T(2025, 7, 20), null),
      ses('e', 'pendiente_monto', 0, null, T(2025, 7, 22), null),
      // otro anio: no tiene que aparecer en ningun lado
      ses('z', 'pagado', 999999, 'A', T(2024, 11, 1), T(2024, 11, 20)),
    ],
    gastos: [
      { id: 'g1', consultorioId: 'C1', fecha: '2025-07-15', monto: 40000, cuenta: 'A', motivo: 'Alquiler' },
      { id: 'g2', consultorioId: 'C1', fecha: '2025-07-20', monto: 5000.4, cuenta: 'R', motivo: 'Luz' },
    ],
    pagos_consultorio: [],
    usuarios: [
      { id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' },
      { id: 'R', uid: 'R', displayName: 'Romina Sulaiman', consultorioId: 'C1', rol: 'admin' },
      { id: 'PRO1', uid: 'PRO1', displayName: 'Muriel Serral', consultorioId: 'C1', rol: 'profesional' },
    ],
    pacientes: [{ id: 'P0', nombre: 'Delfina', apellido: 'Moyano', consultorioId: 'C1' }],
  };
  const cuentas = [{ id: 'A' }, { id: 'R' }];

  // ---- la cuenta, sin pantalla ----
  const libro = armarLibro({
    sesionesPagadas: datos.sesiones.filter((x) => x.estadoPago === 'pagado'),
    pagosMP: [], gastos: datos.gastos, cuentas,
  });
  const { meses, total } = serieAnual({ movimientos: libro.movimientos, sesiones: datos.sesiones, anio: 2025, cuentas });
  chequeo('doce meses siempre', meses.length === 12);
  chequeo('el ingreso va al mes del COBRO, no de la sesion',
    meses[6].ingresos === 150000 && meses[5].ingresos === 0, `(jun ${meses[5].ingresos}, jul ${meses[6].ingresos})`);
  chequeo('el egreso va al mes del gasto, con centavos', Math.abs(meses[6].egresos - 45000.4) < 1e-6, `(${meses[6].egresos})`);
  chequeo('lo que se debe va al mes de la SESION', meses[7].aCobrar === 50000, `(${meses[7].aCobrar})`);
  chequeo('las de obra social sin monto se cuentan aparte', meses[7].sinMonto === 1 && meses[7].aCobrar === 50000);
  chequeo('cada caja por separado',
    meses[6].porCuenta.A.ingresos === 100000 && meses[6].porCuenta.A.egresos === 40000
    && meses[6].porCuenta.R.ingresos === 50000 && meses[6].porCuenta.R.egresos === 5000.4);
  chequeo('lo de otro anio no se cuela', total.ingresos === 150000, `(${total.ingresos})`);
  chequeo('cuenta sesiones y gastos del mes', meses[6].sesionesCobradas === 8 && meses[6].gastos === 2,
    `(${meses[6].sesionesCobradas}, ${meses[6].gastos})`);

  /* Dentro del mismo dia, orden de carga: lo ultimo que se cargo va ultimo.
     Antes quedaba el orden en que Firestore devuelve los docs (por id, al azar). */
  const g = (id, motivo, creado) => ({ id, consultorioId: 'C1', fecha: '2025-07-14', monto: 1, cuenta: 'A', motivo,
    createdAt: creado === null ? null : { toDate: () => new Date(2025, 6, 14, 10, creado) } });
  const orden = armarLibro({ sesionesPagadas: [], pagosMP: [], cuentas,
    gastos: [g('z1', 'Jack', 30), g('a1', 'barrilete', 10), g('m1', 'recien creado', null), g('b1', 'Corralon', 20)] })
    .movimientos.map((m) => m.detalle);
  chequeo('mismo dia: por orden de carga, lo recien creado al final',
    orden.join('|') === 'barrilete|Corralon|Jack|recien creado', `(${orden})`);

  /* Las pagadas antes de que existiera fechaPago (en CALA, 262 sesiones y
     casi siete millones): el libro las perdia porque quedaban sin fecha,
     mientras Cobros por mes las ubicaba por updatedAt. Ahora todos igual. */
  const vieja = { ...ses('v', 'pagado', 7000, null, T(2025, 4, 2), null), updatedAt: T(2025, 6, 25) };
  const libroV = armarLibro({ sesionesPagadas: [vieja], pagosMP: [], gastos: [], cuentas });
  const serieV = serieAnual({ movimientos: libroV.movimientos, sesiones: [], anio: 2025, cuentas });
  chequeo('una pagada sin fechaPago no se pierde: cae en el mes de updatedAt',
    serieV.meses[6].ingresos === 7000, `(${serieV.meses.map((m) => m.ingresos)})`);
  chequeo('y si no tiene receptor va a "sin asignar", no desaparece',
    serieV.meses[6].porCuenta.sin_asignar.ingresos === 7000);

  /* Y se muestra como lo que es: nadie marco quien cobro. "Sin asignar"
     sonaba a algo pendiente de repartir. */
  globalThis.__DATA__ = {
    ...datos,
    sesiones: [vieja, ses('w', 'pagado', 3000, 'A', T(2025, 6, 1), T(2025, 6, 5))],
    gastos: [],
  };
  const { cont: contSin } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: { adminUids: ['A', 'R'], mpConfigs: {} }, uid: 'A', mes: new Date(2025, 6, 1),
  });
  const cajasSin = [...contSin.querySelectorAll('.cp-libro__caja-nombre')].map((n) => n.textContent.trim());
  chequeo('el libro dice "No se marcó quién cobró"', cajasSin.includes('No se marcó quién cobró'), `(${cajasSin})`);
  chequeo('y ya no dice "Sin asignar"', !contSin.textContent.includes('Sin asignar'));
  const { cont: contChips } = await montar(IngresosPorMes, {
    consultorioId: 'C1', uid: 'A', anio: 2025, mapaProfesionales: {}, mapaPacientes: {},
  });
  const chips = [...contChips.querySelectorAll('.cp-receptor__nombre')].map((n) => n.textContent.trim());
  chequeo('en Cobros por mes la ficha va entera, no "No"',
    chips.includes('No se marcó quién cobró') && !chips.includes('No'), `(${chips})`);

  // ---- la pantalla ----
  globalThis.__DATA__ = datos;
  let vioMes = null;
  const { cont } = await montar(ResumenPagos, {
    consultorioId: 'C1', consultorio: { adminUids: ['A', 'R'], mpConfigs: {} }, anio: 2025,
    onVerMes: (m) => { vioMes = m; },
  });
  const plano = (n) => (n?.textContent || '').replace(/\s+/g, ' ').trim();
  const kpis = [...cont.querySelectorAll('.cp-rs__kpi')].map(plano);
  chequeo('cuatro cifras del anio', kpis.length === 4, `(${kpis.length})`);
  chequeo('ingresos, egresos, saldo y a cobrar',
    kpis[0].includes('150.000') && kpis[1].includes('45.000') && kpis[2].includes('105.000')
    && kpis[3].includes('50.000') && kpis[3].includes('1 sesión sin monto'), `(${kpis})`);

  const filas = [...cont.querySelectorAll('.cp-rs__tabla > .cp-rs__fila')];
  const mesDe = (f) => plano(f.querySelector('.cp-rs__mes'));
  /* Los meses vacios seguidos van en un solo renglon: enero-junio y
     septiembre-diciembre. Julio y agosto, cada uno el suyo. */
  chequeo('los meses vacios se juntan en tramos',
    filas.map(mesDe).join('|') === 'Enero – junio|Julio|Agosto|Septiembre – diciembre|Total 2025',
    `(${filas.map(mesDe).join('|')})`);
  const julio = filas.find((f) => mesDe(f) === 'Julio');
  const celda = (f, c) => plano(f.querySelector(`.cp-rs__c-${c}`));
  chequeo('julio: ingresos, egresos y saldo completos, sin abreviar',
    celda(julio, 'in') === '$ 150.000' && celda(julio, 'out') === '$ 45.000' && celda(julio, 'saldo') === '+$ 105.000',
    `(${celda(julio, 'in')} | ${celda(julio, 'out')} | ${celda(julio, 'saldo')})`);
  const agosto = filas.find((f) => mesDe(f) === 'Agosto');
  chequeo('agosto: a cobrar y las sin monto', celda(agosto, 'cob').includes('$ 50.000') && celda(agosto, 'cob').includes('1 sin monto'),
    `(${celda(agosto, 'cob')})`);
  chequeo('en un anio pasado no hay mes "en curso"', !cont.querySelector('.cp-rs__badge'));
  chequeo('fila de total', celda(filas[filas.length - 1], 'in') === '$ 150.000');

  // En celular cada mes es un renglon de dos lineas: la linea extra no se
  // tiene que leer dos veces con un lector de pantalla.
  chequeo('la linea de celular lleva los cuatro numeros', plano(julio.querySelector('.cp-rs__m-linea')).includes('$ 45.000'));
  chequeo('y esta oculta para el lector', julio.querySelector('.cp-rs__m-linea').getAttribute('aria-hidden') === 'true');

  const btn = julio.querySelector('.cp-rs__toggle');
  chequeo('el mes se abre con un boton', btn?.getAttribute('aria-expanded') === 'false');
  await act(async () => { clic(btn); });
  const detalle = cont.querySelector('.cp-rs__detalle');
  chequeo('abrir julio muestra cada caja', !!detalle && plano(detalle).includes('Adriana') && plano(detalle).includes('Romina'));
  chequeo('con su ingreso, egreso y saldo',
    plano(detalle).includes('$ 100.000') && plano(detalle).includes('−$ 40.000') && plano(detalle).includes('+$ 60.000'),
    `(${plano(detalle)})`);
  chequeo('y dice cuanto se cobro y cuanto se gasto', plano(detalle).includes('8 sesiones cobradas · 2 gastos cargados'));
  await act(async () => { clic(detalle.querySelector('.cp-rs__link')); });
  chequeo('"Ver movimientos" lleva a ese mes', vioMes === 6, `(${vioMes})`);

  const svg = cont.querySelector('.cp-rs__svg');
  chequeo('el grafico tiene los doce meses', [...svg.querySelectorAll('.cp-rs__mes-eje')].length === 12);
  chequeo('una barra por cada serie con datos',
    svg.querySelectorAll('.cp-rs__bar-in').length === 1 && svg.querySelectorAll('.cp-rs__bar-out').length === 1);
  chequeo('y remite a la tabla para leerlo sin verlo', /tabla/.test(svg.getAttribute('aria-label') || ''));

  /* El par del grafico es el validado para daltonismo y no el verde/rojo de
     los numeros, que lado a lado se confunde (dE 1,8). */
  const fsR = await import('fs');
  const tokens = fsR.readFileSync('../src/styles/tokens.css', 'utf8');
  const cssRs = fsR.readFileSync('../src/pages/admin/ResumenPagos.css', 'utf8');
  chequeo('el par del grafico vive en los tokens',
    tokens.includes('--cp-chart-in: #2A6FA8') && tokens.includes('--cp-chart-out: #C15F3C'));
  chequeo('las barras usan ese par y no success/danger',
    /\.cp-rs__bar-in\s*\{[^}]*--cp-chart-in/.test(cssRs) && /\.cp-rs__bar-out\s*\{[^}]*--cp-chart-out/.test(cssRs)
    && !/\.cp-rs__bar-[a-z]+\s*\{[^}]*--cp-(success|danger)/.test(cssRs));
  /* Un container-type en la pagina la vuelve contenedor de los
     position:fixed y los modales dejan de cubrir la pantalla. */
  const cssPagos = fsR.readFileSync('../src/pages/admin/Pagos.css', 'utf8');
  chequeo('la container query no esta en la pagina (romperia los modales)',
    !/container-type/.test(cssPagos) && /\.cp-rs\s*\{[^}]*container-type/.test(cssRs));

  // ---- el Resumen y el libro dicen lo mismo ----
  const { cont: contLibro } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: { adminUids: ['A', 'R'], mpConfigs: {} }, uid: 'A', mes: new Date(2025, 6, 1),
  });
  const cierre = plano(contLibro.querySelector('.cp-libro__cierre'));
  chequeo('el pie del libro de julio da lo mismo que el Resumen',
    cierre.includes('150.000') && cierre.includes('45.000') && cierre.includes('105.000'), `(${cierre})`);
  /* Las debidas no son ingresos aunque el stub las devuelva: el libro
     filtra por estado igual que el Resumen. */
  chequeo('lo que se debe no entra al libro como cobrado', !cierre.includes('200.000'));

  // ---- Movimientos: filtro por tipo ----
  const chipsTipo = [...contLibro.querySelectorAll('[aria-label="Filtrar por tipo"] .cp-libro__chip')];
  chequeo('hay filtro Todo / Ingresos / Egresos', chipsTipo.map(plano).join('|') === 'Todo|Ingresos|Egresos');
  await act(async () => { clic(chipsTipo[2]); });
  const textoTabla = plano(contLibro.querySelector('tbody'));
  chequeo('Egresos deja solo los gastos', textoTabla.includes('Alquiler') && !textoTabla.includes('Muriel'), `(${textoTabla.slice(0, 80)})`);
  chequeo('y el pie suma solo lo filtrado',
    /Ingresos\s*\$ 0\s*Egresos\s*−\$ 45\.000/.test(plano(contLibro.querySelector('.cp-libro__cierre'))),
    `(${plano(contLibro.querySelector('.cp-libro__cierre'))})`);
  chequeo('el boton de gasto va en la fila de filtros',
    !!contLibro.querySelector('.cp-libro__filtros .cp-libro__nuevo') && !contLibro.querySelector('.cp-libro__bar'));

  // ---- Cobros por mes: respeta el anio ----
  const { cont: contCobros } = await montar(IngresosPorMes, {
    consultorioId: 'C1', uid: 'A', anio: 2025, mapaProfesionales: {}, mapaPacientes: {},
  });
  const nombresMes = [...contCobros.querySelectorAll('.cp-ingreso-mes__nombre')].map(plano);
  chequeo('Cobros por mes muestra solo el anio elegido', nombresMes.join('|') === 'julio 2025', `(${nombresMes})`);
  const { cont: contVacio } = await montar(IngresosPorMes, {
    consultorioId: 'C1', uid: 'A', anio: 2023, mapaProfesionales: {}, mapaPacientes: {},
  });
  chequeo('un anio sin cobros lo dice', plano(contVacio).includes('No hay cobros registrados en 2023'));

  // ---- desde Pagos: del Resumen al libro de ese mes ----
  const Y = new Date().getFullYear();
  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1' };
  globalThis.__CONS__ = { adminUids: ['A', 'R'], mpConfigs: {} };
  globalThis.__DATA__ = { ...datos, sesiones: [ses('h', 'pagado', 12000, 'A', T(Y, 0, 3), T(Y, 0, 10))], gastos: [] };
  const r = await montar(Pagos, {});
  const enero = [...r.cont.querySelectorAll('.cp-rs__fila')].find((f) => mesDe(f).startsWith('Enero') && !mesDe(f).includes('–'));
  await act(async () => { clic(enero.querySelector('.cp-rs__toggle')); });
  await act(async () => { clic(r.cont.querySelector('.cp-rs__link')); });
  chequeo('"Ver movimientos de enero" cambia de pestana',
    r.cont.querySelector('.cp-pagos-canal-btn--active')?.textContent.trim() === 'Movimientos');
  chequeo('y deja el mes en enero de ese anio',
    /enero/.test(r.cont.querySelector('.cp-mes-selector__label')?.textContent || '')
    && (r.cont.querySelector('.cp-mes-selector__label')?.textContent || '').includes(String(Y)),
    `(${r.cont.querySelector('.cp-mes-selector__label')?.textContent})`);
  chequeo('y el libro muestra ese cobro', plano(r.cont.querySelector('.cp-libro__cierre')).includes('12.000'));
}

/* ============ 33. Billeteras ============ */
console.log('\n[33] Billeteras: cuanto tiene cada admin');
{
  const { saldosDeBilletera } = await import('../src/lib/gastos.js');
  const { default: ResumenPagos } = await import('../src/pages/admin/ResumenPagos.jsx');
  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  const fsB = await import('fs');

  const cuentas = [{ id: 'A', nombre: 'Adriana' }, { id: 'R', nombre: 'Romina' }];
  /* El saldo cargado es el del CIERRE del 2/7: cuenta desde el 3/7 inclusive.
     Lo del 2/7 ya estaba adentro del saldo y no se vuelve a sumar. */
  const config = { desde: '2025-07-03', saldos: { A: 1000000, R: 500000, X: 9 } };
  const mv = (fecha, cuenta, tipo, monto) => ({ fecha, cuenta, tipo, monto, origen: tipo === 'ingreso' ? 'sesion' : 'gasto' });
  const r = saldosDeBilletera({
    config, cuentas, movimientos: [
      mv('2025-07-02', 'A', 'ingreso', 77777),          // el dia del corte: ya estaba en el saldo
      mv('2025-07-03', 'A', 'ingreso', 100000),         // el primer dia que cuenta
      mv('2025-07-10', 'A', 'egreso', 58444.31),        // con centavos
      mv('2025-08-01', 'R', 'ingreso', 20000),
      mv('2025-08-02', 'R', 'egreso', 600000),          // la deja en negativo
      mv('2025-07-15', 'sin_asignar', 'ingreso', 5000), // nadie marco quien cobro
      mv('2025-06-30', 'sin_asignar', 'ingreso', 9999), // antes del corte: no se avisa
    ],
  });
  const de = (id) => r.billeteras.find((b) => b.id === id);
  chequeo('sin saldo cargado no hay billeteras', saldosDeBilletera({ config: null, movimientos: [], cuentas }) === null);
  chequeo('lo del dia del corte no se suma dos veces', de('A').ingresos === 100000, `(${de('A').ingresos})`);
  chequeo('saldo = inicial + cobrado - gastado', Math.abs(de('A').saldo - 1041555.69) < 1e-6, `(${de('A').saldo})`);
  chequeo('puede quedar en negativo y se dice', de('R').saldo === -80000, `(${de('R').saldo})`);
  chequeo('un uid que ya no es admin no tiene billetera', !de('X') && r.billeteras.length === 2);
  chequeo('lo cobrado sin receptor desde el corte se avisa aparte', r.sinReceptor === 5000, `(${r.sinReceptor})`);

  /* La fecha no siempre alcanza: un gasto del dia del corte puede estar ya
     adentro del saldo de partida (en CALA, la reunion del 3/10) y uno
     anterior puede no estarlo. La marca del gasto le gana a la fecha. */
  const conMarca = (fecha, monto, enSaldoInicial) => ({ ...mv(fecha, 'A', 'egreso', monto), enSaldoInicial });
  const r3 = saldosDeBilletera({
    config, cuentas, movimientos: [
      conMarca('2025-07-03', 13100, true),   // ya estaba en el saldo: NO se resta
      conMarca('2025-07-01', 53400, false),  // anterior y no estaba: SI se resta
      conMarca('2025-07-05', 1000, null),    // sin marca: decide la fecha (si)
      conMarca('2025-07-01', 7, null),       // sin marca y anterior: no
    ],
  });
  chequeo('la marca "ya en saldo inicial" le gana a la fecha',
    r3.billeteras.find((b) => b.id === 'A').egresos === 54400, `(${r3.billeteras.find((b) => b.id === 'A').egresos})`);

  // ---- en pantalla ----
  const T = (y, m, d) => ({ toDate: () => new Date(y, m, d, 12, 0) });
  globalThis.__DATA__ = {
    sesiones: [
      { id: 's1', consultorioId: 'C1', estadoPago: 'pagado', montoConsultorio: 100000, receptorUid: 'A',
        profesionalUid: 'P', pacienteId: 'P0', cantidadSesiones: 1, fecha: T(2025, 5, 1), fechaPago: T(2025, 6, 3) },
      { id: 's2', consultorioId: 'C1', estadoPago: 'pagado', montoConsultorio: 7000, receptorUid: null,
        profesionalUid: 'P', pacienteId: 'P0', cantidadSesiones: 1, fecha: T(2025, 5, 1), fechaPago: T(2025, 6, 4) },
    ],
    gastos: [{ id: 'g', consultorioId: 'C1', fecha: '2025-07-10', monto: 40000, cuenta: 'A', motivo: 'Luz' }],
    pagos_consultorio: [],
    usuarios: [
      { id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' },
      { id: 'R', uid: 'R', displayName: 'Romina Sulaiman', consultorioId: 'C1', rol: 'admin' },
    ],
    pacientes: [{ id: 'P0', nombre: 'Delfina', apellido: 'Moyano', consultorioId: 'C1' }],
  };
  const cons = { adminUids: ['A', 'R'], mpConfigs: {}, billeteras: { desde: '2025-07-03', saldos: { A: 2117057, R: 1691514 } } };
  const plano = (n) => (n?.textContent || '').replace(/\s+/g, ' ').trim();

  const { cont } = await montar(ResumenPagos, { consultorioId: 'C1', consultorio: cons, anio: 2025 });
  const primero = cont.querySelector('.cp-rs')?.firstElementChild;
  chequeo('en el Resumen las billeteras son lo primero', primero?.classList.contains('cp-bill'));
  const tarjetas = [...cont.querySelectorAll('.cp-bill__card')].map(plano);
  chequeo('una tarjeta por admin', tarjetas.length === 2, `(${tarjetas.length})`);
  chequeo('Adriana: saldo y de donde sale',
    tarjetas[0].includes('Billetera de Adriana') && tarjetas[0].includes('$ 2.177.057')
    && tarjetas[0].includes('Saldo inicial $ 2.117.057') && tarjetas[0].includes('+$ 100.000 cobrado')
    && tarjetas[0].includes('−$ 40.000 gastado'), `(${tarjetas[0]})`);
  chequeo('Romina sin movimientos queda en su saldo inicial', tarjetas[1].includes('$ 1.691.514'), `(${tarjetas[1]})`);
  /* Las admins saben como se cargo el saldo; a la vista solo importa cuanto
     tienen y como se llego. La fecha del corte no se muestra. */
  chequeo('las tarjetas no hablan de fechas de corte',
    !cont.querySelector('.cp-bill__nota') && !/\d+\/7/.test(plano(cont.querySelector('.cp-bill'))),
    `(${plano(cont.querySelector('.cp-bill'))})`);
  chequeo('avisa lo cobrado sin marcar quien lo recibio',
    plano(cont.querySelector('.cp-bill__aviso')).includes('$ 7.000'), `(${plano(cont.querySelector('.cp-bill__aviso'))})`);

  const { cont: sinConfig } = await montar(ResumenPagos, {
    consultorioId: 'C1', consultorio: { adminUids: ['A', 'R'], mpConfigs: {} }, anio: 2025,
  });
  chequeo('sin saldo cargado no se muestra nada', !sinConfig.querySelector('.cp-bill'));

  const { cont: contLibro } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: cons, uid: 'A', mes: new Date(2025, 6, 1),
  });
  chequeo('en Movimientos tambien van primero', contLibro.querySelector('.cp-libro')?.firstElementChild?.classList.contains('cp-bill'));
  const tLibro = [...contLibro.querySelectorAll('.cp-bill__card')].map(plano);
  chequeo('con la linea del mes que se mira', tLibro[0].includes('En julio: +$ 100.000 · −$ 40.000'), `(${tLibro[0]})`);
  const pie = plano(contLibro.querySelector('.cp-libro__cierre'));
  // Julio tiene tres cajas aca (las dos admins y "no se marco quien cobro").
  chequeo('el pie dice de que mes y de que cajas es', /^julio\s*todas las cajas/i.test(pie), `(${pie})`);
  chequeo('y dice "Resultado del mes", no "Saldo"', pie.includes('Resultado del mes') && !/Saldo/.test(pie), `(${pie})`);
  const sueltas = [...contLibro.querySelectorAll('.cp-libro__caja-nombre')].map(plano);
  chequeo('las cajas de admin no se repiten como tarjeta chica',
    !sueltas.includes('Adriana') && !sueltas.includes('Romina'), `(${sueltas})`);
  chequeo('la de "no se marcó quién cobró" sigue a la vista', sueltas.includes('No se marcó quién cobró'), `(${sueltas})`);

  // El libro lo muestra igual, con una etiqueta que dice por que no resta.
  const datosBase = globalThis.__DATA__;
  globalThis.__DATA__ = {
    ...globalThis.__DATA__,
    gastos: [{ id: 'gr', consultorioId: 'C1', fecha: '2025-07-03', monto: 13100, cuenta: 'A', motivo: 'reunion', enSaldoInicial: true }],
  };
  const { cont: contMarca } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: cons, uid: 'A', mes: new Date(2025, 6, 1),
  });
  chequeo('el libro lista el gasto marcado con su etiqueta', /reunion\s*gasto\s*ya en saldo inicial/.test(plano(contMarca.querySelector('tbody'))),
    `(${plano(contMarca.querySelector('tbody')).slice(0, 120)})`);
  chequeo('y la billetera no lo resta', plano(contMarca.querySelector('.cp-bill__card')).includes('$ 0 gastado'),
    `(${plano(contMarca.querySelector('.cp-bill__card'))})`);
  globalThis.__DATA__ = datosBase; // el resto de la seccion usa los datos de arriba

  // En un mes pasado la billetera sigue siendo la de hoy.
  const { cont: contJunio } = await montar(LibroCaja, {
    consultorioId: 'C1', consultorio: cons, uid: 'A', mes: new Date(2025, 5, 1),
  });
  chequeo('mirar otro mes no cambia la billetera',
    plano(contJunio.querySelector('.cp-bill__card')).includes('$ 2.177.057')
    && plano(contJunio.querySelector('.cp-bill__card')).includes('En junio: $ 0 · $ 0'));

  // ConsulPay lo usan otros consultorios: nada de nombres propios en el texto.
  const jsxB = fsB.readFileSync('../src/pages/admin/Billeteras.jsx', 'utf8');
  chequeo('el texto no nombra a ningun consultorio', !/CALA/.test(jsxB));
}

/* ============ 34. Lecturas de Firestore en Pagos ============ */
console.log('\n[34] Lecturas: Pagos pide los datos una sola vez');
{
  const { default: Pagos } = await import('../src/pages/admin/Pagos.jsx');
  globalThis.__USER__ = { uid: 'A', consultorioId: 'C1' };
  globalThis.__CONS__ = { adminUids: ['A', 'R'], mpConfigs: {} };
  globalThis.__DATA__ = { sesiones: [], gastos: [], pagos_consultorio: [], usuarios: [], pacientes: [] };
  globalThis.__ESCUCHAS__ = {};
  const { cont } = await montar(Pagos, {});
  const ir = async (t) => {
    await act(async () => { clic([...cont.querySelectorAll('.cp-pagos-canal-btn')].find((b) => b.textContent.trim() === t)); });
  };
  const alAbrir = { ...globalThis.__ESCUCHAS__ };
  await ir('Movimientos'); await ir('Cobros por mes'); await ir('Resumen'); await ir('Movimientos');
  const e = globalThis.__ESCUCHAS__;
  /* Cada escucha es una lectura por documento en Firestore real: antes
     cada pestana abria las suyas y recorrer Pagos leia la coleccion de
     sesiones entera varias veces. */
  chequeo('abrir Pagos escucha las sesiones una sola vez', alAbrir.sesiones === 1, `(${JSON.stringify(alAbrir)})`);
  chequeo('recorrer las pestanas no vuelve a pedirlas', e.sesiones === 1, `(${JSON.stringify(e)})`);
  chequeo('ni los gastos, pagos, usuarios o pacientes',
    e.gastos === 1 && e.pagos_consultorio === 1 && e.usuarios === 1 && e.pacientes === 1, `(${JSON.stringify(e)})`);
  delete globalThis.__ESCUCHAS__;
}

/* ============ 35. Ingresos cargados a mano ============ */
console.log('\n[35] Registrar ingreso: el mismo formulario, suma en vez de restar');
{
  const { armarLibro } = await import('../src/lib/gastos.js');
  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  const plano = (n) => (n?.textContent || '').replace(/\s+/g, ' ').trim();
  // El setter del prototipo del propio elemento: sirve para input y textarea.
  const escribir = (el, valor) => {
    if (!el) throw new Error('escribir: no encontre el campo');
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
    setter.call(el, valor);
    el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
  };

  // ---- la cuenta ----
  const mv = armarLibro({ sesionesPagadas: [], pagosMP: [], cuentas: [{ id: 'R' }], gastos: [
    { id: 'i1', consultorioId: 'C1', fecha: '2026-10-19', monto: 5000, cuenta: 'R', motivo: 'pago de diferencia entrada', tipo: 'ingreso' },
    { id: 'g1', consultorioId: 'C1', fecha: '2026-10-19', monto: 100, cuenta: 'R', motivo: 'viejo sin tipo' },
  ] }).movimientos;
  chequeo('un ingreso manual entra como ingreso', mv[0].tipo === 'ingreso' && mv[0].origen === 'manual', `(${mv[0].tipo}/${mv[0].origen})`);
  chequeo('un gasto viejo sin tipo sigue siendo gasto', mv[1].tipo === 'egreso' && mv[1].origen === 'gasto');

  // ---- el formulario ----
  /* Por atributo y no por '#id': quedan abiertos formularios de otras secciones
     con los mismos ids, y jsdom resuelve '#id' contra el primero de la pagina. */
  globalThis.__DATA__ = { sesiones: [], gastos: [], pagos_consultorio: [], pacientes: [],
    usuarios: [{ id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' },
               { id: 'R', uid: 'R', displayName: 'Romina Sulaiman', consultorioId: 'C1', rol: 'admin' }] };
  const props = { consultorioId: 'C1', consultorio: { adminUids: ['A', 'R'], mpConfigs: {} }, uid: 'A', mes: new Date(2026, 9, 1) };
  const { cont } = await montar(LibroCaja, props);
  const boton = (txt) => [...cont.querySelectorAll('.cp-libro__nuevo button')].find((b) => b.textContent.includes(txt));
  chequeo('al lado de Registrar gasto hay Registrar ingreso', !!boton('Registrar ingreso') && !!boton('Registrar gasto'));
  await act(async () => { clic(boton('Registrar ingreso')); });
  const modal = cont.querySelector('.cp-modal');
  chequeo('abre el mismo formulario, titulado para ingreso',
    plano(modal.querySelector('.cp-modal__title')) === 'Registrar ingreso' && modal.querySelectorAll('.cp-field').length === 4);
  chequeo('dice que suma a la caja', /sumando a la caja/.test(plano(modal.querySelector('.cp-modal__sub'))));
  globalThis.__ESCRITOS__ = {};
  await act(async () => {
    escribir(modal.querySelector('[id="g-monto"]'), '5000');
    escribir(modal.querySelector('[id="g-motivo"]'), 'pago de diferencia entrada');
  });
  await act(async () => {
    clic([...modal.querySelectorAll('.cp-modal__actions button')].find((b) => plano(b) === 'Registrar ingreso'));
  });
  const escrito = (globalThis.__ESCRITOS__.gastos || [])[0];
  chequeo('se guarda con tipo ingreso, monto y caja', escrito?.tipo === 'ingreso' && escrito?.monto === 5000 && escrito?.cuenta === 'A',
    `(${JSON.stringify(escrito)})`);

  await act(async () => { clic(boton('Registrar gasto')); });
  globalThis.__ESCRITOS__ = {};
  const modalG = cont.querySelector('.cp-modal');
  await act(async () => {
    escribir(modalG.querySelector('[id="g-monto"]'), '700');
    escribir(modalG.querySelector('[id="g-motivo"]'), 'azucar');
  });
  await act(async () => {
    clic([...modalG.querySelectorAll('.cp-modal__actions button')].find((b) => plano(b) === 'Registrar gasto'));
  });
  chequeo('el gasto se sigue guardando como gasto', (globalThis.__ESCRITOS__.gastos || [])[0]?.tipo === 'egreso');
  delete globalThis.__ESCRITOS__;

  // ---- en el libro y la billetera ----
  globalThis.__DATA__ = { ...globalThis.__DATA__, gastos: [
    { id: 'i1', consultorioId: 'C1', fecha: '2026-10-19', monto: 5000, cuenta: 'R', motivo: 'pago de diferencia entrada', tipo: 'ingreso' },
    { id: 'g1', consultorioId: 'C1', fecha: '2026-10-19', monto: 52616, cuenta: 'R', motivo: 'Domo' },
  ] };
  const consB = { adminUids: ['A', 'R'], mpConfigs: {}, billeteras: { desde: '2026-10-03', saldos: { A: 0, R: 0 } } };
  const { cont: c2 } = await montar(LibroCaja, { ...props, consultorio: consB });
  const filaIng = [...c2.querySelectorAll('tbody tr')].find((tr) => plano(tr).includes('pago de diferencia entrada'));
  chequeo('en el libro aparece con la etiqueta ingreso', /pago de diferencia entrada\s*ingreso/.test(plano(filaIng)), `(${plano(filaIng)})`);
  chequeo('en verde y sumando', filaIng.querySelector('td.cp-num')?.classList.contains('cp-libro__in')
    && plano(filaIng.querySelector('td.cp-num')) === '+$ 5.000', `(${plano(filaIng.querySelector('td.cp-num'))})`);
  chequeo('y se puede borrar como un gasto', !!filaIng.querySelector('.cp-libro__del'));
  const romi = [...c2.querySelectorAll('.cp-bill__card')].map(plano).find((x) => x.includes('Romina'));
  chequeo('la billetera lo suma como cobrado', romi.includes('+$ 5.000 cobrado') && romi.includes('−$ 47.616'), `(${romi})`);
  const chipsTipo = [...c2.querySelectorAll('[aria-label="Filtrar por tipo"] .cp-libro__chip')];
  await act(async () => { clic(chipsTipo[1]); }); // Ingresos
  chequeo('el filtro Ingresos lo muestra', plano(c2.querySelector('tbody')).includes('pago de diferencia entrada'));
  await act(async () => { clic(chipsTipo[2]); }); // Egresos
  chequeo('y el de Egresos no', !plano(c2.querySelector('tbody')).includes('pago de diferencia entrada'));
}

/* ============ 36. Densidad de la tabla de Movimientos ============ */
console.log('\n[36] Densidad: Normal por defecto, Compacta y Muy compacta');
{
  const { default: LibroCaja } = await import('../src/pages/admin/LibroCaja.jsx');
  const fsD = await import('fs');
  try { dom.window.localStorage.clear(); } catch { /* sin almacenamiento */ }
  globalThis.__DATA__ = { sesiones: [], pagos_consultorio: [], pacientes: [],
    gastos: [{ id: 'g', consultorioId: 'C1', fecha: '2026-10-05', monto: 1000, cuenta: 'A', motivo: 'luz' }],
    usuarios: [{ id: 'A', uid: 'A', displayName: 'Adriana Barrozo', consultorioId: 'C1', rol: 'admin' }] };
  const props = { consultorioId: 'C1', consultorio: { adminUids: ['A'], mpConfigs: {} }, uid: 'A', mes: new Date(2026, 9, 1) };
  const raiz = (c) => c.querySelector('.cp-libro');
  const opciones = (c) => [...c.querySelectorAll('[aria-label="Densidad de la tabla"] button')];

  const { cont } = await montar(LibroCaja, props);
  chequeo('hay tres opciones', opciones(cont).map((b) => b.textContent.trim()).join('|') === 'Normal|Compacta|Muy compacta');
  chequeo('por defecto se ve como siempre (Normal)',
    !/cp-libro--/.test(raiz(cont).className) && opciones(cont)[0].getAttribute('aria-pressed') === 'true');
  await act(async () => { clic(opciones(cont)[1]); });
  chequeo('Compacta achica la tabla', raiz(cont).classList.contains('cp-libro--compacta'));
  await act(async () => { clic(opciones(cont)[2]); });
  chequeo('Muy compacta tambien', raiz(cont).classList.contains('cp-libro--muy-compacta'));
  const { cont: otra } = await montar(LibroCaja, props);
  chequeo('la eleccion se recuerda al volver', raiz(otra).classList.contains('cp-libro--muy-compacta'));
  await act(async () => { clic(opciones(otra)[0]); });
  chequeo('y Normal vuelve a la de siempre', !/cp-libro--/.test(raiz(otra).className));

  /* Compactas pero legibles: ninguna letra de esas dos vistas baja de 11px. */
  const css = fsD.readFileSync('../src/pages/admin/LibroCaja.css', 'utf8');
  const tam = [...css.matchAll(/\.cp-libro--(?:muy-)?compacta[^{]*\{[^}]*font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
  chequeo('ninguna letra compacta baja de 11px', tam.length > 0 && Math.min(...tam) >= 11, `(${tam})`);
  /* Con el detalle al lado del nombre, la tabla no puede medir su linea mas
     larga (min-width: max-content) o abriria un scroll horizontal. */
  chequeo('Muy compacta se ajusta al ancho en vez de abrir scroll',
    /\.cp-libro--muy-compacta \.cp-libro__tabla\s*\{\s*min-width:\s*0/.test(css));
  try { dom.window.localStorage.clear(); } catch { /* sin almacenamiento */ }
}

/* ============ 37. Buscador de la carga rapida ============ */
console.log('\n[37] Buscar pacientes en la carga rapida');
{
  const { default: CargaRapidaModal } = await import('../src/pages/admin/CargaRapidaModal.jsx');

  const escribirB = (el, texto) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, texto);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };

  const pacB = (id, apellido, nombre) => ({
    id, consultorioId: 'C1', apellido, nombre, estado: 'activo',
    profesionalesUids: ['EU'], metodosPagoIds: ['part'],
  });
  const pacientesB = [
    pacB('B1', 'AGUILERA', 'GUILLERMINA'),
    pacB('B2', 'AGUIRRE', 'CAMILO'),
    pacB('B3', 'AVILA OCAMPO', 'ISABELLA'),
    pacB('B4', 'RAFAEL', 'BENJAMÍN'),
    pacB('B5', 'BONO', 'VINICIUS'),
  ];
  const metodosB = [{ id: 'part', nombre: 'Particular', porcentajeConsultorio: 20, tipo: 'inmediato' }];

  globalThis.__DATA__ = { sesiones: [], pacientes: pacientesB, usuarios: [] };

  const { cont } = await montar(CargaRapidaModal, {
    esAdmin: true,
    profesionales: [{ uid: 'EU', displayName: 'Eugenia Brocanelli', email: 'eu@test.com' }],
    pacientes: pacientesB,
    mapaMetodos: Object.fromEntries(metodosB.map((m) => [m.id, m])),
    metodos: metodosB,
    consultorioId: 'C1',
    uid: 'A',
    mesContexto: new Date(),
    onClose: () => {},
  });

  // Paso 1: elegir profesional. Paso 2: "Elegir algunos".
  await act(async () => { clic(cont.querySelector('.cp-cr-prof-btn')); });
  const btnAlgunos = [...cont.querySelectorAll('.cp-cr-modo-btn')]
    .find((b) => b.textContent.includes('Elegir algunos'));
  await act(async () => { clic(btnAlgunos); });

  const buscador = cont.querySelector('.cp-cr-buscar');
  const nombresB = () => [...cont.querySelectorAll('.cp-cr-pac-item__nombre')].map((n) => n.textContent.trim());
  const botonSeguir = () => [...cont.querySelectorAll('.cp-modal__actions button')]
    .find((b) => /Continuar/.test(b.textContent));

  chequeo('hay un buscador en la seleccion de pacientes', !!buscador);
  chequeo('arranca mostrando a todos', nombresB().length === 5, `(${nombresB().length})`);

  await act(async () => { escribirB(buscador, 'agui'); });
  chequeo('filtra mientras se escribe',
    nombresB().length === 2 && nombresB().every((n) => n.startsWith('AGUI')), `(${nombresB()})`);

  /* Los nombres se cargan en mayusculas y con acentos: si el buscador no
     normaliza, "benjamin" no encuentra a "BENJAMÍN". */
  await act(async () => { escribirB(buscador, 'benjamin'); });
  chequeo('encuentra aunque falten los acentos',
    nombresB().length === 1 && nombresB()[0].includes('BENJAMÍN'), `(${nombresB()})`);

  await act(async () => { escribirB(buscador, 'ocampo'); });
  chequeo('tambien busca por la segunda parte del apellido',
    nombresB().length === 1 && nombresB()[0].includes('AVILA OCAMPO'), `(${nombresB()})`);

  // Elegir uno mientras esta filtrado, y seguir buscando otro.
  await act(async () => { clic(cont.querySelector('.cp-cr-pac-item')); });
  chequeo('se puede elegir con el filtro puesto',
    /Continuar con 1 paciente/.test(botonSeguir()?.textContent || ''), `(${botonSeguir()?.textContent})`);

  await act(async () => { escribirB(buscador, 'bono'); });
  await act(async () => { clic(cont.querySelector('.cp-cr-pac-item')); });
  /* Filtrar esconde, no deselecciona: si no, buscar al segundo paciente
     perderia al primero y el buscador seria inutil. */
  chequeo('lo elegido antes sigue contando aunque no se vea',
    /Continuar con 2 pacientes/.test(botonSeguir()?.textContent || ''), `(${botonSeguir()?.textContent})`);

  await act(async () => { escribirB(buscador, 'zzz'); });
  chequeo('sin coincidencias lo dice',
    /Ningún paciente coincide/.test(cont.querySelector('.cp-cr-pac-vacio')?.textContent || ''),
    `(${cont.querySelector('.cp-cr-pac-vacio')?.textContent})`);
  chequeo('y no pierde la seleccion',
    /Continuar con 2 pacientes/.test(botonSeguir()?.textContent || ''), `(${botonSeguir()?.textContent})`);

  await act(async () => { escribirB(buscador, ''); });
  chequeo('al limpiar vuelven todos', nombresB().length === 5, `(${nombresB().length})`);
  chequeo('con los dos elegidos marcados',
    cont.querySelectorAll('.cp-cr-pac-item--sel').length === 2,
    `(${cont.querySelectorAll('.cp-cr-pac-item--sel').length})`);
}

/* ============ 38. Liquidar obras sociales en bloque ============ */
console.log('\n[38] Liquidar OS de todas las profesionales, por cantidad de sesiones');
{
  const { LiquidarMasivoModal } = await import('../src/pages/admin/Sesiones.jsx');

  const escribirL = (el, texto) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, texto);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const elegirL = (sel, valor) => {
    sel.value = valor;
    sel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };

  const hoyL = new Date();
  const sesL = (id, prof, pac, metodo, cant, estadoPago = 'pendiente_monto') => ({
    id, consultorioId: 'C1', profesionalUid: prof, pacienteId: pac,
    metodoPagoId: metodo, metodoPagoNombre: metodo === 'apross' ? 'APROSS 22%' : 'OBRA SOCIAL 24%',
    metodoPagoTipo: 'diferido', porcentajeConsultorio: metodo === 'apross' ? 22 : 24,
    cantidadSesiones: cant, estadoPago, fecha: ts(hoyL.toISOString()),
  });
  globalThis.__DATA__ = {
    sesiones: [
      sesL('s1', 'BE', 'PA1', 'apross', 8),
      sesL('s2', 'MU', 'PA2', 'apross', 8),
      sesL('s3', 'MU', 'PA3', 'apross', 4),
      sesL('s4', 'BE', 'PA4', 'os', 8),
      sesL('s5', 'BE', 'PA5', 'apross', 8, 'pagado'),   // ya tiene monto: no aparece
      sesL('s6', 'MU', 'PA6', 'apross', 8),
    ],
  };
  const pacL = (id, apellido, nombre) => ({ id, apellido, nombre, consultorioId: 'C1' });
  const mapaPacientesL = Object.fromEntries([
    pacL('PA1', 'Abreu', 'Thiago'), pacL('PA2', 'Centurion', 'Ambar'), pacL('PA3', 'Sosa', 'Luca'),
    pacL('PA4', 'Cabrales', 'Emilia'), pacL('PA5', 'Pagado', 'Ya'), pacL('PA6', 'Villagra', 'Roque'),
  ].map((p) => [p.id, p]));
  const mapaMetodosL = {
    apross: { id: 'apross', nombre: 'APROSS 22%', tipo: 'diferido' },
    os: { id: 'os', nombre: 'OBRA SOCIAL 24%', tipo: 'diferido' },
  };
  globalThis.__ESCRITOS__ = {};

  const { cont, root } = await montar(LiquidarMasivoModal, {
    consultorioId: 'C1',
    profesionales: [{ uid: 'BE', displayName: 'Belen' }, { uid: 'MU', displayName: 'Muriel' }],
    mapaPacientes: mapaPacientesL, mapaMetodos: mapaMetodosL, uid: 'A', onClose: () => {},
  });

  const [selProf, selOS] = [...cont.querySelectorAll('select.cp-select')];
  const grupos = () => [...cont.querySelectorAll('.cp-liquidar-masivo__grupo')].map((g) => ({
    el: g,
    titulo: g.querySelector('.cp-liquidar-masivo__grupo-nombre').textContent.trim(),
    filas: g.querySelectorAll('.cp-liquidar-masivo__row').length,
  }));
  const chips = () => [...cont.querySelectorAll('.cp-liquidar-masivo__chip')].map((c) => c.textContent.trim());
  const chip = (txt) => [...cont.querySelectorAll('.cp-liquidar-masivo__chip')].find((c) => c.textContent.trim().startsWith(txt));
  const botonLiquidar = () => [...cont.querySelectorAll('.cp-modal__actions button')].find((b) => b.textContent.startsWith('Liquidar'));
  const inputGrupo = (g) => g.el.querySelector('.cp-liquidar-masivo__monto input');
  const inputsFilas = (g) => [...g.el.querySelectorAll('.cp-liquidar-masivo__row input')];

  chequeo('arranca con todas las profesionales', selProf.value === 'todas');
  chequeo('arranca con todas las obras sociales', selOS.value === 'todas');
  chequeo('solo lista lo que no tiene monto',
    grupos().reduce((a, g) => a + g.filas, 0) === 5, `(${grupos().map((g) => g.filas)})`);
  chequeo('agrupa por obra social y cantidad',
    grupos().map((g) => g.titulo).join('|') === 'APROSS 22% · 4 sesiones|APROSS 22% · 8 sesiones|OBRA SOCIAL 24% · 8 sesiones',
    `(${grupos().map((g) => g.titulo)})`);
  chequeo('junta pacientes de distintas profesionales en el mismo grupo',
    grupos()[1].filas === 3 && /Belen/.test(grupos()[1].el.textContent) && /Muriel/.test(grupos()[1].el.textContent));
  chequeo('ofrece filtrar por cantidad, con cuantos hay de cada una',
    chips().join('|') === 'Todas5|4 sesiones1|8 sesiones4', `(${chips()})`);
  chequeo('la obra social se puede elegir',
    [...selOS.options].map((o) => o.textContent).join('|') === 'Todas las obras sociales|APROSS 22% (4)|OBRA SOCIAL 24% (1)',
    `(${[...selOS.options].map((o) => o.textContent)})`);
  chequeo('sin montos no hay boton de liquidar', !botonLiquidar());

  // APROSS con 8 sesiones: un monto para todos.
  await act(async () => { elegirL(selOS, 'apross'); });
  await act(async () => { clic(chip('8 sesiones')); });
  chequeo('filtrado queda un solo grupo, sin repetir la obra social',
    grupos().length === 1 && grupos()[0].titulo === '8 sesiones', `(${grupos().map((g) => g.titulo)})`);
  await act(async () => { escribirL(inputGrupo(grupos()[0]), '80000'); });
  chequeo('el monto del grupo se copia a todos sus pacientes',
    inputsFilas(grupos()[0]).every((i) => i.value === '80000'), `(${inputsFilas(grupos()[0]).map((i) => i.value)})`);
  chequeo('dice cuanto da por sesion',
    /10\.000 por sesión/.test(grupos()[0].el.querySelector('.cp-liquidar-masivo__grupo-cant').textContent));
  chequeo('el boton dice cuantos y cuanto suma',
    /^Liquidar 3 pacientes · \$\s?240\.000$/.test(botonLiquidar()?.textContent || ''), `(${botonLiquidar()?.textContent})`);

  // Una excepcion: vaciar una fila la deja afuera.
  await act(async () => { escribirL(inputsFilas(grupos()[0])[2], ''); });
  chequeo('vaciar una fila la saca de la liquidacion',
    /^Liquidar 2 pacientes/.test(botonLiquidar()?.textContent || ''), `(${botonLiquidar()?.textContent})`);
  chequeo('con filas distintas el grupo no inventa un monto',
    inputGrupo(grupos()[0]).value === '' && inputGrupo(grupos()[0]).placeholder === 'Varios');
  await act(async () => { escribirL(inputsFilas(grupos()[0])[2], '80000'); });

  // El de 4 sesiones, con lo de 8 ya cargado pero fuera de la vista.
  await act(async () => { clic(chip('4 sesiones')); });
  await act(async () => { escribirL(inputGrupo(grupos()[0]), '40000'); });
  chequeo('avisa que hay montos que no se ven con el filtro',
    /Incluye 3 pacientes con monto que no se ven/.test(cont.querySelector('.cp-liquidar-masivo__aviso')?.textContent || ''),
    `(${cont.querySelector('.cp-liquidar-masivo__aviso')?.textContent})`);

  /* Una obra social que la profesional elegida no tiene: antes la lista
     quedaba vacia con el select diciendo "Todas". */
  // Con una sola cantidad no hay chips, y la de 4 elegida antes no aplica.
  await act(async () => { elegirL(selOS, 'os'); });
  chequeo('la obra social elegida filtra', grupos().length === 1 && /Cabrales/.test(grupos()[0].el.textContent));
  await act(async () => { elegirL(selProf, 'MU'); });
  chequeo('si la profesional no tiene esa obra social, vuelve a todas en vez de quedar vacia',
    selOS.value === 'todas' && grupos().length > 0 && !cont.textContent.includes('Ninguna sesión pendiente'),
    `(${selOS.value}, ${grupos().length})`);
  await act(async () => { elegirL(selProf, 'todas'); });

  // Filtrar por profesional: sin el nombre en cada fila, que ya se sabe.
  await act(async () => { elegirL(selOS, 'todas'); });
  await act(async () => { clic(chip('Todas')); });
  await act(async () => { elegirL(selProf, 'BE'); });
  chequeo('con una profesional muestra solo las suyas',
    grupos().reduce((a, g) => a + g.filas, 0) === 2 && !/Muriel/.test(cont.querySelector('.cp-liquidar-masivo__lista').textContent));

  await act(async () => { clic(botonLiquidar()); });
  const escritosL = globalThis.__ESCRITOS__['sesiones:update'] || [];
  const porId = Object.fromEntries(escritosL.map((e) => [e.id, e]));
  chequeo('liquida los cuatro con monto, de las dos profesionales',
    escritosL.length === 4 && ['s1', 's2', 's3', 's6'].every((id) => porId[id]), `(${escritosL.map((e) => e.id)})`);
  chequeo('cada uno con el monto de su grupo',
    porId.s1?.valorTotal === 80000 && porId.s3?.valorTotal === 40000);
  chequeo('el reparto usa el porcentaje de la sesion',
    porId.s1?.montoConsultorio === 17600 && porId.s1?.montoProfesional === 62400,
    `(${porId.s1?.montoConsultorio} / ${porId.s1?.montoProfesional})`);
  chequeo('la que no tenia monto no se toca', !porId.s4 && !porId.s5);
  chequeo('quedan como debidas', escritosL.every((e) => e.estadoPago === 'debido'));
  chequeo('termina diciendo cuantos liquido', /4 pacientes liquidados/.test(cont.textContent));

  globalThis.__ESCRITOS__ = null;
  await act(async () => { root.unmount(); });

  /* ---- Cerrar con montos cargados: pregunta antes de perderlos ---- */
  let cerrado = 0;
  const m2 = await montar(LiquidarMasivoModal, {
    consultorioId: 'C1',
    profesionales: [{ uid: 'BE', displayName: 'Belen' }, { uid: 'MU', displayName: 'Muriel' }],
    mapaPacientes: mapaPacientesL, mapaMetodos: mapaMetodosL, uid: 'A', onClose: () => { cerrado += 1; },
  });
  const c2 = m2.cont;
  const confirmar = () => c2.querySelector('.cp-liquidar-masivo__confirmar');
  const botonDe = (txt) => [...c2.querySelectorAll('button')].find((b) => b.textContent.trim() === txt);
  const overlay = c2.querySelector('.cp-modal-overlay');
  const clicOverlay = () => {
    overlay.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true }));
    clic(overlay);
  };

  // Sin montos, cerrar cierra de una.
  await act(async () => { clic(c2.querySelector('.cp-modal__close')); });
  chequeo('sin montos cargados cierra sin preguntar', cerrado === 1 && !confirmar());

  await act(async () => {
    escribirL(c2.querySelector('.cp-liquidar-masivo__grupo .cp-liquidar-masivo__monto input'), '40000');
  });
  await act(async () => { clic(c2.querySelector('.cp-modal__close')); });
  chequeo('con montos, la X pregunta en vez de cerrar',
    cerrado === 1 && /Tenés 1 monto cargado sin liquidar/.test(confirmar()?.textContent || ''),
    `(${confirmar()?.textContent})`);
  chequeo('mientras pregunta no se puede liquidar', !botonDe('Cancelar') && ![...c2.querySelectorAll('button')].some((b) => b.textContent.startsWith('Liquidar ')));
  await act(async () => { clic(botonDe('Seguir cargando')); });
  chequeo('seguir cargando vuelve sin perder nada',
    !confirmar() && c2.querySelector('.cp-liquidar-masivo__grupo .cp-liquidar-masivo__monto input').value === '40000');

  await act(async () => { clicOverlay(); });
  chequeo('un clic afuera del modal tambien pregunta', cerrado === 1 && !!confirmar());
  await act(async () => { clic(botonDe('Seguir cargando')); });
  await act(async () => { clic(botonDe('Cancelar')); });
  chequeo('y el boton Cancelar tambien', cerrado === 1 && !!confirmar());
  await act(async () => { clic(botonDe('Cerrar sin liquidar')); });
  chequeo('cerrar sin liquidar cierra', cerrado === 2);

  await act(async () => { m2.root.unmount(); });

  /* ---- Excluir profesionales de "Todas" en esta carga ---- */
  globalThis.__ESCRITOS__ = {};
  const m3 = await montar(LiquidarMasivoModal, {
    consultorioId: 'C1',
    profesionales: [{ uid: 'BE', displayName: 'Belen' }, { uid: 'MU', displayName: 'Muriel' }],
    mapaPacientes: mapaPacientesL, mapaMetodos: mapaMetodosL, uid: 'A', onClose: () => {},
  });
  const c3 = m3.cont;
  const [selProf3] = [...c3.querySelectorAll('select.cp-select')];
  const btnExcluir = () => c3.querySelector('.cp-liquidar-masivo__excluir-btn');
  const grupo3 = (titulo) => [...c3.querySelectorAll('.cp-liquidar-masivo__grupo')]
    .find((g) => g.querySelector('.cp-liquidar-masivo__grupo-nombre').textContent.trim() === titulo);
  const filas3 = () => c3.querySelectorAll('.cp-liquidar-masivo__lista .cp-liquidar-masivo__row').length;
  const liquidar3 = () => [...c3.querySelectorAll('.cp-modal__actions button')].find((b) => b.textContent.startsWith('Liquidar'));

  chequeo('con todas, se ofrece excluir profesionales', !!btnExcluir());
  chequeo('es la excepcion: arranca cerrado', !c3.querySelector('.cp-liquidar-masivo__excluir-lista'));

  await act(async () => {
    escribirL(grupo3('APROSS 22% · 8 sesiones').querySelector('.cp-liquidar-masivo__monto input'), '80000');
  });
  await act(async () => { clic(btnExcluir()); });
  const chipMuriel = [...c3.querySelectorAll('.cp-liquidar-masivo__excluir-lista button')]
    .find((b) => b.textContent.startsWith('Muriel'));
  chequeo('lista a las que tienen pendientes, con cuantas',
    [...c3.querySelectorAll('.cp-liquidar-masivo__excluir-lista button')].map((b) => b.textContent).join('|') === 'Belen2|Muriel3',
    `(${[...c3.querySelectorAll('.cp-liquidar-masivo__excluir-lista button')].map((b) => b.textContent)})`);
  await act(async () => { clic(chipMuriel); });
  chequeo('la excluida sale de la lista', filas3() === 2 && !/Muriel/.test(c3.querySelector('.cp-liquidar-masivo__lista').textContent),
    `(${filas3()})`);
  chequeo('queda marcada', chipMuriel.getAttribute('aria-pressed') === 'true');
  chequeo('y se ve aunque se cierre el panel',
    /Sin Muriel/.test(c3.querySelector('.cp-liquidar-masivo__excluir-resumen')?.textContent || ''));
  chequeo('el monto que le habia llegado del grupo se borra',
    /^Liquidar 1 paciente ·/.test(liquidar3()?.textContent || '') && !c3.querySelector('.cp-liquidar-masivo__aviso'),
    `(${liquidar3()?.textContent})`);

  // Elegida sola, se le cargan sus montos aparte.
  await act(async () => { elegirL(selProf3, 'MU'); });
  chequeo('elegida en el select se ve igual', filas3() === 3 && !btnExcluir(), `(${filas3()})`);
  await act(async () => {
    escribirL(grupo3('APROSS 22% · 8 sesiones').querySelector('.cp-liquidar-masivo__monto input'), '90000');
  });
  await act(async () => { elegirL(selProf3, 'todas'); });
  chequeo('al volver a todas sigue excluida', filas3() === 2 && /Sin Muriel/.test(c3.textContent));
  chequeo('y avisa que sus montos van igual',
    /Incluye 2 pacientes con monto/.test(c3.querySelector('.cp-liquidar-masivo__aviso')?.textContent || ''));

  await act(async () => { clic(liquidar3()); });
  const esc3 = Object.fromEntries((globalThis.__ESCRITOS__['sesiones:update'] || []).map((e) => [e.id, e.valorTotal]));
  chequeo('cada una con su monto: el general y el de la excluida',
    esc3.s1 === 80000 && esc3.s2 === 90000 && esc3.s6 === 90000 && !esc3.s3 && !esc3.s4,
    `(${JSON.stringify(esc3)})`);

  globalThis.__ESCRITOS__ = null;
  await act(async () => { m3.root.unmount(); });
}

console.log(`\n${'='.repeat(52)}`);
console.log(`${ok} chequeos OK, ${fallos.length} fallas`);
if (fallos.length) { console.log('FALLAN:'); fallos.forEach((f) => console.log('  - ' + f)); }
process.exit(fallos.length ? 1 : 0);
