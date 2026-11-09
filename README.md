# FretePipa — Enterprise Offline-First Logistics & Audit PWA

Sistema móvel resiliente (Progressive Web App) para controle de transbordo, auditoria de cargas e conciliação financeira quinzenal de fretes em Praia da Pipa (Tibau do Sul - RN).

Projetado sob medida para o operador logístico local que recebe caminhões pesados da Fadel Transportes / Ambev (sistema Promax Web - CD Natal) no ponto de apoio e redistribui as mercadorias na vila de Pipa em veículos menores.

---

## 🚀 Principais Funcionalidades

1. **Paradigma 100% Offline-First:**
   - Banco de dados primário local no cliente via **Dexie.js (IndexedDB)**.
   - Blindagem de dados com `navigator.storage.persist()`.
   - Funciona perfeitamente com o celular em **Modo Avião**.
   - Service Worker (`sw.js`) com cache para abertura a frio instantânea sem internet.

2. **Interface "Caderno Digital":**
   - Reproduz fielmente a folha manuscrita do operador: data, motorista (`DIOGO`, `PAULO`...), número do mapa e lista de clientes atendidos.
   - **Stepper tátil gigante `[-]` e `[+]`** com altura mínima de `56px` e vibração tátil para ajuste imediato de viagens no cartão sem abrir modais.
   - Lançamento expresso em menos de 15 segundos com atalhos de motoristas e seleção rápida de clientes frequentes.

3. **Filtro Territorial Estrito (Geofencing Lógico Pipa):**
   - Segrega automaticamente clientes de fora de Pipa (ex.: *Goianinha, Sibaúma, Munim, Piau, Cabeceiras, Centro de Tibau*).
   - Whitelist nativa para logradouros da vila (*Rua do Céu, Baía dos Golfinhos, Albacora, São Sebastião, Largo, Orla, Cabeleira, Rua do Morro, Bem-te-vi*).

4. **Conciliação Quinzenal ("Espelho da Planilha Fadel"):**
   - Tabela oficial de faturamento idêntica ao fechamento da Fadel: `MAPA | DATA | QTDE VIAGENS | VALOR UNIT. | TOTAL`.
   - Rodapé em **Amarelo Ouro (#FACC15)** totalizando viagens e valor exato em centavos (`R$ 52,50`/viagem).
   - **Modo Auditoria & Contestação:** Cruza a planilha recebida da transportadora vs. o realizado em campo. Se houver divergência, gera em 1 toque uma mensagem formal no WhatsApp com a relação dos códigos de clientes para comprovação.

5. **Leitura Inteligente da Folha Promax (OCR / Gemini Vision):**
   - Captura com a câmera do celular com **compressão client-side em Canvas** (máx 1600px, JPEG 0.8) para economizar dados 4G.
   - Extrai automaticamente o número do mapa, peso e clientes, aplicando o Geofencing Lógico e sugerindo viagens com base no tipo de carga (Retornável = 4 viagens / Descartável = 2 viagens).

6. **Cloud Backup (Neon Serverless Postgres) & Backup JSON:**
   - Upsert idempotente no Postgres via **Drizzle ORM** com proteção via PIN de acesso (`APP_ACCESS_PIN`).
   - Exportação e importação de emergência em arquivo `.json` local no próprio celular com perda zero de dados.

---

## 🛠️ Stack Tecnológica

- **Frontend & App Shell:** Next.js 14+ (App Router), React 18, TypeScript (`strict: true`), TailwindCSS, Lucide React.
- **Banco Local:** Dexie.js (`dexie` + `dexie-react-hooks`).
- **Nuvem & ORM:** Neon Serverless Postgres (`@neondatabase/serverless` + `drizzle-orm`).
- **Validação de Dados:** Zod.
- **IA Multimodal:** Google Gemini 2.5 Flash via `@google/genai`.
- **PWA:** Web App Manifest nativo (`src/app/manifest.ts`) + Service Worker (`public/sw.js`).

---

## ⚙️ Variáveis de Ambiente (`.env.local`)

Crie um arquivo `.env.local` na raiz para configurar os serviços de nuvem e IA (opcional para funcionamento local, obrigatório para OCR e sincronização Postgres):

```env
# Chave de API do Google Gemini (para OCR da folha Promax)
GEMINI_API_KEY="AIzaSy..."

# Banco Neon Serverless Postgres (para sincronização na nuvem)
DATABASE_URL="postgres://usuario:senha@ep-xyz.us-east-2.aws.neon.tech/neondb?sslmode=require"

# PIN de segurança para sincronização e OCR (ex: 4 a 6 dígitos)
APP_ACCESS_PIN="1234"
```

---

## 💻 Como Rodar o Projeto

```bash
# Instalar dependências
npm install

# Executar em modo desenvolvimento
npm run dev

# Executar build de produção
npm run build

# Iniciar servidor de produção
npm run start
```

### 🧪 Baterias de Testes de Aceite

O projeto conta com suítes automatizadas cobrindo todas as 5 fases:

```bash
# Teste Fase 1 (Moeda em centavos, Dexie e Filtro Pipa)
npx tsx scripts/testFase1.ts

# Teste Fase 2 (Caderno Digital e Lançamento de Mapas)
npx tsx scripts/testFase2.ts

# Teste Fase 3 (Espelho Fadel, Auditoria e Gerador WhatsApp)
npx tsx scripts/testFase3.ts

# Teste Fase 4 (OCR Promax, Filtro e Auto-aprendizado)
npx tsx scripts/testFase4.ts

# Teste Fase 5 (Backup JSON, Sincronização e PWA)
npx tsx scripts/testFase5.ts
```
