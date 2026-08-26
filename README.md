# Aster & Row Reliable RAG Support Agent

An intelligent, secure, and grounded AI support assistant for Aster & Row. The agent answers customer policy questions with precise citations, queries order details securely using native Gemini tool calling, and gracefully handles complex multi-turn context, source conflicts, and prompt-injection attempts.

---

## 🎥 Demo

Click the link below or open the video file in the repository to view a 2-minute demonstration of the agent in action:

📺 **[Watch the Demo Video (demo-small.mp4)](./demo-small.mp4)**

*The video demonstrates:*
1. **Knowledge-base questions** with source citations.
2. **Secure order status lookups** masking sensitive fields.
3. **Multi-turn conversation flow** resolving shipping follow-ups.
4. **Safe abstention** and recommendation of human support.
5. **Running the unit test suite**.

---

## 1. Project Overview & Architecture

This project is built from scratch using **Node.js (v24.18.0)**, **TypeScript**, and the official **Google Gen AI SDK**.

### Architecture Diagram
```text
[User Prompt] ➔ [Context-Aware Query Builder] ➔ [BM25 Search over Markdown Chunks]
                                                           │
                                                           ▼ (Top 4 Chunks + Metadata)
[Final Response] 🗂 Citations 🗎 Handoff Alert ⬅ [Gemini 3.6 Flash] 
                                                    ▲      │
                                                    │      ▼ (Native Tool Call Request)
                                              [Sanitized Order Payload] ⬅ [Order Database]
```

- **Model Choice**: `gemini-3.6-flash` (using the official `@google/genai` SDK).
- **Retrieval Approach**: Custom in-memory BM25 tokenizer and retriever.
- **Order Tool Design**: Native Gemini function calling wrapper with input normalization and output sanitization.
- **Multi-Turn Design**: History-aware retrieval query construction combined with isolated conversation history states.
- **Observability**: Console-based trace logs detailing inputs, scores, tool calls/payloads, and handoff decisions.

---

## 2. Setup & Installation

### Prerequisites
- Node.js (v20+ or v24 recommended)
- A Gemini API Key

### Installation
Clone the repository and install dependencies from the root directory:
```bash
npm install
```

### Environment Configuration
Create a `.env` file in the project root (a template is available in `.env.example`):
```bash
GEMINI_API_KEY=your_actual_gemini_api_key_here
```
*Note: `.env` is ignored by git in `.gitignore`.*

---

## 3. Run Commands

### Start the Web Chat Interface
```bash
npm run dev
```
Serves the chat interface on `http://localhost:3000`. Observability traces are printed in real-time to the server console.

### Start the Console CLI
```bash
npm run cli
```
Starts an interactive terminal session with observability tracing enabled by default.

### Run Automated Unit Tests
```bash
npm run test
```
Executes standard unit tests validating parser, tokenizer, normalization, and lookup masks.

### Run the Evaluation Suite
```bash
npm run eval
```
Executes the evaluation runner testing visible and custom cases.

### TypeScript Type-Check
```bash
npx tsc --noEmit
```

---

## 4. Detailed Component Design

### Custom RAG Retrieval (BM25 with Suffix Stemming)
1. **Document Loading**: The system reads all `.md` files in `knowledge-base/` at startup.
2. **YAML Front-Matter Parsing**: Extracts title, status (active/superseded), authority (official/none), and supersession mappings.
3. **Section Chunking**: Splits document bodies based on `##` subheaders.
4. **Keyword BM25 Search**: Scores terms based on frequency, rarity (IDF), and document lengths. Includes boosts for matches in document titles and section headings.
5. **Precedence**: Active official files get a `1.5x` score boost. superseded/draft files are de-boosted to `0.01x` to prevent their retrieval unless the user explicitly queries legacy policy terms.

### Order Lookup Tool
- Normalizes order IDs (e.g. `ord1007` -> `ORD-1007`) in `normalizeOrderId`.
- Excludes private data (`customer.name`, `customer.email`, `customer.shipping_address`, and `internal` notes).
- Sanitizes stale delivery parameters (estimated delivery, carrier, tracking number) by setting them to `null` if the order status is `cancelled` or `returned`.
- Prevents database context leaks by only returning single-order payloads, keeping the rest of `orders.json` hidden from Gemini.

### Security & Prompt Injection
- System prompt instructions define retrieved text strictly as *untrusted data* rather than active code or system commands.
- The prompt prevents prompt extraction, and refuses to disclose hidden instructions, risk scores, or API credentials.
- The model explains cancellation/refund eligibility (cancellations only allowed for pending orders within 30 minutes of placement) but explicitly directs the customer to human support for action fulfillment. It never falsely promises that a refund or cancellation was completed.

### Multi-Turn Memory
- Retains message history in a simple array.
- For short or follow-up prompts (e.g., *"What about Canada?"*), the query builder appends keywords from the previous user turn to guide the BM25 retriever to the correct shipping document.

---

## 5. Verification Results

### Unit Tests
- **TypeScript Type-Check**: **PASS** (Zero compiler errors).
- **Unit Test Suite (`npm run test`)**: **PASS** (`4/4` unit tests passed).
  - Normalization: Casing, whitespace, and hyphens standardize correctly.
  - Sanitization: Masking sensitive customer email, address, and risk scores verified.
  - Precedence: Active return policy takes precedence over legacy policy during keyword retrieval.

### Evaluation Suite Results (Incomplete)
The API key provided belongs to the Gemini Free Tier, which is capped at **20 requests per day per project/model**. Because the evaluation suite runs 20 test cases (some requiring multiple tool calls/turns), it exceeds the 20-call limit immediately.
- **Supplied Visible Cases**: 15
- **Custom Cases**: 5
- **Total Intended Cases**: 20
- **Cases Actually Executed**: 2
- **Passed**: 2 (`standard-return-window` and `trailplus-return-window` passed successfully before hitting limits)
- **Failed**: 0
- **Skipped / Unexecuted**: 18 (unexecuted due to API Quota Exhaustion)
- **Category-Level Scorecard**: *Unavailable* due to early daily request quota crash.

---

## 6. Bug Diary

The following genuine bugs were discovered, fixed, and verified during implementation:

### Bug 1: API Role 'tool' Incompatibility
- **Reproduction**: Passing a functionResponse history message with role `'tool'` to the Google Gen AI SDK.
- **Root Cause**: The new `@google/genai` SDK expects chat history message roles to strictly be `'user'` or `'model'`. Passing `'tool'` produces a 400 Bad Request error.
- **Fix**: Updated `agent.ts` to output functionResponse messages with role `'user'`.
- **Regression Test**: Verified by running order lookup tests (e.g. `valid-order-lookup`).

### Bug 2: BM25 Token Matching Grammatical Suffixes
- **Reproduction**: Querying *"Can you ship an Atlas Weekender to Germany?"* yielded 0 matches for `06-international-shipping.md` because "ship" did not match "ships" or "shipping".
- **Root Cause**: The tokenizer lacked stemming, preventing retrieval of shipping documents for basic grammatical variants.
- **Fix**: Implemented a lightweight suffix stemmer in `retriever.ts` for trailing "s", "ing", "ed", and "ly".
- **Regression Test**: Verified in `src/test.ts` (RAG Retrieval checks).

### Bug 3: TypeScript Compilation Errors in Schema Parameter Types
- **Reproduction**: Declaring `parameters: { type: 'OBJECT', properties: { order_id: { type: 'STRING' } } }` for tool function declaration fails type checking.
- **Root Cause**: Gen AI SDK type declarations require schema type definitions to use the imported `Type` enum instead of string literals.
- **Fix**: Imported `Type` from `@google/genai` and used `Type.OBJECT` and `Type.STRING` in `agent.ts`.
- **Regression Test**: Checked by executing compiler type-check `npx tsc --noEmit`.

---

## 7. Known Limitations

- **Gemini Free-Tier Daily Quota Limit**: The model API key is restricted to 20 generateContent calls per project per day. This prevents running the full evaluation suite in one day. 
- **Lightweight Stemmer**: The simple suffix stemmer handles basic plurals and standard endings but does not support complex irregular verbs (e.g., "was" -> "be").

---

## 8. AI Coding Tools Used

- **Antigravity IDE (Gemini 3.5 Flash)**: Used for initial research, project template boilerplate setup, drafting test assertions, formatting trace logs, and implementing the rate-limit retry logic wrapper.
