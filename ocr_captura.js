// Limpieza del texto OCR de capturas de la app Mensajes (iPhone y Android).
// Quita la interfaz (barra de estado, remitente, "Mensaje de texto - SMS", avisos de no deseado),
// separa los hilos con varios SMS usando las líneas de fecha y deduce el mes de cada SMS.
(function (raiz) {
  const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12 };
  const DIA = '(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|lun|mar|mi[eé]|jue|vie|s[aá]b|dom|hoy|ayer)';
  const RE_FECHA = new RegExp(`^${DIA}(?![a-záéíóú])[.,]?\\s*(?:\\d|[a-z]{0,3}\\s*\\d)`, 'i');
  const RE_FECHA2 = /^\d{1,2}\s+(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|set|sep|oct|nov|dic)[a-z]*\.?,?\s+\d{1,2}:\d{2}/i;
  const RE_CAB = /mensaje de texto\s*[-•·.]?\s*sms|text message|imessage/i;
  const RE_FIN = /^(esta conversaci[oó]n de un remitente|this conversation|conservar\b|eliminar\b|reportar (como )?(spam|no deseado)|se eliminar[aá] autom)/i;
  const RE_NODES = /podr[ií]a ser no deseado:?\s*(.*)$/i;

  function tipoRemitente(s) {
    const d = (s || '').replace(/[\s().…+-]/g, '');
    if (!d) return 'desconocido';
    if (/^\+?\s*51\s*9/.test(s || '')) return 'celular_pe';
    if (/^\d{4,6}$/.test(d)) return 'codigo_corto';
    if (/^(51)?9\d{2,8}$/.test(d)) return 'celular_pe';
    if (/^\d{7,}$/.test(d)) return 'numero_otro';
    if (/^[A-Za-z][A-Za-z0-9]{2,15}$/.test(d)) return 'alfanumerico';
    return 'desconocido';
  }

  function mesDe(linea, hoy) {
    const m = linea.toLowerCase().match(/\b(ene|feb|mar|abr|may|jun|jul|ago|set|sep|oct|nov|dic)[a-z]*\.?(?=[\s,]|$)/g);
    // "mar" también es martes: solo cuenta como mes si viene después de un número ("11 mar.")
    const conNum = linea.toLowerCase().match(/\d{1,2}\s+(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|set|sep|oct|nov|dic)/);
    let mes = conNum ? MESES[conNum[1]] : null;
    if (!mes && m) for (const x of m) { const k = x.slice(0, 3); if (k !== 'mar' && MESES[k]) { mes = MESES[k]; break; } }
    const y = hoy.getFullYear(), mh = hoy.getMonth() + 1;
    if (!mes) return `${y}-${String(mh).padStart(2, '0')}`;           // "lunes", "hoy": esta semana
    return `${mes > mh ? y - 1 : y}-${String(mes).padStart(2, '0')}`;
  }

  const letras = l => (l.match(/\p{L}/gu) || []).length;
  const palabras = l => (l.match(/\p{L}{3,}/gu) || []).length;
  const unirSinEspacio = (a, b) => /[\/\-?=&_]$/.test(a) && /^[\p{L}\p{N}]/u.test(b);

  function arreglarUrls(t) {
    return t.replace(/\b[hn][a-z]{1,5}:\s?\/\/\s?/gi, m => (/s/i.test(m.slice(1, -3)) ? 'https://' : 'http://'))
            .replace(/:\s?(https?:\/\/)/g, ' $1');
  }

  // texto: salida del OCR con saltos de línea. Devuelve [{texto, mes, remitente, incompleto}]
  function parsearCaptura(texto, hoy = new Date()) {
    let lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let remitente = '';
    // Cabecera: todo lo que va antes de "Mensaje de texto - SMS" (si aparece en la parte superior)
    const iCab = lineas.findIndex((l, i) => i < 8 && RE_CAB.test(l));
    const cab = iCab >= 0 ? lineas.slice(0, iCab) : lineas.slice(0, 4);
    for (const l of cab) {
      const nd = l.match(RE_NODES);
      if (nd) { remitente = nd[1]; continue; }
      if (/^\+?\s*5\s*1[\d\s]{6,}$|^\+?\d[\d\s]{3,}$/.test(l) && !/^\d{1,2}:\d{2}/.test(l)) remitente = l;
      else if (/^[A-Z][A-Za-z0-9]{2,15}$/.test(l)) remitente = l;
    }
    lineas = iCab >= 0 ? lineas.slice(iCab + 1)
      : lineas.filter((l, i) => !(i < 4 && (/^\d{1,2}:\d{2}/.test(l) || palabras(l) < 2)));
    // Pie: desde el aviso de no deseado o la caja de escribir ("+ Mensaje de texto - SMS")
    const iFin = lineas.findIndex(l => RE_FIN.test(l) || RE_CAB.test(l));
    if (iFin >= 0) lineas = lineas.slice(0, iFin);

    // Separar por líneas de fecha
    const bloques = []; let actual = { fecha: null, lineas: [] };
    const RE_FECHA_PEGADA = new RegExp(`^(${DIA}[.,]?\\s*(?:\\d{1,2}\\s+[a-z]{3}\\.?,?\\s*)?\\d{1,2}:\\d{2}\\s?[ap]\\.?\\s?m\\.?)\\s+(.{6,})$`, 'i');
    lineas = lineas.flatMap(l => { const m = l.match(RE_FECHA_PEGADA); return m ? [m[1], m[2]] : [l]; });
    for (const l of lineas) {
      if ((RE_FECHA.test(l) || RE_FECHA2.test(l)) && l.length < 34) {
        if (actual.lineas.length) bloques.push(actual);
        actual = { fecha: l, lineas: [] };
      } else if (letras(l) >= 2 || /\d{2,}/.test(l) || /https?:|\.\w{2,}\//.test(l)) actual.lineas.push(l);
    }
    if (actual.lineas.length) bloques.push(actual);

    return bloques.map((b, i) => {
      let t = '';
      for (const l of b.lineas) t = !t ? l : unirSinEspacio(t, l) ? t + l : t + ' ' + l;
      t = arreglarUrls(t).replace(/\s*[+»]?\s*\S{0,3}[mvw]\S{0,2}nsaje\s+d\S{0,2}\s+\S*(?:te|x|l)\S*.*$/i, '').replace(/\s+/g, ' ').trim();
      const sinFecha = !b.fecha;
      // Un bloque sin fecha arriba que empieza en minúscula es un SMS cortado por la captura
      const incompleto = sinFecha && i === 0 && /^[^\p{L}¡¿"“]*\p{Ll}/u.test(t);
      return { texto: t, mes: b.fecha ? mesDe(b.fecha, hoy) : mesDe('', hoy), remitente: tipoRemitente(remitente), incompleto };
    }).filter(m => m.texto.length >= 12 && palabras(m.texto) >= 3);
  }

  const api = { parsearCaptura, tipoRemitente, mesDe: (l, hoy = new Date()) => mesDe(l || '', hoy) };
  if (typeof module !== 'undefined') module.exports = api; else raiz.OCRCaptura = api;
})(this);
