import express from 'express';
import path from 'path';
import { SupportAgent, ChatMessage } from './agent.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Resolve public folder
const __dirname = path.resolve();
app.use(express.static(path.join(__dirname, 'public')));

// Initialize agent
const kbPath = path.join(__dirname, 'knowledge-base');
const ordersFile = path.join(__dirname, 'data/orders.json');
let agent: SupportAgent;

try {
  agent = new SupportAgent(kbPath, ordersFile);
  console.log("Support Agent successfully initialized.");
} catch (err: any) {
  console.error("Failed to initialize Support Agent:", err.message);
  process.exit(1);
}

// Chat API Endpoint
app.post('/api/chat', async (req, res) => {
  const { message, history } = req.body;

  if (!message) {
    return res.status(400).json({ error: "Missing message parameter in request body." });
  }

  const chatHistory: ChatMessage[] = history || [];

  try {
    // Run handleMessage with debug/observability tracing enabled to print structured logs in the console
    const result = await agent.handleMessage(message, chatHistory, { debug: true });
    return res.json({
      answer: result.response.answer,
      citations: result.response.citations,
      handoff: result.response.handoff,
      history: result.updatedHistory
    });
  } catch (err: any) {
    console.error("Error in /api/chat:", err.message || err);
    return res.status(500).json({ error: err.message || "Internal Server Error" });
  }
});

app.listen(PORT, () => {
  console.log(`\n==================================================`);
  console.log(`Server listening on http://localhost:${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser to chat!`);
  console.log(`==================================================\n`);
});
