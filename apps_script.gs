// Google Apps Script: recibe las donaciones (las guarda en la hoja) y lee capturas con Gemini.
// 1. Hoja de Google > Extensiones > Apps Script: pega TODO este código (reemplaza el anterior).
// 2. Configuración del proyecto (ícono de engranaje) > Propiedades de la secuencia de comandos > Agregar:
//      GEMINI_API_KEY = tu clave de Gemini      (opcional: GEMINI_MODELO = gemini-3.5-flash-lite)
// 3. Implementar > Administrar implementaciones > lápiz > Versión: Nueva versión > Implementar (misma URL).
//    Si te pide autorizar "conectarse a un servicio externo", acepta (es la llamada a Gemini).
// La clave queda guardada en el servidor de Google y nunca llega a la página ni al navegador.

const COLUMNAS = ['recibido', 'donante', 'enviado', 'version', 'fuente', 'mes', 'remitente',
                  'etiqueta_donante', 'riesgo_modelo', 'editado', 'texto'];
const LIMITE_OCR_MINUTO = 40;        // capturas por minuto para toda la página (cuida tu saldo)
const LIMITE_OCR_DIA = 1500;         // capturas por día

function doPost(e) {
  let cuerpo;
  try { cuerpo = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'json' }); }
  if (cuerpo && cuerpo.accion === 'ocr') return json(leerCaptura(cuerpo));
  return json(guardarDonacion(cuerpo));
}

// GET: devuelve cuántos SMS se han donado (para el contador de la portada).
function doGet() {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  return json({ ok: true, total: Math.max(0, hoja.getLastRow() - 1) });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function guardarDonacion(datos) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (hoja.getLastRow() === 0) hoja.appendRow(COLUMNAS);
    if (!Array.isArray(datos)) datos = [datos];
    datos = datos.slice(0, 2000);
    const ahora = new Date();
    const filas = datos.map(d => COLUMNAS.map(c => c === 'recibido' ? ahora : String(d[c] ?? '').slice(0, 2000)));
    if (filas.length) hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, COLUMNAS.length).setValues(filas);
    return { ok: true, n: filas.length };
  } finally {
    lock.releaseLock();
  }
}

// ---------- OCR con Gemini ----------
const INSTRUCCION = [
  'Eres un extractor de datos para una investigación sobre smishing (SMS fraudulentos) en el Perú.',
  'La imagen es una captura de la app de mensajes de un celular. Devuelve cada SMS visible por separado, en orden de arriba hacia abajo.',
  'texto: el cuerpo del SMS transcrito EXACTAMENTE (misma ortografía, mayúsculas, signos, emojis y enlaces completos; une los enlaces partidos en varias líneas). No incluyas la fecha, la hora ni textos de la interfaz.',
  'fecha: la fecha u hora que la app muestra encima de ese SMS, tal cual (por ejemplo "vie, 18 set., 6:07 p.m."), o "" si no se ve.',
  'incompleto: true si el SMS está cortado por el borde superior o inferior de la captura.',
  'remitente_tipo (uno solo para toda la captura): "celular" si el remitente es un número móvil, "codigo_corto" si es un número de 4 a 6 dígitos, "alfanumerico" si es un nombre (por ejemplo RIPLEY, BCP), "desconocido" si no se ve. No devuelvas el número.',
  'es_sms: false si la imagen no es una conversación de SMS (por ejemplo WhatsApp, correo o un afiche).'
].join('\n');

const ESQUEMA = {
  type: 'OBJECT',
  properties: {
    es_sms: { type: 'BOOLEAN' },
    remitente_tipo: { type: 'STRING', enum: ['celular', 'codigo_corto', 'alfanumerico', 'desconocido'] },
    mensajes: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      texto: { type: 'STRING' }, fecha: { type: 'STRING' }, incompleto: { type: 'BOOLEAN' } },
      required: ['texto', 'fecha', 'incompleto'] } }
  },
  required: ['es_sms', 'remitente_tipo', 'mensajes']
};

function leerCaptura(c) {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('GEMINI_API_KEY');
  if (!clave) return { ok: false, error: 'sin_clave' };
  if (!c.imagen || c.imagen.length > 3000000) return { ok: false, error: 'imagen' };
  if (!dentroDelLimite()) return { ok: false, error: 'limite' };
  const modelo = props.getProperty('GEMINI_MODELO') || 'gemini-3.5-flash-lite';
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent';
  const pedido = {
    contents: [{ parts: [{ inline_data: { mime_type: c.mime || 'image/jpeg', data: c.imagen } }, { text: INSTRUCCION }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: ESQUEMA }
  };
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(pedido),
    headers: { 'x-goog-api-key': clave }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'gemini_' + r.getResponseCode(), detalle: r.getContentText().slice(0, 300) };
  try {
    const t = JSON.parse(r.getContentText()).candidates[0].content.parts.filter(p => !p.thought && p.text).map(p => p.text).join('');
    const d = JSON.parse(t);
    return { ok: true, modelo: modelo, es_sms: d.es_sms, remitente_tipo: d.remitente_tipo, mensajes: (d.mensajes || []).slice(0, 30) };
  } catch (err) {
    return { ok: false, error: 'respuesta' };
  }
}

function dentroDelLimite() {
  const cache = CacheService.getScriptCache();
  const ahora = new Date();
  const kMin = 'ocr_m_' + Utilities.formatDate(ahora, 'UTC', 'yyyyMMddHHmm');
  const kDia = 'ocr_d_' + Utilities.formatDate(ahora, 'UTC', 'yyyyMMdd');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const m = +(cache.get(kMin) || 0), d = +(cache.get(kDia) || 0);
    if (m >= LIMITE_OCR_MINUTO || d >= LIMITE_OCR_DIA) return false;
    cache.put(kMin, String(m + 1), 120);
    cache.put(kDia, String(d + 1), 21600);   // la caché dura como máximo 6 h
    return true;
  } finally {
    lock.releaseLock();
  }
}

// Prueba manual desde el editor: Ejecutar > probarClave (debe mostrar "OK" en el registro).
function probarClave() {
  const props = PropertiesService.getScriptProperties();
  const modelo = props.getProperty('GEMINI_MODELO') || 'gemini-3.5-flash-lite';
  const r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': props.getProperty('GEMINI_API_KEY') },
    payload: JSON.stringify({ contents: [{ parts: [{ text: 'Responde solo: OK' }] }] }) });
  Logger.log(r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
}
