import { initializeApp, deleteApp } from './vendor/firebase-app.js';
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  createUserWithEmailAndPassword, deleteUser } from './vendor/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  collection, doc, getDoc, getDocs, setDoc, onSnapshot, query, where, orderBy, limit, startAfter,
  runTransaction, serverTimestamp, terminate, clearIndexedDbPersistence } from './vendor/firebase-firestore.js';
import { firebaseConfig, ALERTAS, EXPEDIENTE, DOMINIO_INTERNO } from './config.js?v=d15401e10a';
import * as L from './logica.js?v=d15401e10a';

const { SETORES, ETAPAS, ABERTAS, ACOES } = L;
const $app = document.getElementById('app');

// ---------- Tela: tudo que vem de fora entra como texto, nunca como HTML ----------
function h(tag, props, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...filhos.flat(9).filter(f => f != null && f !== false));
  return el;
}
const campo = (rotulo, el) => h('label', null, rotulo, el);
// Número da nota: o que não for número some ao digitar ou colar, sem tirar o cursor do lugar.
const numeroNota = id => h('input', { id, inputmode: 'numeric', maxlength: 30, required: true, autocomplete: 'off', oninput: ev => {
  const el = ev.target, limpo = el.value.replace(/\D/g, '');
  if (limpo === el.value) return;
  const pos = el.value.slice(0, el.selectionStart).replace(/\D/g, '').length;
  el.value = limpo; el.setSelectionRange(pos, pos);
} });

function avisar(texto, ruim) {
  const area = document.getElementById('avisos');
  for (const igual of [...area.children]) if (igual.textContent === texto) igual.remove();
  const el = h('div', { class: ruim ? 'ruim' : '' }, texto);
  area.append(el);
  if (area.matches(':popover-open')) area.hidePopover();
  area.showPopover(); // volta para a frente, inclusive de uma janela aberta
  setTimeout(() => el.remove(), ruim ? 8000 : 4000);
}

function traduzir(e) {
  const c = e?.code || '';
  if (e instanceof Aviso) return e.message;
  if (!navigator.onLine || c.includes('unavailable') || c.includes('network')) return 'Sem conexão. Nada foi salvo; tente de novo.';
  if (c.includes('permission-denied')) return 'Você não tem permissão para esta ação, ou a falta já mudou de etapa.';
  if (c.includes('resource-exhausted')) return 'O limite gratuito de hoje acabou. Use o grupo até o painel voltar.';
  if (c.includes('too-many-requests')) return 'Muitas tentativas. Espere alguns minutos.';
  if (c.includes('weak-password')) return 'Senha fraca. Use pelo menos 8 caracteres.';
  console.error(e);
  return 'Não foi possível concluir. Tente de novo.';
}
class Aviso extends Error {}

async function executar(botao, fn) {
  if (!navigator.onLine) { avisar('Sem conexão. Nada foi salvo; tente de novo.', true); return false; }
  if (botao) botao.disabled = true;
  try { await fn(); return true; }
  catch (e) { avisar(traduzir(e), true); return false; }
  finally { if (botao) botao.disabled = false; }
}

function abrirDialogo(titulo, corpo) {
  const d = h('dialog', { 'aria-label': titulo }, h('div', { class: 'corpo' },
    h('div', { class: 'cab linha' }, h('h2', null, titulo)), corpo));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

// ---------- Firebase ----------
const teste = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulador');
const config = teste ? { apiKey: 'teste', projectId: 'demo-faltas' } : firebaseConfig;
let auth, db;

const E = {              // estado da página
  perfil: null, faltas: [], carregou: false, produtos: [], catalogo: null, tela: 'fila',
  agrupar: true, setorFila: '', busca: '', marca: '', aba: 'previsao'
};
let paradas = [];        // assinaturas ao vivo
let pararTela = () => {}; // assinatura que só vale na tela atual
let desenhar = () => {}; // redesenha a tela atual quando os dados mudam

function iniciar() {
  if (!config.apiKey) {
    $app.replaceChildren(h('div', { class: 'centro' }, h('h1', null, 'Painel ainda não configurado'),
      h('p', null, 'Preencha o arquivo config.js seguindo o README.')));
    return;
  }
  const app = initializeApp(config);
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (teste) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  onAuthStateChanged(auth, u => u ? carregarPerfil(u) : telaEntrar());
}

// ---------- Entrar e sair ----------
function telaEntrar(mensagem) {
  pararTela(); pararTela = () => {}; desenhar = () => {};
  paradas.forEach(p => p()); paradas = [];
  E.perfil = null;
  const usuario = h('input', { id: 'usuario', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
  const senha = h('input', { id: 'senha', type: 'password', autocomplete: 'current-password', required: true });
  const erro = h('p', { class: 'erro', role: 'alert' }, mensagem || '');
  const botao = h('button', { class: 'forte', type: 'submit' }, 'Entrar');
  $app.replaceChildren(h('form', { class: 'entrar', onsubmit: async ev => {
    ev.preventDefault();
    erro.textContent = ''; botao.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, await enderecoDe(usuario.value), senha.value);
    } catch (e) {
      const c = e.code || '';
      erro.textContent = /invalid|not-found|wrong|missing/.test(c) ? 'Usuário ou senha incorretos.' : traduzir(e);
      botao.disabled = false;
    }
  } }, h('div', { class: 'marca' }, h('img', { src: 'logo.png', alt: 'Carmel' })), h('h1', null, 'Radar de Estoque'), campo('Usuário', usuario), campo('Senha', senha), erro, botao,
    h('small', null, 'Esqueceu a senha? Peça uma nova a quem administra o painel.')));
}

async function enderecoDe(usuario) {
  usuario = usuario.trim().toLowerCase();
  if (usuario.includes('@')) return usuario; // conta da administração
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw { code: 'invalid' };
  const s = await getDoc(doc(db, 'logins', usuario));
  if (!s.exists()) throw { code: 'not-found' };
  return s.data().email;
}

async function sair() {
  pararTela(); pararTela = () => {};
  paradas.forEach(p => p()); paradas = [];
  await signOut(auth);
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* outra aba aberta */ }
  location.reload();
}

function carregarPerfil(u) {
  paradas.forEach(p => p());
  paradas = [onSnapshot(doc(db, 'perfis', u.uid), s => {
    if (!s.exists() && s.metadata.fromCache) return;
    if (!s.exists() || !s.data().ativo) {
      signOut(auth).then(() => telaEntrar('Este acesso não está ativo. Fale com quem administra o painel.'));
      return;
    }
    const antes = E.perfil, primeira = !antes;
    E.perfil = { uid: u.uid, ...s.data() };
    if (antes && (antes.setor !== E.perfil.setor || antes.admin !== E.perfil.admin || String(antes.recebe || '') !== String(E.perfil.recebe || ''))) return location.reload(); // telas do novo setor
    if (primeira) { montar(); assinar(); }
  }, e => signOut(auth).then(() => telaEntrar(traduzir(e))))];
}

// ---------- Dados ao vivo ----------
const hora = t => t?.toDate ? t.toDate() : t ?? null;
function lerFalta(s) {
  const d = s.data({ serverTimestamps: 'estimate' });
  for (const c of ['criadoEm', 'etapaDesde', 'respondidaEm', 'chegouEm', 'fechadaEm']) d[c] = hora(d[c]);
  if (d.comentario) d.comentario.em = hora(d.comentario.em);
  return { id: s.id, ...d };
}

function assinar() {
  E.carregou = false; E.produtosProntos = false;
  if (!ehLogistica()) assinarFaltas(); // a logística busca uma nota por vez
  paradas.push(onSnapshot(doc(db, 'config', 'catalogo'), async s => {
    if (s.exists()) await carregarCatalogo(s.data());
    else if (s.metadata.fromCache) return; // ainda não perguntou ao servidor
    produtosProntos();
  }, () => produtosProntos()));
}
function assinarFaltas() {
  let espera;
  paradas.push(() => clearTimeout(espera));
  paradas.push(onSnapshot(query(collection(db, 'faltas'), where('aberta', '==', true)), { includeMetadataChanges: true }, s => {
    // O aparelho pode ter internet e mesmo assim não alcançar o servidor.
    clearTimeout(espera);
    if (s.metadata.fromCache) espera = setTimeout(() => { E.semServidor = true; rede(); }, 8000);
    else { E.semServidor = false; rede(); }
    E.faltas = s.docs.map(lerFalta).filter(visivel).sort((a, b) => a.etapaDesde - b.etapaDesde);
    E.carregou = true;
    contar(); desenhar();
  }, e => { E.semServidor = true; rede(); avisar(traduzir(e), true); }));
}

const ehLogistica = () => E.perfil.setor === 'logistica' && !E.perfil.admin;
const ehCompras = () => !E.perfil.admin && ['compras', 'compras_epi'].includes(E.perfil.setor);
const ehSeparacao = () => !E.perfil.admin && L.ESTOQUES.includes(E.perfil.setor);
// Cada compras e cada separação só vê o que é seu.
const informaChegada = f => !!E.perfil.recebe?.includes(L.estoqueDe(f)); // compras que recebe por um estoque
const visivel = f => ehCompras() ? L.setorCompras(f) === E.perfil.setor || (informaChegada(f) && aguardaChegar(f)) : !ehSeparacao() || L.estoqueDe(f) === E.perfil.setor;
const pode = (a, f) => E.perfil.admin || a.todos || (a.setor ? L.donoDe(f, a.setor) : L.setorDe(f, a.de)) === E.perfil.setor || (!!a.recebe && informaChegada(f));
const minhaFila = () => E.faltas.filter(f => {
  if (!exigeAcao(f)) return false;
  const setor = L.setorDe(f);
  return E.perfil.admin ? !E.setorFila || setor === E.setorFila : setor === E.perfil.setor;
});
// "Aguardando chegada" só vira tarefa quando a data chega.
const exigeAcao = f => f.etapa !== 'chegada' || !f.previsao || f.previsao <= L.dataLocal(new Date());

function contar() {
  const n = minhaFila().length;
  const el = document.getElementById('contador');
  if (el) { el.textContent = n; el.hidden = !n; }
}

// O catálogo fica guardado no aparelho e só é baixado de novo quando a versão muda.
function guardado(modo, fn) {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('faltas-catalogo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('c');
    r.onerror = () => falha(r.error);
    r.onsuccess = () => {
      const q = fn(r.result.transaction('c', modo).objectStore('c'));
      q.onsuccess = () => { ok(q.result); r.result.close(); };
      q.onerror = () => { falha(q.error); r.result.close(); };
    };
  });
}
let aoCarregarProdutos = () => {}; // refaz a busca que a pessoa já tinha digitado
function produtosProntos() { E.produtosProntos = true; aoCarregarProdutos(); }
async function carregarCatalogo(info) {
  if (E.catalogo?.versao === info.versao) return;
  E.versaoAlvo = info.versao;
  try {
    let g = await guardado('readonly', c => c.get('atual')).catch(() => null);
    if (g?.versao !== info.versao) {
      const partes = await Promise.all(Array.from({ length: info.blocos }, (_, i) => getDoc(doc(db, 'catalogo', `${info.versao}-${i}`))));
      if (partes.some(p => !p.exists())) throw new Error('catálogo incompleto');
      g = { versao: info.versao, itens: partes.flatMap(p => JSON.parse(p.data().itens)) };
      guardado('readwrite', c => c.put(g, 'atual')).catch(() => {});
    }
    if (E.versaoAlvo !== info.versao) return; // já chegou uma lista mais nova
    E.produtos = L.indexar(g.itens);
    E.catalogo = info;
    if (E.tela === 'produtos') desenhar();
  } catch (e) { if (E.versaoAlvo !== info.versao) return; console.error(e); avisar('Não foi possível carregar a lista de produtos.', true); }
}

// ---------- Mudanças ----------
const historico = (versao, acao, de, para, detalhe) => ({
  versao, acao, etapaDe: de, etapaPara: para, detalhe: detalhe || '',
  usuario: E.perfil.uid, nome: E.perfil.nome, criadoEm: serverTimestamp()
});

const marcasEpi = s => s.data()?.marcas || [];
function criarFalta(nota, item, estoque) {
  const ref = doc(collection(db, 'faltas'));
  return runTransaction(db, async tx => {
    const epi = item.marca && marcasEpi(await tx.get(doc(db, 'config', 'epi'))).some(m => L.idMarca(m) === L.idMarca(item.marca));
    tx.set(ref, {
      ...(epi ? { epi: true } : {}), ...(estoque !== L.ESTOQUES[0] ? { estoque } : {}),
      nota, sku: item.sku, produto: item.nome, marca: item.marca, quantidade: item.quantidade,
      observacao: item.observacao, foraCatalogo: item.foraCatalogo,
      etapa: 'previsao', aberta: true, versao: 1, etapaDesde: serverTimestamp(),
      criadoPor: E.perfil.uid, criadoNome: E.perfil.nome, criadoEm: serverTimestamp(),
      previsao: null, primeiraPrevisao: null, respondidaEm: null, chegouEm: null
    });
    tx.set(doc(ref, 'historico', '1'), historico(1, 'criada', null, 'previsao', ''));
  });
}

function mudar(falta, acao, { previsao = null, detalhe = '', setor } = {}) {
  const ref = doc(db, 'faltas', falta.id);
  return runTransaction(db, async tx => {
    const s = await tx.get(ref);
    const f = s.exists() && lerFalta(s);
    // Comentário não depende da etapa: vale mesmo que a falta tenha andado enquanto a pessoa escrevia.
    if (!f || (acao !== 'comentario' && f.versao !== falta.versao)) throw new Aviso('Outra pessoa acabou de mexer nesta falta. Confira como ela está agora.');
    const versao = f.versao + 1, novo = { versao };
    const para = setor ? L.entradaEm(f, setor) : ACOES[acao].para || f.etapa;
    let marca = null;
    if (['chegou', 'chegou_antes', 'chegou_enviado'].includes(acao)) {
      const refM = doc(db, 'marcas', L.idMarca(f.marca));
      const m = (await tx.get(refM)).data() || { chegadas: 0, somaDias: 0, comPrevisao: 0, atrasos: 0, somaAtraso: 0 };
      const atraso = f.primeiraPrevisao ? Math.max(0, L.diasEntre(f.primeiraPrevisao, L.dataLocal(new Date()))) : 0;
      marca = [refM, {
        nome: f.marca, ultimaFalta: f.id, chegadas: m.chegadas + 1,
        somaDias: m.somaDias + Math.max(0, Math.round((Date.now() - f.criadoEm) / 864e4) / 10),
        comPrevisao: m.comPrevisao + (f.primeiraPrevisao ? 1 : 0),
        atrasos: m.atrasos + (atraso ? 1 : 0), somaAtraso: m.somaAtraso + atraso
      }];
      novo.chegouEm = serverTimestamp();
    }
    if (acao === 'compras_trocada') { novo.epi = !f.epi; detalhe = [SETORES[L.setorCompras(novo)], detalhe].filter(Boolean).join('. '); }
    else if (acao === 'comentario') novo.comentario = { nome: E.perfil.nome, texto: detalhe, em: serverTimestamp() };
    else { novo.etapa = para; novo.etapaDesde = serverTimestamp(); }
    if (acao === 'previsao_informada' || acao === 'previsao_alterada') {
      novo.previsao = previsao;
      novo.primeiraPrevisao = f.primeiraPrevisao || previsao;
      detalhe = [L.dataBR(previsao), detalhe].filter(Boolean).join('. ');
    }
    if (acao === 'encaminhada') {
      detalhe = `Para ${SETORES[setor]}. Motivo: ${detalhe}`;
      novo.comentario = { nome: E.perfil.nome, texto: detalhe, em: serverTimestamp() }; // quem recebe vê o motivo no cartão
      if (L.ESTOQUES.includes(setor)) novo.estoque = setor;
      if (setor.startsWith('compras')) novo.epi = setor === 'compras_epi';
      if (para === 'previsao') novo.chegouEm = null; // compras vai informar de novo
    }
    if (acao.startsWith('previsao_') && !f.respondidaEm) novo.respondidaEm = serverTimestamp(); // vale a primeira resposta
    if (f.aberta && !ETAPAS[para].aberta) { novo.aberta = false; novo.fechadaEm = serverTimestamp(); }
    tx.update(ref, novo);
    tx.set(doc(ref, 'historico', String(versao)), historico(versao, acao, f.etapa, para, detalhe));
    if (marca) { tx.set(...marca); prazos.delete(marca[0].id); }
  });
}

const prazos = new Map();
function prazo(marca) {
  const el = h('p', { class: 'suave' }, 'Prazo real da marca: …'), id = L.idMarca(marca);
  if (!prazos.has(id)) prazos.set(id, getDoc(doc(db, 'marcas', id)).then(s => s.data()).catch(() => { prazos.delete(id); }));
  prazos.get(id).then(m => { el.textContent = L.prazoDaMarca(m); });
  return el;
}

// ---------- Estrutura ----------
const TELAS = { consulta: ['Consultar nota', telaConsulta], fila: ['Minha fila', telaFila], painel: ['Painel geral', telaPainel], nova: ['Nova falta', telaNova], chegadas: ['Chegadas', telaChegadas],
  resumo: ['Resumo', telaResumo], produtos: ['Produtos', telaProdutos], equipe: ['Equipe', telaEquipe] };

function montar() {
  const p = E.perfil;
  const telas = ehLogistica() ? ['consulta', 'nova'] : ['fila', 'painel', ...(L.registraEm(p).length ? ['nova'] : []), ...(p.admin || p.setor !== 'atendimento' ? ['chegadas'] : ['consulta']), ...(p.admin ? ['resumo', 'produtos', 'equipe'] : [])];
  $app.replaceChildren(
    h('header', null, h('span', { class: 'logo' }, h('img', { src: 'logo.png', alt: 'Carmel' }), 'Radar de Estoque'),
      h('nav', { 'aria-label': 'Telas' }, telas.map(t => h('button', { 'data-tela': t, onclick: () => ir(t) }, t === 'consulta' && telas.length > 3 ? ['Consultar', h('span', { class: 'largo' }, '\u00a0nota')] : TELAS[t][0],
        t === 'fila' && h('span', { id: 'contador', class: 'num', hidden: true })))),
      h('div', { class: 'quem' }, h('span', null, p.nome), h('button', { class: 'link', onclick: sair }, 'Sair'))),
    h('div', { id: 'semrede', hidden: true }, 'Sem conexão. Você vê os últimos dados, mas não pode registrar nada agora.'),
    h('div', { id: 'novaversao', hidden: true }, 'O painel foi atualizado.', h('button', { onclick: () => location.reload() }, 'Carregar a versão nova')),
    h('main', null));
  rede(); ir(telas[0]);
}
function rede() {
  const sem = document.getElementById('semrede'), nova = document.getElementById('novaversao');
  if (sem) sem.hidden = navigator.onLine && !E.semServidor;
  if (nova) nova.hidden = !E.versaoNova;
}
// Uma página aberta há dias continua na versão antiga; oferece a troca sem interromper ninguém.
const VERSAO = new URL(import.meta.url).searchParams.get('v');
let conferida = Date.now();
async function conferirVersao() {
  if (Date.now() - conferida < 5 * 60000) return;
  conferida = Date.now();
  try {
    const v = (await (await fetch('index.html', { cache: 'no-cache' })).text()).match(/app\.js\?v=(\w+)/)?.[1];
    if (v && v !== VERSAO) { E.versaoNova = true; rede(); }
  } catch { /* sem conexão: confere depois */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirVersao(); });
setInterval(conferirVersao, 30 * 60000);
addEventListener('online', rede); addEventListener('offline', rede);
setInterval(() => { if (E.perfil) { contar(); desenhar(); } }, 60000);

function ir(tela) {
  pararTela(); pararTela = () => {}; aoCarregarProdutos = () => {};
  E.tela = tela; desenhar = () => {};
  document.querySelectorAll('nav [data-tela]').forEach(b => b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const main = document.querySelector('main');
  main.replaceChildren();
  TELAS[tela][1](main);
  contar();
}
const topo = (titulo, ...extra) => h('div', { class: 'topo' }, h('h1', null, titulo), h('div', { class: 'linha' }, extra));

// ---------- Cartões ----------
// Toda nota com previsão mostra a data, em qualquer tela, até o produto chegar.
const etiquetaData = f => {
  const cor = L.alertaChegada(f, new Date(), ALERTAS, EXPEDIENTE), data = L.dataPrevista(f);
  return data && h('span', { class: 'tempo ' + cor }, `${cor === 'vermelho' ? 'atrasado, era' : 'chega'} ${L.dataBR(data)}`);
};
// Ao lado, há quanto tempo a nota espera pelo setor. Na lista do que está para chegar, basta a data.
const etiquetas = (f, chegando) => {
  const data = etiquetaData(f), a = new Date();
  if (f.etapa === 'chegada') return data || h('span', { class: 'tempo' }, 'sem previsão');
  return [data, !(chegando && data) && h('span', { class: 'tempo ' + L.alerta(f, a, ALERTAS, EXPEDIENTE) }, L.haQuanto(f.etapaDesde, a))];
};
const mesmaNota = f => E.faltas.filter(x => x.nota === f.nota && x.id !== f.id).length;

const descricao = f => h('div', null, h('div', { class: 'produto' }, f.produto),
  h('small', null, [f.sku && `SKU ${f.sku}`, f.marca, f.epi && E.perfil.setor !== 'compras_epi' && 'EPI', `${f.quantidade} un.`, !ehSeparacao() && SETORES[L.estoqueDe(f)]].filter(Boolean).join(' · ')),
  f.comentario && h('div', { class: 'comentario' }, h('strong', null, f.comentario.nome), `, ${f.comentario.em?.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) || 'agora'}: ${f.comentario.texto}`));
// Cartão só de leitura: consulta e encerradas.
function cartaoFixo(f, titulo, etiqueta, texto) {
  // A lista de encerradas não é ao vivo: o cartão se refaz depois de um comentário.
  const aoComentar = c => el.replaceWith(cartaoFixo({ ...f, comentario: c }, titulo, etiqueta, texto));
  const el = h('article', { class: 'cartao' },
    h('div', { class: 'cab' }, h('span', { class: 'nota' }, titulo), etiquetaData(f), h('span', { class: 'tempo' }, etiqueta)),
    h('div', { class: 'meio' }, descricao(f), h('div', null, texto)),
    h('div', { class: 'fim' }, botaoEnviar(f), botaoPrevisao(f), h('button', { onclick: () => dialogoDetalhe(f, aoComentar) }, ehLogistica() ? 'Detalhes e comentário' : 'Detalhes')));
  return el;
}

function resumoCartao(f, situacao) {
  const outras = mesmaNota(f), chegando = typeof situacao === 'string';
  return [h('div', { class: 'cab' }, h('span', { class: 'nota' }, `Nota ${f.nota}`), etiquetas(f, chegando)), h('div', { class: 'meio' },
    descricao(f),
    (f.etapa === 'cliente') && f.chegouEm && h('div', { class: 'escolhido' }, 'O produto já chegou. Confirme com o cliente e solicite o envio.'),
    (f.etapa === 'cliente') && !f.chegouEm && !L.dataPrevista(f) && h('div', null, 'Previsão: ', h('strong', null, L.dataBR(f.previsao))),
    (f.etapa === 'avisar') && h('div', { class: 'escolhido' }, 'Pedido enviado. Falta informar o cliente.'),
    outras > 0 && h('small', null, `Mais ${outras} ${outras === 1 ? 'item' : 'itens'} desta nota em aberto`),
    chegando && h('small', null, situacao))];
}
function botoes(f) {
  return L.acoesDa(f).filter(([, a]) => pode(a, f) && (!a.todos || devePrever(f))).map(([id, a], i) =>
    h('button', { class: i === 0 ? 'forte' : '', onclick: () => dialogoAcao(f, id) }, a.botao));
}
// Informar a previsão é a tarefa de compras; para os outros, é uma opção a mais na nota.
const devePrever = f => f.etapa === 'previsao' && (E.perfil.admin || L.setorDe(f) === E.perfil.setor);
const botaoPrevisao = f => { const x = !devePrever(f) && L.acoesDa(f).find(([, a]) => a.todos); return x && h('button', { onclick: () => dialogoAcao(f, x[0]) }, x[1].botao); };
const botaoEnviar = f => f.aberta && h('button', { onclick: () => dialogoEnviar(f) }, 'Enviar para outro setor');
const cartao = (f, situacao) => h('article', { class: 'cartao' }, resumoCartao(f, situacao),
  h('div', { class: 'fim' }, botoes(f), botaoEnviar(f), botaoPrevisao(f), h('button', { onclick: () => dialogoDetalhe(f) }, 'Detalhes')));

// Lista de marcas para filtrar; devolve a escolhida, ou '' se ela não tem mais itens.
function seletorMarca(id) {
  const el = h('select', { id, 'aria-label': 'Marca', onchange: () => desenhar() });
  return { el, escolhida(grupos) {
    const atual = grupos.some(g => g.id === el.value) ? el.value : '';
    if (document.activeElement !== el || !el.options.length || el.value !== atual) {
      el.replaceChildren(h('option', { value: '' }, 'Todas as marcas'), ...grupos.map(g => h('option', { value: g.id }, `${g.nome} (${g.faltas.length})`)));
      el.value = atual;
    }
    return atual;
  } };
}

// ---------- Minha fila ----------
// A separação vê também o que ainda não teve resposta, porque o produto pode chegar antes.
const ESPERA = { previsao: 'Previsão ainda não informada', cliente: 'Atendimento está consultando o cliente', chegada: 'O cliente está aguardando' };
const aguardaChegar = f => f.etapa in ESPERA && !f.chegouEm;

function telaFila(main) {
  const compras = ehCompras() || E.perfil.admin;
  // Quem recebe a mercadoria tem, embaixo das tarefas, tudo o que está para chegar.
  const recebidos = () => { const s = E.perfil.admin ? E.setorFila : E.perfil.setor; return L.ESTOQUES.includes(s) ? [s] : !E.perfil.admin && E.perfil.recebe || []; };
  const lista = h('div');
  const filtro = E.perfil.admin && h('select', { 'aria-label': 'Setor', onchange: ev => { E.setorFila = ev.target.value; contar(); desenhar(); } },
    h('option', { value: '' }, 'Todos os setores'), L.COM_FILA.map(s => h('option', { value: s, selected: s === E.setorFila }, SETORES[s])));
  const agrupar = compras && h('label', { class: 'marcar' }, h('input', { type: 'checkbox', checked: E.agrupar, onchange: ev => { E.agrupar = ev.target.checked; desenhar(); } }), 'Agrupar por marca');
  const marca = (compras || recebidos().length > 0) && seletorMarca('marcafila');
  main.append(topo('Minha fila', filtro, marca && marca.el, agrupar), lista);
  desenhar = () => {
    if (!E.carregou) return lista.replaceChildren(h('p', { class: 'vazio' }, 'Carregando…'));
    const toda = minhaFila(), chegando = L.porPrevisao(E.faltas.filter(f => aguardaChegar(f) && recebidos().includes(L.estoqueDe(f)) && !toda.includes(f)));
    const id = marca && marca.escolhida(L.porMarca([...toda, ...chegando])), daMarca = f => !id || L.idMarca(f.marca) === id;
    const fila = toda.filter(daMarca), esperando = chegando.filter(daMarca);
    if (!fila.length && !esperando.length) return lista.replaceChildren(h('p', { class: 'vazio' }, 'Nada pendente para o seu setor.'));
    const verificar = compras && E.agrupar ? fila.filter(f => f.etapa === 'previsao') : [];
    const outras = fila.filter(f => !verificar.includes(f));
    lista.replaceChildren(
      ...L.porMarca(verificar).map(g => h('section', { class: 'grupo' },
        h('div', { class: 'topo' }, h('div', null, h('h2', null, `${g.nome} (${g.faltas.length})`), prazo(g.nome)),
          h('div', { class: 'linha' },
            h('button', { onclick: () => copiar(L.listaDaMarca(g.nome, g.faltas)) }, 'Copiar lista'),
            g.faltas.length > 1 && h('button', { onclick: () => dialogoLote(g, g.faltas, 'previsao_informada') }, 'Mesma previsão para vários'))),
        h('div', { class: 'lista' }, g.faltas.map(cartao)))),
      ...(outras.length ? [h('section', { class: 'grupo' }, verificar.length || esperando.length ? h('div', { class: 'topo' }, h('h2', null, verificar.length ? 'Outras pendências' : `${ehCompras() ? 'Pendências' : ETAPAS.envio.nome} (${outras.length})`)) : null, h('div', { class: 'lista' }, outras.map(cartao)))] : []),
      ...(esperando.length ? [h('section', { class: 'grupo', id: 'chegando' }, h('div', { class: 'topo' }, h('h2', null, `Aguardando chegada${ehCompras() ? ` em ${recebidos().map(s => SETORES[s]).join(', ')}` : ''} (${esperando.length})`)), h('div', { class: 'lista' }, esperando.map(f => cartao(f, ESPERA[f.etapa]))))] : []));
  };
  desenhar();
}

// ---------- Aguardando chegada (separação e compras) ----------
function telaChegadas(main) {
  const lista = h('div');
  const marca = seletorMarca('marcachegada');
  main.append(topo('Aguardando chegada', marca.el), lista);
  desenhar = () => {
    if (!E.carregou) return lista.replaceChildren(h('p', { class: 'vazio' }, 'Carregando…'));
    const grupos = L.chegadasPorMarca(E.faltas.filter(f => aguardaChegar(f) && (!ehCompras() || f.etapa === 'chegada' || informaChegada(f)))), id = marca.escolhida(grupos);
    const vis = grupos.filter(g => !id || g.id === id);
    if (!vis.length) return lista.replaceChildren(h('p', { class: 'vazio' }, 'Nenhum produto aguardando chegada.'));
    lista.replaceChildren(...vis.map(g => h('section', { class: 'grupo' },
      h('div', { class: 'topo' }, h('div', null, h('h2', null, g.nome),
        h('p', { class: 'suave' }, `${g.faltas.length} ${g.faltas.length === 1 ? 'pedido' : 'pedidos'} · ${g.unidades} un. · ${g.proxima ? `próxima previsão ${L.dataBR(g.proxima)}` : 'sem previsão'}`)), variasChegadas(g)),
      h('div', { class: 'lista' }, g.faltas.map(f => cartao(f, ESPERA[f.etapa]))))));
  };
  desenhar();
}

// Compras resolve de uma vez os itens da marca que o cliente está aguardando.
function variasChegadas(g) {
  const lote = (acao, texto) => {
    const juntas = g.faltas.filter(f => f.etapa === 'chegada' && pode(ACOES[acao], f));
    return juntas.length > 1 && h('button', { onclick: () => dialogoLote(g, juntas, acao) }, texto);
  };
  return (E.perfil.admin || ehCompras()) && h('div', { class: 'linha' }, lote('chegou', 'Chegaram vários'), lote('previsao_alterada', 'Alterar previsão de vários'));
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); avisar('Lista copiada.'); }
  catch { abrirDialogo('Copie o texto', h('textarea', { rows: 10, readonly: true, value: texto })); }
}

// ---------- Consultar nota ----------
function telaConsulta(main) {
  const nota = numeroNota('notabusca');
  const saida = h('div', { 'aria-live': 'polite' });
  const vazio = t => saida.replaceChildren(h('p', { class: 'vazio' }, t));
  let n = '', faltas = null, espera;
  desenhar = () => {
    if (!faltas) return;
    if (!faltas.length) return vazio(`Nenhuma falta registrada para a nota ${n}. Confira se o número está certo.`);
    saida.replaceChildren(h('section', { class: 'grupo' },
      h('div', { class: 'topo' }, h('div', null, h('h2', null, `Nota ${n}`), h('p', { class: 'suave' }, `${faltas.length} ${faltas.length === 1 ? 'produto registrado' : 'produtos registrados'} como falta`))),
      h('div', { class: 'lista' }, faltas.map(f => cartaoFixo(f, ETAPAS[f.etapa].nome, L.haQuanto(f.etapaDesde, new Date()), L.situacao(f))))));
  };
  main.append(topo('Consultar nota'), h('form', { class: 'consulta', onsubmit: ev => {
    ev.preventDefault();
    const digitada = nota.value.trim(); if (!digitada) return;
    n = L.limparNota(digitada);
    pararTela(); clearTimeout(espera); faltas = null; vazio('Buscando…');
    // Fica ao vivo: se a situação mudar com a nota na tela, ela se atualiza.
    pararTela = onSnapshot(query(collection(db, 'faltas'), where('nota', 'in', [...new Set([n, digitada])])), { includeMetadataChanges: true }, s => {
      clearTimeout(espera);
      // O aparelho guarda só parte das notas: sem o servidor, a resposta poderia vir incompleta.
      if (!faltas && s.metadata.fromCache) { espera = setTimeout(() => vazio('Sem conexão. Não foi possível buscar; tente de novo.'), navigator.onLine ? 6000 : 0); return; }
      faltas = s.docs.map(lerFalta).sort((a, b) => b.aberta - a.aberta || b.etapaDesde - a.etapaDesde);
      desenhar();
    }, e => vazio(traduzir(e)));
  } }, campo('Número da nota (só números)', nota), h('button', { class: 'forte', type: 'submit' }, 'Buscar')), saida);
  nota.focus();
}

// ---------- Painel geral ----------
function telaPainel(main) {
  const busca = h('input', { id: 'busca', type: 'search', placeholder: 'Nota, SKU ou produto', 'aria-label': 'Buscar', value: E.busca, oninput: ev => { E.busca = ev.target.value; desenhar(); } });
  const marcas = h('select', { id: 'marca', 'aria-label': 'Marca', onchange: ev => { E.marca = ev.target.value; desenhar(); } });
  const abas = h('div', { class: 'abas' }), quadro = h('div', { class: 'quadro' }), antigas = h('div', { class: 'lista' });
  let ultimo = null;
  const dono = s => (s === 'compras' && ehCompras() && !E.perfil.recebe?.length) || (s === 'separacao' && ehSeparacao()) ? SETORES[E.perfil.setor] : s === 'compras' ? 'Compras' : SETORES[s];
  const mais = h('button', { onclick: ev => executar(ev.target, async () => {
    const s = await getDocs(query(collection(db, 'faltas'), orderBy('fechadaEm', 'desc'), ...(ultimo ? [startAfter(ultimo)] : []), limit(30)));
    ultimo = s.docs.at(-1) || ultimo;
    antigas.append(...s.docs.map(lerFalta).filter(visivel).map(f => cartaoFixo(f, `Nota ${f.nota}`, ETAPAS[f.etapa].nome, `Encerrada em ${f.fechadaEm.toLocaleDateString('pt-BR')}`)));
    if (s.size < 30) mais.hidden = true;
    if (!antigas.children.length) avisar(mais.hidden ? 'Ainda não há faltas encerradas.' : 'Nenhuma entre as mais recentes. Clique de novo para ver as anteriores.');
  }) }, 'Ver encerradas');
  main.append(topo('Painel geral'), h('div', { class: 'filtros' }, busca, marcas), abas, quadro,
    h('section', { class: 'grupo' }, h('div', { class: 'topo' }, h('h2', null, 'Encerradas'), mais), antigas));
  main.querySelector('section').style.marginTop = '28px';
  desenhar = () => {
    const grupos = L.porMarca(E.faltas).sort((a, b) => a.nome.localeCompare(b.nome));
    if (document.activeElement !== marcas) marcas.replaceChildren(h('option', { value: '' }, 'Todas as marcas'), ...grupos.map(g => h('option', { value: g.id }, `${g.nome} (${g.faltas.length})`)));
    if (!grupos.some(g => g.id === E.marca)) E.marca = '';
    marcas.value = E.marca;
    const q = L.normalizar(E.busca);
    const vis = E.faltas.filter(f => (!E.marca || L.idMarca(f.marca) === E.marca) && (!q || L.normalizar(`${f.nota} ${f.sku} ${f.produto}`).includes(q)));
    const de = Object.fromEntries(ABERTAS.map(e => [e, vis.filter(f => f.etapa === e)]));
    abas.replaceChildren(...ABERTAS.map(e => h('button', { 'aria-pressed': String(e === E.aba), onclick: () => { E.aba = e; desenhar(); } }, `${ETAPAS[e].nome} (${de[e].length})`)));
    quadro.replaceChildren(...ABERTAS.map(e => h('section', { class: 'coluna' + (e === E.aba ? ' ativa' : '') },
      h('div', null, h('h2', null, `${ETAPAS[e].nome} (${de[e].length})`), h('small', null, dono(ETAPAS[e].setor))),
      de[e].map(f => h('button', { class: 'cartao', onclick: () => dialogoDetalhe(f) }, resumoCartao(f))),
      !de[e].length && h('small', null, 'Nenhuma'))));
  };
  desenhar();
}

// ---------- Nova falta ----------
let seq = 0;
function telaNova(main) {
  const nota = numeroNota('nota');
  // A falta é do estoque de quem registra; quem atende mais de um escolhe.
  const estoques = L.registraEm(E.perfil), estoque = estoques.length > 1 && h('select', { id: 'estoque', required: true }, h('option', { value: '' }, 'Escolha o estoque'), estoques.map(s => h('option', { value: s }, SETORES[s])));
  const itens = h('div', { class: 'corpo' }), lista = [];
  // Para avisar de repetida: a logística não acompanha a lista, então busca as abertas da nota digitada.
  let abertas = () => E.faltas;
  if (ehLogistica()) {
    let daNota = []; abertas = () => daNota;
    nota.addEventListener('change', async () => {
      const n = L.limparNota(nota.value); daNota = [];
      if (!n) return;
      const s = await getDocs(query(collection(db, 'faltas'), where('nota', '==', n), where('aberta', '==', true))).catch(() => null);
      if (s && n === L.limparNota(nota.value)) { daNota = s.docs.map(lerFalta); lista.forEach(it => it.conferir()); }
    });
  }
  itens.style.display = 'grid'; itens.style.gap = '12px';

  function novoItem() {
    const n = ++seq, it = { produto: null, manual: false };
    const busca = h('input', { id: `prod${n}`, autocomplete: 'off', placeholder: 'SKU ou parte do nome' });
    const qtd = h('input', { id: `qtd${n}`, type: 'number', min: 1, max: 99999, step: 1, value: 1, required: true, inputmode: 'numeric' });
    const sug = h('div', { class: 'sugestoes', hidden: true }), escolhido = h('div', { class: 'escolhido', hidden: true });
    const sku = h('input', { maxlength: 60 }), nome = h('input', { maxlength: 200 }), [marca, opcoes] = campoMarca();
    const manual = h('div', { class: 'manual', hidden: true }, campo('SKU, se souber', sku), campo('Produto', nome), campo('Marca', marca), opcoes);
    const repetida = h('p', { class: 'atencao', hidden: true });
    const conferir = () => {
      const s = it.produto?.sku, igual = s && L.limparNota(nota.value) && abertas().some(f => f.sku === s && L.limparNota(f.nota) === L.limparNota(nota.value));
      repetida.hidden = !igual; repetida.textContent = igual ? 'Já existe uma falta aberta deste produto nesta nota.' : '';
    };
    const escolher = p => {
      it.produto = p; it.manual = false; manual.hidden = true; sug.hidden = true;
      busca.value = p.sku; escolhido.hidden = false;
      escolhido.replaceChildren(h('strong', null, p.nome), h('br'), `Marca: ${p.marca || 'não cadastrada'}`);
      conferir();
    };
    const naoAchei = () => { it.manual = true; it.produto = null; sug.hidden = true; escolhido.hidden = true; manual.hidden = false; if (/^\S*\d\S*$/.test(busca.value.trim())) sku.value = busca.value; else nome.value = busca.value; nome.focus(); };
    const procurar = () => {
      const r = L.buscarProdutos(E.produtos, busca.value);
      sug.hidden = busca.value.trim().length < 2;
      if (!E.produtosProntos) return sug.replaceChildren(h('p', { class: 'espera' }, 'Carregando a lista de produtos…'));
      sug.replaceChildren(...r.map(p => h('button', { type: 'button', onclick: () => escolher(p) }, p.nome, h('br'), h('small', null, [p.sku, p.marca].filter(Boolean).join(' · ')))),
        h('button', { type: 'button', onclick: naoAchei }, 'Não encontrei: digitar manualmente'));
    };
    it.conferir = conferir;
    it.procurar = () => { if (!it.produto && !it.manual && busca.value) procurar(); };
    busca.addEventListener('input', () => { it.produto = null; escolhido.hidden = true; conferir(); procurar(); });
    // Leitor de código de barras ou digitação completa: Enter escolhe o SKU exato.
    busca.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const r = L.buscarProdutos(E.produtos, busca.value);
      if (r.length && (r.length === 1 || r[0].s === L.normalizar(busca.value))) escolher(r[0]);
    });
    nota.addEventListener('input', conferir);
    const tirar = h('button', { type: 'button', class: 'link', onclick: () => {
      if (lista.length === 1) return;
      lista.splice(lista.indexOf(it), 1); el.remove();
    } }, 'Remover item');
    const el = h('div', { class: 'item' }, h('div', { class: 'campos' }, campo('Produto', busca), campo('Quantidade', qtd)), sug, escolhido, manual, repetida, h('div', null, tirar));
    it.el = el;
    it.ler = () => {
      const quantidade = Number(qtd.value);
      if (!Number.isInteger(quantidade) || quantidade < 1) throw new Aviso('Confira a quantidade.');
      if (it.manual) {
        if (!nome.value.trim()) throw new Aviso('Escreva o nome do produto.');
        return { sku: sku.value.trim(), nome: nome.value.trim(), marca: marca.value.trim(), quantidade, foraCatalogo: true };
      }
      if (!it.produto) throw new Aviso('Escolha o produto na lista que aparece ao digitar.');
      const { sku: s, nome: p, marca: m } = it.produto;
      return { sku: s, nome: p, marca: m, quantidade, foraCatalogo: false };
    };
    lista.push(it); itens.append(el);
  }
  novoItem();
  aoCarregarProdutos = () => lista.forEach(it => it.procurar());
  const obs = h('textarea', { id: 'obs', maxlength: 500, rows: 2 });
  const botao = h('button', { class: 'forte', type: 'submit' }, 'Registrar falta');
  main.append(topo('Nova falta'), h('form', { class: 'painel estreito', onsubmit: ev => {
    ev.preventDefault();
    executar(botao, async () => {
      const n = L.limparNota(nota.value);
      if (!n) throw new Aviso('Digite o número da nota.');
      const prontos = lista.map(it => [it, { ...it.ler(), observacao: obs.value.trim() }]);
      const r = await Promise.allSettled(prontos.map(([, d]) => criarFalta(n, d, estoque ? estoque.value : estoques[0])));
      r.forEach((x, i) => { if (x.status === 'fulfilled') { lista.splice(lista.indexOf(prontos[i][0]), 1); prontos[i][0].el.remove(); } });
      const falhas = r.filter(x => x.status === 'rejected');
      if (falhas.length) throw r.length === falhas.length ? falhas[0].reason : new Aviso('Alguns itens não foram salvos. Eles continuam na tela; tente de novo.');
      avisar(r.length === 1 ? 'Falta enviada para compras.' : `${r.length} faltas enviadas para compras.`);
      nota.value = ''; obs.value = ''; novoItem(); nota.focus();
    });
  } }, estoque && campo('Estoque', estoque), campo('Número da nota (só números)', nota), itens, h('div', null, h('button', { type: 'button', onclick: novoItem }, 'Adicionar outro produto')),
    campo('Observação (não escreva dados do cliente)', obs), botao));
  nota.focus();
}

// ---------- Ações ----------
function camposPrevisao() {
  const data = h('input', { type: 'date', min: L.dataLocal(new Date()), required: true });
  const sem = h('input', { type: 'checkbox', onchange: () => { data.disabled = sem.checked; if (sem.checked) data.value = ''; } });
  return { el: [campo('Data prevista de chegada', data), h('label', { class: 'marcar' }, sem, 'Sem previsão')], ler: () => sem.checked ? null : data.value };
}

function formulario(titulo, conteudo, rotulo, enviar) {
  const ok = h('button', { class: 'forte', type: 'submit' }, rotulo);
  const d = abrirDialogo(titulo, h('form', { onsubmit: async ev => {
    ev.preventDefault();
    if (await executar(ok, enviar)) d.close();
  } }, conteudo, h('div', { class: 'linha' }, ok, h('button', { type: 'button', onclick: () => d.close() }, 'Voltar'))));
  return d;
}

function dialogoAcao(f, acao) {
  const comData = acao === 'previsao_informada' || acao === 'previsao_alterada';
  const prev = comData && camposPrevisao();
  const obs = h('textarea', { maxlength: 400, rows: 2 });
  formulario(ACOES[acao].botao, [
    h('p', null, h('strong', null, `Nota ${f.nota}`), h('br'), `${f.produto} · ${f.quantidade} un.`),
    (comData || (f.etapa === 'cliente' && !f.chegouEm)) && prazo(f.marca), comData && L.dataPrevista(f) && h('p', null, 'Previsão atual: ', h('strong', null, L.dataBR(f.previsao))), prev && prev.el,
    campo('Observação, se precisar (não escreva dados do cliente)', obs),
    h('small', null, acao === 'cliente_aguarda' ? `Vai para a fila da ${SETORES[L.estoqueDe(f)]}, em "Aguardando chegada".` : ETAPAS[ACOES[acao].para].aberta ? `Vai para: ${SETORES[L.setorDe(f, ACOES[acao].para)]}, em "${ETAPAS[ACOES[acao].para].nome}".` : 'Esta falta será encerrada.')
  ], 'Confirmar', async () => {
    await mudar(f, acao, { previsao: prev ? prev.ler() : null, detalhe: obs.value.trim() });
    avisar('Registrado.');
  });
}

// Fora do fluxo: qualquer setor manda a falta para outro, sempre com o motivo.
function dialogoEnviar(f) {
  const motivo = h('textarea', { maxlength: 400, rows: 3, required: true }), aviso = h('small', { role: 'status' });
  const setor = h('select', { required: true, onchange: () => {
    const para = setor.value && L.entradaEm(f, setor.value);
    aviso.textContent = !para ? '' : `Vai para: ${SETORES[setor.value]}, em "${ETAPAS[para].nome}".${para === 'previsao' && f.chegouEm ? ' A chegada registrada será desfeita.' : ''}`;
  } }, h('option', { value: '' }, 'Escolha o setor'), L.destinos(f).map(s => h('option', { value: s }, SETORES[s])));
  formulario('Enviar para outro setor', [
    h('p', null, h('strong', null, `Nota ${f.nota}`), h('br'), `${f.produto} · ${f.quantidade} un.`),
    campo('Setor', setor), campo('Motivo (não escreva dados do cliente)', motivo), aviso
  ], 'Confirmar', async () => {
    const detalhe = motivo.value.trim();
    if (!detalhe) throw new Aviso('Informe o motivo.');
    await mudar(f, 'encaminhada', { detalhe, setor: setor.value });
    avisar(`Enviada para ${SETORES[setor.value]}.`);
  });
}

const LOTES = { previsao_informada: 'Previsão para', previsao_alterada: 'Nova data para', chegou: 'Chegaram:' };
function dialogoLote(g, faltas, acao) {
  const chegada = acao === 'chegou', prev = !chegada && camposPrevisao(), andamento = h('small', { role: 'status' });
  // A primeira previsão costuma valer para todas; nas outras ações, cada item é escolhido.
  const inicio = acao === 'previsao_informada';
  const marcados = faltas.map(f => [f, h('input', { type: 'checkbox', checked: inicio })]);
  const todos = h('input', { type: 'checkbox', checked: inicio, onchange: () => marcados.forEach(([, c]) => { c.checked = todos.checked; }) });
  formulario(`${LOTES[acao]} ${g.nome}`, [prazo(g.nome),
    h('label', { class: 'marcar' }, todos, 'Marcar todos'),
    h('div', { class: 'escolhas' }, marcados.map(([f, c]) => h('label', { class: 'marcar' }, c, [`Nota ${f.nota}`, f.produto, `${f.quantidade} un.`, SETORES[L.estoqueDe(f)], !inicio && L.dataBR(f.previsao)].filter(Boolean).join(' · ')))),
    prev && prev.el, chegada && h('small', null, 'Cada item vai para a separação do seu estoque, em "Separar e enviar".'), andamento
  ], 'Aplicar aos marcados', async () => {
    const alvo = marcados.filter(([, c]) => c.checked).map(([f]) => f);
    if (!alvo.length) throw new Aviso('Marque pelo menos um item.');
    const previsao = prev ? prev.ler() : null, falhas = [];
    // Um por vez: as chegadas somam no mesmo registro da marca e, juntas, se atropelariam.
    for (const [i, f] of alvo.entries()) {
      andamento.textContent = `Registrando ${i + 1} de ${alvo.length}…`;
      try { await mudar(f, acao, { previsao }); } catch (e) { falhas.push(e); }
    }
    andamento.textContent = '';
    if (falhas.length === alvo.length) throw falhas[0];
    avisar(falhas.length ? `${alvo.length - falhas.length} de ${alvo.length} atualizados. Os outros continuam na lista.` : `${alvo.length} ${alvo.length === 1 ? 'item atualizado' : 'itens atualizados'}.`, falhas.length > 0);
  });
}

function dialogoDetalhe(f, aoComentar) {
  const lista = h('ul', { class: 'historico' }, h('li', null, 'Carregando histórico…'));
  const texto = h('input', { maxlength: 400, 'aria-label': 'Comentário', placeholder: 'Comentário (sem dados do cliente)' });
  const d = abrirDialogo(`Nota ${f.nota}`, [
    h('dl', { class: 'dados' }, [['Produto', f.produto], ['SKU', f.sku || 'não informado'], ['Marca', f.marca || 'não informada'], ['Quantidade', f.quantidade], ['Estoque', SETORES[L.estoqueDe(f)]],
      ['Etapa', ETAPAS[f.etapa].nome], ['Previsão', f.etapa === 'previsao' ? 'ainda não informada' : f.respondidaEm ? L.dataBR(f.previsao) : f.chegouEm ? 'chegou antes da previsão' : 'ainda não informada'], ['Observação', f.observacao]]
      .filter(x => x[1] !== '').map(([a, b]) => [h('dt', null, a), h('dd', null, String(b))])),
    f.foraCatalogo && h('div', null, h('span', { class: 'selo' }, 'Produto fora do catálogo')),
    prazo(f.marca),
    h('div', { class: 'linha' }, [...botoes(f), botaoEnviar(f), botaoPrevisao(f)].filter(Boolean).map(b => { b.addEventListener('click', () => d.close()); return b; })),
    h('h3', null, 'Histórico'), lista,
    h('form', { class: 'comentar', onsubmit: ev => {
      ev.preventDefault();
      const detalhe = texto.value.trim(); if (!detalhe) return;
      executar(ev.submitter, async () => {
        await mudar(f, 'comentario', { detalhe });
        aoComentar?.({ nome: E.perfil.nome, texto: detalhe, em: new Date() });
        avisar('Comentário salvo.'); d.close();
      });
    } }, texto, h('button', { type: 'submit' }, 'Comentar')),
    h('div', { class: 'linha' }, h('button', { onclick: () => d.close() }, 'Fechar'),
      f.aberta && E.perfil.admin && h('button', { class: 'perigo', onclick: () => { d.close(); dialogoAcao(f, 'anulada'); } }, 'Anular registro'))
  ]);
  getDocs(query(collection(db, 'faltas', f.id, 'historico'), orderBy('versao'))).then(s => {
    lista.replaceChildren(...s.docs.map(x => x.data()).map(r => h('li', null, h('strong', null, r.nome), ` ${ACOES[r.acao]?.feito || r.acao}`,
      r.detalhe && [': ', r.detalhe], h('br'), h('small', null, hora(r.criadoEm)?.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) || ''))));
  }).catch(e => lista.replaceChildren(h('li', null, traduzir(e))));
}

// ---------- Resumo ----------
const MAXIMO = 3000; // cada registro lido conta no limite gratuito do dia
function telaResumo(main) {
  const dias = h('select', { 'aria-label': 'Período', onchange: () => buscar() }, [['30', 'Últimos 30 dias'], ['7', 'Últimos 7 dias'], ['90', 'Últimos 90 dias'], ['365', 'Último ano']].map(([v, t]) => h('option', { value: v }, t)));
  const corpo = h('div'); let faltas = [], pedido = 0;
  const baixar = h('button', { disabled: true, onclick: () => {
    const antigas = E.faltas.filter(a => !faltas.some(f => f.id === a.id)); // abertas antes do período também entram na cópia
    const dt = d => d ? d.toLocaleString('pt-BR') : '';
    const csv = L.paraCSV([['Nota', 'SKU', 'Produto', 'Marca', 'Quantidade', 'Etapa', 'Registrada em', 'Registrada por', 'Previsão informada em', 'Primeira previsão', 'Previsão atual', 'Chegou em', 'Encerrada em', 'Observação', 'Setor de compras', 'Estoque'],
      ...[...faltas, ...antigas].map(f => [f.nota, f.sku, f.produto, f.marca, f.quantidade, ETAPAS[f.etapa].nome, dt(f.criadoEm), f.criadoNome, dt(f.respondidaEm), f.primeiraPrevisao ? L.dataBR(f.primeiraPrevisao) : '', f.previsao ? L.dataBR(f.previsao) : '', dt(f.chegouEm), dt(f.fechadaEm), f.observacao, SETORES[L.setorCompras(f)], SETORES[L.estoqueDe(f)]])]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    h('a', { href: url, download: `faltas-${L.dataLocal(new Date())}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } }, 'Baixar cópia (CSV)');
  main.append(topo('Resumo', dias, baixar), corpo);

  async function buscar() {
    const meu = ++pedido;
    baixar.disabled = true;
    corpo.replaceChildren(h('p', { class: 'vazio' }, 'Carregando…'));
    const de = new Date(); de.setDate(de.getDate() - Number(dias.value));
    try {
      const r = (await getDocs(query(collection(db, 'faltas'), where('criadoEm', '>=', de), orderBy('criadoEm', 'desc'), limit(MAXIMO)))).docs.map(lerFalta);
      if (meu !== pedido) return; // já escolheram outro período
      faltas = r; baixar.disabled = false;
      mostrar();
    } catch (e) { if (meu === pedido) corpo.replaceChildren(h('p', { class: 'erro' }, traduzir(e))); }
  }
  const numero = (v, t) => h('div', null, h('strong', null, v), h('span', null, t));
  const barras = (titulo, linhas, valor) => {
    const max = Math.max(1, ...linhas.map(l => l[1]));
    return h('section', { class: 'painel' }, h('h2', null, titulo), !linhas.length && h('p', { class: 'suave' }, 'Sem registros no período.'),
      linhas.map(([n, v, extra]) => { const i = h('i'); i.style.width = `${100 * v / max}%`;
        return h('div', { class: 'barra' }, h('div', { class: 'rotulo' }, h('span', null, n), h('strong', null, valor(v))), h('div', { class: 'trilho' }, i), extra && h('small', null, extra)); }));
  };
  function mostrar() {
    const agora = new Date(), r = L.resumir(faltas, agora, ALERTAS, EXPEDIENTE);
    const paradas = E.faltas.filter(f => L.alerta(f, agora, ALERTAS, EXPEDIENTE) === 'vermelho').length;
    const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
    const extra = x => [x.atrasos && pl(x.atrasos, 'atraso', 'atrasos'), x.cancelados && pl(x.cancelados, 'cancelamento', 'cancelamentos')].filter(Boolean).join(' · ');
    corpo.replaceChildren(faltas.length === MAXIMO ? h('p', { class: 'atencao' }, `Período muito grande: mostrando os ${MAXIMO.toLocaleString('pt-BR')} registros mais recentes.`) : '', h('div', { class: 'numeros' },
      numero(E.faltas.length, 'abertas agora'), numero(paradas, 'atrasadas agora'), numero(r.total, 'registradas no período'),
      numero(r.respostaMedia == null ? 'sem dados' : `${r.respostaMedia.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`, 'até informar a previsão, em horas de expediente'),
      numero(r.cancelamentos == null ? 'sem dados' : `${Math.round(100 * r.cancelamentos)}%`, 'das encerradas foram canceladas')),
      barras('Abertas agora, por setor', L.COM_FILA.map(s => [SETORES[s], E.faltas.filter(f => L.setorDe(f) === s).length]), v => v),
      h('div', { class: 'duas' },
        barras('Marcas que mais faltam', r.marcas.map(x => [x.nome, x.faltas, extra(x)]), v => pl(v, 'falta', 'faltas')),
        barras('Produtos que mais faltam', r.produtos.map(x => [x.nome, x.faltas, pl(x.unidades, 'unidade', 'unidades')]), v => pl(v, 'falta', 'faltas'))));
  }
  buscar();
}

// ---------- Produtos ----------
const itensAtuais = () => E.produtos.map(p => [p.sku, p.nome, p.marca]);
const marcasAtuais = () => [...new Set(E.produtos.map(p => p.marca).filter(Boolean))].sort((a, b) => a.localeCompare(b));
function campoMarca(valor) {
  const id = 'marcas' + ++seq;
  const el = h('input', { maxlength: 80, list: id, autocomplete: 'off', value: valor || '' });
  return [el, h('datalist', { id }, marcasAtuais().map(m => h('option', { value: m })))];
}

async function salvarCatalogo(itens) {
  const esperada = E.catalogo?.versao, versao = 'v' + Date.now().toString(36), blocos = L.emBlocos(itens);
  const ref = doc(db, 'config', 'catalogo');
  await runTransaction(db, async tx => {
    const atual = (await tx.get(ref)).data();
    // Impede apagar produtos se a lista deste aparelho estiver velha ou não tiver carregado.
    if (atual?.versao !== esperada) throw new Aviso('A lista de produtos mudou ou ainda está carregando. Espere um instante e tente de novo.');
    blocos.forEach((b, i) => tx.set(doc(db, 'catalogo', `${versao}-${i}`), { itens: b }));
    tx.set(ref, { versao, blocos: blocos.length, total: itens.length, em: serverTimestamp() });
    for (let i = 0; i < (atual?.blocos || 0); i++) tx.delete(doc(db, 'catalogo', `${atual.versao}-${i}`));
  });
}

function dialogoProduto(p, novo) {
  const sku = h('input', { maxlength: 60, required: true, autocomplete: 'off', value: p.sku || '', disabled: !novo });
  const nome = h('input', { maxlength: 200, required: true, autocomplete: 'off', value: p.nome || '' });
  const [marca, opcoes] = campoMarca(p.marca);
  formulario(novo ? 'Novo produto' : 'Editar produto', [campo('SKU', sku), campo('Nome', nome), campo('Marca', marca), opcoes], 'Salvar produto', async () => {
    const limpo = el => el.value.replace(/\s+/g, ' ').trim();
    const item = [limpo(sku), limpo(nome), limpo(marca)];
    if (!item[0] || !item[1]) throw new Aviso('Preencha o SKU e o nome.');
    if (novo && E.produtos.some(x => x.sku === item[0])) throw new Aviso('Já existe um produto com este SKU.');
    await salvarCatalogo(L.juntarCatalogo(itensAtuais(), [item]).itens);
    avisar('Produto salvo.');
  });
}

function telaProdutos(main) {
  const situacao = h('p'), fora = h('section', { class: 'grupo' }), previa = h('div'), achados = h('div'), epi = h('div', { class: 'escolhas' });
  // Marcas de EPI: a falta vai para Compras EPI; as outras, para Compras geral.
  let salvas = null, gravando = false; // marcas já gravadas como EPI
  const estadoEpi = h('p', { id: 'estadoepi', role: 'status' });
  const caixas = new Map();
  const salvarEpi = h('button', { class: 'forte', onclick: ev => executar(ev.target, async () => {
    const marcadas = [...caixas.values()].filter(x => x.el.checked).map(x => x.nome);
    const eram = new Set(salvas.map(L.idMarca)), sao = new Set(marcadas.map(L.idMarca));
    const trocar = E.faltas.filter(f => { const m = L.idMarca(f.marca); return f.marca && eram.has(m) !== sao.has(m) && !!f.epi !== sao.has(m); });
    const r = await Promise.allSettled(trocar.map(f => mudar(f, 'compras_trocada')));
    const falha = r.find(x => x.status === 'rejected');
    if (falha) throw falha.reason;
    await setDoc(doc(db, 'config', 'epi'), { marcas: marcadas });
    avisar(trocar.length ? `Marcas salvas. ${trocar.length} ${trocar.length === 1 ? 'falta aberta mudou' : 'faltas abertas mudaram'} de setor.` : 'Marcas salvas.');
  }) }, 'Salvar marcas de EPI');
  function listarEpi() {
    if (!salvas) return;
    const nomes = new Map([...salvas, ...marcasAtuais(), ...E.faltas.map(f => f.marca).filter(Boolean)].map(m => [L.idMarca(m), m])), ids = new Set(salvas.map(L.idMarca));
    for (const [id, nome] of nomes) if (!caixas.has(id)) {
      const x = { nome, el: h('input', { type: 'checkbox', checked: ids.has(id), onchange: () => { x.mexeu = true; listarEpi(); } }) };
      caixas.set(id, x);
    }
    // As caixas acompanham o que está gravado, menos as que a pessoa mudou e ainda não salvou.
    for (const [id, x] of caixas) {
      if (x.el.checked === ids.has(id)) x.mexeu = false;
      else if (!x.mexeu) x.el.checked = ids.has(id);
    }
    const mudou = [...caixas.values()].some(x => x.mexeu);
    estadoEpi.className = mudou ? 'falta-salvar' : '';
    estadoEpi.textContent = mudou ? 'Há mudanças ainda não salvas. Clique em "Salvar marcas de EPI".'
      : gravando ? 'Salvando…' : salvas.length ? `Salvas como EPI: ${[...salvas].sort((a, b) => a.localeCompare(b)).join(', ')}.` : 'Nenhuma marca salva como EPI.';
    if (epi.children.length !== caixas.size) epi.replaceChildren(...[...caixas.values()].sort((a, b) => a.nome.localeCompare(b.nome)).map(x => h('label', { class: 'marcar' }, x.el, x.nome)));
    salvarEpi.hidden = !caixas.size;
  }
  pararTela = onSnapshot(doc(db, 'config', 'epi'), { includeMetadataChanges: true }, s => {
    if (!s.exists() && s.metadata.fromCache) return;
    salvas = marcasEpi(s); gravando = s.metadata.hasPendingWrites; listarEpi();
  }, e => avisar(traduzir(e), true));
  const busca = h('input', { id: 'buscaprod', type: 'search', placeholder: 'SKU, nome ou marca', autocomplete: 'off', oninput: () => listar() });
  const arquivo = h('input', { type: 'file', accept: '.csv,text/csv,.txt', onchange: async () => {
    const f = arquivo.files[0]; if (!f) return;
    try { mostrarPrevia(L.analisarCatalogo(L.decodificar(await f.arrayBuffer()))); }
    catch (e) { previa.replaceChildren(h('p', { class: 'erro' }, e.message)); }
  } });
  function listar() {
    const r = L.buscarProdutos(E.produtos, busca.value, 20);
    achados.replaceChildren(...r.map(p => h('div', { class: 'pessoa' },
      h('div', null, h('strong', null, p.nome), h('br'), h('small', null, [p.sku, p.marca || 'sem marca'].join(' · '))),
      h('div', { class: 'linha' }, h('button', { onclick: () => dialogoProduto(p, false) }, 'Editar'),
        h('button', { class: 'perigo', onclick: () => formulario('Remover produto', [h('p', null, `${p.sku} · ${p.nome}`), h('small', null, 'As faltas já registradas não mudam.')], 'Remover', async () => {
          await salvarCatalogo(itensAtuais().filter(i => i[0] !== p.sku)); avisar('Produto removido.');
        }) }, 'Remover')))),
      ...(busca.value.trim().length > 1 && !r.length ? [h('p', { class: 'suave' }, 'Nenhum produto encontrado.')] : []));
  }
  function mostrarPrevia({ itens, avisos: a }) {
    const linhas = [
      a.repetidos.length && `${a.repetidos.length} SKU repetidos; vale a última linha de cada um. Ex.: ${a.repetidos.slice(0, 5).join(', ')}`,
      a.semSku && `${a.semSku} linhas sem SKU foram ignoradas.`, a.semNome && `${a.semNome} linhas sem nome foram ignoradas.`,
      a.semMarca && `${a.semMarca} produtos estão sem marca.`,
      a.cientifico.length && `${a.cientifico.length} SKU foram estragados pelo Excel (ex.: ${a.cientifico[0]}). Formate a coluna como Texto e salve de novo.`,
      a.marcasUnificadas.length && `Marcas escritas de formas diferentes foram unidas. Ex.: ${a.marcasUnificadas.slice(0, 3).map(m => m.join(' / ')).join('; ')}`
    ].filter(Boolean);
    const n = v => v.toLocaleString('pt-BR'), j = L.juntarCatalogo(itensAtuais(), itens);
    previa.replaceChildren(h('div', { class: 'painel' },
      h('h2', null, `${n(itens.length)} produtos no arquivo`),
      h('p', null, `Novos: ${n(j.novos)}. Com nome ou marca diferente: ${n(j.atualizados)}. Os produtos já cadastrados que não estão no arquivo continuam.`),
      linhas.map(t => h('p', { class: 'atencao' }, t)),
      h('div', null, h('strong', null, 'Primeiros produtos do arquivo'), itens.slice(0, 5).map(i => h('div', { class: 'suave' }, i.filter(Boolean).join(' · ')))),
      h('div', null, h('button', { class: 'forte', disabled: !itens.length, onclick: ev => executar(ev.target, async () => {
        await salvarCatalogo(L.juntarCatalogo(itensAtuais(), itens).itens);
        avisar('Produtos importados.'); previa.replaceChildren(); arquivo.value = '';
      }) }, 'Importar produtos'))));
  }
  main.append(topo('Produtos', h('button', { class: 'forte', onclick: () => dialogoProduto({}, true) }, 'Novo produto')), fora,
    h('div', { class: 'painel estreito' }, situacao, campo('Procurar para editar ou remover', busca), achados), h('br'),
    h('div', { class: 'painel estreito' }, h('h2', null, 'Marcas de EPI'), h('small', null, 'As faltas das marcas assinaladas vão para Compras EPI. As outras vão para Compras geral.'), epi, estadoEpi, h('div', null, salvarEpi)), h('br'),
    h('div', { class: 'painel estreito' }, h('h2', null, 'Importar planilha'),
      campo('Arquivo CSV com as colunas SKU, Nome e Marca', arquivo),
      h('small', null, 'No Excel: Arquivo > Salvar como > CSV UTF-8. Não inclua custo nem preço.')), h('br'), previa);
  desenhar = () => {
    situacao.textContent = E.produtos.length ? `Produtos cadastrados: ${E.produtos.length.toLocaleString('pt-BR')}` : 'Nenhum produto cadastrado ainda.';
    if (!busca.value || document.activeElement !== busca) listar();
    listarEpi();
    // Digitados à mão pela separação e ainda não cadastrados, um por produto.
    const skus = new Set(E.produtos.map(p => p.sku)), nomes = new Set(E.produtos.map(p => L.normalizar(p.nome)));
    const pend = new Map(E.faltas.filter(f => f.foraCatalogo && !(f.sku && skus.has(f.sku)) && !nomes.has(L.normalizar(f.produto))).map(f => [f.sku || L.normalizar(f.produto), f]));
    fora.hidden = !pend.size;
    fora.replaceChildren(h('div', { class: 'painel estreito' }, h('h2', null, 'Digitados à mão, para cadastrar'), [...pend.values()].map(f => h('div', { class: 'pessoa' },
      h('div', null, h('strong', null, f.produto), h('br'), h('small', null, [f.sku ? `SKU ${f.sku}` : 'sem SKU', f.marca || 'sem marca', `nota ${f.nota}`].join(' · '))),
      h('button', { onclick: () => dialogoProduto({ sku: f.sku, nome: f.produto, marca: f.marca }, true) }, 'Cadastrar')))));
  };
  desenhar();
}

// ---------- Equipe ----------
async function criarConta(usuario, senha, dados, anterior) {
  // Uma segunda conexão cria a conta sem derrubar o acesso de quem administra.
  const app2 = initializeApp(config, 'nova-conta-' + Date.now()), auth2 = getAuth(app2);
  if (teste) connectAuthEmulator(auth2, 'http://127.0.0.1:9099', { disableWarnings: true });
  try {
    const email = `${usuario}.${Date.now().toString(36)}@${DOMINIO_INTERNO}`;
    const { user } = await createUserWithEmailAndPassword(auth2, email, senha);
    try {
      await runTransaction(db, async tx => {
        const refL = doc(db, 'logins', usuario), l = await tx.get(refL);
        if (!anterior && l.exists()) throw new Aviso('Este usuário já existe.');
        tx.set(doc(db, 'perfis', user.uid), { ...dados, usuario, ativo: true });
        tx.set(refL, { email, uid: user.uid });
        if (anterior) tx.update(doc(db, 'perfis', anterior), { ativo: false, substituido: true });
      });
    } catch (e) { await deleteUser(user).catch(() => {}); throw e; }
  } finally { await deleteApp(app2); }
}

function telaEquipe(main) {
  const lista = h('div', { class: 'painel' });
  const opcoes = atual => h('select', null, [...L.COM_FILA, 'logistica'].map(s => h('option', { value: s, selected: s === atual }, SETORES[s])));
  // Uma pessoa de compras pode informar a chegada por um estoque, com qualquer marca.
  const campoRecebe = (setor, atual = []) => {
    const caixas = L.ESTOQUES.map(s => [s, h('input', { type: 'checkbox', checked: atual.includes(s) })]);
    const el = h('div', { role: 'group', 'aria-label': 'Informa a chegada dos produtos de' }, h('strong', null, 'Informa a chegada dos produtos de'), caixas.map(([s, c]) => h('label', { class: 'marcar' }, c, SETORES[s])));
    const compras = () => setor.value.startsWith('compras'), ajustar = () => { el.hidden = !compras(); };
    setor.addEventListener('change', ajustar); ajustar();
    return { el, ler: () => compras() ? caixas.filter(([, c]) => c.checked).map(([s]) => s) : [] };
  };
  const campoSenha = () => h('input', { type: 'text', minlength: 8, maxlength: 60, required: true, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });

  function nova() {
    const nome = h('input', { maxlength: 60, required: true, autocomplete: 'off' });
    const usuario = h('input', { required: true, pattern: '[a-z0-9._\\-]{3,30}', title: 'De 3 a 30 letras minúsculas, números, ponto ou traço', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' });
    const senha = campoSenha(), setor = opcoes(), recebe = campoRecebe(setor);
    formulario('Novo acesso', [campo('Nome', nome), campo('Usuário (sem espaço nem acento)', usuario), campo('Senha (mínimo 8 caracteres)', senha), campo('Setor', setor), recebe.el,
      h('small', null, 'Anote a senha: depois de salva, ela não pode ser vista de novo, só trocada.')], 'Criar acesso', async () => {
      await criarConta(usuario.value, senha.value, { nome: nome.value.trim(), setor: setor.value, admin: false, recebe: recebe.ler() });
      avisar('Acesso criado.');
    });
  }
  function trocar(p) {
    const senha = campoSenha();
    formulario(`Nova senha de ${p.nome}`, [campo('Nova senha (mínimo 8 caracteres)', senha), h('small', null, 'A senha antiga para de funcionar na hora. O usuário continua o mesmo.')], 'Trocar senha', async () => {
      await criarConta(p.usuario, senha.value, { nome: p.nome, setor: p.setor, admin: p.admin, recebe: p.recebe || [] }, p.uid);
      avisar('Senha trocada.');
    });
  }
  function editar(p) {
    const nome = h('input', { maxlength: 60, required: true, value: p.nome }), setor = opcoes(p.setor), recebe = campoRecebe(setor, p.recebe);
    formulario('Editar acesso', [campo('Nome', nome), campo('Setor', setor), recebe.el], 'Salvar', async () => {
      await setDoc(doc(db, 'perfis', p.uid), { nome: nome.value.trim(), setor: setor.value, recebe: recebe.ler() }, { merge: true });
      avisar('Acesso atualizado.');
    });
  }
  main.append(topo('Equipe', h('button', { class: 'forte', onclick: nova }, 'Novo acesso')), lista);
  pararTela = onSnapshot(collection(db, 'perfis'), s => {
    const pessoas = s.docs.map(d => ({ uid: d.id, ...d.data() })).filter(p => !p.substituido).sort((a, b) => b.ativo - a.ativo || a.nome.localeCompare(b.nome));
    lista.replaceChildren(...pessoas.map(p => h('div', { class: 'pessoa' + (p.ativo ? '' : ' inativa') },
      h('div', null, h('strong', null, p.nome), h('br'), h('small', null, [p.usuario, p.admin ? 'Administração' : SETORES[p.setor], p.recebe?.length > 0 && `informa a chegada de ${p.recebe.map(s => SETORES[s]).join(', ')}`, !p.ativo && 'desativado'].filter(Boolean).join(' · '))),
      p.uid === E.perfil.uid ? h('small', null, 'Você') : h('div', { class: 'linha' },
        p.ativo && h('button', { onclick: () => editar(p) }, 'Editar'), p.ativo && p.usuario && h('button', { onclick: () => trocar(p) }, 'Trocar senha'),
        h('button', { class: p.ativo ? 'perigo' : '', onclick: ev => executar(ev.target, () => setDoc(doc(db, 'perfis', p.uid), { ativo: !p.ativo }, { merge: true })) }, p.ativo ? 'Desativar' : 'Reativar')))));
  }, e => { if (E.perfil) avisar(traduzir(e), true); });
}

iniciar();
