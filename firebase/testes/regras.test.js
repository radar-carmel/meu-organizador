import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { query, where, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore';

let env;
const PERFIS = {
  sep: { nome: 'Sep', setor: 'separacao', admin: false, ativo: true },
  ses: { nome: 'Ses', setor: 'separacao_es', admin: false, ativo: true },
  ssc: { nome: 'Ssc', setor: 'separacao_sc', admin: false, ativo: true },
  com: { nome: 'Com', setor: 'compras', admin: false, ativo: true },
  rec: { nome: 'Rec', setor: 'compras', admin: false, ativo: true, recebe: ['separacao_es'] },
  ate: { nome: 'Ate', setor: 'atendimento', admin: false, ativo: true },
  epi: { nome: 'Epi', setor: 'compras_epi', admin: false, ativo: true },
  log: { nome: 'Log', setor: 'logistica', admin: false, ativo: true },
  adm: { nome: 'Adm', setor: 'geral', admin: true, ativo: true },
  ina: { nome: 'Ina', setor: 'compras', admin: false, ativo: false }
};
const como = u => (u ? env.authenticatedContext(u) : env.unauthenticatedContext()).firestore();
const passado = Timestamp.fromMillis(Date.now() - 864e5);
const agora = serverTimestamp();
const base = { nota: '1', sku: 'S', produto: 'P', marca: 'M', quantidade: 1, observacao: '', foraCatalogo: false,
  etapa: 'previsao', aberta: true, versao: 1, criadoPor: 'sep', criadoNome: 'Sep', criadoEm: agora, etapaDesde: agora,
  previsao: null, primeiraPrevisao: null, respondidaEm: null, chegouEm: null };
const hist = (u, versao, acao, de, para, extra) => ({ versao, acao, etapaDe: de, etapaPara: para, detalhe: '', usuario: u, nome: PERFIS[u]?.nome || 'X', criadoEm: agora, ...extra });

before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-regras', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('../firestore.rules', 'utf8') } }); });
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    for (const [k, v] of Object.entries(PERFIS)) await setDoc(doc(c.firestore(), 'perfis', k), v);
    await setDoc(doc(c.firestore(), 'logins/com'), { email: 'x', uid: 'com' });
  });
});
const semear = (etapa, extra) => env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), 'faltas/f'), { ...base, criadoEm: passado, etapaDesde: passado, etapa, ...extra });
  await setDoc(doc(c.firestore(), 'faltas/f/historico/1'), { versao: 1 });
  await deleteDoc(doc(c.firestore(), 'faltas/f/historico/2'));
});
function criar(u, d = {}, hd = {}) {
  const db = como(u), b = writeBatch(db);
  b.set(doc(db, 'faltas/n'), { ...base, criadoPor: u, criadoNome: PERFIS[u]?.nome || 'X', ...d });
  if (hd) b.set(doc(db, 'faltas/n/historico/1'), hist(u, 1, 'criada', null, 'previsao', hd));
  return b.commit();
}
function passo(u, acao, de, para, d = {}, hd = {}) {
  const db = como(u), b = writeBatch(db);
  b.update(doc(db, 'faltas/f'), { etapa: para, etapaDesde: agora, versao: 2, ...d });
  if (hd) b.set(doc(db, 'faltas/f/historico/2'), hist(u, 2, acao, de, para, hd));
  return b.commit();
}
const prev = { previsao: '2026-12-30', primeiraPrevisao: '2026-12-30' };
const fim = { aberta: false, fechadaEm: agora };

test('leitura: só perfil ativo', async () => {
  await semear('previsao');
  for (const u of ['sep', 'com', 'ate', 'adm']) await assertSucceeds(getDocs(collection(como(u), 'faltas')));
  for (const u of [null, 'ina', 'estranho']) {
    for (const c of ['faltas', 'catalogo', 'marcas', 'config', 'faltas/f/historico']) await assertFails(getDocs(collection(como(u), c)));
  }
});
test('logística: consulta tudo, comenta e registra falta', async () => {
  await semear('previsao');
  const db = como('log');
  await assertSucceeds(getDocs(query(collection(db, 'faltas'), where('nota', '==', '1')))); await assertSucceeds(getDocs(query(collection(db, 'faltas'), where('nota', '==', '1'), where('aberta', '==', true))));
  await assertSucceeds(getDocs(collection(db, 'faltas/f/historico')));
  await assertSucceeds(criar('log')); await assertFails(criar('log', { criadoPor: 'sep' })); // no nome de outra pessoa, não
  const comentar = (u, etapa = 'previsao', junto = {}, h = {}) => { const d = como(u), b = writeBatch(d); b.update(doc(d, 'faltas/f'), { versao: 2, ...junto }); b.set(doc(d, 'faltas/f/historico/2'), hist(u, 2, 'comentario', etapa, etapa, { detalhe: 'x', ...h })); return b.commit(); };
  for (const junto of [{ epi: true }, { previsao: '2026-12-01' }, { observacao: 'x' }, { quantidade: 9 }, { aberta: false }, { etapa: 'envio' }]) await assertFails(comentar('log', 'previsao', junto));
  await assertFails(comentar('log', 'previsao', {}, { nome: 'Outra pessoa' })); await assertFails(comentar('log', 'previsao', {}, { detalhe: 'x'.repeat(501) }));
  await assertFails(comentar('ina')); await assertFails(comentar('estranho'));
  await assertSucceeds(comentar('log')); await semear('previsao'); await assertSucceeds(comentar('com'));
  // Encerrada aceita comentário e mais nada; o do cartão é igual ao do histórico.
  const cartao = (nome, texto) => ({ comentario: { nome, texto, em: serverTimestamp() } }), fechada = { aberta: false, fechadaEm: new Date() };
  await semear('finalizado', fechada); await assertFails(comentar('log', 'finalizado', { aberta: true })); await assertFails(comentar('log', 'finalizado', { fechadaEm: serverTimestamp() }));
  await assertFails(comentar('ina', 'finalizado')); await assertSucceeds(comentar('log', 'finalizado', cartao('Log', 'x')));
  await semear('previsao'); for (const c of [cartao('Outra', 'x'), cartao('Log', 'outro texto'), { comentario: { nome: 'Log', texto: 'x', em: new Date(0) } }, { comentario: { ...cartao('Log', 'x').comentario, extra: 1 } }, { comentario: 'x' }]) await assertFails(comentar('log', 'previsao', c));
  await assertSucceeds(comentar('log', 'previsao', cartao('Log', 'x')));
  for (const [, acao, de, para, d] of PASSOS) { await semear(de); await assertFails(passo('log', acao, de, para, d)); }
  await assertSucceeds(setDoc(doc(como('adm'), 'perfis/novo'), PERFIS.log));
  await assertFails(setDoc(doc(como('adm'), 'perfis/novo2'), { ...PERFIS.log, setor: 'outro' }));
});
test('logins: consulta por nome exato, sem listar nem alterar', async () => {
  await assertSucceeds(getDoc(doc(como(null), 'logins/com')));
  for (const u of [null, 'com']) { await assertFails(getDocs(collection(como(u), 'logins'))); await assertFails(setDoc(doc(como(u), 'logins/com'), { email: 'y' })); }
});
test('perfis: só admin altera, e nunca o próprio', async () => {
  await assertFails(setDoc(doc(como('estranho'), 'perfis/estranho'), { ...PERFIS.com }));
  await assertFails(updateDoc(doc(como('com'), 'perfis/com'), { admin: true }));
  await assertFails(updateDoc(doc(como('ina'), 'perfis/ina'), { ativo: true }));
  await assertFails(getDoc(doc(como('com'), 'perfis/adm')));
  await assertFails(updateDoc(doc(como('adm'), 'perfis/adm'), { ativo: false }));
  await assertSucceeds(updateDoc(doc(como('adm'), 'perfis/com'), { ativo: false }));
});
test('criar falta: separação e admin', async () => {
  await assertSucceeds(criar('sep')); await env.clearFirestore();
});
test('criar falta: recusas', async () => {
  for (const u of ['com', 'ate', 'ina', 'estranho']) await assertFails(criar(u));
  await assertFails(criar('sep', {}, null));                       // sem histórico
  await assertFails(criar('sep', { etapa: 'envio' }));
  await assertFails(criar('sep', { quantidade: 0 })); await assertFails(criar('sep', { quantidade: 1.5 }));
  await assertFails(criar('sep', { criadoPor: 'com' })); await assertFails(criar('sep', { criadoNome: 'Outro' }));
  await assertFails(criar('sep', { criadoEm: passado })); await assertFails(criar('sep', { telefone: '1' }));
  await assertFails(criar('sep', {}, { nome: 'Outro' }));
  await assertSucceeds(criar('adm'));
});

const PASSOS = [
  ['ate', 'cliente_aguarda', 'cliente', 'chegada', {}],
  ['ate', 'cliente_nao_aguarda', 'cliente', 'devolucao', {}],
  ['com', 'chegou', 'chegada', 'envio', { chegouEm: agora }],
  ['sep', 'chegou_enviado', 'chegada', 'avisar', { chegouEm: agora }],
  ['sep', 'chegou_antes', 'previsao', 'cliente', { chegouEm: agora }],
  ['sep', 'chegou_antes', 'cliente', 'cliente', { chegouEm: agora }],
  ['sep', 'enviado', 'envio', 'avisar', {}],
  ['ate', 'cliente_avisado', 'avisar', 'finalizado', fim],
  ['ate', 'devolvido', 'devolucao', 'cancelado', fim],
  ['adm', 'anulada', 'cliente', 'anulada', fim]
];
for (const [dono, acao, de, para, d] of PASSOS) test(`passo ${acao} de ${de}`, async () => {
  await semear(de);
  for (const u of ['sep', 'com', 'ate', 'ina', 'estranho'].filter(x => x !== dono)) await assertFails(passo(u, acao, de, para, d));
  await assertFails(passo(dono, acao, de, para, d, null));                       // sem histórico
  await assertFails(passo(dono, acao, de, para, { ...d, nota: '999' }));         // muda outro campo
  await assertFails(passo(dono, acao, de, para, { ...d, versao: 3 }));           // pula versão
  await assertFails(passo(dono, acao, de, para, d, { nome: 'Outro' }));          // finge ser outra pessoa
  await assertSucceeds(passo(dono, acao, de, para, d));
  await assertFails(passo(dono, acao, de, para, d));                             // repetição, versão velha
});
test('previsão: todos os setores informam e alteram enquanto o produto não chega', async () => {
  const d = { ...prev, respondidaEm: agora }, ja = { previsao: '2026-12-20', primeiraPrevisao: '2026-12-20', respondidaEm: passado }, nova = { previsao: '2027-01-10' };
  for (const u of ['sep', 'ses', 'com', 'epi', 'ate', 'log', 'adm']) { await semear('previsao'); await assertSucceeds(passo(u, 'previsao_informada', 'previsao', 'cliente', d)); await semear('chegada', ja); await assertSucceeds(passo(u, 'previsao_alterada', 'chegada', 'cliente', nova)); }
  for (const de of ['cliente', 'chegada', 'envio', 'devolucao']) { await semear(de); await assertSucceeds(passo('sep', 'previsao_informada', de, 'cliente', d)); await semear(de, ja); await assertSucceeds(passo('log', 'previsao_alterada', de, 'cliente', nova)); }
  await semear('previsao'); for (const u of ['ina', 'estranho']) await assertFails(passo(u, 'previsao_informada', 'previsao', 'cliente', d));
  await assertFails(passo('com', 'previsao_informada', 'previsao', 'cliente', d, null)); await assertFails(passo('com', 'previsao_informada', 'previsao', 'cliente', d, { nome: 'Outro' })); await assertFails(passo('com', 'previsao_informada', 'previsao', 'cliente', prev)); // sem histórico, em nome de outro, sem a hora da resposta
  for (const x of [{ nota: '9' }, { versao: 3 }, { chegouEm: agora }, { estoque: 'separacao_es' }, { epi: true }, { aberta: false }, { previsao: '30/12/2026' }, { previsao: 7 }, { primeiraPrevisao: '2026-01-01' }, { respondidaEm: passado }, { etapaDesde: passado }]) await assertFails(passo('sep', 'previsao_informada', 'previsao', 'cliente', { ...d, ...x }));
  for (const para of ['chegada', 'envio', 'previsao', 'finalizado']) await assertFails(passo('sep', 'previsao_informada', 'previsao', para, d));
  // Depois que o produto chegou, foi enviado ou a nota foi encerrada, não há previsão a informar.
  for (const [de, x] of [['cliente', { chegouEm: passado }], ['envio', { chegouEm: passado }], ['avisar', {}], ['finalizado', { aberta: false }], ['cancelado', { aberta: false }], ['anulada', { aberta: false }]]) { await semear(de, x); for (const u of ['com', 'adm']) await assertFails(passo(u, 'previsao_informada', de, 'cliente', d)); }
});
test('compras: EPI e geral só agem no que é seu, e podem trocar', async () => {
  const d = { ...prev, respondidaEm: agora };
  const trocar = (u, epi, extra, hd) => passo(u, 'compras_trocada', 'previsao', 'previsao', { etapaDesde: passado, epi, ...extra }, hd);
  await semear('previsao');
  for (const u of ['epi', 'sep', 'ate', 'log', 'ina']) await assertFails(trocar(u, true));
  await assertFails(trocar('com', false)); await assertFails(trocar('com', 'sim')); await assertFails(trocar('com', true, { nota: '9' })); await assertFails(trocar('com', true, {}, null));
  await assertSucceeds(trocar('com', true));
  await semear('previsao', { epi: true });
  await assertFails(trocar('com', false));
  await assertSucceeds(passo('epi', 'previsao_informada', 'previsao', 'cliente', d));
  await semear('previsao', { epi: true }); await assertSucceeds(trocar('epi', false));
  await semear('chegada', { epi: true }); await assertFails(passo('com', 'chegou', 'chegada', 'envio', { chegouEm: agora }));
  await assertSucceeds(passo('epi', 'chegou', 'chegada', 'envio', { chegouEm: agora }));
  await semear('envio'); await assertSucceeds(passo('adm', 'compras_trocada', 'envio', 'envio', { etapaDesde: passado, epi: true }));
  await assertSucceeds(criar('sep', { epi: true }));
  await env.clearFirestore();
});
test('criar falta: EPI precisa ser verdadeiro ou falso', async () => { await assertFails(criar('sep', { epi: 'sim' })); });
test('marcas de EPI: só a administração grava', async () => {
  for (const u of ['epi', 'com', 'sep']) await assertFails(setDoc(doc(como(u), 'config/epi'), { marcas: ['X'] }));
  await assertSucceeds(setDoc(doc(como('adm'), 'config/epi'), { marcas: ['X'] }));
});
test('envio só é solicitado com o produto na casa; aguardar, só sem ele', async () => {
  await semear('cliente');
  await assertFails(passo('ate', 'solicitar_envio', 'cliente', 'envio'));
  await semear('cliente', { chegouEm: passado });
  await assertFails(passo('ate', 'cliente_aguarda', 'cliente', 'chegada'));
  await assertFails(passo('sep', 'chegou_antes', 'cliente', 'cliente', { chegouEm: agora }));
  for (const u of ['sep', 'com', 'ina', 'estranho']) await assertFails(passo(u, 'solicitar_envio', 'cliente', 'envio'));
  await assertSucceeds(passo('ate', 'solicitar_envio', 'cliente', 'envio'));
  for (const e of ['previsao', 'cliente']) { await semear(e); await assertFails(passo('sep', 'chegou_enviado', e, 'avisar', { chegouEm: agora })); }
  await semear('envio'); await assertFails(passo('sep', 'chegou_antes', 'envio', 'cliente', { chegouEm: agora }));
});
test('atendimento finaliza direto só quando o produto já chegou', async () => {
  await semear('cliente'); for (const u of ['ate', 'adm']) await assertFails(passo(u, 'ja_enviado', 'cliente', 'finalizado', fim));
  for (const e of ['previsao', 'chegada', 'envio', 'devolucao']) { await semear(e, { chegouEm: passado }); await assertFails(passo('ate', 'ja_enviado', e, 'finalizado', fim)); }
  await semear('cliente', { chegouEm: passado });
  for (const u of ['sep', 'com', 'log', 'ina', 'estranho']) await assertFails(passo(u, 'ja_enviado', 'cliente', 'finalizado', fim));
  await assertFails(passo('ate', 'ja_enviado', 'cliente', 'finalizado')); await assertFails(passo('ate', 'ja_enviado', 'cliente', 'envio')); await assertFails(passo('ate', 'ja_enviado', 'cliente', 'finalizado', fim, null));
  await assertSucceeds(passo('ate', 'ja_enviado', 'cliente', 'finalizado', fim));
});
test('estoques: cada separação só registra e age no que é seu', async () => {
  const chegada = { chegouEm: agora };
  // Registro: a nota é do estoque de quem registra. Sem a marcação, é do primeiro.
  for (const [u, e] of [['ses', 'separacao_es'], ['ssc', 'separacao_sc'], ['sep', 'separacao'], ['adm', 'separacao_es'], ['adm', 'separacao'], ['ate', 'separacao_es'], ['ate', 'separacao_sc'], ['log', 'separacao'], ['log', 'separacao_es'], ['log', 'separacao_sc']]) { await assertSucceeds(criar(u, { estoque: e })); await env.clearFirestore(); await env.withSecurityRulesDisabled(async c => { for (const [k, v] of Object.entries(PERFIS)) await setDoc(doc(c.firestore(), 'perfis', k), v); }); }
  await assertFails(criar('ate')); for (const [u, e] of [['ate', 'separacao'], ['ate', 'atendimento'], ['log', 'logistica'], ['log', 'x'], ['epi', 'separacao_sc'], ['ina', 'separacao_es']]) await assertFails(criar(u, { estoque: e }));
  await assertFails(criar('ate', { estoque: 'separacao_es', criadoPor: 'ses' })); await assertFails(criar('ate', { estoque: 'separacao_es', etapa: 'envio' }));
  await assertFails(criar('ses')); for (const [u, e] of [['ses', 'separacao_sc'], ['ses', 'separacao'], ['sep', 'separacao_es'], ['com', 'separacao_es'], ['com', 'compras'], ['adm', 'compras'], ['adm', 7]]) await assertFails(criar(u, { estoque: e }));
  await assertSucceeds(criar('sep'));
  for (const [dono, estoque] of [['sep', undefined], ['ses', 'separacao_es'], ['ssc', 'separacao_sc']]) {
    const x = estoque ? { estoque } : {}, outros = ['sep', 'ses', 'ssc'].filter(u => u !== dono);
    for (const [acao, de, para, d] of [['enviado', 'envio', 'avisar', {}], ['chegou_enviado', 'chegada', 'avisar', chegada], ['chegou_antes', 'cliente', 'cliente', chegada], ['chegou_antes', 'previsao', 'cliente', chegada]]) {
      await semear(de, x); for (const u of [...outros, 'com', 'ate', 'log']) await assertFails(passo(u, acao, de, para, d));
      await assertFails(passo(dono, acao, de, para, { ...d, estoque: 'separacao_' + (dono === 'ses' ? 'sc' : 'es') })); // muda o estoque de carona
      await assertSucceeds(passo(dono, acao, de, para, d));
    }
    // Compras e atendimento agem em todos os estoques.
    await semear('chegada', x); await assertSucceeds(passo('com', 'chegou', 'chegada', 'envio', chegada)); await semear('avisar', x); await assertSucceeds(passo('ate', 'cliente_avisado', 'avisar', 'finalizado', { aberta: false, fechadaEm: agora }));
  }
  // Envio direto para outro estoque, sempre em "Separar e enviar".
  const mandar = (u, de, para, d = {}) => passo(u, 'encaminhada', de, para, { comentario: { nome: PERFIS[u].nome, texto: 'motivo', em: agora }, ...d }, { detalhe: 'motivo' });
  for (const de of ['previsao', 'cliente', 'chegada', 'envio', 'devolucao']) { await semear(de); await assertSucceeds(mandar('ate', de, 'envio', { estoque: 'separacao_sc' })); }
  await semear('envio', { estoque: 'separacao_es' }); await assertSucceeds(mandar('ses', 'envio', 'envio', { estoque: 'separacao' }));
  await semear('envio', { estoque: 'separacao_es' }); for (const e of ['compras', 'x', 7, null]) await assertFails(mandar('ses', 'envio', 'envio', { estoque: e })); await assertFails(mandar('ses', 'envio', 'envio'));
  await assertFails(mandar('ses', 'envio', 'cliente', { estoque: 'separacao_sc' })); await assertFails(mandar('ses', 'envio', 'previsao', { estoque: 'separacao_sc' }));
  // Administração cria os acessos dos estoques novos; setor inventado, não. Marcas: só quem recebe ou compra.
  for (const [s, f] of [['separacao_es', assertSucceeds], ['separacao_sc', assertSucceeds], ['separacao_rj', assertFails]]) await f(setDoc(doc(como('adm'), 'perfis/novo'), { nome: 'N', setor: s, admin: false, ativo: true }));
});
test('compras marcada para receber por um estoque: só informa a chegada, de qualquer marca', async () => {
  const x = { estoque: 'separacao_es', epi: true }, chegada = { chegouEm: agora };
  for (const [acao, de, para] of [['chegou', 'chegada', 'envio'], ['chegou_antes', 'cliente', 'cliente'], ['chegou_antes', 'previsao', 'cliente']]) {
    await semear(de, x); await assertFails(passo('com', acao, de, para, chegada)); await assertFails(passo('rec', acao, de, para, { ...chegada, quantidade: 9 })); await assertSucceeds(passo('rec', acao, de, para, chegada));
    for (const estoque of ['separacao', 'separacao_sc']) { await semear(de, { epi: true, estoque }); await assertFails(passo('rec', acao, de, para, chegada)); }
  }
  // O envio continua com a separação.
  await semear('chegada', x); await assertFails(passo('rec', 'chegou_enviado', 'chegada', 'avisar', chegada)); await assertSucceeds(passo('ses', 'chegou_enviado', 'chegada', 'avisar', chegada));
  await semear('envio', x); await assertFails(passo('rec', 'enviado', 'envio', 'avisar')); await assertFails(criar('rec', { estoque: 'separacao_es' }));
  const perfil = r => setDoc(doc(como('adm'), 'perfis/novo'), { nome: 'N', setor: 'compras', admin: false, ativo: true, recebe: r });
  for (const r of [[], ['separacao_es'], ['separacao', 'separacao_sc']]) await assertSucceeds(perfil(r)); for (const r of [['compras'], ['separacao_es', 'x'], 'separacao_es', null, 7]) await assertFails(perfil(r));
  await assertFails(updateDoc(doc(como('com'), 'perfis/com'), { recebe: ['separacao_es'] }));
});
test('enviar para outro setor: todos podem, em falta aberta e com o motivo', async () => {
  const mandar = (u, de, para, d = {}, hd = {}) => passo(u, 'encaminhada', de, para, { comentario: { nome: PERFIS[u]?.nome || 'X', texto: 'motivo', em: agora }, ...d }, hd && { detalhe: 'motivo', ...hd });
  for (const u of ['sep', 'com', 'epi', 'ate', 'log', 'adm']) { await semear('devolucao'); await assertSucceeds(mandar(u, 'devolucao', 'previsao')); }
  await semear('devolucao'); for (const u of ['ina', 'estranho']) await assertFails(mandar(u, 'devolucao', 'previsao'));
  for (const [de, para, d] of [['previsao', 'envio'], ['previsao', 'cliente'], ['chegada', 'envio'], ['envio', 'cliente'], ['avisar', 'envio'], ['cliente', 'previsao', { epi: true }], ['previsao', 'previsao', { epi: true }], ['chegada', 'chegada', { epi: true }]]) { await semear(de); await assertSucceeds(mandar('ate', de, para, d)); }
  // Recusas: destino que não é entrada de setor, sem motivo no cartão ou no histórico, outros campos.
  await semear('cliente'); for (const para of ['chegada', 'avisar', 'devolucao', 'finalizado', 'cancelado', 'anulada', 'cliente']) await assertFails(mandar('ate', 'cliente', para));
  await assertFails(mandar('ate', 'cliente', 'previsao', {}, null)); await assertFails(passo('ate', 'encaminhada', 'cliente', 'previsao', {}, { detalhe: 'motivo' }));
  await assertFails(mandar('ate', 'cliente', 'previsao', {}, { detalhe: 'outro' })); await assertFails(mandar('ate', 'cliente', 'previsao', { comentario: { nome: 'Outro', texto: 'motivo', em: agora } }));
  for (const d of [{ nota: '9' }, { quantidade: 5 }, { previsao: '2026-12-30' }, { aberta: false }, { epi: 'sim' }, { chegouEm: agora }, { etapaDesde: passado }, { versao: 3 }]) await assertFails(mandar('ate', 'cliente', 'previsao', d));
  await assertFails(mandar('ate', 'cliente', 'envio', { epi: true }));
  // Voltando para compras, a chegada é desfeita; para os outros, continua.
  await semear('envio', { chegouEm: passado }); await assertFails(mandar('sep', 'envio', 'previsao')); await assertFails(mandar('sep', 'envio', 'cliente', { chegouEm: null }));
  await assertSucceeds(mandar('sep', 'envio', 'previsao', { chegouEm: null }));
  await semear('envio', { chegouEm: passado }); await assertSucceeds(mandar('sep', 'envio', 'cliente'));
  for (const e of ['finalizado', 'cancelado', 'anulada']) { await semear(e, { aberta: false, fechadaEm: passado }); for (const u of ['ate', 'adm', 'log']) await assertFails(mandar(u, e, 'previsao')); await assertFails(mandar('adm', e, 'previsao', { aberta: true, fechadaEm: null })); }
  // Segunda resposta de compras: vale o horário da primeira.
  await semear('previsao', { respondidaEm: passado }); await assertSucceeds(passo('com', 'previsao_informada', 'previsao', 'cliente', prev));
});
test('admin age em qualquer etapa, mas não pula etapas', async () => {
  await semear('envio'); await assertSucceeds(passo('adm', 'enviado', 'envio', 'avisar'));
  await semear('previsao'); await assertFails(passo('adm', 'enviado', 'previsao', 'finalizado', fim));
  await assertFails(passo('com', 'chegou', 'previsao', 'envio', { chegouEm: agora }));
});
test('primeira previsão não pode ser reescrita', async () => {
  await semear('chegada', { previsao: '2026-12-01', primeiraPrevisao: '2026-12-01' });
  await assertFails(passo('com', 'previsao_alterada', 'chegada', 'cliente', prev));
  await assertSucceeds(passo('com', 'previsao_alterada', 'chegada', 'cliente', { previsao: null }));
});
test('comentário não muda etapa; falta encerrada não muda', async () => {
  await semear('previsao');
  const db = como('ate'), b = writeBatch(db);
  b.update(doc(db, 'faltas/f'), { versao: 2 }); b.set(doc(db, 'faltas/f/historico/2'), hist('ate', 2, 'comentario', 'previsao', 'previsao', { detalhe: 'oi' }));
  await assertSucceeds(b.commit());
  await semear('previsao'); await assertFails(passo('ate', 'comentario', 'previsao', 'envio'));
  await semear('finalizado', { aberta: false }); await assertFails(passo('adm', 'anulada', 'finalizado', 'anulada', fim));
});
test('histórico e faltas não podem ser apagados nem reescritos', async () => {
  await semear('previsao');
  for (const u of ['com', 'adm']) {
    await assertFails(deleteDoc(doc(como(u), 'faltas/f'))); await assertFails(deleteDoc(doc(como(u), 'faltas/f/historico/1')));
    await assertFails(updateDoc(doc(como(u), 'faltas/f/historico/1'), { detalhe: 'x' }));
    await assertFails(setDoc(doc(como(u), 'faltas/f/historico/7'), hist(u, 7, 'comentario', 'previsao', 'previsao')));
  }
});
test('catálogo: só admin grava', async () => {
  await assertFails(setDoc(doc(como('com'), 'catalogo/a'), { itens: '[]' })); await assertFails(setDoc(doc(como('com'), 'config/catalogo'), { versao: 'x' }));
  await assertSucceeds(setDoc(doc(como('adm'), 'catalogo/a'), { itens: '[]' })); await assertSucceeds(getDoc(doc(como('sep'), 'catalogo/a')));
});
test('separação registra chegada e envio, soma o prazo da marca, mas não finaliza', async () => {
  await semear('chegada');
  const db = como('sep'), b = writeBatch(db);
  b.update(doc(db, 'faltas/f'), { etapa: 'avisar', etapaDesde: agora, chegouEm: agora, versao: 2 });
  b.set(doc(db, 'faltas/f/historico/2'), hist('sep', 2, 'chegou_enviado', 'chegada', 'avisar'));
  b.set(doc(db, 'marcas/m'), { nome: 'M', chegadas: 1, somaDias: 1, comPrevisao: 0, atrasos: 0, somaAtraso: 0, ultimaFalta: 'f' });
  await assertSucceeds(b.commit());
  await semear('chegada');
  await assertFails(passo('sep', 'chegou', 'chegada', 'envio', { chegouEm: agora }));
  await assertFails(passo('sep', 'chegou_enviado', 'chegada', 'avisar')); // sem data de chegada
  await assertFails(passo('sep', 'chegou_enviado', 'chegada', 'finalizado', { chegouEm: agora, ...fim }));
});
test('prazo da marca só muda junto com a chegada', async () => {
  const m = { nome: 'M', chegadas: 1, somaDias: 1, comPrevisao: 0, atrasos: 0, somaAtraso: 0, ultimaFalta: 'f' };
  await semear('chegada');
  await assertFails(setDoc(doc(como('com'), 'marcas/m'), m));
  const db = como('com'), b = writeBatch(db);
  b.update(doc(db, 'faltas/f'), { etapa: 'envio', etapaDesde: agora, chegouEm: agora, versao: 2 });
  b.set(doc(db, 'faltas/f/historico/2'), hist('com', 2, 'chegou', 'chegada', 'envio')); b.set(doc(db, 'marcas/m'), m);
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(como('com'), 'marcas/m'), { ...m, chegadas: 2 }));
});
