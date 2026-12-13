# Página de donación de SMS (prototipo, Seminario 2)

Archivos: `index.html` (la página), `motor.js` (el mismo detector de la demo: F1 98.28 % en los 347 SMS de prueba), `modelo.json` y `apps_script.gs` (recibe los envíos en una hoja de Google tuya).

## Qué hace
1. Pide consentimiento (Ley 29733).
2. Carga los SMS de tres formas: respaldo XML de la app *SMS Backup & Restore* (Android), capturas de pantalla con OCR en el navegador (iPhone) o texto pegado.
3. Del XML usa solo los SMS **recibidos** de números que **no** están en los contactos; los demás se descartan sin mostrarse.
4. Anonimiza celulares, DNI, tarjetas, cuentas y correos; el donante puede editar cada texto.
5. Ordena por riesgo según el modelo y premarca los de riesgo ≥ 50 %; el donante corrige la etiqueta.
6. Envía solo los marcados: texto anonimizado con enlaces desactivados (hxxp, [.]), mes, tipo de remitente (código corto, alfanumérico, celular…), etiqueta del donante, riesgo del modelo y un código de donante aleatorio. Nunca el número ni el nombre.

## Activar el envío (10 minutos)
1. Crea una hoja de Google, abre *Extensiones > Apps Script* y pega `apps_script.gs`.
2. *Implementar > Nueva implementación > Aplicación web*, ejecutar como tú, acceso "Cualquier usuario". Autoriza.
3. Copia la URL `/exec` en `URL_ENVIO` al inicio del script de `index.html`.
4. Sube la carpeta a GitHub Pages (igual que la demo).

Mientras `URL_ENVIO` esté vacía, la página solo permite descargar un .json.

## Antes de difundir
- Confirmar con el asesor si hace falta el comité de ética.
- Poner un correo de contacto real al pie de la página.

## Lectura de capturas con Gemini (v0.6)
- La página manda cada captura (JPEG, máx. 2000 px) al Apps Script con `accion: 'ocr'`; el Apps Script llama a Gemini con la clave guardada en *Propiedades de la secuencia de comandos* (`GEMINI_API_KEY`, opcional `GEMINI_MODELO`). La clave nunca llega al navegador.
- Gemini devuelve cada SMS por separado (texto literal, fecha mostrada, si está cortado) y el tipo de remitente, nunca el número.
- Límite: 40 capturas por minuto y 1500 por día (constantes al inicio del Apps Script).
- Si Gemini falla (sin clave, límite, red), la página usa el lector local (Tesseract) automáticamente.
- En el editor de Apps Script, `probarClave` comprueba la clave (Ejecutar y ver el registro).
