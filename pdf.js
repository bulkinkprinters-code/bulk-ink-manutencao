// pdf.js: monta os PDFs (checklist, orçamento, OS e recibo) no mesmo visual dos modelos da Bulk Ink Express.
(function () {
const NAVY = '#0B1F3A', GREY = '#5f6b78', LINE = '#b9c7d6', SOFT = '#f2f7fb', ROW = '#dde5ee', YEL = '#FFD200';
const SEC = ['#00AEEF', '#7a4fd6', '#EC008C', '#ff8a00', '#0B1F3A', '#00AEEF', '#7a4fd6', '#EC008C'];
const W = 210, ML = 12, CW = W - 24, BOTTOM = 280;

// As fontes padrão do PDF só têm letras do português/latim. Troca o resto.
const t = s => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/ /g, ' ').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF·]/g, '');
const brl = v => (v === null || v === undefined || v === '' || isNaN(v)) ? '' :
  'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBR = iso => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const dataExtenso = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${y}`; };

function extenso(v) {
  v = Math.round(Number(v || 0) * 100) / 100;
  const r = Math.floor(v), c = Math.round((v - r) * 100);
  const u = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const d = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const h = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const ate999 = n => {
    if (n === 100) return 'cem';
    const p = [], C = Math.floor(n / 100), R = n % 100;
    if (C) p.push(h[C]);
    if (R) p.push(R < 20 ? u[R] : d[Math.floor(R / 10)] + (R % 10 ? ' e ' + u[R % 10] : ''));
    return p.join(' e ');
  };
  const num = n => {
    if (!n) return 'zero';
    const mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), resto = n % 1000, partes = [];
    if (mi) partes.push(mi === 1 ? 'um milhão' : ate999(mi) + ' milhões');
    if (mil) partes.push(mil === 1 ? 'mil' : ate999(mil) + ' mil');
    let s = partes.join(' ');
    if (resto) s += (s ? ((resto < 100 || resto % 100 === 0) ? ' e ' : ' ') : '') + ate999(resto);
    return s;
  };
  const reais = r ? (r === 1 ? 'um real' : num(r) + ((r % 1e6 === 0) ? ' de reais' : ' reais')) : '';
  const cent = c ? (c === 1 ? 'um centavo' : num(c) + ' centavos') : '';
  return reais && cent ? `${reais} e ${cent}` : (reais || cent || 'zero reais');
}

function gradiente(doc, x, y, w, h) {
  const stops = [[0, [0, 174, 239]], [0.36, [122, 79, 214]], [0.68, [236, 0, 140]], [1, [255, 138, 0]]];
  const n = 80;
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    let k = 0; while (k < stops.length - 2 && p > stops[k + 1][0]) k++;
    const [p0, c0] = stops[k], [p1, c1] = stops[k + 1], f = (p - p0) / (p1 - p0);
    doc.setFillColor(...c0.map((v, j) => Math.round(v + (c1[j] - v) * f)));
    doc.rect(x + w * i / n, y, w / n + 0.15, h, 'F');
  }
}

class Doc {
  constructor(cfg, logo) {
    this.doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    this.cfg = cfg || {}; this.logo = logo; this.y = 12;
    this.doc.setLineHeightFactor(1.25);
  }
  font(size, bold, color) { const d = this.doc; d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(color || NAVY); return d; }
  topo() {
    const d = this.doc, c = this.cfg;
    if (this.logo) d.addImage(this.logo, 'PNG', ML, 10, 50, 9.95);
    else { this.font(15, true); d.text(t(c.nome || 'Bulk Ink Express'), ML, 18); }
    const r = W - ML;
    this.font(9, true).text('Assistência técnica EcoTank', r, 12.5, { align: 'right' });
    this.font(7.8, false).text(t(`${c.cidade || 'São Luís - MA'} · WhatsApp ${c.tel || '(98) 98728-9223'}`), r, 16.3, { align: 'right' });
    const l3 = [c.cnpj ? 'CNPJ ' + c.cnpj : '', c.endereco || '', c.email || ''].filter(Boolean).join(' · ');
    if (l3) this.font(7.8, false).text(t(l3), r, 20, { align: 'right' });
    gradiente(d, ML, 23.5, CW, 1.3);
    this.y = 28;
  }
  titulo(txt, meta = [], sub = '') {
    this.topo();
    const d = this.doc;
    this.font(20, true).text(t(txt), ML, this.y + 8);
    meta.forEach((m, i) => this.font(8.8, i === 0).text(t(m), W - ML, this.y + 3.5 + i * 4.3, { align: 'right' }));
    this.y += 11.5;
    if (sub) { this.font(8.8, false, GREY).text(t(sub), ML, this.y + 1); this.y += 4; }
    this.y = Math.max(this.y, 28 + 4.5 + meta.length * 4.3);
    this.y += 0.5;
  }
  novaPagina() { this.doc.addPage(); this.topo(); this.y += 2; }
  garante(h) { if (this.y + h > BOTTOM) this.novaPagina(); }
  // Bloco cinza com campos "Rótulo: valor" e linha embaixo. linhas = [[ [rotulo, valor, peso], ... ], ...]
  campos(linhas) {
    const d = this.doc, h = linhas.length * 7 + 3;
    this.garante(h);
    d.setFillColor(SOFT); d.roundedRect(ML, this.y, CW, h, 1.6, 1.6, 'F');
    linhas.forEach((cols, i) => {
      const tot = cols.reduce((s, c) => s + (c[2] || 1), 0), gap = 4, util = CW - 8 - gap * (cols.length - 1);
      let x = ML + 4; const by = this.y + 2 + i * 7 + 5.5;
      cols.forEach(([rot, val, peso]) => {
        const w = util * (peso || 1) / tot;
        this.font(7.6, false).text(t(rot + ':'), x, by - 0.8);
        const lw = d.getTextWidth(t(rot + ':')) + 1.6;
        this.font(9, true);
        const v = d.splitTextToSize(t(val || ''), w - lw)[0] || '';
        d.text(v, x + lw, by - 0.8);
        d.setDrawColor(LINE); d.setLineWidth(0.25); d.line(x, by, x + w, by);
        x += w + gap;
      });
    });
    this.y += h + 3;
  }
  secao(n, txt) {
    this.garante(16);
    const d = this.doc, cy = this.y + 3;
    d.setFillColor(SEC[(n - 1) % SEC.length]); d.circle(ML + 2.8, cy, 2.8, 'F');
    this.font(8.5, true, '#ffffff').text(String(n), ML + 2.8, cy + 1.05, { align: 'center' });
    this.font(11, true).text(t(txt), ML + 7.5, cy + 1.4);
    this.y += 7.2;
  }
  caixa(x, y, marcado, s = 3.2) {
    const d = this.doc;
    d.setDrawColor(NAVY); d.setLineWidth(0.35);
    if (marcado) { d.setFillColor(NAVY); d.roundedRect(x, y, s, s, 0.5, 0.5, 'FD'); d.setDrawColor('#ffffff'); d.setLineWidth(0.5); d.lines([[s * 0.22, s * 0.25], [s * 0.4, -s * 0.55]], x + s * 0.2, y + s * 0.52); }
    else d.roundedRect(x, y, s, s, 0.5, 0.5, 'S');
  }
  // Lista de itens com caixinha, em 2 colunas (preenche a coluna da esquerda primeiro)
  marcas(itens, marcados = []) {
    const d = this.doc, colW = CW / 2 - 3, metade = Math.ceil(itens.length / 2);
    const cols = [itens.slice(0, metade), itens.slice(metade)];
    const alt = col => col.map(it => { this.font(9, false); const l = d.splitTextToSize(t(it.txt), colW - 6); return { ...it, l, h: l.length * 3.7 + (it.extra ? 3.4 : 0) + 1.0 }; });
    const A = alt(cols[0]), B = alt(cols[1]);
    const total = Math.max(A.reduce((s, i) => s + i.h, 0), B.reduce((s, i) => s + i.h, 0));
    this.garante(Math.min(total, 60));
    const y0 = this.y;
    [A, B].forEach((col, ci) => {
      let y = y0; const x = ML + ci * (colW + 6);
      col.forEach(it => {
        this.caixa(x, y + 0.1, marcados.includes(it.i));
        this.font(9, false, '#1a1a1a').text(it.l, x + 5, y + 2.9);
        let yy = y + it.l.length * 3.7;
        if (it.extra) { this.font(7.6, false, GREY).text(t(it.extra), x + 5, yy + 2.4); yy += 3.4; }
        y = yy + 1.0;
      });
    });
    this.y = y0 + total + 1;
  }
  // Tabela no estilo do modelo: cabeçalho azul-marinho, linhas com divisória clara.
  tabela(cols, linhas) {
    const d = this.doc, x0 = ML;
    const cab = () => {
      d.setFillColor(NAVY); d.rect(x0, this.y, CW, 7, 'F');
      let x = x0;
      cols.forEach(c => { this.font(8.5, true, '#ffffff').text(t(c.t), c.a === 'r' ? x + c.w - 2.5 : x + 2.5, this.y + 4.7, { align: c.a === 'r' ? 'right' : 'left' }); x += c.w; });
      this.y += 7;
    };
    this.garante(16); cab();
    linhas.forEach(lin => {
      const celulas = lin.map((cel, i) => {
        const c = typeof cel === 'object' && cel !== null && !Array.isArray(cel) ? cel : { t: cel };
        this.font(9, !!c.b);
        const l = c.caixa !== undefined ? [] : d.splitTextToSize(t(c.t ?? ''), cols[i].w - 5);
        this.font(7.6, false);
        const s = c.s ? d.splitTextToSize(t(c.s), cols[i].w - 5) : [];
        return { ...c, l, sl: s, h: l.length * 3.9 + s.length * 3.3 };
      });
      const h = Math.max(6, ...celulas.map(c => c.h + 2.6));
      if (this.y + h > BOTTOM) { this.novaPagina(); cab(); }
      let x = x0;
      celulas.forEach((c, i) => {
        const al = cols[i].a === 'r', tx = al ? x + cols[i].w - 2.5 : x + 2.5;
        if (c.caixa !== undefined) this.caixa(x + 2.5, this.y + 1.4, c.caixa);
        else this.font(9, !!c.b, c.cor || '#1a1a1a').text(c.l, tx, this.y + 4.1, { align: al ? 'right' : 'left' });
        if (c.sl.length) this.font(7.6, false, GREY).text(c.sl, tx, this.y + 4.1 + c.l.length * 3.9, { align: al ? 'right' : 'left' });
        x += cols[i].w;
      });
      this.y += h;
      d.setDrawColor(ROW); d.setLineWidth(0.3); d.line(x0, this.y, x0 + CW, this.y);
    });
    this.y += 3;
  }
  // Caixa tracejada com texto
  quadro(txt, rot = '', minH = 10) {
    const d = this.doc;
    this.font(9, false);
    const corpo = d.splitTextToSize(t(txt || ''), CW - 8);
    const h = Math.max(minH, (rot ? 4.3 : 0) + corpo.length * 3.8 + 4);
    this.garante(h + 2);
    d.setDrawColor(LINE); d.setLineWidth(0.4); d.setLineDashPattern([1.2, 1], 0);
    d.roundedRect(ML, this.y, CW, h, 1.6, 1.6, 'S'); d.setLineDashPattern([], 0);
    let y = this.y + 4.3;
    if (rot) { this.font(8.6, true).text(t(rot), ML + 4, y); y += 4.3; }
    if (corpo.length && corpo[0]) this.font(9, false, '#1a1a1a').text(corpo, ML + 4, y);
    this.y += h + 2.5;
  }
  totais(linhas, total, rotTotal = 'VALOR TOTAL') {
    const d = this.doc, h = linhas.length * 5.6 + 14;
    this.garante(h + 2);
    d.setFillColor(NAVY); d.roundedRect(ML, this.y, CW, h, 2, 2, 'F');
    let y = this.y + 6;
    linhas.forEach(([r, v]) => { this.font(9.5, false, '#ffffff').text(t(r), ML + 5, y); d.text(t(v || 'R$ ______'), W - ML - 5, y, { align: 'right' }); y += 5.6; });
    d.setDrawColor('#4a5d78'); d.setLineWidth(0.3); d.line(ML + 5, y - 2.6, W - ML - 5, y - 2.6);
    this.font(12.5, true, '#ffffff').text(t(rotTotal), ML + 5, y + 3.6);
    this.font(13, true, YEL).text(t(total || 'R$ ________'), W - ML - 5, y + 3.6, { align: 'right' });
    this.y += h + 4;
  }
  lista(itens) {
    itens.forEach(it => {
      this.font(8.6, false, '#333333');
      const l = this.doc.splitTextToSize(t(it), CW - 6);
      this.garante(l.length * 3.8 + 1);
      this.doc.setFillColor(NAVY); this.doc.circle(ML + 1.6, this.y + 1.4, 0.6, 'F');
      this.doc.text(l, ML + 4, this.y + 2.6);
      this.y += l.length * 3.8 + 0.6;
    });
    this.y += 2;
  }
  // Garantia do recibo: uma faixa por item (verde = coberto até a data), o que cobre / não cobre lado a lado e como usar.
  garantia(rec) {
    const d = this.doc, venda = rec.tipo === 'venda', servico = g => !venda && !(g.dias > 0);
    const com = rec.garantias.filter(g => g.dias > 0), semServ = rec.garantias.some(servico);
    const faixas = rec.garantias.filter(g => !servico(g)).map(g => {
      const ok = g.dias > 0;
      this.font(10, true); const l = d.splitTextToSize(t(g.desc), 108);
      this.font(7.8, false); const s = ok && g.extra ? d.splitTextToSize(t(g.extra), 108) : [];
      return { ok, l, s, dir: ok ? 'Válida até ' + dataBR(g.ate) : 'Sem garantia', sub: ok ? `${g.dias} dias a partir de ${dataBR(rec.data)}` : '', h: Math.max(13, l.length * 4.3 + s.length * 3.4 + 6) };
    });
    if (!com.length && !venda) faixas.push({ ok: false, l: ['Nenhuma peça foi trocada neste atendimento'], s: ['A garantia vale para peças trocadas. Serviço de manutenção geral não tem garantia.'], dir: 'Sem garantia', sub: '', h: 14 });
    const colW = (CW - 6) / 2;
    const prep = itens => { this.font(8.6, false); return itens.map(x => d.splitTextToSize(t(x), colW - 5)); };
    const soPeca = com.every(g => /^Peça/.test(g.desc));
    const cobre = prep(venda ? ['Defeito de fabricação ou de funcionamento do produto.', 'A garantia do fabricante, quando houver, soma-se a esta (CDC, art. 50).'] : [soPeca ? 'Defeito da peça trocada.' : 'Defeito nos itens listados acima.']);
    const nao = prep([...(semServ ? ['Serviço de manutenção geral: mão de obra, limpeza, desentupimento, reset e ajustes.'] : []),
      'Mau uso, queda ou transporte inadequado.', 'Tinta de má qualidade ou não recomendada.', 'Ligação em tensão errada.', 'Conserto ou abertura por terceiros.', 'Desgaste natural de peças e consumíveis.']);
    const alt = c => 5.5 + c.reduce((s, l) => s + l.length * 3.7 + 0.8, 0), hCols = Math.max(alt(cobre), alt(nao));
    this.garante(Math.min(8 + faixas.reduce((s, f) => s + f.h + 2, 0) + (com.length ? hCols + 14 : 0), 150));
    this.font(12, true).text('Garantia', ML, this.y + 4.4); this.y += 7.5;
    faixas.forEach(f => {
      this.garante(f.h + 2);
      const cor = f.ok ? '#0d7a3b' : GREY, meio = this.y + f.h / 2;
      d.setFillColor(f.ok ? '#e3f6ea' : '#eef1f4'); d.roundedRect(ML, this.y, CW, f.h, 1.6, 1.6, 'F');
      const y0 = meio - (f.l.length * 4.3 + f.s.length * 3.4) / 2 + 3.3;
      this.font(10, true, '#1a1a1a').text(f.l, ML + 5, y0);
      if (f.s.length) this.font(7.8, false, GREY).text(f.s, ML + 5, y0 + f.l.length * 4.3 - 0.2);
      this.font(11.5, true, cor).text(t(f.dir), W - ML - 5, f.sub ? meio - 0.3 : meio + 1.4, { align: 'right' });
      if (f.sub) this.font(7.8, false, '#333333').text(t(f.sub), W - ML - 5, meio + 4, { align: 'right' });
      this.y += f.h + 2;
    });
    if (!com.length) { this.y += 2; return; }
    this.garante(hCols + 14); this.y += 1;
    const y0 = this.y;
    [['O que a garantia cobre', cobre, '#0d7a3b'], ['O que a garantia não cobre', nao, '#b13030']].forEach(([tit, itens, cor], i) => {
      const x = ML + i * (colW + 6); let y = y0;
      this.font(9.2, true, cor).text(t(tit), x, y + 3.2); y += 5.5;
      itens.forEach(l => { d.setFillColor(cor); d.circle(x + 1, y + 1.5, 0.6, 'F'); this.font(8.6, false, '#333333').text(l, x + 3.6, y + 2.6); y += l.length * 3.7 + 0.8; });
    });
    this.y = y0 + hCols + 1.5;
    const datas = [...new Set(com.map(g => g.ate))];
    this.font(8.8, true).text('Como usar:', ML, this.y + 3); const lw = d.getTextWidth('Como usar:') + 1.6;
    this.font(8.8, false, '#1a1a1a').text(t(`chame no WhatsApp ${this.cfg.tel || '(98) 98728-9223'} ${datas.length === 1 ? 'até ' + dataBR(datas[0]) : 'dentro do prazo de cada item'} e apresente este recibo (nº ${num(rec.num)}).`), ML + lw, this.y + 3);
    this.y += 7;
  }
  // assinaturas = [{img, rot, sub}]
  assinaturas(lista) {
    const d = this.doc;
    if (this.y + 25 > 286) this.novaPagina();
    const y = Math.max(this.y + 1, Math.min(this.y + 8, 286 - 25));
    const n = lista.length, w = n === 1 ? 80 : (CW - 20) / 2;
    lista.forEach((a, i) => {
      const x = n === 1 ? (W - w) / 2 : ML + i * (w + 20);
      if (a.img) {
        try {
          const p = d.getImageProperties(a.img), maxW = w - 10, maxH = 14;
          let iw = maxW, ih = iw * p.height / p.width; if (ih > maxH) { ih = maxH; iw = ih * p.width / p.height; }
          d.addImage(a.img, 'PNG', x + (w - iw) / 2, y + 15.2 - ih, iw, ih);
        } catch (e) {}
      }
      d.setDrawColor(NAVY); d.setLineWidth(0.3); d.line(x, y + 16, x + w, y + 16);
      this.font(8.4, true).text(t(a.rot), x + w / 2, y + 19.6, { align: 'center' });
      if (a.sub) this.font(7.4, false, GREY).text(t(a.sub), x + w / 2, y + 22.8, { align: 'center' });
    });
    this.y = y + 25;
  }
  rodape(txt) {
    const d = this.doc, n = d.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      d.setPage(i);
      this.font(7.6, true).text(t(txt), W / 2, 289, { align: 'center' });
      if (n > 1) this.font(7, false, GREY).text(`Página ${i} de ${n}`, W - ML, 289, { align: 'right' });
      if (this.cfg.assTec !== false && TEC.rub) { try { this.doc.addImage(TEC.rub, 'PNG', W - ML - 16, 279, 16, 16 * 219 / 598); } catch (e) {} }
      this.font(6, false, GREY).text(t('Dados pessoais usados só para este atendimento, a garantia e as obrigações fiscais (LGPD, Lei 13.709/2018). Para corrigir ou apagar, fale conosco no WhatsApp.'), W / 2, 293, { align: 'center' });
    }
  }
  // Quadros com números (relatório). arr = [[rótulo, valor, detalhe], ...], 4 por linha
  kpis(arr) {
    const d = this.doc, por = 4, gap = 3, w = (CW - gap * (por - 1)) / por, h = 17;
    for (let i = 0; i < arr.length; i += por) {
      this.garante(h + 3);
      arr.slice(i, i + por).forEach(([r, v, s], j) => {
        const x = ML + j * (w + gap);
        d.setFillColor(SOFT); d.roundedRect(x, this.y, w, h, 1.6, 1.6, 'F');
        d.setFillColor(SEC[(i + j) % SEC.length]); d.rect(x, this.y + 2.5, 0.9, h - 5, 'F');
        this.font(7.4, false, GREY).text(d.splitTextToSize(t(r), w - 5)[0], x + 3.5, this.y + 4.8);
        this.font(12, true).text(d.splitTextToSize(t(v), w - 5)[0], x + 3.5, this.y + 10.6);
        if (s) this.font(7, false, GREY).text(d.splitTextToSize(t(s), w - 5)[0], x + 3.5, this.y + 14.6);
      });
      this.y += h + 3;
    }
  }
  // Fotos em grade, 2 por linha, com legenda embaixo. lista = [{src, leg}]
  fotos(lista) {
    const d = this.doc, gap = 4, w = (CW - gap) / 2, maxH = 92;
    for (let i = 0; i < lista.length; i += 2) {
      const par = lista.slice(i, i + 2).map(f => {
        try { const p = d.getImageProperties(f.src); let iw = w, ih = w * p.height / p.width; if (ih > maxH) { ih = maxH; iw = ih * p.width / p.height; } return { ...f, iw, ih }; } catch (e) { return null; }
      }).filter(Boolean);
      if (!par.length) continue;
      const h = Math.max(...par.map(f => f.ih)) + 6;
      this.garante(h + 2);
      par.forEach((f, j) => {
        const x = ML + j * (w + gap);
        try { d.addImage(f.src, /^data:image\/png/.test(f.src) ? 'PNG' : 'JPEG', x + (w - f.iw) / 2, this.y, f.iw, f.ih); } catch (e) {}
        if (f.leg) this.font(7.6, false, GREY).text(t(f.leg), x + w / 2, this.y + f.ih + 3.8, { align: 'center' });
      });
      this.y += h + 2;
    }
  }
  blob() { return this.doc.output('blob'); }
}

// ===== Dados fixos dos formulários (iguais ao checklist em PDF) =====
const CK = {
  s1: ['Luzes de papel e tinta piscando juntas', 'Mensagem de erro no PC/celular', 'Liga, faz barulho e para', 'Não liga ou desliga sozinha', 'Imprime com falhas ou listras antes do erro', 'Caiu, foi transportada ou recebeu tinta paralela'],
  s2: ['Fonte/tomada e cabo de força OK', 'Desligar 2 min e religar', 'Retirar papel e verificar folhas presas', 'Objeto estranho na entrada/saída (clipe, grampo)', 'Travas de transporte retiradas', 'Tanques com tinta acima do mínimo'],
  s3: ['Leitura do contador das almofadas', 'Carro desliza livre, sem atrito', 'Correia, engrenagens e encoder limpos e íntegros', 'Teste de bocais (nozzle check)', 'Ar ou vazamento nas mangueiras', 'Almofadas encharcadas ou tinta vazando embaixo', 'Sensor de papel / alavanca OK', 'Placa sem oxidação ou cheiro de queimado'],
  s4: [
    ['Contador das almofadas cheio', 'Reset das almofadas (+ troca/limpeza se encharcadas)', 'R$ 80 a 120', 'Contador de tinta cheio. Zera o contador e libera a impressora.'],
    ['Papel ou objeto travando o carro', 'Desobstrução e ajuste', 'R$ 80 a 130', 'Retirada de papel ou objeto preso e ajuste do carro.'],
    ['Cabeça entupida / ar nas mangueiras', 'Limpeza e desentupimento', 'R$ 120 a 180', 'Cabeça, mangueiras e tanques, com teste de impressão.'],
    ['Cabeça danificada', 'Troca da cabeça (peça R$ 300,00 + mão de obra)', 'R$ 400 a 450', 'Peça R$ 300,00 + mão de obra R$ 100,00 a 150,00.'],
    ['Correia, encoder ou engrenagem', 'Troca de peça mecânica', '', ''],
    ['Placa / fonte', 'Reparo ou troca eletrônica', '', '']
  ]
};

const equipTxt = e => [e?.impressora, e?.marca, e?.modelo].filter(Boolean).join(' · ');
const servicos = os => [
  ...(os.s4 || []).map(s => ({ causa: CK.s4[s.i][0], servico: CK.s4[s.i][1], desc: CK.s4[s.i][3], valor: s.valor })),
  ...(os.outros || []).filter(o => o.servico || o.causa || o.valor).map(o => ({ causa: o.causa || 'Outro', servico: o.servico || o.causa || 'Outro serviço', desc: '', valor: o.valor }))
];
const soma = arr => arr.reduce((s, v) => s + (Number(v) || 0), 0);
const totalOS = os => soma([...servicos(os).map(s => s.valor), os.modo === 'visita' ? os.deslocamento : 0, os.pecas]);
const num = n => String(n || 0).padStart(4, '0');
const MARCA = 'Bulk Ink Express · Especialista em impressoras de tanque · São Luís - MA';
// Assinatura pronta do técnico (assinatura-tecnico.png) e rubrica (rubrica-tecnico.png), carregadas pelo app em TEC.
const TEC = { sig: null, rub: null }, TEC_NOME = 'Paulo Sergio Lisboa de Oliveira Filho';
const usaTec = cfg => cfg.assTec !== false && !!TEC.sig;
const assinaturaEmpresa = cfg => ({ img: usaTec(cfg) ? TEC.sig : (cfg.assinatura || null), rot: `${cfg.responsavel || TEC_NOME} · Técnico responsável`, sub: [cfg.nome || 'Bulk Ink Express', cfg.cnpj ? 'CNPJ ' + cfg.cnpj : ''].filter(Boolean).join(' · ') });

function checklist(os, cfg, logo) {
  const P = new Doc(cfg, logo);
  P.titulo('Checklist de diagnóstico', [`OS nº ${num(os.num)}`, `Data: ${dataBR(os.data)}`], 'Luzes piscando, "erro de serviço" ou impressora que liga e trava. Marque cada item na ordem.');
  const c = os.cliente || {}, e = os.equip || {};
  P.campos([[['Cliente', c.nome, 1.4], ['Telefone', c.tel, 1], ['Data', dataBR(os.data), 0.7]],
            [['Impressora', equipTxt(e), 1.4], ['Nº de série', e.serie, 1], ['OS nº', num(os.num), 0.7]]]);
  const mk = (arr, extra = {}) => arr.map((txt, i) => ({ i, txt, extra: extra[i] }));
  P.secao(1, 'Sintomas relatados');
  P.marcas(mk(CK.s1, { 2: 'indica carro ou papel travado' }), os.s1);
  if (os.defeito) P.quadro(os.defeito, 'Problema informado pelo cliente:', 8);
  P.secao(2, 'Verificações iniciais (sem abrir)');
  P.marcas(mk(CK.s2), os.s2);
  P.secao(3, 'Diagnóstico técnico');
  P.marcas(mk(CK.s3, { 0: `% atual: ${os.contador || '______'}`, 3: `resultado: ${os.nozzle || '______'}` }), os.s3);
  P.secao(4, 'Causa provável e serviço indicado');
  const sel = Object.fromEntries((os.s4 || []).map(s => [s.i, s.valor]));
  const linhas = CK.s4.map(([causa, serv], i) => [{ caixa: i in sel }, causa, serv, { t: i in sel ? brl(sel[i]) : '' }]);
  (os.outros || []).filter(o => o.causa || o.servico || o.valor).forEach(o => linhas.push([{ caixa: true }, 'Outro: ' + (o.causa || ''), o.servico || '', brl(o.valor)]));
  if (!(os.outros || []).some(o => o.causa || o.servico)) linhas.push([{ caixa: false }, 'Outro: __________________', '', '']);
  P.tabela([{ t: '', w: 8 }, { t: 'Causa encontrada', w: 62 }, { t: 'Serviço', w: 86 }, { t: 'Valor (R$)', w: 30, a: 'r' }], linhas);
  P.secao(5, 'Atendimento e aprovação');
  const st = os.status || '';
  P.marcas([
    { i: 0, txt: 'Cliente trouxe a impressora (sem taxa)' },
    { i: 1, txt: `Visita no local · deslocamento ${os.modo === 'visita' && os.deslocamento ? brl(os.deslocamento) : 'R$ ______'}` },
    { i: 2, txt: `Orçamento aprovado · total ${['aprovada', 'concluida'].includes(st) ? brl(totalOS(os)) : 'R$ ______'}` },
    { i: 3, txt: 'Orçamento recusado' },
    { i: 4, txt: 'Teste de impressão final OK' },
    { i: 5, txt: 'Peça substituída devolvida ao cliente' }
  ], [os.modo === 'trouxe' ? 0 : -1, os.modo === 'visita' ? 1 : -1, ['aprovada', 'concluida'].includes(st) ? 2 : -1, st === 'recusada' ? 3 : -1, os.teste ? 4 : -1, os.devolvida ? 5 : -1]);
  P.quadro(os.obs || '', 'Observações:', 9);
  P.assinaturas([assinaturaEmpresa(cfg), { rot: 'Cliente', sub: c.nome || '' }]);
  P.rodape('Orçamento sem compromisso · Garantia de 90 dias nas peças trocadas · Peça velha devolvida · ' + (cfg.nome || 'Bulk Ink Express'));
  return P.blob();
}

function orcamento(os, cfg, logo) {
  const P = new Doc(cfg, logo);
  const validade = Number(cfg.validade || 7);
  P.titulo('Orçamento de serviço', [`Nº ${num(os.num)}`, `Data: ${dataBR(os.orcData || os.data)}`, `Validade: ${validade} dias`]);
  const c = os.cliente || {}, e = os.equip || {};
  P.campos([[['Cliente', c.nome, 1.4], ['Telefone', c.tel, 1]],
            [['Endereço / bairro', c.endereco, 1.4], ['Impressora', equipTxt(e), 1]],
            [['Marca', e.marca, 1.4], ['Modelo / Nº de série', [e.modelo, e.serie ? 'série ' + e.serie : ''].filter(Boolean).join(' · '), 1]]]);
  let n = 1;
  P.secao(n++, 'Defeito relatado');
  const sint = (os.s1 || []).map(i => CK.s1[i]);
  P.quadro([os.defeito, sint.length ? 'Sintomas: ' + sint.join('; ') + '.' : ''].filter(Boolean).join('\n'), '', 10);
  if (os.modo === 'visita') {
    P.secao(n++, 'Visita técnica no local');
    P.tabela([{ t: 'Item', w: 146 }, { t: 'Valor', w: 40, a: 'r' }], [
      [{ t: 'Deslocamento do técnico', b: 1, s: 'Ida até o endereço do cliente. Valor conforme o bairro.' }, os.deslocamento ? brl(os.deslocamento) : 'R$ ______'],
      [{ t: 'Análise técnica no local', b: 1, s: 'Avaliação completa para identificar a causa do problema.' }, 'Incluso']
    ]);
  }
  const sv = servicos(os);
  P.secao(n++, 'Análise do técnico');
  P.quadro(sv.map(s => s.causa).filter(Boolean).join('; ') + (os.obs ? (sv.length ? '.\n' : '') + os.obs : ''), 'Causa encontrada:', 10);
  P.secao(n++, 'Serviço indicado');
  const linhas = sv.map(s => [{ t: s.servico, b: 1, s: s.desc }, s.valor ? brl(s.valor) : 'R$ ______']);
  if (!linhas.length) linhas.push([{ t: 'Serviço: ______________________________', b: 1 }, 'R$ ______']);
  P.tabela([{ t: 'Serviço', w: 146 }, { t: 'Valor', w: 40, a: 'r' }], linhas);
  const tl = [];
  if (os.modo === 'visita') tl.push(['Deslocamento', brl(os.deslocamento)]);
  tl.push(['Serviço', brl(soma(sv.map(s => s.valor))) || '']);
  if (os.pecas) tl.push(['Peças', brl(os.pecas)]);
  P.totais(tl, totalOS(os) ? brl(totalOS(os)) : '');
  P.secao(n++, 'Condições');
  P.lista([
    'O serviço só é feito após a sua aprovação. Para aprovar, é só responder este orçamento pelo WhatsApp.',
    os.modo === 'visita' ? 'Se não aprovar, paga apenas o deslocamento.' : 'Prefere trazer a impressora? Sem taxa de deslocamento.',
    `Garantia de ${(cfg.gar && cfg.gar.peca) || 90} dias somente para peças trocadas. Serviços de manutenção geral não têm garantia. Peça substituída devolvida ao cliente.`,
    'Pagamento: Pix, dinheiro ou cartão.' + (cfg.pix ? ' Chave Pix: ' + cfg.pix : '')
  ]);
  P.assinaturas([assinaturaEmpresa(cfg)]);
  P.rodape(MARCA);
  return P.blob();
}

function ordemServico(os, cfg, logo) {
  const P = new Doc(cfg, logo);
  const ST = { aberta: 'Aberta', orcamento: 'Orçamento enviado', aprovada: 'Aprovada · em manutenção', concluida: 'Concluída', recusada: 'Orçamento recusado' };
  P.titulo('Ordem de Serviço', [`OS nº ${num(os.num)}`, `Data: ${dataBR(os.data)}`, `Situação: ${ST[os.status] || ''}`], 'Documento de uso interno.');
  const c = os.cliente || {}, e = os.equip || {};
  P.font(8.6, true).text('Empresa', ML, P.y + 2); P.y += 3.5;
  P.campos([[['Nome', cfg.nome || 'Bulk Ink Express', 1.3], ['CNPJ', cfg.cnpj, 1]],
            [['Contato', [cfg.tel, cfg.email].filter(Boolean).join(' · '), 1.3], ['Endereço', cfg.endereco || cfg.cidade, 1]]]);
  P.font(8.6, true).text('Cliente', ML, P.y + 2); P.y += 3.5;
  P.campos([[['Nome', c.nome, 1.3], ['Telefone', c.tel, 1]],
            [['Endereço', c.endereco, 1.3], ['E-mail', c.email, 1]]]);
  P.font(8.6, true).text('Equipamento', ML, P.y + 2); P.y += 3.5;
  P.campos([[['Impressora', e.impressora, 1], ['Marca', e.marca, 1]],
            [['Modelo', e.modelo, 1], ['Nº de série', e.serie, 1]]]);
  let n = 1;
  P.secao(n++, 'Defeito / problema informado');
  const sint = (os.s1 || []).map(i => CK.s1[i]);
  P.quadro([os.defeito, sint.length ? 'Sintomas: ' + sint.join('; ') + '.' : ''].filter(Boolean).join('\n'), '', 10);
  const diag = [...(os.s2 || []).map(i => CK.s2[i]), ...(os.s3 || []).map(i => CK.s3[i])];
  if (diag.length || os.contador || os.nozzle) {
    P.secao(n++, 'Verificações e diagnóstico');
    P.quadro([diag.join('; ') + (diag.length ? '.' : ''), os.contador ? `Contador das almofadas: ${os.contador}%` : '', os.nozzle ? `Teste de bocais: ${os.nozzle}` : ''].filter(Boolean).join('\n'), '', 8);
  }
  P.secao(n++, 'Serviço e valor');
  const sv = servicos(os);
  const linhas = sv.map(s => [{ t: s.servico, b: 1, s: 'Causa: ' + s.causa }, s.valor ? brl(s.valor) : 'R$ ______']);
  if (os.modo === 'visita') linhas.push([{ t: 'Deslocamento (visita no local)', b: 1 }, os.deslocamento ? brl(os.deslocamento) : 'R$ ______']);
  if (os.pecas) linhas.push([{ t: os.pecasDesc ? 'Peças: ' + os.pecasDesc : 'Peças', b: 1 }, brl(os.pecas)]);
  if (!linhas.length) linhas.push(['A definir', 'R$ ______']);
  P.tabela([{ t: 'Serviço', w: 146 }, { t: 'Valor', w: 40, a: 'r' }], linhas);
  P.totais([], totalOS(os) ? brl(totalOS(os)) : '', 'VALOR DO SERVIÇO');
  if (os.obs) { P.secao(n++, 'Observações'); P.quadro(os.obs, '', 8); }
  P.assinaturas([assinaturaEmpresa(cfg)]);
  P.rodape('Documento interno · ' + MARCA);
  return P.blob();
}

// rec = {num, data, cliente, equip, itens:[{desc, qtd, valor}], total, pagamento, garantia, ref, assinatura}
function recibo(rec, cfg, logo) {
  const P = new Doc(cfg, logo);
  P.titulo('Recibo', [`Nº ${num(rec.num)}`, `Data: ${dataBR(rec.data)}`, rec.ref || '']);
  const c = rec.cliente || {}, e = rec.equip || {};
  P.campos([[['Cliente', c.nome, 1.4], ['Telefone', c.tel, 1]],
            [['CPF/CNPJ', c.doc, 1.4], ['E-mail', c.email, 1]],
            [['Impressora', equipTxt(e), 1.4], ['Nº de série', e.serie, 1]]]);
  const d = P.doc, total = Number(rec.total) || 0;
  P.garante(24);
  d.setFillColor(NAVY); d.roundedRect(ML, P.y, CW, 11, 2, 2, 'F');
  P.font(10, true, '#ffffff').text('VALOR RECEBIDO', ML + 5, P.y + 7.1);
  P.font(14, true, YEL).text(t(total ? brl(total) : 'R$ ________'), W - ML - 5, P.y + 7.4, { align: 'right' });
  P.y += 15;
  const txt = `Recebemos de ${c.nome || '________________________'}${c.doc ? ', CPF/CNPJ ' + c.doc + ',' : ''} a importância de ${total ? brl(total) + ' (' + extenso(total) + ')' : 'R$ ________'}, referente ${rec.tipo === 'venda' ? 'à compra dos itens abaixo' : 'ao serviço abaixo'}${equipTxt(e) && rec.tipo !== 'venda' ? ', realizado na impressora ' + equipTxt(e) + (e.serie ? ' (série ' + e.serie + ')' : '') : ''}.`;
  P.font(9.6, false, '#1a1a1a');
  const l = d.splitTextToSize(t(txt), CW);
  d.text(l, ML, P.y + 3); P.y += l.length * 4.4 + 4;
  const itens = (rec.itens || []).filter(i => i.desc || i.valor);
  const linhas = itens.map(i => [{ t: i.desc, b: 1, s: i.sub || '' }, String(i.qtd || 1), brl((Number(i.valor) || 0) * (Number(i.qtd) || 1))]);
  const somaItens = soma(itens.map(i => (Number(i.valor) || 0) * (Number(i.qtd) || 1)));
  if (itens.length && Math.abs(somaItens - total) > 0.009) linhas.push([{ t: total < somaItens ? 'Desconto' : 'Ajuste', b: 1 }, '', brl(total - somaItens)]);
  if (!linhas.length) linhas.push([{ t: rec.descricao || 'Serviço', b: 1 }, '1', brl(total)]);
  P.tabela([{ t: 'Descrição', w: 128 }, { t: 'Qtd', w: 18, a: 'r' }, { t: 'Valor', w: 40, a: 'r' }], linhas);
  P.totais([['Forma de pagamento', rec.pagamento || '-']], total ? brl(total) : '', 'TOTAL PAGO');
  if (rec.descricao) P.lista([rec.descricao]);
  if (rec.garantias && rec.garantias.length) {
    P.garantia(rec);
  } else if (rec.garantia) P.lista([`Garantia: ${rec.garantia}, a contar desta data.`]);
  P.font(9, false).text(t(`${cfg.cidade || 'São Luís - MA'}, ${dataExtenso(rec.data)}.`), ML, P.y + 3); P.y += 5;
  P.assinaturas([assinaturaEmpresa(cfg), { img: rec.assinatura || null, rot: 'Cliente', sub: (c.nome || '') + (rec.assinadoEm ? ' · assinado no atendimento' : '') }]);
  P.rodape(MARCA);
  return P.blob();
}

function contratoLocacao(l, cfg, logo) {
  const P = new Doc(cfg, logo);
  const imps = l.impressoras || [], total = Number(l.valorFixo) || soma(imps.map(i => i.valor)), ct = l.contrato || {}, dt = ct.data || l.inicio;
  const loc = (l.modalidade || 'locacao') === 'locacao', A = loc ? 'LOCADORA' : 'CONTRATADA', B = loc ? 'LOCATÁRIO' : 'CONTRATANTE', meses = l.prazoMeses || 12;
  P.titulo(loc ? 'Contrato de Locação' : 'Contrato de Manutenção', [`Nº ${num(l.num)}`, `Data: ${dataBR(dt)}`], (l.plano ? l.plano + ' · ' : '') + (loc ? 'Locação de impressoras com manutenção' : 'Plano de manutenção preventiva e corretiva'));
  P.secao(1, 'Partes');
  P.campos([[[loc ? 'Locadora' : 'Contratada', cfg.nome || 'Bulk Ink Express', 1.4], ['CNPJ', cfg.cnpj || '', 1]],
            [['Endereço', [cfg.endereco, cfg.cidade].filter(Boolean).join(' · '), 1.4], ['WhatsApp', cfg.tel, 1]]]);
  P.campos([[[loc ? 'Locatário' : 'Contratante', l.nome, 1.4], ['CNPJ/CPF', l.doc, 1]],
            [['Tipo', l.tipoEst, 0.8], ['Responsável', l.resp, 1.1], ['Telefone', l.tel, 0.9]],
            [['E-mail', l.email, 1], ['Endereço', l.endereco, 1.5]]]);
  P.secao(2, loc ? 'Equipamentos locados' : 'Impressoras atendidas');
  P.tabela([{ t: 'Equipamento', w: 70 }, { t: 'Série / identificação', w: 52 }, { t: loc ? 'Instalação' : 'Início', w: 28, a: 'r' }, { t: 'Mensal', w: 36, a: 'r' }],
    imps.map(i => [{ t: [i.marca, i.modelo].filter(Boolean).join(' ') || 'Impressora', b: 1, s: i.tipo || '' }, { t: i.serie || '-', s: [i.patrimonio, i.contador != null ? 'contador inicial ' + i.contador : ''].filter(Boolean).join(' · ') }, dataBR(i.instalacao), l.valorFixo ? 'no plano' : brl(i.valor)]));
  P.secao(3, 'Valores e prazo');
  const lin = [['Início', dataBR(l.inicio)], ['Prazo', `${meses} meses · ${imps.length} impressora(s)`], ['Vencimento', `todo dia ${l.vencDia || 10}`]];
  if (l.franquia) lin.push(['Franquia', `${Number(l.franquia).toLocaleString('pt-BR')} páginas por mês`]);
  if (l.franquia && l.excedente) lin.push(['Página excedente', brl(l.excedente)]);
  lin.push(['Total do contrato', `${brl(total * meses)}${l.franquia ? ' + excedentes' : ''}`]);
  P.totais(lin, brl(total), 'VALOR MENSAL');
  if (l.beneficios) P.quadro(l.beneficios, 'O que está incluso');
  P.secao(4, 'Cláusulas');
  const tinta = l.tinta === 'locatario'
    ? `Tinta e papel: são por conta do ${B}. Usar somente tinta original ou indicada pela ${A}; defeito causado por tinta não indicada não é coberto.`
    : `Tinta: a tinta é fornecida pela ${A} e está inclusa na mensalidade${l.franquia ? ', dentro da franquia mensal' : ''}. O papel é por conta do ${B}.`;
  const folha = l.franquia ? ` A mensalidade cobre até ${Number(l.franquia).toLocaleString('pt-BR')} páginas por mês, somando todas as impressoras. As páginas além da franquia${l.excedente ? ` são cobradas a ${brl(l.excedente)} cada` : ' são cobradas à parte'}, pela leitura do contador feita pela ${A} no fim de cada mês.` : '';
  const cl = loc ? [
    `Objeto: a ${A} aluga ao ${B} os equipamentos listados acima, que continuam sendo propriedade da ${A}.`,
    `Prazo: ${meses} meses a partir de ${dataBR(l.inicio)}. Ao final, renova-se automaticamente por períodos iguais, salvo aviso por escrito de qualquer das partes com 30 dias de antecedência.`,
    `Pagamento: o ${B} paga ${brl(total)} (${extenso(total)}) por mês, até o dia ${l.vencDia || 10}, por Pix ou boleto. O primeiro mês é pago na instalação. Em caso de atraso: multa de 2% e juros de 1% ao mês.${folha}`,
    `Manutenção: a manutenção preventiva e corretiva é feita pela ${A}, sem custo extra. Defeito por uso normal: conserto ou troca do equipamento por outro equivalente em até 24 horas úteis após o chamado.`,
    tinta,
    `Cuidados: o ${B} deve usar os equipamentos corretamente, mantê-los no endereço de instalação e não pode emprestar, sublocar, abrir ou mandar consertar por terceiros. Danos por mau uso, queda, líquidos, tensão errada ou furto são cobrados à parte.`,
    `Devolução: ao fim do contrato, os equipamentos são devolvidos no mesmo estado, salvo o desgaste natural do uso. A ${A} retira os equipamentos no endereço de instalação.`,
    `Cancelamento: qualquer parte pode cancelar com aviso de 30 dias.${l.multa ? ` Cancelamento antes do fim do prazo pelo ${B}: multa de ${l.multa}.` : ''} Falta de pagamento por mais de 30 dias permite à ${A} retirar os equipamentos.`
  ] : [
    `Objeto: a ${A} presta manutenção preventiva e corretiva nas impressoras do ${B} listadas acima, que continuam sendo do ${B}.`,
    `Prazo: ${meses} meses a partir de ${dataBR(l.inicio)}. Ao final, renova-se automaticamente por períodos iguais, salvo aviso por escrito de qualquer das partes com 30 dias de antecedência.`,
    `Pagamento: o ${B} paga ${brl(total)} (${extenso(total)}) por mês, até o dia ${l.vencDia || 10}, por Pix ou boleto. Em caso de atraso: multa de 2% e juros de 1% ao mês. Com mais de 30 dias de atraso, o atendimento fica suspenso até a regularização.`,
    `Atendimento: a mão de obra dos serviços do plano está inclusa. Peças, tintas e consertos de danos por mau uso, queda, líquidos ou tensão errada são orçados e cobrados à parte, só com aprovação do ${B}.`,
    `Garantia: os serviços feitos têm garantia de 90 dias, conforme o Código de Defesa do Consumidor.`,
    `Cancelamento: qualquer parte pode cancelar com aviso de 30 dias.${l.multa ? ` Cancelamento antes do fim do prazo pelo ${B}: multa de ${l.multa}.` : ''}`
  ];
  cl.push(...(l.obs ? [`Condições extras: ${l.obs}`] : []), `Foro: fica eleito o foro da comarca de ${cfg.cidade || 'São Luís - MA'} para resolver qualquer questão deste contrato.`);
  cl.forEach((c, i) => {
    P.font(8.5, false, '#1a1a1a');
    const txt = `${i + 1}. ${c}`, linhas = P.doc.splitTextToSize(t(txt), CW);
    P.garante(linhas.length * 3.6 + 1.2); P.font(8.5, false, '#1a1a1a');
    P.doc.text(linhas, ML, P.y + 2.8); P.y += linhas.length * 3.6 + 1.2;
  });
  P.y += 1;
  P.font(9, false).text(t(`${cfg.cidade || 'São Luís - MA'}, ${dataExtenso(dt)}.`), ML, P.y + 3); P.y += 5;
  P.assinaturas([{ ...assinaturaEmpresa(cfg), rot: `${A} · ${cfg.nome || 'Bulk Ink Express'}` }, { img: ct.assinatura || null, rot: B, sub: [l.resp, l.nome].filter(Boolean).join(' · ') + (ct.assinadoEm ? ' · assinado digitalmente' : '') }]);
  P.rodape(MARCA);
  return P.blob();
}

// Laudo de teste de peça (cabeça de impressão) ou impressora seminova, com checklist e fotos dos testes.
function laudoTeste(L, cfg, logo) {
  const P = new Doc(cfg, logo), x = L.teste || {}, c = L.cliente || {}, cab = L.tipo === 'cabeca';
  P.titulo(cab ? 'Laudo de teste · Cabeça de impressão' : 'Laudo de teste · Impressora seminova', [`Venda nº ${num(L.num)}`, `Teste: ${dataBR(x.data || L.data)}`],
    cab ? 'Teste dos jatos e de impressão feito antes da entrega.' : 'Verificação completa e teste de impressão feitos antes da entrega.');
  P.campos(cab ? [[['Cliente', c.nome, 1.4], ['Telefone', c.tel, 1], ['Data da venda', dataBR(L.data), 0.8]],
                  [['Peça', L.desc, 1.4], ['Código da cabeça', x.codigo, 1], ['Serve em', x.compat, 0.8]]]
               : [[['Cliente', c.nome, 1.4], ['Telefone', c.tel, 1], ['Data da venda', dataBR(L.data), 0.8]],
                  [['Impressora', L.desc, 1.4], ['Nº de série', x.serie, 1], ['Contador', x.contador ? x.contador + ' pág.' : '', 0.8]],
                  [['Almofadas', x.almofadas !== undefined && x.almofadas !== '' ? x.almofadas + '%' : '', 1], ['Teste feito em', dataBR(x.data), 1]]]);
  P.secao(1, 'Verificações');
  P.marcas((L.lista || []).map((txt, i) => ({ i, txt })), x.ok || []);
  let n = 2;
  if ((L.fotos || []).length) { P.secao(n++, 'Fotos dos testes'); P.fotos(L.fotos); }
  if (x.obs) { P.secao(n++, 'Observações'); P.quadro(x.obs, '', 8); }
  P.assinaturas([assinaturaEmpresa(cfg)]);
  P.rodape(`Testado antes da entrega · Garantia no recibo · ${cfg.nome || 'Bulk Ink Express'}`);
  return P.blob();
}

// Relatório mensal do negócio. R = { mesNome, gerado, kpis: [[rot, valor, detalhe]], blocos: [{ tit, cols, linhas, vazio, lista, texto }] }
function relatorioMensal(R, cfg, logo) {
  const P = new Doc(cfg, logo);
  P.titulo('Relatório mensal', [R.mesNome, `Gerado em ${dataBR(R.gerado)}`], 'Visão geral do negócio: serviços, vendas, locações e notas fiscais do mês.');
  P.kpis(R.kpis || []);
  (R.blocos || []).forEach((b, i) => {
    P.secao(i + 1, b.tit);
    if (b.texto) { P.font(8.8, false, '#333333'); const l = P.doc.splitTextToSize(t(b.texto), CW); P.garante(l.length * 3.8 + 2); P.font(8.8, false, '#333333').text(l, ML, P.y + 2.8); P.y += l.length * 3.8 + 2; }
    if (b.linhas && b.linhas.length) P.tabela(b.cols, b.linhas);
    else if (b.cols) P.quadro(b.vazio || 'Nada neste mês.', '', 8);
    if (b.lista && b.lista.length) P.lista(b.lista);
  });
  P.rodape(`Relatório interno · ${cfg.nome || 'Bulk Ink Express'}`);
  return P.blob();
}

window.BIE_PDF = { TEC, TEC_NOME, checklist, orcamento, ordemServico, recibo, contratoLocacao, laudoTeste, relatorioMensal, CK, servicos, totalOS, brl, dataBR, extenso, num, equipTxt };
})();
