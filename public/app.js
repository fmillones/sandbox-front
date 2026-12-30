const $ = (id) => document.getElementById(id);
const texto = (x) => (typeof x === 'string' ? x : JSON.stringify(x, null, 2));
const nuevoPedido = () => 'order-' + Date.now();
let tienda = localStorage.getItem('tienda'), publicKey = null, staticUrl = '', formToken = null, krListo = false, nLog = 0;

// ---------- Servicios (cuerpo de ejemplo; funciones para generar orderId nuevo) ----------
const cli = { email: 'sample@example.com' };
const uuid = () => ({ uuid: '' });
const tok = () => ({ paymentMethodToken: '' });
const sub = () => ({ subscriptionId: '', paymentMethodToken: '' });
const WS = {
  Charge: {
    'Charge/CreatePayment': () => ({ amount: 1000, currency: 'PEN', orderId: nuevoPedido(), customer: cli }),
    'Charge/CreateToken': () => ({ currency: 'PEN', customer: cli }),
    'Charge/CreateTokenFromTransaction': uuid,
    'Charge/CreateSubscription': () => ({ amount: 1000, currency: 'PEN', effectDate: new Date().toISOString(), rrule: 'RRULE:FREQ=MONTHLY;COUNT=12', customer: cli }),
    'Charge/CreatePaymentOrder': () => ({ amount: 1000, currency: 'PEN', orderId: nuevoPedido(), customer: cli }),
    'Charge/PaymentOrder/Get': () => ({ paymentOrderId: '' }),
    'Charge/PaymentOrder/Update': () => ({ paymentOrderId: '' }),
    'Charge/SDKTest': () => ({ value: 'hello' })
  },
  Pedidos: { 'Order/Get': () => ({ orderId: '' }) },
  Transacciones: {
    'Transaction/Get': uuid, 'Transaction/Update': uuid, 'Transaction/Validate': uuid,
    'Transaction/CancelOrRefund': () => ({ uuid: '', resolutionMode: 'AUTO' }),
    'Transaction/Duplicate': () => ({ uuid: '', orderId: nuevoPedido() })
  },
  Tokens: { 'Token/Get': tok, 'Token/Update': tok, 'Token/Cancel': tok, 'Token/Reactivate': tok },
  Suscripciones: { 'Subscription/Get': sub, 'Subscription/Update': sub, 'Subscription/Cancel': sub },
  Riesgo: { 'Risk/AddToGreyList': () => ({ type: 'CARD', value: '' }) },
  PCI: {
    'PCI/Charge/CreatePayment': () => ({ amount: 1000, currency: 'PEN', orderId: nuevoPedido(), customer: cli, paymentForms: [{ paymentMethodType: 'CARD', pan: '', expiryMonth: 12, expiryYear: 2030, securityCode: '' }] }),
    'PCI/Charge/CreateToken': () => ({ currency: 'PEN', customer: cli, paymentForms: [{ paymentMethodType: 'CARD', pan: '', expiryMonth: 12, expiryYear: 2030, securityCode: '' }] }),
    'PCI/Charge/Authenticate': () => ({ amount: 1000, currency: 'PEN', paymentForms: [{ paymentMethodType: 'CARD', pan: '' }] })
  }
};
const PLANO = Object.assign({}, ...Object.values(WS));

// ---------- Campos (agrupados). Valor = lo que se inserta al activarlo ----------
const D = 'transactionOptions.cardOptions.', B = 'customer.billingDetails.', S = 'customer.shippingDetails.', M = 'subMerchantDetails.';
const GRUPOS = {
  Principales: { amount: 1000, currency: 'PEN', orderId: () => nuevoPedido(), formAction: 'PAYMENT', paymentMethods: ['CARDS'], excludedPaymentMethods: [] },
  Cliente: {
    'customer.email': 'sample@example.com', 'customer.reference': 'CLIENT_001', 'customer.accountDetails': {},
    [B + 'firstName']: 'Juan', [B + 'lastName']: 'Perez', [B + 'phoneNumber']: '999999999', [B + 'identityCode']: '12345678',
    [B + 'address']: 'Av. Prueba 123', [B + 'city']: 'Lima', [B + 'country']: 'PE', [B + 'zipCode']: '15001',
    [S + 'firstName']: 'Juan', [S + 'address']: 'Av. Prueba 123', [S + 'city']: 'Lima', [S + 'country']: 'PE',
    'customer.shoppingCart.cartItemInfo': [{ productLabel: 'Producto', productAmount: 1000, productQty: 1 }],
    'extensions.ws_device_info_group_label': {}
  },
  Dispositivo: {
    'device.deviceType': 'BROWSER', 'device.acceptHeader': 'text/html', 'device.userAgent': 'Mozilla/5.0', 'device.ip': '127.0.0.1',
    'device.javaEnabled': false, 'device.language': 'es', 'device.colorDepth': 24, 'device.screenHeight': 1080,
    'device.screenWidth': 1920, 'device.timeZoneOffset': 300
  },
  General: {
    acquirerTransientData: {}, contrib: 'sandbox', ipnTargetUrl: 'https://tu-dominio.com/ipn', fingerPrintId: '', metadata: { dato: 'valor' },
    overridePaymentCinematic: 'IMMEDIATE_CAPTURE', paymentMethodToken: '', strongAuthentication: 'AUTO', taxAmount: 180, taxRate: 18,
    useCase: 'DEFAULT', transactionInitiator: 'MERCHANT', formTokenVersion: 4
  },
  Tarjeta: {
    [D + 'paymentSource']: 'EC', [D + 'mid']: '', [D + 'mids']: {}, [D + 'manualValidation']: 'NO', [D + 'captureDelay']: 0,
    [D + 'firstInstallmentDelay']: 0, [D + 'installmentNumber']: 1, [D + 'retry']: 1, [D + 'restrictedInstallments']: [],
    [D + 'initialIssuerTransactionIdentifier']: '', [D + 'installmentOptions.firstAmount']: 0, [D + 'installmentOptions.count']: 3,
    [D + 'installmentOptions.period']: 'MONTH', [D + 'installmentOptions.schedules']: [{ amount: 500, date: '2027-01-30' }]
  },
  Subcomercio: {
    [M + 'companyType']: 'COMPANY', [M + 'legalNumber']: '', [M + 'name']: '', [M + 'url']: '', [M + 'phoneNumber']: '',
    [M + 'address1']: '', [M + 'address2']: '', [M + 'zip']: '', [M + 'city']: '', [M + 'country']: 'PE', [M + 'mcc']: '',
    [M + 'mid']: '', [M + 'softDescriptor']: '', [M + 'state']: ''
  }
};

// ---------- Utilidades de ruta (obj.a.b) ----------
const PROHIBIDO = new Set(['__proto__', 'constructor', 'prototype']);
const trozos = (r) => r.split('.').filter((p) => !PROHIBIDO.has(p));
const leer = (o, r) => trozos(r).reduce((x, p) => (x == null ? undefined : x[p]), o);
function poner(o, r, v) {
  const t = trozos(r), u = t.pop();
  t.reduce((x, p) => (typeof x[p] === 'object' && x[p] && !Array.isArray(x[p]) ? x[p] : (x[p] = {})), o)[u] = v;
}
function quitar(o, r) {
  const t = trozos(r), pila = [o];
  t.slice(0, -1).forEach((p) => pila.push(pila.at(-1)?.[p]));
  delete pila.at(-1)?.[t.at(-1)];
  for (let i = t.length - 2; i >= 0; i--) { // limpia padres que quedaron vacíos
    const hijo = pila[i][t[i]];
    if (hijo && typeof hijo === 'object' && !Object.keys(hijo).length) delete pila[i][t[i]]; else break;
  }
}

// ---------- Body ----------
const leerBody = () => { try { return JSON.parse($('body').value || '{}'); } catch { return null; } };
const escribirBody = (o) => { $('body').value = JSON.stringify(o, null, 2); marcar(); };
const pintarUrl = () => ($('url').textContent = `POST /api-payment/V4/${$('ws').value}`);

$('ws').replaceChildren(...Object.entries(WS).map(([g, items]) => {
  const og = document.createElement('optgroup');
  og.label = g;
  og.append(...Object.keys(items).map((k) => new Option(k)));
  return og;
}));
$('ws').onchange = () => { escribirBody(PLANO[$('ws').value]()); pintarUrl(); };

// ---------- Panel de campos ----------
const chips = [];
$('arbol').replaceChildren(...Object.entries(GRUPOS).map(([g, campos], i) => {
  const d = document.createElement('details');
  d.className = 'gr'; d.open = i < 2;
  const s = document.createElement('summary');
  s.textContent = g;
  const c = document.createElement('div');
  c.className = 'chips';
  for (const [ruta, def] of Object.entries(campos)) {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = ruta.split('.').at(-1); b.title = ruta; b.dataset.r = ruta;
    b.onclick = () => {
      const o = leerBody();
      if (!o) return;
      if (leer(o, ruta) !== undefined) quitar(o, ruta);
      else { const v = typeof def === 'function' ? def() : structuredClone(def); poner(o, ruta, v); }
      escribirBody(o);
    };
    chips.push(b);
    c.append(b);
  }
  d.append(s, c);
  return d;
}));

function marcar() {
  const o = leerBody();
  chips.forEach((b) => b.classList.toggle('on', !!o && leer(o, b.dataset.r) !== undefined));
}
let tm;
$('body').oninput = () => { clearTimeout(tm); tm = setTimeout(marcar, 250); };

$('buscar').oninput = (e) => {
  const q = e.target.value.toLowerCase();
  chips.forEach((b) => (b.hidden = !!q && !b.title.toLowerCase().includes(q)));
  document.querySelectorAll('details.gr').forEach((d) => { if (q) d.open = true; });
};

// ---------- API ----------
async function api(ruta, body, method = 'POST') {
  const r = await fetch(API + ruta, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tienda && { 'X-Tienda': tienda }) },
    body: body && JSON.stringify(body)
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

// ---------- Tiendas ----------
async function listar() {
  const ids = await api('/api/tiendas', null, 'GET').catch(() => []);
  $('tiendas').replaceChildren(new Option('Sin tienda', ''), ...ids.map((i) => new Option(i, i)));
  $('tiendas').value = ids.includes(tienda) ? tienda : '';
  if (tienda && !ids.includes(tienda)) await seleccionar(null);
}

async function seleccionar(id) {
  tienda = id || null;
  id ? localStorage.setItem('tienda', id) : localStorage.removeItem('tienda');
  try {
    if (!id) throw new Error();
    const c = await api('/api/config', null, 'GET');
    publicKey = c.publicKey; staticUrl = c.staticUrl; $('auth').value = c.authorization;
  } catch { tienda = publicKey = null; $('auth').value = ''; }
  $('dot').classList.toggle('on', !!tienda);
  $('probar').disabled = !tienda;
  $('tiendas').value = tienda || '';
}

$('tiendas').onchange = (e) => seleccionar(e.target.value);
$('abrir').onclick = () => { $('err').textContent = ''; $('dlg').showModal(); };
$('cerrar').onclick = () => $('dlg').close();
$('quitar').onclick = async () => {
  if (!tienda) return;
  await api('/api/tiendas/' + encodeURIComponent(tienda), null, 'DELETE');
  await seleccionar(null);
  listar();
};
$('guardar').onclick = async () => {
  try {
    const cred = Object.fromEntries(['username', 'password', 'publicKey', 'sha256', 'endpoint'].map((k) => [k, $(k).value.trim()]));
    const { id } = await api('/api/tiendas', cred);
    ['username', 'password', 'publicKey', 'sha256', 'endpoint'].forEach((k) => ($(k).value = ''));
    $('dlg').close();
    await listar();
    await seleccionar(id);
  } catch (e) { $('err').textContent = e.message; }
};
$('copiarAuth').onclick = () => navigator.clipboard.writeText($('auth').value);

// ---------- Pestañas ----------
function pestana(t) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'p-' + t));
}
$('tabs').onclick = (e) => e.target.dataset.t && pestana(e.target.dataset.t);

// ---------- Llamada REST ----------
$('probar').onclick = async () => {
  const body = leerBody();
  pestana('resp');
  if (!body) return ($('respuesta').textContent = 'El JSON del body no es válido.');
  $('respuesta').textContent = 'Llamando…';
  try {
    const data = await api('/api/ws', { ws: $('ws').value, body });
    $('respuesta').textContent = texto(data);
    formToken = data.respuesta?.answer?.formToken || null;
    $('cargar').disabled = !formToken;
  } catch (e) { $('respuesta').textContent = e.message; }
};

$('nueva').onclick = async () => {
  const o = leerBody();
  if (o && 'orderId' in o) { o.orderId = nuevoPedido(); escribirBody(o); }
  $('respuesta').textContent = '—';
  formToken = null;
  $('cargar').disabled = true;
  if (window.KR) await KR.removeForms();
  $('formulario').replaceChildren();
  pestana('resp');
};

// ---------- Log ----------
function log(titulo, datos, clase) {
  const d = document.createElement('details');
  d.className = 'l ' + clase; d.open = true;
  const s = document.createElement('summary');
  s.textContent = `${new Date().toLocaleTimeString()} · ${titulo}`;
  const p = document.createElement('pre');
  try { p.textContent = texto(datos); } catch { p.textContent = String(datos); }
  d.append(s, p);
  if (!nLog) $('log').replaceChildren();
  $('log').prepend(d);
  nLog = Math.min(nLog + 1, 30);
  while ($('log').children.length > 30) $('log').lastElementChild.remove();
  $('n').textContent = `(${nLog})`;
  pestana('log');
}
$('limpiar').onclick = () => {
  nLog = 0; $('n').textContent = '';
  $('log').innerHTML = '<div class="vacio">Sin pagos todavía</div>';
};

// ---------- Formulario ----------
function cargarScript(src, attrs = {}) {
  return new Promise((ok, error) => {
    const s = document.createElement('script');
    s.src = src;
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = ok;
    s.onerror = () => { s.remove(); error(new Error('No se pudo cargar el formulario.')); };
    document.head.append(s);
  });
}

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

$('cargar').onclick = async () => {
  try {
    pestana('form');
    if (!krListo) { await prepararFormulario(); krListo = true; }
    try { await renderizar(); } catch { await renderizar(); } // un reintento tras limpiar
  } catch (e) { log('Error cargando el formulario', e.message, 'ko'); }
};

// ---------- Inicio ----------
escribirBody(PLANO['Charge/CreatePayment']());
pintarUrl();
listar().then(() => tienda && seleccionar(tienda));