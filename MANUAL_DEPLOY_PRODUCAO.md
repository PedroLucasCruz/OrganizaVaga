# Manual Didático de Deploy e Operação em Produção — OrganizaVaga

Este manual documenta, passo a passo, como o **OrganizaVaga** está publicado no **Firebase** (projeto `organizavaga`, plano gratuito **Spark**, sem cartão de crédito), como configurar credenciais de administrador e da Planilha Google com segurança, e como manter/atualizar o sistema no dia a dia.

---

## 1. Status Atual da Publicação

| Componente | Status | Onde fica |
|---|---|---|
| Código-fonte (Node.js + PWA) | Publicado no GitHub | https://github.com/PedroLucasCruz/OrganizaVaga |
| Hospedagem Web (PWA) | **No ar** | https://organizavaga.web.app |
| Banco de Dados (Firestore) | **Criado e ativo** | Projeto `organizavaga` (`(default)`) |
| Regras de Segurança (`firestore.rules`) | **Publicadas** | Protege vínculos, vagas e histórico append-only |
| Índices (`firestore.indexes.json`) | **Publicados** | Otimiza consultas de histórico por ciclo |
| Vínculo local do projeto | **Configurado** | `.firebaserc` (`default: organizavaga`) e `.env.local` (fora do Git) |

### Atalhos Diretos do Console Firebase (`organizavaga`)
| O que você quer fazer | Link direto |
|---|---|
| Abrir o aplicativo no ar (produção) | https://organizavaga.web.app |
| Visão geral do projeto no Firebase | https://console.firebase.google.com/project/organizavaga/overview |
| Ativar / editar métodos de login (Google e E-mail/senha) | https://console.firebase.google.com/project/organizavaga/authentication/providers |
| Criar usuário admin ou redefinir senha | https://console.firebase.google.com/project/organizavaga/authentication/users |
| Abrir o banco Firestore (coleções e dados) | https://console.firebase.google.com/project/organizavaga/firestore/databases/-default-/data |
| Editar lista de administradores (`config/admins`) | https://console.firebase.google.com/project/organizavaga/firestore/databases/-default-/data/~2Fconfig~2Fadmins |
| Consultar Regras de Segurança do Firestore | https://console.firebase.google.com/project/organizavaga/firestore/databases/-default-/rules |
| Gerar chave de Conta de Serviço (para a Planilha Google) | https://console.firebase.google.com/project/organizavaga/settings/serviceaccounts/adminsdk |
| Ver domínios e histórico de publicações (Hosting) | https://console.firebase.google.com/project/organizavaga/hosting/sites |
| Configurações gerais e chaves Web SDK | https://console.firebase.google.com/project/organizavaga/settings/general |

---

## 2. Configurar Login e Credenciais de Administrador (Guia Passo a Passo)

> **Princípio de segurança:** Nenhuma senha nem e-mail de administrador fica gravado no código-fonte do aplicativo. Tudo é gerenciado diretamente no Console do Firebase — você pode trocar a senha ou mudar de síndico em 30 segundos, sem mexer no código e sem precisar publicar de novo.

### Entendendo em 10 segundos: Identidade vs. Permissão
O Firebase separa o acesso em **2 lugares** por segurança:
1. **Authentication (Usuários):** prova **quem a pessoa é** (que sabe a senha ou entrou com a conta Google). Todos os 210 moradores também aparecem aqui quando fazem login.
2. **Firestore (`config/admins`):** é a **lista VIP de quem é Administrador/Síndico**. Sem estar nessa lista, o servidor trata a pessoa como morador comum e bloqueia qualquer ação administrativa (importar planilha, publicar mutirões, liberar vínculos).

---

### Passo 2.1 — Ativar os 2 métodos de login (Authentication)
Ambos os provedores devem ficar ativos, pois cada um atende um perfil:
- **Google:** usado pelos **moradores** (1 toque no celular, sem precisar decorar senha — ideal para idosos).
- **E-mail/senha:** usado pelo **Administrador / Síndico** (sempre exige e-mail + senha).

**Como ativar na tela do Firebase:**
1. Acesse: https://console.firebase.google.com/project/organizavaga/authentication/providers
2. Se for o primeiro acesso, clique em **Começar**.
3. **Ativar o Google:**
   - Clique em **Google** e ligue a chave **Ativar**.
   - **Nome público do projeto:** digite `OrganizaVaga` (ou mantenha o padrão).
   - **E-mail de suporte do projeto:** selecione seu e-mail na lista.
   - **Importante — o que IGNORAR nessa tela:** ignore o aviso de *Android / impressão digital SHA-1* (nosso app é Web/PWA, não Android nativo) e **não mexa** nos campos opcionais abaixo (*Adicionar IDs de cliente* e *Configuração do SDK da Web* — o Firebase preenche sozinho).
   - Clique em **Salvar** e confira que o Google ficou com status verde **ativado**.
4. **Ativar E-mail/senha:**
   - Clique em **Adicionar novo fornecedor** → **E-mail/senha**.
   - **Ligue apenas o primeiro botão** (`E-mail/senha`).
   - **Deixe DESLIGADO o segundo botão** (`Link do e-mail (login sem senha)`), pois o administrador deve sempre entrar com senha.
   - Clique em **Salvar**.

---

### Passo 2.2 — Criar o usuário e a senha do Administrador
1. Na aba **Usuários (Users)** de Authentication:
   https://console.firebase.google.com/project/organizavaga/authentication/users
2. Clique em **Adicionar usuário**.
3. Digite o **e-mail** que será usado como administrador e defina uma **senha forte** (mínimo 8 caracteres).
4. Clique em **Adicionar usuário**.

> **Como trocar a senha no futuro:** volte nessa mesma tela (**Authentication → Usuários**), clique nos 3 pontinhos (`⋮`) ao lado do usuário → **Redefinir senha** (ou exclua o usuário antigo e crie outro).

---

### Passo 2.3 — Dar permissão de Administrador no Firestore (`config/admins`)
1. Acesse o banco de dados: https://console.firebase.google.com/project/organizavaga/firestore/databases/-default-/data
   - *(Dica: no canto superior direito, certifique-se de estar no modo **Visualização do painel**, e não em "Criador de consultas".)*
2. À esquerda, logo abaixo de `(default)`, clique no botão azul **`+ Iniciar coleção`**.
3. **Tela 1 — Fornecer um código à coleção:**
   - Em **Código da coleção**, digite exatamente: `config`
   - Clique em **Avançar**.
4. **Tela 2 — Adicionar o primeiro documento:**
   - **ID do documento:** digite exatamente `admins` (**não** clique em *ID automático*!).
   - **Campo:** digite exatamente **`emails`** (**no plural, com `s` no final** — atenção: `email` no singular não funciona!).
   - **Tipo:** clique em `string` e mude para **`array`**.
   - Vai aparecer um subcampo **`0`** (tipo `string`): digite ali o **mesmo e-mail do Passo 2.2**, tudo em **letras minúsculas** e sem espaços extras no começo ou no fim (ex.: `sindico@gmail.com`).
5. Clique em **Salvar**.

> **Como adicionar um subsíndico ou trocar de administrador depois:** volte em **Firestore → `config` → `admins`**, edite o array `emails` (adicione o novo e-mail no índice `1` ou troque o índice `0`) e clique em **Atualizar**. A permissão vale imediatamente!

> **Nota técnica (regras de segurança):** usuários criados manualmente via *E-mail/senha* no Console nascem com `email_verified = false`. Por isso, `firestore.rules` valida `request.auth != null && request.auth.token.email != null` para permitir a leitura de `config/admins` e o acesso do administrador.

---

### Passo 2.4 — Como entrar como Administrador no aplicativo
1. Acesse **https://organizavaga.web.app**.
2. Logo abaixo do botão do Google, clique em **"Acesso do Administrador / Síndico"**.
3. Digite o **e-mail** e a **senha** criados no Passo 2.2 e clique em **Entrar como Administrador**.
4. O aplicativo abrirá direto no **Painel do Síndico**.

### Passo 2.5 — Personalizar o Nome do Condomínio
Você pode fazer isso de duas formas:
- **Pelo aplicativo:** no **Painel do Síndico** → aba **Planilha & Ciclo Anual** → preencha **Nome do Condomínio** e clique em **Salvar nome**.
- **Pela Planilha Google:** preencha a linha `condominio;Nome do Prédio` no topo do CSV ou a célula `B2` da aba `Config` no Apps Script.

---

## 3. Configurar Integração Segura com a Planilha Google (Opção B — R$ 0)

> **Guia completo e ilustrado:** consulte **[MANUAL_PLANILHA_GOOGLE.md](./MANUAL_PLANILHA_GOOGLE.md)** para o passo a passo detalhado da Planilha Google, estrutura do `.json`, Propriedades de Script e solução de problemas.

Para atualizar a planilha em tempo real (espelho do histórico + nome do condomínio + envio gratuito de e-mails de confirmação) **sem precisar do plano pago Blaze nem cartão de crédito**, usamos o **Google Apps Script** com uma **Conta de Serviço** do Firebase.

> **Segurança das credenciais:** A chave privada da conta de serviço **nunca** vai para o código do PWA nem para o GitHub. Ela fica salva apenas nas **Propriedades de Script** (armazenamento privado do servidor do Google).

### Passo 3.1 — Gerar a chave da Conta de Serviço no Firebase
1. Acesse: https://console.firebase.google.com/project/organizavaga/settings/serviceaccounts/adminsdk
2. Clique em **Gerar nova chave privada** → **Gerar chave**.
3. Um arquivo `.json` será baixado no seu computador. **Guarde-o em local seguro e nunca envie para o GitHub.**
4. Abra o `.json` no Bloco de Notas e localize dois campos:
   - `client_email` (ex.: `firebase-adminsdk-xxxx@organizavaga.iam.gserviceaccount.com`)
   - `private_key` (começa com `-----BEGIN PRIVATE KEY-----\n...` e termina com `...\n-----END PRIVATE KEY-----\n`)

### Passo 3.2 — Instalar o script na sua Planilha Google
1. Crie uma Planilha Google nova (ou abra a planilha do condomínio).
   - *Dica:* você pode importar o arquivo `dados/ciclo_2026_google_sheets.csv` (em **Arquivo → Importar**) para já ter as 210 unidades de 2026 prontas na planilha.
2. No menu da planilha, clique em **Extensões → Apps Script**.
3. Apague o código inicial e cole todo o conteúdo do arquivo `apps-script/Code.gs` deste projeto.
4. Clique em **Salvar** (ícone de disquete).

### Passo 3.3 — Salvar as variáveis de ambiente seguras no Apps Script
1. No menu lateral esquerdo do Apps Script, clique em **Configurações do projeto** (ícone de engrenagem).
2. Role até **Propriedades de script** → **Adicionar propriedade de script** e cadastre exatamente estas 3 chaves:
   - `FIREBASE_PROJECT_ID` → `organizavaga`
   - `SERVICE_ACCOUNT_EMAIL` → cole o valor de `client_email` do `.json`
   - `SERVICE_ACCOUNT_PRIVATE_KEY` → cole o valor de `private_key` do `.json` (sem as aspas externas)
3. Clique em **Salvar propriedades de script**.

### Passo 3.4 — Ativar a sincronização automática (a cada 5 minutos)
1. Volte para a aba da sua Planilha Google e recarregue a página (`F5`).
2. Aparecerá um novo menu no topo: **OrganizaVaga**.
3. Clique em **OrganizaVaga → Ativar sincronização automática (a cada 5 min)** e autorize o script na sua conta Google.
4. A partir daí, a cada 5 minutos o script:
   - Sincroniza a aba **`Config`** (Nome do Condomínio);
   - Copia todos os novos eventos do Firestore para a aba **`Historico`** (sem nunca apagar linhas antigas);
   - Dispara os e-mails de confirmação pendentes na fila `outbox` (respeitando automaticamente a cota gratuita do Gmail de ~100/dia).

---

## 4. Como Importar o Primeiro Ciclo (2026) em Produção

1. Acesse https://organizavaga.web.app.
2. Clique em **Acesso do Administrador / Síndico** e entre com o e-mail e senha criados no Passo 2.
3. Vá na aba **Planilha & Ciclo Anual**:
   - **Opção A (via link da Planilha Google):** na sua planilha, clique em *Compartilhar → Qualquer pessoa com o link pode ver*, copie o link e cole no campo **Link da Planilha Google** → **Carregar pelo link**.
   - **Opção B (via CSV):** abra `dados/ciclo_2026_google_sheets.csv`, copie o conteúdo e cole na caixa CSV.
4. Clique em **Validar planilha** (confira se deu *0 erros*).
5. Clique em **Importar e ativar ciclo 2026**.
6. Pronto! Agora compartilhe o link `https://organizavaga.web.app` no grupo do condomínio para os moradores entrarem com o Google, vincularem seus apartamentos (e vagas amigas) e informarem a disponibilidade.

---

## 5. Como Atualizar o Aplicativo no Futuro (Fluxo de Deploy)

Sempre que fizer alguma alteração no código em `C:\Users\pedro\Documents\OrganizarVaga`, rode no PowerShell:

```powershell
cd C:\Users\pedro\Documents\OrganizarVaga

# 1. Rodar os 14 testes automatizados do motor e validador
npm test

# 2. Compilar a versão de produção
npm run build

# 3. Publicar no Firebase Hosting (e regras se mudou firestore.rules)
firebase deploy --only hosting,firestore --project organizavaga
```

Se também quiser salvar a atualização no GitHub:
```powershell
git add .
git commit -m "descricao clara da melhoria"
git push origin main
```

---

## 6. Como Replicar para Outro Condomínio (Venda / White-Label)

1. Crie um novo projeto no Firebase (ex.: `organizavaga-jardimeuropa`).
2. Atualize `.firebaserc` e `.env.local` com o novo projeto (`firebase apps:create WEB` + `firebase apps:sdkconfig`).
3. Ajuste o mapa físico das vagas do novo prédio em `src/motor/garagem.js` (frente → fundo).
4. Rode `npm run build` e `firebase deploy --only hosting,firestore`.
5. No painel do novo prédio, importe a planilha já com `condominio;Nome do Novo Condomínio` no topo — todo o app (tela de login, cabeçalho, aba do navegador e e-mails) assume automaticamente a identidade do novo cliente.

---

## 7. Solução Rápida de Problemas Comuns

| Sintoma | Causa provável | Como resolver |
|---|---|---|
| Login de admin diz *"não tem permissão em config/admins"* | Campo escrito `email` (no singular) em vez de `emails`, ID do documento diferente de `admins`, tipo `string` em vez de `array`, ou espaço extra no e-mail | Abra Firestore → `config` → `admins` (em *Visualização do painel*) e garanta o campo **`emails`** (array) com o e-mail em minúsculas e sem espaços |
| Erro `auth/operation-not-allowed` no login | Provedor Google ou E-mail/Senha não foi ativado | Ative em Firebase Console → Authentication → Sign-in method |
| Erro ao carregar link do Google Sheets | Planilha está privada | Em Compartilhar, mude para *"Qualquer pessoa com o link pode ver"* (ou cole o CSV direto) |
| E-mails caindo no Spam | Primeiro envio via Gmail/Apps Script | Peça aos moradores no grupo para marcar o primeiro e-mail como *"Não é spam"* |
| Morador vinculou o apartamento errado | Digitou número incorreto no 1º acesso | No Painel do Síndico → **Moradores & Vínculos** → clique em **Liberar vínculo** |

