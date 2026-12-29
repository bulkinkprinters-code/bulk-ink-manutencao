/**
 * Sistema Geral · Bulk Ink Express
 * Banco de dados na Planilha Google. Recebe os dados do App de Manutenção e os pedidos do site,
 * e devolve tudo para a tela "Visão do negócio".
 *
 * Como instalar (uma vez só):
 *  1. Na planilha: Extensões > Apps Script. Apague o que estiver lá e cole este código. Salve.
 *  2. No topo, escolha a função "configurar" e clique em Executar. Autorize com a sua conta Google.
 *     Ela cria as abas e mostra a CHAVE do app na aba "Config".
 *     Segurança: deixe a planilha em Compartilhar > Acesso geral: "Restrito". O script continua funcionando.
 *     Para trocar a chave (se alguém viu): execute "trocarChave" e cole a nova no app.
 *  3. Implantar > Nova implantação > tipo "App da Web".
 *     Executar como: Eu. Quem pode acessar: Qualquer pessoa. Implantar.
 *  4. Copie o endereço do App da Web (termina em /exec) e cole no app, em Ajustes > Sistema geral, junto com a chave.
 *
 * Para atualizar o código depois: cole a versão nova, salve e vá em Implantar > Gerenciar implantações >
 * lápis (editar) > Versão: "Nova versão" > Implantar. O endereço /exec continua o mesmo.
 * As abas novas (ex.: "Visitas") são criadas sozinhas no primeiro uso.
 *
 * Começar do zero (apagar os dados de teste): escolha a função "zerarDados" e clique em Executar.
 * Ela guarda antes uma cópia da planilha no seu Drive e não mexe na chave, na aba Config nem no endereço /exec.
 * Passo a passo no app: zerar-planilha.html
 */
const ABAS = {
  OS: ['id', 'num', 'data', 'status', 'origem', 'modo', 'cliente', 'telefone', 'cpf_cnpj', 'endereco', 'impressora', 'marca', 'modelo', 'serie', 'defeito', 'servicos', 'deslocamento', 'pecas', 'total', 'orcamento_enviado', 'aprovado_em', 'concluido_em', 'recibo_num', 'garantia_ate', 'atualizado', 'json'],
  Vendas: ['id', 'num', 'data', 'origem', 'cliente', 'telefone', 'itens', 'total', 'pagamento', 'recibo_num', 'garantia_ate', 'atualizado', 'json'],
  Recibos: ['id', 'num', 'data', 'tipo', 'referente', 'cliente', 'telefone', 'total', 'pagamento', 'garantia_ate', 'assinado', 'atualizado', 'json'],
  Estoque_Mov: ['id', 'data', 'tipo', 'categoria', 'descricao', 'qtd', 'valor_unit', 'origem', 'obs', 'atualizado', 'marca', 'modelo', 'cor', 'subcat'],
  Pedidos_Site: ['id', 'recebido', 'nome', 'telefone', 'bairro', 'marca', 'modelo', 'problema', 'detalhes', 'periodo', 'atendimento', 'status', 'dia', 'hora'],
  Visitas: ['id', 'data', 'hora', 'tipo', 'status', 'cliente', 'telefone', 'endereco', 'os_num', 'obs', 'atualizado', 'json'],
  Metas: ['mes', 'indicador', 'meta'],
  Locacoes: ['id', 'num', 'status', 'tipo_estabelecimento', 'cliente', 'cpf_cnpj', 'responsavel', 'telefone', 'email', 'endereco', 'impressoras', 'qtd_impressoras', 'valor_mensal', 'inicio', 'prazo_meses', 'vencimento_dia', 'contrato_assinado', 'atualizado', 'json'],
  Avaliacoes: ['id', 'recebido', 'recibo_id', 'referente', 'cliente', 'nota', 'comentario', 'origem'],
  Apagados: ['id', 'tipo', 'quando']
};
const COM_JSON = ['OS', 'Vendas', 'Recibos', 'Locacoes', 'Visitas'];

function configurar() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(ABAS).forEach(nome => {
    const cols = ABAS[nome];
    const sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#0B1F3A').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    if (cols[cols.length - 1] === 'json') sh.hideColumns(cols.length);
  });
  const p = PropertiesService.getScriptProperties();
  let k = p.getProperty('CHAVE');
  if (!k || k.length < CHAVE_TAM) { k = novaChaveTxt(); p.setProperty('CHAVE', k); } // chave antiga e curta: troca por uma longa
  const c = ss.getSheetByName('Config') || ss.insertSheet('Config', 0);
  c.getRange('A1:B3').setValues([['Chave do app', k], ['Onde colar', 'No app: Ajustes > Sistema geral'], ['Não apague as abas', 'O app usa os nomes delas']]);
  c.getRange('A1:A3').setFontWeight('bold'); c.autoResizeColumns(1, 2);
  const def = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  return k;
}

// ===== Chave do app =====
// 32 letras/números aleatórios. Ninguém consegue adivinhar. Para trocar a qualquer hora: execute "trocarChave".
const CHAVE_TAM = 32;
const novaChaveTxt = () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, CHAVE_TAM).toUpperCase();
function trocarChave() {
  PropertiesService.getScriptProperties().setProperty('CHAVE', novaChaveTxt());
  return configurar(); // escreve a chave nova na aba Config
}
const chave = () => PropertiesService.getScriptProperties().getProperty('CHAVE') || '';
const chaveOk = c => { const k = chave(); return !!k && typeof c === 'string' && c === k; };

// ===== Começar do zero =====
// Apaga as linhas de dados de todas as abas (os títulos ficam). Não mexe na chave, na aba Config nem no endereço /exec.
// Antes de apagar, guarda uma cópia da planilha inteira no seu Google Drive.
// Os celulares e tablets ligados à planilha veem a marca "zerado" e limpam os dados deles sozinhos na próxima atualização.
function zerarDados() {
  const ss = SpreadsheetApp.getActive();
  const quando = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/Fortaleza', 'dd-MM-yyyy HH-mm');
  const copia = ss.copy(ss.getName() + ' · cópia antes de zerar ' + quando);
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    Object.keys(ABAS).forEach(nome => {
      const sh = abaPronta(nome);
      if (sh.getMaxRows() > 1) sh.getRange(2, 1, sh.getMaxRows() - 1, sh.getMaxColumns()).clearContent();
    });
    const p = PropertiesService.getScriptProperties();
    Object.keys(p.getProperties()).forEach(k => { if (k.indexOf('rast_') === 0) p.deleteProperty(k); }); // posições do radar
    p.setProperty('ZERADO', new Date().toISOString());
    const pid = p.getProperty('PASTA'); // fotos e notas guardadas no Drive vão para a lixeira
    if (pid) { try { DriveApp.getFolderById(pid).setTrashed(true); } catch (e) {} p.deleteProperty('PASTA'); }
  } finally { lock.releaseLock(); }
  const msg = 'Pronto: dados apagados. Cópia de antes guardada no Drive com o nome "' + copia.getName() + '". A chave e o endereço do app continuam os mesmos.';
  Logger.log(msg);
  try { ss.toast(msg, 'Começar do zero', 15); } catch (e) {}
  return msg;
}
const zeradoEm = () => PropertiesService.getScriptProperties().getProperty('ZERADO') || '';
// Data em que o registro nasceu: "criado" do app, "recebido" do site, ou o tempo que vem no começo do id.
function nascido(o) {
  const j = o && typeof o.json === 'object' && o.json ? o.json : {};
  if (j.criado) return String(j.criado);
  if (o.criado) return String(o.criado);
  if (o.recebido) return String(o.recebido);
  const id = String(o.id || '').replace(/^venda:/, '').split(':')[0], t = parseInt(id.slice(0, -5), 36);
  return t > 1.6e12 && t < 4.1e12 ? new Date(t).toISOString() : '';
}
// Depois de zerar, um aparelho atrasado não consegue mandar de volta os dados de teste.
const depoisDoZero = lista => { const z = zeradoEm(); return !z ? lista : lista.filter(o => { const n = nascido(o); return !n || n >= z; }); };

// ===== Anti-spam: limite de pedidos do site e de avaliações por hora =====
// Conta quantos chegaram na última hora. Passou do limite, ignora em silêncio até a hora seguinte.
const LIMITE_HORA = { pedido: 30, avaliacao: 40 };
function dentroDoLimite(tipo) {
  const c = CacheService.getScriptCache(), k = 'lim_' + tipo + '_' + Math.floor(Date.now() / 3600000);
  const n = Number(c.get(k) || 0) + 1; c.put(k, String(n), 3700);
  return n <= LIMITE_HORA[tipo];
}
// O mesmo telefone mandando de novo em menos de 10 minutos não cria outra linha.
function repetido(tipo, id) {
  if (!id) return false;
  const c = CacheService.getScriptCache(), k = 'rep_' + tipo + '_' + id;
  if (c.get(k)) return true; c.put(k, '1', 600); return false;
}
const saida = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function doGet(e) {
  if (e && e.parameter && e.parameter.rastreio) return saida(verRastreio(e.parameter.rastreio));
  if (e && e.parameter && e.parameter.acompanhar) return saida(verAcompanhamento(e.parameter.acompanhar));
  if (!e || !e.parameter || !chaveOk(e.parameter.chave)) return saida({ ok: false, erro: 'chave' });
  return saida({ ok: true, dados: tudo() });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return saida({ ok: false, erro: 'dados' }); }
  // Posição do técnico a caminho: rápido, sem trava, não mexe na planilha.
  if (d.acao === 'posicao') return saida(chaveOk(d.chave) ? gravarPosicao(d) : { ok: false, erro: 'chave' });
  // Fotos e PDFs das notas: ficam numa pasta do seu Google Drive, para todos os aparelhos verem.
  if (d.acao === 'arquivo_put' || d.acao === 'arquivo_get' || d.acao === 'arquivo_del') {
    if (!chaveOk(d.chave)) return saida({ ok: false, erro: 'chave' });
    try { return saida(d.acao === 'arquivo_put' ? guardarArquivo(d.nome, d.dados) : d.acao === 'arquivo_get' ? lerArquivo(d.nome) : apagarArquivo(d.nome)); }
    catch (err) { return saida({ ok: false, erro: String(err) }); }
  }
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    if (d.acao === 'pedido_site') return saida(novoPedido(d.pedido || {}));
    if (d.acao === 'avaliacao') return saida(novaAvaliacao(d.avaliacao || {}));
    if (!chaveOk(d.chave)) return saida({ ok: false, erro: 'chave' });
    if (d.acao === 'sync') {
      ['OS', 'Vendas', 'Recibos', 'Estoque_Mov', 'Locacoes', 'Visitas'].forEach(aba => { const l = depoisDoZero(d[aba] || []); if (l.length) gravar(aba, l); });
      const atrasado = zeradoEm() > String(d.zerado || ''); // aparelho que ainda não viu o "começar do zero"
      if (!atrasado && d.Apagados && d.Apagados.length) apagar(d.Apagados);
      if (!atrasado && d.Metas) gravarMetas(d.Metas);
      if (d.Avaliacoes && d.Avaliacoes.length) { const l = depoisDoZero(d.Avaliacoes); if (l.length) gravar('Avaliacoes', l); }
      if (d.Pedidos && d.Pedidos.length) gravar('Pedidos_Site', d.Pedidos, true);
    }
    return saida({ ok: true, versao: 3, dados: tudo() });
  } catch (err) {
    return saida({ ok: false, erro: String(err) });
  } finally { lock.releaseLock(); }
}

// Grava ou atualiza linhas pela coluna "id". parcial = só muda as colunas enviadas.
function gravar(aba, objs, parcial) {
  const sh = abaPronta(aba), cols = ABAS[aba];
  const dados = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues() : [];
  const idx = {}; dados.forEach((l, i) => idx[l[0]] = i);
  objs.forEach(o => {
    if (!o || !o.id) return;
    const i = idx[o.id];
    if (i === undefined) { if (parcial) return; idx[o.id] = dados.length; dados.push(cols.map(c => valor(o[c]))); }
    else cols.forEach((c, j) => { if (!parcial || c in o) dados[i][j] = valor(o[c]); });
  });
  if (dados.length) { const r = sh.getRange(2, 1, dados.length, cols.length); r.setNumberFormat('@'); r.setValues(dados); }
}
// Cria a aba se ainda não existir e completa o cabeçalho quando entram colunas novas.
function abaPronta(nome) {
  const ss = SpreadsheetApp.getActive(), cols = ABAS[nome];
  let sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getLastColumn() < cols.length || sh.getRange(1, 1).getValue() !== cols[0]) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#0B1F3A').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    if (cols[cols.length - 1] === 'json') sh.hideColumns(cols.length);
  }
  return sh;
}
const valor = v => v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 49000);

function apagar(lista) {
  const ap = abaPronta('Apagados');
  const mapa = { os: 'OS', venda: 'Vendas', recibo: 'Recibos', mov: 'Estoque_Mov', locacao: 'Locacoes', visita: 'Visitas' };
  lista.forEach(a => {
    const aba = mapa[a.tipo]; if (!aba) return;
    removerLinhas(aba, id => id === a.id);
    if (a.tipo === 'venda') removerLinhas('Estoque_Mov', id => String(id).indexOf('venda:' + a.id + ':') === 0);
    ap.appendRow([a.id, a.tipo, a.quando || new Date().toISOString()]);
  });
}
function removerLinhas(aba, teste) {
  const sh = SpreadsheetApp.getActive().getSheetByName(aba);
  if (!sh || sh.getLastRow() < 2) return;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (teste(String(ids[i][0]))) sh.deleteRow(i + 2);
}

function gravarMetas(metas) {
  const sh = SpreadsheetApp.getActive().getSheetByName('Metas');
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
  const linhas = [];
  Object.keys(metas).forEach(mes => Object.keys(metas[mes] || {}).forEach(ind => linhas.push([mes, ind, Number(metas[mes][ind]) || 0])));
  if (linhas.length) { sh.getRange(2, 1, linhas.length, 1).setNumberFormat('@'); sh.getRange(2, 1, linhas.length, 3).setValues(linhas); }
}

function novoPedido(p) {
  const corta = v => String(v || '').slice(0, 600), tel = String(p.telefone || '').replace(/\D/g, '');
  if (p.site_url) return { ok: true }; // campo escondido: só robô preenche
  if (!String(p.nome || '').trim() || tel.length < 10 || tel.length > 13) return { ok: false, erro: 'dados' };
  if (repetido('pedido', tel)) return { ok: true };
  if (!dentroDoLimite('pedido')) return { ok: false, erro: 'limite' };
  const id = 'site-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
  gravar('Pedidos_Site', [{ id, recebido: new Date().toISOString(), nome: corta(p.nome), telefone: corta(p.telefone), bairro: corta(p.bairro), marca: corta(p.marca), modelo: corta(p.modelo), problema: corta(p.problema), detalhes: corta(p.detalhes), periodo: corta(p.periodo), atendimento: corta(p.atendimento), status: 'novo', dia: /^\d{4}-\d{2}-\d{2}$/.test(p.dia) ? p.dia : '', hora: /^\d{2}:\d{2}$/.test(p.hora) ? p.hora : '' }]);
  return { ok: true, id };
}

// Avaliação do cliente (página avaliar.html). Uma por recibo: responder de novo substitui.
function novaAvaliacao(a) {
  const corta = (v, n) => String(v || '').slice(0, n || 200);
  const nota = parseInt(a.nota, 10), rid = corta(a.recibo_id, 60).replace(/[^\w-]/g, '');
  if (!(nota >= 1 && nota <= 5) || !rid) return { ok: false, erro: 'dados' };
  if (!dentroDoLimite('avaliacao')) return { ok: false, erro: 'limite' };
  gravar('Avaliacoes', [{ id: 'av-' + rid, recebido: new Date().toISOString(), recibo_id: rid, referente: corta(a.referente), cliente: corta(a.cliente, 80), nota: nota, comentario: corta(a.comentario, 600), origem: 'link' }]);
  return { ok: true };
}

function linhas(aba) {
  const sh = SpreadsheetApp.getActive().getSheetByName(aba), cols = ABAS[aba];
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues().filter(l => l[0] !== '').map(l => { const o = {}; cols.forEach((c, j) => o[c] = l[j] instanceof Date ? l[j].toISOString() : l[j]); return o; });
}
function tudo() {
  const r = { Zerado: zeradoEm() };
  Object.keys(ABAS).forEach(aba => {
    const ls = linhas(aba);
    r[aba] = COM_JSON.indexOf(aba) >= 0 ? ls.map(l => { try { return JSON.parse(l.json); } catch (e) { return null; } }).filter(Boolean) : ls;
  });
  return r;
}

// ===== Radar: técnico a caminho =====
// O app do técnico manda a posição a cada ~20 s. O cliente abre rastreio.html?t=CODIGO e vê no mapa.
// Fica guardado só a última posição de cada visita (nas propriedades do script), e some 30 min depois que a visita termina.
const RAST_VIDA = 6 * 3600 * 1000, RAST_FIM = 30 * 60 * 1000;
const rastChave = t => 'rast_' + String(t || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
function gravarPosicao(d) {
  const t = String(d.token || '');
  if (t.length < 16) return { ok: false, erro: 'dados' };
  const p = PropertiesService.getScriptProperties(), k = rastChave(t), ant = JSON.parse(p.getProperty(k) || '{}');
  const n = x => { const v = Number(x); return isFinite(v) ? Math.round(v * 1e6) / 1e6 : null; };
  const reg = {
    lat: d.lat !== undefined ? n(d.lat) : ant.lat, lng: d.lng !== undefined ? n(d.lng) : ant.lng, prec: d.prec !== undefined ? Math.round(Number(d.prec) || 0) : ant.prec,
    q: d.lat !== undefined ? Date.now() : (ant.q || 0), ini: ant.ini || Date.now(), fim: d.fim ? Date.now() : 0,
    tec: String(d.tecnico || ant.tec || '').slice(0, 40), cli: String(d.cliente || ant.cli || '').slice(0, 40), tipo: String(d.tipo || ant.tipo || '').slice(0, 20),
    hora: String(d.hora || ant.hora || '').slice(0, 5), emp: String(d.empresa || ant.emp || '').slice(0, 60), tel: String(d.tel || ant.tel || '').replace(/\D/g, '').slice(0, 13)
  };
  p.setProperty(k, JSON.stringify(reg));
  limparRastreios(p);
  return { ok: true };
}
function verRastreio(t) {
  const p = PropertiesService.getScriptProperties(), r = JSON.parse(p.getProperty(rastChave(t)) || 'null');
  if (!r || String(t).length < 16) return { ok: false, erro: 'nao' };
  const agora = Date.now();
  if ((r.fim && agora - r.fim > RAST_FIM) || agora - r.ini > RAST_VIDA) return { ok: false, erro: 'fim' };
  return { ok: true, pos: r.lat === null || r.lat === undefined ? null : { lat: r.lat, lng: r.lng, prec: r.prec, haSeg: Math.round((agora - r.q) / 1000) }, chegou: !!r.fim, tec: r.tec, cli: r.cli, tipo: r.tipo, hora: r.hora, emp: r.emp, tel: r.tel };
}
function limparRastreios(p) {
  const tudo = p.getProperties(), agora = Date.now();
  Object.keys(tudo).forEach(k => {
    if (k.indexOf('rast_') !== 0) return;
    try { const r = JSON.parse(tudo[k]); if ((r.fim && agora - r.fim > RAST_FIM) || agora - r.ini > RAST_VIDA) p.deleteProperty(k); } catch (e) { p.deleteProperty(k); }
  });
}

// ===== Painel do cliente: acompanhar.html?t=CODIGO =====
// Cada OS tem um código secreto (24 letras/números) que só vai no link mandado ao cliente.
// Devolve só o necessário para o cliente acompanhar: nunca telefone, CPF, endereço, valores, anotações ou histórico interno.
// O link para de funcionar 90 dias depois do serviço concluído.
const ACOMP_DIAS = 90;
function verAcompanhamento(t) {
  t = String(t || '').toLowerCase();
  if (!/^[a-f0-9]{24}$/.test(t)) return { ok: false, erro: 'nao' };
  const c = CacheService.getScriptCache(), k = 'acomp_' + t, pronto = c.get(k);
  if (pronto) return JSON.parse(pronto);
  const r = montarAcompanhamento(t);
  c.put(k, JSON.stringify(r), 20); // vários acessos seguidos não ficam relendo a planilha
  return r;
}
function montarAcompanhamento(t) {
  const abre = l => { try { return JSON.parse(l.json); } catch (e) { return null; } };
  let o = null, linha = null;
  linhas('OS').some(l => { if (String(l.json).indexOf(t) < 0) return false; const j = abre(l); if (!j || j.acomp !== t) return false; o = j; linha = l; return true; });
  if (!o) return { ok: false, erro: 'nao' };
  if (o.status === 'concluida' && o.concluidoEm && Date.now() - new Date(o.concluidoEm).getTime() > ACOMP_DIAS * 86400000) return { ok: false, erro: 'fim' };
  const eq = o.equip || {}, et = o.etapa || {};
  const visitas = linhas('Visitas').map(abre).filter(v => v && v.osId === o.id && v.status !== 'cancelada')
    .map(v => ({ tipo: v.tipo, data: v.data, hora: v.hora || '', status: v.status, mapa: v.status === 'caminho' ? v.rastreio || '' : '' }));
  return {
    ok: true, num: o.num, nome: String((o.cliente || {}).nome || '').trim().split(/\s+/)[0], impressora: [eq.marca, eq.modelo].filter(Boolean).join(' ') || eq.impressora || '',
    status: o.status, modo: o.modo || '', etapa: et.k || '', etapaEm: et.em || '', recado: String(o.recado || '').slice(0, 300),
    aberta: o.data || '', orcamento: o.orcData || '', aprovada: o.aprovadoEm || '', concluida: o.concluidoEm || '',
    garantia: o.status === 'concluida' ? String(linha.garantia_ate || '') : '', aval: o.status === 'concluida' ? o.reciboId || o.id : '',
    atualizado: o.atualizado || '', visitas: visitas
  };
}

// ===== Fotos e PDFs das notas (pasta no Google Drive) =====
const nomeOk = n => typeof n === 'string' && /^[A-Za-z0-9_-]{4,60}$/.test(n);
function pastaArquivos() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty('PASTA');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder('Bulk Ink · fotos e notas do app (não mexer)');
  p.setProperty('PASTA', f.getId()); return f;
}
function guardarArquivo(nome, dados) {
  const m = /^data:([\w.+\/-]+);base64,(.+)$/.exec(String(dados || ''));
  if (!nomeOk(nome) || !m) return { ok: false, erro: 'arquivo' };
  const pasta = pastaArquivos(), it = pasta.getFilesByName(nome);
  while (it.hasNext()) it.next().setTrashed(true); // troca o anterior
  pasta.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], nome));
  return { ok: true };
}
function lerArquivo(nome) {
  if (!nomeOk(nome)) return { ok: false, erro: 'arquivo' };
  const it = pastaArquivos().getFilesByName(nome);
  if (!it.hasNext()) return { ok: true, dados: null };
  const b = it.next().getBlob();
  return { ok: true, dados: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}
function apagarArquivo(nome) {
  if (!nomeOk(nome)) return { ok: false, erro: 'arquivo' };
  const it = pastaArquivos().getFilesByName(nome);
  while (it.hasNext()) it.next().setTrashed(true);
  return { ok: true };
}
