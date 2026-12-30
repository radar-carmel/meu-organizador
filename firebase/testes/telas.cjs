// Usa o painel de verdade no navegador, contra o emulador, com dados fictícios.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const RAIZ = path.resolve(__dirname, '../../faltas'), FOTOS = process.env.FOTOS;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => {
  const f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(f, (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'text/plain' }).end(d));
}).listen(5055, '127.0.0.1');
const FS = 'http://127.0.0.1:8080/v1/projects/demo-faltas/databases/(default)/documents';
const dono = { authorization: 'Bearer owner', 'content-type': 'application/json' };
const ok = t => console.log('ok  ' + t);
const xss = '<img src=x onerror=window.invadiu=1>';
const produtoX = FOTOS ? 'Serra circular 1400W' : xss;

(async () => {
  const u = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=teste', { method: 'POST', headers: dono, body: JSON.stringify({ email: 'admin@example.com', password: 'admin-1234' }) })).json();
  await fetch(`${FS}/perfis/${u.localId}`, { method: 'PATCH', headers: dono, body: JSON.stringify({ fields: { nome: { stringValue: 'Administração' }, setor: { stringValue: 'geral' }, admin: { booleanValue: true }, ativo: { booleanValue: true } } }) });

  const nav = await chromium.launch(), erros = [];
  async function pessoa(largura = 1280, altura = 860) {
    const c = await nav.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: FOTOS ? 2 : 1, locale: 'pt-BR', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
    const p = await c.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', e => erros.push(e.message));
    p.on('console', m => { if (/Content Security Policy/.test(m.text())) erros.push(m.text()); });
    await p.goto('http://127.0.0.1:5055/index.html?emulador'); return p;
  }
  const entrar = async (p, a, b) => { await p.getByLabel('Usuário').fill(a); await p.getByLabel('Senha').fill(b); await p.getByRole('button', { name: 'Entrar' }).click(); };
  const ir = (p, t) => p.locator('nav').getByRole('button', { name: t === 'Consultar nota' ? /^Consultar/ : t }).click(); // no celular a aba encolhe
  const foto = async (p, n) => { if (FOTOS) { await p.waitForTimeout(250); await p.screenshot({ path: `${FOTOS}/${n}.png` }); } };
  const visivel = (p, t) => p.getByText(t).first().waitFor();
  const largura = async (p, n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral em ' + n);
  const cartao = (p, nota, prod) => p.locator('main article.cartao', { hasText: 'Nota ' + nota }).filter({ hasText: prod || '' });
  const agir = async (p, nota, botao, prod, antes) => {
    await cartao(p, nota, prod).getByRole('button', { name: botao }).click();
    if (antes) await antes(p.locator('dialog'));
    await p.locator('dialog').getByRole('button', { name: 'Confirmar' }).click(); await p.locator('dialog').waitFor({ state: 'detached' });
  };
  const enviar = (p, nota, setor, motivo) => agir(p, nota, 'Enviar para outro setor', '', async d => { await d.getByLabel('Setor').selectOption({ label: setor }); await d.getByLabel('Motivo').fill(motivo); });
  const enviar2 = async (p, setor, motivo) => { await p.locator('main article').getByRole('button', { name: 'Enviar para outro setor' }).click(); const d = p.locator('dialog'); await d.getByLabel('Setor').selectOption({ label: setor }); await d.getByLabel('Motivo').fill(motivo); await d.getByRole('button', { name: 'Confirmar' }).click(); await d.waitFor({ state: 'detached' }); };
  const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}-${String(d.getDate()).padStart(2, 0)}`; };

  const adm = await pessoa(); await foto(adm, '00-entrar');
  await entrar(adm, 'admin@example.com', 'errada-123'); await visivel(adm, 'Usuário ou senha incorretos.');
  await entrar(adm, 'admin@example.com', 'admin-1234'); await visivel(adm, 'Nada pendente');
  await ir(adm, 'Produtos');
  const csv = ['SKU;Nome;Marca', '00101;Lâmpada LED 9W branca fria;LUMINA', '00102;Lâmpada LED 12W branca quente;Lumina', '00103;Refletor LED 50W;Lumina', '20455;Furadeira de impacto 650W;Vortex', '20456;Parafusadeira 12V com maleta;Vortex', '31780;Torneira gourmet inox;Aquabel', `90001;${produtoX};Vortex`].join('\r\n');
  await adm.locator('input[type=file]').setInputFiles({ name: 'p.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });
  await visivel(adm, '7 produtos no arquivo'); await foto(adm, '08-produtos');
  await adm.getByRole('button', { name: 'Importar produtos' }).click(); await visivel(adm, 'Produtos cadastrados: 7');
  ok('catálogo importado (acentos do Excel, marca unificada)');

  await adm.getByRole('button', { name: 'Novo produto' }).click();
  const np = adm.locator('dialog'); await np.getByLabel('SKU').fill('55001'); await np.getByLabel('Nome').fill('Trena 5m'); await np.getByLabel('Marca').fill('VORTEX');
  await np.getByRole('button', { name: 'Salvar produto' }).click(); await visivel(adm, 'Produtos cadastrados: 8');
  await adm.locator('input[type=file]').setInputFiles({ name: 'q.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU;Nome;Marca\n55002;Nível a laser;Vortex') });
  await visivel(adm, 'Novos: 1. Com nome ou marca diferente: 0.'); await adm.getByRole('button', { name: 'Importar produtos' }).click(); await visivel(adm, 'Produtos cadastrados: 9');
  await adm.getByLabel('Procurar para editar').fill('trena'); await visivel(adm, '55001 · Vortex');
  await adm.locator('.pessoa', { hasText: '55001' }).getByRole('button', { name: 'Remover' }).click(); await adm.locator('dialog').getByRole('button', { name: 'Remover' }).click();
  await visivel(adm, 'Produtos cadastrados: 8'); ok('produto manual, segunda planilha soma, remover');

  await ir(adm, 'Equipe');
  for (const [n, us, s] of [['Rafael', 'rafael', 'separacao'], ['Bianca', 'bianca', 'compras'], ['Marcos', 'marcos', 'atendimento'], ['Lia', 'lia', 'logistica'], ['Eva', 'eva', 'compras_epi'], ['Elisa', 'elisa', 'separacao_es'], ['Caio', 'caio', 'separacao_sc']]) {
    await adm.getByRole('button', { name: 'Novo acesso' }).click();
    const d = adm.locator('dialog'); await d.getByLabel('Nome').fill(n); await d.getByLabel('Usuário').fill(us); await d.getByLabel('Senha').fill('senha-' + us); await d.getByLabel('Setor').selectOption(s);
    await d.getByRole('button', { name: 'Criar acesso' }).click(); await d.waitFor({ state: 'detached' });
  }
  await visivel(adm, 'marcos · Atendimento'); await foto(adm, '09-equipe'); ok('sete acessos criados sem derrubar a administração');

  const sep = await pessoa(390, 844), com = await pessoa(), ate = await pessoa(390, 844);
  await Promise.all([entrar(sep, 'rafael', 'senha-rafael'), entrar(com, 'Bianca', 'senha-bianca'), entrar(ate, 'marcos', 'senha-marcos')]);
  await Promise.all([sep, com, ate].map(p => visivel(p, 'Nada pendente')));
  assert.equal(await com.locator('nav button').count(), 3); ok('cada setor só vê as suas telas');

  // Digitar antes de a lista de produtos chegar: a busca espera e se completa sozinha.
  const cedo = await pessoa(390, 844);
  await cedo.evaluate(() => { const abrir = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { // segura só a leitura da lista de produtos
    const r = abrir.call(this, n, v); if (n !== 'faltas-catalogo') return r;
    const falso = {}; r.onupgradeneeded = e => falso.onupgradeneeded?.(e); r.onsuccess = () => setTimeout(() => falso.onsuccess?.(), 2500); r.onerror = () => falso.onerror?.();
    Object.defineProperties(falso, { result: { get: () => r.result }, error: { get: () => r.error } }); return falso; }; });
  await entrar(cedo, 'rafael', 'senha-rafael'); await ir(cedo, 'Nova falta'); await cedo.getByLabel('Produto', { exact: true }).first().fill('lampada 9w');
  await visivel(cedo, 'Carregando a lista de produtos'); assert.equal(await cedo.getByText('Não encontrei').count(), 0);
  await cedo.locator('.sugestoes').getByText('Lâmpada LED 9W branca fria').waitFor(); await cedo.context().close(); ok('busca espera a lista de produtos carregar');

  // Em paralelo, porque precisam esperar: servidor fora do alcance com o Wi-Fi ligado, e página aberta numa versão antiga.
  const semServidor = (async () => {
    const p = await pessoa(); await entrar(p, 'rafael', 'senha-rafael'); await visivel(p, 'Minha fila'); await p.waitForTimeout(3000); assert.equal(await p.locator('#semrede').isVisible(), false);
    await p.context().route(/127\.0\.0\.1:8080/, r => r.abort()); await p.reload(); await p.locator('#semrede').waitFor({ timeout: 40000 });
    await p.context().unroute(/127\.0\.0\.1:8080/); await p.locator('#semrede').waitFor({ state: 'hidden', timeout: 70000 }); await p.context().close(); ok('servidor fora do alcance: avisa e volta sozinho');
  })();
  const versaoNova = (async () => {
    const p = await pessoa(); await entrar(p, 'rafael', 'senha-rafael'); await visivel(p, 'Minha fila');
    const conferir = () => p.evaluate(() => { const n = Date.now; let extra = window.avanco = (window.avanco || 0) + 6 * 60000; window.agoraReal ||= n; Date.now = () => window.agoraReal() + extra; document.dispatchEvent(new Event('visibilitychange')); });
    await conferir(); await p.waitForTimeout(1000); assert.equal(await p.locator('#novaversao').isVisible(), false);
    await p.route('**/index.html', r => r.fulfill({ body: '<script src="app.js?v=outra1">' })); await conferir(); await p.locator('#novaversao').waitFor(); await foto(p, '24-versao-nova'); await p.context().close(); ok('página antiga oferece a versão nova');
  })();
  for (const x of [semServidor, versaoNova]) x.catch(() => {}); // o erro aparece no await

  async function registrar(nota, itens, fotografar) {
    await ir(sep, 'Nova falta'); await sep.getByLabel('Número da nota').fill(nota);
    for (let i = 0; i < itens.length; i++) {
      if (i) await sep.getByRole('button', { name: 'Adicionar outro produto' }).click();
      const it = sep.locator('.item').nth(i), [busca, q, manual] = itens[i];
      await it.getByLabel('Produto', { exact: true }).first().fill(busca);
      if (manual) { await it.getByRole('button', { name: /Não encontrei/ }).click(); await it.getByLabel('Marca').fill(manual); }
      else { if (fotografar && !i) await foto(sep, '02-nova-falta-busca'); await it.locator('.sugestoes button', { hasNotText: 'Não encontrei' }).first().click(); }
      await it.getByLabel('Quantidade').fill(String(q));
    }
    if (fotografar) { await foto(sep, '03-nova-falta'); await largura(sep, 'nova falta'); }
    await sep.getByRole('button', { name: 'Registrar falta' }).click(); await visivel(sep, /enviadas? para compras/).catch(async e => { throw new Error(`falta ${nota} não registrada. Avisos: ${await sep.locator('#avisos').textContent()} | Botão desligado: ${await sep.getByRole('button', { name: 'Registrar falta' }).isDisabled()} | Itens: ${await sep.locator('.item').allInnerTexts()}`); });
    await sep.waitForFunction(() => document.getElementById('nota').value === '');
  }
  await registrar('48210', [['lampada 9w', 10], ['00103', 2]], true);
  await cartao(com, '48210').nth(1).waitFor(); ok('compras recebe ao vivo na fila');
  await registrar('48222', [['00101', 5]]); await registrar('48230', [['furadeira', 1]]);
  await registrar('48231', [['torneira', 3]]); await registrar('48240', [['Suporte articulado', 1, 'Fixbem']]);
  await registrar('48250', [['90001', 1]]);
  await com.locator('main article.cartao').nth(6).waitFor(); assert.equal(await com.locator('#contador').textContent(), '7'); assert.equal(await com.getByText(/Som|Chegou uma falta/).count(), 0);
  await foto(com, '01-fila-compras');
  await com.getByLabel('Marca', { exact: true }).selectOption({ label: 'Vortex (2)' }); assert.equal(await com.locator('main article.cartao').count(), 2); assert.equal(await com.locator('#contador').textContent(), '7'); await foto(com, '20-filtro-marca');
  await com.getByLabel('Marca', { exact: true }).selectOption(''); await com.locator('main article.cartao').nth(6).waitFor(); ok('fila de compras filtra por marca');
  await sep.getByLabel('Número da nota').fill('48222'); await sep.getByLabel('Produto', { exact: true }).first().fill('00101'); await sep.locator('.sugestoes button').first().click(); await visivel(sep, 'Já existe uma falta aberta'); ok('avisa falta repetida');

  await com.getByRole('button', { name: 'Copiar lista' }).first().click();
  assert.match(await com.evaluate(() => navigator.clipboard.readText()), /00101 - Lâmpada LED 9W branca fria: 15 un\./); ok('lista da marca soma quantidades');
  await com.getByRole('button', { name: 'Mesma previsão para vários' }).first().click();
  await com.locator('dialog').getByLabel('Data prevista').fill(dia(5)); await foto(com, '04-previsao-em-lote');
  await com.locator('dialog').getByRole('button', { name: 'Aplicar' }).click(); await com.locator('dialog').waitFor({ state: 'detached' });
  await cartao(ate, '48222').waitFor(); await cartao(ate, '48210').nth(1).waitFor(); ok('previsão em lote chega ao atendimento');
  await agir(com, '48230', 'Informar previsão', '', d => d.getByLabel('Sem previsão').check());
  await cartao(ate, '48230').waitFor(); await foto(ate, '05-fila-atendimento'); await largura(ate, 'fila');

  await agir(ate, '48210', 'Cliente aguarda', 'Refletor'); await agir(ate, '48222', 'Cliente aguarda'); await agir(ate, '48230', 'Não aguarda');
  await agir(ate, '48230', 'Devolução concluída'); ok('não aguarda, devolvido');
  // O que está para chegar aparece também na fila da separação, sem contar como tarefa.
  await ir(sep, 'Minha fila'); const chegando = sep.locator('#chegando'); await chegando.getByText('Aguardando chegada (').waitFor(); await chegando.locator('article', { hasText: 'Nota 48222' }).waitFor(); await foto(sep, '32-fila-separacao');
  const nFila = await chegando.locator('article').count(); await ir(sep, 'Chegadas'); await cartao(sep, '48222').waitFor(); assert.equal(await sep.locator('main article').count(), nFila);
  await cartao(sep, '48210', 'Refletor').waitFor();
  assert.ok(await cartao(sep, '48222').getByRole('button', { name: 'Alterar previsão' }).isVisible()); assert.equal(await sep.getByRole('button', { name: /vários/ }).count(), 0); await foto(sep, '13-chegadas'); await largura(sep, 'chegadas');
  assert.equal(await cartao(com, '48222').count(), 0); await ir(com, 'Chegadas');
  await agir(com, '48222', 'Alterar previsão', '', d => d.getByLabel('Data prevista').fill(dia(9)));
  await cartao(ate, '48222').getByText(dia(9).split('-').reverse().join('/')).waitFor(); ok('data mudou volta ao atendimento');
  await agir(com, '48210', 'Produto chegou', 'Refletor'); await ir(com, 'Minha fila');
  await ir(sep, 'Minha fila'); await agir(sep, '48210', 'Pedido enviado');
  await agir(ate, '48210', 'Cliente informado', 'Refletor'); ok('aguarda, chegou, enviado, cliente avisado');

  await agir(ate, '48210', 'Cliente aguarda', 'Lâmpada'); await ir(sep, 'Chegadas');
  await agir(sep, '48210', 'Chegou e foi enviado'); await cartao(sep, '48210').waitFor({ state: 'detached' }); ok('separação vê marcas aguardadas e registra o envio');
  await cartao(ate, '48210').getByRole('button', { name: 'Cliente informado' }).waitFor(); await foto(ate, '14-avisar');
  await cartao(ate, '48210').getByRole('button', { name: 'Detalhes' }).click(); await ate.locator('.historico li').nth(1).waitFor(); assert.equal(await ate.getByText(/whatsapp/i).count(), 0); await ate.getByRole('button', { name: 'Fechar' }).click();
  await agir(ate, '48210', 'Cliente informado'); await cartao(ate, '48210').waitFor({ state: 'detached' }); ok('atendimento é informado, avisa o cliente e finaliza');

  // O produto chega antes de compras responder: só envia depois de confirmar com o cliente.
  await ir(sep, 'Minha fila'); await chegando.waitFor(); assert.equal(await sep.locator('#contador').isVisible(), false);
  await sep.getByLabel('Marca').selectOption({ label: 'Vortex (1)' }); assert.equal(await sep.locator('main article').count(), 1); await sep.getByLabel('Marca').selectOption(''); ok('separação informa a chegada pela própria fila, com filtro de marca');
  const cedoNota = cartao(sep, '48250'); await cedoNota.getByText('Previsão ainda não informada').waitFor();
  assert.equal(await cedoNota.getByRole('button', { name: 'Chegou e foi enviado' }).count(), 0);
  await agir(sep, '48250', 'Produto chegou'); await cedoNota.waitFor({ state: 'detached' }); await cartao(com, '48250').waitFor({ state: 'detached' });
  await cartao(ate, '48250').getByText('O produto já chegou').waitFor(); assert.equal(await cartao(ate, '48250').getByRole('button', { name: 'Cliente aguarda' }).count(), 0); await foto(ate, '15-solicitar-envio');
  await agir(ate, '48250', 'Solicitar envio'); await sep.getByText('Separar e enviar (1)').waitFor(); assert.equal(await sep.locator('#contador').textContent(), '1'); await foto(sep, '33-fila-separacao-tarefa'); await largura(sep, 'fila da separação');
  const sobra = await sep.evaluate(() => { const n = document.querySelector('nav'), c = document.getElementById('contador'), t = c.textContent; c.textContent = '28'; const s = n.scrollWidth - n.clientWidth; c.textContent = t; return s; }); assert.ok(sobra <= 0, 'abas cortadas no celular: ' + sobra); await agir(sep, '48250', 'Pedido enviado');
  await agir(ate, '48250', 'Cliente informado'); ok('chegou antes: atendimento confirma, solicita o envio e finaliza');

  // A separação marcou a chegada, mas já enviou: o atendimento finaliza direto.
  await registrar('48255', [['20455', 1]]); await cartao(ate, '48255').waitFor({ state: 'detached' }); await ir(sep, 'Minha fila'); await agir(sep, '48255', 'Produto chegou');
  const jaFoi = cartao(ate, '48255'); await jaFoi.waitFor(); await jaFoi.scrollIntoViewIfNeeded(); await foto(ate, '34-ja-enviado'); await largura(ate, 'já enviado');
  await ate.setViewportSize({ width: 1024, height: 768 }); await largura(ate, 'já enviado no computador'); assert.ok((await jaFoi.locator('.meio').boundingBox()).width > 300, 'texto do cartão espremido'); await foto(ate, '36-ja-enviado-computador'); await ate.setViewportSize({ width: 390, height: 844 });
  await jaFoi.getByRole('button', { name: 'Já foi enviado, finalizar' }).click(); await ate.locator('dialog').getByText('Esta falta será encerrada.').waitFor(); await foto(ate, '35-ja-enviado-confirmar');
  await ate.locator('dialog').getByRole('button', { name: 'Voltar' }).click(); await jaFoi.waitFor(); await jaFoi.getByRole('button', { name: 'Já foi enviado, finalizar' }).click();
  await ate.locator('dialog').getByRole('button', { name: 'Confirmar' }).dblclick(); await jaFoi.waitFor({ state: 'detached' }); await ate.reload(); await visivel(ate, 'Minha fila'); assert.equal(await jaFoi.count(), 0);
  await ir(ate, 'Consultar nota'); await ate.getByLabel('Número da nota').fill('48255'); await ate.getByRole('button', { name: 'Buscar' }).click(); await visivel(ate, 'Pedido enviado e cliente informado.');
  await ate.locator('main article').getByRole('button', { name: 'Detalhes' }).click(); await visivel(ate, 'porque o pedido já tinha sido enviado'); await ate.locator('dialog').getByRole('button', { name: 'Fechar' }).click(); await ir(ate, 'Minha fila'); ok('produto já enviado: atendimento finaliza direto');

  // Duas pessoas na mesma falta: a segunda é recusada.
  await cartao(ate, '48222').getByRole('button', { name: 'Cliente aguarda' }).click();
  await agir((await ir(adm, 'Minha fila'), adm), '48222', 'Não aguarda');
  await ate.locator('dialog').getByRole('button', { name: 'Confirmar' }).click(); await visivel(ate, 'Outra pessoa acabou de mexer');
  await ate.locator('dialog').getByRole('button', { name: 'Voltar' }).click(); ok('duas ações na mesma falta: a segunda é recusada');

  await cartao(com, '48231').getByRole('button', { name: 'Detalhes' }).click();
  await com.getByLabel('Comentário').fill(xss); await com.getByRole('button', { name: 'Comentar' }).click(); await com.locator('dialog').waitFor({ state: 'detached' });
  await cartao(com, '48231').getByRole('button', { name: 'Detalhes' }).click(); await com.locator('dialog').getByText(xss).waitFor(); await com.getByRole('button', { name: 'Fechar' }).click();
  await ir(adm, 'Painel geral'); await adm.locator('.coluna').getByText('Fixbem').waitFor(); await foto(adm, '06-painel-geral'); await largura(adm, 'painel');
  await adm.locator('.coluna .cartao', { hasText: 'Nota 48222' }).first().click(); await adm.locator('.historico li').nth(1).waitFor(); await foto(adm, '07-detalhe'); await adm.getByRole('button', { name: 'Fechar' }).click();
  await adm.getByRole('button', { name: 'Ver encerradas' }).click(); await visivel(adm, 'Finalizado'); await visivel(adm, 'Encerrada em'); await adm.locator('main article.cartao').first().scrollIntoViewIfNeeded(); await foto(adm, '21-encerradas');
  await adm.getByLabel('Buscar').fill('48231'); assert.equal(await adm.locator('.coluna .cartao').count(), 1); await adm.getByLabel('Buscar').fill('');
  await ir(ate, 'Painel geral'); await ate.locator('.abas button').first().waitFor(); await largura(ate, 'painel no celular'); await foto(ate, '10-painel-celular');
  await ir(adm, 'Produtos'); await visivel(adm, 'Digitados à mão'); await foto(adm, '12-cadastrar');
  await adm.locator('.pessoa', { hasText: 'Suporte articulado' }).getByRole('button', { name: 'Cadastrar' }).click();
  await adm.locator('dialog').getByLabel('SKU').fill('66001'); await adm.locator('dialog').getByRole('button', { name: 'Salvar produto' }).click();
  await visivel(adm, 'Produtos cadastrados: 9'); await adm.getByText('Digitados à mão').waitFor({ state: 'hidden' });
  await ir(sep, 'Nova falta'); await sep.getByLabel('Produto', { exact: true }).first().fill('suporte'); await sep.locator('.sugestoes').getByText('66001').waitFor(); ok('digitado à mão vira produto e já aparece para a separação');
  // A administração vê a fila da separação do mesmo jeito.
  await ir(adm, 'Minha fila'); await adm.getByLabel('Setor').selectOption('separacao'); await adm.locator('#chegando article').first().waitFor(); await adm.getByLabel('Setor').selectOption(''); assert.equal(await adm.locator('#chegando').count(), 0);
  // Logística: consulta e comenta, pelo número da nota, inclusive as encerradas.
  const log = await pessoa(); await entrar(log, 'lia', 'senha-lia'); await log.getByLabel('Número da nota').waitFor();
  assert.deepEqual(await log.locator('nav button').allTextContents(), ['Consultar nota', 'Nova falta']);
  const buscar = async n => { await log.getByLabel('Número da nota').fill(n); await log.getByRole('button', { name: 'Buscar' }).click(); };
  await buscar('99999'); await visivel(log, 'Nenhuma falta registrada para a nota 99999');
  await buscar(' 48210 '); await visivel(log, '2 produtos registrados'); assert.equal(await log.getByText('Pedido enviado e cliente informado.').count(), 2);
  await buscar('48240'); await visivel(log, 'Compras está verificando'); await foto(log, '16-consulta');
  await log.locator('main article').getByRole('button', { name: 'Detalhes e comentário' }).click(); await visivel(log, 'registrou a falta');
  assert.deepEqual(await log.locator('dialog button').allTextContents(), ['Enviar para outro setor', 'Informar previsão', 'Comentar', 'Fechar']); await log.getByLabel('Comentário').fill('Coleta marcada para sexta'); await foto(log, '29-logistica-comentario');
  await log.locator('dialog').getByRole('button', { name: 'Comentar' }).click(); await visivel(log, 'Comentário salvo.'); await log.locator('dialog').waitFor({ state: 'detached' });
  await log.locator('main article .comentario', { hasText: 'Lia, ' }).waitFor(); await cartao(com, '48240').locator('.comentario', { hasText: 'Coleta marcada para sexta' }).waitFor(); await cartao(com, '48240').scrollIntoViewIfNeeded(); await foto(com, '30-compras-ve-comentario');
  await cartao(com, '48240').getByRole('button', { name: 'Detalhes' }).click(); await visivel(com, 'comentou: Coleta marcada'); await com.locator('dialog').getByRole('button', { name: 'Fechar' }).click();
  // A falta anda enquanto a pessoa escreve: o comentário vale do mesmo jeito.
  await log.getByRole('button', { name: 'Detalhes e comentário' }).click(); await log.getByLabel('Comentário').fill('Coleta confirmada');
  await agir(com, '48240', 'Informar previsão', '', d => d.locator('input[type=date]').fill(dia(5))); await visivel(log, 'Atendimento está consultando o cliente');
  await log.locator('dialog').getByRole('button', { name: 'Comentar' }).click(); await log.locator('main .comentario', { hasText: 'Coleta confirmada' }).waitFor();
  await log.setViewportSize({ width: 390, height: 844 }); await buscar('48210'); await visivel(log, '2 produtos registrados'); await log.locator('main article').first().getByRole('button', { name: 'Detalhes e comentário' }).click(); await log.getByLabel('Comentário').fill('Voltou, endereço errado. ' + 'Texto comprido para caber no cartão. '.repeat(8));
  await log.locator('dialog').getByRole('button', { name: 'Comentar' }).click(); await log.locator('main .comentario', { hasText: 'Voltou, endereço errado' }).waitFor(); assert.equal(await log.locator('main article').filter({ hasText: 'Finalizado' }).count(), 2); await largura(log, 'consulta'); await foto(log, '17-consulta-celular');
  await log.context().setOffline(true); await buscar('77777'); await visivel(log, 'Não foi possível buscar'); await log.context().close(); ok('logística consulta ao vivo e comenta, até em nota encerrada');
  // Quem abre as encerradas vê o comentário e também pode responder, mais de uma vez.
  await ir(com, 'Painel geral'); await com.getByRole('button', { name: 'Ver encerradas' }).click(); const volta = cartao(com, '48210').filter({ hasText: 'Voltou, endereço errado' }); await volta.waitFor(); await foto(com, '31-encerrada-comentada');
  for (const t of ['Vou verificar', 'Reenvio combinado']) { await cartao(com, '48210').filter({ hasText: /Voltou|Vou verificar/ }).getByRole('button', { name: 'Detalhes' }).click(); await com.getByLabel('Comentário').fill(t); await com.locator('dialog').getByRole('button', { name: 'Comentar' }).click(); await com.locator('main .comentario', { hasText: t }).waitFor(); await com.locator('dialog').waitFor({ state: 'detached' }); }
  await ir(com, 'Minha fila'); ok('comentário aparece no cartão e nas encerradas');
  // Compras em dois setores, separados pela marca.
  await ir(adm, 'Produtos'); await adm.locator('.escolhas').getByLabel('Fixbem').check(); await foto(adm, '18-marcas-epi');
  await adm.getByRole('button', { name: 'Salvar marcas de EPI' }).click(); await visivel(adm, '1 falta aberta mudou de setor');
  const eva = await pessoa(); await entrar(eva, 'eva', 'senha-eva'); await visivel(eva, 'Nada pendente');
  await registrar('48260', [['suporte', 4]]); await cartao(eva, '48260').waitFor(); await foto(eva, '19-compras-epi');
  await ir(eva, 'Painel geral'); assert.equal(await eva.locator('.coluna .cartao').count(), 2); await ir(eva, 'Minha fila');
  assert.equal(await cartao(com, '48260').count(), 0); await ir(com, 'Painel geral'); assert.equal(await com.locator('main').getByText(/Nota 482[46]0/).count(), 0); await ir(com, 'Minha fila');
  await enviar(eva, '48260', 'Compras geral', 'Não é EPI'); await cartao(com, '48260').waitFor(); await cartao(eva, '48260').waitFor({ state: 'detached' });
  await enviar(com, '48260', 'Compras EPI', 'É EPI, sim'); await cartao(eva, '48260').waitFor(); await cartao(com, '48260').waitFor({ state: 'detached' });
  await agir(eva, '48260', 'Informar previsão', '', d => d.getByLabel('Sem previsão').check()); await ir(ate, 'Minha fila'); await cartao(ate, '48260').waitFor(); ok('compras EPI e geral separadas, com troca de setor');
  // Marcas de EPI vistas de outro aparelho, que tinha a lista antiga guardada.
  const adm2 = await pessoa(), caixa = (p, m) => p.locator('.escolhas').getByLabel(m); await entrar(adm2, 'admin@example.com', 'admin-1234'); await visivel(adm2, 'Minha fila');
  await ir(adm2, 'Produtos'); await caixa(adm2, 'Fixbem').waitFor(); await adm2.waitForTimeout(500); assert.equal(await caixa(adm2, 'Fixbem').isChecked(), true); await ir(adm2, 'Equipe');
  await ir(adm, 'Produtos'); await caixa(adm, 'Vortex').check(); await adm.getByRole('button', { name: 'Salvar marcas de EPI' }).click(); await visivel(adm, 'Marcas salvas.');
  await ir(adm2, 'Produtos'); await caixa(adm2, 'Vortex').waitFor(); await adm2.waitForTimeout(1500);
  assert.equal(await caixa(adm2, 'Vortex').isChecked(), true, 'marca de EPI salva em outro aparelho não aparece marcada');
  await visivel(adm2, 'Salvas como EPI: Fixbem, Vortex.'); await caixa(adm2, 'Aquabel').check(); await visivel(adm2, 'Há mudanças ainda não salvas'); await adm2.locator('#estadoepi').scrollIntoViewIfNeeded(); await foto(adm2, '25-epi-nao-salvo');
  await caixa(adm, 'Vortex').uncheck(); await visivel(adm, 'Há mudanças ainda não salvas'); await adm.getByRole('button', { name: 'Salvar marcas de EPI' }).click(); await visivel(adm, 'Salvas como EPI: Fixbem.');
  await adm2.waitForFunction(() => ![...document.querySelectorAll('.escolhas label')].find(l => l.textContent === 'Vortex').querySelector('input').checked); assert.equal(await caixa(adm2, 'Aquabel').isChecked(), true);
  await caixa(adm2, 'Aquabel').uncheck(); await visivel(adm2, 'Salvas como EPI: Fixbem.'); await foto(adm2, '26-epi-salvo'); await adm2.reload(); await visivel(adm2, 'Minha fila'); await ir(adm2, 'Produtos'); await visivel(adm2, 'Salvas como EPI: Fixbem.');
  await adm2.context().close(); ok('marcas de EPI: iguais em todos os aparelhos, avisa o que falta salvar');
  await ir(adm, 'Equipe'); await adm.locator('.pessoa', { hasText: 'Eva' }).getByRole('button', { name: 'Editar' }).click();
  await adm.locator('dialog').getByLabel('Setor').selectOption('atendimento'); await adm.locator('dialog').getByRole('button', { name: 'Salvar' }).click();
  await cartao(eva, '48260').waitFor(); assert.deepEqual(await eva.locator('nav [data-tela]').evaluateAll(b => b.map(x => x.dataset.tela)), ['fila', 'painel', 'nova', 'consulta']); await eva.context().close(); ok('troca de setor vale na hora');

  // Nota só aceita números, digitando, colando ou corrigindo no meio.
  const campoNota = sep.getByLabel('Número da nota'); await ir(sep, 'Nova falta'); await campoNota.fill('');
  await campoNota.pressSequentially('NF 48a2-7'); assert.equal(await campoNota.inputValue(), '4827');
  await campoNota.press('ArrowLeft'); await campoNota.pressSequentially('x9'); assert.equal(await campoNota.inputValue(), '48297');
  await sep.evaluate(() => navigator.clipboard.writeText('NF-e 000.048.210')); await campoNota.press('ControlOrMeta+a'); await campoNota.press('ControlOrMeta+v'); assert.equal(await campoNota.inputValue(), '000048210');
  await campoNota.fill('TESTE'); assert.equal(await campoNota.inputValue(), ''); ok('nota só aceita números');

  // Atendimento também encontra pelo número as notas já encerradas, sem ações na tela.
  const consultar = async n => { await ate.getByLabel('Número da nota').fill(n); await ate.getByRole('button', { name: 'Buscar' }).click(); };
  await ir(ate, 'Consultar nota'); await consultar('48210'); await visivel(ate, '2 produtos registrados'); assert.equal(await ate.locator('main article').filter({ hasText: 'Finalizado' }).count(), 2);
  assert.deepEqual(await ate.locator('main article').first().locator('button').allTextContents(), ['Detalhes']); await consultar('48260'); await visivel(ate, '1 produto registrado'); await foto(ate, '27-atendimento-consulta');
  const vista = ate.viewportSize(); await ate.setViewportSize({ width: 390, height: 844 }); await largura(ate, 'consulta do atendimento'); await foto(ate, '28-atendimento-consulta-celular'); await ate.setViewportSize(vista);
  await ate.context().setOffline(true); await consultar('48222'); await visivel(ate, 'Não foi possível buscar'); await ate.context().setOffline(false); await visivel(ate, 'Nota 48222'); await ir(ate, 'Minha fila'); ok('atendimento consulta nota encerrada');

  // Fora do fluxo: ficou sem previsão e foi para cancelamento, mas depois a previsão apareceu.
  await registrar('48290', [['00102', 2]]); await agir(com, '48290', 'Informar previsão', '', d => d.getByLabel('Sem previsão').check()); await agir(ate, '48290', 'Não aguarda');
  await cartao(ate, '48290').getByRole('button', { name: 'Enviar para outro setor' }).click(); const dEnv = ate.locator('dialog'); assert.deepEqual(await dEnv.getByLabel('Setor').locator('option').allTextContents(), ['Escolha o setor', 'Separação', 'Separação ES', 'Separação SC', 'Compras geral', 'Compras EPI', 'Atendimento']);
  await dEnv.getByRole('button', { name: 'Confirmar' }).click(); await dEnv.waitFor(); await dEnv.getByLabel('Setor').selectOption('compras'); await dEnv.getByText('Vai para: Compras geral, em "Verificar previsão".').waitFor();
  await dEnv.getByLabel('Motivo').fill('   '); await dEnv.getByRole('button', { name: 'Confirmar' }).click(); await visivel(ate, 'Informe o motivo.'); await dEnv.getByLabel('Motivo').fill('Saiu a previsão e o cliente vai aguardar'); await foto(ate, '37-enviar-setor');
  await dEnv.getByRole('button', { name: 'Confirmar' }).dblclick(); await cartao(ate, '48290').waitFor({ state: 'detached' });
  await cartao(com, '48290').locator('.comentario', { hasText: 'Para Compras geral. Motivo: Saiu a previsão' }).waitFor(); await cartao(com, '48290').scrollIntoViewIfNeeded(); await foto(com, '38-recebido-com-motivo');
  await agir(com, '48290', 'Informar previsão', '', d => d.getByLabel('Data prevista').fill(dia(6))); await cartao(ate, '48290').getByText(dia(6).split('-').reverse().join('/')).waitFor(); await agir(ate, '48290', 'Cliente aguarda'); ok('cancelamento volta para compras com o motivo e segue');
  // Compras, separação e logística também mandam; voltando para compras, a chegada é desfeita.
  await ir(com, 'Chegadas'); await agir(com, '48290', 'Produto chegou'); await ir(com, 'Minha fila'); await ir(sep, 'Minha fila'); await enviar(sep, '48290', 'Compras geral', 'Veio o produto errado'); await cartao(com, '48290').locator('.comentario', { hasText: 'Veio o produto errado' }).waitFor();
  await sep.locator('#chegando article', { hasText: 'Nota 48290' }).waitFor(); await enviar(com, '48290', 'Separação', 'Tem no estoque, pode enviar'); await cartao(sep, '48290').getByRole('button', { name: 'Pedido enviado' }).waitFor(); await foto(sep, '39-separacao-recebeu');
  const log3 = await pessoa(); await entrar(log3, 'lia', 'senha-lia'); await log3.getByLabel('Número da nota').fill('48290'); await log3.getByRole('button', { name: 'Buscar' }).click(); await visivel(log3, 'Separação vai verificar e enviar.'); await foto(log3, '40-logistica-enviar');
  await enviar2(log3, 'Atendimento', 'Confirmar o endereço'); await cartao(ate, '48290').locator('.comentario', { hasText: 'Confirmar o endereço' }).waitFor(); await log3.reload(); await log3.getByLabel('Número da nota').fill('48290'); await log3.getByRole('button', { name: 'Buscar' }).click(); await visivel(log3, 'Atendimento está consultando');
  await log3.getByLabel('Número da nota').fill('48255'); await log3.getByRole('button', { name: 'Buscar' }).click(); await visivel(log3, 'Nota 48255'); await visivel(log3, 'Finalizado'); assert.equal(await log3.getByRole('button', { name: 'Enviar para outro setor' }).count(), 0); await log3.context().close();
  await cartao(ate, '48290').getByRole('button', { name: 'Detalhes' }).click(); await visivel(ate, 'enviou para outro setor: Para Compras geral. Motivo: Saiu a previsão'); await ate.locator('dialog').getByRole('button', { name: 'Fechar' }).click();
  await agir(ate, '48290', 'Não aguarda'); await agir(ate, '48290', 'Devolução concluída'); ok('todos os setores enviam para outro; encerrada não');

  // Outros estoques: cada separação registra e vê só o que é seu.
  const [es, sc] = await Promise.all([pessoa(390, 844), pessoa()]); await Promise.all([entrar(es, 'elisa', 'senha-elisa'), entrar(sc, 'caio', 'senha-caio')]); await Promise.all([es, sc].map(p => visivel(p, 'Nada pendente')));
  assert.deepEqual(await es.locator('nav [data-tela]').evaluateAll(b => b.map(x => x.dataset.tela)), ['fila', 'painel', 'nova', 'chegadas']);
  const falta = async (p, nota, qtd) => { await ir(p, 'Nova falta'); await p.getByLabel('Número da nota').fill(nota); await p.getByLabel('Produto', { exact: true }).first().fill('00101'); await p.locator('.sugestoes button').first().click(); await p.getByLabel('Quantidade').fill(String(qtd)); await p.getByRole('button', { name: 'Registrar falta' }).click(); };
  assert.equal(await es.getByLabel('Estoque').count(), 0); await falta(es, '48280', 4); await visivel(es, 'Falta enviada para compras.'); await ir(es, 'Minha fila'); await ir(sc, 'Minha fila'); await ir(sep, 'Minha fila');
  // A administração escolhe o estoque; sem escolher, não registra.
  await falta(adm, '48281', 5); assert.equal(await adm.getByText('Falta enviada para compras.').count(), 0); await adm.getByLabel('Estoque').selectOption({ label: 'Separação SC' }); await foto(adm, '41-nova-falta-estoque'); await adm.getByRole('button', { name: 'Registrar falta' }).click(); await visivel(adm, 'Falta enviada para compras.');
  await registrar('48282', [['00101', 6]]); await ir(sep, 'Minha fila'); await sep.locator('#chegando article', { hasText: 'Nota 48282' }).waitFor(); await sc.locator('#chegando article', { hasText: 'Nota 48281' }).waitFor(); await es.locator('#chegando article', { hasText: 'Nota 48280' }).waitFor(); await foto(es, '42-separacao-es'); await largura(es, 'fila ES');
  const soVe = async (p, minha) => { for (const n of ['48280', '48281', '48282']) assert.equal(await cartao(p, n).count(), n === minha ? 1 : 0, `nota ${n}`); }; await soVe(es, '48280'); await soVe(sc, '48281'); await soVe(sep, '48282');
  await ir(es, 'Painel geral'); assert.equal(await es.locator('.coluna .cartao').count(), 1); await es.locator('.coluna', { hasText: 'Separar e enviar' }).locator('small', { hasText: 'Separação ES' }).first().waitFor({ state: 'attached' }); await es.getByRole('button', { name: 'Ver encerradas' }).click(); await visivel(es, /Nenhuma entre|Ainda não há/); await ir(es, 'Minha fila');
  // Compras vê os três, com o nome do estoque; a lista copiada separa por estoque.
  for (const [n, e] of [['48280', 'Separação ES'], ['48281', 'Separação SC'], ['48282', '6 un. · Separação']]) await cartao(com, n).getByText(e).waitFor(); await foto(com, '43-compras-estoques');
  await com.locator('.grupo', { hasText: 'Lumina' }).getByRole('button', { name: 'Copiar lista' }).click(); assert.match(await com.evaluate(() => navigator.clipboard.readText()), /Separação:\n.*6 un\.\n\nSeparação ES:\n.*4 un\.\n\nSeparação SC:\n.*5 un\./);
  await com.getByRole('button', { name: 'Mesma previsão para vários' }).click(); await com.locator('dialog').getByText('4 un. · Separação ES').waitFor(); await com.locator('dialog').getByLabel('Data prevista').fill(dia(4)); await com.locator('dialog').getByRole('button', { name: 'Aplicar' }).click(); await visivel(com, '3 itens atualizados'); await com.waitForFunction(() => !document.querySelector('#avisos').textContent.includes('3 itens'));
  for (const n of ['48280', '48281', '48282']) await agir(ate, n, 'Cliente aguarda'); await foto(ate, '44-atendimento-estoques'); await ir(com, 'Chegadas'); await agir(com, '48280', 'Produto chegou'); await cartao(es, '48280').getByRole('button', { name: 'Pedido enviado' }).waitFor(); assert.equal(await es.locator('#contador').textContent(), '1');
  assert.equal(await sep.locator('#contador').isVisible(), false); await agir(es, '48280', 'Pedido enviado'); await agir(ate, '48280', 'Cliente informado'); await agir(sc, '48281', 'Chegou e foi enviado'); await agir(ate, '48281', 'Cliente informado'); ok('três estoques: cada um só vê e envia o que é seu');
  // Atendimento registra pelos estoques ES e SC.
  await ir(ate, 'Nova falta'); assert.deepEqual(await ate.getByLabel('Estoque').locator('option').allTextContents(), ['Escolha o estoque', 'Separação ES', 'Separação SC']);
  const sobraAte = await ate.evaluate(() => { const n = document.querySelector('nav'), c = document.getElementById('contador'), t = c.textContent, o = c.hidden; c.hidden = false; c.textContent = '28'; const s = n.scrollWidth - n.clientWidth; c.textContent = t; c.hidden = o; return s; }); assert.ok(sobraAte <= 0, 'abas do atendimento cortadas no celular: ' + sobraAte);
  await falta(ate, '48285', 7); assert.equal(await ate.getByText('Falta enviada para compras.').count(), 0); assert.equal(await ate.getByLabel('Número da nota').inputValue(), '48285'); await ate.getByLabel('Estoque').selectOption({ label: 'Separação ES' }); await foto(ate, '46-atendimento-nova-falta'); await largura(ate, 'nova falta do atendimento');
  await ate.getByRole('button', { name: 'Registrar falta' }).dblclick(); await visivel(ate, 'Falta enviada para compras.'); await ir(com, 'Minha fila'); await cartao(com, '48285').getByText('7 un. · Separação ES').waitFor(); assert.equal(await cartao(com, '48285').count(), 1);
  await cartao(es, '48285').waitFor(); for (const p of [sc, sep]) assert.equal(await cartao(p, '48285').count(), 0); await cartao(es, '48285').getByRole('button', { name: 'Detalhes' }).click(); await visivel(es, 'Marcos registrou a falta'); await es.locator('dialog').getByRole('button', { name: 'Fechar' }).click();
  await ate.setViewportSize({ width: 1280, height: 860 }); await ir(ate, 'Minha fila'); await foto(ate, '47-atendimento-computador'); await ate.setViewportSize({ width: 390, height: 844 });
  await agir(es, '48285', 'Produto chegou'); await agir(ate, '48285', 'Já foi enviado, finalizar'); ok('atendimento registra falta pelos estoques ES e SC');
  // Logística registra em qualquer estoque e é avisada se a falta já existe.
  const log4 = await pessoa(390, 844); await entrar(log4, 'lia', 'senha-lia'); await log4.getByLabel('Número da nota').waitFor(); await falta(log4, '48283', 3); assert.equal(await log4.getByText('Falta enviada para compras.').count(), 0);
  assert.deepEqual(await log4.getByLabel('Estoque').locator('option').allTextContents(), ['Escolha o estoque', 'Separação', 'Separação ES', 'Separação SC']); await log4.getByLabel('Estoque').selectOption({ label: 'Separação SC' }); await foto(log4, '52-logistica-nova-falta'); await largura(log4, 'nova falta da logística');
  await log4.getByRole('button', { name: 'Registrar falta' }).dblclick(); await visivel(log4, 'Falta enviada para compras.'); await cartao(sc, '48283').waitFor(); await cartao(com, '48283').getByText('3 un. · Separação SC').waitFor(); assert.equal(await cartao(com, '48283').count(), 1); assert.equal(await cartao(es, '48283').count(), 0);
  await log4.waitForFunction(() => document.getElementById('nota').value === ''); await log4.getByLabel('Número da nota').fill('48283'); await log4.getByLabel('Produto', { exact: true }).first().fill('00101'); await log4.locator('.sugestoes button').first().click(); await visivel(log4, 'Já existe uma falta aberta deste produto nesta nota.');
  await log4.getByLabel('Número da nota').fill('48299'); await log4.getByLabel('Quantidade').click(); await log4.getByText('Já existe uma falta aberta').waitFor({ state: 'hidden' }); assert.equal(await log4.locator('nav').getByText('Consultar nota').isVisible(), true);
  await ir(log4, 'Consultar nota'); await log4.getByLabel('Número da nota').fill('48283'); await log4.getByRole('button', { name: 'Buscar' }).click(); await visivel(log4, 'Compras está verificando'); await foto(log4, '53-logistica-consulta'); await log4.context().close();
  await agir(sc, '48283', 'Produto chegou'); await agir(ate, '48283', 'Já foi enviado, finalizar'); ok('logística registra falta em qualquer estoque');
  // Previsão em qualquer nota, por qualquer setor; a fila da separação fica em ordem de data, com as cores.
  const util = () => { const d = new Date(); do d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())); return Math.round((d - new Date()) / 864e5); }, br = n => dia(n).split('-').reverse().join('/'), prever = (p, n, d, b = 'Informar previsão') => agir(p, n, b, '', x => x.getByLabel('Data prevista').fill(dia(d)));
  for (const n of ['48301', '48302', '48303', '48304']) { await falta(sc, n, 1); await visivel(sc, 'Falta enviada'); await sc.waitForFunction(() => document.getElementById('nota').value === ''); } await ir(sc, 'Minha fila'); const filaSC = sc.locator('#chegando article');
  await prever(sc, '48301', 20); await ir(ate, 'Painel geral'); await ate.locator('.abas button', { hasText: 'Verificar previsão' }).click(); await ate.locator('.coluna .cartao', { hasText: 'Nota 48302' }).click(); await ate.locator('dialog').getByRole('button', { name: 'Informar previsão' }).click(); await ate.locator('dialog').getByLabel('Data prevista').fill(dia(util())); await ate.locator('dialog').getByRole('button', { name: 'Confirmar' }).click(); await ir(ate, 'Minha fila');
  const log5 = await pessoa(390, 844); await entrar(log5, 'lia', 'senha-lia'); await log5.getByLabel('Número da nota').fill('48303'); await log5.getByRole('button', { name: 'Buscar' }).click(); await log5.locator('main article').getByRole('button', { name: 'Informar previsão' }).click(); await log5.locator('dialog').getByLabel('Data prevista').fill(dia(0)); await log5.locator('dialog').getByRole('button', { name: 'Confirmar' }).click(); await visivel(log5, 'Previsão de chegada: ' + br(0)); await log5.locator('main article .cab .tempo.amarelo', { hasText: 'chega ' + br(0) }).waitFor(); await largura(log5, 'consulta com previsão'); await foto(log5, '54-logistica-previsao'); await log5.context().close();
  await filaSC.nth(3).waitFor(); await cartao(sc, '48303').getByText('chega ' + br(0)).waitFor(); const ordem = async p => (await p.locator('#chegando article .nota').allTextContents()).map(t => t.slice(5)); assert.deepEqual(await ordem(sc), ['48303', '48302', '48301', '48304']);
  const cor = (p, n) => cartao(p, n).locator('.cab .tempo').getAttribute('class'); for (const [n, c] of [['48303', 'amarelo'], ['48302', 'amarelo'], ['48301', '']]) assert.equal((await cor(sc, n)).trim(), ('tempo ' + c).trim(), n); await foto(sc, '55-separacao-ordem-e-cores');
  // Só fica no atendimento enquanto espera o cliente; depois segue para a separação, na mesma ordem.
  // Com previsão, a data aparece em qualquer tela, junto do tempo de espera de quem precisa agir.
  await cartao(ate, '48303').locator('.cab .tempo.amarelo', { hasText: 'chega ' + br(0) }).waitFor(); assert.equal(await cartao(ate, '48303').locator('.cab .tempo').count(), 2); assert.equal(await cartao(ate, '48303').getByText('Previsão:').count(), 0);
  await ir(ate, 'Painel geral'); await ate.locator('.abas button', { hasText: 'Falar com o cliente' }).click(); for (const [n, d] of [['48303', br(0)], ['48301', br(20)]]) await ate.locator('.coluna .cartao', { hasText: 'Nota ' + n }).getByText('chega ' + d).waitFor(); await ate.setViewportSize({ width: 1280, height: 860 }); await foto(ate, '60-painel-previsao'); await largura(ate, 'painel com previsão'); await ate.setViewportSize({ width: 390, height: 844 }); await ir(ate, 'Minha fila');
  await cartao(ate, '48303').scrollIntoViewIfNeeded(); await foto(ate, '56-atendimento-previsao'); await largura(ate, 'previsão no atendimento'); await cartao(ate, '48303').getByRole('button', { name: 'Cliente aguarda' }).click(); await ate.locator('dialog').getByText('Vai para a fila da Separação SC').waitFor(); await ate.locator('dialog').getByRole('button', { name: 'Confirmar' }).click(); await cartao(ate, '48303').waitFor({ state: 'detached' });
  await cartao(sc, '48303').getByText('O cliente está aguardando').waitFor(); assert.deepEqual(await ordem(sc), ['48303', '48302', '48301', '48304']);
  // Alterar: mostra a data atual e volta a perguntar ao cliente. A cancelada volta quando aparece uma data.
  await cartao(sc, '48301').getByRole('button', { name: 'Alterar previsão' }).click(); await sc.locator('dialog').getByText('Previsão atual: ' + br(20)).waitFor(); await foto(sc, '57-alterar-previsao'); await sc.locator('dialog').getByLabel('Sem previsão').check(); await sc.locator('dialog').getByRole('button', { name: 'Confirmar' }).click(); await sc.locator('dialog').waitFor({ state: 'detached' });
  await cartao(ate, '48301').getByText('sem previsão').waitFor(); await agir(ate, '48301', 'Não aguarda'); await cartao(ate, '48301').getByRole('button', { name: 'Devolução concluída' }).waitFor(); await cartao(sc, '48301').waitFor({ state: 'detached' }); await prever(ate, '48301', 15); await cartao(ate, '48301').getByRole('button', { name: 'Cliente aguarda' }).waitFor(); await cartao(sc, '48301').waitFor(); assert.deepEqual(await ordem(sc), ['48303', '48302', '48301', '48304']);
  // Passou da data: vermelho. O relógio do aparelho avança três dias.
  await foto(ate, '61-atendimento-cancelada'); for (const p of [ate, sc]) await p.evaluate(() => { const D = Date, n = 3 * 864e5; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + n); } static now() { return D.now() + n; } }; }); await ir(ate, 'Painel geral'); await ir(ate, 'Minha fila'); await cartao(ate, '48302').getByText('atrasado, era ' + br(util())).waitFor(); await cartao(ate, '48302').scrollIntoViewIfNeeded(); await largura(ate, 'atrasada no atendimento'); await foto(ate, '62-atendimento-atrasada'); await ate.reload(); await visivel(ate, 'Minha fila');
  await ir(sc, 'Chegadas'); await cartao(sc, '48303').locator('.cab .tempo.vermelho', { hasText: 'atrasado, era ' + br(0) }).waitFor(); await ir(sc, 'Minha fila'); for (const w of [900, 1280]) { await sc.setViewportSize({ width: w, height: 860 }); const [e, m] = await Promise.all(['.cab .tempo', '.meio'].map(q => cartao(sc, '48303').locator(q).first().boundingBox())); assert.ok(e.x + e.width <= m.x, 'etiqueta sobre o texto em ' + w); await largura(sc, 'fila em ' + w); } assert.equal(await cartao(sc, '48302').getByText('Previsão:').count(), 0); await foto(sc, '58-separacao-atrasado'); await sc.reload(); await visivel(sc, 'Minha fila');
  await ate.setViewportSize({ width: 1280, height: 860 }); await cartao(ate, '48302').scrollIntoViewIfNeeded(); assert.equal((await ate.locator('main .topo').first().innerText()).trim(), 'Minha fila'); await foto(ate, '59-atendimento-computador'); await ate.setViewportSize({ width: 390, height: 844 });
  await agir(sc, '48303', 'Chegou e foi enviado'); await agir(ate, '48303', 'Cliente informado'); for (const n of ['48301', '48302', '48304']) { await agir(sc, n, 'Produto chegou'); await agir(ate, n, 'Já foi enviado, finalizar'); } ok('previsão em qualquer nota: ordem de chegada, amarelo e vermelho');
  // Uma pessoa de compras geral informa a chegada pelo estoque ES, com qualquer marca. A separação ES continua podendo.
  await ir(adm, 'Equipe'); await adm.getByRole('button', { name: 'Novo acesso' }).click(); const dP = adm.locator('dialog'); assert.equal(await dP.getByText('Informa a chegada').isVisible(), false);
  await dP.getByLabel('Nome').fill('Paula'); await dP.getByLabel('Usuário').fill('paula'); await dP.getByLabel('Senha').fill('senha-paula'); await dP.getByLabel('Setor').selectOption('compras'); await dP.getByText('Informa a chegada').waitFor(); await dP.getByRole('button', { name: 'Criar acesso' }).click(); await dP.waitFor({ state: 'detached' });
  const pau = await pessoa(390, 844); await entrar(pau, 'paula', 'senha-paula'); await visivel(pau, 'Minha fila'); await falta(es, '48286', 2); await visivel(es, 'Falta enviada'); await ir(es, 'Nova falta'); // geral
  await es.getByLabel('Número da nota').fill('48287'); await es.getByLabel('Produto', { exact: true }).first().fill('66001'); await es.locator('.sugestoes button').first().click(); await es.getByRole('button', { name: 'Registrar falta' }).click(); await es.waitForFunction(() => document.getElementById('nota').value === ''); await ir(es, 'Minha fila'); await cartao(es, '48287').waitFor(); // EPI
  await falta(sc, '48288', 1); await sc.waitForFunction(() => document.getElementById('nota').value === ''); await ir(sc, 'Minha fila');
  await cartao(pau, '48286').waitFor(); assert.equal(await cartao(pau, '48287').count(), 0); assert.equal(await cartao(pau, '48286').getByRole('button', { name: 'Produto chegou' }).count(), 0);
  await adm.locator('.pessoa', { hasText: 'Paula' }).getByRole('button', { name: 'Editar' }).click(); await dP.getByRole('checkbox', { name: 'Separação ES' }).check(); await foto(adm, '48-equipe-informa-chegada'); await dP.getByRole('button', { name: 'Salvar' }).click(); await visivel(adm, 'informa a chegada de Separação ES'); await foto(adm, '49-equipe-lista');
  const rec = pau.locator('#chegando'); await rec.getByText('Aguardando chegada em Separação ES (1)').waitFor(); await rec.locator('article', { hasText: 'Nota 48287' }).getByRole('button', { name: 'Produto chegou' }).waitFor(); await rec.scrollIntoViewIfNeeded(); await foto(pau, '50-compras-recebe-es'); await largura(pau, 'compras recebe ES');
  assert.equal(await cartao(pau, '48286').count(), 1); assert.equal(await cartao(pau, '48286').getByRole('button', { name: 'Produto chegou' }).count(), 1); assert.equal(await cartao(pau, '48288').getByRole('button', { name: 'Produto chegou' }).count(), 0); assert.equal(await cartao(pau, '48287').getByRole('button', { name: 'Informar previsão' }).count(), 1);
  await pau.setViewportSize({ width: 1280, height: 860 }); await foto(pau, '51-compras-recebe-es-computador');
  await ir(pau, 'Chegadas'); await cartao(pau, '48287').waitFor(); await cartao(pau, '48286').waitFor(); assert.equal(await cartao(pau, '48288').count(), 0); assert.equal(await cartao(com, '48287').count(), 0);
  await agir(pau, '48287', 'Produto chegou'); await cartao(pau, '48287').waitFor({ state: 'detached' }); await cartao(ate, '48287').getByText('O produto já chegou').waitFor(); await agir(ate, '48287', 'Solicitar envio'); await cartao(es, '48287').getByRole('button', { name: 'Pedido enviado' }).waitFor();
  await ir(pau, 'Minha fila'); await agir(pau, '48286', 'Informar previsão', '', d => d.getByLabel('Data prevista').fill(dia(4))); await rec.locator('article', { hasText: 'Nota 48286' }).waitFor(); await agir(ate, '48286', 'Cliente aguarda'); await rec.getByText('O cliente está aguardando').waitFor();
  await agir(pau, '48286', 'Produto chegou'); await cartao(es, '48286').getByRole('button', { name: 'Pedido enviado' }).waitFor(); for (const n of ['48286', '48287']) { await agir(es, n, 'Pedido enviado'); await agir(ate, n, 'Cliente informado'); }
  await falta(es, '48289', 1); await es.waitForFunction(() => document.getElementById('nota').value === ''); await ir(es, 'Minha fila'); await agir(es, '48289', 'Produto chegou'); await agir(ate, '48289', 'Já foi enviado, finalizar'); await agir(sc, '48288', 'Produto chegou'); await agir(ate, '48288', 'Já foi enviado, finalizar');
  await adm.locator('.pessoa', { hasText: 'Paula' }).getByRole('button', { name: 'Trocar senha' }).click(); await dP.getByLabel('Nova senha').fill('senha-paula-2'); await dP.getByRole('button', { name: 'Trocar senha' }).click(); await dP.waitFor({ state: 'detached' }); await adm.locator('.pessoa', { hasText: 'Paula' }).getByText('informa a chegada de Separação ES').waitFor(); await pau.context().close(); ok('compras informa a chegada pelo estoque ES, com qualquer marca');
  // Um estoque passa para o outro.
  await enviar(sep, '48282', 'Separação ES', 'Aqui não tem, sai do ES'); await cartao(sep, '48282').waitFor({ state: 'detached' }); await cartao(es, '48282').locator('.comentario', { hasText: 'Aqui não tem, sai do ES' }).waitFor(); await cartao(com, '48282').waitFor({ state: 'detached' }); await foto(es, '45-es-recebeu');
  await cartao(es, '48282').getByRole('button', { name: 'Detalhes' }).click(); await visivel(es, 'Para Separação ES. Motivo'); await es.locator('dialog dd', { hasText: 'Separação ES' }).waitFor(); await es.locator('dialog').getByRole('button', { name: 'Fechar' }).click();
  await ir(adm, 'Minha fila'); await adm.getByLabel('Setor').selectOption('separacao_es'); await cartao(adm, '48282').waitFor(); await adm.getByLabel('Setor').selectOption('separacao_sc'); await visivel(adm, 'Nada pendente'); await adm.getByLabel('Setor').selectOption('');
  await agir(es, '48282', 'Pedido enviado'); await agir(ate, '48282', 'Cliente informado'); await ir(com, 'Minha fila'); await es.context().close(); await sc.context().close(); ok('nota passa de um estoque para outro, com o motivo');

  // Vários de uma vez, com a mesma nota escrita de formas diferentes.
  await registrar('NF 000.048.270', [['00101', 1], ['00102', 2]]); await registrar('48271', [['00103', 3]]);
  await sep.getByLabel('Número da nota').fill('48.270'); await sep.getByLabel('Produto', { exact: true }).first().fill('00101'); await sep.locator('.sugestoes button').first().click(); await visivel(sep, 'Já existe uma falta aberta');
  await cartao(com, '48271').waitFor(); await com.getByRole('button', { name: 'Mesma previsão para vários' }).click(); await com.locator('dialog').getByLabel('Data prevista').fill(dia(3));
  await com.locator('dialog').getByRole('button', { name: 'Aplicar' }).click(); await visivel(com, '3 itens atualizados');
  await agir(ate, '48270', 'Cliente aguarda', '9W'); await agir(ate, '48270', 'Cliente aguarda', '12W'); await agir(ate, '48271', 'Cliente aguarda');
  await ir(com, 'Chegadas'); await foto(com, '22-chegadas-compras'); await com.getByRole('button', { name: 'Alterar previsão de vários' }).click();
  await com.locator('dialog').getByLabel('Data prevista').fill(dia(8)); await com.locator('dialog').getByRole('button', { name: 'Aplicar' }).click(); await visivel(com, 'Marque pelo menos um item');
  await com.locator('dialog').getByLabel('Nota 48271').check(); await com.locator('dialog').getByRole('button', { name: 'Aplicar' }).click(); await visivel(com, '1 item atualizado');
  await agir(ate, '48271', 'Cliente aguarda'); await cartao(com, '48271').waitFor();
  await com.getByRole('button', { name: 'Chegaram vários' }).click(); await com.locator('dialog').getByLabel('Marcar todos').check(); await foto(com, '23-chegaram-varios');
  await com.locator('dialog').getByRole('button', { name: 'Aplicar' }).click(); await visivel(com, '3 itens atualizados'); await visivel(com, 'Nenhum produto aguardando'); await ir(com, 'Minha fila');
  await ir(sep, 'Minha fila'); await cartao(sep, '48270').nth(1).waitFor(); await cartao(sep, '48271').waitFor();
  const log2 = await pessoa(); await entrar(log2, 'lia', 'senha-lia');
  for (const n of ['48270', 'NF 48.270', '000048270']) { await log2.getByLabel('Número da nota').fill(n); await log2.getByRole('button', { name: 'Buscar' }).click(); assert.match(await log2.getByLabel('Número da nota').inputValue(), /^\d+$/); await visivel(log2, 'Nota 48270'); assert.equal(await log2.locator('main article').count(), 2); }
  await log2.context().close(); ok('vários de uma vez: previsão, data nova e chegada; nota encontrada de qualquer jeito');
  await ir(adm, 'Resumo'); await visivel(adm, 'Marcas que mais faltam'); await foto(adm, '11-resumo'); await largura(adm, 'resumo');
  const [baixa] = await Promise.all([adm.waitForEvent('download'), adm.getByRole('button', { name: 'Baixar cópia' }).click()]);
  assert.match(fs.readFileSync(await baixa.path(), 'utf8'), /"48210";"00101"/); ok('painel, resumo e cópia CSV');
  for (const p of [adm, com, ate, sep]) assert.equal(await p.evaluate(() => window.invadiu), undefined); ok('texto malicioso aparece como texto');

  await ate.context().setOffline(true); await visivel(ate, 'Sem conexão.'); await ir(ate, 'Minha fila');
  await cartao(ate, '48222').first().waitFor(); await cartao(ate, '48222').getByRole('button', { name: 'Devolução' }).click(); await ate.locator('dialog').getByRole('button', { name: 'Confirmar' }).click();
  await visivel(ate, 'Nada foi salvo'); await ate.locator('dialog').getByRole('button', { name: 'Voltar' }).click(); await ate.context().setOffline(false); ok('sem internet: mostra dados e bloqueia ações');

  await semServidor; await versaoNova;
  await ir(adm, 'Equipe'); await adm.locator('.pessoa', { hasText: 'Bianca' }).getByRole('button', { name: 'Trocar senha' }).click();
  await adm.locator('dialog').getByLabel('Nova senha').fill('outra-senha-9'); await adm.locator('dialog').getByRole('button', { name: 'Trocar senha' }).click(); await adm.locator('dialog').waitFor({ state: 'detached' });
  await visivel(com, 'Este acesso não está ativo'); await entrar(com, 'bianca', 'senha-bianca'); await visivel(com, 'Usuário ou senha incorretos.');
  await entrar(com, 'bianca', 'outra-senha-9'); await cartao(com, '48231').waitFor(); ok('senha trocada: a antiga cai na hora, a nova funciona');
  await adm.locator('.pessoa', { hasText: 'Marcos' }).getByRole('button', { name: 'Desativar' }).click(); await visivel(ate, 'Este acesso não está ativo'); ok('acesso desativado sai na hora');
  await sep.getByRole('button', { name: 'Sair' }).click(); await sep.getByLabel('Usuário').waitFor(); ok('sair');
  if (erros.length) throw new Error('erros no navegador: ' + [...new Set(erros)].join(' | ')); ok('nenhum erro no navegador');
  await nav.close(); srv.close();
})().catch(e => { console.error('FALHOU', e.message.slice(0, 1500), e.stack.split('\n').filter(l => /telas\.cjs/.test(l)).slice(0, 3).join('\n')); process.exit(1); });
