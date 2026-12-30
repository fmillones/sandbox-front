async function prepararFormulario() {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = `${staticUrl}/ext/classic-reset.css`;
  document.head.append(css);
  await cargarScript(`${staticUrl}/stable/kr-payment-form.min.js`, { 'kr-public-key': publicKey });
  await cargarScript(`${staticUrl}/ext/classic.js`);
}

// Pago aceptado
async function alPagar(r) {
  try {
    const { firmaValida } = await api('/api/validar', { rawClientAnswer: r.rawClientAnswer, hash: r.hash, hashKey: r.hashKey });
    const estado = r.clientAnswer?.orderStatus;
    log(`Pago · ${estado || ''}`, { firmaValida, respuesta: r.clientAnswer }, estado === 'PAID' ? 'ok' : 'ko');
  } catch (e) { log('Error validando la firma', e.message, 'ko'); }
}

// Pago rechazado o error del formulario
function alFallar(e) {
  console.log('KR.onError', e);
  const respuesta = e.metadata?.answer; // solo existe si se creó una transacción
  log(`Rechazado / error · ${e.errorCode || ''}`, {
    errorCode: e.errorCode,
    errorMessage: e.errorMessage,
    detailedErrorCode: e.detailedErrorCode,
    detailedErrorMessage: e.detailedErrorMessage,
    respuesta
  }, 'ko');
  // Errores de tipeo (tarjeta, fecha, CVV): se queda en el formulario
  if (!respuesta && String(e.errorCode).startsWith('CLIENT_')) pestana('form');
}

async function renderizar() {
  await KR.removeForms();
  await KR.removeEventCallbacks(); // evita eventos duplicados
  $('formulario').replaceChildren();
  await KR.setFormConfig({ 'kr-public-key': publicKey, formToken });
  const caja = document.createElement('div');
  caja.className = 'kr-smart-form';
  caja.setAttribute('kr-card-form-expanded', '');
  $('formulario').append(caja);
  await KR.renderElements('#formulario .kr-smart-form');
  await KR.onSubmit((r) => { alPagar(r); return false; });
  await KR.onError(alFallar);
}