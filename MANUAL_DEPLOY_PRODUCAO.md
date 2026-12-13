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

---

## 2. Configurar Login e Credenciais de Administrador (com Segurança)

> **Princípio de segurança:** Nenhuma senha nem e-mail de administrador fica gravado no código-fonte do aplicativo. Tudo é gerenciado diretamente no Console do Firebase.

### Passo 2.1 — Ativar os provedores de login
1. Acesse: https://console.firebase.google.com/project/organizavaga/authentication/providers
2. Se for o primeiro acesso, clique em **Começar**.
3. Ative **Google** (para os moradores entrarem com 1 toque pelo celular) e informe um e-mail de suporte do projeto.
4. Ative **E-mail/senha** (para o login com senha do Administrador/Síndico).

### Passo 2.2 — Cadastrar o usuário administrador (com senha criptografada no Firebase)
1. Na aba **Users** (Usuários) em **Authentication**:
   https://console.firebase.google.com/project/organizavaga/authentication/users
2. Clique em **Adicionar usuário**.
3. Digite o **e-mail** do administrador e uma **senha forte** (mínimo 8 caracteres).
4. Para trocar a senha ou adicionar outro síndico no futuro, basta editar nessa mesma tela.

### Passo 2.3 — Liberar permissão de administrador no Firestore (`config/admins`)
Mesmo com usuário criado no Authentication, o Firestore só libera o Painel do Síndico para e-mails listados em `config/admins`:
1. Acesse o Firestore: https://console.firebase.google.com/project/organizavaga/firestore/databases/-default-/data
2. Clique em **Iniciar coleção**:
   - **ID da coleção:** `config`
   - **ID do documento:** `admins`
   - **Campo:** `emails` | **Tipo:** `array` | **Valor (índice 0):** o e-mail do administrador **em letras minúsculas** (ex.: `sindico@gmail.com`).
3. Clique em **Salvar**.
4. *(Para adicionar um segundo síndico ou trocar de administrador depois, basta editar esse array `emails` no Console do Firebase — sem mexer no código e sem precisar de novo deploy.)*

### Passo 2.4 — Personalizar o Nome do Condomínio
Você pode fazer isso de duas formas:
- **Pelo aplicativo:** faça login em https://organizavaga.web.app → **Acesso do Administrador / Síndico** → aba **Planilha & Ciclo Anual** → preencha **Nome do Condomínio** e clique em **Salvar nome**.
- **Pela Planilha Google:** preencha a linha `condominio;Nome do Prédio` no topo do CSV ou a célula `B2` da aba `Config` no Apps Script.

---

## 3. Configurar Integração Segura com a Planilha Google (Opção B — R$ 0)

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
| Login de admin diz *"não tem permissão em config/admins"* | Documento `config/admins` não existe ou e-mail está com letra maiúscula | Crie `config/admins` com array `emails` todo em minúsculas |
| Erro `auth/operation-not-allowed` no login | Provedor Google ou E-mail/Senha não foi ativado | Ative em Firebase Console → Authentication → Sign-in method |
| Erro ao carregar link do Google Sheets | Planilha está privada | Em Compartilhar, mude para *"Qualquer pessoa com o link pode ver"* (ou cole o CSV direto) |
| E-mails caindo no Spam | Primeiro envio via Gmail/Apps Script | Peça aos moradores no grupo para marcar o primeiro e-mail como *"Não é spam"* |
| Morador vinculou o apartamento errado | Digitou número incorreto no 1º acesso | No Painel do Síndico → **Moradores & Vínculos** → clique em **Liberar vínculo** |
