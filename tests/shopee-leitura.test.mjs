/**
 * Shopee nas telas existentes: regra de venda (espelho do backend), status,
 * cancelamento, filtro, proxy do ML sem conta Shopee, logística Full da
 * Shopee separada do Full do ML, e os textos de financeiro (repasse por
 * pedido) e de saúde da integração. Dados FICTÍCIOS.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(join(raiz, 'index.html'), 'utf8');

function extrairFuncao(nome) {
  const marca = 'function ' + nome + '(';
  const ini = html.indexOf(marca);
  assert.notEqual(ini, -1, 'funcao ' + nome + ' nao encontrada em index.html');
  let k = html.indexOf('(', ini), par = 0;
  for (; k < html.length; k++) {
    if (html[k] === '(') par++;
    else if (html[k] === ')') { par--; if (par === 0) break; }
  }
  const i = html.indexOf('{', k);
  let nivel = 0;
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') nivel++;
    else if (html[j] === '}') { nivel--; if (nivel === 0) return html.slice(ini, j + 1); }
  }
  throw new Error('funcao ' + nome + ' nao fecha');
}
function extrairConstante(nome) {
  const ini = html.indexOf('const ' + nome + ' = ');
  assert.notEqual(ini, -1, 'constante ' + nome + ' nao encontrada');
  let nivel = 0;
  for (let j = ini; j < html.length; j++) {
    const c = html[j];
    if (c === '{' || c === '[' || c === '(') nivel++;
    else if (c === '}' || c === ']' || c === ')') nivel--;
    else if (c === ';' && nivel === 0) return html.slice(ini, j + 1);
  }
  throw new Error('constante ' + nome + ' nao fecha');
}

function montar(contas, selecao) {
  const fonte = [
    'const CONTAS_DISPONIVEIS = arguments[0];',
    "const CONTA_LEGADA = 'overwine-ml';",
    'let SELECAO = arguments[1];',
    "function selecaoLegada() { return SELECAO.length === 1 && SELECAO[0] === CONTA_LEGADA; }",
    'function contaNome(id) { return id; }',
    extrairFuncao('escHtml'),
    extrairFuncao('contaComoVendaAmazon'),
    extrairConstante('STATUS_VENDA_SHOPEE'),
    extrairFuncao('contaComoVendaShopee'),
    extrairConstante('ROTULO_STATUS_SHOPEE'),
    extrairFuncao('contaComoVenda'),
    extrairFuncao('pedidoAmazon'),
    extrairFuncao('pedidoShopee'),
    extrairFuncao('pedidoForaDoML'),
    extrairFuncao('pedidoPago'),
    extrairFuncao('pedidoCancelado'),
    extrairFuncao('filtroStatusPedido'),
    extrairFuncao('badgeStatusShopee'),
    extrairFuncao('odLogisticaInfo'),
    extrairFuncao('contaInfo'),
    extrairFuncao('contasParaProxy'),
    extrairFuncao('contaEhAmazon'),
    extrairFuncao('contaEhShopee'),
    extrairFuncao('canalCurto'),
    extrairFuncao('selecaoTemMercadoLivre'),
    extrairFuncao('selecaoTemShopee'),
    extrairFuncao('soShopeeNaSelecao'),
    extrairFuncao('canaisForaDoMLDaSelecao'),
    extrairFuncao('textoFinanceiroShopee'),
    extrairFuncao('textoAtualizacaoShopee'),
    'return { contaComoVenda, contaComoVendaShopee, pedidoPago, pedidoCancelado, filtroStatusPedido, badgeStatusShopee, odLogisticaInfo, contasParaProxy, selecaoTemMercadoLivre, selecaoTemShopee, soShopeeNaSelecao, canaisForaDoMLDaSelecao, textoFinanceiroShopee, textoAtualizacaoShopee };',
  ].join('\n');
  return new Function(fonte)(contas, selecao);
}
const CONTAS = [
  { id: 'overwine-ml', empresa: 'alemmar', canal: 'ml', legada: true },
  { id: 'alemmar-amazon', empresa: 'alemmar', canal: 'amazon' },
  { id: 'alemmar-shopee', empresa: 'alemmar', canal: 'shopee' },
];

describe('regra de venda da Shopee', () => {
  test('espelha STATUS_VENDA_SHOPEE do backend (src/lib/status-venda.ts)', () => {
    const m = montar(CONTAS, ['alemmar-shopee']);
    const VENDA = ['ready_to_ship', 'processed', 'retry_ship', 'shipped', 'to_confirm_receive', 'completed', 'to_return'];
    const FORA = ['unpaid', 'pending', 'in_cancel', 'cancelled', 'desconhecido', 'status_novo'];
    for (const s of VENDA) { assert.equal(m.contaComoVenda('shopee:' + s), true, s); assert.equal(m.contaComoVendaShopee('shopee:' + s), true); }
    for (const s of FORA) assert.equal(m.contaComoVenda('shopee:' + s), false, s);
    // ML e Amazon intactos; status sem prefixo nunca vira venda Shopee.
    assert.equal(m.contaComoVenda('paid'), true);
    assert.equal(m.contaComoVenda('shipped'), false);
    assert.equal(m.contaComoVenda('amazon:pending'), true);
  });
  test('cancelado, filtro "Pagos" e selo', () => {
    const m = montar(CONTAS, ['alemmar-shopee']);
    const c = { status: 'shopee:cancelled', canal: 'shopee' };
    const v = { status: 'shopee:completed', canal: 'shopee' };
    const u = { status: 'shopee:unpaid', canal: 'shopee' };
    assert.equal(m.pedidoCancelado(c), true);
    assert.equal(m.pedidoCancelado(v), false);
    assert.equal(m.filtroStatusPedido(v, 'paid'), true);
    assert.equal(m.filtroStatusPedido(u, 'paid'), false);
    assert.equal(m.filtroStatusPedido(c, 'cancelled'), true);
    assert.match(m.badgeStatusShopee('shopee:to_confirm_receive'), /Entregue \(a confirmar\)/);
    assert.match(m.badgeStatusShopee('shopee:cancelled'), /badge closed/);
    // ML continua na igualdade estrita.
    assert.equal(m.pedidoCancelado({ status: 'cancelled' }), true);
  });
});

describe('canal Shopee na seleção', () => {
  test('proxy do ML nunca recebe a Shopee; Shopee sozinha não tem ML', () => {
    const so = montar(CONTAS, ['alemmar-shopee']);
    assert.deepEqual(so.contasParaProxy(), []);
    assert.equal(so.selecaoTemMercadoLivre(), false);
    assert.equal(so.soShopeeNaSelecao(), true);
    assert.deepEqual(so.canaisForaDoMLDaSelecao(), ['Shopee']);
    const mix = montar(CONTAS, ['overwine-ml', 'alemmar-amazon', 'alemmar-shopee']);
    assert.deepEqual(mix.contasParaProxy(), ['overwine-ml']);
    assert.equal(mix.selecaoTemMercadoLivre(), true);
    assert.equal(mix.soShopeeNaSelecao(), false);
    assert.deepEqual(mix.canaisForaDoMLDaSelecao(), ['Amazon', 'Shopee']);
    assert.equal(montar(CONTAS, ['overwine-ml']).selecaoTemShopee(), false);
  });
  test('Full da Shopee é dela: nunca vira o Full do ML', () => {
    const m = montar(CONTAS, ['alemmar-shopee']);
    assert.match(m.odLogisticaInfo('shopee_full').desc, /Full da Shopee/);
    assert.equal(m.odLogisticaInfo('shopee_vendedor').tag, 'PROPRIO');
    assert.match(m.odLogisticaInfo('fulfillment').desc, /Mercado Envios Full/);
  });
});

describe('receita por produto na seleção mista', () => {
  test('avisa que a Shopee não está contemplada; só Shopee e só ML não recebem o aviso', () => {
    const rodar = (temShp, soShp) => {
      const els = { 'receita-meta': { textContent: '' }, 'chart-receita-produto': { innerHTML: '' } };
      new Function('els', 'temShp', 'soShp', [
        'const document = { getElementById: id => els[id] };',
        "function gdrGet() { return { label: 'Dezembro 2026', from: '2026-12-01', toEfetivo: '2026-12-31' }; }",
        'function soShopeeNaSelecao() { return soShp; }', 'function selecaoTemShopee() { return temShp; }',
        "function renderReceitaProdutoShopee(el) { el.innerHTML = 'shopee'; }",
        'const periodoData = [];',
        'try {', extrairFuncao('renderChartReceitaProduto'), 'renderChartReceitaProduto(); } catch (e) { /* o resto do grafico nao importa aqui */ }',
      ].join('\n'))(els, temShp, soShp);
      return els['receita-meta'].textContent;
    };
    assert.match(rodar(true, false), /sem a Shopee/);
    assert.doesNotMatch(rodar(false, false), /Shopee/);
    assert.doesNotMatch(rodar(true, true), /sem a Shopee/);
  });
});

describe('distribuição de anúncios sem catálogo', () => {
  test('catálogo vazio não vira "1 anúncios"', () => {
    const el = { innerHTML: '' };
    const rodar = (itens, soShp) => new Function('allItems', 'soShp', 'el', [
      'const document = { getElementById: () => el };',
      'function soShopeeNaSelecao() { return soShp; }',
      extrairFuncao('renderStatusChart'), "renderStatusChart('x');",
    ].join('\n'))(itens, soShp, el);
    rodar([], true);
    assert.match(el.innerHTML, /Cat\u00e1logo da Shopee n\u00e3o integrado/);
    rodar([], false);
    assert.match(el.innerHTML, /Sem an\u00fancios/);
  });
});

describe('textos da Shopee', () => {
  const f = {
    pedidos: { vendas: 3, escrowFinal: 1, escrowProvisorio: 1, semEscrow: 1 },
    liquidoFinal: 78.12, liquidoProvisorio: 160.5,
    custos: { comissao: 27.98, taxaServico: 11.98, taxaTransacao: 3.6, comissaoAfiliados: 0, cupomVendedor: 0, freteVendedor: 0, reembolsoDevolucao: 0, ajustes: 0, impostos: 0 },
    bancadoPelaShopee: { cupomShopee: 10, descontoShopee: 0, moedas: 0, subsidioFrete: 10.2 },
    devolucoes: { pedidos: 0 }, liquidoCompleto: null,
    repasses: { lido: true, vendasLiberadas: 1, vendasPendentes: 1, vendasSemInformacao: 1, liquidoConfirmado: 78.12, brutoConfirmado: 99.9, liquidoAReceber: 160.5, pendentesSemValor: 0 },
  };
  test('financeiro: confirmado, a receber e sem informação separados; taxas listadas; nada previsto vira recebido', () => {
    const m = montar(CONTAS, ['alemmar-shopee']);
    const t = m.textoFinanceiroShopee({ 'alemmar-shopee': { metodo: 'escrow_shopee', shopee: f } });
    assert.match(t, /1 com repasse liberado \(R\$\u00a078,12, confirmado\)/);
    assert.match(t, /1 a receber \(R\$\u00a0160,50 previstos pela Shopee, ainda n\u00e3o recebidos\)/);
    assert.match(t, /1 ainda sem repasse/);
    assert.match(t, /comiss\u00e3o R\$\u00a027,98/);
    assert.match(t, /L\u00edquido do per\u00edodo indispon\u00edvel/);
    // Descontos bancados pela Shopee: exibidos com a limitacao declarada (homologacao 16/12/2026).
    const comBanc = m.textoFinanceiroShopee({ 'alemmar-shopee': { shopee: { ...f, bancadoPelaShopee: { cupomShopee: 10, descontoShopee: 0, moedas: 0.5, subsidioFrete: 3 } } } });
    assert.match(comBanc, /Bancado pela Shopee .*R\$\u00a010,50 .*pode diferir do Seller Center, ainda em valida\u00e7\u00e3o/);
    const nunca = m.textoFinanceiroShopee({ 'alemmar-shopee': { shopee: { ...f, repasses: { lido: false } } } });
    assert.match(nunca, /ainda n\u00e3o foram lidos/);
    assert.doesNotMatch(nunca, /160/);
    assert.equal(m.textoFinanceiroShopee({ 'overwine-ml': { metodo: 'estimado_taxas_da_conta' } }), '');
  });
  test('sem nenhuma venda com repasse consultado, tarifas aparecem como não informadas, nunca como zero', () => {
    // Situação real do sandbox (16/12): 4 vendas a enviar, todas a receber, nenhuma com escrow.
    const m = montar(CONTAS, ['alemmar-shopee']);
    const semEscrow = { ...f, pedidos: { vendas: 4, escrowFinal: 0, escrowProvisorio: 0, semEscrow: 4 },
      custos: { comissao: 0, taxaServico: 0, taxaTransacao: 0 },
      repasses: { lido: true, vendasLiberadas: 0, vendasPendentes: 4, vendasSemInformacao: 0, liquidoConfirmado: 0, brutoConfirmado: 0, liquidoAReceber: 950, pendentesSemValor: 0 } };
    const t = m.textoFinanceiroShopee({ 'alemmar-shopee': { shopee: semEscrow } });
    assert.match(t, /Comiss\u00e3o e taxas ainda n\u00e3o informadas/);
    assert.doesNotMatch(t, /comiss\u00e3o R\$/);
    assert.match(t, /4 a receber \(R\$\u00a0950,00/);
  });
  test('saúde: autorização perdida vira alerta', () => {
    const m = montar(CONTAS, ['alemmar-shopee']);
    const ok = m.textoAtualizacaoShopee({ autorizada: true, reautorizacaoNecessaria: false, pedidosLidosAte: '2026-12-10T15:00:00Z', ultimoPasso: { ok: true } });
    assert.equal(ok.alerta, false);
    const ruim = m.textoAtualizacaoShopee({ 'alemmar-shopee': { autorizada: false, reautorizacaoNecessaria: true } });
    assert.equal(ruim.alerta, true);
    assert.match(ruim.curto, /autorização da loja precisa ser refeita/);
    assert.deepEqual(m.textoAtualizacaoShopee(null), { curto: '', longo: '', alerta: false });
  });
});

describe('o que não muda', () => {
  test('nenhuma chamada nova ao proxy do ML para pedido Shopee e nenhum emoji novo', () => {
    assert.match(extrairFuncao('enrichOrderDetail'), /pedidoShopee\(order\)/);
    const shopee = html.split('\n').filter(l => /shopee/i.test(l)).join('\n');
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(shopee));
  });
});

describe('ranking de produtos da Shopee a partir dos pedidos', () => {
  const montarRanking = (pedidos, emMemoria = true) => new Function('allOrders', 'emMemoria', [
    'function pedidosEmMemoria() { return emMemoria; }',
    "function brtStartOfDay(d) { return new Date(d + 'T00:00:00-03:00'); }",
    "function brtEndOfDay(d) { return new Date(d + 'T23:59:59.999-03:00'); }",
    'function dentroDoPeriodo(iso, ini, fim) { const t = new Date(iso); return t >= ini && t <= fim; }',
    extrairFuncao('contaComoVendaAmazon'), extrairFuncao('contaComoVenda'), extrairFuncao('pedidoShopee'),
    extrairFuncao('rankingProdutosShopee'),
    'return rankingProdutosShopee;',
  ].join('\n'))(pedidos, emMemoria);
  const it = (sku, id, var_, qtd, preco, titulo = 'Vinho ' + sku) => ({ quantity: qtd, unit_price: preco, item: { id, title: titulo, seller_sku: sku, variation_id: var_ } });
  const ped = (id, status, dia, itens, canal = 'shopee') => ({ id, status, canal, date_created: dia + 'T12:00:00-03:00', order_items: itens });
  const PEDS = [
    ped('S1', 'shopee:completed', '2026-12-02', [it('21004', '100', null, 2, 99.9), it('21003', '200', '7', 1, 189.9)]),
    ped('S2', 'shopee:shipped', '2026-12-03', [it('21004', '100', null, 1, 89.9, 'Vinho Arcos 750ml (promo)')]),
    ped('S3', 'shopee:cancelled', '2026-12-04', [it('21004', '100', null, 5, 99.9)]),
    ped('S4', 'shopee:unpaid', '2026-12-04', [it('21003', '200', '7', 3, 189.9)]),
    ped('S5', 'shopee:completed', '2026-12-05', [{ quantity: 1, unit_price: null, item: { id: '300', title: 'Sem SKU', seller_sku: null, variation_id: '9' } }]),
    ped('S6', 'shopee:completed', '2026-11-20', [it('21004', '100', null, 4, 99.9)]),
    ped(77, 'paid', '2026-12-02', [it('21004', 'MLB1', null, 9, 100)], 'ml'),
  ];
  test('so vendas da Shopee no periodo; receita = preco x quantidade por item; SKU agrupa', () => {
    const r = montarRanking(PEDS)('2026-12-01', '2026-12-31');
    assert.equal(r.disponivel, true);
    const por = Object.fromEntries(r.linhas.map(l => [l.chave, l]));
    assert.deepEqual(Object.keys(por).sort(), ['item:300|9', 'sku:21003', 'sku:21004']);
    assert.equal(por['sku:21004'].unidades, 3);
    assert.equal(por['sku:21004'].pedidos, 2);
    assert.equal(por['sku:21004'].receita, Math.round((2 * 99.9 + 89.9) * 100) / 100);
    assert.equal(por['sku:21003'].unidades, 1);
    // Item sem preco: conta unidade, fica fora da receita e declara.
    assert.equal(por['item:300|9'].receita, 0);
    assert.equal(por['item:300|9'].semPreco, 1);
    assert.equal(por['item:300|9'].precoMedio, null);
  });
  test('sem historico em memoria: indisponivel, nunca lista vazia como "sem vendas"', () => {
    assert.deepEqual(montarRanking(PEDS, false)('2026-12-01', '2026-12-31'), { disponivel: false, motivo: 'aguarda_historico', linhas: [] });
  });
});
