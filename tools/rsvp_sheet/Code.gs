/**
 * Recibe las confirmaciones del sitio de la boda y las guarda en esta hoja.
 *
 * Pestañas que usa (se crean solas la primera vez):
 *   Invitados:  Código | Nombre | Cupos
 *     Una fila por invitación. "Cupos" es cuántas personas pueden venir con
 *     ese enlace (1 = solo el invitado, 2 = con acompañante).
 *   Respuestas: Código | Nombre | Correo | Asistencia | Personas | Notas |
 *               Primera respuesta | Última actualización | Veces respondido |
 *               Bebe alcohol | Vio aportes
 *
 * Cada invitado recibe su enlace personal: https://gyewedding.com/?i=CODIGO
 * Si alguien entra sin código, puede confirmar solo para sí mismo y su
 * respuesta se identifica por el correo.
 */

const INVITADOS = 'Invitados';
const RESPUESTAS = 'Respuestas';
const ENCABEZADOS_INVITADOS = ['Código', 'Nombre', 'Cupos'];
const ENCABEZADOS_RESPUESTAS = [
  'Código',
  'Nombre',
  'Correo',
  'Asistencia',
  'Personas',
  'Notas',
  'Primera respuesta',
  'Última actualización',
  'Veces respondido',
  'Bebe alcohol',
  'Vio aportes',
  'Estado',
];

/** GET ?accion=invitacion&codigo=X  →  { ok, nombre, cupos } */
function doGet(e) {
  const p = e.parameter || {};
  if (p.accion === 'invitacion') {
    const inv = buscarInvitacion_(p.codigo);
    if (!inv) return json_({ ok: false, error: 'codigo_no_encontrado' });
    const respuestas = hoja_(RESPUESTAS, ENCABEZADOS_RESPUESTAS);
    const fila = buscarRespuesta_(respuestas, inv.codigo, '');
    const estado = fila ? estadoRespuesta_(respuestas, fila) : 'A';
    return json_({
      ok: true,
      codigo: inv.codigo,
      nombre: inv.nombre,
      cupos: inv.cupos,
      estado: estado,
      puedeResponder: estado === 'A',
    });
  }
  return json_({ ok: true, servicio: 'rsvp' });
}

/**
 * POST (texto JSON) con accion "aporte": { codigo?, correo } marca que esa
 * persona abrió la ventana de aportes, si ya tiene respuesta.
 *
 * POST (texto JSON): { codigo?, nombre, correo, asistencia, personas, notas,
 * alcohol, vioAportes, sobrescribir }
 * Si ya había respondido y sobrescribir no es true, no guarda y devuelve
 * { ok: false, yaRespondio: true, fecha }.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents || '{}');
    if (d.accion === 'aporte') return marcarAporte_(d);
    const nombre = String(d.nombre || '').trim().slice(0, 120);
    const correo = String(d.correo || '').trim().toLowerCase().slice(0, 120);
    if (!nombre || correo.indexOf('@') < 1) {
      return json_({ ok: false, error: 'datos_incompletos' });
    }

    const inv = d.codigo ? buscarInvitacion_(d.codigo) : null;
    const codigo = inv ? inv.codigo : '';
    const cupos = inv ? inv.cupos : 1;
    const asiste = d.asistencia === 'si';
    const personas = asiste
      ? Math.max(1, Math.min(cupos, parseInt(d.personas, 10) || 1))
      : 0;
    const notas = String(d.notas || '').trim().slice(0, 500);
    const alcohol = asiste && d.alcohol === true ? 'Sí' : 'No';

    const hoja = hoja_(RESPUESTAS, ENCABEZADOS_RESPUESTAS);
    const fila = buscarRespuesta_(hoja, codigo, correo);
    const ahora = new Date();

    if (fila && estadoRespuesta_(hoja, fila) !== 'A') {
      return json_({ ok: false, inactivo: true, estado: 'I' });
    }
    if (fila && d.sobrescribir !== true) {
      const anterior = hoja.getRange(fila, 8).getValue();
      return json_({
        ok: false,
        yaRespondio: true,
        fecha: anterior instanceof Date ? anterior.toISOString() : null,
      });
    }

    const valores = [
      codigo,
      nombre,
      correo,
      asiste ? 'Asistirá' : 'No asistirá',
      personas,
      notas,
    ];
    if (fila) {
      const veces = Number(hoja.getRange(fila, 9).getValue()) || 1;
      hoja.getRange(fila, 1, 1, 6).setValues([valores]);
      const vio = d.vioAportes === true || hoja.getRange(fila, 11).getValue() === 'Sí';
      hoja.getRange(fila, 8, 1, 4).setValues([[ahora, veces + 1, alcohol, vio ? 'Sí' : 'No']]);
      hoja.getRange(fila, 12).setValue('I');
    } else {
      hoja.appendRow(
        valores.concat([ahora, ahora, 1, alcohol, d.vioAportes === true ? 'Sí' : 'No', 'I']),
      );
    }
    return json_({ ok: true, actualizado: Boolean(fila), personas: personas });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function marcarAporte_(d) {
  const inv = d.codigo ? buscarInvitacion_(d.codigo) : null;
  const codigo = inv ? inv.codigo : '';
  const correo = String(d.correo || '').trim().toLowerCase();
  const hoja = hoja_(RESPUESTAS, ENCABEZADOS_RESPUESTAS);
  const fila = buscarRespuesta_(hoja, codigo, correo);
  if (!fila) return json_({ ok: false, error: 'sin_respuesta' });
  hoja.getRange(fila, 11).setValue('Sí');
  return json_({ ok: true });
}

function buscarInvitacion_(codigo) {
  const buscado = String(codigo || '').trim().toUpperCase();
  if (!buscado) return null;
  const filas = hoja_(INVITADOS, ENCABEZADOS_INVITADOS).getDataRange().getValues();
  for (let i = 1; i < filas.length; i++) {
    if (String(filas[i][0]).trim().toUpperCase() === buscado) {
      return {
        codigo: buscado,
        nombre: String(filas[i][1]).trim(),
        cupos: Math.max(1, parseInt(filas[i][2], 10) || 1),
      };
    }
  }
  return null;
}

/** Con código se identifica por el código; sin código, por el correo. */
function buscarRespuesta_(hoja, codigo, correo) {
  const filas = hoja.getDataRange().getValues();
  for (let i = 1; i < filas.length; i++) {
    const mismoCodigo = codigo && String(filas[i][0]).toUpperCase() === codigo;
    const mismoCorreo =
      !codigo && !filas[i][0] && String(filas[i][2]).toLowerCase() === correo;
    if (mismoCodigo || mismoCorreo) return i + 1;
  }
  return null;
}

/** Las respuestas antiguas sin estado se consideran inactivas. */
function estadoRespuesta_(hoja, fila) {
  const estado = String(hoja.getRange(fila, 12).getValue() || '').trim().toUpperCase();
  if (estado === 'A') return 'A';
  if (estado !== 'I') hoja.getRange(fila, 12).setValue('I');
  return 'I';
}

function hoja_(nombre, encabezados) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName(nombre);
  if (!hoja) {
    hoja = libro.insertSheet(nombre);
    hoja.appendRow(encabezados);
    hoja.setFrozenRows(1);
    hoja.getRange(1, 1, 1, encabezados.length).setFontWeight('bold');
  } else if (hoja.getLastColumn() < encabezados.length) {
    // Hoja creada con una versión anterior: agrega las columnas nuevas.
    hoja.getRange(1, 1, 1, encabezados.length)
      .setValues([encabezados])
      .setFontWeight('bold');
  }
  if (nombre === RESPUESTAS && hoja.getLastRow() > 1) {
    // Nuevas filas heredan I; filas antiguas también se inicializan como I.
    const estados = hoja.getRange(2, encabezados.length, hoja.getLastRow() - 1, 1);
    const valores = estados.getValues();
    let cambio = false;
    for (let i = 0; i < valores.length; i++) {
      if (!valores[i][0]) {
        valores[i][0] = 'I';
        cambio = true;
      }
    }
    if (cambio) estados.setValues(valores);
  }
  return hoja;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/** Ejecútala una vez desde el editor para crear las dos pestañas. */
function prepararHoja() {
  hoja_(INVITADOS, ENCABEZADOS_INVITADOS);
  hoja_(RESPUESTAS, ENCABEZADOS_RESPUESTAS);
}
