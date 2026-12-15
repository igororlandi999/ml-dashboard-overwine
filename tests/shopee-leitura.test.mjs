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

describe('textos da Shopee', () => {
  const f = {
    pedidos: { vendas: 3, escrowFinal: 1, escrowProvisorio: 1, semEscrow: 1 },
    liquidoFinal: 78.12, liquidoProvisorio: 160.5,
    custos: { comissao: 27.98, taxaServico: 11.98, taxaTransacao: 3.6, comissaoAfiliados: 0, cupomVendedor: 0, freteVendedor: 0, reembolsoDevolucao: 0, ajustes: 0, impostos: 0 },
    bancadoPelaShopee: { cupomShopee: 10, descontoShopee: 0, moedas: 0, subsidioFrete: 10.2 },
    devolucoes: { pedidos: 0 }, liquidoCompleto: null,
  };
  test('financeiro: separa final de provisório, lista taxas, não promete líquido incompleto', () => {
    const m = montar(CONTAS, ['alemmar-shopee']);
    const t = m.textoFinanceiroShopee({ 'alemmar-shopee': { metodo: 'escrow_shopee', shopee: f } });
    assert.match(t, /1 com repasse final \(R\$ 78,12\)/);
    assert.match(t, /provisório/);
    assert.match(t, /1 ainda sem repasse/);
    assert.match(t, /comissão R\$ 27,98/);
    assert.match(t, /Líquido do período indisponível/);
    assert.equal(m.textoFinanceiroShopee({ 'overwine-ml': { metodo: 'estimado_taxas_da_conta' } }), '');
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
