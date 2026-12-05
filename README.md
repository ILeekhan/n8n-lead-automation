<div align="center">

# 🔻 Funil: captação e gestão de leads com n8n

*Os leads chegam por um webhook do n8n, são validados e seguem pelo funil de vendas até virar clientes. Inclui login seguro, perfis com foto e um painel com modo dia e modo noite.*

![Status](https://img.shields.io/badge/Status-v2.0-brightgreen?style=for-the-badge)
![Testes](https://img.shields.io/badge/Testes-36%20passando-success?style=for-the-badge)
![Dependências](https://img.shields.io/badge/Depend%C3%AAncias-0-blue?style=for-the-badge)
![LGPD](https://img.shields.io/badge/LGPD-consentimento%20e%20exclus%C3%A3o-6a4ce2?style=for-the-badge)

![n8n](https://img.shields.io/badge/n8n-EA3323?style=for-the-badge&logo=n8n&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js%2022-339933?style=for-the-badge&logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)

</div>

---

## 📸 Como ficou

| Modo dia | Modo noite |
| :---: | :---: |
| ![Painel no modo dia](docs/screenshots/04-painel-dia.png) | ![Painel no modo noite](docs/screenshots/05-painel-noite.png) |
| ![Login no modo dia](docs/screenshots/01-login-dia.png) | ![Login no modo noite](docs/screenshots/02-login-noite.png) |
| ![Lista de leads](docs/screenshots/06-leads-dia.png) | ![Detalhe do lead](docs/screenshots/07-detalhe-lead-noite.png) |
| ![Perfil com foto](docs/screenshots/08-perfil-dia.png) | ![Equipe e auditoria](docs/screenshots/09-admin-noite.png) |

<details>
<summary><b>Cadastro e celular</b></summary>

| Cadastro (CPF, telefone, foto e força da senha) | Celular | Menu no celular |
| :---: | :---: | :---: |
| ![Cadastro](docs/screenshots/03-cadastro-dia.png) | ![Celular](docs/screenshots/10-mobile-noite.png) | ![Menu no celular](docs/screenshots/11-mobile-menu-noite.png) |

</details>

---

## 🔄 Como funciona

```
Formulário / site / outro sistema
            │  POST + token
            ▼
   ┌──────────────────── n8n ────────────────────┐
   │ Webhook (autenticação por cabeçalho)        │
   │   → Validar e normalizar (CPF, telefone,    │
   │     e-mail, consentimento LGPD, anti-robô)  │
   │   → Dados válidos?                          │
   │       ├─ não → responde 422 com os erros    │
   │       └─ sim → envia para a API (X-API-Key) │
   └─────────────────────────────────────────────┘
            │
            ▼
   API Funil (Node.js + SQLite)
     • revalida tudo (nunca confia no cliente)
     • bloqueia duplicados (e-mail / CPF)
     • calcula o score (0–100)
     • coloca o lead na fila da equipe
            │
            ▼
   Painel web: funil, gráficos, leads, perfis e auditoria
```

---

## ✨ Funcionalidades

### Contas e perfil
- **Cadastro** com nome completo, e-mail, telefone (com DDD validado), **CPF** (com dígitos verificadores) e **foto de perfil** opcional.
- **Login/logout** com sessão em cookie `HttpOnly` + `SameSite=Strict`.
- **Perfil**: editar nome e telefone, trocar ou remover a foto, alterar a senha e **excluir a conta** (direito de eliminação da LGPD).
- Medidor de força da senha e máscaras de CPF e telefone em tempo real.

### Regras de negócio do funil
| Regra | Detalhe |
| :--- | :--- |
| Etapas | `novo → contatado → qualificado → convertido`; qualquer etapa aberta pode ir para `perdido` |
| Sem atalhos | não é possível pular etapas; **convertido é final** |
| Perda | marcar como perdido **exige motivo**; um lead perdido pode ser reaberto |
| Conversão | só converte com **CPF válido** informado |
| Duplicidade | e-mail e CPF são únicos entre os leads |
| LGPD | nenhum lead é salvo sem **consentimento explícito** |
| Score | 0–100: e-mail corporativo, celular, CPF, empresa e origem (indicação vale mais) |
| Fila | leads do n8n entram sem responsável; quem trabalha o lead primeiro **assume** |
| Visibilidade | vendedor vê os próprios leads e a fila; administrador vê tudo |
| Permissões | só administrador exclui leads, reatribui responsáveis e gerencia a equipe |
| Histórico | cada mudança de etapa fica registrada com autor e data |

### Painel
- Faixa do funil com a contagem por etapa, taxa de conversão, score médio e variação semanal.
- Gráfico de entrada de leads (14 dias) com tooltip, e barras por origem.
- Lista com busca, filtros, ordenação, paginação e **exportação CSV**.
- **Modo dia e modo noite** com transição suave: segue o sistema na primeira visita e guarda sua escolha.
- Responsivo (celular, tablet e desktop), navegável por teclado e com `prefers-reduced-motion` respeitado.

---

## 🛡️ Segurança da informação

| Ameaça | Proteção aplicada |
| :--- | :--- |
| Vazamento de senhas | hash **scrypt** (N=2¹⁵) com salt aleatório; senhas nunca vão para logs ou respostas |
| Força bruta | **bloqueio da conta** por 15 min após 5 erros + limite de tentativas por IP |
| Enumeração de usuários | mesma mensagem e mesmo tempo de resposta para e-mail inexistente ou senha errada; cadastro duplicado tem mensagem genérica |
| Sequestro de sessão | token aleatório de 256 bits, guardado **só como hash**; expira por inatividade (2 h) e no máximo em 12 h; renovado no login e na troca de senha |
| CSRF | `SameSite=Strict` + **token CSRF** por sessão + verificação do cabeçalho `Origin` + exigência de `application/json` |
| XSS | **CSP rígida** (`script-src 'self'`, sem inline) e frontend que só usa `textContent` (nenhum `innerHTML`) |
| SQL injection | 100% consultas parametrizadas; ordenação por lista fixa; curingas do `LIKE` escapados |
| IDOR | leads de outro vendedor respondem **404**; dono e perfil são checados no servidor |
| Escalada de privilégio | cadastro público sempre cria "vendedor"; administrador não pode rebaixar a si mesmo; último admin não pode excluir a conta |
| Upload malicioso | só PNG/JPEG, confere os **bytes reais** do arquivo (não o MIME declarado), limite de 2 MB e 4096 px, e **remove metadados EXIF/GPS** |
| CSV injection | células que começam com `= + - @` são neutralizadas na exportação |
| Prototype pollution / payloads grandes | corpo JSON limitado (64 KB, 3 MB para fotos) e chaves `__proto__` recusadas |
| Path traversal | arquivos estáticos carregados em memória na inicialização; a URL nunca vira caminho de disco |
| Integração n8n | `X-API-Key` comparada em tempo constante, limite por minuto, robôs barrados por honeypot |
| Clickjacking e afins | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP e HSTS em produção |
| Rastreabilidade | **log de auditoria** de logins, falhas, bloqueios, alterações e exportações |
| Cadeia de suprimentos | **zero dependências** em produção: só módulos nativos do Node.js (`http`, `crypto`, `sqlite`) |
| LGPD | consentimento obrigatório, CPF mascarado nas listagens (`***.982.247-**`) e exclusão da conta |

---

## 🚀 Como rodar

Requisito: **Node.js 22.13 ou mais recente** (usa o SQLite nativo do Node).

```bash
git clone https://github.com/ileekhan/n8n-lead-automation.git
```

```bash
cd n8n-lead-automation
```

Crie o arquivo de configuração e gere uma chave para o n8n:

```bash
cp .env.example .env
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Cole a chave em `WEBHOOK_API_KEY` no `.env`, carregue as variáveis e inicie:

```bash
set -a && . ./.env && set +a && npm start
```

Acesse `http://localhost:3000`, crie sua conta e, para ter um administrador, promova-a pelo terminal:

```bash
npm run create-admin -- --email seu@email.com
```

> Para criar um administrador novo direto pelo terminal, informe também `--nome`, `--telefone` e `--cpf`; a senha é pedida sem aparecer na tela.

### Dados de demonstração

```bash
DB_PATH=./data/demo.db npm run seed
```

Logins criados (senha `Demo#Funil2026`): `larissa@funil.demo` (admin), `rodrigo@funil.demo` e `camila@funil.demo`.

---

## 🔌 Configurando o n8n

1. Importe `n8n/workflow.json` no n8n.
2. Defina as variáveis de ambiente do n8n:
   - `FUNIL_API_URL`: endereço da API (ex.: `http://localhost:3000`)
   - `FUNIL_API_KEY`: a mesma chave de `WEBHOOK_API_KEY`
   - `FUNIL_ALLOWED_ORIGINS` (opcional): domínios do seu formulário
3. No nó **Webhook**, crie uma credencial *Header Auth* (ex.: cabeçalho `X-Form-Token`) e use o mesmo valor no formulário.
4. Ative o workflow.

Teste (PowerShell):

```powershell
Invoke-RestMethod -Uri "http://localhost:5678/webhook/cadastro-lead" `
  -Method POST -ContentType "application/json" `
  -Headers @{ "X-Form-Token" = "SEU_TOKEN" } `
  -Body '{"nome":"Ana Souza","email":"ana@empresa.com.br","telefone":"(11) 98765-4321","cpf":"529.982.247-25","consentimento":true,"origem":"site"}'
```

Resposta esperada:

```json
{ "sucesso": true, "id": "8bb7e657-…", "status": "novo", "score": 85, "mensagem": "Lead cadastrado com sucesso" }
```

Se algum campo vier errado, o n8n responde `422` com a lista de erros, sem chegar a chamar a API.

> O código do nó de validação fica em `n8n/validate-lead.js`. Depois de alterá-lo, rode `node scripts/build-workflow.js` para atualizar o `workflow.json`.

---

## 📡 API

| Método | Rota | Acesso |
| :---: | :--- | :--- |
| `POST` | `/api/auth/register` | público |
| `POST` | `/api/auth/login` | público |
| `POST` | `/api/auth/logout` | sessão |
| `GET` | `/api/auth/session` · `/api/auth/me` | público · sessão |
| `PATCH` | `/api/me` | sessão (nome, telefone) |
| `PUT` `DELETE` | `/api/me/photo` | sessão |
| `PUT` | `/api/me/password` | sessão |
| `DELETE` | `/api/me` | sessão (exige a senha) |
| `GET` `POST` | `/api/leads` | sessão |
| `GET` `PATCH` | `/api/leads/:id` | sessão (dono, fila ou admin) |
| `DELETE` | `/api/leads/:id` | admin |
| `GET` | `/api/leads/export.csv` | sessão |
| `GET` | `/api/dashboard/stats` | sessão |
| `GET` `PATCH` | `/api/admin/users[/:id]` | admin |
| `GET` | `/api/admin/audit` | admin |
| `POST` | `/api/webhook/leads` | `X-API-Key` (n8n) |

Requisições que alteram dados exigem o cabeçalho `X-CSRF-Token`, devolvido no login e em `/api/auth/session`.

---

## 🧪 Testes

```bash
npm test
```

São **36 testes automatizados** (unitários e de integração, com o test runner nativo do Node): validações de CPF, telefone, e-mail e senha; upload de foto e remoção de metadados; cadastro, login, bloqueio e rate limit; CSRF, Origin e cookies forjados; IDOR entre vendedores; máquina de estados do funil; SQL injection e CSV injection; webhook; cabeçalhos de segurança; e o nó de validação do n8n executado de ponta a ponta contra a API.

As capturas de tela também funcionam como teste de navegador: o script falha se houver qualquer erro no console, se o tooltip do gráfico não aparecer ou se o tema não alternar.

```bash
npm run screenshots
```

---

## 📁 Estrutura

```
├── src/
│   ├── app.js            # servidor HTTP, sessões, CSRF, cabeçalhos, erros
│   ├── security.js       # scrypt, tokens, rate limit, CSP, CSV seguro
│   ├── validators.js     # CPF, telefone, e-mail, senha, foto, regras do funil, score
│   ├── db.js             # esquema SQLite
│   └── routes/           # auth, perfil, leads/painel/webhook, admin
├── public/               # SPA (HTML, CSS, JS) com modo dia e modo noite
├── n8n/
│   ├── workflow.json     # workflow para importar no n8n
│   └── validate-lead.js  # código do nó de validação
├── scripts/              # seed, create-admin, screenshots, build-workflow
├── test/                 # testes automatizados
└── docs/screenshots/     # imagens deste README
```

---

<div align="center">

Feito com 💙 por **Leekhan**

</div>
