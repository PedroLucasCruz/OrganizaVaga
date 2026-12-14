# Manual Didático — Configuração e Uso da Planilha Google (OrganizaVaga)

Este manual explica, passo a passo e em linguagem simples, como conectar uma **Planilha Google (Google Sheets)** ao **OrganizaVaga em produção** (`https://organizavaga.web.app`), mantendo tudo **100% online na nuvem e gratuito (R\$ 0, sem cartão de crédito)**.

---

## 1. Como funciona na prática

O sistema conversa com a Planilha Google em **duas vias**:

1. **Planilha → Aplicativo (1 vez por ano, na abertura do ciclo):**
   - O síndico informa a lista oficial de apartamentos e vagas sorteadas no Painel do Síndico (pelo link da Planilha Google ou colando CSV).
   - Enquanto essa lista não é importada, a tela do morador fica em *"Sistema em preparação"* para evitar confusão. Assim que o ciclo é importado, o app libera automaticamente para todos os moradores.
2. **Aplicativo → Planilha (automático a cada 5 minutos, via Google Apps Script):**
   - Um script gratuito rodando dentro da própria Planilha Google (`apps-script/Code.gs`) consulta o Firebase de 5 em 5 minutos e mantém **4 abas atualizadas automaticamente**:
     - **`Situacao`:** lista ao vivo de todos os apartamentos (vaga atual, vaga destino, status, vagas amigas, porte do veículo, placa, data de volta, e-mail vinculado e telefone);
     - **`Mapa`:** desenho das vagas montado no Editor Drag-and-Drop (andares, frente → fundo e porte da vaga);
     - **`Historico`:** registro de cada ação feita no aplicativo (quem mudou, o quê e quando — nunca apaga linhas antigas);
     - **`Config`:** nome do condomínio (célula `B2`).
   - O mesmo script também envia os **e-mails gratuitos de confirmação dos mutirões** pela sua conta Gmail (~100 e-mails/dia gratuitos).

> **Posso conectar uma planilha vazia?** Sim! Funciona tanto em uma planilha totalmente vazia quanto em uma planilha onde você já importou os dados iniciais — o script cria as 4 abas automaticamente.

---

## 2. Passo 1 — Criar a Planilha Google

1. Acesse **https://sheets.new** (cria uma nova Planilha Google na sua conta).
2. No canto superior esquerdo, dê um nome claro, por exemplo: **`OrganizaVaga - Dados`**.
3. *(Opcional — se quiser já subir um arquivo CSV pronto com os apartamentos para não digitar 210 linhas na mão):*
   - Clique em **Arquivo → Importar → Fazer upload → Procurar**;
   - Selecione o arquivo CSV (ex.: `dados/ciclo_2026_google_sheets.csv`) e clique em **Importar dados**.
   - Depois de importar, os dados já ficam salvos online no Google Drive — nada depende do seu computador.

### Colunas aceitas na importação para o App
- **Linha opcional no topo (personaliza o nome do prédio):** `condominio;Nome do Condomínio`
- **Cabeçalho completo:** `unidade;vaga_atual;vaga_destino;telefone;concluido;vaga_amiga;placa`
- **Nos anos seguintes (modo rápido de 2 colunas):** você pode colar apenas `unidade;vaga` (o resultado do novo sorteio), e o aplicativo aproveita automaticamente a posição atual do ciclo anterior como `vaga_atual`.

---

## 3. Passo 2 — Gerar a Chave de Acesso no Firebase (Conta de Serviço)

Para que a Planilha Google tenha permissão segura de ler o banco de dados do Firebase:

1. Abra o link direto de Contas de Serviço do projeto:
   https://console.firebase.google.com/project/organizavaga/settings/serviceaccounts/adminsdk
2. Clique em **Gerar nova chave privada** → **Gerar chave**.
3. Um arquivo `.json` será baixado na sua pasta **Downloads** (ex.: `organizavaga-firebase-adminsdk-xxxx.json`).
4. Clique com o botão direito nesse arquivo `.json` → **Abrir com → Bloco de Notas**.

A estrutura dentro do arquivo é assim:
```json
{
  "type": "service_account",
  "project_id": "organizavaga",
  "private_key_id": "...",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "client_email": "firebase-adminsdk-xxxx@organizavaga.iam.gserviceaccount.com",
  "client_id": "..."
}
```

> **Segurança:** nunca compartilhe esse arquivo `.json`, nunca cole o conteúdo dele em chats públicos e **nunca** envie esse arquivo para o GitHub. Vamos copiar apenas **`client_email`** e **`private_key`** para dentro do servidor privado do Google Apps Script no Passo 4.

---

## 4. Passo 3 — Colar o Script na Planilha Google

1. Com a sua Planilha Google aberta, clique no menu do topo em **Extensões → Apps Script**.
2. Abrirá uma nova aba com um código de exemplo (`function myFunction() {}`). **Apague tudo** que estiver lá.
3. Abra o arquivo **`apps-script/Code.gs`** do projeto OrganizaVaga, copie **todo** o conteúdo (`Ctrl+A` → `Ctrl+C`) e cole no editor do Apps Script (`Ctrl+V`).
4. Aperte **`Ctrl+S`** (ou clique no ícone de disquete) para salvar.

---

## 5. Passo 4 — Configurar as 3 Propriedades de Script (Credenciais Seguras)

Ainda na aba do **Apps Script**:

1. No menu lateral esquerdo, clique no ícone de **engrenagem ⚙️ (Configurações do projeto)**.
2. Role até o final da página, em **Propriedades do script**, e clique em **Adicionar propriedade do script**.
3. Crie exatamente estas **3 linhas** (sempre **sem as aspas `"`** do começo e do fim):

| Propriedade (lado esquerdo) | O que colar em Valor (lado direito) |
|---|---|
| `FIREBASE_PROJECT_ID` | `organizavaga` |
| `SERVICE_ACCOUNT_EMAIL` | O texto que está dentro de **`"client_email"`** no `.json` (termina com `@organizavaga.iam.gserviceaccount.com`) |
| `SERVICE_ACCOUNT_PRIVATE_KEY` | O texto inteiro que está dentro de **`"private_key"`** no `.json` (começa em `-----BEGIN PRIVATE KEY-----` até `-----END PRIVATE KEY-----\n`). **Atenção:** é `private_key`, **não** `private_key_id`! |

4. Clique no botão azul **Salvar propriedades do script**.

---

## 6. Passo 5 — Ativar a Sincronização Automática (a cada 5 minutos)

1. Volte para a aba da sua **Planilha Google** e aperte **`F5`** para recarregar.
2. Aguarde cerca de 5 segundos: aparecerá um novo menu no topo chamado **OrganizaVaga** (ao lado de *Ajuda*).
3. Clique em **OrganizaVaga → Ativar sincronização automática (a cada 5 min)**.
4. Na primeira vez, o Google pedirá autorização (*"Autorização necessária"*):
   - Clique em **OK**;
   - Escolha a sua conta Google;
   - Se aparecer *"O Google não verificou este app"*, clique em **Avançado** (no canto inferior esquerdo) → **Acessar ... (não seguro)** *(é o seu próprio script privado)* → **Permitir**.
5. Para testar na hora sem esperar os 5 minutos, clique em:
   - **OrganizaVaga → Sincronizar Situação dos Moradores (aba Situacao)**
   - **OrganizaVaga → Sincronizar Histórico agora**
6. Confira na barra inferior da planilha se as abas **`Situacao`** e **`Historico`** apareceram preenchidas!

---

## 7. Passo 6 — Carregar o Ciclo no Painel do Síndico (Liberar o App para Moradores)

Para que o aplicativo em **https://organizavaga.web.app** carregue os apartamentos de um novo ciclo anual, existem **2 formas sem perda de dados** (que preservam vagas com letras como `MT-1` e `PCD-TE`):

1. **Forma recomendada (1 clique, funciona com a planilha 100% privada):**
   - Abra a aba da Planilha Google que tem as colunas `unidade`, `vaga_atual`, `vaga_destino`.
   - Clique no menu **OrganizaVaga → Enviar aba atual para o App (Importar Ciclo)**.
   - Digite o ano (ex.: `2026`) e clique em **OK**.
   - Pronto! O app recebe os 210 apartamentos direto no Firestore e já acende o **semáforo verde 🟢** no Painel do Síndico.
2. **Ou pelo link "Publicar na Web (CSV)":**
   - Na planilha, clique em **Arquivo → Compartilhar → Publicar na Web**.
   - Escolha a aba certa e mude o formato de *Página da Web* para **Valores separados por vírgula (.csv)** → clique em **Publicar** e copie o link gerado (`/pub?output=csv`).
   - Em **https://organizavaga.web.app** → **Acesso do Administrador / Síndico** → aba **Planilha & Ciclo Anual**: cole esse link → **Carregar pelo link** → **Validar planilha** → **Importar e ativar ciclo**.
   - *(Atenção: não use o link normal `/edit` da barra de endereços quando houver vagas com letras como `MT-1` ou `PCD-TE`, pois o Google apaga células de texto em colunas numéricas via `gviz`.)*

---

## 8. Solução Rápida de Problemas Comuns

| Problema | Causa provável | Como resolver |
|---|---|---|
| O menu **OrganizaVaga** não apareceu na planilha | Página não recarregada ou script não salvo | Salve (`Ctrl+S`) no Apps Script, volte na planilha, aperte `F5` e aguarde 5 segundos |
| Erro de chave inválida ao sincronizar | Copiou `private_key_id` em vez de `private_key`, ou deixou aspas `"` | Abra *Configurações do projeto → Propriedades do script* e cole exatamente o valor de `private_key` sem aspas externas |
| Aba `Situacao` não apareceu ainda | Nenhum ciclo foi importado no Painel do Síndico ainda | Faça o Passo 6 (importar o ciclo em `https://organizavaga.web.app`) e rode **Sincronizar Situação** novamente |
| E-mails pararam de sair no mesmo dia | Atingiu a cota gratuita do Gmail (~100/dia) | O script pausa automaticamente com margem de segurança e retoma o envio dos pendentes no dia seguinte |
| Morador vê *"Sistema em preparação"* | Planilha do ciclo ainda não foi importada pelo síndico | Importe a planilha no Painel do Síndico (Passo 6) |

