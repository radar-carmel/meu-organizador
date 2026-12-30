// Regras e cálculos sem tela nem banco, para poderem ser testados sozinhos.

export const SETORES = { separacao: 'Separação', separacao_es: 'Separação ES', separacao_sc: 'Separação SC', compras: 'Compras geral', compras_epi: 'Compras EPI', atendimento: 'Atendimento', logistica: 'Logística', geral: 'Geral' };

export const ETAPAS = {
  previsao:   { nome: 'Verificar previsão', setor: 'compras', aberta: true },
  cliente:    { nome: 'Falar com o cliente', setor: 'atendimento', aberta: true },
  chegada:    { nome: 'Aguardando chegada', setor: 'compras', aberta: true },
  envio:      { nome: 'Separar e enviar', setor: 'separacao', aberta: true },
  avisar:     { nome: 'Avisar o cliente', setor: 'atendimento', aberta: true },
  devolucao:  { nome: 'Cancelar e devolver', setor: 'atendimento', aberta: true },
  finalizado: { nome: 'Finalizado', aberta: false },
  cancelado:  { nome: 'Cancelado', aberta: false },
  anulada:    { nome: 'Anulada', aberta: false }
};
export const ABERTAS = Object.keys(ETAPAS).filter(e => ETAPAS[e].aberta);

// Compras tem dois setores; a falta marcada como EPI é do segundo.
export const setorCompras = f => f.epi ? 'compras_epi' : 'compras';
// Cada estoque tem a sua separação; a falta sem essa marcação é do primeiro.
export const ESTOQUES = ['separacao', 'separacao_es', 'separacao_sc'];
export const estoqueDe = f => f.estoque || ESTOQUES[0];
// Onde cada pessoa registra falta: a separação, no próprio estoque; o atendimento, pelos estoques ES e SC; a logística, por todos.
export const registraEm = p => p.admin || p.setor === 'logistica' ? ESTOQUES : p.setor === 'atendimento' ? ['separacao_es', 'separacao_sc'] : ESTOQUES.filter(e => e === p.setor);
// Setores que têm fila, na ordem das listas.
export const COM_FILA = [...ESTOQUES, 'compras', 'compras_epi', 'atendimento'];
export const donoDe = (f, setor) => setor === 'compras' ? setorCompras(f) : setor === 'separacao' ? estoqueDe(f) : setor;
export const setorDe = (f, etapa = f.etapa) => donoDe(f, ETAPAS[etapa]?.setor);

// Etapas em que o produto ainda pode estar para chegar. Informada a previsão, o atendimento fala com o cliente.
const SEM_CHEGADA = ['previsao', 'cliente', 'chegada', 'envio', 'devolucao'];
// Data que ainda vale: some quando o produto chega ou quando a nota volta para "Verificar previsão".
export const dataPrevista = f => f.etapa === 'previsao' || f.chegouEm || !SEM_CHEGADA.includes(f.etapa) ? null : f.previsao || null;

// todos: qualquer setor pode fazer.
// recebe: também pode ser feita por quem informa a chegada daquele estoque (marcado no acesso da pessoa).
export const ACOES = {
  criada:              { feito: 'registrou a falta' },
  previsao_informada:  { de: SEM_CHEGADA, para: 'cliente', todos: true, quando: f => !f.chegouEm && !dataPrevista(f), botao: 'Informar previsão', feito: 'informou a previsão' },
  chegou_antes:        { de: ['previsao', 'cliente'], para: 'cliente', setor: 'separacao', recebe: true, quando: f => !f.chegouEm, botao: 'Produto chegou', feito: 'registrou que o produto chegou antes da resposta do cliente' },
  cliente_aguarda:     { de: 'cliente', quando: f => !f.chegouEm, para: 'chegada', botao: 'Cliente aguarda', feito: 'confirmou que o cliente aguarda' },
  solicitar_envio:     { de: 'cliente', para: 'envio', quando: f => !!f.chegouEm, botao: 'Solicitar envio', feito: 'confirmou com o cliente e solicitou o envio' },
  ja_enviado:          { de: 'cliente', para: 'finalizado', quando: f => !!f.chegouEm, botao: 'Já foi enviado, finalizar', feito: 'informou o cliente e finalizou, porque o pedido já tinha sido enviado' },
  cliente_nao_aguarda: { de: 'cliente', para: 'devolucao', botao: 'Não aguarda', feito: 'informou que o cliente não aguarda' },
  chegou:              { de: 'chegada', para: 'envio', recebe: true, botao: 'Produto chegou', feito: 'registrou a chegada do produto' },
  previsao_alterada:   { de: SEM_CHEGADA, para: 'cliente', todos: true, quando: f => !f.chegouEm && !!dataPrevista(f), botao: 'Alterar previsão', feito: 'mudou a previsão' },
  chegou_enviado:      { de: 'chegada', para: 'avisar', setor: 'separacao', botao: 'Chegou e foi enviado', feito: 'registrou a chegada e enviou o pedido' },
  enviado:             { de: 'envio', para: 'avisar', botao: 'Pedido enviado', feito: 'enviou o pedido' },
  cliente_avisado:     { de: 'avisar', para: 'finalizado', botao: 'Cliente informado', feito: 'informou o cliente do envio' },
  devolvido:           { de: 'devolucao', para: 'cancelado', botao: 'Devolução concluída', feito: 'concluiu a devolução' },
  anulada:             { para: 'anulada', botao: 'Anular registro', feito: 'anulou o registro' },
  encaminhada:         { feito: 'enviou para outro setor' },
  compras_trocada:     { feito: 'enviou para o outro setor de compras' },
  comentario:          { feito: 'comentou' }
};

// Envio direto, fora do fluxo: cada setor recebe na sua etapa de entrada.
const ENTRADA = { separacao: 'envio', separacao_es: 'envio', separacao_sc: 'envio', compras: 'previsao', compras_epi: 'previsao', atendimento: 'cliente' };
// Entre os dois setores de compras a etapa não muda. Cancelamento pode voltar para o próprio atendimento.
export const entradaEm = (f, setor) => ENTRADA[setor] === 'previsao' && ETAPAS[f.etapa].setor === 'compras' ? f.etapa : ENTRADA[setor];
export const destinos = f => f.aberta ? Object.keys(ENTRADA).filter(s => s !== setorDe(f) || f.etapa === 'devolucao') : [];

export const acoesDa = f => Object.entries(ACOES).filter(([, a]) => [].concat(a.de || []).includes(f.etapa) && (!a.quando || a.quando(f)));

// Situação em palavras simples, para quem só consulta.
export function situacao(f) {
  switch (f.etapa) {
    case 'previsao': return 'Em falta. Compras está verificando a previsão de chegada.';
    case 'cliente': return f.chegouEm ? 'O produto chegou. Atendimento está confirmando com o cliente antes do envio.'
      : `${f.previsao ? `Previsão de chegada: ${dataBR(f.previsao)}` : 'Sem previsão de chegada'}. Atendimento está consultando o cliente.`;
    case 'chegada': return `O cliente aguarda. ${f.previsao ? `Previsão de chegada: ${dataBR(f.previsao)}` : 'Sem previsão de chegada'}.`;
    case 'envio': return f.chegouEm ? `O produto chegou. ${SETORES[estoqueDe(f)]} vai enviar.` : `${SETORES[estoqueDe(f)]} vai verificar e enviar.`;
    case 'avisar': return 'Pedido enviado. Falta informar o cliente.';
    case 'devolucao': return 'O cliente não vai aguardar. Cancelamento em andamento.';
    case 'finalizado': return 'Pedido enviado e cliente informado.';
    case 'cancelado': return 'Cancelado, com a devolução concluída.';
    default: return 'Registro anulado.';
  }
}

// "NF 000.048.210", "nº 48210" e "48210" são a mesma nota.
export function limparNota(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  const n = t.replace(/^(nota fiscal|nota|nf-?e|nf|n[º°])[\s:.nº°-]*/i, '') || t;
  return /^\d[\d. ]*$/.test(n) ? n.replace(/\D/g, '').replace(/^0+(?=\d)/, '') : n;
}

export const normalizar = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const idMarca = m => normalizar(m).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-marca';

const dois = n => String(n).padStart(2, '0');
export const dataLocal = d => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
export const dataBR = s => s ? s.split('-').reverse().join('/') : 'sem previsão';
export const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// ---------- Tempo de espera ----------
const minutos = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export function horasUteis(de, ate, exp) {
  let total = 0;
  const dia = new Date(de.getFullYear(), de.getMonth(), de.getDate());
  for (let i = 0; dia <= ate && i < 400; i++, dia.setDate(dia.getDate() + 1)) {
    if (!exp.dias.includes(dia.getDay())) continue;
    const ini = new Date(dia), fim = new Date(dia);
    ini.setHours(0, minutos(exp.inicio)); fim.setHours(0, minutos(exp.fim));
    total += Math.max(0, Math.min(fim, ate) - Math.max(ini, de));
  }
  return total / 36e5;
}

export function alerta(f, agora, limites, exp) {
  if (f.etapa === 'chegada') return alertaChegada(f, agora, limites, exp);
  if (!['previsao', 'cliente', 'avisar'].includes(f.etapa)) return '';
  const h = horasUteis(f.etapaDesde, agora, exp);
  return h >= limites.vermelho ? 'vermelho' : h >= limites.amarelo ? 'amarelo' : '';
}

// Amarelo quando a data está chegando, vermelho quando passou.
export function alertaChegada(f, agora, limites, exp) {
  const prevista = dataPrevista(f), hoje = dataLocal(agora);
  if (!prevista) return '';
  if (prevista < hoje) return 'vermelho';
  const d = new Date(prevista + 'T12:00');
  for (let n = limites.chegada; n > 0;) { d.setDate(d.getDate() - 1); if (exp.dias.includes(d.getDay())) n--; }
  return dataLocal(d) <= hoje ? 'amarelo' : '';
}

export function haQuanto(de, agora) {
  const min = Math.max(0, Math.floor((agora - de) / 6e4));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.floor(min / 60)} h`;
  const d = Math.floor(min / 1440);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

// ---------- Marca ----------
export function porMarca(faltas) {
  const g = new Map();
  for (const f of faltas) {
    const id = idMarca(f.marca);
    if (!g.has(id)) g.set(id, { id, nome: f.marca || 'Sem marca', faltas: [] });
    g.get(id).faltas.push(f);
  }
  return [...g.values()].sort((a, b) => b.faltas.length - a.faltas.length || a.nome.localeCompare(b.nome));
}

// Marcas aguardadas: a que chega primeiro no topo, sem previsão por último.
// O que chega primeiro no topo; sem data, no fim.
export const porPrevisao = faltas => [...faltas].sort((a, b) => (dataPrevista(a) || '9999').localeCompare(dataPrevista(b) || '9999'));
export function chegadasPorMarca(faltas) {
  return porMarca(faltas).map(x => {
    const g = { ...x, faltas: porPrevisao(x.faltas) };
    return { ...g, proxima: dataPrevista(g.faltas[0]), unidades: g.faltas.reduce((t, f) => t + f.quantidade, 0) };
  }).sort((a, b) => (a.proxima || '9999').localeCompare(b.proxima || '9999') || a.nome.localeCompare(b.nome));
}

export function listaDaMarca(nome, faltas) {
  const estoques = ESTOQUES.filter(e => faltas.some(f => estoqueDe(f) === e));
  // O fornecedor entrega em cada estoque: só soma o que vai para o mesmo lugar.
  const partes = estoques.map(e => [...(estoques.length > 1 ? [`${SETORES[e]}:`] : []), ...somados(faltas.filter(f => estoqueDe(f) === e))].join('\n'));
  return `${nome}: previsão de chegada\n\n${partes.join('\n\n')}`;
}
function somados(faltas) {
  const itens = new Map();
  for (const f of faltas) {
    const chave = f.sku || normalizar(f.produto);
    const i = itens.get(chave) || { sku: f.sku, produto: f.produto, qtd: 0 };
    i.qtd += f.quantidade;
    itens.set(chave, i);
  }
  return [...itens.values()].map(i => `• ${i.sku ? i.sku + ' - ' : ''}${i.produto}: ${i.qtd} un.`);
}

export function prazoDaMarca(m) {
  if (!m || m.chegadas < 5) return 'Prazo real da marca: poucos dados';
  const n = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  let t = `Prazo real da marca: ${n(m.somaDias / m.chegadas)} dias em média`;
  if (m.comPrevisao) t += m.atrasos
    ? `; atrasou em ${Math.round(100 * m.atrasos / m.comPrevisao)}% das vezes (${n(m.somaAtraso / m.atrasos)} dias)`
    : '; sem atrasos';
  return t;
}

// ---------- CSV ----------
export function decodificar(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { return new TextDecoder('windows-1252').decode(buffer); }
}

export function lerCSV(texto) {
  texto = texto.replace(/^\ufeff/, '');
  const primeira = texto.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].map(s => [s, primeira.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"' && campo === '') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter(l => l.some(c => c.trim()));
}

export function analisarCatalogo(texto) {
  const linhas = lerCSV(texto);
  const cab = (linhas.shift() || []).map(c => normalizar(c).replace(/[^a-z0-9 ]/g, ''));
  const achar = nomes => {
    const exato = cab.findIndex(c => nomes.includes(c));
    return exato >= 0 ? exato : cab.findIndex(c => nomes.some(n => c.split(' ').includes(n)));
  };
  const cs = achar(['sku', 'codigo', 'cod', 'referencia', 'ref']);
  const cp = achar(['nome', 'produto', 'descricao']);
  const cm = achar(['marca', 'fabricante']);
  if (cs < 0 || cp < 0 || cm < 0)
    throw new Error('A primeira linha precisa ter as colunas SKU, Nome e Marca.');

  const itens = new Map(), marcas = new Map();
  const avisos = { repetidos: [], semSku: 0, semNome: 0, semMarca: 0, cientifico: [], marcasUnificadas: [] };
  const limpo = (l, i, max) => (l[i] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  for (const l of linhas) {
    const sku = limpo(l, cs, 60), nome = limpo(l, cp, 200), marca = limpo(l, cm, 80);
    if (!sku) { avisos.semSku++; continue; }
    if (!nome) { avisos.semNome++; continue; }
    if (/^\d+([.,]\d+)?E\+\d+$/i.test(sku)) avisos.cientifico.push(sku);
    if (!marca) avisos.semMarca++;
    if (itens.has(sku)) avisos.repetidos.push(sku);
    itens.set(sku, [sku, nome, marca]);
    if (marca) {
      const id = idMarca(marca);
      if (!marcas.has(id)) marcas.set(id, new Map());
      marcas.get(id).set(marca, (marcas.get(id).get(marca) || 0) + 1);
    }
  }
  // "NIKE", "Nike" e "nike " viram uma só: vence a grafia mais usada.
  const oficial = new Map();
  for (const [id, formas] of marcas) {
    const ordem = [...formas].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    oficial.set(id, ordem[0]);
    if (ordem.length > 1) avisos.marcasUnificadas.push(ordem);
  }
  const lista = [...itens.values()];
  for (const i of lista) if (i[2]) i[2] = oficial.get(idMarca(i[2]));
  return { itens: lista, marcas: oficial.size, avisos };
}

// Soma produtos ao catálogo atual: SKU novo entra, SKU existente é atualizado, o resto fica.
export function juntarCatalogo(atuais, chegando) {
  const itens = new Map(atuais.map(i => [i[0], i])), grafia = new Map();
  for (const [, , m] of atuais) if (m && !grafia.has(idMarca(m))) grafia.set(idMarca(m), m);
  let novos = 0, atualizados = 0;
  for (const [sku, nome, marca] of chegando) {
    const item = [sku, nome, (marca && grafia.get(idMarca(marca))) || marca], antes = itens.get(sku);
    if (!antes) novos++;
    else if (antes[1] !== item[1] || antes[2] !== item[2]) atualizados++;
    itens.set(sku, item);
  }
  return { itens: [...itens.values()], novos, atualizados };
}

// Divide em textos abaixo do limite de 1 MB por documento.
export function emBlocos(itens, max = 700000) {
  const enc = new TextEncoder(), blocos = [];
  let atual = [], tam = 2;
  for (const i of itens) {
    const t = enc.encode(JSON.stringify(i)).length + 1;
    if (tam + t > max && atual.length) { blocos.push(JSON.stringify(atual)); atual = []; tam = 2; }
    atual.push(i); tam += t;
  }
  if (atual.length) blocos.push(JSON.stringify(atual));
  return blocos;
}

export const indexar = itens => itens.map(([sku, nome, marca]) => ({ sku, nome, marca, s: normalizar(sku), busca: normalizar(`${sku} ${nome} ${marca}`) }));

export function buscarProdutos(indice, termo, max = 8) {
  const q = normalizar(termo);
  if (q.length < 2) return [];
  const partes = q.split(' '), exatos = [], comeco = [], resto = [];
  for (const p of indice) {
    if (p.s === q) exatos.push(p);
    else if (p.s.startsWith(q)) { if (comeco.length < max) comeco.push(p); }
    else if (resto.length < max && partes.every(x => p.busca.includes(x))) resto.push(p);
  }
  return [...exatos, ...comeco, ...resto].slice(0, max);
}

// Um apóstrofo impede que o Excel execute um texto como fórmula.
export function paraCSV(linhas) {
  const cel = v => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '\ufeff' + linhas.map(l => l.map(cel).join(';')).join('\r\n');
}

// ---------- Resumo ----------
export function resumir(faltas, agora, limites, exp) {
  const validas = faltas.filter(f => f.etapa !== 'anulada');
  const ranking = (chave, nome) => {
    const g = new Map();
    for (const f of validas) {
      const k = chave(f);
      const r = g.get(k) || { nome: nome(f), faltas: 0, unidades: 0, cancelados: 0, atrasos: 0 };
      r.faltas++; r.unidades += f.quantidade;
      if (f.etapa === 'cancelado' || f.etapa === 'devolucao') r.cancelados++;
      if (atrasou(f, agora)) r.atrasos++;
      g.set(k, r);
    }
    return [...g.values()].sort((a, b) => b.faltas - a.faltas || b.unidades - a.unidades).slice(0, 10);
  };
  const resp = validas.filter(f => f.respondidaEm).map(f => horasUteis(f.criadoEm, f.respondidaEm, exp));
  const encerradas = validas.filter(f => !f.aberta);
  return {
    total: validas.length,
    encerradas: encerradas.length,
    respostaMedia: resp.length ? resp.reduce((a, b) => a + b, 0) / resp.length : null,
    cancelamentos: encerradas.length ? encerradas.filter(f => f.etapa === 'cancelado').length / encerradas.length : null,
    marcas: ranking(f => idMarca(f.marca), f => f.marca || 'Sem marca'),
    produtos: ranking(f => f.sku || normalizar(f.produto), f => (f.sku ? f.sku + ' · ' : '') + f.produto)
  };
}
export const atrasou = (f, agora) => !!f.primeiraPrevisao &&
  (f.chegouEm ? dataLocal(f.chegouEm) > f.primeiraPrevisao : f.etapa === 'chegada' && dataLocal(agora) > f.primeiraPrevisao);
