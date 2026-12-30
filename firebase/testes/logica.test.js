import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../../faltas/logica.js';
import { esperada, usadas } from './versao.js';

const exp = { inicio: '08:00', fim: '17:30', dias: [1, 2, 3, 4, 5] }, lim = { amarelo: 2, vermelho: 4, chegada: 1 };

test('horas de expediente ignoram noite e fim de semana', () => {
  assert.equal(L.horasUteis(new Date(2026, 11, 18, 17), new Date(2026, 11, 21, 9), exp), 1.5); // sexta 17h a segunda 9h, com saída às 17h30
  assert.equal(L.horasUteis(new Date(2026, 11, 19, 10), new Date(2026, 11, 20, 10), exp), 0);
});
test('alertas', () => {
  const f = { etapa: 'previsao', etapaDesde: new Date(2026, 11, 21, 9) };
  assert.equal(L.alerta(f, new Date(2026, 11, 21, 10, 59), lim, exp), '');
  assert.equal(L.alerta(f, new Date(2026, 11, 21, 11), lim, exp), 'amarelo');
  assert.equal(L.alerta(f, new Date(2026, 11, 21, 13), lim, exp), 'vermelho');
  const c = { etapa: 'chegada', previsao: '2026-12-21' };
  // 21/12 é segunda: amarela desde a sexta, o dia útil anterior, até o próprio dia.
  for (const [dia, cor] of [[17, ''], [18, 'amarelo'], [20, 'amarelo'], [21, 'amarelo'], [22, 'vermelho']]) assert.equal(L.alerta(c, new Date(2026, 11, dia, 0, 1), lim, exp), cor, `dia ${dia}`);
  assert.equal(L.alerta(c, new Date(2026, 11, 21, 23, 59), lim, exp), 'amarelo');
  assert.equal(L.alertaChegada({ etapa: 'cliente', previsao: '2026-12-23' }, new Date(2026, 11, 22, 9), lim, exp), 'amarelo'); assert.equal(L.alertaChegada({ etapa: 'cliente', previsao: '2026-12-23' }, new Date(2026, 11, 21, 9), lim, exp), '');
  assert.equal(L.alertaChegada({ etapa: 'previsao', previsao: '2026-12-01' }, new Date(2026, 11, 22), lim, exp), ''); assert.equal(L.alertaChegada({ etapa: 'chegada', previsao: null }, new Date(), lim, exp), '');
});
test('previsão: em qualquer nota aberta sem chegada, e a fila em ordem de data', () => {
  const acao = f => L.acoesDa(f).filter(([, a]) => a.todos).map(([, a]) => a.botao);
  for (const etapa of ['cliente', 'chegada', 'envio', 'devolucao']) { assert.deepEqual(acao({ etapa, previsao: null }), ['Informar previsão']); assert.deepEqual(acao({ etapa, previsao: '2026-12-30' }), ['Alterar previsão']); assert.deepEqual(acao({ etapa, previsao: '2026-12-30', chegouEm: new Date() }), []); }
  assert.deepEqual(acao({ etapa: 'previsao', previsao: '2026-12-30' }), ['Informar previsão']);
  const p = { previsao: '2026-12-30' }; for (const etapa of ['cliente', 'chegada', 'envio', 'devolucao']) { assert.equal(L.dataPrevista({ etapa, ...p }), p.previsao); assert.equal(L.dataPrevista({ etapa, ...p, chegouEm: new Date() }), null); }
  for (const etapa of ['previsao', 'avisar', 'finalizado', 'cancelado', 'anulada']) assert.equal(L.dataPrevista({ etapa, ...p }), null);
  for (const etapa of ['avisar', 'finalizado', 'cancelado', 'anulada']) assert.deepEqual(acao({ etapa, previsao: null }), []);
  const fila = [{ id: 1, etapa: 'chegada', previsao: null }, { id: 2, etapa: 'chegada', previsao: '2027-01-05' }, { id: 3, etapa: 'previsao', previsao: '2026-12-01' }, { id: 4, etapa: 'cliente', previsao: '2026-12-31' }];
  assert.deepEqual(L.porPrevisao(fila).map(f => f.id), [4, 2, 1, 3]);
});
test('CSV: separadores, aspas, acentos e zeros à esquerda', () => {
  assert.deepEqual(L.lerCSV('\ufeffa;b\r\n"x;1";"diz ""oi"""\r\n'), [['a', 'b'], ['x;1', 'diz "oi"']]);
  const r = L.analisarCatalogo('SKU,Nome,Marca\n00123,Lâmpada,Philips\n,sem,x\n9,,x\n');
  assert.deepEqual(r.itens, [['00123', 'Lâmpada', 'Philips']]);
  assert.equal(r.avisos.semSku, 1); assert.equal(r.avisos.semNome, 1);
  assert.equal(L.decodificar(new Uint8Array([0x4c, 0xe2, 0x6d])), 'Lâm');
});
test('catálogo: repetidos, marcas iguais e SKU estragado', () => {
  const r = L.analisarCatalogo('Código;Descrição;Marca\n1;A;NIKE\n2;B;Nike\n3;C;Nike\n1;A2;nike\n7,89E+12;D;\n');
  assert.equal(r.itens.length, 4);
  assert.deepEqual(r.itens[0], ['1', 'A2', 'Nike']);
  assert.deepEqual(r.avisos.repetidos, ['1']); assert.equal(r.avisos.semMarca, 1);
  assert.deepEqual(r.avisos.cientifico, ['7,89E+12']);
  assert.equal(r.avisos.marcasUnificadas.length, 1);
  assert.throws(() => L.analisarCatalogo('a;b\n1;2'), /SKU, Nome e Marca/);
});
test('juntar produtos: mantém os antigos, atualiza e usa a grafia de marca já cadastrada', () => {
  const r = L.juntarCatalogo([['1', 'A', 'Nike'], ['2', 'B', '']], [['2', 'B2', 'NIKE'], ['3', 'C', 'Puma'], ['1', 'A', 'nike']]);
  assert.deepEqual(r, { itens: [['1', 'A', 'Nike'], ['2', 'B2', 'Nike'], ['3', 'C', 'Puma']], novos: 1, atualizados: 1 });
});
test('20 mil produtos: blocos abaixo de 1 MB e busca rápida', () => {
  const itens = Array.from({ length: 20000 }, (_, i) => [String(i).padStart(6, '0'), `Produto de iluminação número ${i} ção`.repeat(2), 'Marca ' + i % 50]);
  const b = L.emBlocos(itens);
  assert.ok(b.every(x => Buffer.byteLength(x) < 1e6)); assert.deepEqual(b.flatMap(x => JSON.parse(x)), itens);
  const idx = L.indexar(itens), t = performance.now();
  assert.equal(L.buscarProdutos(idx, '000042')[0].sku, '000042');
  assert.ok(L.buscarProdutos(idx, 'iluminacao 777').length > 0);
  assert.ok(performance.now() - t < 200);
});
test('lista da marca soma o mesmo SKU', () => {
  const t = L.listaDaMarca('Philips', [{ sku: '1', produto: 'A', quantidade: 2 }, { sku: '1', produto: 'A', quantidade: 3 }, { sku: '2', produto: 'B', quantidade: 1 }]);
  assert.match(t, /1 - A: 5 un\./); assert.match(t, /2 - B: 1 un\./);
});
test('marcas aguardadas: a mais próxima primeiro', () => {
  const f = (marca, previsao, quantidade) => ({ etapa: 'chegada', marca, previsao, quantidade });
  const r = L.chegadasPorMarca([f('B', null, 1), f('A', '2026-12-30', 2), f('C', '2026-12-28', 1), f('a', '2026-12-29', 3)]);
  assert.deepEqual(r.map(g => [g.nome, g.proxima, g.unidades]), [['C', '2026-12-28', 1], ['A', '2026-12-29', 5], ['B', null, 1]]);
});
test('situação explicada para a logística em todas as etapas', () => {
  const textos = Object.keys(L.ETAPAS).map(etapa => L.situacao({ etapa, previsao: null }));
  assert.equal(new Set(textos).size, textos.length);
  assert.match(L.situacao({ etapa: 'chegada', previsao: '2026-12-30' }), /30\/12\/2026/);
  assert.match(L.situacao({ etapa: 'cliente', previsao: null, chegouEm: new Date() }), /chegou/);
});
test('setor de compras depende de ser EPI', () => {
  assert.equal(L.setorDe({ etapa: 'previsao' }), 'compras');
  assert.equal(L.setorDe({ etapa: 'chegada', epi: true }), 'compras_epi');
  assert.equal(L.setorDe({ etapa: 'cliente', epi: true }), 'atendimento');
  assert.equal(L.setorDe({ etapa: 'cliente', epi: true }, 'chegada'), 'compras_epi');
});
test('número da nota é o mesmo escrito de várias formas', () => {
  for (const n of ['48210', ' 48210 ', 'NF 48210', 'nf-e 000.048.210', 'NFe48210', 'NF: 48.210', 'Nota 48210', 'nº 48210', '000048210']) assert.equal(L.limparNota(n), '48210', n);
  for (const n of ['TESTE 1', '48210-1', 'A48210']) assert.equal(L.limparNota(n), n);
  assert.equal(L.limparNota('NF'), 'NF'); assert.equal(L.limparNota('  '), ''); assert.equal(L.limparNota('000'), '0');
});
test('arquivos da página com a mesma versão (senão: npm run versao)', () => {
  assert.deepEqual(usadas(), Array(4).fill(esperada()));
});
test('estoques: dono da nota, situação e lista por estoque', () => {
  assert.equal(L.setorDe({ etapa: 'envio' }), 'separacao'); assert.equal(L.setorDe({ etapa: 'envio', estoque: 'separacao_es' }), 'separacao_es');
  assert.equal(L.setorDe({ etapa: 'chegada', estoque: 'separacao_es' }), 'compras'); assert.equal(L.donoDe({ estoque: 'separacao_sc' }, 'separacao'), 'separacao_sc');
  assert.match(L.situacao({ etapa: 'envio', estoque: 'separacao_sc' }), /^Separação SC vai/); assert.match(L.situacao({ etapa: 'envio' }), /^Separação vai/);
  const a = { sku: '1', produto: 'A', quantidade: 2 }, b = { ...a, quantidade: 3, estoque: 'separacao_es' };
  assert.equal(L.listaDaMarca('X', [a, b, b]), 'X: previsão de chegada\n\nSeparação:\n• 1 - A: 2 un.\n\nSeparação ES:\n• 1 - A: 6 un.');
  assert.equal(L.listaDaMarca('X', [b, b]), 'X: previsão de chegada\n\n• 1 - A: 6 un.');
  for (const s of L.COM_FILA) assert.ok(L.SETORES[s]);
  assert.deepEqual(L.registraEm({ setor: 'atendimento' }), ['separacao_es', 'separacao_sc']); assert.deepEqual(L.registraEm({ setor: 'separacao_es' }), ['separacao_es']); assert.deepEqual(L.registraEm({ setor: 'geral', admin: true }), L.ESTOQUES);
  assert.deepEqual(L.registraEm({ setor: 'logistica' }), L.ESTOQUES);
  for (const setor of ['compras', 'compras_epi']) assert.deepEqual(L.registraEm({ setor }), []);
});
test('envio para outro setor: destinos e etapa de entrada', () => {
  assert.deepEqual(L.destinos({ etapa: 'devolucao', aberta: true }), ['separacao', 'separacao_es', 'separacao_sc', 'compras', 'compras_epi', 'atendimento']);
  assert.deepEqual(L.destinos({ etapa: 'previsao', aberta: true }), ['separacao', 'separacao_es', 'separacao_sc', 'compras_epi', 'atendimento']);
  assert.deepEqual(L.destinos({ etapa: 'chegada', epi: true, aberta: true }), ['separacao', 'separacao_es', 'separacao_sc', 'compras', 'atendimento']);
  assert.deepEqual(L.destinos({ etapa: 'envio', aberta: true }), ['separacao_es', 'separacao_sc', 'compras', 'compras_epi', 'atendimento']);
  assert.deepEqual(L.destinos({ etapa: 'envio', estoque: 'separacao_sc', aberta: true }), ['separacao', 'separacao_es', 'compras', 'compras_epi', 'atendimento']);
  assert.deepEqual(L.destinos({ etapa: 'finalizado', aberta: false }), []);
  assert.equal(L.entradaEm({ etapa: 'chegada' }, 'compras_epi'), 'chegada'); assert.equal(L.entradaEm({ etapa: 'devolucao' }, 'compras'), 'previsao');
  assert.equal(L.entradaEm({ etapa: 'previsao' }, 'separacao'), 'envio'); assert.equal(L.entradaEm({ etapa: 'envio' }, 'atendimento'), 'cliente');
});
test('ações mudam quando o produto já chegou', () => {
  const ids = f => L.acoesDa(f).map(a => a[0]);
  assert.deepEqual(ids({ etapa: 'cliente' }), ['previsao_informada', 'chegou_antes', 'cliente_aguarda', 'cliente_nao_aguarda']);
  assert.deepEqual(ids({ etapa: 'cliente', chegouEm: new Date() }), ['solicitar_envio', 'ja_enviado', 'cliente_nao_aguarda']);
  assert.deepEqual(ids({ etapa: 'finalizado' }), []);
});
test('prazo real da marca', () => {
  assert.match(L.prazoDaMarca({ chegadas: 4 }), /poucos dados/);
  assert.equal(L.prazoDaMarca({ chegadas: 5, somaDias: 40, comPrevisao: 5, atrasos: 2, somaAtraso: 6 }),
    'Prazo real da marca: 8 dias em média; atrasou em 40% das vezes (3 dias)');
});
test('CSV baixado não executa fórmula no Excel', () => {
  assert.match(L.paraCSV([['=1+1', 5, 'a"b']]), /"'=1\+1";"5";"a""b"/);
});
test('resumo', () => {
  const d = new Date(2026, 11, 21, 9), base = { quantidade: 1, sku: '1', produto: 'A', marca: 'X', criadoEm: d, aberta: false };
  const r = L.resumir([{ ...base, etapa: 'finalizado', respondidaEm: new Date(2026, 11, 21, 12), primeiraPrevisao: '2026-12-22', chegouEm: new Date(2026, 11, 24) },
    { ...base, etapa: 'cancelado', marca: 'x' }, { ...base, etapa: 'anulada' }], new Date(2026, 11, 25), lim, exp);
  assert.equal(r.total, 2); assert.equal(r.respostaMedia, 3); assert.equal(r.cancelamentos, .5);
  assert.deepEqual(r.marcas, [{ nome: 'X', faltas: 2, unidades: 2, cancelados: 1, atrasos: 1 }]);
});
