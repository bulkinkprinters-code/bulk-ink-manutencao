/**
 * Sistema Geral · Bulk Ink Express
 * Banco de dados na Planilha Google. Recebe os dados do App de Manutenção e os pedidos do site,
 * e devolve tudo para a tela "Visão do negócio".
 *
 * Como instalar (uma vez só):
 *  1. Na planilha: Extensões > Apps Script. Apague o que estiver lá e cole este código. Salve.
 *  2. No topo, escolha a função "configurar" e clique em Executar. Autorize com a sua conta Google.
 *     Ela cria as abas e mostra a CHAVE do app na aba "Config".
 *  3. Implantar > Nova implantação > tipo "App da Web".
 *     Executar como: Eu. Quem pode acessar: Qualquer pessoa. Implantar.
 *  4. Copie o endereço do App da Web (termina em /exec) e cole no app, em Ajustes > Sistema geral, junto com a chave.
 */
const ABAS = {
  OS: ['id', 'num', 'data', 'status', 'origem', 'modo', 'cliente', 'telefone', 'cpf_cnpj', 'endereco', 'impressora', 'marca', 'modelo', 'serie', 'defeito', 'servicos', 'deslocamento', 'pecas', 'total', 'orcamento_enviado', 'aprovado_em', 'concluido_em', 'recibo_num', 'garantia_ate', 'atualizado', 'json'],
  Vendas: ['id', 'num', 'data', 'origem', 'cliente', 'telefone', 'itens', 'total', 'pagamento', 'recibo_num', 'garantia_ate', 'atualizado', 'json'],
  Recibos: ['id', 'num', 'data', 'tipo', 'referente', 'cliente', 'telefone', 'total', 'pagamento', 'garantia_ate', 'assinado', 'atualizado', 'json'],
  Estoque_Mov: ['id', 'data', 'tipo', 'categoria', 'descricao', 'qtd', 'valor_unit', 'origem', 'obs', 'atualizado', 'marca', 'modelo', 'cor', 'subcat'],
  Pedidos_Site: ['id', 'recebido', 'nome', 'telefone', 'bairro', 'marca', 'modelo', 'problema', 'detalhes', 'periodo', 'atendimento', 'status'],
  Metas: ['mes', 'indicador', 'meta'],
  Locacoes: ['id', 'num', 'status', 'tipo_estabelecimento', 'cliente', 'cpf_cnpj', 'responsavel', 'telefone', 'email', 'endereco', 'impressoras', 'qtd_impressoras', 'valor_mensal', 'inicio', 'prazo_meses', 'vencimento_dia', 'contrato_assinado', 'atualizado', 'json'],
  Avaliacoes: ['id', 'recebido', 'recibo_id', 'referente', 'cliente', 'nota', 'comentario', 'origem'],
  Apagados: ['id', 'tipo', 'quando']
};
const COM_JSON = ['OS', 'Vendas', 'Recibos', 'Locacoes'];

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
  if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); p.setProperty('CHAVE', k); }
  const c = ss.getSheetByName('Config') || ss.insertSheet('Config', 0);
  c.getRange('A1:B3').setValues([['Chave do app', k], ['Onde colar', 'No app: Ajustes > Sistema geral'], ['Não apague as abas', 'O app usa os nomes delas']]);
  c.getRange('A1:A3').setFontWeight('bold'); c.autoResizeColumns(1, 2);
  const def = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  return k;
}

const chave = () => PropertiesService.getScriptProperties().getProperty('CHAVE');
const saida = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function doGet(e) {
  if (!e || !e.parameter || e.parameter.chave !== chave()) return saida({ ok: false, erro: 'chave' });
  return saida({ ok: true, dados: tudo() });
}

function doPost(e) {
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.acao === 'pedido_site') return saida(novoPedido(d.pedido || {}));
    if (d.acao === 'avaliacao') return saida(novaAvaliacao(d.avaliacao || {}));
    if (d.chave !== chave()) return saida({ ok: false, erro: 'chave' });
    if (d.acao === 'sync') {
      ['OS', 'Vendas', 'Recibos', 'Estoque_Mov', 'Locacoes'].forEach(aba => { if (d[aba] && d[aba].length) gravar(aba, d[aba]); });
      if (d.Apagados && d.Apagados.length) apagar(d.Apagados);
      if (d.Metas) gravarMetas(d.Metas);
      if (d.Avaliacoes && d.Avaliacoes.length) gravar('Avaliacoes', d.Avaliacoes);
      if (d.Pedidos && d.Pedidos.length) gravar('Pedidos_Site', d.Pedidos, true);
    }
    return saida({ ok: true, dados: tudo() });
  } catch (err) {
    return saida({ ok: false, erro: String(err) });
  } finally { lock.releaseLock(); }
}

// Grava ou atualiza linhas pela coluna "id". parcial = só muda as colunas enviadas.
function gravar(aba, objs, parcial) {
  const sh = SpreadsheetApp.getActive().getSheetByName(aba), cols = ABAS[aba];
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
const valor = v => v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 49000);

function apagar(lista) {
  const ss = SpreadsheetApp.getActive(), ap = ss.getSheetByName('Apagados');
  const mapa = { os: 'OS', venda: 'Vendas', recibo: 'Recibos', mov: 'Estoque_Mov', locacao: 'Locacoes' };
  lista.forEach(a => {
    const aba = mapa[a.tipo]; if (!aba) return;
    removerLinhas(aba, id => id === a.id);
    if (a.tipo === 'venda') removerLinhas('Estoque_Mov', id => String(id).indexOf('venda:' + a.id + ':') === 0);
    ap.appendRow([a.id, a.tipo, a.quando || new Date().toISOString()]);
  });
}
function removerLinhas(aba, teste) {
  const sh = SpreadsheetApp.getActive().getSheetByName(aba);
  if (sh.getLastRow() < 2) return;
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
  const corta = v => String(v || '').slice(0, 600);
  const id = 'site-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
  gravar('Pedidos_Site', [{ id, recebido: new Date().toISOString(), nome: corta(p.nome), telefone: corta(p.telefone), bairro: corta(p.bairro), marca: corta(p.marca), modelo: corta(p.modelo), problema: corta(p.problema), detalhes: corta(p.detalhes), periodo: corta(p.periodo), atendimento: corta(p.atendimento), status: 'novo' }]);
  return { ok: true, id };
}

// Avaliação do cliente (página avaliar.html). Uma por recibo: responder de novo substitui.
function novaAvaliacao(a) {
  const corta = (v, n) => String(v || '').slice(0, n || 200);
  const nota = parseInt(a.nota, 10), rid = corta(a.recibo_id, 60).replace(/[^\w-]/g, '');
  if (!(nota >= 1 && nota <= 5) || !rid) return { ok: false, erro: 'dados' };
  gravar('Avaliacoes', [{ id: 'av-' + rid, recebido: new Date().toISOString(), recibo_id: rid, referente: corta(a.referente), cliente: corta(a.cliente, 80), nota: nota, comentario: corta(a.comentario, 600), origem: 'link' }]);
  return { ok: true };
}

function linhas(aba) {
  const sh = SpreadsheetApp.getActive().getSheetByName(aba), cols = ABAS[aba];
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues().filter(l => l[0] !== '').map(l => { const o = {}; cols.forEach((c, j) => o[c] = l[j] instanceof Date ? l[j].toISOString() : l[j]); return o; });
}
function tudo() {
  const r = {};
  Object.keys(ABAS).forEach(aba => {
    const ls = linhas(aba);
    r[aba] = COM_JSON.indexOf(aba) >= 0 ? ls.map(l => { try { return JSON.parse(l.json); } catch (e) { return null; } }).filter(Boolean) : ls;
  });
  return r;
}
