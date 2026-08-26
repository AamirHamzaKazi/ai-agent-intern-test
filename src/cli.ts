import readline from 'readline';
import path from 'path';
import { SupportAgent, ChatMessage } from './agent.js';

async function main() {
  const kbPath = path.resolve('knowledge-base');
  const ordersFile = path.resolve('data/orders.json');

  console.log("Initializing Support Agent...");
  let agent: SupportAgent;
  try {
    agent = new SupportAgent(kbPath, ordersFile);
  } catch (err: any) {
    console.error("Initialization error:", err.message);
    process.exit(1);
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  let history: ChatMessage[] = [];
  let debugMode = true; // Enable trace printing by default in CLI to show off basic observability

  console.log("\n==================================================");
  console.log("       Aster & Row Support Agent CLI Session      ");
  console.log("==================================================");
  console.log("Commands: /exit (exit chat), /clear (clear history), /debug (toggle logs)");
  console.log("==================================================\n");

  const ask = () => {
    rl.question("\nYou: ", async (input) => {
      const trimmed = input.trim();
      if (!trimmed) {
        ask();
        return;
      }

      if (trimmed === '/exit' || trimmed === '/quit') {
        rl.close();
        return;
      }

      if (trimmed === '/clear') {
        history = [];
        console.log("Conversation history cleared.");
        ask();
        return;
      }

      if (trimmed === '/debug') {
        debugMode = !debugMode;
        console.log(`Observability logs turned ${debugMode ? 'ON' : 'OFF'}.`);
        ask();
        return;
      }

      try {
        const result = await agent.handleMessage(trimmed, history, { debug: debugMode });
        history = result.updatedHistory;
        
        if (!debugMode) {
          console.log(`\nAgent: ${result.response.answer}`);
          if (result.response.citations.length > 0) {
            console.log(`Sources: ${result.response.citations.join(', ')}`);
          }
          if (result.response.handoff) {
            console.log("⚠️ (Handoff to human recommended)");
          }
        }
      } catch (err: any) {
        console.error("\nError during request processing:", err.message || err);
      }

      ask();
    });
  };

  ask();
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
