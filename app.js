// App de Manutenção · Bulk Ink Express
// Tudo fica guardado no próprio aparelho (IndexedDB). Faça cópia de segurança em Ajustes.
(function () {
'use strict';
const P = window.BIE_PDF, CK = P.CK;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => P.brl(v) || 'R$ 0,00';
const num = P.num;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const agora = () => new Date().toISOString();
const dBR = P.dataBR;
const money = s => { if (s === null || s === undefined) return null; s = String(s).replace(/[R$\s]/g, ''); if (!s) return null; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) ? null : Math.round(n * 100) / 100; };
const mIn = v => (v === null || v === undefined || v === '') ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const digitos = s => String(s || '').replace(/\D/g, '');
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const primeiro = n => String(n || '').trim().split(/\s+/)[0] || '';

const MODELOS = {
  Epson: ['L1250', 'L3110', 'L3150', 'L3210', 'L3250', 'L3251', 'L4150', 'L4160', 'L4260', 'L5190', 'L5290', 'L6161', 'L6171', 'L6191', 'L6270', 'L8050', 'L14150', 'L375', 'L380', 'L395', 'L396', 'L495', 'L655', 'L805', 'L1300'],
  Canon: ['G1100', 'G1110', 'G2100', 'G2110', 'G2160', 'G2170', 'G3100', 'G3110', 'G3160', 'G3170', 'G3260', 'G3270', 'G4100', 'G4110', 'G4170', 'G5010', 'G6010', 'G7010'],
  HP: ['Smart Tank 500', 'Smart Tank 510', 'Smart Tank 512', 'Smart Tank 514', 'Smart Tank 515', 'Smart Tank 517', 'Smart Tank 519', 'Smart Tank 530', 'Smart Tank 532', 'Smart Tank 580', 'Smart Tank 581', 'Smart Tank 585', 'Smart Tank 615', 'Smart Tank 617', 'Smart Tank 670', 'Smart Tank 720', 'Smart Tank 750', 'Smart Tank 790']
};
const TIPOS_IMP = ['Multifuncional de tanque', 'Impressora de tanque (só imprime)', 'Impressora de cartucho', 'Impressora com Bulk Ink'];
const ORIGENS = ['Balcão / visita', 'Site', 'WhatsApp', 'Indicação', 'Instagram / Facebook', 'Locação', 'Outro'];
const PAGTOS = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Outro'];
const CATS = ['Impressora nova', 'Impressora seminova', 'Tinta', 'Peça', 'Serviço', 'Outro'];
const ST = { aberta: 'Aberta', orcamento: 'Aguardando aprovação', aprovada: 'Em manutenção', concluida: 'Concluída', recusada: 'Recusada' };
const COR = ['#00AEEF', '#7a4fd6', '#EC008C', '#ff8a00', '#0B1F3A'];

// ===== Armazenamento =====
const DB = {
  db: null,
  abrir() { return this.db || (this.db = new Promise((ok, erro) => { const r = indexedDB.open('bie-gestao', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); })); },
  async get(k) { const db = await this.abrir(); return new Promise((ok, erro) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => erro(q.error); }); },
  async set(k, v) { const db = await this.abrir(); return new Promise((ok, erro) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => ok(); tx.onerror = () => erro(tx.error); }); }
};

// ===== Fotos (equipamento e testes): guardadas no aparelho e copiadas para a pasta do Drive, para os outros aparelhos verem =====
const apagaChave = async k => { const db = await DB.abrir(); return new Promise(ok => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = ok; tx.onerror = ok; }); };
const nuvemOn = () => syncOn() && (S.cfg.sync.v || 0) >= 2;
const nomeNuvem = (k, id) => k + '-' + id;
function filaArq(k, id, del) { S.filaArq = (S.filaArq || []).filter(x => !(x.k === k && x.id === id)); S.filaArq.push({ k, id, del: !!del }); }
// Busca no aparelho; se não tiver (foi feita em outro aparelho), baixa do Drive e guarda aqui.
async function pegaArq(k, id) {
  const l = await DB.get(k + ':' + id).catch(() => null); if (l) return l;
  if (!nuvemOn() || !navigator.onLine) return null;
  try { const d = await chamarScript({ acao: 'arquivo_get', nome: nomeNuvem(k, id) }); if (d) { await DB.set(k + ':' + id, d); return d; } } catch (e) {}
  return null;
}
const FOTO = { get: id => pegaArq('foto', id), set: async (id, d) => { await DB.set('foto:' + id, d); filaArq('foto', id); }, del: async (id, soAqui) => { await apagaChave('foto:' + id); if (!soAqui) filaArq('foto', id, true); } };
// Diminui a foto (máx. 1280 px, JPEG) e grava data/hora e nº da OS no canto, para controle.
function prepararFoto(file, legenda) {
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const max = 1280, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
      const fs = Math.max(16, Math.round(c.width / 38)); g.font = `600 ${fs}px system-ui, sans-serif`;
      const tw = g.measureText(legenda).width, pad = fs * 0.5;
      g.fillStyle = 'rgba(11,31,58,.78)'; g.fillRect(0, c.height - fs - pad * 2, tw + pad * 2, fs + pad * 2);
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(legenda, pad, c.height - pad - fs / 2);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('foto')); };
    img.src = url;
  });
}
const contaFotos = o => { const f = o.fotos || [], a = f.filter(x => x.tipo === 'antes').length, d = f.length - a; return f.length ? `Fotos: ${a} antes, ${d} depois` : ''; };
function verFoto(src) {
  const el = document.createElement('div'); el.className = 'foto-full'; el.innerHTML = `<img src="${src}" alt="Foto do equipamento"><button class="btn" type="button">Fechar</button>`;
  el.onclick = () => el.remove(); document.body.appendChild(el);
}

// ===== Garantia =====
// Regra da empresa: na manutenção, garantia de 90 dias SOMENTE nas peças trocadas. Serviço geral (limpeza, desentupimento,
// reset, ajustes, mão de obra) não tem garantia. Nas vendas: 90 dias para impressora e peça, 30 dias para tinta.
// Art. 50 do CDC: a garantia do fabricante soma-se. Produto seminovo também tem os 90 dias.
const GAR_PADRAO = { servico: 0, nova: 90, seminova: 90, peca: 90, tinta: 30, outro: 90, fabricante: '12 meses do fabricante (conforme o certificado da marca)' };
const GAR_MIN = { servico: 0, nova: 90, seminova: 90, peca: 90, tinta: 30, outro: 30 };
// Serviços da lista que são troca de peça (Troca da cabeça, Troca de peça mecânica, Reparo ou troca eletrônica)
const S4_PECA = [3, 4, 5];
const pecasTrocadas = o => {
  const l = [];
  if (o.pecasDesc) l.push(o.pecasDesc);
  else {
    (o.s4 || []).filter(s => S4_PECA.includes(s.i)).forEach(s => l.push(P.CK.s4[s.i][1].replace(/ \(.*\)$/, '')));
    (o.outros || []).filter(x => /troca|substitu/i.test((x.servico || '') + ' ' + (x.causa || ''))).forEach(x => l.push(x.servico || x.causa));
    if (!l.length && Number(o.pecas) > 0) l.push('Peças');
  }
  return l.join('; ');
};
const somaDias = (iso, d) => { const [y, m, dd] = iso.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, dd + Number(d || 0))); return x.toISOString().slice(0, 10); };
function garantiasPara(tipo, ori, gar) {
  gar = Object.assign({}, GAR_PADRAO, gar || {});
  if (tipo !== 'venda') {
    const pc = pecasTrocadas(ori), l = [];
    if (pc) l.push({ desc: 'Peças trocadas: ' + pc, dias: gar.peca, k: 'peca' });
    l.push({ desc: 'Serviço de manutenção geral (mão de obra, limpeza, desentupimento, reset, ajustes)', dias: 0, k: 'servico', extra: 'Sem garantia' });
    return l;
  }
  const chave = { 'Impressora nova': 'nova', 'Impressora seminova': 'seminova', 'Tinta': 'tinta', 'Peça': 'peca', 'Serviço': 'servico' };
  return ori.itens.map(i => { const k = chave[i.cat] || 'outro'; return { desc: `${i.cat}: ${i.desc || i.cat}`, dias: gar[k], k, extra: k === 'nova' ? 'Mais a garantia do fabricante: ' + gar.fabricante : '' }; });
}
const garAte = r => r && r.garantias && r.garantias.length ? r.garantias.reduce((m, g) => g.dias > 0 && (g.ate || '') > m ? g.ate : m, '') : '';
const garTag = r => { const ate = garAte(r); if (!ate) return ''; return ate >= hoje() ? `<span class="tag t-concluida">Em garantia até ${dBR(ate)}</span>` : `<span class="tag t-recusada">Garantia vencida em ${dBR(ate)}</span>`; };
const reciboDe = o => o && o.reciboId ? S.recibos.find(r => r.id === o.reciboId) : null;

const PADRAO = () => ({ v: 1, cfg: { nome: 'Bulk Ink Express', cnpj: '', responsavel: '', tel: '(98) 98728-9223', email: '', endereco: '', cidade: 'São Luís - MA', pix: '', gar: { ...GAR_PADRAO }, validade: 7, assinatura: '' }, os: [], vendas: [], recibos: [], mov: [], metas: {}, pedidos: [], avaliacoes: [], locacoes: [], visitas: [], apagados: [], syncH: {}, seq: { os: 0, venda: 0, recibo: 0, locacao: 0 }, backup: null, zeradoEm: '' });
let S = PADRAO();
async function carregar() {
  try { const d = await DB.get('dados'); if (d) S = Object.assign(PADRAO(), d, { cfg: Object.assign(PADRAO().cfg, d.cfg || {}) }); S.cfg.gar = Object.assign({}, GAR_PADRAO, S.cfg.gar || {}, { servico: 0 }); }
  catch (e) { try { const d = JSON.parse(localStorage.getItem('bie-gestao') || 'null'); if (d) S = Object.assign(PADRAO(), d); } catch (e2) {} }
}
async function salvar(semSync) {
  if (!semSync) agendarSync();
  try { await DB.set('dados', JSON.parse(JSON.stringify(S))); }
  catch (e) { try { localStorage.setItem('bie-gestao', JSON.stringify(S)); } catch (e2) { toast('Não consegui salvar. Faça uma cópia de segurança.'); } }
}

// ===== Utilidades de tela =====
let tt;
function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
const main = () => $('#main');
const ir = h => { if (location.hash === h) render(); else location.hash = h; };
const tag = st => `<span class="tag t-${st}">${esc(ST[st] || st)}</span>`;
const equipTxt = e => P.equipTxt(e) || 'Impressora';
let LOGO = null;
const dataUrlDe = async u => { const b = await (await fetch(u)).blob(); return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); };
async function carregarLogo() {
  try { P.TEC.sig = await dataUrlDe('assinatura-tecnico.png'); P.TEC.rub = await dataUrlDe('rubrica-tecnico.png'); } catch (e) {}
  try { const b = await (await fetch('logo-doc.png')).blob(); LOGO = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); } catch (e) { LOGO = null; }
}
function abrirArquivo(blob, nome, baixar) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.rel = 'noopener';
  if (baixar) a.download = nome; else a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const waLink = (tel, txt) => { let d = digitos(tel); if (d.length === 10 || d.length === 11) d = '55' + d; return `https://wa.me/${d}?text=${encodeURIComponent(txt)}`; };
// Envia o PDF pelo menu de compartilhar do aparelho (WhatsApp, Gmail...). Se o aparelho não deixar, baixa o PDF e abre a conversa.
async function enviar(via, blob, nome, cli, msg) {
  const file = new File([blob], nome, { type: blob.type || 'application/pdf' });
  if (via === 'email' && cli.email && navigator.clipboard) navigator.clipboard.writeText(cli.email).catch(() => {});
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: nome.replace(/\.pdf$/, ''), text: msg });
      if (via === 'email' && cli.email) toast('E-mail do cliente copiado: cole no campo "Para".', 5000);
      return true;
    } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  abrirArquivo(blob, nome, true);
  if (via === 'wa') {
    if (digitos(cli.tel).length >= 10) window.open(waLink(cli.tel, msg), '_blank', 'noopener');
    toast('PDF salvo no aparelho. Anexe o arquivo na conversa do WhatsApp.', 6000);
  } else {
    location.href = `mailto:${encodeURIComponent(cli.email || '')}?subject=${encodeURIComponent(nome.replace(/\.pdf$/, '').replace(/-/g, ' '))}&body=${encodeURIComponent(msg)}`;
    toast('PDF salvo no aparelho. Anexe o arquivo no e-mail.', 6000);
  }
  return true;
}
const telMask = el => el.addEventListener('input', () => {
  let v = digitos(el.value).slice(0, 11);
  if (v.length > 6) v = `(${v.slice(0, 2)}) ${v.slice(2, v.length - 4)}-${v.slice(-4)}`; else if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
  el.value = v;
});
const moneyBlur = root => $$('input.money', root).forEach(i => i.addEventListener('blur', () => { const v = money(i.value); i.value = v === null ? '' : mIn(v); }));

// ===== Assinatura na tela (dedo ou caneta) =====
function assinaturaPad(canvas) {
  const ctx = canvas.getContext('2d'); let desenhando = false, vazio = true, ult = null;
  const ajustar = () => {
    const r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B1F3A'; ctx.lineWidth = 2.4; vazio = true;
    const h = canvas.parentElement.querySelector('.hint'); if (h) h.hidden = false;
  };
  const pos = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); desenhando = true; ult = pos(e); canvas.setPointerCapture(e.pointerId);
    ctx.beginPath(); ctx.arc(ult.x, ult.y, 1.2, 0, Math.PI * 2); ctx.fillStyle = '#0B1F3A'; ctx.fill();
    vazio = false; const h = canvas.parentElement.querySelector('.hint'); if (h) h.hidden = true;
  });
  canvas.addEventListener('pointermove', e => {
    if (!desenhando) return; e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    evs.forEach(ev => { const p = pos(ev); ctx.lineWidth = ev.pressure && ev.pointerType === 'pen' ? 1.4 + ev.pressure * 2.4 : 2.4; ctx.beginPath(); ctx.moveTo(ult.x, ult.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ult = p; });
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => canvas.addEventListener(t, () => { desenhando = false; }));
  ajustar();
  let w = canvas.getBoundingClientRect().width;
  const onR = () => { const nw = canvas.getBoundingClientRect().width; if (Math.abs(nw - w) > 2 && document.body.contains(canvas)) { w = nw; ajustar(); } };
  window.addEventListener('resize', onR);
  return {
    limpar: ajustar,
    vazio: () => vazio,
    png() { // recorta só a parte desenhada
      const W = canvas.width, H = canvas.height, d = ctx.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = 0, y1 = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 <= x0) return null;
      const pad = 8, c = document.createElement('canvas'); c.width = x1 - x0 + pad * 2; c.height = y1 - y0 + pad * 2;
      c.getContext('2d').drawImage(canvas, x0 - pad, y0 - pad, c.width, c.height, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    }
  };
}
const padHTML = (id, dica) => `<div class="pad-wrap"><canvas id="${id}"></canvas><div class="base"></div><div class="hint">${esc(dica)}</div></div>`;

// ===== Clientes (montados a partir do histórico) =====
const chaveCli = c => digitos(c?.tel) || String(c?.nome || '').trim().toLowerCase();
function clientes() {
  const m = new Map();
  const add = (c, data) => {
    if (!c || !(c.nome || c.tel)) return; const k = chaveCli(c); const a = m.get(k) || { k, ult: '' };
    ['nome', 'tel', 'email', 'endereco', 'doc'].forEach(f => { if (c[f] && (!a[f] || (data || '') >= a.ult)) a[f] = c[f]; });
    if ((data || '') > a.ult) a.ult = data || ''; m.set(k, a);
  };
  S.os.forEach(o => add(o.cliente, o.data)); S.vendas.forEach(v => add(v.cliente, v.data)); S.recibos.forEach(r => add(r.cliente, r.data));
  return [...m.values()].sort((a, b) => (b.ult || '').localeCompare(a.ult || ''));
}
const clienteCampos = (c = {}) => `
  <div class="grid g2">
    <label class="f">Nome do cliente *<input name="c_nome" list="dl-cli" required autocomplete="off" value="${esc(c.nome)}"></label>
    <label class="f">WhatsApp / telefone<input name="c_tel" type="tel" inputmode="tel" placeholder="(98) 9 0000-0000" value="${esc(c.tel)}"></label>
    <label class="f">E-mail<input name="c_email" type="email" inputmode="email" value="${esc(c.email)}"></label>
    <label class="f">Endereço / bairro<input name="c_endereco" value="${esc(c.endereco)}"></label>
    <label class="f">CPF ou CNPJ (opcional, sai no recibo)<input name="c_doc" inputmode="numeric" value="${esc(c.doc)}"></label>
  </div>
  <datalist id="dl-cli">${clientes().map(c => `<option value="${esc(c.nome)}">${esc(c.tel || '')}</option>`).join('')}</datalist>`;
function ligarCliente(form) {
  telMask(form.c_tel);
  form.c_nome.addEventListener('change', () => {
    const c = clientes().find(x => (x.nome || '').toLowerCase() === form.c_nome.value.trim().toLowerCase()); if (!c) return;
    ['tel', 'email', 'endereco', 'doc'].forEach(f => { if (!form['c_' + f].value && c[f]) form['c_' + f].value = c[f]; });
    toast('Dados do cliente preenchidos pelo histórico.');
  });
}
const lerCliente = f => ({ nome: f.c_nome.value.trim(), tel: f.c_tel.value.trim(), email: f.c_email.value.trim(), endereco: f.c_endereco.value.trim(), doc: f.c_doc.value.trim() });
const equipCampos = (e = {}) => `
  <div class="grid g2">
    <label class="f">Impressora (tipo)<input name="e_impressora" list="dl-tipo" value="${esc(e.impressora)}" placeholder="Multifuncional de tanque"></label>
    <label class="f">Marca<select name="e_marca">${['', 'Epson', 'Canon', 'HP', 'Brother', 'Outra'].map(m => `<option ${m === (e.marca || '') ? 'selected' : ''} value="${m}">${m || 'Escolha'}</option>`).join('')}</select></label>
    <label class="f">Modelo<input name="e_modelo" list="dl-mod" value="${esc(e.modelo)}" placeholder="Ex.: L3250" autocomplete="off"></label>
    <label class="f">Número de série<input name="e_serie" value="${esc(e.serie)}" autocapitalize="characters" placeholder="Etiqueta atrás da impressora"></label>
  </div>
  <datalist id="dl-tipo">${TIPOS_IMP.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
  <datalist id="dl-mod"></datalist>`;
function ligarEquip(form) {
  const fill = () => { $('#dl-mod').innerHTML = (MODELOS[form.e_marca.value] || []).map(m => `<option value="${esc(m)}">`).join(''); };
  form.e_marca.addEventListener('change', fill); fill();
}
const lerEquip = f => ({ impressora: f.e_impressora.value.trim(), marca: f.e_marca.value, modelo: f.e_modelo.value.trim(), serie: f.e_serie.value.trim().toUpperCase() });

// ===== Telas =====
const telas = {};

telas.inicio = () => {
  const mes = hoje().slice(0, 7);
  const conclMes = S.recibos.filter(r => (r.data || '').startsWith(mes) && r.tipo !== 'venda');
  const vendMes = S.recibos.filter(r => (r.data || '').startsWith(mes) && r.tipo === 'venda');
  const somaR = arr => arr.reduce((s, r) => s + (Number(r.total) || 0), 0);
  const aguard = S.os.filter(o => o.status === 'orcamento'), manut = S.os.filter(o => o.status === 'aprovada'), abertas = S.os.filter(o => o.status === 'aberta');
  const avisos = [];
  if (!S.cfg.assinatura && S.cfg.assTec === false) avisos.push('Falta a <b>assinatura da empresa</b>, que entra no orçamento, na OS e no recibo.');
  if (!S.cfg.pinHash) avisos.push('Coloque uma <b>senha</b> no app para só você abrir.');
  if (!S.cfg.cnpj) avisos.push('O <b>CNPJ</b> ainda está em branco. Quando abrir a empresa, é só preencher em Ajustes.');
  const tec = ehTec();
  if (tec) avisos.length = 0;
  const ma = mesAnt(mes, 1), avisoRel = !tec && Number(hoje().slice(8)) <= 10 && !(S.relEnv || {})[ma] && (servDoMes(ma).length || vendDoMes(ma).length) ? `<div class="warn">O <b>relatório de ${nomeMes(ma)}</b> está pronto para enviar por e-mail. <a href="#negocio/${ma}">Abrir →</a></div>` : '';
  const diasBk = S.backup ? Math.floor((Date.now() - new Date(S.backup)) / 864e5) : null;
  const temDados = S.os.length + S.vendas.length > 0;
  main().innerHTML = `
    ${cartaoInstalar()}
    ${avisoSync()}${avisoRel}${avisos.length ? `<div class="warn">${avisos.join('<br>')}<br><a href="#ajustes">Abrir Ajustes →</a></div>` : ''}
    ${!tec && temDados && !syncOn() && (diasBk === null || diasBk >= 7) ? `<div class="warn">Os dados ficam guardados só neste aparelho. ${diasBk === null ? 'Você ainda não fez' : `A última foi há ${diasBk} dias. Faça`} uma <b>cópia de segurança</b>. <a href="#ajustes/backup">Fazer agora →</a></div>` : ''}
    <div class="home-act">
      <button data-go="#agenda" style="background:linear-gradient(135deg,#1fa855,#0077c8)">Agenda de visitas<span>${visHoje().length ? `${visHoje().length} visita(s) hoje` : 'Marcar dia e hora, avisar no WhatsApp'}</span></button>
      <button data-go="#atendimento/novo" style="background:linear-gradient(135deg,#00AEEF,#0077c8)">+ Novo atendimento<span>Checklist que vira OS</span></button>
      <button data-go="#atendimento/novo/orcamento" style="background:linear-gradient(135deg,#7a4fd6,#EC008C)">+ Novo orçamento<span>Para enviar ao cliente</span></button>
      <button data-go="#venda/nova" style="background:linear-gradient(135deg,#ff8a00,#EC008C)">+ Nova venda<span>Impressora, tinta, peça</span></button>
      <button data-go="#locacoes" style="background:linear-gradient(135deg,#12a150,#0077c8)">Locação e planos<span>${locAtivas().length ? `${locAtivas().length} contrato(s) · ${brl(locAtivas().reduce((s, l) => s + totalLoc(l), 0))}/mês` : 'Impressoras locadas e contratos'}</span></button>
      ${tec ? '' : `<button data-go="#negocio" style="background:linear-gradient(135deg,#0B1F3A,#24406b)">Visão do negócio<span>${(S.pedidos || []).filter(p => p.status === 'novo').length ? `${(S.pedidos || []).filter(p => p.status === 'novo').length} pedido(s) novo(s) do site` : 'Indicadores, metas e estoque'}</span></button>`}
    </div>
    <div class="kpis">
      ${tec ? '' : `<div class="kpi"><span>Serviços no mês</span><b>${brl(somaR(conclMes))}</b><span>${conclMes.length} recibo(s)</span></div>
      <div class="kpi"><span>Vendas no mês</span><b>${brl(somaR(vendMes))}</b><span>${vendMes.length} venda(s)</span></div>`}
      <div class="kpi"><span>Aguardando aprovação</span><b>${aguard.length}</b></div>
      <div class="kpi"><span>Em manutenção</span><b>${manut.length}</b></div>
    </div>
    <div class="card"><h3>Histórico de manutenções</h3><label class="f"><input id="busca" type="search" placeholder="Nº de série, nome, CPF ou telefone" autocomplete="off"></label><div id="res" style="margin-top:10px"></div></div>
    ${visHoje().length ? `<h3 style="margin-top:18px">Visitas de hoje (${visHoje().length})</h3><div class="list">${visHoje().map(itemVis).join('')}</div>` : ''}
    ${bloco('Em manutenção', manut)}${bloco('Aguardando o cliente aprovar', aguard)}${bloco('Checklist feito, falta enviar orçamento', abertas)}
    ${!temDados ? '<p class="empty">Nenhum atendimento ainda. Toque em "Novo atendimento" para começar.</p>' : ''}`;
  $$('[data-go]').forEach(b => b.onclick = () => ir(b.dataset.go));
  const busca = $('#busca');
  busca.oninput = () => { $('#res').innerHTML = buscaHist(busca.value); };
};
const bloco = (tit, arr) => arr.length ? `<h3 style="margin-top:18px">${esc(tit)} (${arr.length})</h3><div class="list">${arr.slice(0, 6).map(itemOS).join('')}</div>` : '';
const itemOS = o => `<a class="item" href="#os/${o.id}"><div class="m"><b>OS ${num(o.num)} · ${esc(o.cliente?.nome || 'Sem nome')}</b><span>${esc(equipTxt(o.equip))} · ${dBR(o.data)}</span>${tag(o.status)}</div><div class="r">${brl(P.totalOS(o))}</div></a>`;

function listaFiltrada(titulo, base, filtros, itemFn, botao) {
  let f = filtros[0][0], q = '';
  main().innerHTML = `<h2>${titulo}</h2>${botao || ''}
    <label class="f" style="margin:12px 0"><input id="q" type="search" placeholder="Buscar por nome, telefone, modelo ou nº"></label>
    <div class="chips">${filtros.map(([k, n]) => `<button data-f="${k}" aria-pressed="${k === f}">${n}</button>`).join('')}</div><div class="list" id="lst"></div>`;
  const draw = () => {
    const qd = digitos(q);
    const arr = base().filter(x => filtros.find(y => y[0] === f)[2](x)).filter(x => {
      if (!q) return true; const s = JSON.stringify([x.cliente, x.equip, x.itens, num(x.num)]).toLowerCase();
      return s.includes(q.toLowerCase()) || (qd.length >= 3 && digitos(s).includes(qd));
    });
    $('#lst').innerHTML = arr.length ? arr.map(itemFn).join('') : '<p class="empty">Nada por aqui.</p>';
  };
  $('.chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; f = b.dataset.f; $$('.chips button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); };
  $('#q').oninput = e => { q = e.target.value.trim(); draw(); };
  $$('[data-go]').forEach(b => b.onclick = () => ir(b.dataset.go));
  draw();
}
const porData = arr => [...arr].sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.num || 0) - (a.num || 0));

telas.os = () => listaFiltrada('Ordens de Serviço', () => porData(S.os), [
  ['todas', 'Todas', () => true], ['aberta', 'Abertas', o => o.status === 'aberta'], ['orcamento', 'Aguardando', o => o.status === 'orcamento'],
  ['aprovada', 'Em manutenção', o => o.status === 'aprovada'], ['concluida', 'Concluídas', o => o.status === 'concluida'], ['recusada', 'Recusadas', o => o.status === 'recusada']
], itemOS, '<button class="btn big" data-go="#atendimento/novo">+ Novo atendimento (checklist)</button>');

telas.orcamentos = () => listaFiltrada('Orçamentos', () => porData(S.os), [
  ['enviados', 'Enviados', o => !!o.orcData], ['orcamento', 'Aguardando', o => o.status === 'orcamento'], ['aprov', 'Aprovados', o => ['aprovada', 'concluida'].includes(o.status) && o.orcData],
  ['recusada', 'Recusados', o => o.status === 'recusada'], ['aberta', 'Falta enviar', o => o.status === 'aberta']
], o => `<a class="item" href="#os/${o.id}"><div class="m"><b>Orçamento ${num(o.num)} · ${esc(o.cliente?.nome || '')}</b><span>${esc(equipTxt(o.equip))} · ${o.orcData ? 'enviado ' + dBR(o.orcData) : 'não enviado'}</span>${tag(o.status)}</div><div class="r">${brl(P.totalOS(o))}</div></a>`,
'<button class="btn big" data-go="#atendimento/novo/orcamento">+ Novo orçamento</button>');

const totalVenda = v => (v.itens || []).reduce((s, i) => s + (Number(i.valor) || 0) * (Number(i.qtd) || 1), 0);
telas.vendas = () => listaFiltrada('Vendas', () => porData(S.vendas), [
  ['todas', 'Todas', () => true], ['imp', 'Impressoras', v => v.itens.some(i => i.cat.startsWith('Impressora'))], ['tinta', 'Tintas', v => v.itens.some(i => i.cat === 'Tinta')],
  ['peca', 'Peças', v => v.itens.some(i => i.cat === 'Peça')], ['semrec', 'Sem recibo', v => !v.reciboId]
], v => `<a class="item" href="#venda/${v.id}"><div class="m"><b>Venda ${num(v.num)} · ${esc(v.cliente?.nome || '')}</b><span>${esc(v.itens.map(i => i.desc || i.cat).join(', '))} · ${dBR(v.data)}</span>${v.reciboId ? '<span class="tag t-concluida">Com recibo</span>' : '<span class="tag t-orcamento">Sem recibo</span>'}</div><div class="r">${brl(totalVenda(v))}</div></a>`,
'<button class="btn big" data-go="#venda/nova">+ Nova venda</button>');

telas.recibos = () => listaFiltrada('Recibos', () => porData(S.recibos), [
  ['todos', 'Todos', () => true], ['servico', 'Serviços', r => r.tipo !== 'venda'], ['venda', 'Vendas', r => r.tipo === 'venda'], ['sem', 'Sem assinatura do cliente', r => !r.assinatura]
], r => `<a class="item" href="#recibo/${r.id}"><div class="m"><b>Recibo ${num(r.num)} · ${esc(r.cliente?.nome || '')}</b><span>${esc(r.ref || '')} · ${dBR(r.data)} · ${esc(r.pagamento || '')}</span>${r.assinatura ? '<span class="tag t-concluida">Assinado</span>' : '<span class="tag t-orcamento">Sem assinatura</span>'}</div><div class="r">${brl(r.total)}</div></a>`);

// ----- Atendimento: checklist que gera a OS -----
telas.atendimento = (id, modo) => {
  const pre = id === 'novo' ? window.__prefill : null; window.__prefill = null;
  const novo_ = { data: hoje(), modo: 'trouxe', origem: ORIGENS[0], s1: [], s2: [], s3: [], s4: [], outros: [] };
  const novo = id === 'novo', o = novo ? Object.assign(novo_, pre || {}) : S.os.find(x => x.id === id);
  if (!o) return ir('#os');
  const soOrc = novo && modo === 'orcamento';
  const sel4 = Object.fromEntries((o.s4 || []).map(s => [s.i, s.valor]));
  const marcas = (nome, itens, marc, extra = {}) => `<div class="chk">${itens.map((t, i) => `<label><input type="checkbox" name="${nome}" value="${i}" ${marc.includes(i) ? 'checked' : ''}><span>${esc(t)}${extra[i] || ''}</span></label>`).join('')}</div>`;
  const sec = (n, t) => `<div class="sec-h"><b style="background:${COR[(n - 1) % 5]}">${n}</b><h3 style="margin:0">${esc(t)}</h3></div>`;
  const outroRow = (x = {}) => `<div class="outro"><input name="o_causa" placeholder="Causa / item" value="${esc(x.causa)}"><input name="o_serv" placeholder="Serviço" value="${esc(x.servico)}"><input name="o_val" class="money" inputmode="decimal" placeholder="R$" value="${esc(mIn(x.valor))}"><button type="button" class="del" aria-label="Remover">×</button></div>`;
  main().innerHTML = `<h2>${novo ? (soOrc ? 'Novo orçamento' : 'Novo atendimento') : 'Editar OS ' + num(o.num)}</h2>
  <p class="muted" style="margin-top:-8px">${novo ? 'Preencha na hora do atendimento. Ao salvar, a OS sai pronta com estes dados.' : 'As mudanças valem para a OS, o checklist, o orçamento e o recibo.'}</p>
  <form id="fa" autocomplete="off">
    <div class="card"><h3>Atendimento</h3><div class="grid g3">
      <label class="f">Data<input type="date" name="data" value="${esc(o.data)}" required></label>
      <label class="f">Como chegou<select name="origem">${ORIGENS.map(x => `<option ${x === o.origem ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f" id="deslBox">Deslocamento (R$)<input name="deslocamento" class="money" inputmode="decimal" placeholder="30,00 a 50,00" value="${esc(mIn(o.deslocamento))}"></label>
    </div>
    <div class="tog" style="margin-top:12px"><label><input type="radio" name="modo" value="trouxe" ${o.modo !== 'visita' ? 'checked' : ''}>Cliente trouxe a impressora</label><label><input type="radio" name="modo" value="visita" ${o.modo === 'visita' ? 'checked' : ''}>Visita no local</label></div></div>
    <div class="card"><h3>Cliente</h3>${clienteCampos(o.cliente)}</div>
    <div class="card"><h3>Equipamento</h3>${equipCampos(o.equip)}</div>
    <div class="card"><h3>Problema informado pelo cliente</h3><label class="f"><textarea name="defeito" placeholder="O que o cliente contou: luzes piscando, não puxa papel, falhas na impressão...">${esc(o.defeito)}</textarea></label></div>
    <details class="card" ${soOrc ? '' : 'open'}><summary>${sec(1, 'Sintomas relatados')}</summary>${marcas('s1', CK.s1, o.s1 || [], { 2: ' <small class="muted">(carro ou papel travado)</small>' })}</details>
    <details class="card" ${soOrc ? '' : 'open'}><summary>${sec(2, 'Verificações iniciais (sem abrir)')}</summary>${marcas('s2', CK.s2, o.s2 || [])}</details>
    <details class="card" ${soOrc ? '' : 'open'}><summary>${sec(3, 'Diagnóstico técnico')}</summary>${marcas('s3', CK.s3, o.s3 || [])}
      <div class="g2m" style="margin-top:10px"><label class="f">Contador das almofadas (%)<input name="contador" inputmode="decimal" value="${esc(o.contador)}"></label><label class="f">Resultado do teste de bocais<input name="nozzle" value="${esc(o.nozzle)}" placeholder="Ex.: falhas no preto"></label></div></details>
    <div class="card">${sec(4, 'Causa provável e serviço indicado')}<p class="muted" style="margin:0 0 4px">Marque o que foi encontrado e coloque o valor de cada serviço.</p>
      ${CK.s4.map(([causa, serv, faixa], i) => `<div class="svc"><input type="checkbox" name="s4" value="${i}" ${i in sel4 ? 'checked' : ''} aria-label="${esc(causa)}"><div class="t"><b>${esc(causa)}</b><span>${esc(serv)}${faixa ? ' · ' + esc(faixa) : ''}</span></div><input class="v money" name="v4_${i}" inputmode="decimal" placeholder="R$" value="${esc(mIn(sel4[i]))}"></div>`).join('')}
      <div id="outros">${(o.outros || []).map(outroRow).join('')}</div>
      <button type="button" class="btn sec" id="addOutro" style="margin-top:10px">+ Outro serviço</button>
      <div class="g2m" style="margin-top:12px"><label class="f">Peças (R$)<input name="pecas" class="money" inputmode="decimal" value="${esc(mIn(o.pecas))}"></label><label class="f">Quais peças foram trocadas<input name="pecasDesc" placeholder="Ex.: eixo dos roletes de papel" value="${esc(o.pecasDesc)}"></label></div>
      <p class="muted" style="margin:6px 0 0;font-size:13px">Garantia de 90 dias só nas peças trocadas. Serviço geral não tem garantia.</p>
    </div>
    <div class="card">${sec(5, 'Atendimento e observações')}
      <div class="chk"><label><input type="checkbox" name="teste" ${o.teste ? 'checked' : ''}><span>Teste de impressão final OK</span></label><label><input type="checkbox" name="devolvida" ${o.devolvida ? 'checked' : ''}><span>Peça substituída devolvida ao cliente</span></label></div>
      <label class="f" style="margin-top:8px">Observações<textarea name="obs">${esc(o.obs)}</textarea></label></div>
    <div class="tot"><span>Total</span><span id="tot">R$ 0,00</span></div>
    <div class="sticky-save"><button class="btn big" type="submit">${novo ? 'Salvar e gerar OS' : 'Salvar alterações'}</button></div>
  </form>`;
  const f = $('#fa');
  ligarCliente(f); ligarEquip(f); moneyBlur(f);
  const outros = $('#outros');
  $('#addOutro').onclick = () => { outros.insertAdjacentHTML('beforeend', outroRow()); moneyBlur(outros.lastElementChild); outros.lastElementChild.querySelector('input').focus(); };
  outros.onclick = e => { if (e.target.classList.contains('del')) { e.target.parentElement.remove(); calc(); } };
  const ler = () => {
    const fd = new FormData(f);
    const s4 = fd.getAll('s4').map(Number).map(i => ({ i, valor: money(fd.get('v4_' + i)) }));
    const oc = fd.getAll('o_causa'), os_ = fd.getAll('o_serv'), ov = fd.getAll('o_val');
    return {
      data: fd.get('data') || hoje(), origem: fd.get('origem'), modo: fd.get('modo'), deslocamento: money(fd.get('deslocamento')),
      cliente: lerCliente(f), equip: lerEquip(f), defeito: fd.get('defeito').trim(),
      s1: fd.getAll('s1').map(Number), s2: fd.getAll('s2').map(Number), s3: fd.getAll('s3').map(Number), contador: fd.get('contador').trim(), nozzle: fd.get('nozzle').trim(),
      s4, outros: oc.map((c, i) => ({ causa: c.trim(), servico: os_[i].trim(), valor: money(ov[i]) })).filter(x => x.causa || x.servico || x.valor),
      pecas: money(fd.get('pecas')), pecasDesc: String(fd.get('pecasDesc') || '').trim(), teste: fd.has('teste'), devolvida: fd.has('devolvida'), obs: fd.get('obs').trim()
    };
  };
  const calc = () => { const d = ler(); $('#tot').textContent = brl(P.totalOS(d)); $('#deslBox').style.display = d.modo === 'visita' ? '' : 'none'; };
  f.addEventListener('input', e => {
    if (e.target.classList.contains('v')) { const cb = e.target.parentElement.querySelector('input[type=checkbox]'); if (e.target.value && !cb.checked) cb.checked = true; }
    calc();
  });
  f.addEventListener('change', calc); calc();
  f.onsubmit = async e => {
    e.preventDefault();
    const d = ler();
    if (!d.cliente.nome) { toast('Coloque o nome do cliente.'); f.c_nome.focus(); return; }
    let alvo;
    if (novo) { S.seq.os++; alvo = { id: uid(), num: S.seq.os, status: 'aberta', criado: agora(), hist: [{ q: agora(), t: soOrc ? 'Orçamento criado' : 'Checklist preenchido · OS gerada' }], ...d }; if (pre && pre.pedidoId) { alvo.pedidoId = pre.pedidoId; const pd = (S.pedidos || []).find(x => x.id === pre.pedidoId); if (pd) { pd.status = 'atendido'; pd.atendimento = 'OS ' + num(alvo.num); pd._mudou = true; } } if (pre && pre.visitaId) { const vv = visitas().find(x => x.id === pre.visitaId); if (vv) { vv.osId = alvo.id; (alvo.hist = alvo.hist || []).push({ q: agora(), t: 'Aberta na visita ao cliente' }); } } S.os.push(alvo); }
    else { alvo = Object.assign(o, d); (o.hist = o.hist || []).push({ q: agora(), t: 'OS editada' }); }
    await salvar(); toast(novo ? `OS ${num(alvo.num)} gerada.` : 'Alterações salvas.');
    ir('#os/' + alvo.id);
  };
};

const msgCk = (o, cfg) => `Olá, ${primeiro(o.cliente.nome)}! Segue o checklist da sua impressora ${equipTxt(o.equip)} (OS nº ${num(o.num)}) da ${cfg.nome || 'Bulk Ink Express'}, com tudo o que foi verificado, o diagnóstico e o serviço indicado.\n\nQualquer dúvida, é só responder aqui.`;
const msgOrc = (o, cfg) => `Olá, ${primeiro(o.cliente.nome)}! Segue o orçamento nº ${num(o.num)} da ${cfg.nome || 'Bulk Ink Express'} para a sua impressora ${equipTxt(o.equip)}.${P.totalOS(o) ? ` Valor total: ${brl(P.totalOS(o))}.` : ''}\n\nPara aprovar, é só responder *APROVADO* aqui. Validade: ${cfg.validade || 7} dias.`;
const nomeArq = (tipo, n, nome) => `${tipo}-${num(n)}-${slug(nome) || 'cliente'}.pdf`;

telas.os_det = id => {
  const o = S.os.find(x => x.id === id); if (!o) return ir('#os');
  const c = o.cliente || {}, e = o.equip || {}, sv = P.servicos(o), rec = o.reciboId && S.recibos.find(r => r.id === o.reciboId);
  const envioBtns = `<div class="btns"><button class="btn wa" data-a="orc-wa">${ICO.wa}Enviar orçamento por WhatsApp</button><button class="btn mail" data-a="orc-mail">${ICO.mail}Enviar por e-mail</button></div>`;
  const passo = {
    aberta: `<h3>Próximo passo: enviar o orçamento</h3><p class="muted">O PDF sai preenchido, com a assinatura da empresa. O cliente aprova respondendo no WhatsApp.</p>${envioBtns}<div class="btns" style="margin-top:10px"><button class="btn sec" data-a="aprovar">Cliente já aprovou</button></div>`,
    orcamento: `<h3>Aguardando o cliente aprovar</h3><p class="muted">Orçamento enviado em ${dBR(o.orcData)}. Quando ele responder no WhatsApp, marque aqui.</p><div class="btns"><button class="btn ok" data-a="aprovar">✓ Cliente aprovou</button><button class="btn bad" data-a="recusar">Cliente recusou</button></div><details style="margin-top:12px"><summary class="muted">Enviar de novo</summary><div style="margin-top:10px">${envioBtns}</div></details>`,
    aprovada: `<h3>Em manutenção</h3><p class="muted">Aprovado em ${dBR(o.aprovadoEm)}. Quando terminar o serviço, faça o recibo: o cliente assina aqui na tela e você já envia.</p><button class="btn big ok" data-go="#recibo-novo/os/${o.id}">Serviço pronto: fazer recibo</button>`,
    concluida: `<h3>Serviço concluído</h3>${rec ? `<p class="muted">Recibo nº ${num(rec.num)} de ${dBR(rec.data)}.</p><p>${garTag(rec)}</p><button class="btn big" data-go="#recibo/${rec.id}">Ver e enviar recibo</button>` : `<button class="btn big ok" data-go="#recibo-novo/os/${o.id}">Fazer recibo</button>`}`,
    recusada: `<h3>Orçamento recusado</h3><p class="muted">Se o cliente mudar de ideia, reabra.</p><button class="btn sec" data-a="reabrir">Reabrir OS</button>`
  }[o.status];
  main().innerHTML = `<h2>OS ${num(o.num)} ${tag(o.status)}</h2>
    <div class="card">${passo}</div>
    ${cartaoPainel(o)}
    ${['aprovada', 'concluida'].includes(o.status) ? cartaoPedirAval(o, `OS nº ${num(o.num)}`) : ''}
    ${['aprovada', 'concluida'].includes(o.status) ? cartaoNF('os', o) : ''}
    ${cartaoVisitasOS(o)}
    <div class="card"><h3>Checklist do atendimento</h3><p class="muted" style="margin-top:-6px">Mande para o cliente o que foi verificado na impressora, com o diagnóstico e o serviço indicado.${o.ckEnviado ? ` Último envio: ${new Date(o.ckEnviado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}</p>
      <div class="btns"><button class="btn wa" data-a="ck-wa">${ICO.wa}Enviar checklist por WhatsApp</button><button class="btn mail" data-a="ck-mail">${ICO.mail}Enviar por e-mail</button></div></div>
    <div class="card"><h3>Documentos em PDF</h3><div class="btns">
      <button class="btn sec" data-a="pdf-os">${ICO.doc}OS (uso interno)</button><button class="btn sec" data-a="pdf-ck">${ICO.doc}Checklist</button><button class="btn sec" data-a="pdf-orc">${ICO.doc}Orçamento</button>${rec ? `<button class="btn sec" data-go="#recibo/${rec.id}">${ICO.doc}Recibo</button>` : ''}
    </div></div>
    <div class="card"><h3>Cliente</h3>
      <div class="row"><span>Nome</span><span><a href="#cliente/${encodeURIComponent(chaveCli(c))}">${esc(c.nome)}</a></span></div>
      ${c.tel ? `<div class="row"><span>WhatsApp</span><span><a href="${esc(waLink(c.tel, `Olá, ${primeiro(c.nome)}! Aqui é da Bulk Ink Express.`))}" target="_blank" rel="noopener">${esc(c.tel)}</a></span></div>` : ''}
      ${c.email ? `<div class="row"><span>E-mail</span><span>${esc(c.email)}</span></div>` : ''}${c.endereco ? `<div class="row"><span>Endereço</span><span>${esc(c.endereco)}</span></div>` : ''}
    </div>
    <div class="card"><h3>Equipamento e serviço</h3>
      <div class="row"><span>Impressora</span><span>${esc(equipTxt(e))}</span></div><div class="row"><span>Nº de série</span><span>${esc(e.serie || '-')}</span></div>
      <div class="row"><span>Problema</span><span>${esc(o.defeito || '-')}</span></div>
      ${sv.map(s => `<div class="row"><span>${esc(s.servico)}</span><span>${s.valor ? brl(s.valor) : 'a definir'}</span></div>`).join('')}
      ${o.modo === 'visita' ? `<div class="row"><span>Deslocamento</span><span>${o.deslocamento ? brl(o.deslocamento) : 'a definir'}</span></div>` : ''}${o.pecas ? `<div class="row"><span>Peças</span><span>${brl(o.pecas)}</span></div>` : ''}
      <div class="tot" style="margin-top:10px"><span>Total</span><span>${brl(P.totalOS(o))}</span></div>
    </div>
    <div class="card" id="fotos"><h3>Fotos do equipamento</h3><p class="muted" style="margin-top:-6px">Só para o seu controle: não vão para o cliente nem para o recibo. Tire o "antes" quando estiver com a impressora em mãos (no local ou na bancada) e o "depois" ao terminar.</p>
      ${['antes', 'depois'].map(t => `<div style="margin-top:12px"><b style="color:var(--navy)">${t === 'antes' ? 'Antes do serviço' : 'Depois do serviço'}</b><div class="fotos" data-tipo="${t}">${(o.fotos || []).filter(f => f.tipo === t).map(f => `<button type="button" class="ft" data-foto="${f.id}" aria-label="Ver foto"><span class="muted">…</span></button>`).join('')}
        <label class="ft add"><input type="file" accept="image/*" capture="environment" multiple hidden data-addfoto="${t}"><span>+ Foto</span></label></div></div>`).join('')}
    </div>
    <div class="card"><h3>Histórico</h3>${(o.hist || []).slice().reverse().map(h => `<div class="row"><span>${new Date(h.q).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><span>${esc(h.t)}</span></div>`).join('')}</div>
    <div class="btns"><button class="btn sec" data-go="#atendimento/${o.id}">Editar OS</button><button class="btn bad" data-a="del">Excluir OS</button></div>`;
  const reg = async (t, patch) => { Object.assign(o, patch); (o.hist = o.hist || []).push({ q: agora(), t }); await salvar(); render(); };
  const pdfOrc = () => P.orcamento(o, S.cfg, LOGO);
  const acoes = {
    'pdf-os': () => abrirArquivo(P.ordemServico(o, S.cfg, LOGO), nomeArq('OS', o.num, c.nome)),
    'pdf-ck': () => abrirArquivo(P.checklist(o, S.cfg, LOGO), nomeArq('Checklist', o.num, c.nome)),
    'pdf-orc': () => abrirArquivo(pdfOrc(), nomeArq('Orcamento', o.num, c.nome)),
    'ck-wa': async () => { if (await enviar('wa', P.checklist(o, S.cfg, LOGO), nomeArq('Checklist', o.num, c.nome), c, msgCk(o, S.cfg))) reg('Checklist enviado ao cliente por WhatsApp', { ckEnviado: agora() }); },
    'ck-mail': async () => { if (await enviar('email', P.checklist(o, S.cfg, LOGO), nomeArq('Checklist', o.num, c.nome), c, msgCk(o, S.cfg))) reg('Checklist enviado ao cliente por e-mail', { ckEnviado: agora() }); },
    'orc-wa': async () => { if (!o.orcData) o.orcData = hoje(); if (await enviar('wa', pdfOrc(), nomeArq('Orcamento', o.num, c.nome), c, msgOrc(o, S.cfg))) reg('Orçamento enviado por WhatsApp', o.status === 'aberta' ? { status: 'orcamento' } : {}); },
    'orc-mail': async () => { if (!o.orcData) o.orcData = hoje(); if (await enviar('email', pdfOrc(), nomeArq('Orcamento', o.num, c.nome), c, msgOrc(o, S.cfg))) reg('Orçamento enviado por e-mail', o.status === 'aberta' ? { status: 'orcamento' } : {}); },
    'painel-wa': () => salvarPainel(o, true),
    'painel-salvar': () => salvarPainel(o, false),
    'pedir-aval': () => pedirAval(o, `OS nº ${num(o.num)}`),
    aprovar: async () => {
      await reg('Cliente aprovou o orçamento · entrou em manutenção', { status: 'aprovada', aprovadoEm: hoje(), etapa: null });
      if (!visDaOS(o).some(v => ['agendada', 'caminho', 'chegou'].includes(v.status)) && confirm(o.modo === 'visita' ? 'Cliente aprovou! Quer marcar agora o dia e a hora da visita?' : 'Cliente aprovou! Precisa buscar a impressora na casa do cliente? Toque OK para marcar o dia e a hora.')) visOS(o.modo === 'visita' ? 'manutencao' : 'coleta');
    },
    recusar: () => { if (confirm('Marcar o orçamento como recusado?')) reg('Cliente recusou o orçamento', { status: 'recusada' }); },
    reabrir: () => reg('OS reaberta', { status: o.orcData ? 'orcamento' : 'aberta', etapa: null }),
    del: async () => { if (!confirm(`Excluir a OS ${num(o.num)} de ${c.nome}? Isso não tem volta.`)) return; for (const f of (o.fotos || [])) await FOTO.del(f.id); S.os = S.os.filter(x => x !== o); marcarApagado('os', o.id); await salvar(); toast('OS excluída.'); ir('#os'); }
  };
  const visOS = tipo => { const pd = o.pedidoId && (S.pedidos || []).find(x => x.id === o.pedidoId); agendarDe({ osId: o.id, tipo, cliente: { ...c }, data: pd && pd.dia >= hoje() && tipo !== 'entrega' && tipo !== 'retirada' ? pd.dia : hoje(), hora: pd && tipo !== 'entrega' && tipo !== 'retirada' ? (pd.hora || '') : '', sugestao: pd && tipo !== 'entrega' && tipo !== 'retirada' ? pd.periodo : '' }); };
  main().onclick = ev => { const b = ev.target.closest('[data-a],[data-go],[data-vis]'); if (!b) return; if (b.dataset.vis) return visOS(b.dataset.vis); if (b.dataset.go) return ir(b.dataset.go); const fn = acoes[b.dataset.a]; if (fn) fn(); };
  // fotos: carrega as miniaturas e liga os botões
  $$('#fotos [data-foto]').forEach(async b => {
    const src = await FOTO.get(b.dataset.foto).catch(() => null);
    b.innerHTML = src ? `<img src="${src}" alt="">` : '<span class="muted">sem foto</span>';
    b.onclick = e => { e.stopPropagation(); if (src) verFotoOS(src, b.dataset.foto); };
  });
  const verFotoOS = (src, id) => {
    const el = document.createElement('div'); el.className = 'foto-full';
    el.innerHTML = `<img src="${src}" alt="Foto do equipamento"><div class="btns" style="width:min(520px,92vw)"><button class="btn sec" type="button" data-x="fechar">Fechar</button><button class="btn bad" type="button" data-x="apagar">Apagar foto</button></div>`;
    el.onclick = async e => {
      const x = e.target.dataset.x;
      if (x === 'apagar') { if (!confirm('Apagar esta foto?')) return; o.fotos = (o.fotos || []).filter(f => f.id !== id); await FOTO.del(id); (o.hist = o.hist || []).push({ q: agora(), t: 'Foto apagada' }); await salvar(); el.remove(); render(); }
      else if (x === 'fechar' || e.target === el) el.remove();
    };
    document.body.appendChild(el);
  };
  $$('#fotos [data-addfoto]').forEach(inp => inp.onchange = async () => {
    const tipo = inp.dataset.addfoto, files = [...inp.files]; if (!files.length) return;
    toast('Salvando foto…');
    let n = 0;
    for (const f of files) {
      try {
        const quando = new Date(), leg = `OS ${num(o.num)} · ${tipo.toUpperCase()} · ${quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
        const dataUrl = await prepararFoto(f, leg), id = uid();
        await FOTO.set(id, dataUrl); (o.fotos = o.fotos || []).push({ id, tipo, q: quando.toISOString() }); n++;
      } catch (e) { toast('Não consegui abrir essa foto.'); }
    }
    if (n) { (o.hist = o.hist || []).push({ q: agora(), t: `${n} foto(s) ${tipo === 'antes' ? 'antes' : 'depois'} do serviço` }); await salvar(); toast(`${n} foto(s) salva(s).`); render(); setTimeout(() => { const f = $('#fotos'); if (f) f.scrollIntoView(); }, 30); }
  });
};

// ----- Vendas -----
telas.venda_form = id => {
  const nova = id === 'nova', v = nova ? { data: hoje(), origem: ORIGENS[0], itens: [{ cat: 'Tinta', desc: '', qtd: 1, valor: null }], pagamento: 'Pix' } : S.vendas.find(x => x.id === id);
  if (!v) return ir('#vendas');
  const linha = (i = {}) => `<div class="it-row"><input type="hidden" name="i_uid" value="${esc(i.uid || uid())}"><select name="i_cat" aria-label="Tipo">${CATS.map(c => `<option ${c === i.cat ? 'selected' : ''}>${c}</option>`).join('')}</select><input name="i_desc" list="dl-est" placeholder="Descrição (ex.: Kit tinta 4 cores L3250)" value="${esc(i.desc)}"><input name="i_qtd" type="number" min="1" inputmode="numeric" value="${esc(i.qtd || 1)}" aria-label="Quantidade"><input name="i_val" class="money" inputmode="decimal" placeholder="Valor un." value="${esc(mIn(i.valor))}"><button type="button" class="del" aria-label="Remover">×</button></div>`;
  main().innerHTML = `<h2>${nova ? 'Nova venda' : 'Editar venda ' + num(v.num)}</h2>
  <form id="fv" autocomplete="off">
    <div class="card"><div class="grid g3"><label class="f">Data<input type="date" name="data" value="${esc(v.data)}"></label><label class="f">Como chegou<select name="origem">${ORIGENS.map(x => `<option ${x === v.origem ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="f">Pagamento<select name="pagamento">${PAGTOS.map(x => `<option ${x === v.pagamento ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div></div>
    <div class="card"><h3>Cliente</h3>${clienteCampos(v.cliente)}</div>
    <datalist id="dl-est">${saldoEstoque().map(x => `<option value="${esc(x.descricao)}">${esc(x.categoria)} · saldo ${x.saldo}</option>`).join('')}</datalist>
    <div class="card"><h3>Itens vendidos</h3><p class="muted" style="margin-top:-6px">Use o mesmo nome do item do estoque para a saída ser descontada certinho.</p><div id="itens">${v.itens.map(linha).join('')}</div><button type="button" class="btn sec" id="addIt">+ Item</button></div>
    <details class="card" ${v.equip && (v.equip.modelo || v.equip.serie) ? 'open' : ''}><summary><h3 style="margin:0">Impressora vendida (marca, modelo e série) ▾</h3></summary><div style="margin-top:10px">${equipCampos(v.equip)}</div></details>
    <div class="card"><label class="f">Observações<textarea name="obs">${esc(v.obs)}</textarea></label></div>
    <div class="tot"><span>Total</span><span id="tot">R$ 0,00</span></div>
    <div class="sticky-save"><button class="btn big" type="submit">${nova ? 'Salvar venda' : 'Salvar alterações'}</button></div>
  </form>`;
  const f = $('#fv'), box = $('#itens');
  ligarCliente(f); ligarEquip(f); moneyBlur(f);
  $('#addIt').onclick = () => { box.insertAdjacentHTML('beforeend', linha({ cat: 'Tinta', qtd: 1 })); moneyBlur(box.lastElementChild); };
  box.onclick = e => { if (e.target.classList.contains('del') && box.children.length > 1) { e.target.parentElement.remove(); calc(); } };
  const ler = () => {
    const fd = new FormData(f), ui = fd.getAll('i_uid'), cat = fd.getAll('i_cat'), de = fd.getAll('i_desc'), q = fd.getAll('i_qtd'), va = fd.getAll('i_val');
    return { data: fd.get('data') || hoje(), origem: fd.get('origem'), pagamento: fd.get('pagamento'), cliente: lerCliente(f), equip: lerEquip(f), obs: fd.get('obs').trim(),
      itens: cat.map((c, i) => ({ uid: ui[i] || uid(), cat: c, desc: de[i].trim(), qtd: Math.max(1, parseInt(q[i]) || 1), valor: money(va[i]) })).filter(i => i.desc || i.valor) };
  };
  const calc = () => { $('#tot').textContent = brl(totalVenda(ler())); };
  f.addEventListener('input', calc); calc();
  f.onsubmit = async e => {
    e.preventDefault(); const d = ler();
    if (!d.cliente.nome) { toast('Coloque o nome do cliente.'); f.c_nome.focus(); return; }
    if (!d.itens.length) { toast('Coloque pelo menos um item.'); return; }
    let alvo;
    if (nova) { S.seq.venda++; alvo = { id: uid(), num: S.seq.venda, criado: agora(), ...d }; S.vendas.push(alvo); } else alvo = Object.assign(v, d);
    await salvar(); toast(itensTeste(alvo).some(i => !testeDe(alvo, i)) ? 'Venda salva. Agora faça o checklist de teste.' : 'Venda salva.'); ir('#venda/' + alvo.id);
  };
};
telas.venda_det = id => {
  const v = S.vendas.find(x => x.id === id); if (!v) return ir('#vendas');
  const rec = v.reciboId && S.recibos.find(r => r.id === v.reciboId), c = v.cliente || {};
  main().innerHTML = `<h2>Venda ${num(v.num)}</h2>
    <div class="card">${rec ? `<h3>Recibo feito</h3><p class="muted">Recibo nº ${num(rec.num)} de ${dBR(rec.data)}.</p><p>${garTag(rec)}</p><button class="btn big" data-go="#recibo/${rec.id}">Ver e enviar recibo</button>` : `<h3>Próximo passo: recibo</h3><p class="muted">O cliente assina na tela e você já envia por WhatsApp ou e-mail.</p><button class="btn big ok" data-go="#recibo-novo/venda/${v.id}">Fazer recibo</button>`}</div>
    ${cartaoTestes(v)}
    ${cartaoPedirAval(v, `Venda nº ${num(v.num)}`)}
    ${cartaoNF('venda', v)}
    <div class="card"><h3>Cliente</h3><div class="row"><span>Nome</span><span><a href="#cliente/${encodeURIComponent(chaveCli(c))}">${esc(c.nome)}</a></span></div>${c.tel ? `<div class="row"><span>Telefone</span><span>${esc(c.tel)}</span></div>` : ''}</div>
    <div class="card"><h3>Itens</h3>${v.itens.map(i => `<div class="row"><span>${esc(i.qtd)}× ${esc(i.desc || i.cat)} <small>(${esc(i.cat)})</small></span><span>${brl((i.valor || 0) * i.qtd)}</span></div>`).join('')}
      ${v.equip && (v.equip.modelo || v.equip.serie) ? `<div class="row"><span>Impressora</span><span>${esc(equipTxt(v.equip))}${v.equip.serie ? ' · série ' + esc(v.equip.serie) : ''}</span></div>` : ''}
      <div class="row"><span>Pagamento</span><span>${esc(v.pagamento)}</span></div><div class="row"><span>Data</span><span>${dBR(v.data)}</span></div>
      <div class="tot" style="margin-top:10px"><span>Total</span><span>${brl(totalVenda(v))}</span></div></div>
    <div class="btns"><button class="btn sec" data-go="#venda/${v.id}/editar">Editar venda</button><button class="btn bad" data-a="del">Excluir venda</button></div>`;
  main().onclick = async ev => {
    const b = ev.target.closest('[data-a],[data-go]'); if (!b) return; if (b.dataset.go) return ir(b.dataset.go);
    if (b.dataset.a === 'pedir-aval') return pedirAval(v, `Venda nº ${num(v.num)}`);
    if (/^laudo/.test(b.dataset.a)) { const L = await laudoDe(v, b.dataset.u); if (b.dataset.a === 'laudo') return abrirArquivo(L.blob, L.nome); if (await enviar(b.dataset.a === 'laudo-wa' ? 'wa' : 'email', L.blob, L.nome, v.cliente || {}, msgLaudo(v))) { (v.laudoEnv = v.laudoEnv || []).push({ q: agora(), via: b.dataset.a.slice(6) }); await salvar(); } return; }
    if (b.dataset.a === 'del' && confirm(`Excluir a venda ${num(v.num)}?`)) { S.vendas = S.vendas.filter(x => x !== v); marcarApagado('venda', v.id); await salvar(); ir('#vendas'); }
  };
};

// ----- Recibo: assinatura na hora e envio -----
telas.recibo_novo = (tipo, id) => {
  const ori = tipo === 'venda' ? S.vendas.find(x => x.id === id) : S.os.find(x => x.id === id);
  if (!ori) return ir('#recibos');
  let itens, total, ref, equip;
  if (tipo === 'venda') {
    itens = ori.itens.map(i => ({ desc: (i.desc || i.cat) + extraTeste(ori, i), sub: i.cat, qtd: i.qtd, valor: i.valor })); total = totalVenda(ori); ref = `Venda nº ${num(ori.num)}`; equip = ori.equip || {};
  } else {
    itens = P.servicos(ori).map(s => ({ desc: s.servico, qtd: 1, valor: s.valor }));
    if (ori.modo === 'visita' && ori.deslocamento) itens.push({ desc: 'Deslocamento (visita no local)', qtd: 1, valor: ori.deslocamento });
    if (ori.pecas) itens.push({ desc: ori.pecasDesc ? 'Peças: ' + ori.pecasDesc : 'Peças', qtd: 1, valor: ori.pecas });
    total = P.totalOS(ori); ref = `OS nº ${num(ori.num)}`; equip = ori.equip || {};
  }
  const c = ori.cliente || {}, gars = garantiasPara(tipo, ori, S.cfg.gar);
  main().innerHTML = `<h2>Recibo · ${esc(ref)}</h2>
  <form id="fr">
    <div class="card"><h3>${esc(c.nome)}</h3><p class="muted" style="margin-top:-6px">${esc(equipTxt(equip))}${equip.serie ? ' · série ' + esc(equip.serie) : ''}</p>
      ${itens.map(i => `<div class="row"><span>${esc(i.qtd > 1 ? i.qtd + '× ' : '')}${esc(i.desc)}</span><span>${i.valor ? brl(i.valor * (i.qtd || 1)) : '-'}</span></div>`).join('')}
      <div class="grid g3" style="margin-top:12px">
        <label class="f">Valor recebido (R$)<input name="total" class="money" inputmode="decimal" value="${esc(mIn(total))}" required></label>
        <label class="f">Forma de pagamento<select name="pagamento">${PAGTOS.map(x => `<option ${x === (ori.pagamento || 'Pix') ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      </div>
      <label class="f" style="margin-top:12px">Observação no recibo (opcional)<input name="descricao" placeholder="Ex.: Pago 50% de entrada"></label>
    </div>
    <div class="card"><h3>Garantia</h3><p class="muted" style="margin-top:-6px">${tipo === 'venda' ? 'Prazos contados a partir de hoje. Pode aumentar, mas não diminuir.' : 'Garantia de 90 dias só nas peças trocadas. Serviço de manutenção geral não tem garantia. Se trocou alguma peça, escreva qual em "Editar OS" > "Quais peças foram trocadas".'}</p>
      ${gars.map((g, i) => g.k === 'servico' && tipo !== 'venda' ? `<div class="svc" style="grid-template-columns:1fr 120px"><div class="t"><b>${esc(g.desc)}</b></div><b style="text-align:right;color:var(--mut)">Sem garantia</b><input type="hidden" name="gd_${i}" value="0"></div>` : `<div class="svc" style="grid-template-columns:1fr 120px"><div class="t"><b>${esc(g.desc)}</b><span>${g.extra ? esc(g.extra) + ' · ' : ''}mínimo: ${GAR_MIN[g.k || 'servico']} dias</span></div><label class="f" style="margin:0">Dias<input name="gd_${i}" type="number" min="${GAR_MIN[g.k || 'servico']}" inputmode="numeric" value="${g.dias}"></label></div>`).join('')}
    </div>
    <div class="card"><h3>Assinatura do cliente</h3>
      <div class="tog" style="margin-bottom:12px"><label><input type="radio" name="pres" value="sim" checked>Cliente está aqui: assinar agora</label><label><input type="radio" name="pres" value="nao">Sem assinatura (atendimento à distância)</label></div>
      <div id="padBox">${padHTML('pad', 'O cliente assina aqui com o dedo')}<div class="btns" style="margin-top:10px"><button type="button" class="btn sec" id="limpar">Limpar assinatura</button></div></div>
    </div>
    <button class="btn big ok" type="submit" id="gerar">Assinar e gerar recibo</button>
  </form>`;
  const f = $('#fr'); moneyBlur(f);
  const pad = assinaturaPad($('#pad'));
  $('#limpar').onclick = () => pad.limpar();
  f.addEventListener('change', () => { const sim = f.pres.value === 'sim'; $('#padBox').hidden = !sim; $('#gerar').textContent = sim ? 'Assinar e gerar recibo' : 'Gerar recibo'; });
  f.onsubmit = async e => {
    e.preventDefault();
    const sim = f.pres.value === 'sim';
    if (sim && pad.vazio()) { toast('Falta a assinatura do cliente.'); return; }
    const hojeIso = hoje();
    const garantias = gars.map((g, i) => { const min = GAR_MIN[g.k || 'servico']; const dias = g.k === 'servico' && tipo !== 'venda' ? 0 : Math.max(min, parseInt(f['gd_' + i].value) || g.dias); return { desc: g.desc, dias, extra: g.extra || '', ate: dias > 0 ? somaDias(hojeIso, dias) : '' }; });
    S.seq.recibo++;
    const r = { id: uid(), num: S.seq.recibo, data: hoje(), criado: agora(), tipo: tipo === 'venda' ? 'venda' : 'servico', refId: ori.id, ref, cliente: { ...c }, equip: { ...equip }, itens,
      total: money(f.total.value) || 0, pagamento: f.pagamento.value, garantias, descricao: f.descricao.value.trim(),
      assinatura: sim ? pad.png() : null, assinadoEm: sim ? agora() : null };
    S.recibos.push(r); ori.reciboId = r.id;
    if (tipo !== 'venda') { ori.status = 'concluida'; ori.concluidoEm = hoje(); (ori.hist = ori.hist || []).push({ q: agora(), t: `Serviço concluído · recibo ${num(r.num)}${sim ? ' assinado pelo cliente' : ''}` }); }
    await salvar(); ir(`#recibo/${r.id}/novo`);
  };
};
const msgRec = r => `Olá, ${primeiro(r.cliente.nome)}! Segue o seu recibo nº ${num(r.num)} da ${S.cfg.nome || 'Bulk Ink Express'}${r.total ? `, no valor de ${brl(r.total)}` : ''}.${garAte(r) ? ` Garantia até ${dBR(garAte(r))} (detalhes no recibo).` : (r.garantia ? ` Garantia: ${r.garantia}.` : '')}\n\nObrigado pela confiança!`;
// ----- Impressoras locadas -----
const TIPOS_EST = ['Empresa', 'Escritório', 'Escola', 'Clínica / consultório', 'Comércio / loja', 'Órgão público', 'Igreja / associação', 'Pessoa física', 'Outro'];
const totalLoc = l => Number(l.valorFixo) || (l.impressoras || []).reduce((s, i) => s + (Number(i.valor) || 0), 0);
// Modelos de contrato (valores do plano de operação; tudo pode ser mudado no cadastro)
const PLANOS = [
  { id: 'basica', nome: 'Locação Básica', mod: 'locacao', porImp: 99, prazo: 6, tinta: 'locatario', benef: 'Impressora EcoTank multifuncional (imprime, copia e digitaliza). Manutenção e troca da impressora inclusas. Tinta por conta do cliente, com preço especial.' },
  { id: 'tinta', nome: 'Locação com Tinta', mod: 'locacao', porImp: 139, prazo: 6, tinta: 'inclusa', franquia: 1000, excedente: 0.10, benef: 'Impressora, manutenção e tinta inclusas, com franquia de 1.000 folhas por mês por impressora. O que passar é cobrado por folha, pela leitura do contador.' },
  { id: 'folha', nome: 'Locação por folha', mod: 'locacao', porImp: 219, prazo: 12, tinta: 'inclusa', franquia: 3000, excedente: 0.08, benef: 'Para escritórios que imprimem muito: impressora, manutenção e tinta inclusas, com franquia de 3.000 folhas por mês por impressora. O que passar é cobrado por folha, pela leitura do contador.' },
  { id: 'casa', nome: 'Plano Casa', mod: 'manutencao', fixo: 34.9, prazo: 12, max: 1, benef: '1 limpeza preventiva a cada 4 meses, coleta e entrega grátis, 10% de desconto em tintas e prioridade no atendimento.' },
  { id: 'empresa', nome: 'Plano Empresa', mod: 'manutencao', porImp: 99, adicional: 49, prazo: 12, benef: 'Visita preventiva mensal, mão de obra inclusa e atendimento em até 24 horas úteis. R$ 99 a primeira impressora e R$ 49 cada impressora a mais no mesmo endereço. Peças cobradas à parte.' },
  { id: 'escola', nome: 'Plano Escola', mod: 'manutencao', fixo: 249, prazo: 12, max: 3, extra: 59, benef: 'Até 3 impressoras (R$ 59 cada impressora a mais). Visita preventiva mensal, mão de obra inclusa, atendimento em até 24 horas úteis e reforço antes das provas. Peças cobradas à parte.' }
];
const ehLoc = l => (l.modalidade || 'locacao') === 'locacao';
const locAtivas = () => (S.locacoes || []).filter(l => l.status !== 'encerrada');
const serieN = s => String(s || '').toUpperCase().replace(/\s/g, '');
const osDaSerie = s => { const k = serieN(s); return k.length >= 3 ? porData(S.os.filter(o => serieN(o.equip?.serie) === k)) : []; };
const locDaSerie = s => { const k = serieN(s); if (k.length < 3) return null; for (const l of S.locacoes || []) { const i = (l.impressoras || []).find(x => serieN(x.serie) === k); if (i) return { l, i }; } return null; };
const impTxt = i => [i.tipo, i.marca, i.modelo].filter(Boolean).join(' · ');
const msgContrato = l => `Olá, ${primeiro(l.resp || l.nome)}! Segue o contrato${l.plano ? ' do ' + l.plano : ehLoc(l) ? ' de locação' : ' do plano de manutenção'} nº ${num(l.num)} da ${S.cfg.nome || 'Bulk Ink Express'}: ${(l.impressoras || []).length} impressora(s), mensalidade de ${brl(totalLoc(l))}. Qualquer dúvida, estou à disposição.`;

telas.locacoes = () => {
  const ls = [...(S.locacoes || [])].sort((a, b) => (a.status === 'encerrada') - (b.status === 'encerrada') || String(a.nome).localeCompare(String(b.nome)));
  const at = locAtivas(), nImp = at.reduce((s, l) => s + (l.impressoras || []).length, 0), mrr = at.reduce((s, l) => s + totalLoc(l), 0);
  main().innerHTML = `<h2>Locação e planos</h2>
    <div class="kpis"><div class="kpi"><span>Contratos ativos</span><b>${at.length}</b></div><div class="kpi"><span>Impressoras locadas</span><b>${nImp}</b></div><div class="kpi"><span>Receita mensal</span><b>${brl(mrr)}</b><span>soma das mensalidades</span></div></div>
    <button class="btn big" data-go="#locacao/novo" style="width:100%;margin-bottom:14px">+ Novo contrato</button>
    <div class="list">${ls.map(l => `<a class="item" href="#locacao/${l.id}"><div class="m"><b>${esc(l.nome || 'Sem nome')}</b><span>${esc(l.plano || (ehLoc(l) ? 'Locação' : 'Plano de manutenção'))} · ${esc(l.tipoEst || '')} · ${(l.impressoras || []).length} impressora(s)${l.vencDia ? ' · vence dia ' + esc(l.vencDia) : ''}</span>${l.status === 'encerrada' ? '<span class="tag t-recusada">Encerrada</span>' : l.contrato?.assinadoEm ? '<span class="tag t-concluida">Contrato assinado</span>' : '<span class="tag t-orcamento">Contrato não assinado</span>'}</div><div class="r">${brl(totalLoc(l))}<small style="display:block;color:var(--mut);font-weight:500">por mês</small></div></a>`).join('') || '<p class="empty">Nenhum contrato ainda. Toque em "+ Novo contrato" para cadastrar o cliente, as impressoras e escolher o plano.</p>'}</div>`;
  $$('[data-go]').forEach(b => b.onclick = () => ir(b.dataset.go));
};

telas.locacao_form = id => {
  const nova = id === 'novo', l = nova ? { tipoEst: 'Empresa', inicio: hoje(), prazoMeses: 12, vencDia: 10, tinta: 'inclusa', impressoras: [{ id: uid(), instalacao: hoje() }] } : (S.locacoes || []).find(x => x.id === id);
  if (!l) return ir('#locacoes');
  const imp = (i = {}) => `<div class="card imp" data-id="${esc(i.id || uid())}" style="background:#f7fafc;margin:10px 0"><div class="row" style="border:0;padding:0 0 6px"><b>Impressora</b><button type="button" class="linkbtn" data-delimp>remover</button></div><div class="grid g2">
      <label class="f">Tipo<input name="p_tipo" list="dl-tipo" value="${esc(i.tipo)}" placeholder="Multifuncional de tanque"></label>
      <label class="f">Marca<input name="p_marca" list="dl-marcas" value="${esc(i.marca)}" placeholder="Epson"></label>
      <label class="f">Modelo<input name="p_modelo" value="${esc(i.modelo)}" placeholder="Ex.: L6270"></label>
      <label class="f">Número de série<input name="p_serie" value="${esc(i.serie)}" autocapitalize="characters"></label>
      <label class="f">Identificação / patrimônio<input name="p_pat" value="${esc(i.patrimonio)}" placeholder="Ex.: BIE-001 ou Recepção"></label>
      <label class="f">Data de instalação<input name="p_inst" type="date" value="${esc(i.instalacao || hoje())}"></label>
      <label class="f">Valor mensal desta impressora (R$)<input name="p_val" class="money" inputmode="decimal" value="${esc(mIn(i.valor))}"></label>
      <label class="f">Contador na instalação (páginas)<input name="p_cont" type="number" min="0" inputmode="numeric" value="${esc(i.contador ?? '')}"></label></div></div>`;
  main().innerHTML = `<h2>${nova ? 'Novo contrato' : 'Editar contrato ' + num(l.num)}</h2>
  <form id="fl" autocomplete="off">
    <div class="card"><h3>Modelo de contrato</h3><p class="muted" style="margin-top:-6px">Escolha um modelo para preencher os valores. Depois pode mudar o que quiser.</p>
      <div class="planos">${PLANOS.map(p => `<button type="button" data-plano="${p.id}" aria-pressed="${l.plano === p.nome}"><b>${esc(p.nome)}</b><span>${p.fixo ? brl(p.fixo) + '/mês' + (p.max > 1 ? ` (até ${p.max})` : '') : brl(p.porImp) + '/mês' + (p.adicional ? ` + ${brl(p.adicional)} cada a mais` : ' por impressora')}</span><small>${p.mod === 'locacao' ? 'Locação' : 'Manutenção da impressora do cliente'}${p.franquia ? ` · ${p.franquia.toLocaleString('pt-BR')} folhas + ${brl(p.excedente)}/folha` : ''}</small></button>`).join('')}</div>
      <input type="hidden" name="plano" value="${esc(l.plano || '')}">
      <div class="grid g2" style="margin-top:12px"><label class="f">Tipo de contrato<select name="modalidade"><option value="locacao">Locação (a impressora é minha)</option><option value="manutencao" ${l.modalidade === 'manutencao' ? 'selected' : ''}>Plano de manutenção (a impressora é do cliente)</option></select></label>
      <label class="f">Valor fixo do plano (deixe vazio para somar por impressora)<input name="valorFixo" class="money" inputmode="decimal" value="${esc(mIn(l.valorFixo))}"></label></div>
      <label class="f" style="margin-top:12px">O que está incluso (sai no contrato)<textarea name="beneficios">${esc(l.beneficios)}</textarea></label></div>
    <div class="card"><h3>Cliente (locatário)</h3><div class="grid g2">
      <label class="f">Tipo de estabelecimento<select name="tipoEst">${TIPOS_EST.map(x => `<option ${x === l.tipoEst ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Nome ou razão social *<input name="nome" required value="${esc(l.nome)}"></label>
      <label class="f">CNPJ ou CPF<input name="doc" inputmode="numeric" value="${esc(l.doc)}"></label>
      <label class="f">Responsável (quem assina)<input name="resp" value="${esc(l.resp)}"></label>
      <label class="f">WhatsApp / telefone<input name="tel" type="tel" inputmode="tel" value="${esc(l.tel)}"></label>
      <label class="f">E-mail<input name="email" type="email" inputmode="email" value="${esc(l.email)}"></label>
      <label class="f" style="grid-column:1/-1">Endereço de instalação<input name="endereco" value="${esc(l.endereco)}"></label></div></div>
    <div class="card"><h3>Impressoras</h3><div id="imps">${(l.impressoras || []).map(imp).join('')}</div><button type="button" class="btn sec" id="addImp">+ Impressora</button>
      <datalist id="dl-tipo">${TIPOS_IMP.map(t => `<option value="${esc(t)}">`).join('')}</datalist><datalist id="dl-marcas">${MARCAS.map(m => `<option value="${m}">`).join('')}</datalist></div>
    <div class="card"><h3>Condições do contrato</h3><div class="grid g2">
      <label class="f">Início<input name="inicio" type="date" value="${esc(l.inicio)}"></label>
      <label class="f">Prazo (meses)<input name="prazoMeses" type="number" min="1" inputmode="numeric" value="${esc(l.prazoMeses)}"></label>
      <label class="f">Dia do vencimento<input name="vencDia" type="number" min="1" max="28" inputmode="numeric" value="${esc(l.vencDia)}"></label>
      <label class="f">Tinta<select name="tinta"><option value="inclusa" ${l.tinta === 'inclusa' ? 'selected' : ''}>Inclusa na mensalidade (dentro da franquia)</option><option value="locatario" ${l.tinta === 'locatario' ? 'selected' : ''}>Por conta do cliente</option></select></label>
      <label class="f">Franquia de páginas por mês (opcional)<input name="franquia" type="number" min="0" inputmode="numeric" value="${esc(l.franquia ?? '')}"></label>
      <label class="f">Valor por página excedente (opcional)<input name="excedente" class="money" inputmode="decimal" value="${esc(mIn(l.excedente))}"></label>
      <label class="f">Multa por cancelamento antecipado (opcional)<input name="multa" value="${esc(l.multa)}" placeholder="Ex.: 1 mensalidade"></label>
      <label class="f">Situação<select name="status"><option value="ativa">Ativa</option><option value="encerrada" ${l.status === 'encerrada' ? 'selected' : ''}>Encerrada</option></select></label></div>
      <label class="f" style="margin-top:12px">Cláusulas extras ou observações (saem no contrato)<textarea name="obs">${esc(l.obs)}</textarea></label></div>
    <div class="tot"><span>Mensalidade</span><span id="tot">R$ 0,00</span></div><p class="muted" id="totc" style="text-align:right;margin-top:6px"></p>
    <div class="sticky-save"><button class="btn big" type="submit">${nova ? 'Salvar contrato' : 'Salvar alterações'}</button></div>
  </form>`;
  const f = $('#fl'), box = $('#imps'); moneyBlur(f); telMask(f.tel);
  $('#addImp').onclick = () => {
    box.insertAdjacentHTML('beforeend', imp({ id: uid(), instalacao: f.inicio.value || hoje() })); moneyBlur(box.lastElementChild);
    const p = PLANOS.find(x => x.nome === f.plano.value), n = $$('.imp', box).length;
    if (p) { if (p.porImp) box.lastElementChild.querySelector('[name=p_val]').value = mIn(p.adicional || p.porImp); if (p.franquia) f.franquia.value = p.franquia * n; if (p.fixo && p.extra && n > p.max) f.valorFixo.value = mIn(p.fixo + (n - p.max) * p.extra); if (p.max && !p.extra && n > p.max) toast(`${p.nome}: até ${p.max} impressora(s).`); }
    calc();
  };
  box.onclick = e => { if (e.target.dataset.delimp !== undefined && box.children.length > 1) { e.target.closest('.imp').remove(); calc(); } };
  const lerImps = () => $$('.imp', box).map(c => { const v = n => c.querySelector(`[name=${n}]`).value.trim(); const ant = (l.impressoras || []).find(x => x.id === c.dataset.id) || {}; return { ...ant, id: c.dataset.id, tipo: v('p_tipo'), marca: v('p_marca'), modelo: v('p_modelo'), serie: v('p_serie').toUpperCase(), patrimonio: v('p_pat'), instalacao: v('p_inst'), valor: money(v('p_val')), contador: v('p_cont') === '' ? null : parseInt(v('p_cont')) }; }).filter(i => i.modelo || i.serie || i.marca || i.valor);
  const calc = () => { const im = lerImps(), m = money(f.valorFixo.value) || im.reduce((s, i) => s + (Number(i.valor) || 0), 0), pr = parseInt(f.prazoMeses.value) || 0; $('#tot').textContent = brl(m) + ' por mês'; $('#totc').textContent = `${im.length} impressora(s) · ${pr} meses · total do contrato ${brl(m * pr)}${f.franquia.value ? ' + folhas excedentes' : ''}`; };
  f.querySelector('.planos').onclick = e => {
    const b = e.target.closest('[data-plano]'); if (!b) return; const p = PLANOS.find(x => x.id === b.dataset.plano);
    $$('[data-plano]', f).forEach(x => x.setAttribute('aria-pressed', x === b)); f.plano.value = p.nome;
    const n = $$('.imp', box).length;
    f.modalidade.value = p.mod; f.prazoMeses.value = p.prazo; f.beneficios.value = p.benef;
    f.valorFixo.value = p.fixo ? mIn(p.fixo + (p.extra && n > p.max ? (n - p.max) * p.extra : 0)) : '';
    if (p.tinta) f.tinta.value = p.tinta; f.franquia.value = p.franquia ? p.franquia * n : ''; f.excedente.value = p.excedente ? mIn(p.excedente) : '';
    $$('.imp', box).forEach((c, k) => { c.querySelector('[name=p_val]').value = p.porImp ? mIn(k && p.adicional ? p.adicional : p.porImp) : ''; });
    if (p.max && !p.extra && n > p.max) toast(`${p.nome}: até ${p.max} impressora(s).`);
    calc(); toast(`Modelo ${p.nome} aplicado.`);
  };
  f.addEventListener('input', calc); calc();
  f.onsubmit = async e => {
    e.preventDefault();
    const d = { tipoEst: f.tipoEst.value, nome: f.nome.value.trim(), doc: f.doc.value.trim(), resp: f.resp.value.trim(), tel: f.tel.value.trim(), email: f.email.value.trim(), endereco: f.endereco.value.trim(),
      inicio: f.inicio.value || hoje(), prazoMeses: parseInt(f.prazoMeses.value) || 12, vencDia: Math.min(28, Math.max(1, parseInt(f.vencDia.value) || 10)), tinta: f.tinta.value,
      franquia: f.franquia.value === '' ? null : parseInt(f.franquia.value), excedente: money(f.excedente.value), plano: f.plano.value, modalidade: f.modalidade.value, valorFixo: money(f.valorFixo.value), beneficios: f.beneficios.value.trim(), multa: f.multa.value.trim(), status: f.status.value, obs: f.obs.value.trim(), impressoras: lerImps() };
    if (!d.nome) { toast('Coloque o nome do cliente.'); return; }
    if (!d.impressoras.length) { toast('Cadastre pelo menos uma impressora.'); return; }
    let alvo;
    if (nova) { S.seq.locacao = (S.seq.locacao || 0) + 1; alvo = { id: uid(), num: S.seq.locacao, criado: agora(), ...d }; (S.locacoes = S.locacoes || []).push(alvo); }
    else { alvo = Object.assign(l, d); }
    await salvar(); toast('Contrato salvo.'); ir('#locacao/' + alvo.id);
  };
};

telas.locacao_det = id => {
  const l = (S.locacoes || []).find(x => x.id === id); if (!l) return ir('#locacoes');
  const pdf = () => P.contratoLocacao(l, S.cfg, LOGO), arq = nomeArq('Contrato-locacao', l.num, l.nome), cli = { nome: l.resp || l.nome, tel: l.tel, email: l.email };
  main().innerHTML = `<h2>${esc(l.nome)}</h2><p class="muted" style="margin-top:-8px">Contrato ${num(l.num)} · ${esc(l.plano || (ehLoc(l) ? 'Locação' : 'Plano de manutenção'))} · ${esc(l.tipoEst || '')}${l.status === 'encerrada' ? ' · <b>encerrada</b>' : ''}</p>
    <div class="card"><div class="row"><span>CNPJ/CPF</span><span>${esc(l.doc || '-')}</span></div><div class="row"><span>Responsável</span><span>${esc(l.resp || '-')}</span></div>
      ${l.tel ? `<div class="row"><span>WhatsApp</span><span><a href="${esc(waLink(l.tel, `Olá, ${primeiro(l.resp || l.nome)}! Aqui é da Bulk Ink Express.`))}" target="_blank" rel="noopener">${esc(l.tel)}</a></span></div>` : ''}
      ${l.email ? `<div class="row"><span>E-mail</span><span>${esc(l.email)}</span></div>` : ''}<div class="row"><span>Endereço</span><span>${esc(l.endereco || '-')}</span></div>
      <div class="row"><span>Início · prazo</span><span>${dBR(l.inicio)} · ${l.prazoMeses} meses</span></div><div class="row"><span>Vencimento</span><span>todo dia ${l.vencDia}</span></div>
      <div class="row"><span>Tinta</span><span>${l.tinta === 'locatario' ? 'Por conta do cliente' : 'Inclusa'}${l.franquia ? ` · franquia ${Number(l.franquia).toLocaleString('pt-BR')} pág./mês` : ''}</span></div>
      ${l.beneficios ? `<p style="margin:8px 0 0;font-size:14.5px">${esc(l.beneficios)}</p>` : ''}
      <div class="tot" style="margin-top:10px"><span>Mensalidade</span><span>${brl(totalLoc(l))}</span></div><p class="muted" style="text-align:right;margin:6px 0 0">Total em ${l.prazoMeses} meses: ${brl(totalLoc(l) * (l.prazoMeses || 0))}</p></div>
    <h3>Impressoras (${(l.impressoras || []).length})</h3>
    ${(l.impressoras || []).map(i => { const os = osDaSerie(i.serie); return `<div class="card"><div class="row" style="border:0;padding:0 0 6px"><b>${esc(impTxt(i) || 'Impressora')}</b><b>${brl(i.valor)}</b></div>
      <p class="muted" style="margin:0 0 8px">${i.serie ? 'Série ' + esc(i.serie) : 'Sem série'}${i.patrimonio ? ' · ' + esc(i.patrimonio) : ''}${i.instalacao ? ' · instalada em ' + dBR(i.instalacao) : ''}${i.contador != null ? ' · contador ' + i.contador : ''}</p>
      <details ${os.length ? '' : ''}><summary class="muted">Manutenções desta impressora (${os.length})</summary>${os.length ? `<div class="list" style="margin-top:8px">${os.map(itemOS).join('')}</div>` : '<p class="muted">Nenhuma ainda.</p>'}</details>
      <button class="btn sec" style="margin-top:10px;width:100%" data-osimp="${esc(i.id)}">+ Abrir manutenção desta impressora</button></div>`; }).join('')}
    <div class="card"><h3>Contrato</h3>
      ${l.contrato?.assinadoEm ? `<p style="margin-top:-4px">✓ Assinado pelo cliente em ${dBR(l.contrato.assinadoEm.slice(0, 10))}.</p>` : `<p class="muted" style="margin-top:-6px">${l.contrato?.data ? 'Gerado sem assinatura do cliente.' : 'Gere o contrato com os dados acima. O cliente pode assinar aqui no tablet.'}</p>`}
      <div class="btns"><button class="btn" data-a="assinar">${l.contrato?.assinadoEm ? 'Assinar de novo' : 'Gerar e assinar contrato'}</button>${l.contrato?.data ? `<button class="btn sec" data-a="ver">${ICO.doc}Ver o PDF</button>` : `<button class="btn sec" data-a="semass">Gerar sem assinatura</button>`}</div>
      ${l.contrato?.data ? `<div class="btns" style="margin-top:10px"><button class="btn wa" data-a="wa">${ICO.wa}Enviar por WhatsApp</button><button class="btn mail" data-a="mail">${ICO.mail}Enviar por e-mail</button></div>` : ''}
      <p class="muted" style="margin-bottom:0">É um modelo padrão de contrato. Vale pedir para um advogado ou contador revisar uma vez.</p></div>
    ${cartaoNF('locacao', l)}
    <div class="card" style="opacity:.75"><h3>Cobrança mensal <span class="tag t-aberta">Em breve</span></h3><p class="muted" style="margin:-4px 0 8px">Boletos por e-mail e WhatsApp. Vamos ligar quando tiver a primeira locação e o CNPJ, junto com um serviço emissor de boletos.</p>
      <button class="btn sec" disabled style="width:100%">Gerar boleto do mês</button></div>
    <div class="btns"><button class="btn sec" data-go="#locacao/${l.id}/editar">Editar</button><button class="btn bad" data-a="del">Excluir contrato</button></div>`;
  main().onclick = async ev => {
    const b = ev.target.closest('[data-a],[data-go],[data-osimp]'); if (!b) return; if (b.dataset.go) return ir(b.dataset.go);
    if (b.dataset.osimp) { const i = l.impressoras.find(x => x.id === b.dataset.osimp); window.__prefill = { origem: 'Locação', modo: 'visita', cliente: { nome: l.nome, tel: l.tel, email: l.email, endereco: l.endereco, doc: l.doc }, equip: { impressora: i.tipo, marca: MARCAS.includes(i.marca) ? i.marca : (i.marca ? 'Outra' : ''), modelo: i.modelo, serie: i.serie }, defeito: '', obs: `Impressora locada (contrato ${num(l.num)})${i.patrimonio ? ' · ' + i.patrimonio : ''}` }; return ir('#atendimento/novo'); }
    const a = b.dataset.a;
    if (a === 'assinar') return ir('#contrato/' + l.id);
    if (a === 'semass') { l.contrato = { data: hoje(), assinatura: null, assinadoEm: null }; await salvar(); toast('Contrato gerado.'); return telas.locacao_det(id); }
    if (a === 'ver') abrirArquivo(pdf(), arq);
    if (a === 'wa' || a === 'mail') { if (await enviar(a === 'wa' ? 'wa' : 'email', pdf(), arq, cli, msgContrato(l))) { (l.contrato.enviado = l.contrato.enviado || []).push({ q: agora(), via: a }); await salvar(); } }
    if (a === 'del' && confirm(`Excluir o contrato de ${l.nome}?`)) { S.locacoes = S.locacoes.filter(x => x !== l); marcarApagado('locacao', l.id); await salvar(); ir('#locacoes'); }
  };
};

telas.contrato = id => {
  const l = (S.locacoes || []).find(x => x.id === id); if (!l) return ir('#locacoes');
  main().innerHTML = `<h2>Contrato ${num(l.num)}${l.plano ? ' · ' + esc(l.plano) : ''}</h2>
    <div class="card"><p style="margin-top:0">Cliente: <b>${esc(l.nome)}</b>${l.resp ? ` · assina: <b>${esc(l.resp)}</b>` : ''}</p><p class="muted">${(l.impressoras || []).length} impressora(s) · mensalidade ${brl(totalLoc(l))} · ${l.prazoMeses} meses a partir de ${dBR(l.inicio)}.</p>
      <button class="btn sec" id="prev" style="width:100%">${ICO.doc}Ler o contrato antes de assinar</button></div>
    <div class="card"><h3>Assinatura do cliente</h3>${padHTML('pad', 'O cliente assina aqui com o dedo')}<div class="btns" style="margin-top:10px"><button type="button" class="btn sec" id="limpar">Limpar</button></div></div>
    <button class="btn big ok" id="ok" style="width:100%">Assinar e gerar contrato</button>`;
  const pad = assinaturaPad($('#pad'));
  $('#limpar').onclick = () => pad.limpar();
  $('#prev').onclick = () => abrirArquivo(P.contratoLocacao({ ...l, contrato: { data: hoje() } }, S.cfg, LOGO), nomeArq('Contrato-locacao', l.num, l.nome));
  $('#ok').onclick = async () => {
    if (pad.vazio()) { toast('Falta a assinatura do cliente.'); return; }
    l.contrato = { data: hoje(), assinatura: pad.png(), assinadoEm: agora() };
    await salvar(); toast('Contrato assinado.'); ir('#locacao/' + l.id);
  };
};

// ----- Avaliação do cliente -----
const estrelas = n => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const avalDe = r => (S.avaliacoes || []).find(a => a.recibo_id === r.id);
function linkAval(r) {
  const u = new URL('avaliar.html', location.href.split('#')[0]);
  u.searchParams.set('r', r.id); u.searchParams.set('n', primeiro(r.cliente?.nome || '')); u.searchParams.set('ref', r.ref || '');
  u.searchParams.set('w', digitos(S.cfg.tel)); if (syncOn()) u.searchParams.set('s', S.cfg.sync.url); if (S.cfg.googleAval) u.searchParams.set('g', S.cfg.googleAval);
  return u.toString();
}
const msgAval = r => `Olá, ${primeiro(r.cliente?.nome || '')}! Obrigado por escolher a ${S.cfg.nome || 'Bulk Ink Express'}. Pode avaliar o nosso atendimento? Leva 10 segundos:\n${linkAval(r)}`;
const cartaoAval = r => { const a = avalDe(r); return `<div class="card"><h3>Avaliação do cliente</h3>${a ? `<p style="margin:0"><span class="stars">${estrelas(a.nota)}</span> <b>${a.nota} de 5</b></p>${a.comentario ? `<p style="margin:6px 0 0">"${esc(a.comentario)}"</p>` : ''}<p class="muted" style="margin-bottom:0">Recebida em ${dBR(String(a.recebido).slice(0, 10))}.</p>` :
  `<p class="muted" style="margin-top:-6px">${r.avalPedida ? `Pedido enviado em ${dBR(r.avalPedida)}. ${syncOn() ? 'A resposta aparece aqui sozinha.' : 'A resposta chega no seu WhatsApp; lance a nota aqui.'}` : 'Mande um link rápido para o cliente dar uma nota de 1 a 5 estrelas.'}</p>
  <div class="btns"><button class="btn wa" data-a="aval">${ICO.wa}${r.avalPedida ? 'Pedir de novo' : 'Pedir avaliação'}</button><button class="btn sec" data-a="avalm">Lançar nota recebida</button></div>`}</div>`; };
telas.recibo_det = (id, novo) => {
  const r = S.recibos.find(x => x.id === id); if (!r) return ir('#recibos');
  const c = r.cliente || {}, pdf = () => P.recibo(r, S.cfg, LOGO), arq = nomeArq('Recibo', r.num, c.nome);
  main().innerHTML = `<h2>Recibo ${num(r.num)}</h2>
    ${novo ? `<div class="done"><b>✓ Recibo ${r.assinatura ? 'assinado' : 'gerado'}!</b>Agora envie o PDF para ${esc(primeiro(c.nome))}:</div>` : ''}
    <div class="btns" style="margin-bottom:14px"><button class="btn wa big" data-a="wa">${ICO.wa}Enviar por WhatsApp</button><button class="btn mail big" data-a="mail">${ICO.mail}Enviar por e-mail</button></div>
    <button class="btn sec" data-a="ver" style="width:100%;margin-bottom:14px">${ICO.doc}Ver o PDF</button>
    <div class="card"><h3>${esc(c.nome)}</h3>
      <div class="row"><span>Referente a</span><span>${esc(r.ref)}</span></div><div class="row"><span>Data</span><span>${dBR(r.data)}</span></div>
      <div class="row"><span>Pagamento</span><span>${esc(r.pagamento)}</span></div>${(r.garantias || []).map(g => `<div class="row"><span>Garantia · ${esc(g.desc)}</span><span>${g.dias > 0 ? `${g.dias} dias, até ${dBR(g.ate)}` : 'Sem garantia'}</span></div>`).join('')}${r.garantia ? `<div class="row"><span>Garantia</span><span>${esc(r.garantia)}</span></div>` : ''}<div style="margin-top:8px">${garTag(r)}</div>
      <div class="tot" style="margin-top:10px"><span>Valor</span><span>${brl(r.total)}</span></div>
      ${r.assinatura ? `<p class="muted">Assinatura do cliente:</p><img class="sig-prev" src="${r.assinatura}" alt="Assinatura do cliente">` : '<p class="muted">Sem assinatura do cliente.</p>'}
    </div>
    ${cartaoAval(r)}
    <div class="btns">${r.tipo === 'venda' ? `<button class="btn sec" data-go="#venda/${r.refId}">Ver venda</button>` : `<button class="btn sec" data-go="#os/${r.refId}">Ver OS</button>`}<button class="btn bad" data-a="del">Excluir recibo</button></div>`;
  main().onclick = async ev => {
    const b = ev.target.closest('[data-a],[data-go]'); if (!b) return; if (b.dataset.go) return ir(b.dataset.go);
    const a = b.dataset.a;
    if (a === 'ver') abrirArquivo(pdf(), arq);
    if (a === 'aval') { window.open(waLink(c.tel, msgAval(r)), '_blank', 'noopener'); r.avalPedida = r.avalPedida || hoje(); await salvar(); return telas.recibo_det(id); }
    if (a === 'avalm') {
      const nota = parseInt(prompt(`Nota que ${primeiro(c.nome)} deu (1 a 5):`) || '', 10); if (!(nota >= 1 && nota <= 5)) return;
      const com = prompt('Comentário do cliente (pode deixar vazio):') || '';
      S.avaliacoes = (S.avaliacoes || []).filter(x => x.id !== 'av-' + r.id);
      S.avaliacoes.push({ id: 'av-' + r.id, recebido: agora(), recibo_id: r.id, referente: r.ref, cliente: c.nome || '', nota, comentario: com.slice(0, 600), origem: 'lançada no app', _env: true });
      await salvar(); toast('Avaliação registrada.'); return telas.recibo_det(id);
    }
    if (a === 'wa' || a === 'mail') { if (await enviar(a === 'wa' ? 'wa' : 'email', pdf(), arq, c, msgRec(r))) { r.enviado = r.enviado || []; r.enviado.push({ q: agora(), via: a }); await salvar(); } }
    if (a === 'del' && confirm(`Excluir o recibo ${num(r.num)}?`)) {
      S.recibos = S.recibos.filter(x => x !== r); marcarApagado('recibo', r.id);
      const ori = r.tipo === 'venda' ? S.vendas.find(x => x.id === r.refId) : S.os.find(x => x.id === r.refId);
      if (ori && ori.reciboId === r.id) { delete ori.reciboId; if (r.tipo !== 'venda') ori.status = 'aprovada'; }
      await salvar(); ir('#recibos');
    }
  };
};


// ----- Histórico: busca manutenções e vendas antigas por série, nome, CPF/CNPJ ou telefone -----
function buscaHist(q) {
  q = q.trim(); const ql = q.toLowerCase(), qd = digitos(q), qs = q.toUpperCase().replace(/\s/g, '');
  if (q.length < 2) return '';
  const bate = (c = {}, e = {}) => (c.nome || '').toLowerCase().includes(ql) || (qd.length >= 3 && (digitos(c.doc).includes(qd) || digitos(c.tel).includes(qd))) ||
    (qs.length >= 3 && (e.serie || '').toUpperCase().replace(/\s/g, '').includes(qs)) || (ql.length >= 3 && (e.modelo || '').toLowerCase().includes(ql));
  const os = porData(S.os.filter(o => bate(o.cliente, o.equip))), vs = porData(S.vendas.filter(v => bate(v.cliente, v.equip)));
  const lcs = (S.locacoes || []).filter(l => (l.nome || '').toLowerCase().includes(ql) || (qd.length >= 3 && (digitos(l.doc).includes(qd) || digitos(l.tel).includes(qd))) || (qs.length >= 3 && (l.impressoras || []).some(i => serieN(i.serie).includes(qs) || serieN(i.patrimonio).includes(qs))));
  const htmlLoc = lcs.length ? `<h3 style="margin-top:6px">Impressoras locadas (${lcs.length})</h3><div class="list">${lcs.map(l => `<a class="item" href="#locacao/${l.id}"><div class="m"><b>Contrato ${num(l.num)} · ${esc(l.nome)}</b><span>${esc((l.impressoras || []).map(i => [impTxt(i), i.serie && 'série ' + i.serie].filter(Boolean).join(' · ')).join(' | '))}</span></div><div class="r">${brl(totalLoc(l))}</div></a>`).join('')}</div>` : '';
  if (!os.length && !vs.length) return htmlLoc || '<p class="empty">Nada encontrado. Tente só uma parte do nome, do CPF ou da série.</p>';
  const card = o => {
    const sv = P.servicos(o);
    return `<a class="item" href="#os/${o.id}" style="align-items:flex-start"><div class="m"><b>${dBR(o.data)} · OS ${num(o.num)} · ${esc(o.cliente?.nome || '')}</b>
      <span>${esc(equipTxt(o.equip))}${o.equip?.serie ? ' · série ' + esc(o.equip.serie) : ''}</span>
      <span style="white-space:normal;color:#1a1a1a;margin-top:4px">${sv.length ? sv.map(x => '• ' + esc(x.servico)).join('<br>') : esc(o.defeito || 'Sem serviço marcado')}</span>${contaFotos(o) ? `<span>${contaFotos(o)}</span>` : ''}${garTag(reciboDe(o))}${tag(o.status)}</div><div class="r">${brl(P.totalOS(o))}</div></a>`;
  };
  return `${htmlLoc}${os.length ? `<h3 style="margin-top:6px">Manutenções (${os.length})</h3><div class="list">${os.map(card).join('')}</div>` : ''}
    ${vs.length ? `<h3 style="margin-top:18px">Vendas (${vs.length})</h3><div class="list">${vs.map(v => `<a class="item" href="#venda/${v.id}"><div class="m"><b>${dBR(v.data)} · Venda ${num(v.num)} · ${esc(v.cliente?.nome || '')}</b><span>${esc(v.itens.map(i => i.desc || i.cat).join(', '))}${v.equip?.serie ? ' · série ' + esc(v.equip.serie) : ''}</span>${garTag(reciboDe(v))}</div><div class="r">${brl(totalVenda(v))}</div></a>`).join('')}</div>` : ''}`;
}
telas.historico = q0 => {
  main().innerHTML = `<h2>Histórico</h2><p class="muted" style="margin-top:-8px">Busque manutenções e vendas antigas pelo <b>número de série</b> da impressora, <b>nome</b> do cliente, <b>CPF/CNPJ</b> ou telefone.</p>
    <label class="f" style="margin:12px 0"><input id="hq" type="search" placeholder="Série, nome, CPF ou telefone" autocomplete="off" value="${esc(q0 || '')}"></label><div id="hres"></div>`;
  const i = $('#hq'), go = () => { $('#hres').innerHTML = buscaHist(i.value) || '<p class="muted">Digite pelo menos 2 letras ou números.</p>'; history.replaceState(null, '', '#historico/' + encodeURIComponent(i.value)); };
  i.oninput = go; go(); if (!q0) i.focus();
};

telas.cliente = k => {
  const c = clientes().find(x => x.k === k); if (!c) return ir('#inicio');
  const os = porData(S.os.filter(o => chaveCli(o.cliente) === k)), vs = porData(S.vendas.filter(v => chaveCli(v.cliente) === k));
  const total = S.recibos.filter(r => chaveCli(r.cliente) === k).reduce((s, r) => s + (Number(r.total) || 0), 0);
  main().innerHTML = `<h2>${esc(c.nome)}</h2>
    <div class="card">${c.tel ? `<div class="row"><span>WhatsApp</span><span><a href="${esc(waLink(c.tel, `Olá, ${primeiro(c.nome)}! Aqui é da Bulk Ink Express.`))}" target="_blank" rel="noopener">${esc(c.tel)}</a></span></div>` : ''}
      ${c.email ? `<div class="row"><span>E-mail</span><span>${esc(c.email)}</span></div>` : ''}${c.endereco ? `<div class="row"><span>Endereço</span><span>${esc(c.endereco)}</span></div>` : ''}
      <div class="row"><span>Total já pago</span><span>${brl(total)}</span></div></div>
    <h3>Manutenções (${os.length})</h3><div class="list">${os.map(itemOS).join('') || '<p class="muted">Nenhuma.</p>'}</div>
    <h3 style="margin-top:18px">Compras (${vs.length})</h3><div class="list">${vs.map(v => `<a class="item" href="#venda/${v.id}"><div class="m"><b>Venda ${num(v.num)}</b><span>${esc(v.itens.map(i => i.desc || i.cat).join(', '))} · ${dBR(v.data)}</span></div><div class="r">${brl(totalVenda(v))}</div></a>`).join('') || '<p class="muted">Nenhuma.</p>'}</div>`;
};


// ----- Visão do negócio -----
const MESN = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = m => { const [y, mm] = m.split('-').map(Number); return `${MESN[mm - 1]}/${String(y).slice(2)}`; };
const mesAnt = (m, n) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 - n, 1)); return d.toISOString().slice(0, 7); };
const CATCOR = { 'Impressora nova': '#0077c8', 'Tinta': '#EC008C', 'Peça': '#e07b00', 'Impressora seminova': '#7a4fd6', servico: '#0077c8', venda: '#EC008C' };
const EST_MIN = { 'Impressora nova': 1, 'Impressora seminova': 1, 'Tinta': 3, 'Peça': 2 };
const descNovo = f => { const cat = f.cat.value, marca = f.marca.value.trim(), modelo = f.modelo.value.trim(), cor = cat === 'Tinta' ? f.cor.value : '', subcat = cat === 'Peça' ? f.subcat.value.trim() : '', compl = f.compl.value.trim(); return { categoria: cat, marca, modelo, cor, subcat, descricao: [subcat, marca, modelo, cor, compl].filter(Boolean).join(' ') }; };
function cardSatisf(mes) {
  const av = (S.avaliacoes || []).filter(a => String(a.recebido || '').slice(0, 7) === mes && a.nota >= 1);
  const pedidos = S.recibos.filter(r => (r.avalPedida || '').startsWith(mes)).length;
  const media = av.length ? av.reduce((s, a) => s + a.nota, 0) / av.length : 0, sat = av.filter(a => a.nota >= 4).length;
  const dist = [5, 4, 3, 2, 1].map(n => [`${n} ★`, av.filter(a => a.nota === n).length, n <= 2]);
  const coms = [...av].filter(a => a.comentario).sort((a, b) => String(b.recebido).localeCompare(String(a.recebido))).slice(0, 3);
  return `<div class="card"><h3>Satisfação dos clientes</h3>${av.length ? `<div class="satis"><div><b>${media.toFixed(1).replace('.', ',')}</b><span class="stars">${estrelas(media)}</span><small>nota média (${av.length})</small></div>
    <div><b>${Math.round(sat / av.length * 100)}%</b><small>satisfeitos (4 e 5 ★)</small></div>${pedidos ? `<div><b>${Math.min(100, Math.round(av.length / pedidos * 100))}%</b><small>responderam (${av.length} de ${pedidos})</small></div>` : ''}</div>
    ${barras(dist, String)}${coms.length ? `<div class="coms">${coms.map(a => `<blockquote><span class="stars">${estrelas(a.nota)}</span> "${esc(a.comentario)}"<small>${esc([primeiro(a.cliente || ''), a.referente].filter(Boolean).join(' · '))}</small></blockquote>`).join('')}</div>` : ''}` :
    `<p class="muted">${pedidos ? `${pedidos} pedido(s) de avaliação enviados neste mês. As notas aparecem aqui.` : 'Nenhuma avaliação neste mês. No recibo, toque em "Pedir avaliação" para mandar o link ao cliente.'}</p>`}</div>`;
}
const barras = (linhas, fmt) => { const mx = Math.max(1, ...linhas.map(l => l[1])); return `<div class="bars">${linhas.map(([r, v, dest]) => `<div class="bar" data-tip="${esc(r)}: ${esc(fmt(v))}"><span>${esc(r)}</span><div><i style="width:${Math.round(v / mx * 100)}%;${dest ? 'background:var(--mg)' : ''}"></i></div><b>${fmt(v)}</b></div>`).join('')}</div>`; };
telas.negocio = () => {
  let mes = telas.negocio.mes || hoje().slice(0, 7);
  const draw = () => {
    telas.negocio.mes = mes;
    // Faturamento = serviços com recibo + vendas do mês (com ou sem recibo)
    const fatMes = m => S.recibos.filter(r => r.tipo !== 'venda' && (r.data || '').startsWith(m)).reduce((a, r) => a + (Number(r.total) || 0), 0) + S.vendas.filter(v => (v.data || '').startsWith(m)).reduce((a, v) => a + (v.reciboId && reciboDe(v) ? Number(reciboDe(v).total) || 0 : totalVenda(v)), 0);
    const servR = S.recibos.filter(r => r.tipo !== 'venda' && (r.data || '').startsWith(mes)), vendR = S.vendas.filter(v => (v.data || '').startsWith(mes));
    const fat = fatMes(mes), sF = servR.reduce((a, r) => a + (Number(r.total) || 0), 0), vF = fat - sF, recM = [...servR, ...vendR];
    const osM = S.os.filter(o => (o.data || '').startsWith(mes));
    const enviados = osM.filter(o => o.orcData), aprov = enviados.filter(o => ['aprovada', 'concluida'].includes(o.status));
    const metas = (S.metas || {})[mes] || {};
    const meta = (rot, k, atual, fmt) => { const m = Number(metas[k]) || 0, pct = m ? Math.min(100, Math.round(atual / m * 100)) : 0; return `<div class="meta"><div class="row" style="border:0;padding:0 0 4px"><span>${rot}</span><span>${fmt(atual)}${m ? ` de ${fmt(m)} · ${pct}%` : ' · sem meta'}</span></div><div class="pbar"><i style="width:${pct}%"></i></div></div>`; };
    const seis = [5, 4, 3, 2, 1, 0].map(n => mesAnt(mes, n)).map(m => [nomeMes(m), fatMes(m), m === mes]);
    const origens = {}; osM.forEach(o => origens[o.origem || 'Outro'] = (origens[o.origem || 'Outro'] || 0) + 1);
    const svc = {}; S.os.filter(o => o.status === 'concluida' && (o.concluidoEm || o.data || '').startsWith(mes)).forEach(o => P.servicos(o).forEach(x => svc[x.servico] = (svc[x.servico] || 0) + 1));
    const est = saldoEstoque(), novos = (S.pedidos || []).filter(p => p.status === 'novo');
    const movs = [...(S.mov || []), ...movsDeVendas()].sort((a, b) => (b.data || '').localeCompare(a.data || '')).slice(0, 15);
    const servMes = m => S.recibos.filter(r => r.tipo !== 'venda' && (r.data || '').startsWith(m)).reduce((a, r) => a + (Number(r.total) || 0), 0);
    const ant = mesAnt(mes, 1), fatAnt = fatMes(ant);
    const delta = (a, b) => b ? `<span class="dl ${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round((a - b) / b * 100))}% vs ${nomeMes(ant)}</span>` : '<span class="dl">sem mês anterior</span>';
    const meses6 = [5, 4, 3, 2, 1, 0].map(n => mesAnt(mes, n)).map(m => { const sv = servMes(m), t = fatMes(m); return { m, sv, vd: t - sv, t, meta: Number(((S.metas || {})[m] || {}).faturamento) || 0 }; });
    const mx6 = Math.max(1, ...meses6.map(x => Math.max(x.t, x.meta)));
    const colunas = `<div class="cols">${meses6.map(x => `<div class="col${x.m === mes ? ' on' : ''}" data-tip="${esc(nomeMes(x.m))}: ${esc(brl(x.t))} · serviços ${esc(brl(x.sv))} · vendas ${esc(brl(x.vd))}${x.meta ? ' · meta ' + esc(brl(x.meta)) : ''}">
        <b>${x.t ? esc(brl(x.t).replace('R$ ', '').replace(/,00$/, '')) : ''}</b>
        <div class="stack" style="height:${Math.round(x.t / mx6 * 100)}%">${x.vd ? `<i style="flex:${x.vd};background:${CATCOR.venda}"></i>` : ''}${x.sv ? `<i style="flex:${x.sv};background:${CATCOR.servico}"></i>` : ''}</div>
        ${x.meta ? `<em style="bottom:calc(${Math.round(x.meta / mx6 * 100)}% * .82 + 22px)"></em>` : ''}<span>${esc(nomeMes(x.m))}</span></div>`).join('')}</div>
      <div class="leg"><span><i style="background:${CATCOR.servico}"></i>Serviços</span><span><i style="background:${CATCOR.venda}"></i>Vendas</span><span><i class="ref"></i>Meta</span></div>`;
    const st = [['aberta', 'Checklist feito'], ['orcamento', 'Aguardando aprovação'], ['aprovada', 'Em manutenção'], ['concluida', 'Concluídas no mês'], ['recusada', 'Recusadas no mês']].map(([k, r]) => [r, k === 'concluida' || k === 'recusada' ? osM.filter(o => o.status === k).length : S.os.filter(o => o.status === k).length]);
    // Estoque por categoria
    const custoMed = {}; (S.mov || []).filter(m => m.tipo === 'entrada' && m.valor_unit).forEach(m => { const k = m.categoria + '|' + String(m.descricao).trim().toLowerCase(); const c = custoMed[k] || { q: 0, v: 0 }; c.q += Number(m.qtd) || 0; c.v += (Number(m.qtd) || 0) * Number(m.valor_unit); custoMed[k] = c; });
    const chaveEst = x => x.categoria + '|' + x.descricao.toLowerCase();
    const minDe = x => Number((S.estMin || {})[chaveEst(x)] ?? EST_MIN[x.categoria] ?? 1);
    const statusEst = x => x.saldo <= 0 ? ['sem', 'Sem estoque', '⨯'] : x.saldo <= minDe(x) ? ['baixo', 'Acabando', '!'] : ['ok', 'OK', '✓'];
    const resumo = ESTOQUE_CATS.map(c => { const it = est.filter(x => x.categoria === c); const val = it.reduce((a, x) => { const cm = custoMed[chaveEst(x)]; return a + (cm && cm.q ? cm.v / cm.q * Math.max(0, x.saldo) : 0); }, 0); return { c, un: it.reduce((a, x) => a + Math.max(0, x.saldo), 0), itens: it.length, alerta: it.filter(x => statusEst(x)[0] !== 'ok').length, val }; });
    const filtroC = telas.negocio.cat || 'todas';
    const estC = est.filter(x => filtroC === 'todas' || x.categoria === filtroC);
    const marcasC = [...new Set(estC.map(x => x.marca || 'Sem marca'))].sort((a, b) => (a === 'Sem marca') - (b === 'Sem marca') || a.localeCompare(b));
    const filtroM = marcasC.includes(telas.negocio.marca) ? telas.negocio.marca : 'todas';
    const estF = estC.filter(x => filtroM === 'todas' || (x.marca || 'Sem marca') === filtroM);
    const nomeCurto = x => { const tira = x.categoria === 'Peça' ? x.subcat : x.marca; return tira && x.descricao.toLowerCase().startsWith(tira.toLowerCase() + ' ') ? x.descricao.slice(tira.length + 1) : x.descricao; };
    const bolinha = c => CORHEX[c] ? `<i class="cdot" style="background:${CORHEX[c]}" aria-hidden="true"></i>` : '';
    const alertas = est.filter(x => statusEst(x)[0] !== 'ok');
    const blocoEst = ESTOQUE_CATS.filter(c => filtroC === 'todas' || c === filtroC).map(c => {
      const it = estF.filter(x => x.categoria === c); if (!it.length) return '';
      const mx = Math.max(1, ...it.map(x => Math.max(x.saldo, minDe(x) + 1)));
      const linha = x => { const [k, rot, ic] = statusEst(x); return `<button type="button" class="eitem" data-emin="${esc(chaveEst(x))}" data-tip="${esc(x.descricao)}: saldo ${x.saldo} · entrou ${x.entradas}, saiu ${x.saidas} · mínimo ${minDe(x)}">
        <span class="en">${bolinha(x.cor)}${esc(nomeCurto(x))}</span><span class="eb"><i style="width:${Math.max(0, Math.round(x.saldo / mx * 100))}%;background:${CATCOR[c]}"></i><em style="left:${Math.round(minDe(x) / mx * 100)}%"></em></span><b>${x.saldo}</b><span class="st st-${k}">${ic} ${rot}</span></button>`; };
      const grupoDe = x => c === 'Peça' ? (x.subcat || 'Outras peças') : (x.marca || 'Sem marca');
      const grupos = [...new Set(it.map(grupoDe))].sort((a, b) => /^(Sem marca|Outras peças)$/.test(a) - /^(Sem marca|Outras peças)$/.test(b) || a.localeCompare(b));
      let porCor = '';
      if (c === 'Tinta') { const pc = {}; it.forEach(x => { const k = x.cor || 'Sem cor'; pc[k] = (pc[k] || 0) + Math.max(0, x.saldo); }); porCor = `<div class="porcor">${Object.entries(pc).sort((a, b) => CORES_TINTA.indexOf(a[0]) - CORES_TINTA.indexOf(b[0])).map(([k, v]) => `<span>${bolinha(k)}${esc(k)}${COR_TEC[k] ? ` <small>(${COR_TEC[k]})</small>` : ''} <b>${v}</b></span>`).join('')}</div>`; }
      return `<div class="estcat"><h4><i style="background:${CATCOR[c]}"></i>${esc(c)}</h4>${porCor}${grupos.map(g => { const gi = it.filter(x => grupoDe(x) === g).sort((a, b) => a.saldo - b.saldo); return `<div class="emarca">${esc(g)} <small>${gi.reduce((a, x) => a + Math.max(0, x.saldo), 0)} un.</small></div>${gi.map(linha).join('')}`; }).join('')}</div>`;
    }).join('');
    main().innerHTML = `<h2>Visão do negócio</h2>
      <div class="chips" style="align-items:center"><button data-m="-1" aria-label="Mês anterior">‹</button><button aria-pressed="true">${esc(nomeMes(mes))}</button><button data-m="1" aria-label="Próximo mês" ${mes >= hoje().slice(0, 7) ? 'disabled' : ''}>›</button>
        ${syncOn() ? `<button data-a="sync">Atualizar</button>` : ''}${/^https:\/\//.test(S.cfg.painelUrl || '') ? `<a class="chipa" href="${esc(S.cfg.painelUrl)}" target="_blank" rel="noopener">${/powerbi|fabric\.microsoft/i.test(S.cfg.painelUrl) ? 'Abrir no Power BI' : 'Abrir painel completo'} ↗</a>` : ''}</div>
      ${!syncOn() ? '<div class="warn">Mostrando só os dados deste aparelho. Ligue a planilha em <a href="#ajustes">Ajustes > Sistema geral</a> para juntar celular, tablet e pedidos do site.</div>' : (S.cfg.sync.ultimo ? `<p class="muted" style="margin-top:-4px">Atualizado com a planilha em ${new Date(S.cfg.sync.ultimo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</p>` : '')}
      ${alertas.length ? `<div class="warn"><b>Estoque:</b> ${alertas.slice(0, 4).map(x => `${esc(x.descricao)} (${x.saldo <= 0 ? 'sem estoque' : 'restam ' + x.saldo})`).join(', ')}${alertas.length > 4 ? ` e mais ${alertas.length - 4}` : ''}.</div>` : ''}
      <div class="hero card"><span>Faturamento de ${esc(nomeMes(mes))}</span><b>${brl(fat)}</b>${delta(fat, fatAnt)}
        <div class="share" data-tip="Serviços ${esc(brl(sF))} · Vendas ${esc(brl(vF))}">${fat ? `<i style="flex:${sF || 0.0001};background:${CATCOR.servico}"></i><i style="flex:${vF || 0.0001};background:${CATCOR.venda}"></i>` : '<i style="flex:1;background:#e3e9f0"></i>'}</div>
        <div class="leg"><span><i style="background:${CATCOR.servico}"></i>Serviços ${brl(sF)}</span><span><i style="background:${CATCOR.venda}"></i>Vendas ${brl(vF)}</span></div></div>
      <div class="kpis">
        <div class="kpi"><span>Manutenções</span><b>${servR.length}</b><span>concluídas</span></div>
        <div class="kpi"><span>Vendas</span><b>${vendR.length}</b><span>no mês</span></div>
        <div class="kpi"><span>Ticket médio</span><b>${brl(recM.length ? fat / recM.length : 0)}</b></div>
        <div class="kpi"><span>Locações ativas</span><b>${locAtivas().length}</b><span>${brl(locAtivas().reduce((s, l) => s + totalLoc(l), 0))} por mês</span></div>
        <div class="kpi"><span>Orçamentos aprovados</span><b>${enviados.length ? Math.round(aprov.length / enviados.length * 100) + '%' : '-'}</b><span>${aprov.length} de ${enviados.length}</span></div>
      </div>
      ${cartaoRelatorio(mes)}
      ${cartaoNotasMes(mes)}
      <div class="card"><div class="row" style="border:0;padding:0 0 8px"><h3 style="margin:0">Metas de ${esc(nomeMes(mes))}</h3><button class="btn sec" data-a="metas" style="min-height:38px;padding:8px 14px">Editar metas</button></div>
        ${meta('Faturamento', 'faturamento', fat, brl)}${meta('Manutenções concluídas', 'manutencoes', servR.length, String)}${meta('Vendas', 'vendas', vendR.length, String)}</div>
      <div class="card"><h3>Faturamento dos últimos 6 meses</h3>${colunas}</div>
      ${cardSatisf(mes)}
      <div class="grid g2">
        <div class="card"><h3>Situação das OS</h3>${barras(st, String)}</div>
        <div class="card"><h3>Como os clientes chegaram</h3>${Object.keys(origens).length ? barras(Object.entries(origens).sort((a, b) => b[1] - a[1]), String) : '<p class="muted">Nenhum atendimento no mês.</p>'}</div>
      </div>
      <div class="card"><h3>Serviços mais feitos em ${esc(nomeMes(mes))}</h3>${Object.keys(svc).length ? barras(Object.entries(svc).sort((a, b) => b[1] - a[1]).slice(0, 6), String) : '<p class="muted">Nenhum serviço concluído no mês.</p>'}</div>
      <h2 style="margin-top:22px">Estoque</h2>
      <div class="etiles">${resumo.map(r => `<button type="button" class="etile${filtroC === r.c ? ' on' : ''}" data-ecat="${esc(r.c)}"><span><i style="background:${CATCOR[r.c]}"></i>${esc(r.c)}</span><b>${r.un} un.</b><small>${r.itens} item(ns)${r.val ? ' · ' + esc(brl(r.val)) : ''}</small>${r.alerta ? `<small class="st st-baixo">! ${r.alerta} acabando</small>` : ''}</button>`).join('')}</div>
      <div class="card"><div class="row" style="border:0;padding:0 0 8px"><h3 style="margin:0">${filtroC === 'todas' ? 'Todos os itens' : esc(filtroC)} ${filtroC !== 'todas' ? '<button class="linkbtn" data-ecat="todas">ver todos</button>' : ''}</h3><button class="btn" data-a="entrada" style="min-height:38px;padding:8px 14px">+ Entrada</button></div>
        ${marcasC.length > 1 ? `<div class="chips mchips"><button data-emarca="todas" aria-pressed="${filtroM === 'todas'}">Todas as marcas</button>${marcasC.map(m => `<button data-emarca="${esc(m)}" aria-pressed="${filtroM === m}">${esc(m)}</button>`).join('')}</div>` : ''}
        ${blocoEst || '<p class="muted">Nada no estoque ainda. Toque em "+ Entrada" para lançar impressoras, tintas e peças.</p>'}
        ${blocoEst ? '<p class="muted" style="margin-bottom:0">A marca fina na barra é o estoque mínimo. Toque num item para mudar o mínimo.</p>' : ''}
        <details style="margin-top:10px"><summary class="muted">Histórico de movimentações</summary>${movs.map(m => `<div class="row"><span>${dBR(m.data)} · ${m.tipo === 'entrada' ? 'Entrada' : m.tipo === 'saida' ? 'Saída' : 'Ajuste'} · ${esc(m.descricao)}<br><small>${esc(m.origem || '')}${m.obs ? ' · ' + esc(m.obs) : ''}</small></span><span>${m.tipo === 'saida' ? '-' : (m.tipo === 'ajuste' && m.qtd < 0 ? '' : '+')}${m.qtd}${!String(m.id).startsWith('venda:') ? ` <button class="linkbtn" data-delmov="${esc(m.id)}">apagar</button>` : ''}</span></div>`).join('') || '<p class="muted">Sem movimentações.</p>'}</details>
      </div>
      <div class="card"><h3>Pedidos do site ${novos.length ? `<span class="tag t-orcamento">${novos.length} novo(s)</span>` : ''}</h3>
        ${(S.pedidos || []).length ? [...S.pedidos].sort((a, b) => String(b.recebido).localeCompare(String(a.recebido))).slice(0, 12).map(p => `<div class="item" style="cursor:default;margin-bottom:8px;align-items:flex-start"><div class="m"><b>${esc(p.nome || 'Sem nome')} · ${esc(p.telefone || '')}</b><span style="white-space:normal">${esc([p.marca, p.modelo].filter(Boolean).join(' '))}${p.problema ? ' · ' + esc(p.problema) : ''}${p.bairro ? ' · ' + esc(p.bairro) : ''}</span><span>${p.recebido ? new Date(p.recebido).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}${p.atendimento ? ' · ' + esc(p.atendimento) : ''}</span>${p.periodo ? `<span>Pediu: ${esc(p.periodo)}</span>` : ''}${p.status === 'novo' ? '<span class="tag t-orcamento">Novo</span>' : p.status === 'agendado' ? '<span class="tag t-aprovada">Visita agendada</span>' : p.status === 'atendido' ? '<span class="tag t-concluida">Virou atendimento</span>' : '<span class="tag t-recusada">Descartado</span>'}</div>
          ${p.status === 'novo' ? `<div style="display:grid;gap:6px"><button class="btn ok" style="min-height:40px;padding:8px 12px" data-ped="${esc(p.id)}" data-pa="agendar">Agendar</button><button class="btn" style="min-height:40px;padding:8px 12px" data-ped="${esc(p.id)}" data-pa="abrir">Atender</button><button class="btn bad" style="min-height:40px;padding:8px 12px" data-ped="${esc(p.id)}" data-pa="descartar">Descartar</button></div>` : ''}</div>`).join('') : `<p class="muted">${syncOn() ? 'Nenhum pedido do site ainda.' : 'Os pedidos do site aparecem aqui depois de ligar a planilha.'}</p>`}</div>
      <div id="dlgHost"></div>`;
  };
  draw();
  const modal = (html, onOk) => {
    $('#dlgHost').innerHTML = `<div class="foto-full" style="background:rgba(5,12,24,.7)"><form class="card" id="fm" style="width:min(520px,94vw);max-height:90vh;overflow:auto">${html}<div class="btns" style="margin-top:12px"><button type="button" class="btn sec" data-x="cancelar">Cancelar</button><button class="btn" type="submit">Salvar</button></div></form></div>`;
    const f = $('#fm'); moneyBlur(f);
    f.onclick = e => { if (e.target.dataset.x === 'cancelar') $('#dlgHost').innerHTML = ''; };
    f.onsubmit = async e => { e.preventDefault(); if (await onOk(f) !== false) { $('#dlgHost').innerHTML = ''; await salvar(); draw(); } };
  };
  main().onclick = async ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.go) return ir(b.dataset.go);
    if (/^rel-/.test(b.dataset.a || '')) { await acaoRelatorio(b.dataset.a, mes); return draw(); }
    if (b.dataset.m) { mes = mesAnt(mes, -Number(b.dataset.m)); return draw(); }
    if (b.dataset.ecat) { telas.negocio.cat = telas.negocio.cat === b.dataset.ecat ? 'todas' : b.dataset.ecat; draw(); const e = $('.etiles'); if (e) e.scrollIntoView({ block: 'start' }); return; }
    if (b.dataset.emarca) { telas.negocio.marca = b.dataset.emarca; return draw(); }
    if (b.dataset.emin) {
      const k = b.dataset.emin, [cat, ...r] = k.split('|'), atual = (S.estMin || {})[k] ?? EST_MIN[cat] ?? 1, x = saldoEstoque().find(i => i.categoria + '|' + i.descricao.toLowerCase() === k);
      return modal(`<h3>${esc(x ? x.descricao : r.join('|'))}</h3><p class="muted">${esc(cat)} · saldo ${x ? x.saldo : 0}. Avisar quando chegar em:</p><label class="f">Estoque mínimo<input name="min" type="number" min="0" inputmode="numeric" value="${atual}"></label>`,
        f => { S.estMin = S.estMin || {}; S.estMin[k] = Math.max(0, parseInt(f.min.value) || 0); });
    }
    if (b.dataset.a === 'sync') { b.textContent = 'Atualizando…'; await sincronizar(true); return draw(); }
    if (b.dataset.a === 'metas') {
      const m = (S.metas || {})[mes] || {};
      return modal(`<h3>Metas de ${esc(nomeMes(mes))}</h3><div class="grid"><label class="f">Faturamento (R$)<input name="faturamento" class="money" inputmode="decimal" value="${esc(mIn(m.faturamento))}"></label><label class="f">Manutenções concluídas<input name="manutencoes" type="number" min="0" inputmode="numeric" value="${esc(m.manutencoes || '')}"></label><label class="f">Vendas<input name="vendas" type="number" min="0" inputmode="numeric" value="${esc(m.vendas || '')}"></label></div>`,
        f => { S.metas = S.metas || {}; S.metas[mes] = { faturamento: money(f.faturamento.value) || 0, manutencoes: parseInt(f.manutencoes.value) || 0, vendas: parseInt(f.vendas.value) || 0 }; S.metasMudou = true; });
    }
    if (b.dataset.a === 'entrada') {
      const est = saldoEstoque(), uniq = arr => [...new Set(arr.filter(Boolean))].sort();
      modal(`<h3>Entrada no estoque</h3>
        <label class="f">Item já cadastrado<select name="exist"><option value="">Item novo (preencher abaixo)</option>${ESTOQUE_CATS.map(c => { const it = est.filter(x => x.categoria === c); return it.length ? `<optgroup label="${esc(c)}">${it.map(x => `<option value="${esc(chaveItem(x.categoria, x.descricao))}">${esc(x.descricao)} (saldo ${x.saldo})</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
        <div class="grid g2" id="novoIt" style="margin-top:12px">
        <label class="f">Categoria<select name="cat">${ESTOQUE_CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
        <label class="f">Marca<input name="marca" list="dl-marca" placeholder="Ex.: Epson" autocomplete="off"></label>
        <label class="f">Modelo ou código<input name="modelo" list="dl-modelo" placeholder="Ex.: L3250 ou 544" autocomplete="off"></label>
        <label class="f" id="corBox" style="display:none">Cor<select name="cor"><option value="">Escolha</option>${CORES_TINTA.map(c => `<option value="${c}">${c}${COR_TEC[c] ? ` (${COR_TEC[c]})` : ''}</option>`).join('')}</select></label>
        <label class="f" id="subBox" style="display:none">Tipo de peça<input name="subcat" list="dl-subcat" placeholder="Ex.: Placa lógica, Cabo USB" autocomplete="off"></label>
        <label class="f">Detalhe (opcional)<input name="compl" placeholder="Ex.: revisada, 70 ml, almofada"></label></div>
        <p class="muted" id="prevIt" style="margin:8px 0 0"></p>
        <div class="grid g2" style="margin-top:12px">
        <label class="f">Tipo<select name="tipo"><option value="entrada">Entrada (compra, chegou)</option><option value="ajuste">Ajuste (contagem, perda)</option></select></label>
        <label class="f">Quantidade<input name="qtd" type="number" inputmode="numeric" required value="1"></label>
        <label class="f">Custo por unidade (R$)<input name="val" class="money" inputmode="decimal"></label>
        <label class="f">Data<input name="data" type="date" value="${hoje()}"></label></div>
        <label class="f" style="margin-top:12px">Observação (fornecedor, nota...)<input name="obs"></label>
        <p class="muted">No ajuste, use número negativo para tirar do estoque (ex.: -1).</p>
        <datalist id="dl-marca">${uniq([...MARCAS, ...est.map(x => x.marca)]).map(m => `<option value="${esc(m)}">`).join('')}</datalist>
        <datalist id="dl-subcat">${uniq([...TIPOS_PECA, ...est.map(x => x.subcat)]).map(m => `<option value="${esc(m)}">`).join('')}</datalist>
        <datalist id="dl-modelo">${uniq(est.map(x => x.modelo)).map(m => `<option value="${esc(m)}">`).join('')}</datalist>`,
        f => {
          const q = parseInt(f.qtd.value) || 0; if (!q) { toast('Coloque a quantidade.'); return false; }
          let it;
          if (f.exist.value) { const x = est.find(i => chaveItem(i.categoria, i.descricao) === f.exist.value); it = { categoria: x.categoria, descricao: x.descricao, marca: x.marca, modelo: x.modelo, cor: x.cor, subcat: x.subcat }; }
          else { it = descNovo(f); if (!it.descricao) { toast('Coloque a marca e o modelo.'); return false; } if (it.categoria === 'Tinta' && !it.cor) { toast('Escolha a cor da tinta.'); return false; } }
          (S.mov = S.mov || []).push({ id: uid(), data: f.data.value || hoje(), tipo: f.tipo.value, ...it, qtd: f.tipo.value === 'entrada' ? Math.abs(q) : q, valor_unit: money(f.val.value), origem: f.tipo.value === 'entrada' ? 'Entrada manual' : 'Ajuste', obs: f.obs.value.trim() }); toast('Estoque atualizado.');
        });
      const f = $('#fm'), atual = () => { const tinta = f.cat.value === 'Tinta'; $('#corBox').style.display = tinta ? '' : 'none'; $('#subBox').style.display = f.cat.value === 'Peça' ? '' : 'none'; $('#novoIt').style.display = f.exist.value ? 'none' : ''; const d = descNovo(f).descricao; $('#prevIt').textContent = f.exist.value ? '' : d ? 'Vai aparecer no estoque como: ' + d : ''; };
      f.addEventListener('input', atual); f.addEventListener('change', atual); atual();
      return;
    }
    if (b.dataset.delmov) { if (!confirm('Apagar esta movimentação do estoque?')) return; S.mov = S.mov.filter(m => m.id !== b.dataset.delmov); marcarApagado('mov', b.dataset.delmov); await salvar(); return draw(); }
    if (b.dataset.ped) {
      const p = (S.pedidos || []).find(x => x.id === b.dataset.ped); if (!p) return;
      if (b.dataset.pa === 'agendar') return agendarDe({ pedidoId: p.id, tipo: /visita|local/i.test(p.atendimento || '') ? 'manutencao' : 'coleta', cliente: { nome: p.nome, tel: p.telefone, endereco: p.bairro }, data: p.dia && p.dia >= hoje() ? p.dia : hoje(), hora: p.hora || '', sugestao: p.periodo || '', equip: [p.marca, p.modelo].filter(Boolean).join(' '), defeito: [p.problema, p.detalhes].filter(Boolean).join(' · ') });
      if (b.dataset.pa === 'descartar') { if (!confirm('Descartar este pedido?')) return; p.status = 'descartado'; p._mudou = true; await salvar(); return draw(); }
      const marca = /epson/i.test(p.marca) ? 'Epson' : /canon/i.test(p.marca) ? 'Canon' : /hp/i.test(p.marca) ? 'HP' : '';
      window.__prefill = { origem: 'Site', modo: /local|visita|busca/i.test(p.atendimento || '') ? 'visita' : 'trouxe', pedidoId: p.id, cliente: { nome: p.nome, tel: p.telefone, endereco: p.bairro }, equip: { marca, modelo: String(p.modelo || '').replace(/^(Epson|Canon|HP Smart Tank|HP)\s*/i, '') }, defeito: [p.problema, p.detalhes].filter(Boolean).join(' · ') };
      ir('#atendimento/novo');
    }
  };
};

telas.ajustes = sub => {
  if (ehTec()) return ajustesTec();
  const c = S.cfg;
  const campo = (k, rot, extra = '') => `<label class="f">${rot}<input name="${k}" value="${esc(c[k])}" ${extra}></label>`;
  main().innerHTML = `<h2>Ajustes</h2>
  ${cartaoInstalar() || '<p class="muted">✓ O app já está instalado na tela inicial deste aparelho.</p>'}
  <form id="fc" class="card"><h3>Dados da empresa</h3><p class="muted" style="margin-top:-6px">Saem no topo e nas assinaturas de todos os PDFs. Campo vazio não aparece.</p>
    <div class="grid g2">${campo('nome', 'Nome da empresa')}${campo('cnpj', 'CNPJ', 'inputmode="numeric" placeholder="00.000.000/0000-00 (quando sair)"')}${campo('responsavel', 'Técnico responsável', 'placeholder="Seu nome"')}${campo('tel', 'WhatsApp da empresa', 'type="tel"')}${campo('email', 'E-mail da empresa', 'type="email"')}${campo('endereco', 'Endereço da loja', 'placeholder="Rua, número, bairro (quando tiver)"')}${campo('cidade', 'Cidade')}${campo('googleAval', 'Link para avaliar no Google (opcional)', 'inputmode="url" placeholder="https://g.page/r/.../review"')}${campo('painelUrl', 'Link do painel externo: Looker Studio ou Power BI (opcional)', 'inputmode="url" placeholder="https://lookerstudio.google.com/..."')}${campo('pix', 'Chave Pix (sai no orçamento)')}${campo('validade', 'Validade do orçamento (dias)', 'type="number" min="1"')}</div>
    <button class="btn" style="margin-top:14px" type="submit">Salvar dados</button></form>
  <div class="card"><h3>Assinatura do técnico</h3><p class="muted" style="margin-top:-6px">Entra sozinha no orçamento, na OS, no checklist, no recibo e nos contratos. A rubrica vai no canto de cada página.</p>
    <div class="tog" style="margin-bottom:10px"><label><input type="radio" name="assTec" value="pronta" ${c.assTec !== false ? 'checked' : ''}>Assinatura pronta (${esc(P.TEC_NOME)})</label><label><input type="radio" name="assTec" value="mao" ${c.assTec === false ? 'checked' : ''}>Assinada à mão aqui</label></div>
    <div id="assPronta" ${c.assTec === false ? 'hidden' : ''}><p style="background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;margin:0 0 8px"><img class="sig-prev" src="assinatura-tecnico.png" alt="Assinatura do técnico" style="max-width:100%"></p><p style="background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;margin:0"><img src="rubrica-tecnico.png" alt="Rubrica" style="height:54px"> <small class="muted">rubrica</small></p></div>
    <div id="assMao" ${c.assTec === false ? '' : 'hidden'}>${c.assinatura ? `<p><img class="sig-prev" src="${c.assinatura}" alt="Assinatura salva"></p>` : ''}
    ${padHTML('padE', c.assinatura ? 'Assine de novo para trocar' : 'Assine aqui com o dedo ou a caneta')}
    <div class="btns" style="margin-top:10px"><button class="btn sec" id="limparE">Limpar</button><button class="btn" id="salvarE">Salvar assinatura</button></div></div></div>
  <form class="card" id="fs"><h3>Sistema geral (Planilha Google)</h3><p class="muted" style="margin-top:-6px">Liga o app à planilha no seu Google Drive: os dados vão para lá sozinhos e o celular e o tablet ficam iguais. Os pedidos do site também chegam por ela.</p>
    <div class="grid g2"><label class="f">Endereço do script (termina em /exec)<input name="url" inputmode="url" value="${esc(S.cfg.sync?.url || URL_PLANILHA)}" placeholder="https://script.google.com/macros/s/.../exec"></label><label class="f">Chave do app<input name="chave" value="${esc(S.cfg.sync?.chave)}" autocapitalize="characters"></label></div>
    <p class="muted">${syncOn() ? (S.cfg.sync.erro ? `<span style="color:var(--bad)">Último envio falhou: ${esc(S.cfg.sync.erro)}</span>` : `✓ Ligado. Último envio: ${S.cfg.sync.ultimo ? new Date(S.cfg.sync.ultimo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'ainda não'}.`) : 'Ainda não ligado.'}</p>
    <div class="btns"><button class="btn" type="submit">Salvar e enviar agora</button>${syncOn() ? '<button class="btn sec" type="button" id="desligar">Desligar</button>' : ''}</div>
    ${syncOn() ? `<h3 style="margin-top:18px">Ligar outro aparelho</h3><p class="muted" style="margin-top:-6px">Manda um link para o outro aparelho (por WhatsApp). Abrindo o link lá, ele já fica ligado com a mesma chave e mostra os mesmos dados. Mande só para você ou para o seu técnico.</p>
    <div class="btns"><button class="btn sec" type="button" data-ligar="admin">Meu outro aparelho (administrador)</button><button class="btn sec" type="button" data-ligar="tecnico">Aparelho de técnico</button></div>` : ''}</form>
  ${cartaoPerfis()}
  <form class="card" id="fg"><h3>Prazos de garantia</h3><p class="muted" style="margin-top:-6px">Na manutenção, a garantia é só das <b>peças trocadas</b> (prazo de "Peça"). Serviço de manutenção geral não tem garantia. Nas vendas: 90 dias para impressora (nova ou seminova) e peça, e 30 dias para tinta. Na impressora nova, a garantia do fabricante soma-se aos 90 dias.</p>
    <div class="grid g3">${[['nova', 'Impressora nova'], ['seminova', 'Impressora seminova'], ['peca', 'Peça'], ['tinta', 'Tinta'], ['outro', 'Outros itens']].map(([k, r]) => `<label class="f">${r} (dias)<input name="${k}" type="number" min="${GAR_MIN[k]}" inputmode="numeric" value="${esc((c.gar || GAR_PADRAO)[k])}"></label>`).join('')}</div>
    <label class="f" style="margin-top:12px">Garantia do fabricante (impressora nova)<input name="fabricante" value="${esc((c.gar || GAR_PADRAO).fabricante)}"></label>
    <button class="btn" style="margin-top:14px" type="submit">Salvar prazos</button></form>
  <form class="card" id="fpin"><h3>Senha do app</h3><p class="muted" style="margin-top:-6px">${c.pinHash ? 'O app pede a senha ao abrir e depois de 5 minutos fora dele.' : 'Coloque uma senha para só você abrir o app neste aparelho.'} Anote a senha: sem ela, só dá pra entrar apagando os dados.</p>
    <div class="grid g2"><label class="f">${c.pinHash ? 'Nova senha' : 'Senha'} (4 a 12 números)<input name="p1" type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,12}"></label><label class="f">Repita a senha<input name="p2" type="password" inputmode="numeric" autocomplete="new-password"></label></div>
    <div class="btns" style="margin-top:12px"><button class="btn" type="submit">${c.pinHash ? 'Trocar senha' : 'Ativar senha'}</button>${c.pinHash ? '<button class="btn bad" type="button" id="tirarPin">Tirar a senha</button>' : ''}</div></form>
  <div class="card" id="backup"><h3>Cópia de segurança</h3><p class="muted" style="margin-top:-6px">Os dados ficam guardados só neste aparelho. Salve uma cópia toda semana (no Drive ou mande para você no WhatsApp). Para passar tudo para outro aparelho, é só restaurar a cópia lá.</p>
    <p class="muted">Agora: ${S.os.length} OS, ${S.vendas.length} vendas, ${S.recibos.length} recibos. Última cópia: ${S.backup ? new Date(S.backup).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca'}.</p>
    <div class="btns"><button class="btn" id="bk">Salvar cópia de segurança</button><label class="btn sec">Restaurar uma cópia<input type="file" id="rs" accept=".json,application/json" hidden></label></div></div>
  <div class="card" id="zerar"><h3>Começar do zero</h3><p class="muted" style="margin-top:-6px">Apaga os testes deste aparelho: OS, orçamentos, vendas, recibos, estoque, contratos, agenda, pedidos do site, avaliações, metas e fotos. A numeração volta para o 1.</p>
    <p class="muted"><b>Fica tudo isto:</b> dados da empresa (nome, CNPJ, endereço, Pix), assinatura, prazos de garantia, senha e a ligação com a planilha (endereço e chave).</p>
    ${syncOn() ? '<p class="muted">Para zerar <b>também a planilha</b> e todos os aparelhos de uma vez, siga o <a href="zerar-planilha.html" target="_blank" rel="noopener">passo a passo</a>. Os outros aparelhos se limpam sozinhos.</p>' : ''}
    ${S.zeradoEm ? `<p class="muted">✓ Começou do zero em ${new Date(S.zeradoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</p>` : ''}
    <div class="btns"><button class="btn bad" id="btZerar" type="button">Apagar os dados deste aparelho</button></div></div>
  <p class="muted" style="text-align:center">App de Manutenção · versão 1</p>`;
  const f = $('#fc');
  f.onsubmit = async e => { e.preventDefault(); const fd = new FormData(f); for (const [k, v] of fd) S.cfg[k] = k === 'validade' ? (parseInt(v) || 7) : String(v).trim(); await salvar(); toast('Dados da empresa salvos.'); };
  const fsync = $('#fs');
  fsync.onsubmit = async e => {
    e.preventDefault(); const url = fsync.url.value.trim(), ch = fsync.chave.value.trim().toUpperCase();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) return toast('O endereço precisa ser o do App da Web, terminando em /exec.');
    if (!ch) return toast('Coloque a chave que está na aba Config da planilha.');
    S.cfg.sync = { ...(S.cfg.sync || {}), url, chave: ch }; S.syncH = {}; await salvar(true);
    toast('Enviando para a planilha…', 8000);
    await sincronizar(true); render();
  };
  if ($('#desligar')) $('#desligar').onclick = async () => { if (!confirm('Desligar o envio para a planilha? Os dados continuam neste aparelho.')) return; S.cfg.sync = { url: '', chave: '' }; await salvar(true); render(); };
  const fg = $('#fg');
  fg.onsubmit = async e => {
    e.preventDefault(); const g = { ...GAR_PADRAO, ...(S.cfg.gar || {}) }; let ajustou = false;
    Object.keys(GAR_MIN).filter(k => k !== 'servico').forEach(k => { let v = parseInt(fg[k].value) || GAR_PADRAO[k]; if (v < GAR_MIN[k]) { v = GAR_MIN[k]; ajustou = true; } g[k] = v; });
    g.fabricante = fg.fabricante.value.trim(); S.cfg.gar = g; await salvar();
    toast(ajustou ? 'Salvo. Alguns prazos voltaram ao mínimo da lei.' : 'Prazos de garantia salvos.'); render();
  };
  const fp = $('#fpin');
  fp.onsubmit = async e => {
    e.preventDefault(); const a = fp.p1.value.trim(), b = fp.p2.value.trim();
    if (!/^[0-9]{4,12}$/.test(a)) return toast('A senha precisa ter de 4 a 12 números.');
    if (a !== b) return toast('As duas senhas estão diferentes.');
    S.cfg.pinHash = await hashPin(a); await salvar(); toast('Senha ativada.'); render();
  };
  if ($('#tirarPin')) $('#tirarPin').onclick = async () => { if (!confirm('Tirar a senha do app?')) return; S.cfg.pinHash = ''; await salvar(); toast('Senha removida.'); render(); };
  $$('[name=assTec]').forEach(r => r.onchange = async () => { S.cfg.assTec = r.value === 'pronta'; $('#assPronta').hidden = !S.cfg.assTec; $('#assMao').hidden = S.cfg.assTec; await salvar(); toast(S.cfg.assTec ? 'Usando a assinatura pronta do técnico.' : 'Usando a assinatura feita à mão.'); });
  const pad = assinaturaPad($('#padE'));
  $('#limparE').onclick = () => pad.limpar();
  $('#salvarE').onclick = async () => { if (pad.vazio()) return toast('Assine no quadro primeiro.'); S.cfg.assinatura = pad.png(); S.cfg.assTec = false; await salvar(); toast('Assinatura salva.'); render(); };
  $('#bk').onclick = async () => {
    toast('Preparando a cópia…');
    const fotos = {};
    for (const o of S.os) for (const f of (o.fotos || [])) { const d = await FOTO.get(f.id).catch(() => null); if (d) fotos[f.id] = d; }
    const blob = new Blob([JSON.stringify({ ...S, fotos })], { type: 'application/json' }), nome = `bulk-ink-gestao-copia-${hoje()}.json`;
    const file = new File([blob], nome, { type: 'application/json' });
    let ok = false;
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: nome }); ok = true; } catch (e) { if (e.name === 'AbortError') return; } }
    if (!ok) abrirArquivo(blob, nome, true);
    S.backup = agora(); await salvar(); toast('Cópia de segurança feita.'); render();
  };
  $('#rs').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!d || !Array.isArray(d.os) || !d.cfg) throw new Error('arquivo');
      if (!confirm(`Restaurar a cópia com ${d.os.length} OS, ${(d.vendas || []).length} vendas e ${(d.recibos || []).length} recibos? Os dados atuais deste aparelho serão trocados por ela.`)) return;
      const fotos = d.fotos || {}; delete d.fotos;
      for (const [id, dataUrl] of Object.entries(fotos)) await FOTO.set(id, dataUrl);
      S = Object.assign(PADRAO(), d); await salvar(); toast('Cópia restaurada.'); ir('#inicio');
    } catch (err) { toast('Esse arquivo não é uma cópia do app.'); }
  };
  $('#btZerar').onclick = async () => {
    if (!S.backup || Date.now() - new Date(S.backup) > 3600e3) { if (confirm('Antes de apagar, salve uma cópia de segurança (por garantia). Salvar agora?')) return $('#bk').click(); }
    const t = prompt('Isso apaga as OS, vendas, recibos e todo o resto deste aparelho e não tem volta.\n\nPara confirmar, escreva ZERAR:');
    if (t === null) return; if (t.trim().toUpperCase() !== 'ZERAR') return toast('Não apaguei nada. Precisa escrever ZERAR.');
    zerarLocal(agora()); await salvar(true); toast('Pronto. O app começou do zero: a próxima OS é a 0001.', 6000); ir('#inicio');
  };
  if (sub === 'backup' || sub === 'fs') setTimeout(() => $('#' + sub).scrollIntoView({ behavior: 'smooth' }), 50);
  ligarPerfis();
};

const ICO = {
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .3-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.2-1.6-1.2-3s.8-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.6 2.1 1.1 1 2.1 1.3 2.4 1.4.3.2.5.1.6-.1l.9-1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/></svg>'
};



// ===== Colocar o app na tela inicial =====
let instPrompt = null;
const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ua = navigator.userAgent || '';
const plat = /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|TikTok/i.test(ua) ? 'inapp'
  : /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios'
  : /Android/i.test(ua) ? 'android' : 'desktop';
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); instPrompt = e; });
window.addEventListener('appinstalled', () => { instPrompt = null; toast('Pronto! O ícone do app está na tela inicial.'); render(); });
async function instalar() {
  if (instPrompt) { instPrompt.prompt(); try { await instPrompt.userChoice; } catch (e) {} instPrompt = null; return; }
  $$('#inst .os-steps').forEach(d => d.classList.toggle('on', d.dataset.os === plat));
  const d = $('#inst'); if (d.showModal) d.showModal(); else d.setAttribute('open', '');
}
const cartaoInstalar = () => instalado() ? '' : `<div class="inst-card"><img src="app-icon-192.png" alt=""><div><b>Colocar na tela inicial</b><span>Deixe o ícone do app no celular ou no tablet.</span></div><button class="btn" type="button" data-instalar>Instalar</button></div>`;
document.addEventListener('click', e => {
  if (e.target.closest('[data-instalar]')) instalar();
  if (e.target.id === 'instOk') { const d = $('#inst'); d.close ? d.close() : d.removeAttribute('open'); }
});

// ===== Senha do app (PIN) =====
const hashPin = async pin => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('bie-gestao:' + pin)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };
let travado = false, saiuEm = 0;
function travar() {
  if (!S.cfg.pinHash || travado) return;
  travado = true;
  const el = document.createElement('div'); el.id = 'lock';
  el.innerHTML = `<div class="lock-box"><img src="logo-icone.svg" alt="" width="64" height="64"><h2>App de Manutenção</h2><p class="muted">Digite a sua senha</p>
    <form id="lockf"><input id="pin" type="password" inputmode="numeric" autocomplete="current-password" aria-label="Senha" maxlength="12" required><button class="btn big" type="submit">Entrar</button></form>
    <p id="lockmsg" class="muted" style="color:#d64545;min-height:1.4em"></p><button type="button" class="linkbtn" id="esqueci">Esqueci a senha</button></div>`;
  document.body.appendChild(el); document.body.classList.add('locked');
  const pin = $('#pin'); setTimeout(() => pin.focus(), 50);
  $('#lockf').onsubmit = async e => {
    e.preventDefault();
    if (await hashPin(pin.value) === S.cfg.pinHash) { el.remove(); document.body.classList.remove('locked'); travado = false; }
    else { $('#lockmsg').textContent = 'Senha errada. Tente de novo.'; pin.value = ''; pin.focus(); }
  };
  $('#esqueci').onclick = async () => {
    const t = window.prompt('Sem a senha, o único jeito é APAGAR TODOS OS DADOS deste aparelho (depois você restaura a cópia de segurança). Para apagar, escreva APAGAR:');
    if (t && t.trim().toUpperCase() === 'APAGAR') { S = PADRAO(); await salvar(); location.reload(); }
  };
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saiuEm = Date.now();
  else if (saiuEm && Date.now() - saiuEm > 5 * 60000) travar();
});


// ===== Sistema Geral: envia e recebe dados da Planilha Google (Apps Script) =====
const URL_PLANILHA = 'https://script.google.com/macros/s/AKfycbxkdiBdvGYBJPFfPcs-ojC8v8WOLGeQd_jnEYeOGjwrmDJn9mH4H-ke5bvFYYtxXv0z9g/exec';
const ESTOQUE_CATS = ['Impressora nova', 'Impressora seminova', 'Tinta', 'Peça'];
const hashTxt = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return String(h); };
const hashRec = r => { const { atualizado, ...resto } = r; return hashTxt(JSON.stringify(resto)); };
function marcarApagado(tipo, id) { (S.apagados = S.apagados || []).push({ tipo, id, quando: agora() }); delete (S.syncH || {})[id]; }
const servTxt = o => P.servicos(o).map(x => x.servico).join('; ');
const linhaVisita = v => { const c = v.cliente || {}, o = osDaVis(v); return { id: v.id, data: v.data, hora: v.hora, tipo: TIPOS_VIS[v.tipo]?.c || v.tipo, status: ST_VIS[v.status]?.[0] || v.status, cliente: c.nome, telefone: c.tel, endereco: c.endereco, os_num: o ? o.num : '', obs: v.obs, atualizado: v.atualizado, json: v }; };
const linhaOS = o => { const c = o.cliente || {}, e = o.equip || {}, r = reciboDe(o); return { id: o.id, num: o.num, data: o.data, status: o.status, origem: o.origem, modo: o.modo, cliente: c.nome, telefone: c.tel, cpf_cnpj: c.doc, endereco: c.endereco, impressora: e.impressora, marca: e.marca, modelo: e.modelo, serie: e.serie, defeito: o.defeito, servicos: servTxt(o), deslocamento: o.deslocamento, pecas: o.pecas, total: P.totalOS(o), orcamento_enviado: o.orcData, aprovado_em: o.aprovadoEm, concluido_em: o.concluidoEm, recibo_num: r ? r.num : '', garantia_ate: garAte(r), atualizado: o.atualizado, json: o }; };
const linhaVenda = v => { const r = reciboDe(v); return { id: v.id, num: v.num, data: v.data, origem: v.origem, cliente: v.cliente?.nome, telefone: v.cliente?.tel, itens: v.itens.map(i => `${i.qtd}x ${i.desc || i.cat} (${i.cat})`).join('; '), total: totalVenda(v), pagamento: v.pagamento, recibo_num: r ? r.num : '', garantia_ate: garAte(r), atualizado: v.atualizado, json: v }; };
const linhaLocacao = l => { const j = { ...l }; if (j.contrato && j.contrato.assinatura && j.contrato.assinatura.length > 40000) j.contrato = { ...j.contrato, assinatura: null }; return { id: l.id, num: l.num, status: l.status || 'ativa', tipo_estabelecimento: l.tipoEst, cliente: l.nome, cpf_cnpj: l.doc, responsavel: l.resp, telefone: l.tel, email: l.email, endereco: l.endereco, impressoras: (l.impressoras || []).map(i => `${impTxt(i)}${i.serie ? ' (série ' + i.serie + ')' : ''}${i.patrimonio ? ' [' + i.patrimonio + ']' : ''}: ${brl(i.valor)}`).join('; '), qtd_impressoras: (l.impressoras || []).length, valor_mensal: totalLoc(l), inicio: l.inicio, prazo_meses: l.prazoMeses, vencimento_dia: l.vencDia, contrato_assinado: l.contrato?.assinadoEm ? 'sim' : 'não', atualizado: l.atualizado, json: j }; };
const linhaRecibo = r => { const j = { ...r }; if (j.assinatura && j.assinatura.length > 40000) j.assinatura = null; return { id: r.id, num: r.num, data: r.data, tipo: r.tipo, referente: r.ref, cliente: r.cliente?.nome, telefone: r.cliente?.tel, total: r.total, pagamento: r.pagamento, garantia_ate: garAte(r), assinado: r.assinatura ? 'sim' : 'não', atualizado: r.atualizado, json: j }; };
// Saídas de estoque geradas pelas vendas
const MARCAS = ['Epson', 'Canon', 'HP', 'Brother'];
const CORES_TINTA = ['Preto', 'Azul', 'Vermelho', 'Amarelo', 'Kit 4 cores', 'Outra'];
const COR_TEC = { Azul: 'ciano', Vermelho: 'magenta' };
const KIT4 = 'conic-gradient(#00a3e0 0 25%,#EC008C 0 50%,#f2c200 0 75%,#1f1f1f 0)';
const CORHEX = { Preto: '#1f1f1f', Azul: '#00a3e0', Vermelho: '#EC008C', Amarelo: '#f2c200', Preta: '#1f1f1f', Ciano: '#00a3e0', Magenta: '#EC008C', Amarela: '#f2c200', 'Kit 4 cores': KIT4 };
const TIPOS_PECA = ['Placa lógica', 'Placa fonte', 'Cabo USB', 'Cabo flat', 'Cabeça de impressão', 'Almofada', 'Correia', 'Motor', 'Sensor', 'Engrenagem', 'Mangueira', 'Rolo de papel', 'Bomba / limpeza', 'Scanner', 'Outra'];
const chaveItem = (cat, desc) => cat + '|' + String(desc || '').trim().toLowerCase();
const fichaItem = () => { const f = {}; (S.mov || []).forEach(m => { const k = chaveItem(m.categoria, m.descricao); const a = f[k] || (f[k] = {}); ['marca', 'modelo', 'cor', 'subcat'].forEach(c => { if (m[c] && !a[c]) a[c] = m[c]; }); }); return f; };
const movsDeVendas = () => { const fi = fichaItem(); return S.vendas.flatMap(v => v.itens.map((i, k) => { if (!ESTOQUE_CATS.includes(i.cat)) return null; const d = i.desc || i.cat, x = fi[chaveItem(i.cat, d)] || {}; return { id: `venda:${v.id}:${k}`, data: v.data, tipo: 'saida', categoria: i.cat, descricao: d, qtd: i.qtd, valor_unit: i.valor, origem: `Venda ${num(v.num)}`, obs: v.cliente?.nome || '', marca: x.marca || '', modelo: x.modelo || '', cor: x.cor || '', subcat: x.subcat || '' }; }).filter(Boolean)); };
function saldoEstoque() {
  const m = new Map();
  [...(S.mov || []), ...movsDeVendas()].forEach(x => {
    const k = x.categoria + '|' + String(x.descricao || '').trim().toLowerCase();
    const a = m.get(k) || { categoria: x.categoria, descricao: String(x.descricao || '').trim(), marca: '', modelo: '', cor: '', subcat: '', saldo: 0, entradas: 0, saidas: 0, ult: '' };
    ['marca', 'modelo', 'cor', 'subcat'].forEach(c => { if (x[c] && !a[c]) a[c] = x[c]; });
    const q = Number(x.qtd) || 0;
    if (x.tipo === 'entrada') { a.saldo += q; a.entradas += q; } else if (x.tipo === 'saida') { a.saldo -= q; a.saidas += q; } else if (x.tipo === 'ajuste') a.saldo += q;
    if ((x.data || '') > a.ult) a.ult = x.data; m.set(k, a);
  });
  return [...m.values()].map(a => { if (!a.marca) { const mm = MARCAS.find(b => a.descricao.toLowerCase().startsWith(b.toLowerCase() + ' ')); if (mm) a.marca = mm; } return a; }).sort((a, b) => a.categoria.localeCompare(b.categoria) || a.descricao.localeCompare(b.descricao));
}
let syncTimer = null, sincronizando = false;
const syncOn = () => !!(S.cfg.sync && S.cfg.sync.url && S.cfg.sync.chave);
function agendarSync() { if (!syncOn()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => sincronizar(), 3000); }
async function chamarScript(corpo) {
  const r = await fetch(S.cfg.sync.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ chave: S.cfg.sync.chave, ...corpo }), redirect: 'follow' });
  const j = await r.json();
  if (!j.ok) throw new Error(j.erro === 'chave' ? 'Chave errada' : (j.erro || 'erro'));
  if (j.versao && S.cfg.sync) S.cfg.sync.v = j.versao;
  return j.dados;
}
async function sincronizar(avisar) {
  if (!syncOn() || sincronizando) return false;
  if (!navigator.onLine) { if (avisar) toast('Sem internet. Envio quando a conexão voltar.'); return false; }
  sincronizando = true;
  try {
    S.syncH = S.syncH || {};
    const mudou = (lista) => lista.filter(r => { const h = hashRec(r); if (S.syncH[r.id] !== h) { r.atualizado = agora(); r._h = h; return true; } return false; });
    const os = mudou(S.os), vs = mudou(S.vendas), rs = mudou(S.recibos), ms = mudou(S.mov || []), ls = mudou(S.locacoes || []), vis = mudou(S.visitas || []);
    const limpa = r => { const { _h, ...x } = r; return x; };
    const corpo = { acao: 'sync', zerado: S.zeradoEm || '', OS: os.map(o => linhaOS(limpa(o))), Vendas: vs.map(v => linhaVenda(limpa(v))), Recibos: rs.map(r => linhaRecibo(limpa(r))), Locacoes: ls.map(l => linhaLocacao(limpa(l))), Visitas: vis.map(v => linhaVisita(limpa(v))),
      Estoque_Mov: [...ms.map(limpa), ...movsDeVendas()], Apagados: S.apagados || [], Metas: S.metasMudou ? S.metas : null, Avaliacoes: (S.avaliacoes || []).filter(a => a._env).map(({ _env, ...a }) => a), Pedidos: (S.pedidos || []).filter(p => p._mudou).map(p => ({ id: p.id, status: p.status, atendimento: p.atendimento || '' })) };
    const dados = await chamarScript(corpo);
    [...os, ...vs, ...rs, ...ms, ...ls, ...vis].forEach(r => { S.syncH[r.id] = r._h; delete r._h; });
    (S.avaliacoes || []).forEach(a => delete a._env);
    S.apagados = []; S.metasMudou = false; (S.pedidos || []).forEach(p => delete p._mudou);
    mesclar(dados);
    S.cfg.sync.ultimo = agora(); S.cfg.sync.erro = '';
    await salvar(true);
    const v = (location.hash.slice(1) || 'inicio').split('/')[0];
    if (['inicio', 'negocio', 'os', 'orcamentos', 'vendas', 'recibos', 'historico', 'locacoes', 'agenda'].includes(v) && !document.querySelector('#main input:focus')) render();
    if (avisar) toast('Dados enviados e atualizados.');
    enviarArquivos();
    return true;
  } catch (e) {
    [...S.os, ...S.vendas, ...S.recibos, ...(S.mov || []), ...(S.locacoes || []), ...(S.visitas || [])].forEach(r => delete r._h);
    S.cfg.sync.erro = String(e.message || e); await salvar(true);
    if (avisar) toast('Não consegui falar com a planilha: ' + S.cfg.sync.erro);
    return false;
  } finally { sincronizando = false; }
}
// Manda para o Drive as fotos e os PDFs de notas que ainda não foram (poucos por vez, para não travar).
let enviandoArq = false;
async function enviarArquivos() {
  if (!nuvemOn() || !navigator.onLine || enviandoArq) return;
  enviandoArq = true;
  try {
    if (!S.arqTodos) { // primeira vez: manda também o que já existia antes
      (S.os || []).forEach(o => (o.fotos || []).forEach(f => filaArq('foto', f.id)));
      (S.vendas || []).forEach(v => Object.values(v.testes || {}).forEach(t => (t.fotos || []).forEach(f => filaArq('foto', f.id))));
      todasNotas().forEach(x => { if (x.n.arquivo) filaArq('nf', x.n.id); });
      S.arqTodos = agora(); await salvar(true);
    }
    for (const x of (S.filaArq || []).slice(0, 10)) {
      if (x.del) await chamarScript({ acao: 'arquivo_del', nome: nomeNuvem(x.k, x.id) });
      else { const dados = await DB.get(x.k + ':' + x.id).catch(() => null); if (dados) await chamarScript({ acao: 'arquivo_put', nome: nomeNuvem(x.k, x.id), dados }); }
      S.filaArq = (S.filaArq || []).filter(y => y !== x); await salvar(true);
    }
  } catch (e) { /* tenta de novo na próxima atualização */ } finally { enviandoArq = false; }
  if ((S.filaArq || []).length && nuvemOn()) setTimeout(enviarArquivos, 5000);
}
// Com o app aberto, busca o que os outros aparelhos fizeram a cada 1 minuto.
setInterval(() => { if (!document.hidden && syncOn() && navigator.onLine && !travado && !document.querySelector('#main input:focus, #main textarea:focus, #main select:focus, .foto-full')) sincronizar(); }, 60000);

// ===== Perfis: administrador (vê tudo) e técnico (sem valores do mês, visão do negócio e notas) =====
const ehTec = () => S.cfg.perfil === 'tecnico';
const SO_ADM = ['negocio', 'notas', 'nota'];
function marcarPerfil() { const s = $('header.top h1 small'); if (s) s.textContent = ehTec() ? 'App de Manutenção · Técnico' : 'App de Manutenção'; }
// Link que liga outro aparelho à planilha (com a chave). perfil: 'admin' ou 'tecnico'
const linkLigar = perfil => `${location.origin}${location.pathname}#ligar/${encodeURIComponent(btoa(JSON.stringify({ u: S.cfg.sync.url, c: S.cfg.sync.chave, p: perfil, a: S.cfg.admHash || '' })))}`;
async function mandarLink(perfil) {
  if (!syncOn()) return toast('Ligue primeiro este aparelho à planilha.');
  if (perfil === 'tecnico' && !S.cfg.admHash) return toast('Crie antes a senha do administrador (logo abaixo).', 5000);
  const url = linkLigar(perfil), txt = perfil === 'tecnico' ? 'Abra este link no aparelho do técnico para ligar o App de Manutenção:' : 'Abra este link no seu outro aparelho para ligar o App de Manutenção:';
  if (navigator.share) { try { await navigator.share({ title: 'Ligar o App de Manutenção', text: txt, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Link copiado. Cole no WhatsApp e abra no outro aparelho.', 6000); } catch (e) { window.prompt('Copie o link:', url); }
}
telas.ligar = code => {
  let d = null; try { d = JSON.parse(atob(code)); } catch (e) {}
  history.replaceState(null, '', location.pathname + '#inicio');
  if (!d || !/^https:\/\/script\.google\.com\/.+\/exec$/.test(d.u || '') || !d.c) { toast('Link inválido.'); return telas.inicio(); }
  main().innerHTML = `<h2>Ligar este aparelho</h2><div class="card"><p style="margin-top:0">Este aparelho vai usar os mesmos dados dos outros (pela planilha), como <b>${d.p === 'tecnico' ? 'Técnico' : 'Administrador'}</b>.</p>
    ${d.p === 'tecnico' ? '<p class="muted">No modo técnico não aparecem a Visão do negócio, as notas fiscais e os valores de serviços e vendas do mês.</p>' : ''}
    ${S.os.length + S.vendas.length ? '<p class="muted">O que já está neste aparelho será juntado com o da planilha.</p>' : ''}
    <div class="btns"><button class="btn big ok" data-a="sim">Ligar agora</button><button class="btn sec" data-a="nao">Cancelar</button></div></div>`;
  main().onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'nao') return ir('#inicio');
    S.cfg.sync = { url: d.u, chave: d.c }; S.syncH = {}; S.cfg.perfil = d.p === 'tecnico' ? 'tecnico' : 'admin'; if (d.a) S.cfg.admHash = d.a;
    await salvar(true); marcarPerfil(); toast('Ligando com a planilha…', 6000);
    await sincronizar(true); ir('#inicio');
  };
};
// Ajustes no modo técnico: só o básico e o botão para voltar a ser administrador
function ajustesTec() {
  main().innerHTML = `<h2>Ajustes</h2>${cartaoInstalar() || ''}
    <div class="card"><h3>Modo técnico</h3><p class="muted" style="margin-top:-6px">Este aparelho não mostra a Visão do negócio, as notas fiscais e os valores de serviços e vendas do mês.</p>
      <form id="fadm"><label class="f">Senha do administrador<input name="s" type="password" inputmode="numeric" autocomplete="current-password"></label><button class="btn" style="margin-top:12px;width:100%" type="submit">Entrar como administrador</button></form></div>
    <div class="card"><h3>Planilha</h3><p class="muted" style="margin:0">${syncOn() ? (S.cfg.sync.erro ? `<span style="color:var(--bad)">Não consegui atualizar: ${esc(S.cfg.sync.erro)}</span>` : `✓ Ligado. Atualizado em ${S.cfg.sync.ultimo ? new Date(S.cfg.sync.ultimo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'ainda não'}.`) : 'Não ligado. Peça ao administrador o link para ligar.'}</p>
      ${syncOn() ? '<button class="btn sec" style="margin-top:10px;width:100%" id="atu">Atualizar agora</button>' : ''}</div>`;
  $('#fadm').onsubmit = async e => {
    e.preventDefault();
    if (await hashPin(e.target.s.value) !== S.cfg.admHash) { toast('Senha errada.'); e.target.s.value = ''; return; }
    S.cfg.perfil = 'admin'; await salvar(true); marcarPerfil(); toast('Modo administrador.'); ir('#ajustes');
  };
  if ($('#atu')) $('#atu').onclick = async () => { await sincronizar(true); ajustesTec(); };
}
// Cartão de perfis nos Ajustes do administrador
const cartaoPerfis = () => `<form class="card" id="fperf"><h3>Acesso de técnicos</h3><p class="muted" style="margin-top:-6px">No modo técnico, o aparelho mostra agenda, atendimentos, orçamentos, vendas e locações, mas não a Visão do negócio, as notas fiscais e os valores de serviços e vendas do mês. Para voltar a ver tudo, pede a senha do administrador.</p>
  <div class="grid g2"><label class="f">${S.cfg.admHash ? 'Nova senha do administrador' : 'Senha do administrador'} (4 a 12 números)<input name="a1" type="password" inputmode="numeric" autocomplete="new-password"></label><label class="f">Repita a senha<input name="a2" type="password" inputmode="numeric" autocomplete="new-password"></label></div>
  <p class="muted">${S.cfg.admHash ? '✓ Senha do administrador criada.' : 'Crie a senha antes de ligar um aparelho de técnico.'}</p>
  <div class="btns"><button class="btn" type="submit">${S.cfg.admHash ? 'Trocar senha' : 'Criar senha'}</button>${S.cfg.admHash ? '<button class="btn sec" type="button" id="virarTec">Pôr ESTE aparelho no modo técnico</button>' : ''}</div></form>`;
function ligarPerfis() {
  const f = $('#fperf'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const a = f.a1.value.trim();
    if (!/^\d{4,12}$/.test(a)) return toast('Use de 4 a 12 números.');
    if (a !== f.a2.value.trim()) return toast('As duas senhas estão diferentes.');
    S.cfg.admHash = await hashPin(a); await salvar(true); toast('Senha do administrador salva. Nos outros aparelhos, ligue de novo pelo link para levar a senha.', 6000); render();
  };
  if ($('#virarTec')) $('#virarTec').onclick = async () => { if (!confirm('Pôr este aparelho no modo técnico? Para voltar, vai pedir a senha do administrador.')) return; S.cfg.perfil = 'tecnico'; await salvar(true); marcarPerfil(); ir('#inicio'); };
  $$('[data-ligar]').forEach(b => b.onclick = () => mandarLink(b.dataset.ligar));
}
// Aviso no Início sobre a ligação com a planilha
function avisoSync() {
  if (!syncOn()) return `<div class="warn"><b>Este aparelho não está ligado à planilha.</b> O que você faz aqui não aparece nos outros aparelhos, e o dos outros não aparece aqui. ${ehTec() ? 'Peça ao administrador o link para ligar.' : '<a href="#ajustes/fs">Ligar agora →</a>'}</div>`;
  if (S.cfg.sync.erro) return `<div class="warn"><b>Não consegui atualizar com a planilha:</b> ${esc(S.cfg.sync.erro)}.${/chave/i.test(S.cfg.sync.erro) ? ' A chave deste aparelho está desatualizada.' : ''} ${ehTec() ? 'Peça ao administrador o link para ligar de novo.' : '<a href="#ajustes/fs">Ver em Ajustes →</a>'}</div>`;
  if (!ehTec() && (S.cfg.sync.v || 0) < 3 && S.cfg.sync.ultimo) return `<div class="warn">Para usar o <b>painel do cliente</b>${(S.cfg.sync.v || 0) < 2 ? ' e ver as <b>fotos e os PDFs das notas</b> nos outros aparelhos' : ''}, atualize o código da planilha (uma vez só). <a href="atualizar-planilha.html" target="_blank" rel="noopener">Passo a passo →</a></div>`;
  return '';
}
// ===== Começar do zero =====
// Apaga OS, orçamentos, vendas, recibos, estoque, locações, agenda, pedidos, avaliações, metas e fotos deste aparelho.
// Ficam: dados da empresa (CNPJ, endereço, Pix...), assinatura, garantias, senha e a ligação com a planilha (endereço e chave).
// A numeração de OS, vendas, recibos e contratos volta para o 1. "marco" = a partir de quando vale (o que nasceu antes é ignorado).
const nascido = r => { if (!r) return ''; if (r.criado) return String(r.criado); if (r.recebido) return String(r.recebido); const id = String(r.id || '').replace(/^venda:/, '').split(':')[0], t = parseInt(id.slice(0, -5), 36); return t > 1.6e12 && t < 4.1e12 ? new Date(t).toISOString() : ''; };
const antesDoZero = r => { if (!S.zeradoEm) return false; const n = nascido(r); return !!n && n < S.zeradoEm; };
function zerarLocal(marco) {
  const fotos = [...(S.os || []).flatMap(o => (o.fotos || []).map(f => f.id)), ...(S.vendas || []).flatMap(v => Object.values(v.testes || {}).flatMap(t => (t.fotos || []).map(f => f.id)))];
  const nfs = todasNotas().map(x => x.n.id);
  const novo = PADRAO();
  S = Object.assign(novo, { cfg: S.cfg, backup: S.backup, zeradoEm: marco || agora() });
  if (S.cfg.sync) { S.cfg.sync.ultimo = ''; S.cfg.sync.erro = ''; }
  fotos.forEach(id => FOTO.del(id, true).catch(() => {})); nfs.forEach(id => ARQNF.del(id, true).catch(() => {}));
  salvar(true); if (RAD.vid) pararRadar(); else barraRadar();
}
// Junta o que veio da planilha (outro aparelho) com o que está aqui. Vale o mais recente.
function mesclar(d) {
  if (!d) return;
  if (d.Zerado && d.Zerado > (S.zeradoEm || '')) { zerarLocal(d.Zerado); toast('A planilha foi zerada. Este aparelho também começou do zero.', 6000); }
  const apagados = new Set((d.Apagados || []).map(a => a.id));
  // A planilha é a referência: o que já foi enviado antes (tem marca em syncH) e não está mais lá foi apagado na planilha.
  const junta = (local, rem) => {
    const presente = Array.isArray(rem), remotos = rem || [];
    const mapa = new Map(local.map(x => [x.id, x])), naPlanilha = new Set(remotos.filter(Boolean).map(r => r.id));
    if (presente) local.forEach(x => { if (S.syncH[x.id] && !naPlanilha.has(x.id)) { mapa.delete(x.id); delete S.syncH[x.id]; } });
    remotos.forEach(r => {
      if (!r || !r.id || apagados.has(r.id) || antesDoZero(r)) return;
      const l = mapa.get(r.id);
      if (!l || String(r.atualizado || '') > String(l.atualizado || '')) {
        if (l && l.fotos) r.fotos = l.fotos;
        if (l && l.assinatura && !r.assinatura) r.assinatura = l.assinatura;
        mapa.set(r.id, r); S.syncH[r.id] = hashRec(r);
      }
    });
    return [...mapa.values()].filter(x => !apagados.has(x.id));
  };
  S.locacoes = junta(S.locacoes || [], d.Locacoes).map(l => { const loc0 = l.contrato && !l.contrato.assinatura && (S.locacoes || []).find(x => x.id === l.id && x.contrato?.assinatura); return loc0 ? { ...l, contrato: { ...l.contrato, assinatura: loc0.contrato.assinatura } } : l; });
  S.seq.locacao = Math.max(0, ...S.locacoes.map(l => Number(l.num) || 0));
  S.visitas = junta(S.visitas || [], d.Visitas); barraRadar();
  S.os = junta(S.os, d.OS);
  const vendasAntes = S.vendas.map(v => v.id); S.vendas = junta(S.vendas, d.Vendas);
  // Venda que saiu daqui: avisa a planilha para tirar também a saída de estoque dela
  vendasAntes.filter(id => !S.vendas.some(v => v.id === id)).forEach(id => (S.apagados = S.apagados || []).push({ tipo: 'venda', id, quando: agora() })); S.recibos = junta(S.recibos, d.Recibos);
  S.mov = junta(S.mov || [], d.Estoque_Mov && d.Estoque_Mov.filter(m => !String(m.id).startsWith('venda:') && !antesDoZero(m)).map(m => ({ ...m, qtd: Number(m.qtd) || 0, valor_unit: m.valor_unit === '' ? null : Number(m.valor_unit) })));
  S.pedidos = (d.Pedidos_Site || []).filter(p => !antesDoZero(p)).map(p => ({ ...p, _mudou: (S.pedidos || []).find(x => x.id === p.id && x._mudou) ? true : undefined }));
  if (d.Avaliacoes) { const rem = d.Avaliacoes.filter(a => !antesDoZero(a)).map(a => ({ ...a, nota: Number(a.nota) || 0 })), ids = new Set(rem.map(a => a.id)); S.avaliacoes = [...rem, ...(S.avaliacoes || []).filter(a => a._env && !ids.has(a.id))]; }
  if (!S.metasMudou && d.Metas && d.Metas.length && !(S.zeradoEm && S.zeradoEm > (d.Zerado || ''))) { const m = {}; d.Metas.forEach(x => { (m[x.mes] = m[x.mes] || {})[x.indicador] = Number(x.meta) || 0; }); S.metas = m; }
  // Numeração segue o que existe na planilha (ex.: se a planilha só tem a OS 0001, a próxima é a 0002).
  S.seq.os = Math.max(0, ...S.os.map(o => Number(o.num) || 0)); S.seq.venda = Math.max(0, ...S.vendas.map(v => Number(v.num) || 0)); S.seq.recibo = Math.max(0, ...S.recibos.map(r => Number(r.num) || 0));
}
window.addEventListener('online', () => agendarSync());
document.addEventListener('visibilitychange', () => { if (!document.hidden && syncOn()) agendarSync(); });


// Dica ao passar o dedo/mouse nos gráficos
(() => {
  const mostrar = (el, x, y) => { const t = $('#tip'); if (!t) return; t.textContent = el.dataset.tip; t.style.display = 'block'; const w = t.offsetWidth; t.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; t.style.top = Math.max(8, y - t.offsetHeight - 12) + 'px'; };
  const esconder = () => { const t = $('#tip'); if (t) t.style.display = 'none'; };
  document.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const el = e.target.closest('[data-tip]'); el ? mostrar(el, e.clientX, e.clientY) : esconder(); });
  document.addEventListener('pointerdown', e => { const el = e.target.closest('[data-tip]'); if (el && e.pointerType !== 'mouse') { mostrar(el, e.clientX, e.clientY); clearTimeout(window.__tipT); window.__tipT = setTimeout(esconder, 2500); } else if (!el) esconder(); });
  window.addEventListener('scroll', esconder, { passive: true });
})();

// ===== Agenda de visitas, avisos no WhatsApp e radar do técnico =====
// Visita = ida até o cliente (manutenção no local, buscar ou entregar a impressora) ou o cliente vindo buscar.
// Os avisos abrem o WhatsApp com a mensagem pronta; você só aperta enviar.
const TIPOS_VIS = {
  manutencao: { n: 'Manutenção no local', c: 'Manutenção', vai: true },
  coleta: { n: 'Buscar a impressora', c: 'Coleta', vai: true },
  entrega: { n: 'Entregar a impressora', c: 'Entrega', vai: true },
  retirada: { n: 'Cliente vem buscar', c: 'Retirada', vai: false }
};
const ST_VIS = { agendada: ['Agendada', 'aberta'], caminho: ['A caminho', 'orcamento'], chegou: ['No local', 'aprovada'], feita: ['Feita', 'concluida'], cancelada: ['Cancelada', 'recusada'] };
const tagVis = st => `<span class="tag t-${ST_VIS[st]?.[1] || 'aberta'}">${esc(ST_VIS[st]?.[0] || st)}</span>`;
const DSEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaSem = iso => { const [y, m, d] = iso.split('-').map(Number); return DSEM[new Date(y, m - 1, d).getDay()]; };
const diaVis = iso => { if (!iso) return 'sem data'; const h = hoje(); return iso === h ? 'hoje' : iso === somaDias(h, 1) ? 'amanhã' : `${diaSem(iso)}, ${dBR(iso).slice(0, 5)}`; };
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const quandoVis = v => `${diaVis(v.data)}${v.hora ? ' às ' + v.hora : ''}`;
const empresa = () => S.cfg.nome || 'Bulk Ink Express';
const tecNome = () => primeiro(S.cfg.responsavel || P.TEC_NOME) || 'O técnico';
const osDaVis = v => v.osId ? S.os.find(x => x.id === v.osId) : null;
const equipVis = v => { const o = osDaVis(v); return (o ? P.equipTxt(o.equip) : v.equip) || ''; };
const visitas = () => S.visitas || (S.visitas = []);
const ordemVis = (a, b) => (a.data || '9').localeCompare(b.data || '9') || (a.hora || '99').localeCompare(b.hora || '99');

const MSG_VIS = {
  agendado: v => {
    const n = primeiro(v.cliente?.nome), q = `*${quandoVis(v)}*`, end = v.cliente?.endereco, eq = equipVis(v), imp = eq ? `impressora ${eq}` : 'impressora';
    return {
      manutencao: `Olá, ${n}! Sua visita de manutenção com a ${empresa()} está agendada para ${q}${end ? `, no endereço: ${end}` : ''}.\n\nNo dia, avisamos por aqui quando o técnico sair, com um link para acompanhar a chegada no mapa. Se precisar mudar o horário, é só responder esta mensagem.`,
      coleta: `Olá, ${n}! Combinado: vamos buscar a sua ${imp} ${q}${end ? `, no endereço: ${end}` : ''}.\n\nNo dia, avisamos por aqui quando o técnico sair, com um link para acompanhar no mapa. Se precisar mudar o horário, é só responder.`,
      entrega: `Olá, ${n}! Boa notícia: sua ${imp} está pronta e testada. ✅\n\nVamos entregar ${q}${end ? `, no endereço: ${end}` : ''}. No dia, mandamos por aqui o link para acompanhar o técnico no mapa. Se precisar mudar o horário, é só responder.`,
      retirada: `Olá, ${n}! Boa notícia: sua ${imp} está pronta e testada. ✅\n\nPode retirar ${q} na ${empresa()}${S.cfg.endereco ? `: ${S.cfg.endereco}` : ''}. Se esse horário não der, responda aqui que a gente combina outro.`
    }[v.tipo];
  },
  lembrete: v => {
    const n = primeiro(v.cliente?.nome);
    return v.tipo === 'retirada'
      ? `Olá, ${n}! Lembrete: sua impressora está pronta para retirar *${quandoVis(v)}* na ${empresa()}${S.cfg.endereco ? `: ${S.cfg.endereco}` : ''}. Até já!`
      : `Olá, ${n}! Lembrete da ${empresa()}: ${{ manutencao: 'a visita de manutenção', coleta: 'a coleta da sua impressora', entrega: 'a entrega da sua impressora' }[v.tipo]} está marcada para *${quandoVis(v)}*. Vai ter alguém no local? Se precisar mudar, é só responder.`;
  },
  caminho: (v, link) => `Olá, ${primeiro(v.cliente?.nome)}! ${tecNome()}, da ${empresa()}, *saiu agora* e está a caminho${v.cliente?.endereco ? ` de ${v.cliente.endereco}` : ''} para ${{ manutencao: 'a manutenção', coleta: 'buscar a impressora', entrega: 'entregar a impressora' }[v.tipo] || 'o atendimento'}.${link ? `\n\nAcompanhe a chegada em tempo real no mapa:\n${link}` : ''}`,
  chegou: v => `Olá, ${primeiro(v.cliente?.nome)}! ${tecNome()}, da ${empresa()}, chegou ao local. 👋`
};
const AVISOS = {
  agendado: v => v.tipo === 'retirada' ? 'Avisar que está pronta' : v.tipo === 'entrega' ? 'Avisar que está pronta e marcar entrega' : 'Confirmar o agendamento',
  lembrete: () => 'Lembrete do dia',
  chegou: () => 'Avisar que chegou'
};
function avisar(v, qual, link) {
  const c = v.cliente || {};
  if (digitos(c.tel).length < 10) { toast('Falta o WhatsApp do cliente nesta visita.'); return false; }
  window.open(waLink(c.tel, MSG_VIS[qual](v, link)), '_blank', 'noopener');
  (v.avisos = v.avisos || {})[qual] = agora();
  (v.hist = v.hist || []).push({ q: agora(), t: `Aviso no WhatsApp: ${qual === 'caminho' ? 'técnico a caminho' : (AVISOS[qual] ? AVISOS[qual](v) : qual).toLowerCase()}` });
  salvar();
  return true;
}

// ----- Radar: o celular do técnico manda a posição a cada 20 s e o cliente acompanha no mapa -----
// A posição passa pelo ntfy.sh (serviço gratuito e de código aberto), num canal com código secreto e único por visita.
// Não depende da planilha. Só quem tem o link vê.
const RADAR_SRV = 'https://ntfy.sh/';
const RAD = { watch: null, timer: null, wake: null, vid: null, pos: null, ult: 0, ok: 0, erro: '' };
const novoToken = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const distM = (a, b) => { const r = x => x * Math.PI / 180, dLa = r(b.latitude - a.latitude), dLo = r(b.longitude - a.longitude); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(dLo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); };
const telEmp = () => (digitos(S.cfg.tel).length <= 11 ? '55' : '') + digitos(S.cfg.tel);
// Código do App da Web da planilha (o que vem entre /s/ e /exec). Vai no link para o mapa do cliente ler também pela planilha.
const idScript = () => { const m = /\/macros\/s\/([\w-]{20,120})\/exec$/.exec((S.cfg.sync && S.cfg.sync.url) || ''); return syncOn() && m ? m[1] : ''; };
function linkRastreio(v) {
  if (!v.rastreio) return '';
  const u = new URL('rastreio.html', location.href.split('#')[0]);
  u.searchParams.set('t', v.rastreio); if (digitos(S.cfg.tel)) u.searchParams.set('w', telEmp());
  if (idScript()) u.searchParams.set('s', idScript());
  return u.toString();
}
// Manda a posição por dois caminhos ao mesmo tempo: ntfy.sh e a planilha. Basta um funcionar para o cliente ver no mapa.
async function publicarPos(v, extra) {
  const corpo = { tec: tecNome(), cli: primeiro(v.cliente?.nome), tipo: TIPOS_VIS[v.tipo].c, hora: v.hora || '', emp: empresa(), tel: telEmp(), q: Date.now(), ...extra };
  const envios = [fetch(RADAR_SRV + 'bie-' + v.rastreio, { method: 'POST', body: JSON.stringify(corpo) }).then(r => { if (!r.ok) throw new Error(r.status === 429 ? 'Muitos envios seguidos, tentando de novo…' : 'Falha ao enviar a posição (' + r.status + ')'); })];
  if (syncOn()) envios.push(chamarScript({ acao: 'posicao', token: v.rastreio, lat: corpo.lat, lng: corpo.lng, prec: corpo.prec, fim: corpo.fim ? 1 : 0, tecnico: corpo.tec, cliente: corpo.cli, tipo: corpo.tipo, hora: corpo.hora, empresa: corpo.emp, tel: corpo.tel }));
  const res = await Promise.allSettled(envios);
  RAD.vias = { ntfy: res[0].status === 'fulfilled', planilha: res[1] ? res[1].status === 'fulfilled' : null };
  if (!res.some(x => x.status === 'fulfilled')) throw res[0].reason;
}
async function manterTela() { try { if ('wakeLock' in navigator && !document.hidden) RAD.wake = await navigator.wakeLock.request('screen'); } catch (e) { RAD.wake = null; } }
async function mandarPos(forca) {
  const v = visitas().find(x => x.id === RAD.vid);
  if (!v || !RAD.pos || !navigator.onLine) return barraRadar();
  // Economiza envios (o serviço gratuito tem limite diário): manda quando andou 40 m (no máx. a cada 25 s) ou a cada 90 s parado.
  const dt = Date.now() - RAD.ult, an = RAD.env ? distM(RAD.env, RAD.pos) : 1e9;
  if (RAD.ult && !(dt >= 25000 && an >= 40) && dt < 90000) return barraRadar();
  RAD.ult = Date.now(); RAD.env = { latitude: RAD.pos.latitude, longitude: RAD.pos.longitude };
  try { await publicarPos(v, { lat: Math.round(RAD.pos.latitude * 1e6) / 1e6, lng: Math.round(RAD.pos.longitude * 1e6) / 1e6, prec: Math.round(RAD.pos.accuracy || 0) }); RAD.ok = Date.now(); RAD.erro = ''; }
  catch (e) { RAD.erro = navigator.onLine ? String(e.message || e) : 'Sem internet no momento.'; }
  barraRadar();
}
function ligarRadar(v) {
  if (!('geolocation' in navigator)) { toast('Este aparelho não informa a localização.'); return false; }
  pararRadar();
  RAD.vid = v.id; RAD.pos = null; RAD.ult = 0; RAD.ok = 0; RAD.erro = ''; RAD.env = null;
  RAD.watch = navigator.geolocation.watchPosition(p => { RAD.pos = p.coords; RAD.posT = p.timestamp; if (RAD.erro && /permissão/.test(RAD.erro)) RAD.erro = ''; mandarPos(); }, err => {
    RAD.erro = err.code === 1 ? 'Sem permissão de localização. Libere a localização para este app nas configurações do navegador.' : 'Procurando o GPS…'; barraRadar();
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  RAD.timer = setInterval(() => mandarPos(), 15000);
  manterTela(); posRapida();
  // Avisa o mapa do cliente na hora que sai (mesmo antes do GPS pegar)
  publicarPos(v, {}).then(() => { RAD.ok = RAD.ok || Date.now(); barraRadar(); }).catch(e => { RAD.erro = 'Não consegui avisar o mapa do cliente: ' + (e.message || e) + '. Confira a internet.'; barraRadar(); });
  barraRadar();
  return true;
}
// Pega uma posição na hora (rede/Wi-Fi primeiro, depois GPS), sem esperar o GPS "esquentar".
// Também acorda a localização quando o app volta da tela do WhatsApp.
function posRapida() {
  if (!RAD.vid || !('geolocation' in navigator)) return;
  const ok = p => { if (!RAD.vid) return; if (!RAD.pos || (p.coords.accuracy || 9e9) <= (RAD.pos.accuracy || 9e9) * 1.5 || p.timestamp - (RAD.posT || 0) > 20000) { RAD.pos = p.coords; RAD.posT = p.timestamp; } mandarPos(); };
  const erro = err => { if (err.code === 1) { RAD.erro = 'Sem permissão de localização. Libere a localização para este app nas configurações do navegador.'; barraRadar(); } };
  navigator.geolocation.getCurrentPosition(ok, erro, { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 });
  navigator.geolocation.getCurrentPosition(ok, erro, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
}
function pararRadar() {
  if (RAD.watch !== null) navigator.geolocation.clearWatch(RAD.watch);
  clearInterval(RAD.timer); RAD.watch = RAD.timer = null;
  if (RAD.wake) { RAD.wake.release().catch(() => {}); RAD.wake = null; }
  RAD.vid = null; barraRadar();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && RAD.vid) { manterTela(); RAD.ult = 0; posRapida(); mandarPos(); } });
function barraRadar() {
  let el = $('#radarBar');
  const v = RAD.vid && visitas().find(x => x.id === RAD.vid);
  const parada = !v && visitas().find(x => x.status === 'caminho' && x.rastreio && Date.now() - new Date(x.saiu || 0) < 6 * 3600e3);
  if (!v && !parada) { if (el) el.remove(); document.body.classList.remove('radar-on'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'radarBar'; document.body.appendChild(el); }
  document.body.classList.add('radar-on');
  if (parada) {
    el.className = 'parado';
    el.innerHTML = `<div><b>Radar parado</b><span>Visita de ${esc(primeiro(parada.cliente?.nome))}: o cliente não vê mais você no mapa.</span></div><button class="btn" data-radar="retomar" data-v="${parada.id}">Retomar</button>`;
  } else {
    const seg = RAD.ok ? Math.round((Date.now() - RAD.ok) / 1000) : null;
    el.className = RAD.erro && !RAD.ok ? 'parado' : '';
    el.innerHTML = `<div><b><i class="pulso"></i>Radar ligado · ${esc(primeiro(v.cliente?.nome))}</b><span>${RAD.erro ? esc(RAD.erro) : !RAD.pos || seg === null ? 'Pegando a localização do GPS…' : `Posição enviada há ${seg < 5 ? 'instantes' : seg + ' s'}.`} Deixe o app aberto na tela até chegar.</span></div><button class="btn" data-radar="cheguei" data-v="${v.id}">Cheguei</button>`;
  }
  el.onclick = e => {
    const b = e.target.closest('[data-radar]'); if (!b) return;
    const x = visitas().find(y => y.id === b.dataset.v); if (!x) return;
    if (b.dataset.radar === 'retomar') { ligarRadar(x); toast('Radar ligado de novo.'); }
    else marcarChegou(x);
  };
}
setInterval(() => { if (RAD.vid) barraRadar(); }, 5000);
// Desliga o radar desta visita (neste aparelho) e avisa o mapa do cliente que acabou.
function encerrarRadar(v) {
  if (RAD.vid === v.id) pararRadar();
  if (v.rastreio && v.status !== 'agendada') publicarPos(v, { fim: 1 }).catch(() => {});
}
async function marcarChegou(v) {
  encerrarRadar(v);
  v.status = 'chegou'; v.chegou = agora(); (v.hist = v.hist || []).push({ q: agora(), t: 'Técnico chegou ao local · radar desligado' });
  await salvar(); barraRadar(); toast('Radar desligado. O cliente vê "chegou" no mapa.');
  ir('#visita/' + v.id);
}

// ----- Telas -----
const itemVis = v => `<a class="item" href="#visita/${v.id}"><div class="m"><b>${esc(v.hora || '--:--')} · ${esc(v.cliente?.nome || 'Sem nome')}</b><span>${esc(TIPOS_VIS[v.tipo]?.n || '')}${v.cliente?.endereco ? ' · ' + esc(v.cliente.endereco) : ''}</span>${tagVis(v.status)}</div><div class="r" style="font-size:13px">${esc(diaVis(v.data))}</div></a>`;
const visHoje = () => visitas().filter(v => v.data === hoje() && ['agendada', 'caminho', 'chegou'].includes(v.status)).sort(ordemVis);

telas.agenda = () => {
  let f = 'proximas';
  const h = hoje();
  const filtros = {
    proximas: ['Próximas', v => ['agendada', 'caminho', 'chegou'].includes(v.status) && (v.data || '') >= h],
    atrasadas: ['Ficaram para trás', v => ['agendada', 'caminho', 'chegou'].includes(v.status) && (v.data || '') < h],
    feitas: ['Feitas', v => v.status === 'feita'],
    canceladas: ['Canceladas', v => v.status === 'cancelada']
  };
  main().innerHTML = `<h2>Agenda de visitas</h2>
    <div class="btns" style="margin-bottom:12px"><button class="btn big" data-go="#visita/nova">+ Agendar visita</button></div>
    <div class="chips">${Object.entries(filtros).map(([k, [n]]) => `<button data-f="${k}" aria-pressed="${k === f}">${n}</button>`).join('')}</div><div id="lst"></div>`;
  const draw = () => {
    const arr = visitas().filter(filtros[f][1]).sort(ordemVis);
    if (f === 'feitas' || f === 'canceladas') arr.reverse();
    if (!arr.length) { $('#lst').innerHTML = `<p class="empty">${f === 'proximas' ? 'Nenhuma visita marcada. Toque em "Agendar visita", ou agende pela OS ou pelo pedido do site.' : 'Nada por aqui.'}</p>`; return; }
    const grupos = new Map(); arr.forEach(v => { const k = v.data || ''; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(v); });
    $('#lst').innerHTML = [...grupos].map(([d, vs]) => `<h3 style="margin:16px 0 8px">${esc(cap(diaVis(d)))}${d && !['hoje', 'amanhã'].includes(diaVis(d)) ? '' : d ? ` <span class="muted" style="font-weight:500;text-transform:none">${dBR(d)}</span>` : ''}</h3><div class="list">${vs.map(itemVis).join('')}</div>`).join('');
  };
  $('.chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; f = b.dataset.f; $$('.chips button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); };
  $$('[data-go]').forEach(b => b.onclick = () => ir(b.dataset.go));
  draw();
};

// #visita/nova (com window.__visita para vir preenchida) ou #visita/<id>/editar
telas.visita_form = id => {
  const pre = id === 'nova' ? window.__visita : null; window.__visita = null;
  const nova = id === 'nova';
  const v = nova ? Object.assign({ tipo: 'manutencao', data: hoje(), hora: '', cliente: {}, obs: '' }, pre || {}) : visitas().find(x => x.id === id);
  if (!v) return ir('#agenda');
  const os = osDaVis(v);
  main().innerHTML = `<h2>${nova ? 'Agendar visita' : 'Editar visita'}</h2>
  <form id="fv" autocomplete="off">
    <div class="card"><h3>O que vai ser</h3><div class="tog">${Object.entries(TIPOS_VIS).map(([k, t]) => `<label><input type="radio" name="tipo" value="${k}" ${v.tipo === k ? 'checked' : ''}>${esc(t.n)}</label>`).join('')}</div>
      ${os ? `<p class="muted" style="margin-bottom:0">Ligada à <a href="#os/${os.id}">OS ${num(os.num)}</a> · ${esc(equipTxt(os.equip))}</p>` : ''}${v.pedidoId ? '<p class="muted" style="margin-bottom:0">Veio de um pedido do site.</p>' : ''}${v.sugestao ? `<p class="muted" style="margin-bottom:0">O cliente pediu: <b>${esc(v.sugestao)}</b></p>` : ''}</div>
    <div class="card"><h3>Dia e hora</h3><div class="g2m">
      <label class="f">Dia *<input type="date" name="data" required value="${esc(v.data)}"></label>
      <label class="f">Hora *<input type="time" name="hora" required step="900" value="${esc(v.hora)}"></label></div></div>
    <div class="card"><h3>Cliente</h3>${clienteCampos(v.cliente)}
      ${os ? '' : `<label class="f" style="margin-top:12px">Impressora (opcional)<input name="equip" placeholder="Ex.: Epson L3250" value="${esc(v.equip)}"></label>`}
      <label class="f" style="margin-top:12px">Observação (opcional, só para você)<textarea name="obs" placeholder="Ex.: portão azul, falar com a Dona Ana">${esc(v.obs)}</textarea></label></div>
    <div class="btns"><button class="btn big ok" type="submit">${nova ? 'Agendar' : 'Salvar'}</button><button class="btn sec" type="button" data-volta>Cancelar</button></div>
  </form>`;
  const form = $('#fv'); ligarCliente(form);
  $('[data-volta]').onclick = () => history.back();
  form.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const d = { tipo: fd.get('tipo'), data: fd.get('data'), hora: fd.get('hora'), cliente: lerCliente(form), obs: String(fd.get('obs') || '').trim() };
    if (!os) d.equip = String(fd.get('equip') || '').trim();
    if (!d.cliente.nome) return toast('Falta o nome do cliente.');
    let alvo;
    if (nova) {
      alvo = { id: uid(), status: 'agendada', criado: agora(), osId: v.osId || '', pedidoId: v.pedidoId || '', avisos: {}, hist: [{ q: agora(), t: `${TIPOS_VIS[d.tipo].n} agendada para ${dBR(d.data)} às ${d.hora}` }], ...d };
      visitas().push(alvo);
      if (alvo.osId) { const o = osDaVis(alvo); if (o) (o.hist = o.hist || []).push({ q: agora(), t: `${TIPOS_VIS[d.tipo].n} agendada: ${dBR(d.data)} às ${d.hora}` }); }
      if (alvo.pedidoId) { const p = (S.pedidos || []).find(x => x.id === alvo.pedidoId); if (p && p.status === 'novo') { p.status = 'agendado'; p._mudou = true; } }
    } else {
      const mudouHora = v.data !== d.data || v.hora !== d.hora;
      Object.assign(v, d); alvo = v;
      if (mudouHora) { (v.hist = v.hist || []).push({ q: agora(), t: `Remarcada para ${dBR(d.data)} às ${d.hora}` }); if (v.avisos) delete v.avisos.agendado; }
    }
    await salvar();
    ir('#visita/' + alvo.id + '/ok');
  };
};

telas.visita_det = (id, ok) => {
  const v = visitas().find(x => x.id === id); if (!v) return ir('#agenda');
  if (ok) history.replaceState(null, '', '#visita/' + v.id);
  const t = TIPOS_VIS[v.tipo] || TIPOS_VIS.manutencao, c = v.cliente || {}, os = osDaVis(v), av = v.avisos || {}, radarAqui = RAD.vid === v.id;
  const quando = q => q ? `<small class="muted"> · enviado ${new Date(q).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small>` : '';
  const ativa = ['agendada', 'caminho', 'chegou'].includes(v.status);
  const link = linkRastreio(v);
  let passo = '';
  if (v.status === 'agendada') {
    passo = `<h3>${t.vai ? 'Na hora de sair' : 'Quando o cliente chegar'}</h3>` + (t.vai
      ? `<p class="muted" style="margin-top:-6px">Toque ao sair. O app liga o radar e depois você manda o link para o cliente acompanhar no mapa.</p><button class="btn big" data-a="sair">🚗 Estou saindo agora</button>`
      : `<p class="muted" style="margin-top:-6px">Entregue a impressora e faça o recibo na OS.</p><button class="btn big ok" data-a="feita">✓ Cliente retirou</button>`);
  } else if (v.status === 'caminho') {
    passo = `<h3>A caminho</h3>${radarAqui ? `<p class="muted" style="margin-top:-6px">Radar ligado. Agora mande o link para ${esc(primeiro(c.nome))}. Depois volte para este app e deixe a tela aberta.</p>` : link ? '<div class="warn">O radar está parado neste aparelho. Toque em "Ligar o radar de novo" para o cliente voltar a ver você.</div>' : ''}
      <div class="btns"><button class="btn wa big" data-a="aviso-caminho">${ICO.wa}${av.caminho ? 'Mandar o aviso de novo' : 'Avisar: técnico a caminho'}</button>${link && !radarAqui ? '<button class="btn sec" data-a="radar">Ligar o radar de novo</button>' : ''}</div>
      <p class="muted" style="font-size:13px"><b>Importante:</b> com o app fechado ou a tela apagada, o celular para de mandar a posição.</p>
      ${link ? `<p class="muted" style="font-size:13px;word-break:break-all">Link do mapa: <a href="${esc(link)}" target="_blank" rel="noopener">abrir</a></p>` : '<p class="muted" style="font-size:13px">Dica: na conversa do WhatsApp, toque no clipe > Localização > Localização em tempo real, para o cliente ver você chegando.</p>'}
      <button class="btn big ok" data-a="cheguei" style="margin-top:10px;width:100%">📍 Cheguei</button>`;
  } else if (v.status === 'chegou') {
    passo = `<h3>No local</h3><p class="muted" style="margin-top:-6px">Chegou ${new Date(v.chegou).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}. O radar foi desligado.</p>
      <div class="btns"><button class="btn big ok" data-a="feita">✓ Visita feita</button>${os ? `<button class="btn sec" data-go="#os/${os.id}">Abrir a OS</button>` : v.tipo !== 'entrega' ? '<button class="btn sec" data-a="nova-os">Abrir OS (checklist)</button>' : ''}</div>`;
  } else if (v.status === 'feita') {
    passo = `<h3>Visita feita</h3><p class="muted" style="margin:0">${v.feita ? 'Em ' + new Date(v.feita).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '.' : ''}</p>${os ? `<div class="btns" style="margin-top:10px"><button class="btn sec" data-go="#os/${os.id}">Abrir a OS</button></div>` : ''}`;
    const rAv = avalAlvo(v), aAv = avalDe(rAv), pedida = rAv.avalPedida;
    passo += `<h3 style="margin-top:16px">Avaliação do cliente</h3>${aAv ? `<p style="margin:0"><span class="stars">${estrelas(aAv.nota)}</span> <b>${aAv.nota} de 5</b>${aAv.comentario ? ` · "${esc(aAv.comentario)}"` : ''}</p>` : `<p class="muted" style="margin-top:-6px">${pedida ? `Pedido enviado em ${dBR(pedida)}.` : 'Mande o link para o cliente dar uma nota de 1 a 5 estrelas.'}</p><button class="btn wa" data-a="aval">${ICO.wa}${pedida ? 'Pedir de novo' : 'Pedir avaliação'}</button>`}`;
  } else passo = `<h3>Visita cancelada</h3><button class="btn sec" data-a="reativar">Reativar</button>`;
  main().innerHTML = `<h2>${esc(t.n)} ${tagVis(v.status)}</h2>
    ${ok ? `<div class="done"><b>✓ Visita agendada!</b>Agora avise ${esc(primeiro(c.nome))} no WhatsApp:</div>` : ''}
    <div class="card"><div class="hero"><span>Quando</span><b style="font-size:26px">${esc(cap(quandoVis(v)))}</b><span>${dBR(v.data)}</span></div></div>
    ${ativa ? `<div class="card"><h3>Avisos para o cliente</h3><p class="muted" style="margin-top:-6px">Abre o WhatsApp com a mensagem pronta. Você só aperta enviar.</p>
      <div style="display:grid;gap:8px">
        <div><button class="btn wa" style="width:100%" data-a="aviso-agendado">${ICO.wa}${esc(AVISOS.agendado(v))}</button>${quando(av.agendado)}</div>
        <div><button class="btn ${v.data === hoje() || v.data === somaDias(hoje(), 1) ? 'wa' : 'sec'}" style="width:100%" data-a="aviso-lembrete">${ICO.wa}Lembrete (${esc(diaVis(v.data))})</button>${quando(av.lembrete)}</div>
        ${v.status === 'chegou' ? `<div><button class="btn sec" style="width:100%" data-a="aviso-chegou">${ICO.wa}Avisar que chegou</button>${quando(av.chegou)}</div>` : ''}
      </div></div>` : ''}
    <div class="card">${passo}</div>
    <div class="card"><h3>Cliente</h3>
      <div class="row"><span>Nome</span><span>${esc(c.nome)}</span></div>
      ${c.tel ? `<div class="row"><span>WhatsApp</span><span><a href="${esc(waLink(c.tel, `Olá, ${primeiro(c.nome)}! Aqui é da ${empresa()}.`))}" target="_blank" rel="noopener">${esc(c.tel)}</a></span></div>` : '<div class="warn">Falta o WhatsApp do cliente. Toque em Editar para colocar.</div>'}
      ${c.endereco ? `<div class="row"><span>Endereço</span><span><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.endereco + ', ' + (S.cfg.cidade || 'São Luís - MA'))}" target="_blank" rel="noopener">${esc(c.endereco)} ↗</a></span></div>` : ''}
      ${equipVis(v) ? `<div class="row"><span>Impressora</span><span>${esc(equipVis(v))}</span></div>` : ''}
      ${os ? `<div class="row"><span>OS</span><span><a href="#os/${os.id}">nº ${num(os.num)}</a></span></div>` : ''}
      ${v.obs ? `<div class="row"><span>Observação</span><span>${esc(v.obs)}</span></div>` : ''}
    </div>
    <div class="card"><h3>Histórico</h3>${(v.hist || []).slice().reverse().map(h => `<div class="row"><span>${new Date(h.q).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><span>${esc(h.t)}</span></div>`).join('')}</div>
    <div class="btns"><button class="btn sec" data-go="#visita/${v.id}/editar">Editar ou remarcar</button>${ativa ? '<button class="btn bad" data-a="cancelar">Cancelar visita</button>' : ''}<button class="btn bad" data-a="del">Excluir</button></div>`;
  const reg = async (txt, patch) => { Object.assign(v, patch); (v.hist = v.hist || []).push({ q: agora(), t: txt }); await salvar(); render(); };
  const acoes = {
    'aviso-agendado': () => avisar(v, 'agendado') && render(),
    'aviso-lembrete': () => avisar(v, 'lembrete') && render(),
    'aviso-chegou': () => avisar(v, 'chegou') && render(),
    'aviso-caminho': () => avisar(v, 'caminho', linkRastreio(v)) && render(),
    sair: async () => {
      v.rastreio = novoToken(); ligarRadar(v);
      await reg('Saiu para a visita · radar ligado', { status: 'caminho', saiu: agora() });
    },
    radar: () => { ligarRadar(v); render(); },
    aval: async () => { const r = avalAlvo(v); if (digitos(c.tel).length < 10) return toast('Falta o WhatsApp do cliente nesta visita.'); window.open(waLink(c.tel, msgAval(r)), '_blank', 'noopener'); if (r === v || !r.num) v.avalPedida = v.avalPedida || hoje(); else r.avalPedida = r.avalPedida || hoje(); (v.hist = v.hist || []).push({ q: agora(), t: 'Pedido de avaliação enviado' }); await salvar(); render(); },
    cheguei: () => marcarChegou(v),
    feita: async () => { encerrarRadar(v); await reg(v.tipo === 'retirada' ? 'Cliente retirou a impressora' : 'Visita feita', { status: 'feita', feita: agora() }); },
    cancelar: async () => { if (!confirm('Cancelar esta visita?')) return; encerrarRadar(v); await reg('Visita cancelada', { status: 'cancelada' }); },
    reativar: () => reg('Visita reativada', { status: 'agendada' }),
    'nova-os': () => { window.__prefill = { origem: v.pedidoId ? 'Site' : ORIGENS[0], modo: 'visita', pedidoId: v.pedidoId || undefined, visitaId: v.id, cliente: { ...c }, defeito: v.defeito || '' }; ir('#atendimento/novo'); },
    del: async () => { if (!confirm('Excluir esta visita? Isso não tem volta.')) return; encerrarRadar(v); S.visitas = visitas().filter(x => x !== v); marcarApagado('visita', v.id); await salvar(); barraRadar(); toast('Visita excluída.'); ir('#agenda'); }
  };
  main().onclick = ev => { const b = ev.target.closest('[data-a],[data-go]'); if (!b) return; if (b.dataset.go) return ir(b.dataset.go); const fn = acoes[b.dataset.a]; if (fn) fn(); };
};
// Pedido de avaliação em qualquer serviço (OS de bancada ou no local, venda): usa o recibo, se houver; senão, a própria OS/venda.
const alvoAvalDe = (dono, ref) => reciboDe(dono) || { id: dono.id, cliente: dono.cliente, ref, avalPedida: dono.avalPedida };
const cartaoPedirAval = (dono, ref) => { const r = alvoAvalDe(dono, ref), a = avalDe(r); return `<div class="card"><h3>Avaliação do cliente</h3>${a ? `<p style="margin:0"><span class="stars">${estrelas(a.nota)}</span> <b>${a.nota} de 5</b>${a.comentario ? ` · "${esc(a.comentario)}"` : ''}</p>` : `<p class="muted" style="margin-top:-6px">${r.avalPedida ? `Pedido enviado em ${dBR(r.avalPedida)}.` : 'Mande o link para o cliente dar uma nota de 1 a 5 estrelas.'}</p><button class="btn wa" data-a="pedir-aval">${ICO.wa}${r.avalPedida ? 'Pedir de novo' : 'Pedir avaliação'}</button>`}</div>`; };
async function pedirAval(dono, ref) {
  const r = alvoAvalDe(dono, ref), c = dono.cliente || {};
  if (digitos(c.tel).length < 10) return toast('Falta o WhatsApp do cliente.');
  window.open(waLink(c.tel, msgAval(r)), '_blank', 'noopener');
  if (r.num) r.avalPedida = r.avalPedida || hoje(); else dono.avalPedida = dono.avalPedida || hoje();
  (dono.hist = dono.hist || []).push({ q: agora(), t: 'Pedido de avaliação enviado' });
  await salvar(); render();
}
// ----- Painel do cliente: página onde ele acompanha a própria manutenção (acompanhar.html) -----
// A página lê a planilha pelo código secreto da OS (o.acomp). Muda sozinha com a OS e as visitas; aqui você detalha a etapa e deixa um recado.
const ETAPAS = {
  aberta: [['recebida', 'Recebida'], ['diagnostico', 'Em diagnóstico']],
  aprovada: [['servico', 'Em manutenção'], ['peca', 'Aguardando peça'], ['testes', 'Em testes'], ['pronta', 'Pronta']]
};
const etapaDe = o => { const l = ETAPAS[o.status]; return !l ? '' : l.some(e => e[0] === o.etapa?.k) ? o.etapa.k : l[0][0]; };
const painelOn = () => !!idScript() && (S.cfg.sync.v || 0) >= 3;
function linkPainel(o) {
  if (!o.acomp || !idScript()) return '';
  const u = new URL('acompanhar.html', location.href.split('#')[0]);
  u.searchParams.set('t', o.acomp); u.searchParams.set('s', idScript()); if (digitos(S.cfg.tel)) u.searchParams.set('w', telEmp());
  return u.toString();
}
const msgPainel = o => { const rot = (ETAPAS[o.status] || []).find(e => e[0] === etapaDe(o)); return `Olá, ${primeiro(o.cliente?.nome)}! Acompanhe por aqui a manutenção da sua impressora ${P.equipTxt(o.equip)} (OS nº ${num(o.num)}) com a ${empresa()}:\n${linkPainel(o)}\n\n${rot ? `Situação agora: *${rot[1]}*.${o.recado ? ' ' + o.recado : ''}\n\n` : o.recado ? o.recado + '\n\n' : ''}A página se atualiza sozinha. É só abrir o mesmo link quando quiser ver.`; };
const cartaoPainel = o => {
  const cab = '<div class="card" id="painel-cli"><h3>Painel do cliente</h3>';
  if (!painelOn()) return `${cab}<p class="muted" style="margin:-6px 0 0">O cliente acompanha a manutenção por um link no celular dele. ${!syncOn() ? 'Para usar, ligue este aparelho à planilha em Ajustes.' : 'Para usar, atualize o código da planilha (uma vez só). <a href="atualizar-planilha.html" target="_blank" rel="noopener">Passo a passo →</a>'}</p></div>`;
  const ets = ETAPAS[o.status], at = etapaDe(o), link = linkPainel(o);
  return `${cab}<p class="muted" style="margin-top:-6px">${o.acompEnviado ? `Link enviado em ${new Date(o.acompEnviado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. ` : ''}O cliente vê a situação, as visitas marcadas e o seu recado. Não aparecem valores, endereço nem o histórico interno.</p>
    ${ets ? `<div class="tog etapas" style="margin-bottom:12px">${ets.map(([k, r]) => `<label style="flex-basis:140px"><input type="radio" name="etapa" value="${k}" ${k === at ? 'checked' : ''}>${r}</label>`).join('')}</div>` : ''}
    <label class="f">Recado para o cliente (opcional)<textarea id="recado" maxlength="300" placeholder="Ex.: a peça chega na quinta-feira">${esc(o.recado)}</textarea></label>
    <div class="btns" style="margin-top:12px"><button class="btn sec" data-a="painel-salvar">Salvar no painel</button><button class="btn wa" data-a="painel-wa">${ICO.wa}Salvar e mandar o link</button></div>
    ${link ? `<p style="margin:12px 0 0;font-size:14px"><a href="${esc(link)}" target="_blank" rel="noopener">Ver como o cliente vê ↗</a></p>` : ''}</div>`;
};
async function salvarPainel(o, mandar) {
  if (mandar && digitos(o.cliente?.tel).length < 10) return toast('Falta o WhatsApp do cliente. Toque em Editar OS para colocar.');
  const et = $('#painel-cli input[name=etapa]:checked'), rec = $('#recado').value.trim(), hist = o.hist = o.hist || [];
  if (et && et.value !== etapaDe(o)) { o.etapa = { k: et.value, em: agora() }; hist.push({ q: agora(), t: 'Painel do cliente: ' + ETAPAS[o.status].find(e => e[0] === et.value)[1] }); }
  if (rec !== (o.recado || '')) { o.recado = rec; hist.push({ q: agora(), t: rec ? 'Recado no painel: ' + rec : 'Recado do painel apagado' }); }
  if (!o.acomp) o.acomp = novoToken();
  if (mandar) { o.acompEnviado = agora(); hist.push({ q: agora(), t: 'Link do painel enviado no WhatsApp' }); }
  // Manda para a planilha antes de abrir o WhatsApp: com o app em segundo plano o celular pode segurar o envio.
  const envio = sincronizar();
  if (mandar) window.open(waLink(o.cliente.tel, msgPainel(o)), '_blank', 'noopener');
  await salvar(); render();
  if (!mandar) toast(await envio ? 'Painel do cliente atualizado.' : 'Salvo. O painel atualiza quando a planilha responder.');
}
// Avaliação depois da visita: usa o recibo da OS, se já existir; senão, a própria visita.
const avalAlvo = v => { const o = osDaVis(v), r = o && reciboDe(o); return r || { id: v.id, cliente: v.cliente, ref: TIPOS_VIS[v.tipo].n + (equipVis(v) ? ' · ' + equipVis(v) : ''), avalPedida: v.avalPedida }; };
// Abre o formulário de visita já preenchido (a partir da OS ou do pedido do site)
function agendarDe(dados) { window.__visita = dados; ir('#visita/nova'); }
const visDaOS = o => visitas().filter(v => v.osId === o.id).sort(ordemVis);
const cartaoVisitasOS = o => {
  if (o.status === 'recusada') return '';
  const vs = visDaOS(o), ativas = vs.filter(v => ['agendada', 'caminho', 'chegou'].includes(v.status));
  const pronta = o.status === 'aprovada' && o.modo !== 'visita';
  return `<div class="card"><h3>Visitas e avisos</h3>${vs.length ? `<div class="list" style="margin-bottom:10px">${vs.map(itemVis).join('')}</div>` : `<p class="muted" style="margin-top:-6px">${pronta ? 'Quando a impressora ficar pronta, marque a retirada ou a entrega: o cliente recebe o aviso no WhatsApp.' : 'Marque dia e hora para ir ao cliente: manutenção no local, buscar ou entregar a impressora.'}</p>`}
    <div class="btns">${pronta && !ativas.some(v => ['entrega', 'retirada'].includes(v.tipo)) ? `<button class="btn ok" data-vis="retirada">Ficou pronta: cliente vem buscar</button><button class="btn" data-vis="entrega">Ficou pronta: entregar</button>` : ''}
    <button class="btn sec" data-vis="${o.modo === 'visita' ? 'manutencao' : 'coleta'}">+ Agendar visita</button></div></div>`;
};

// ===== Notas fiscais: controle do que foi emitido (Emissor Nacional) e enviado ao cliente =====
// A nota fica guardada dentro da OS, da venda ou do contrato (assim vai junto para a planilha). O PDF da nota fica só no aparelho.
const TIPOS_NF = ['NFS-e (serviço)', 'NF-e (produto)'];
const URL_EMISSOR = 'https://www.nfse.gov.br/EmissorNacional';
const ARQNF = { get: id => pegaArq('nf', id), set: async (id, d) => { await DB.set('nf:' + id, d); filaArq('nf', id); }, del: async (id, soAqui) => { await apagaChave('nf:' + id); if (!soAqui) filaArq('nf', id, true); } };
const lerArquivo = file => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => erro(r.error); r.readAsDataURL(file); });
const blobDe = async dataUrl => (await fetch(dataUrl)).blob();
const donoNF = (tp, id) => tp === 'os' ? S.os.find(x => x.id === id) : tp === 'venda' ? S.vendas.find(x => x.id === id) : tp === 'locacao' ? (S.locacoes || []).find(x => x.id === id) : null;
const refNF = (tp, d) => !d ? '' : tp === 'os' ? `OS nº ${num(d.num)}` : tp === 'venda' ? `Venda nº ${num(d.num)}` : `Contrato ${num(d.num)}`;
const linkNF = (tp, d) => tp === 'os' ? '#os/' + d.id : tp === 'venda' ? '#venda/' + d.id : '#locacao/' + d.id;
const cliNF = (tp, d) => !d ? {} : tp === 'locacao' ? { nome: d.nome, doc: d.doc, email: d.email, tel: d.tel } : { ...(d.cliente || {}) };
const valorNF = (tp, d) => { if (!d) return 0; const r = tp !== 'locacao' && reciboDe(d); return r ? Number(r.total) || 0 : tp === 'os' ? P.totalOS(d) : tp === 'venda' ? totalVenda(d) : totalLoc(d); };
const todasNotas = () => [['os', S.os], ['venda', S.vendas], ['locacao', S.locacoes || []]].flatMap(([tp, arr]) => arr.flatMap(d => (d.notas || []).map(n => ({ n, tp, d }))));
const ehPJ = c => digitos(c && c.doc).length === 14;
const notaOk = n => n.status !== 'cancelada';
const tipoNFc = n => String(n.tipo || '').split(' ')[0];
const enviadaNF = n => (n.envios || []).length ? n.envios[n.envios.length - 1] : null;
// O que falta emitir: serviço concluído ou venda para CNPJ sem nota, e mensalidade do mês de contrato com CNPJ
function faltaNota(mes) {
  const r = [];
  S.os.filter(o => o.status === 'concluida' && ehPJ(o.cliente) && !(o.notas || []).some(notaOk)).forEach(o => r.push({ tp: 'os', d: o }));
  S.vendas.filter(v => ehPJ(v.cliente) && !(v.notas || []).some(notaOk)).forEach(v => r.push({ tp: 'venda', d: v }));
  locAtivas().filter(l => ehPJ({ doc: l.doc }) && (l.inicio || '').slice(0, 7) <= mes && !(l.notas || []).some(n => notaOk(n) && n.mes === mes)).forEach(l => r.push({ tp: 'locacao', d: l, mes }));
  return r;
}
const itemNota = ({ n, tp, d }) => { const e = enviadaNF(n), c = n.tomador || cliNF(tp, d);
  return `<a class="item" href="#nota/${n.id}"><div class="m"><b>${esc(tipoNFc(n))} nº ${esc(n.numero)} · ${esc(c.nome || '')}</b><span>${dBR(n.data)} · ${esc(refNF(tp, d))}${n.mes ? ' · ' + esc(nomeMes(n.mes)) : ''}</span>${n.status === 'cancelada' ? '<span class="tag t-recusada">Cancelada</span>' : e ? `<span class="tag t-concluida">Enviada ${dBR(e.q.slice(0, 10))}</span>` : '<span class="tag t-orcamento">Não enviada</span>'}</div><div class="r">${brl(n.valor)}</div></a>`; };
// Cartão "Nota fiscal" na OS, na venda e no contrato
const cartaoNF = (tp, d) => {
  if (ehTec()) return '';
  const ns = d.notas || [], pj = ehPJ(cliNF(tp, d));
  return `<div class="card"><h3>Nota fiscal</h3>
    ${ns.length ? `<div class="list">${ns.map(n => itemNota({ n, tp, d })).join('')}</div>` : `<p class="muted" style="margin-top:-6px">${pj ? '<b>Cliente com CNPJ:</b> emita a nota no Emissor Nacional e registre aqui o número e o envio.' : 'Cliente pessoa física: o recibo basta. Se ele pedir nota, registre aqui.'}</p>`}
    <div class="btns" style="margin-top:10px"><button class="btn ${pj && !ns.some(notaOk) ? 'ok' : 'sec'}" data-go="#nota/nova/${tp}/${d.id}">+ Registrar nota fiscal</button>${pj && !ns.length ? `<a class="btn sec" href="${URL_EMISSOR}" target="_blank" rel="noopener">Abrir Emissor Nacional ↗</a>` : ''}</div></div>`;
};
const msgNF = (n, tp, d) => { const c = n.tomador || cliNF(tp, d); return `Olá, ${primeiro(c.nome)}! Segue a nota fiscal (${tipoNFc(n)} nº ${n.numero}) da ${S.cfg.nome || 'Bulk Ink Express'}, referente a ${refNF(tp, d)}${n.mes ? ` (mensalidade de ${nomeMes(n.mes)})` : ''}, no valor de ${brl(n.valor)}.\n\nObrigado pela confiança!`; };

telas.notas = () => {
  const mes = hoje().slice(0, 7), falta = faltaNota(mes);
  const todas = todasNotas().sort((a, b) => (b.n.data || '').localeCompare(a.n.data || '') || (Number(b.n.numero) || 0) - (Number(a.n.numero) || 0));
  const doMes = todas.filter(x => (x.n.data || '').startsWith(mes) && notaOk(x.n)), naoEnv = todas.filter(x => notaOk(x.n) && !enviadaNF(x.n));
  let f = 'todas', q = '';
  main().innerHTML = `<h2>Notas fiscais</h2>
    <p class="muted" style="margin-top:-8px">Para empresa (CNPJ): emita a nota no Emissor Nacional e registre aqui o número, a data e o envio. Para pessoa física, o recibo basta.</p>
    <div class="btns"><a class="btn" href="${URL_EMISSOR}" target="_blank" rel="noopener">Abrir o Emissor Nacional ↗</a><button class="btn sec" data-go="#nota/nova">+ Registrar nota</button></div>
    <div class="kpis" style="margin-top:14px">
      <div class="kpi"><span>Emitidas em ${esc(nomeMes(mes))}</span><b>${doMes.length}</b><span>${brl(doMes.reduce((s, x) => s + (Number(x.n.valor) || 0), 0))}</span></div>
      <div class="kpi"><span>Falta emitir</span><b>${falta.length}</b><span>clientes com CNPJ</span></div>
      <div class="kpi"><span>Falta enviar</span><b>${naoEnv.length}</b><span>ao cliente</span></div>
    </div>
    ${falta.length ? `<div class="card"><h3>Falta emitir (${falta.length})</h3>${falta.map(x => `<div class="item" style="cursor:default;margin-bottom:8px"><div class="m"><b>${esc(refNF(x.tp, x.d))} · ${esc(cliNF(x.tp, x.d).nome || '')}</b><span>${x.mes ? 'Mensalidade de ' + esc(nomeMes(x.mes)) : dBR(x.d.concluidoEm || x.d.data)} · ${brl(valorNF(x.tp, x.d))}</span></div><button class="btn ok" style="min-height:40px;padding:8px 12px;flex:none" data-go="#nota/nova/${x.tp}/${x.d.id}${x.mes ? '/' + x.mes : ''}">Registrar</button></div>`).join('')}</div>` : ''}
    <label class="f" style="margin:12px 0"><input id="q" type="search" placeholder="Buscar por número, cliente ou CNPJ"></label>
    <div class="chips" id="chNF"><button data-f="todas" aria-pressed="true">Todas</button><button data-f="nenv" aria-pressed="false">Não enviadas</button><button data-f="mes" aria-pressed="false">Deste mês</button><button data-f="canc" aria-pressed="false">Canceladas</button></div>
    <div class="list" id="lst"></div>`;
  const filtros = { todas: x => notaOk(x.n), nenv: x => notaOk(x.n) && !enviadaNF(x.n), mes: x => (x.n.data || '').startsWith(mes), canc: x => !notaOk(x.n) };
  const draw = () => {
    const ql = q.toLowerCase(), qd = digitos(q);
    const arr = todas.filter(filtros[f]).filter(x => { if (!q) return true; const s = JSON.stringify([x.n.numero, x.n.tomador, refNF(x.tp, x.d)]).toLowerCase(); return s.includes(ql) || (qd.length >= 3 && digitos(s).includes(qd)); });
    $('#lst').innerHTML = arr.length ? arr.map(itemNota).join('') : `<p class="empty">${todas.length ? 'Nada por aqui.' : 'Nenhuma nota registrada ainda.'}</p>`;
  };
  $('#chNF').onclick = e => { const b = e.target.closest('button'); if (!b) return; f = b.dataset.f; $$('#chNF button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); };
  $('#q').oninput = e => { q = e.target.value.trim(); draw(); };
  main().onclick = e => { const b = e.target.closest('[data-go]'); if (b) ir(b.dataset.go); };
  draw();
};

// #nota/nova[/tp/id[/mes]] · #nota/<id> · #nota/<id>/editar
telas.nota = (a, b, c, d) => {
  if (a === 'nova') return formNota(null, b, c, d);
  const x = todasNotas().find(y => y.n.id === a); if (!x) return ir('#notas');
  if (b === 'editar') return formNota(x);
  const { n, tp } = x, dono = x.d, cli = n.tomador || cliNF(tp, dono), env = n.envios || [];
  const nomeA = () => `Nota-${slug(n.numero) || 'sn'}-${slug(cli.nome) || 'cliente'}${/^data:image\/png/.test(arq || '') ? '.png' : /^data:image/.test(arq || '') ? '.jpg' : '.pdf'}`;
  main().innerHTML = `<h2>${esc(tipoNFc(n))} nº ${esc(n.numero)} ${n.status === 'cancelada' ? '<span class="tag t-recusada">Cancelada</span>' : env.length ? '<span class="tag t-concluida">Enviada</span>' : '<span class="tag t-orcamento">Não enviada</span>'}</h2>
    <div class="card">
      <div class="row"><span>Referente a</span><span><a href="${linkNF(tp, dono)}">${esc(refNF(tp, dono))}</a>${n.mes ? ' · ' + esc(nomeMes(n.mes)) : ''}</span></div>
      <div class="row"><span>Cliente</span><span>${esc(cli.nome || '-')}</span></div><div class="row"><span>CPF/CNPJ</span><span>${esc(cli.doc || '-')}</span></div>
      ${cli.email ? `<div class="row"><span>E-mail</span><span>${esc(cli.email)}</span></div>` : ''}
      <div class="row"><span>Tipo</span><span>${esc(n.tipo)}</span></div><div class="row"><span>Data de emissão</span><span>${dBR(n.data)}</span></div>
      ${n.codigo ? `<div class="row"><span>Código / chave</span><span style="word-break:break-all">${esc(n.codigo)}</span></div>` : ''}${n.obs ? `<div class="row"><span>Observação</span><span>${esc(n.obs)}</span></div>` : ''}
      <div class="tot" style="margin-top:10px"><span>Valor</span><span>${brl(n.valor)}</span></div></div>
    ${n.status !== 'cancelada' ? `<div class="card"><h3>Enviar ao cliente</h3><div id="arqNF"><p class="muted">Procurando o PDF da nota…</p></div>
      ${env.length ? `<div style="margin-top:10px">${env.map(e => `<div class="row"><span>${new Date(e.q).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><span>${e.via === 'wa' ? 'WhatsApp' : e.via === 'email' ? 'E-mail' : 'Enviada por fora'}</span></div>`).join('')}</div>` : ''}
      <button class="btn sec" style="margin-top:10px;width:100%" data-a="fora">Já enviei por fora (marcar como enviada)</button></div>` : ''}
    <div class="btns"><button class="btn sec" data-go="#nota/${n.id}/editar">Editar</button>${n.status === 'cancelada' ? '<button class="btn sec" data-a="reativar">Desfazer cancelamento</button>' : '<button class="btn sec" data-a="cancelar">Nota foi cancelada</button>'}<button class="btn bad" data-a="del">Excluir registro</button></div>`;
  let arq = null;
  (async () => {
    const box = $('#arqNF'); if (!box) return;
    arq = await ARQNF.get(n.id).catch(() => null);
    box.innerHTML = arq ? `<div class="btns"><button class="btn wa" data-a="wa">${ICO.wa}Enviar por WhatsApp</button><button class="btn mail" data-a="email">${ICO.mail}Enviar por e-mail</button></div><button class="btn sec" style="margin-top:10px;width:100%" data-a="ver">${ICO.doc}Ver a nota</button>`
      : `<p class="muted" style="margin:0">${n.arquivo ? 'Não consegui baixar o PDF desta nota agora (ele foi anexado em outro aparelho). Tente com internet.' : 'Anexe o PDF da nota (baixado do Emissor Nacional) para enviar pelo app.'} <a href="#nota/${n.id}/editar">Anexar PDF →</a></p>`;
  })();
  main().onclick = async ev => {
    const bt = ev.target.closest('[data-a],[data-go]'); if (!bt) return; if (bt.dataset.go) return ir(bt.dataset.go);
    const ac = bt.dataset.a;
    const marca = async via => { (n.envios = n.envios || []).push({ q: agora(), via }); await salvar(); render(); };
    if (ac === 'ver' && arq) abrirArquivo(await blobDe(arq), nomeA());
    if ((ac === 'wa' || ac === 'email') && arq) { if (await enviar(ac, await blobDe(arq), nomeA(), cli, msgNF(n, tp, dono))) await marca(ac); }
    if (ac === 'fora') await marca('fora');
    if (ac === 'cancelar' && confirm('Marcar esta nota como cancelada?')) { n.status = 'cancelada'; await salvar(); render(); }
    if (ac === 'reativar') { n.status = 'emitida'; await salvar(); render(); }
    if (ac === 'del' && confirm('Excluir este registro de nota? A nota em si continua no Emissor Nacional.')) { dono.notas = (dono.notas || []).filter(y => y !== n); ARQNF.del(n.id); await salvar(); ir(linkNF(tp, dono)); }
  };
};

function formNota(x, tp0, id0, mes0) {
  const nova = !x, n = x ? x.n : { tipo: TIPOS_NF[0], data: hoje() };
  let tp = x ? x.tp : tp0, dono = x ? x.d : donoNF(tp0, id0);
  const ops = [
    ...porData(S.os.filter(o => o.status !== 'recusada')).slice(0, 60).map(o => ['os', o]),
    ...porData(S.vendas).slice(0, 60).map(v => ['venda', v]),
    ...(S.locacoes || []).filter(l => l.status !== 'encerrada' || (dono && l.id === dono.id)).map(l => ['locacao', l])
  ];
  const optTxt = (t, d) => `${refNF(t, d)} · ${cliNF(t, d).nome || ''} · ${brl(valorNF(t, d))}`;
  const ini = nova && dono ? { tomador: cliNF(tp, dono), valor: valorNF(tp, dono), mes: tp === 'locacao' ? (mes0 || hoje().slice(0, 7)) : '' } : {};
  const t = n.tomador || ini.tomador || {};
  main().innerHTML = `<h2>${nova ? 'Registrar nota fiscal' : 'Editar nota ' + esc(n.numero)}</h2>
    <p class="muted" style="margin-top:-8px">Emita a nota no <a href="${URL_EMISSOR}" target="_blank" rel="noopener">Emissor Nacional</a> e copie aqui o número. Baixe o PDF da nota e anexe para enviar ao cliente pelo app.</p>
    <form id="fn" autocomplete="off">
      <div class="card"><label class="f">Referente a<select name="ref"><option value="">Escolha a OS, a venda ou o contrato</option>
        ${[['os', 'Ordens de serviço'], ['venda', 'Vendas'], ['locacao', 'Locação e planos']].map(([k, r]) => { const it = ops.filter(o => o[0] === k); return it.length ? `<optgroup label="${r}">${it.map(([t2, d]) => `<option value="${t2}:${d.id}" ${dono && dono.id === d.id ? 'selected' : ''}>${esc(optTxt(t2, d))}</option>`).join('')}</optgroup>` : ''; }).join('')}
      </select></label>
      <div class="grid g2" style="margin-top:12px">
        <label class="f">Tipo de nota<select name="tipo">${TIPOS_NF.map(y => `<option ${y === n.tipo ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
        <label class="f">Número da nota *<input name="numero" inputmode="numeric" required value="${esc(n.numero)}"></label>
        <label class="f">Data de emissão<input type="date" name="data" value="${esc(n.data || hoje())}"></label>
        <label class="f">Valor (R$)<input name="valor" class="money" inputmode="decimal" value="${esc(mIn(n.valor ?? ini.valor))}"></label>
        <label class="f" id="mesBox">Mês da mensalidade<input type="month" name="mes" value="${esc(n.mes || ini.mes || '')}"></label>
      </div></div>
      <div class="card"><h3>Cliente da nota (tomador)</h3><div class="grid g2">
        <label class="f">Nome ou razão social<input name="t_nome" value="${esc(t.nome)}"></label>
        <label class="f">CPF ou CNPJ<input name="t_doc" inputmode="numeric" value="${esc(t.doc)}"></label>
        <label class="f">E-mail<input name="t_email" type="email" inputmode="email" value="${esc(t.email)}"></label>
        <label class="f">WhatsApp<input name="t_tel" type="tel" inputmode="tel" value="${esc(t.tel)}"></label></div></div>
      <div class="card"><label class="f">Código de verificação ou chave de acesso (opcional)<input name="codigo" value="${esc(n.codigo)}"></label>
        <label class="f" style="margin-top:12px">PDF da nota ${n.arquivo ? `<small class="muted">(já anexado: ${esc(n.arquivo)}. Escolha outro só para trocar)</small>` : ''}<input name="arq" type="file" accept="application/pdf,image/*"></label>
        <label class="f" style="margin-top:12px">Observação<input name="obs" value="${esc(n.obs)}"></label></div>
      <div class="sticky-save"><button class="btn big" type="submit">${nova ? 'Salvar nota' : 'Salvar alterações'}</button></div>
    </form>`;
  const f = $('#fn'); moneyBlur(f); telMask(f.t_tel);
  const verMes = () => { $('#mesBox').style.display = f.ref.value.startsWith('locacao:') ? '' : 'none'; };
  verMes();
  f.ref.onchange = () => {
    verMes(); const [t2, id] = f.ref.value.split(':'), d = donoNF(t2, id); if (!d) return;
    const c = cliNF(t2, d); f.t_nome.value = c.nome || ''; f.t_doc.value = c.doc || ''; f.t_email.value = c.email || ''; f.t_tel.value = c.tel || '';
    f.valor.value = mIn(valorNF(t2, d)); if (t2 === 'locacao' && !f.mes.value) f.mes.value = hoje().slice(0, 7);
    if (t2 === 'venda' && f.tipo.value === TIPOS_NF[0] && !d.itens.some(i => i.cat === 'Serviço')) f.tipo.value = TIPOS_NF[1];
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const [t2, id] = f.ref.value.split(':'), d = donoNF(t2, id);
    if (!d) { toast('Escolha a que a nota se refere (OS, venda ou contrato).'); return; }
    const numero = f.numero.value.trim(); if (!numero) { toast('Coloque o número da nota.'); f.numero.focus(); return; }
    const dup = todasNotas().find(y => y.n !== n && notaOk(y.n) && String(y.n.numero) === numero && y.n.tipo === f.tipo.value);
    if (dup && !confirm(`Já existe a ${tipoNFc(dup.n)} nº ${numero} (${refNF(dup.tp, dup.d)}). Salvar mesmo assim?`)) return;
    const file = f.arq.files[0];
    if (file && file.size > 8e6) { toast('Arquivo grande demais (máx. 8 MB).'); return; }
    Object.assign(n, { tipo: f.tipo.value, numero, data: f.data.value || hoje(), valor: money(f.valor.value), mes: t2 === 'locacao' ? f.mes.value : '',
      tomador: { nome: f.t_nome.value.trim(), doc: f.t_doc.value.trim(), email: f.t_email.value.trim(), tel: f.t_tel.value.trim() }, codigo: f.codigo.value.trim(), obs: f.obs.value.trim() });
    if (nova) Object.assign(n, { id: uid(), status: 'emitida', envios: [], criado: agora() });
    if (file) { try { await ARQNF.set(n.id, await lerArquivo(file)); n.arquivo = file.name; } catch (er) { toast('Não consegui guardar o arquivo.'); } }
    if (x && x.d !== d) x.d.notas = (x.d.notas || []).filter(y => y !== n);
    d.notas = d.notas || []; if (!d.notas.includes(n)) d.notas.push(n);
    await salvar(); toast('Nota salva.'); ir('#nota/' + n.id);
  };
}

// ===== Checklist de teste: cabeça de impressão e impressora seminova vendidas =====
const CK_TESTE = {
  cabeca: ['Teste de jatos (nozzle check) completo, sem falhas', 'Preto: todos os jatos OK', 'Ciano (azul): todos os jatos OK', 'Magenta (vermelho): todos os jatos OK', 'Amarelo: todos os jatos OK',
    'Alinhamento do cabeçote OK', 'Página de teste sem listras nem manchas', 'Conector e cabo flat sem dano nem oxidação', 'Sem vazamento e sem ar na cabeça', 'Cabeça limpa e protegida para a entrega'],
  seminova: ['Liga e inicia sem erro (sem luzes piscando)', 'Teste de jatos (nozzle check) completo nas 4 cores', 'Impressão em preto sem listras', 'Impressão colorida sem listras nem manchas', 'Alinhamento OK',
    'Puxa o papel sem travar', 'Scanner e cópia funcionando', 'Wi-Fi ou USB conectando', 'Almofadas verificadas ou zeradas', 'Tanques e mangueiras sem vazamento nem ar', 'Limpeza interna e externa feita', 'Acompanha cabo de força e cabo USB']
};
const tipoTeste = i => !i ? '' : i.cat === 'Impressora seminova' ? 'seminova' : (i.cat === 'Peça' && /cabe[çc]a|cabe[çc]ote|print ?head/i.test(i.desc || '')) ? 'cabeca' : '';
const itensTeste = v => (v.itens || []).filter(i => i.uid && tipoTeste(i));
const testeDe = (v, i) => i && i.uid ? (v.testes || {})[i.uid] : null;
const extraTeste = (v, i) => { const t = testeDe(v, i); if (!t || !t.data) return ''; return t.codigo ? ` (cód. ${t.codigo}, testada)` : t.serie ? ` (série ${t.serie}, testada)` : ' (testada)'; };
const FOTO_T = { jatos: 'Teste de jatos (nozzle check)', impressao: 'Teste de impressão' };
const cartaoTestes = v => itensTeste(v).map(i => {
  const tp = tipoTeste(i), t = testeDe(v, i), tot = CK_TESTE[tp].length, ok = t ? (t.ok || []).length : 0, nf = t ? (t.fotos || []).length : 0, falta = tp === 'cabeca' ? !(t && t.codigo) : !(t && t.serie);
  return `<div class="card"><h3>${tp === 'cabeca' ? 'Checklist da cabeça de impressão' : 'Checklist da impressora seminova'}</h3><p class="muted" style="margin-top:-6px">${esc(i.desc || i.cat)}</p>
  ${t && t.data ? `<p>${ok === tot ? '<span class="tag t-concluida">Tudo OK</span>' : `<span class="tag t-orcamento">${ok} de ${tot} OK</span>`} ${falta ? `<b>Falta ${tp === 'cabeca' ? 'o código da cabeça' : 'o nº de série'}</b>` : esc(tp === 'cabeca' ? 'Código ' + t.codigo : 'Série ' + t.serie)} · ${nf} foto(s) · ${dBR(t.data)}</p>
    <div class="btns"><button class="btn sec" data-go="#teste/${v.id}/${i.uid}">Ver ou editar</button><button class="btn sec" data-a="laudo" data-u="${i.uid}">${ICO.doc}Laudo em PDF</button></div>
    <div class="btns" style="margin-top:10px"><button class="btn wa" data-a="laudo-wa" data-u="${i.uid}">${ICO.wa}Laudo por WhatsApp</button><button class="btn mail" data-a="laudo-email" data-u="${i.uid}">${ICO.mail}Laudo por e-mail</button></div>`
  : `<p class="muted">Antes de entregar: faça o teste, marque o checklist, coloque ${tp === 'cabeca' ? 'o código da cabeça' : 'o nº de série'} e anexe as fotos dos testes.</p><button class="btn big ok" data-go="#teste/${v.id}/${i.uid}">Fazer checklist de teste</button>`}</div>`;
}).join('');
async function laudoDe(v, u) {
  const i = v.itens.find(x => x.uid === u), tp = tipoTeste(i), t = testeDe(v, i) || {}, fotos = [];
  for (const ft of (t.fotos || [])) { const src = await FOTO.get(ft.id).catch(() => null); if (src) fotos.push({ src, leg: FOTO_T[ft.tipo] || 'Teste' }); }
  return { blob: P.laudoTeste({ tipo: tp, num: v.num, data: v.data, cliente: v.cliente, desc: i.desc || i.cat, teste: t, lista: CK_TESTE[tp], fotos }, S.cfg, LOGO), nome: nomeArq('Laudo-teste', v.num, v.cliente?.nome) };
}
const msgLaudo = v => `Olá, ${primeiro(v.cliente?.nome)}! Segue o laudo de teste da sua compra (venda nº ${num(v.num)}) na ${S.cfg.nome || 'Bulk Ink Express'}, com o checklist e as fotos do teste de impressão.\n\nObrigado pela confiança!`;

telas.teste = (vid, u) => {
  const v = S.vendas.find(x => x.id === vid), i = v && v.itens.find(x => x.uid === u); if (!i) return ir('#vendas');
  const tp = tipoTeste(i) || 'cabeca', L = CK_TESTE[tp], t = Object.assign({ ok: [], fotos: [] }, testeDe(v, i) || {});
  if (tp === 'seminova' && !t.serie && v.equip?.serie) t.serie = v.equip.serie;
  main().innerHTML = `<h2>${tp === 'cabeca' ? 'Teste da cabeça de impressão' : 'Teste da impressora seminova'}</h2>
  <p class="muted" style="margin-top:-8px">Venda ${num(v.num)} · ${esc(v.cliente?.nome || '')} · ${esc(i.desc || i.cat)}</p>
  <form id="ft" autocomplete="off">
    <div class="card"><div class="grid g2">
      ${tp === 'cabeca' ? `<label class="f">Código da cabeça *<input name="codigo" value="${esc(t.codigo)}" placeholder="Ex.: FA04010"></label><label class="f">Serve nos modelos<input name="compat" value="${esc(t.compat)}" placeholder="Ex.: L3150, L3250, L4260"></label>`
      : `<label class="f">Nº de série da impressora *<input name="serie" value="${esc(t.serie)}"></label><label class="f">Contador de páginas<input name="contador" inputmode="numeric" value="${esc(t.contador)}"></label><label class="f">Almofadas (%)<input name="almofadas" inputmode="decimal" value="${esc(t.almofadas)}" placeholder="Ex.: 0 depois do reset"></label>`}
      <label class="f">Data do teste<input type="date" name="data" value="${esc(t.data || hoje())}"></label></div></div>
    <div class="card"><div class="row" style="border:0;padding:0 0 6px"><h3 style="margin:0">Verificações</h3><button type="button" class="linkbtn" id="tudo">Marcar tudo</button></div>
      <p class="muted" style="margin-top:0">Marque o que foi testado e passou.</p>
      <div class="chk">${L.map((y, k) => `<label><input type="checkbox" name="ok" value="${k}" ${t.ok.includes(k) ? 'checked' : ''}><span>${esc(y)}</span></label>`).join('')}</div></div>
    <div class="card" id="fotos"><h3>Fotos dos testes</h3><p class="muted" style="margin-top:-6px">Fotografe a folha do teste de jatos e a página de teste. Elas vão no laudo em PDF para o cliente.</p>
      ${Object.entries(FOTO_T).map(([k, r]) => `<div style="margin-top:12px"><b style="color:var(--navy)">${r}</b><div class="fotos">${t.fotos.filter(ft => ft.tipo === k).map(ft => `<button type="button" class="ft" data-foto="${ft.id}" aria-label="Ver foto"><span class="muted">…</span></button>`).join('')}<label class="ft add"><input type="file" accept="image/*" capture="environment" multiple hidden data-addfoto="${k}"><span>+ Foto</span></label></div></div>`).join('')}
    </div>
    <div class="card"><label class="f">Observações<textarea name="obs" placeholder="Ex.: testada na L3150 da bancada">${esc(t.obs)}</textarea></label></div>
    <div class="sticky-save"><button class="btn big" type="submit">Salvar checklist</button></div>
  </form>`;
  const f = $('#ft');
  const guarda = () => {
    const fd = new FormData(f);
    ['codigo', 'compat', 'serie', 'contador', 'almofadas', 'obs'].forEach(k => { if (f[k]) t[k] = f[k].value.trim(); });
    t.data = f.data.value || hoje(); t.ok = fd.getAll('ok').map(Number); t.tipo = tp;
    (v.testes = v.testes || {})[u] = t;
    if (tp === 'seminova' && t.serie) { v.equip = v.equip || {}; if (!v.equip.serie) v.equip.serie = t.serie; }
  };
  $('#tudo').onclick = () => { const cks = $$('input[name=ok]', f), todos = cks.every(c => c.checked); cks.forEach(c => c.checked = !todos); };
  $$('#fotos [data-foto]').forEach(async b => {
    const src = await FOTO.get(b.dataset.foto).catch(() => null);
    b.innerHTML = src ? `<img src="${src}" alt="">` : '<span class="muted">sem foto</span>';
    b.onclick = e => {
      e.stopPropagation(); if (!src) return;
      const el = document.createElement('div'); el.className = 'foto-full';
      el.innerHTML = `<img src="${src}" alt="Foto do teste"><div class="btns" style="width:min(520px,92vw)"><button class="btn sec" type="button" data-x="fechar">Fechar</button><button class="btn bad" type="button" data-x="apagar">Apagar foto</button></div>`;
      el.onclick = async ev => {
        const xx = ev.target.dataset.x;
        if (xx === 'apagar') { if (!confirm('Apagar esta foto?')) return; guarda(); t.fotos = t.fotos.filter(ft => ft.id !== b.dataset.foto); await FOTO.del(b.dataset.foto); await salvar(); el.remove(); telas.teste(vid, u); }
        else if (xx === 'fechar' || ev.target === el) el.remove();
      };
      document.body.appendChild(el);
    };
  });
  $$('#fotos [data-addfoto]').forEach(inp => inp.onchange = async () => {
    const k = inp.dataset.addfoto, files = [...inp.files]; if (!files.length) return;
    toast('Salvando foto…'); guarda();
    let n = 0;
    for (const file of files) {
      try {
        const quando = new Date(), leg = `Venda ${num(v.num)} · ${k === 'jatos' ? 'TESTE DE JATOS' : 'TESTE DE IMPRESSÃO'} · ${quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
        const dataUrl = await prepararFoto(file, leg), id = uid();
        await FOTO.set(id, dataUrl); t.fotos.push({ id, tipo: k, q: quando.toISOString() }); n++;
      } catch (e) { toast('Não consegui abrir essa foto.'); }
    }
    if (n) { await salvar(); toast(`${n} foto(s) salva(s).`); const y = window.scrollY; telas.teste(vid, u); window.scrollTo(0, y); }
  });
  f.onsubmit = async e => {
    e.preventDefault(); guarda();
    if (tp === 'cabeca' && !t.codigo) { toast('Coloque o código da cabeça.'); f.codigo.focus(); return; }
    if (tp === 'seminova' && !t.serie) { toast('Coloque o nº de série da impressora.'); f.serie.focus(); return; }
    if (!t.fotos.length && !confirm('Nenhuma foto do teste foi anexada. Salvar assim mesmo?')) return;
    await salvar(); toast('Checklist salvo.'); ir('#venda/' + v.id);
  };
};

// ===== Relatório mensal do negócio (PDF para mandar por e-mail) =====
const MESX = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesExt = m => { const [y, mm] = m.split('-').map(Number); return `${MESX[mm - 1]} de ${y}`; };
const valVenda = v => { const r = reciboDe(v); return r ? Number(r.total) || 0 : totalVenda(v); };
const servDoMes = m => S.recibos.filter(r => r.tipo !== 'venda' && (r.data || '').startsWith(m));
const vendDoMes = m => S.vendas.filter(v => (v.data || '').startsWith(m));
const fatDoMes = m => servDoMes(m).reduce((a, r) => a + (Number(r.total) || 0), 0) + vendDoMes(m).reduce((a, v) => a + valVenda(v), 0);
function relatorioPDF(mes) {
  const cres = arr => [...arr].sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.num || 0) - (b.num || 0));
  const servR = cres(servDoMes(mes)), vendM = cres(vendDoMes(mes));
  const sF = servR.reduce((a, r) => a + (Number(r.total) || 0), 0), vF = vendM.reduce((a, v) => a + valVenda(v), 0), fat = sF + vF;
  const ant = mesAnt(mes, 1), fatAnt = fatDoMes(ant);
  const fimMes = mes + '-31', locs = (S.locacoes || []).filter(l => l.status !== 'encerrada' && (l.inicio || '') <= fimMes), locV = locs.reduce((s, l) => s + totalLoc(l), 0);
  const osM = S.os.filter(o => (o.data || '').startsWith(mes)), env = osM.filter(o => o.orcData), apr = env.filter(o => ['aprovada', 'concluida'].includes(o.status));
  const notas = todasNotas().filter(x => (x.n.data || '').startsWith(mes)).sort((a, b) => (a.n.data || '').localeCompare(b.n.data || '')), nOk = notas.filter(x => notaOk(x.n));
  const falta = faltaNota(mes);
  const pag = {}; servR.forEach(r => { const k = r.pagamento || 'Outro'; (pag[k] = pag[k] || [0, 0])[0]++; pag[k][1] += Number(r.total) || 0; });
  vendM.forEach(v => { const r = reciboDe(v), k = (r && r.pagamento) || v.pagamento || 'Outro'; (pag[k] = pag[k] || [0, 0])[0]++; pag[k][1] += valVenda(v); });
  const svc = {}; S.os.filter(o => o.status === 'concluida' && (o.concluidoEm || o.data || '').startsWith(mes)).forEach(o => P.servicos(o).forEach(s => svc[s.servico] = (svc[s.servico] || 0) + 1));
  const av = (S.avaliacoes || []).filter(a => String(a.recebido || '').slice(0, 7) === mes && a.nota >= 1);
  const est = saldoEstoque().filter(x => x.saldo <= Number((S.estMin || {})[x.categoria + '|' + x.descricao.toLowerCase()] ?? EST_MIN[x.categoria] ?? 1));
  const pct = (a, b) => b ? `${a >= b ? '+' : '-'}${Math.abs(Math.round((a - b) / b * 100))}% vs ${nomeMes(ant)}` : `sem dados de ${nomeMes(ant)}`;
  const tot = (n, v) => { const r = Array(n).fill(''); r[n - 2] = { t: 'Total', b: true }; r[n - 1] = { t: brl(v), b: true }; return r; };
  const R = {
    mesNome: mesExt(mes).replace(/^./, c => c.toUpperCase()), gerado: hoje(),
    kpis: [
      ['Faturamento do mês', brl(fat), pct(fat, fatAnt)], ['Serviços', brl(sF), `${servR.length} recibo(s)`], ['Vendas', brl(vF), `${vendM.length} venda(s)`], ['Ticket médio', brl(servR.length + vendM.length ? fat / (servR.length + vendM.length) : 0), 'por atendimento'],
      ['Locações e planos', brl(locV), `${locs.length} contrato(s) · por mês`], ['Atendimentos abertos', String(osM.length), 'OS no mês'], ['Orçamentos aprovados', env.length ? Math.round(apr.length / env.length * 100) + '%' : '-', `${apr.length} de ${env.length}`], ['Notas fiscais', String(nOk.length), `${brl(nOk.reduce((s, x) => s + (Number(x.n.valor) || 0), 0))}${falta.length ? ` · ${falta.length} a emitir` : ''}`]
    ],
    blocos: [
      { tit: `Serviços (${servR.length})`, vazio: 'Nenhum serviço com recibo neste mês.',
        cols: [{ t: 'Data', w: 21 }, { t: 'Recibo', w: 16 }, { t: 'Cliente', w: 40 }, { t: 'Serviço', w: 61 }, { t: 'Pagamento', w: 24 }, { t: 'Valor', w: 24, a: 'r' }],
        linhas: servR.length ? [...servR.map(r => [dBR(r.data), num(r.num), { t: r.cliente?.nome || '', s: r.cliente?.doc || '' }, { t: (r.itens || []).map(i => i.desc).join(', '), s: [r.ref, P.equipTxt(r.equip)].filter(Boolean).join(' · ') }, r.pagamento || '', brl(r.total)]), tot(6, sF)] : [] },
      { tit: `Vendas (${vendM.length})`, vazio: 'Nenhuma venda neste mês.',
        cols: [{ t: 'Data', w: 21 }, { t: 'Venda', w: 16 }, { t: 'Cliente', w: 40 }, { t: 'Itens', w: 61 }, { t: 'Pagamento', w: 24 }, { t: 'Valor', w: 24, a: 'r' }],
        linhas: vendM.length ? [...vendM.map(v => { const r = reciboDe(v); return [dBR(v.data), num(v.num), { t: v.cliente?.nome || '', s: v.cliente?.doc || '' }, { t: v.itens.map(i => `${i.qtd}x ${i.desc || i.cat}${extraTeste(v, i)}`).join(', '), s: r ? `Recibo ${num(r.num)}` : 'Sem recibo' }, (r && r.pagamento) || v.pagamento || '', brl(valVenda(v))]; }), tot(6, vF)] : [] },
      { tit: `Locações e planos ativos (${locs.length})`, vazio: 'Nenhum contrato ativo.',
        cols: [{ t: 'Contrato', w: 19 }, { t: 'Cliente', w: 58 }, { t: 'Plano', w: 44 }, { t: 'Impressoras', w: 30 }, { t: 'Por mês', w: 35, a: 'r' }],
        linhas: locs.length ? [...locs.map(l => [num(l.num), { t: l.nome || '', s: l.doc || '' }, { t: l.plano || (ehLoc(l) ? 'Locação' : 'Plano de manutenção'), s: 'desde ' + dBR(l.inicio) }, String((l.impressoras || []).length), brl(totalLoc(l))]), tot(5, locV)] : [] },
      { tit: `Notas fiscais (${notas.length})`, vazio: 'Nenhuma nota fiscal registrada neste mês.',
        cols: [{ t: 'Data', w: 21 }, { t: 'Número', w: 18 }, { t: 'Tipo', w: 16 }, { t: 'Cliente', w: 45 }, { t: 'Referente', w: 30 }, { t: 'Valor', w: 26, a: 'r' }, { t: 'Enviada', w: 30 }],
        linhas: notas.map(({ n, tp, d }) => { const e = enviadaNF(n); return [dBR(n.data), String(n.numero), tipoNFc(n), { t: (n.tomador || cliNF(tp, d)).nome || '', s: (n.tomador || cliNF(tp, d)).doc || '' }, { t: refNF(tp, d), s: n.mes ? nomeMes(n.mes) : '' }, brl(n.valor), n.status === 'cancelada' ? { t: 'Cancelada', cor: '#c0392b' } : e ? `Sim, ${dBR(e.q.slice(0, 10))}` : { t: 'Não', cor: '#c0392b' }]; }),
        lista: falta.length ? falta.map(x => `Falta emitir: ${refNF(x.tp, x.d)} · ${cliNF(x.tp, x.d).nome || ''}${x.mes ? ' · mensalidade de ' + nomeMes(x.mes) : ''} · ${brl(valorNF(x.tp, x.d))}`) : [] },
      { tit: 'Formas de pagamento', vazio: 'Sem recebimentos no mês.', cols: [{ t: 'Forma', w: 96 }, { t: 'Quantidade', w: 40, a: 'r' }, { t: 'Valor', w: 50, a: 'r' }],
        linhas: Object.entries(pag).sort((a, b) => b[1][1] - a[1][1]).map(([k, [q, v]]) => [k, String(q), brl(v)]) },
      { tit: 'Outros números do mês', lista: [
        `Faturamento de ${nomeMes(ant)}: ${brl(fatAnt)}.`,
        Object.keys(svc).length ? `Serviços mais feitos: ${Object.entries(svc).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} (${v})`).join(', ')}.` : 'Nenhuma OS concluída no mês.',
        `OS em aberto agora: ${S.os.filter(o => o.status === 'aberta').length} com checklist, ${S.os.filter(o => o.status === 'orcamento').length} aguardando aprovação, ${S.os.filter(o => o.status === 'aprovada').length} em manutenção.`,
        av.length ? `Satisfação: nota média ${(av.reduce((s, a) => s + a.nota, 0) / av.length).toFixed(1).replace('.', ',')} em ${av.length} avaliação(ões).` : 'Nenhuma avaliação de cliente no mês.',
        est.length ? `Estoque acabando: ${est.slice(0, 8).map(x => `${x.descricao} (${x.saldo})`).join(', ')}${est.length > 8 ? ` e mais ${est.length - 8}` : ''}.` : 'Estoque sem alertas.'
      ] }
    ]
  };
  return { blob: P.relatorioMensal(R, S.cfg, LOGO), nome: `Relatorio-${mes}-${slug(S.cfg.nome) || 'Bulk-Ink-Express'}.pdf`, msg: `Relatório mensal da ${S.cfg.nome || 'Bulk Ink Express'} de ${mesExt(mes)}.\nFaturamento: ${brl(fat)} (serviços ${brl(sF)}, vendas ${brl(vF)}).\nLocações e planos: ${locs.length} contrato(s), ${brl(locV)} por mês.\nNotas fiscais emitidas: ${nOk.length}.` };
}
const cartaoRelatorio = mes => `<div class="card"><h3>Relatório de ${esc(nomeMes(mes))} em PDF</h3><p class="muted" style="margin-top:-6px">Tudo do mês num PDF: serviços, vendas, locações e notas fiscais, com datas, clientes e valores.${(S.relEnv || {})[mes] ? ` Enviado em ${dBR(S.relEnv[mes].slice(0, 10))}.` : ''}</p>
  <div class="btns"><button class="btn mail" data-a="rel-email">${ICO.mail}Enviar por e-mail</button><button class="btn sec" data-a="rel-ver">${ICO.doc}Ver o PDF</button></div></div>`;
const cartaoNotasMes = mes => { const ns = todasNotas().filter(x => (x.n.data || '').startsWith(mes) && notaOk(x.n)), f = faltaNota(mes), ne = todasNotas().filter(x => notaOk(x.n) && !enviadaNF(x.n));
  return `<div class="card"><div class="row" style="border:0;padding:0 0 8px"><h3 style="margin:0">Notas fiscais</h3><button class="btn sec" data-go="#notas" style="min-height:38px;padding:8px 14px">Abrir controle</button></div>
    <div class="row"><span>Emitidas em ${esc(nomeMes(mes))}</span><span>${ns.length} · ${brl(ns.reduce((s, x) => s + (Number(x.n.valor) || 0), 0))}</span></div>
    <div class="row"><span>Falta emitir (CNPJ)</span><span>${f.length ? `<b style="color:var(--mg)">${f.length}</b>` : '0'}</span></div><div class="row"><span>Falta enviar ao cliente</span><span>${ne.length ? `<b style="color:var(--mg)">${ne.length}</b>` : '0'}</span></div></div>`; };
async function acaoRelatorio(a, mes) {
  const r = relatorioPDF(mes);
  if (a === 'rel-ver') return abrirArquivo(r.blob, r.nome);
  if (await enviar('email', r.blob, r.nome, { nome: S.cfg.nome, email: S.cfg.email }, r.msg)) { (S.relEnv = S.relEnv || {})[mes] = agora(); await salvar(true); }
}

// ===== Navegação =====
function render() {
  const [v, a, b] = (location.hash.slice(1) || 'inicio').split('/').map(decodeURIComponent);
  main().onclick = null; window.scrollTo(0, 0); marcarPerfil();
  if (v === 'ligar' && a) return telas.ligar(a);
  if (ehTec() && SO_ADM.includes(v)) { toast('Só o administrador vê esta tela.'); history.replaceState(null, '', location.pathname + '#inicio'); return telas.inicio(); }
  const navSel = { os: 'os', atendimento: b === 'orcamento' ? 'orcamentos' : 'os', orcamentos: 'orcamentos', vendas: 'vendas', venda: 'vendas', recibos: 'recibos', recibo: 'recibos', 'recibo-novo': 'recibos', historico: 'historico', cliente: 'historico', negocio: 'inicio', notas: 'inicio', nota: 'inicio', teste: 'vendas', locacoes: 'inicio', locacao: 'inicio', contrato: 'inicio', agenda: 'inicio', visita: 'inicio' }[v] || (v === 'inicio' ? 'inicio' : '');
  $$('#nav a').forEach(x => x.classList.toggle('on', x.dataset.n === navSel));
  if (v === 'os' && a) return telas.os_det(a);
  if (v === 'atendimento') return telas.atendimento(a || 'novo', b);
  if (v === 'venda') return a === 'nova' ? telas.venda_form('nova') : b === 'editar' ? telas.venda_form(a) : telas.venda_det(a);
  if (v === 'recibo-novo') return telas.recibo_novo(a, b);
  if (v === 'recibo' && a) return telas.recibo_det(a, b === 'novo');
  if (v === 'cliente') return telas.cliente(a);
  if (v === 'historico') return telas.historico(a);
  if (v === 'negocio') { if (/^\d{4}-\d{2}$/.test(a || '')) telas.negocio.mes = a; return telas.negocio(); }
  if (v === 'nota') return telas.nota(...location.hash.slice(1).split('/').slice(1).map(decodeURIComponent));
  if (v === 'teste') return telas.teste(a, b);
  if (v === 'locacao') return a === 'novo' ? telas.locacao_form('novo') : b === 'editar' ? telas.locacao_form(a) : telas.locacao_det(a);
  if (v === 'contrato' && a) return telas.contrato(a);
  if (v === 'visita') return a === 'nova' ? telas.visita_form('nova') : b === 'editar' ? telas.visita_form(a) : telas.visita_det(a, b === 'ok');
  if (v === 'ajustes') return telas.ajustes(a);
  (telas[v] || telas.inicio)();
}
window.addEventListener('hashchange', render);

(async () => {
  await Promise.all([carregar(), carregarLogo()]);
  travar();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  render(); barraRadar();
  if (syncOn()) sincronizar();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
})();
window.BIE_APP = { get S() { return S; } };
})();
