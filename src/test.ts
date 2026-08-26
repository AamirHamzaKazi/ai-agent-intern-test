import path from 'path';
import { tokenize, KnowledgeIndex } from './retriever.js';
import { OrderTool } from './orderTool.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function runTests() {
  console.log("=========================================");
  console.log("Running Unit Tests...");
  console.log("=========================================");

  // 1. Tokenizer Tests
  console.log("Testing Tokenizer...");
  const tokens = tokenize("ORD-1007 is a Great bag! standard return policy.");
  assert(tokens.includes('ord1007') || tokens.includes('ord') || tokens.includes('great') || tokens.includes('bag'), "Tokenizer did not clean punctuation");
  assert(!tokens.includes('is') && !tokens.includes('a'), "Tokenizer did not strip stop words");
  console.log("✔ Tokenizer checks passed.");

  // 2. Order ID Normalization Tests
  console.log("\nTesting Order ID Normalization...");
  const orderTool = new OrderTool(path.resolve('data/orders.json'));
  assert(orderTool.normalizeOrderId("ord-1007") === "ORD-1007", "Failed hyphenated lowercase");
  assert(orderTool.normalizeOrderId("  ORD 1007  ") === "ORD-1007", "Failed spaces & whitespace");
  assert(orderTool.normalizeOrderId("ord1007") === "ORD-1007", "Failed continuous lowercase");
  assert(orderTool.normalizeOrderId("ORD-1007") === "ORD-1007", "Failed standard ID");
  console.log("✔ Order ID Normalization checks passed.");

  // 3. Order Lookup and Sanitization Tests
  console.log("\nTesting Order Lookup and Sanitization...");
  
  // Valid lookup
  const lookup1 = orderTool.lookup("ORD-1007");
  assert(lookup1.found === true, "ORD-1007 should be found");
  assert(lookup1.order?.carrier === "UPS", "Carrier should be UPS");
  assert(lookup1.order?.estimated_delivery === "2026-08-22", "Estimated delivery should be present");
  // Check that sensitive fields are undefined/not exposed
  const rawOrder1 = lookup1.order as any;
  assert(rawOrder1.customer === undefined, "Should not expose customer object");
  assert(rawOrder1.internal === undefined, "Should not expose internal notes");
  
  // Stale field checking: cancelled order
  const lookup2 = orderTool.lookup("ORD-1004");
  assert(lookup2.found === true, "ORD-1004 should be found");
  assert(lookup2.order?.status === "cancelled", "Status should be cancelled");
  assert(lookup2.order?.estimated_delivery === null, "Stale estimated delivery must be null for cancelled order");
  assert(lookup2.order?.carrier === null, "Stale carrier must be null for cancelled order");
  assert(lookup2.order?.tracking_number === null, "Stale tracking number must be null for cancelled order");

  // Unknown lookup
  const lookup3 = orderTool.lookup("ORD-9999");
  assert(lookup3.found === false, "ORD-9999 should not be found");
  assert(lookup3.error !== undefined, "Unknown order lookup should return an error message");
  
  console.log("✔ Order lookup and sanitization checks passed.");

  // 4. Precedence and Retrieval Tests
  console.log("\nTesting RAG Retrieval & Precedence...");
  const kbIndex = new KnowledgeIndex(path.resolve('knowledge-base'));
  
  // Standard return query
  const search1 = kbIndex.search("How long do I have to return?", 3);
  assert(search1.length > 0, "Should return search results");
  // First result should be current returns policy, not legacy
  assert(search1[0].chunk.file === "01-returns-policy-current.md", "Active official policy did not take precedence over legacy policy");
  
  // Query for legacy
  const search2 = kbIndex.search("legacy returns window 45 days", 3);
  const citedFiles = search2.map(s => s.chunk.file);
  assert(citedFiles.includes("02-returns-policy-legacy.md"), "Legacy policy not retrieved when explicitly searched");

  console.log("✔ RAG retrieval checks passed.");
  console.log("\n=========================================");
  console.log("All Unit Tests Passed Successfully!");
  console.log("=========================================\n");
}

try {
  runTests();
  process.exit(0);
} catch (error: any) {
  console.error("\n❌ UNIT TEST FAILED:", error.message || error);
  process.exit(1);
}
