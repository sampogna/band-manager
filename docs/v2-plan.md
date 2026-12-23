# Plano v2: várias bandas, gestores e convites

Status: proposta · Autor: Rafa + Claude · Base: `main` em 00383c8

## Objetivo

Hoje o app atende uma banda só, com os integrantes fixos no código (`MEMBERS` em `config.js` e `band()` em `firestore.rules`). A v2 transforma o app em uma plataforma para várias bandas:

- qualquer pessoa entra com Google, cria bandas e vira **gestor** delas;
- o gestor **convida** integrantes por link e gerencia quem está na banda e qual o papel de cada um;
- cada pessoa vê **as bandas de que participa** e alterna entre elas;
- tudo o que a v1 faz (repertório em matriz, pool com votos, ensaios com presença, ordenação e filtros) continua igual dentro de cada banda.

## Restrições

| Restrição | Consequência |
|---|---|
| Plano Spark (sem custo) | **Sem Cloud Functions**: nada roda no servidor. Toda a lógica fica no cliente e toda a segurança nas `firestore.rules`. Não há envio automático de e-mail. |
| Cota do Firestore: 50 mil leituras e 20 mil gravações por dia | Sobra para dezenas de bandas pequenas, desde que cada tela assine só a banda aberta. Regras com `get()` contam como leitura extra. |
| A v1 está em uso | A v1 continua no ar até a migração (passo 6). Não pode haver perda de dados. |

## Decisões

| # | Decisão | Proposta | Alternativas |
|---|---|---|---|
| D1 | Framework | **Vite + TypeScript + Svelte 5**: pouco código, sem virtual DOM e o mais parecido com o HTML atual | Vue 3 (também leve) · Angular (familiar, mas pesado para o tamanho do app) · React |
| D2 | Rotas | Por hash (`#/b/:bandId/repertorio`), sem precisar configurar rewrites no Hosting | History API + rewrite `**` → `/index.html` no `firebase.json` |
| D3 | Identidade por integrante | **`uid` do Firebase Auth** como chave (`status.{uid}`) | Continuar com o nome (`s_Rafa`): quebra ao renomear e impede a mesma pessoa em várias bandas |
| D4 | Convites | **Link com código** (`/#/convite/:codigo`), com expiração e limite de usos | Convite por e-mail exige Functions (plano Blaze) |
| D5 | "Minhas bandas" | Índice em `users/{uid}/bands/{bandId}`, gravado junto com o membro (batch) | Consulta de collection group em `members`: exige índice e regras com `{path=**}` |

> D1 e D2 precisam estar fechadas antes do passo 1. As demais podem ser revistas até o passo 2.

## Modelo de dados

```
users/{uid}
  displayName, photoURL, email, createdAt

users/{uid}/bands/{bandId}            ← índice de "minhas bandas" (só leitura para o dono)
  name, role, joinedAt

bands/{bandId}
  name, createdBy, createdAt

bands/{bandId}/members/{uid}
  role: "manager" | "member"
  displayName, order, joinedAt
  inviteCode?                          ← preenchido só na criação via convite (usado pelas regras)

bands/{bandId}/songs/{songId}
  title, artist, key, notes, order
  status: { [uid]: "n" | "e" | "d" }

bands/{bandId}/pool/{itemId}
  title, artist, notes, by (uid), state: "open" | "promoted" | "dropped", createdAt
  votes: { [uid]: true }

bands/{bandId}/rehearsals/{id}
  date "YYYY-MM-DD", time, place, notes
  rsvp: { [uid]: "yes" | "no" | "maybe" }

invites/{code}                         ← código aleatório de 16+ caracteres
  bandId, bandName, createdBy, createdAt, expiresAt, maxUses, uses
```

**Mapas em vez de campos soltos:** o `status.{uid}` substitui o `s_<nome>`. As regras conseguem checar quais chaves do mapa mudaram com `diff().affectedKeys()`.

## Regras: esboço

```
function signedIn()            { return request.auth != null; }
function member(b)             { return get(/databases/$(database)/documents/bands/$(b)/members/$(request.auth.uid)); }
function isMember(b)           { return signedIn() && exists(/databases/$(database)/documents/bands/$(b)/members/$(request.auth.uid)); }
function isManager(b)          { return isMember(b) && member(b).data.role == 'manager'; }
// só a minha chave mudou dentro de um mapa (status, votes, rsvp)
function onlyMyKey(field)      { return request.resource.data[field].diff(resource.data[field]).affectedKeys().hasOnly([request.auth.uid]); }
function untouched(field)      { return request.resource.data.diff(resource.data).affectedKeys().hasAny([field]) == false; }

match /bands/{b} {
  allow read:   if isMember(b);
  allow create: if signedIn() && request.resource.data.createdBy == request.auth.uid;   // + member gestor no mesmo batch
  allow update: if isManager(b);
  allow delete: if isManager(b);

  match /members/{uid} {
    allow read: if isMember(b);
    // 1) quem cria a banda se torna gestor (verificado com getAfter() no batch)
    // 2) entrar por convite: só a si mesmo, como "member", com convite válido da banda
    allow create: if signedIn() && uid == request.auth.uid && (
                     (request.resource.data.role == 'manager' && getAfter(/databases/$(database)/documents/bands/$(b)).data.createdBy == request.auth.uid)
                  || (request.resource.data.role == 'member' && validInvite(request.resource.data.inviteCode, b)) );
    allow update: if isManager(b) || (uid == request.auth.uid && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['displayName']));
    allow delete: if isManager(b) || uid == request.auth.uid;  // sair da banda
  }

  match /songs/{id} {
    allow read, create, delete: if isMember(b);
    allow update: if isMember(b) && (untouched('status') || onlyMyKey('status'));
  }
  // pool: igual, com 'votes'; rehearsals: igual, com 'rsvp'
}

match /invites/{code} {
  allow get:    if signedIn();                       // quem tem o link consegue ler o convite (nunca listar)
  allow list:   if false;
  allow create: if isManager(request.resource.data.bandId);
  allow update: if /* gestor */ isManager(resource.data.bandId)
                || /* consumir 1 uso */ request.resource.data.diff(resource.data).affectedKeys().hasOnly(['uses'])
                   && request.resource.data.uses == resource.data.uses + 1
                   && request.resource.data.uses <= resource.data.maxUses
                   && request.time < resource.data.expiresAt;
  allow delete: if isManager(resource.data.bandId);
}

match /users/{uid} {
  allow read, write: if request.auth.uid == uid;
  match /bands/{b} { allow read, write: if request.auth.uid == uid; }
}
```

Pontos que pedem atenção:
- **Último gestor:** as regras não conseguem garantir de forma barata que sempre exista pelo menos um gestor. O cliente bloqueia isso; nas regras, o gestor só pode rebaixar ou remover outras pessoas, nunca a si mesmo.
- **Mapas em documentos novos:** em `create`, um membro poderia gravar o status de outras pessoas. A regra exige que, na criação, os mapas tenham no máximo a chave de quem está criando.
- **Testes das regras são obrigatórios** (emulador + `@firebase/rules-unit-testing`) antes de qualquer deploy. Ver o passo 2.

## Fluxos

**Criar banda:** um batch grava `bands/{b}`, `bands/{b}/members/{eu}` com `role: manager` e `users/{eu}/bands/{b}`.

**Convidar:** o gestor gera `invites/{codigo}` (7 dias, 10 usos) e o app mostra o link `https://…/#/convite/{codigo}` com um botão "Copiar". O gestor manda pelo WhatsApp.

**Aceitar convite:** a pessoa abre o link e faz login. O app lê o convite (o `get` é permitido) e mostra "Entrar em *A outra banda*?". Ao confirmar, um batch faz três coisas: incrementa `uses`, cria `members/{eu}` com `role: member` e `inviteCode` e cria `users/{eu}/bands/{b}`. As regras conferem o convite com `getAfter()`.

**Remover integrante:** o gestor apaga `members/{uid}`. O status antigo dessa pessoa continua nos mapas, mas não aparece mais, porque as colunas vêm de `members`. A limpeza é opcional.

**Sair da banda:** a própria pessoa apaga `members/{eu}` e `users/{eu}/bands/{b}`.

## Passos de implementação

Cada passo vira **um PR** com escopo fechado. Ao fim de cada um, a `main` continua implantável.

### Passo 0: decisões e base de testes
- Fechar as decisões D1 e D2.
- Adicionar `package.json` com `firebase-tools` e `@firebase/rules-unit-testing` como devDependencies.
- Adicionar um job de CI que roda os testes das regras no emulador a cada PR, com as regras atuais da v1. Isso já cria a rede de segurança.

**Pronto quando:** o PR mostra o check "rules-tests" verde, com pelo menos 5 casos cobrindo a v1.

### Passo 1: estrutura do front-end (sem mudar comportamento)
- Criar `web/` com Vite + TS + o framework escolhido. O build gera `web/dist`, e o `firebase.json` passa a usar `"public": "web/dist"`.
- Portar a v1 **como está**: mesmas telas, mesmos dados, mesmo `MEMBERS`. Organizar em componentes (`SongsMatrix`, `PoolTable`, `RehearsalsTable`, `StatusSelect`, `SortHeader`) e serviços (`auth.ts`, `db.ts`, `domain.ts` com overall, maioria e foco).
- Escrever testes unitários (Vitest) para `domain.ts`.
- No deploy, acrescentar `npm ci && npm run build` antes do `firebase deploy`, gerando o `firebase-config` dentro do build.

**Pronto quando:** o app novo em produção fica idêntico à v1 para quem usa, e `public/` é removido.

### Passo 2: modelo de dados e regras da v2 (só back-end)
- Escrever o novo `firestore.rules` (esboço acima), com as coleções da v1 **ainda permitidas** em paralelo, só para leitura e para a migração.
- Escrever testes das regras, com pelo menos estes casos: não-membro não lê; membro não grava o status de outro; membro não se promove a gestor; convite vencido ou esgotado não deixa entrar; ninguém entra em banda sem convite; gestor convida e remove; o criador da banda vira gestor; ninguém lista `invites`.
- Criar uma camada `db.ts` com os tipos do novo modelo, ainda sem uso na interface.

**Pronto quando:** todos os testes de regras passam e o deploy das regras não afeta a v1.

### Passo 3: "Minhas bandas" e criar banda
- Criar as rotas `#/` (lista de bandas ou estado vazio com "Criar banda") e `#/b/:bandId/{repertorio|pool|ensaios}`.
- As telas de repertório, pool e ensaios passam a ler `bands/{b}/…`, com as colunas vindas de `members` (ordenadas por `order`) e o status por `uid`.
- Seletor de banda no topo, que lembra a última banda aberta.

**Pronto quando:** é possível criar uma banda nova, usá-la sozinho com as três abas funcionando e trocar entre duas bandas.

### Passo 4: convites e gestão de membros
- Criar a tela **Integrantes** (só para gestor): lista, mudar ordem das colunas, promover ou rebaixar, remover.
- **Convites:** gerar link (validade e número de usos), listar os ativos, revogar, copiar.
- Criar a rota `#/convite/:codigo`, com login se necessário, confirmação e entrada na banda.
- O próprio integrante pode editar o nome que aparece e sair da banda.

**Pronto quando:** num teste com duas contas Google, A cria a banda, convida B, B entra, B não consegue mudar o status de A, A remove B e B perde o acesso.

### Passo 5: migração da v1
- Criar o script `scripts/migrate-v1.ts`, rodando localmente com a conta de serviço via `GOOGLE_APPLICATION_CREDENTIALS` e com modo `--dry-run`:
  - cria a banda "A outra banda", com o Rafa como gestor;
  - converte `songs`, `pool` e `rehearsals` para `bands/{b}/…`, trocando `s_Rafa` por `status[uidRafa]`;
  - guarda os status de Alexandre, Arthuro e Luiz em `bands/{b}/pending/{nome}` até cada um entrar.
- Ao aceitar o convite, o integrante escolhe "Sou o Alexandre" (lista de pendentes) e o app copia o status pendente para o `uid` dele.
- Fazer backup antes: `gcloud firestore export` não está disponível no Spark, então o script também exporta tudo para JSON.

**Pronto quando:** o dry-run mostra 38 músicas, 2 sugestões e N ensaios; após rodar de verdade, a banda migrada mostra os mesmos números que a v1.

### Passo 6: desligar a v1
- Remover as regras e coleções antigas (`songs`, `pool`, `rehearsals` na raiz), além do `MEMBERS` e do `config.js` da v1.
- Atualizar o README para a v2.

**Pronto quando:** a v1 não existe mais no código nem no banco.

### Depois (fora do escopo da v2)
- Setlists por show (ordem, tempo total), arquivos e letras por música, PWA/offline, notificações (exigem Blaze e FCM), histórico de status.

## Riscos

| Risco | Mitigação |
|---|---|
| Regra mal escrita expõe ou trava dados | Testes de regras no CI desde o passo 0; deploy de regras só depois de os testes passarem |
| Custo de leitura das regras com `get()` | Uma leitura por operação; na escala de bandas pequenas, fica muito abaixo da cota |
| Migração perde ou embaralha status | Script com `--dry-run` e backup em JSON; v1 intacta até o passo 6 |
| Link de convite vazado | Expiração curta, limite de usos e revogação pelo gestor; o gestor vê quem entrou |
| Mudança grande demais para revisar | Um PR por passo, cada um implantável sozinho |
