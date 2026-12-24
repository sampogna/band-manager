# A outra banda — versão Firebase

Repertório, pool de músicas, ensaios e setlists da banda. É HTML e JS puros, sem build. Os dados ficam no Cloud Firestore, o login é com Google (Firebase Auth) e a hospedagem é no Firebase Hosting. Tudo cabe no plano gratuito (Spark).

```
firebase.json        hospedagem + regras
firestore.rules      quem pode ler e gravar
public/index.html    o app
public/config.js     e-mails dos integrantes (reexporta o firebaseConfig)
public/firebase-config.example.js   modelo do firebaseConfig (o real é gerado no deploy)
public/seed.json     dados exportados da versão anterior (importação única)
```

## 1. Criar o projeto (uns 5 minutos no console)

1. Em https://console.firebase.google.com, clique em **Criar projeto**. O Google Analytics pode ficar desligado.
2. Vá em **Build › Authentication › Get started** e ative o provedor **Google**.
3. Vá em **Build › Firestore Database › Create database**, escolha o **modo de produção** e a região `southamerica-east1` (São Paulo).
4. Vá em **Configurações do projeto › Seus apps** e clique em **</>** (App da Web). Guarde o `firebaseConfig`: ele vai para o secret `FIREBASE_WEB_CONFIG` (passo 3).

## 2. Cadastrar os integrantes

Os e-mails Google dos quatro, **em minúsculas**, precisam estar em **dois** lugares:

- `public/config.js`, no objeto `MEMBERS`. Ele define o nome de cada um e a ordem das colunas.
- `firestore.rules`, na função `band()`. É ela que de fato bloqueia o acesso.

Para mudar a formação da banda (entrar ou sair alguém), mexa nos dois arquivos. Nas regras, mexa também nas listas dentro de `touchesOthers`.

## 3. Deploy automático (GitHub Actions)

O workflow `.github/workflows/deploy.yml` publica o site e as `firestore.rules` a cada push na `main` (dá para rodar à mão também, em **Actions › Deploy › Run workflow**). Enquanto faltar configuração, ele só deixa um aviso e termina sem erro.

Configuração, uma vez só:

1. O `.firebaserc` já aponta para o projeto `band-manager-a972f`.
2. Crie a conta de serviço que o GitHub vai usar:
   - No Google Cloud Console do projeto, vá em **IAM e administrador › Contas de serviço › Criar conta de serviço** e dê o nome `github-deploy`.
   - Dê a ela os papéis **Firebase Admin** e **Service Usage Consumer**.
   - Abra a conta criada e vá em **Chaves › Adicionar chave › JSON**. O arquivo é baixado.
3. No GitHub, vá em **Settings › Secrets and variables › Actions › New repository secret**, crie o secret `FIREBASE_SERVICE_ACCOUNT` e cole o conteúdo **inteiro** do JSON.
4. Crie também o secret `FIREBASE_WEB_CONFIG` com o `firebaseConfig` em **JSON** (chaves entre aspas, sem `const` nem `;`). O deploy gera `public/firebase-config.js` a partir dele. O config não é segredo de verdade, porque vai para o navegador de todo mundo; como secret, ele só fica fora do repositório.
5. Apague o JSON da conta de serviço do seu computador. Ele nunca deve entrar no repositório (o `.gitignore` já bloqueia os nomes comuns).

O app fica em `https://band-manager-a972f.web.app`.

Para publicar à mão, sem o Actions:

```bash
cp public/firebase-config.example.js public/firebase-config.js   # e preencha
npm i -g firebase-tools
firebase login
firebase deploy
```

### Sobre previews de PR

Não há deploy de preview por PR de propósito. Os canais de preview do Firebase usam domínios próprios (`projeto--canal-xyz.web.app`), que o login Google recusa enquanto não forem autorizados um a um. Além disso, eles usariam o mesmo banco de produção. A revisão é feita pelo diff do PR.

## 4. Primeiro acesso

Entre com a sua conta Google. Com o banco vazio, aparece o botão **"Importar dados da versão anterior"**. Ele grava o conteúdo de `seed.json` (38 músicas, 2 sugestões e 1 ensaio) numa única operação. Clique uma vez só. Depois disso, `seed.json` pode ser apagado.

## Como o acesso funciona

- Só leem e gravam os e-mails da lista, e apenas com o e-mail verificado (contas Google já são verificadas).
- Cada documento guarda o estado de cada integrante num campo próprio: `s_<nome>` no repertório, `v_<nome>` no pool e `r_<nome>` nos ensaios. As regras recusam uma alteração que mexa no campo de outra pessoa. Assim, o Rafa não consegue marcar uma música como dominada pelo Luiz.
- Título, artista, tom, observações, promover, descartar, criar e excluir ficam liberados para qualquer integrante.
- As setlists são de todos: qualquer integrante cria, edita, reordena e exclui.

## Setlists

São listas de texto livre, sem ligação com o repertório, o pool ou os ensaios. Cada uma tem músicas e blocos ("Bloco 1", "Intervalo", "Bis"), todos com anotação opcional. A ordem muda arrastando ou pelos botões ↑ ↓, e **Copiar para WhatsApp** gera a lista numerada em texto. Cada setlist tem link próprio (`#setlists/<id>`).

**Comentários** podem ser feitos em um item (💬) ou na lista toda (**Comentar**), para a banda ou para um integrante. Os abertos aparecem na própria lista, com destaque para quem os recebeu, e podem ser marcados como resolvidos. Ao duplicar uma setlist, a cópia leva só os comentários em aberto. **Copiar para WhatsApp** não inclui comentários.

**Importar lista** aceita uma música por linha, no mesmo formato que o app copia. Número, artista e duração são opcionais, e o artista vem depois de um travessão (—):

```
1. Plush — Stone Temple Pilots (5:10)
2. Interstate Love Song - 2019 Remaster — Stone Temple Pilots (3:15)
*Bis*
3. Aluga-Se — Raul Seixas (2:38)
```

No Firestore, cada documento de `setlists` guarda `name`, `by`, `created` e `items`, um mapa `{ id: { type, text, artist, dur, note, order } }`. `dur` fica em segundos. Os comentários ficam em `comments`, um mapa `{ id: { item, text, by, to, at, done } }`, em que `item` vazio é a lista toda e `to` vazio é a banda toda. Por ser um mapa, duas pessoas podem mexer em itens diferentes ao mesmo tempo sem uma apagar o trabalho da outra.

## Rodar localmente

```bash
cp public/firebase-config.example.js public/firebase-config.js   # e preencha (fica fora do git)
firebase serve --only hosting   # http://localhost:5000
```

`localhost` já vem autorizado no Firebase Auth. Se for hospedar em outro lugar (GitHub Pages, Cloudflare Pages), inclua esse domínio em **Authentication › Settings › Authorized domains** e publique só as regras com `firebase deploy --only firestore:rules`.

## Custos

Com 4 pessoas, o uso fica muito abaixo da cota gratuita do Firestore (1 GiB armazenado, 50 mil leituras e 20 mil gravações por dia). O plano Spark não pede cartão, então não existe cobrança surpresa: se um dia a cota estourasse, o app só pararia até o dia seguinte.
