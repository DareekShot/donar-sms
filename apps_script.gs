// Google Apps Script: recibe las donaciones y las agrega a una hoja de cálculo de Google.
// 1. Crea una hoja de Google nueva (p. ej. "SMS donados").  2. Extensiones > Apps Script, pega este código.
// 3. Implementar > Nueva implementación > Tipo: Aplicación web; Ejecutar como: Yo; Acceso: Cualquier usuario.
// 4. Copia la URL que termina en /exec y pégala en URL_ENVIO dentro de index.html.
const COLUMNAS = ['recibido', 'donante', 'enviado', 'version', 'fuente', 'mes', 'remitente',
                  'etiqueta_donante', 'riesgo_modelo', 'editado', 'texto'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (hoja.getLastRow() === 0) hoja.appendRow(COLUMNAS);
    let datos = JSON.parse(e.postData.contents);
    if (!Array.isArray(datos)) datos = [datos];
    datos = datos.slice(0, 2000);                       // límite por envío
    const ahora = new Date();
    const filas = datos.map(d => COLUMNAS.map(c => c === 'recibido' ? ahora : String(d[c] ?? '').slice(0, 2000)));
    if (filas.length) hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, COLUMNAS.length).setValues(filas);
    return ContentService.createTextOutput(JSON.stringify({ ok: true, n: filas.length }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

// GET: devuelve cuántos SMS se han donado (para el contador de la portada).
function doGet() {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const total = Math.max(0, hoja.getLastRow() - 1);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, total: total }))
    .setMimeType(ContentService.MimeType.JSON);
}
