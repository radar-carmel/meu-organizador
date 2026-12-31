# meu-organizador

- `organizador.html`: organizador pessoal.
- `faltas/`: painel de faltas de estoque (separação, com um setor por estoque, compras geral, compras EPI, atendimento, que também consulta notas pelo número, e logística, que consulta notas e registra faltas).

## Painel de faltas: como colocar no ar

Tudo no plano gratuito (Spark) do Firebase, que não pede cartão. **Não ative o plano Blaze.**

### 1. Criar o projeto
1. Entre em <https://console.firebase.google.com> e crie um projeto (ex.: `faltas-estoque`). O Google Analytics pode ficar desligado.
2. **Authentication** > Começar > **E-mail/senha** > Ativar. Não ative "link por e-mail".
3. **Firestore Database** > Criar banco de dados > edição Standard > local `southamerica-east1 (São Paulo)` > **modo de produção**.
4. Em Firestore > **Regras**, apague tudo, cole o conteúdo de `firebase/firestore.rules` e clique em **Publicar**.

### 2. Criar a conta de administração
1. **Authentication** > Usuários > Adicionar usuário: use um e-mail seu, de verdade, e uma senha forte. É o único acesso com e-mail; serve para você recuperar a senha.
2. Copie o **UID** que aparece ao lado do usuário.
3. **Firestore** > Dados > Iniciar coleção `perfis`. Em "ID do documento", cole o UID. Crie os campos:

| Campo | Tipo | Valor |
|---|---|---|
| `nome` | string | seu nome |
| `setor` | string | `geral` |
| `admin` | boolean | `true` |
| `ativo` | boolean | `true` |

### 3. Ligar a página ao projeto
1. Configurações do projeto (engrenagem) > Seus aplicativos > **Web** (`</>`) > registre com qualquer nome, sem Hosting.
2. Copie `apiKey`, `authDomain`, `projectId` e `appId` para `faltas/config.js`. Esses valores são públicos por natureza. **Nunca** coloque aqui senha nem arquivo de "conta de serviço".

### 4. Publicar
O GitHub Pages publica a branch configurada em Settings > Pages. O painel fica no endereço do site, terminando em `/faltas/`.

A cada mudança em `faltas/`, rode `npm run versao` em `firebase/testes` antes de publicar. Isso evita que o navegador misture arquivos velhos e novos, e faz as páginas abertas oferecerem a versão nova.

**Se a publicação travar:** o normal é entrar no ar em poucos minutos. Na aba **Actions** do repositório, um envio parado em "Queued" costuma ser falha do GitHub: confira em https://www.githubstatus.com e espere a falha ser encerrada. Se depois disso ele continuar parado, faça um envio novo para a `main` em vez de repetir o que travou, que pode voltar a ficar preso na fila. Enquanto isso, a versão anterior continua no ar.

### 5. Começar a usar
1. Entre com o e-mail de administração.
2. **Produtos**: cadastre um a um em "Novo produto" ou importe um CSV com SKU, Nome e Marca (sem custo nem preço). Cada importação soma à lista; nada é apagado. O que a separação digitar à mão aparece ali para você cadastrar com um toque.
   Ainda em **Produtos**, assinale as **Marcas de EPI**: as faltas delas vão para Compras EPI, e as outras para Compras geral.
3. **Equipe**: crie os acessos. Um por pessoa é melhor, porque o histórico mostra quem fez. Cada estoque tem o seu setor (Separação, Separação ES e Separação SC) e só vê as próprias notas; compras e atendimento veem todas. O atendimento também registra faltas dos estoques ES e SC, e a logística, de todos. Qualquer setor pode informar ou alterar a previsão de uma nota enquanto o produto não chega. Em **Editar**, alguém de compras pode ser marcado para informar a chegada dos produtos de um estoque, com qualquer marca.
4. Teste com uma falta de cada tipo, usando dois aparelhos, antes de deixar o grupo.

## Ajustes
Em `faltas/config.js`: horas dos alertas e horário de expediente (padrão: segunda a sexta, 8h às 17h30). Só o expediente conta para os alertas. Ali também se ajusta quantos dias úteis antes a data de chegada fica amarela (padrão: 1); depois da data, ela fica vermelha.

## Limites
- Gratuito por dia: 50 mil leituras e 20 mil gravações. Passando disso, o painel para até a cota renovar. O consumo aparece em Firestore > Uso.
- Guarde uma cópia toda semana em **Resumo > Baixar cópia (CSV)**.
- O painel não envia avisos: cada setor acompanha a sua fila, que se atualiza sozinha com a página aberta.
- Este repositório é público: não envie para ele a lista de produtos nem dados da empresa.

## Testes
Em `firebase/testes`: `npm install`, `npx playwright install chromium` e depois `npm run logica`, `npm run regras` e `npm run telas` (precisa de Java).
