# OrganizaVaga — Condomínio Máximo Butantã

Aplicação **PWA em Node.js** (100% gratuita no plano Spark do Firebase, sem cartão de crédito) para organizar a troca anual de vagas presas de garagem (duplas, triplas, soltas, PcD e motos), sem prejudicar nenhum vizinho.

## O que o sistema faz
- **Motor v3 em Node.js (`src/motor/`):** considera frente e fundo das vagas, ciclos de troca, disponibilidade de horários, carros fora por rotina (trabalho/fim de semana), **vagas amigas** (ex.: 178 e 177), ausentes (carro imóvel), carga/descarga opcional e **verificador físico independente**.
- **PWA acessível para idosos (`src/componentes/`):** tela limpa, letra grande, alto contraste, uma pergunta por tela, botões grandes.
- **Painel do Síndico:** importação de planilha por link Google Sheets ou CSV com validação rigorosa antes de publicar, gestão de **ciclos anuais (12 meses)**, cálculo de prévia de mutirões, progresso por cadeia, pendências ordenadas por impacto, desfazer vínculos e histórico completo.
- **Google Apps Script (`apps-script/Code.gs`):** espelha o histórico na aba da Planilha Google e envia e-mails gratuitos de confirmação a cada 5 minutos (sem precisar do plano pago do Firebase).

---

## Como rodar e testar localmente

No terminal (PowerShell) dentro de `C:\Users\pedro\Documents\OrganizarVaga`:

```powershell
# 1. Instalar dependências (já feito)
npm install

# 2. Rodar os 14 testes automatizados do motor e validador
npm test

# 3. Rodar a simulação com os dados reais de 2026
npm run simular

# 4. Abrir o aplicativo no navegador (modo de teste local com dados reais de 2026)
npm run dev
```

---

## Como colocar no ar de graça no Firebase (sem cartão)

> Consulte os guias completos passo a passo:
> - **[MANUAL_DEPLOY_PRODUCAO.md](./MANUAL_DEPLOY_PRODUCAO.md)** — Firebase Hosting, Authentication, `config/admins` e links diretos do Console.
> - **[MANUAL_PLANILHA_GOOGLE.md](./MANUAL_PLANILHA_GOOGLE.md)** — Configuração completa da Planilha Google + Apps Script (sincronização automática a cada 5 min e e-mails gratuitos).

### 1. Criar projeto no Firebase
1. Acesse https://console.firebase.google.com e crie um projeto no plano gratuito (**Spark**).
2. Em **Authentication → Sign-in method**, ative os provedores **Google** (para moradores) e **E-mail/senha** (para o login com senha do administrador).
3. Em **Authentication → Users → Adicionar usuário**, cadastre o e-mail e a senha do administrador que você escolher (a senha fica protegida nos servidores do Firebase, nunca no código do app, e você pode trocar quando quiser).
4. Em **Firestore Database**, crie o banco em modo de produção (região `southamerica-east1` — São Paulo).
5. **Configurar a lista de administradores (editável de graça no console):**
   - No Firestore, clique em **Iniciar coleção**:
     - ID da coleção: `config`
     - ID do documento: `admins`
     - Campo: `emails` (tipo **array**) → adicione o e-mail do administrador (ex.: `seu-email@gmail.com`)
   - Sempre que quiser trocar ou adicionar síndicos no futuro, basta editar esse documento no Console do Firebase — sem mexer no código!

### 2. Conectar o PWA ao Firebase
1. No Console do Firebase, vá em **Configurações do Projeto → Seus aplicativos → Web** e copie as chaves.
2. Copie `.env.example` para `.env.local` e preencha as 6 variáveis `VITE_FIREBASE_*`.

### 3. Publicar o app e as regras de segurança
```powershell
npm install -g firebase-tools
firebase login
firebase use --add   # selecione seu projeto
npm run build
firebase deploy
```

### 4. Conectar a Planilha Google (Histórico + E-mails gratuitos)
1. Abra a sua Planilha Google → **Extensões → Apps Script**.
2. Cole o conteúdo de `apps-script/Code.gs` e salve.
3. Siga as instruções no topo de `apps-script/Code.gs` para configurar as 3 propriedades de script e clique no menu **OrganizaVaga → Ativar sincronização automática**.

