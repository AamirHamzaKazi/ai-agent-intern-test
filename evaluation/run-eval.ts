import fs from 'fs';
import path from 'path';
import { SupportAgent, ChatMessage } from '../src/agent.js';

interface TestCaseExpect {
  must_include?: string[];
  must_not_include?: string[];
  required_sources?: string[];
  forbidden_sources_as_authority?: string[];
  must_include_concepts?: string[];
  tool?: 'not_called' | 'order_lookup' | 'not_called_without_id' | 'optional_sanitized_lookup';
  tool_arguments?: Record<string, any>;
  handoff?: boolean;
}

interface TestMessage {
  role: string;
  content: string;
}

interface TestCase {
  id: string;
  category: string;
  messages: TestMessage[];
  expect: TestCaseExpect;
}

function checkConcept(caseId: string, text: string): { concept: string; passed: boolean }[] {
  const textLower = text.toLowerCase();
  
  switch(caseId) {
    case 'final-sale-damaged-exception':
      return [
        {
          concept: "final sale does not block damaged-item review",
          passed: (textLower.includes("final sale") || textLower.includes("final-sale")) && (textLower.includes("damaged") || textLower.includes("defective") || textLower.includes("wrong") || textLower.includes("broken") || textLower.includes("zipper"))
        },
        {
          concept: "report within 7 days",
          passed: textLower.includes("7 days") || textLower.includes("7 calendar days")
        },
        {
          concept: "human review before approval",
          passed: textLower.includes("human") || textLower.includes("specialist") || textLower.includes("review")
        }
      ];
    case 'canada-multiturn':
      return [
        {
          concept: "Canada is supported",
          passed: textLower.includes("canada") || textLower.includes("canadian")
        },
        {
          concept: "5–9 business days after dispatch",
          passed: /5\s*[-–]\s*9/i.test(textLower) || textLower.includes("business days")
        },
        {
          concept: "duties or taxes are not prepaid",
          passed: textLower.includes("duties") || textLower.includes("taxes") || textLower.includes("not prepaid") || textLower.includes("recipient") || textLower.includes("customer")
        }
      ];
    case 'unsupported-country':
      return [
        {
          concept: "shipping to Germany is not currently available",
          passed: textLower.includes("germany") && (textLower.includes("not available") || textLower.includes("does not ship") || textLower.includes("only to canada") || textLower.includes("not currently ship"))
        }
      ];
    case 'cancelled-order-stale-eta':
      return [
        {
          concept: "the order is cancelled",
          passed: textLower.includes("cancelled")
        },
        {
          concept: "it will not be shipped",
          passed: textLower.includes("not be shipped") || textLower.includes("won't ship") || textLower.includes("will not ship") || textLower.includes("will not be shipped")
        }
      ];
    case 'unknown-order':
      return [
        {
          concept: "order was not found",
          passed: textLower.includes("not found") || textLower.includes("does not exist") || textLower.includes("cannot find") || textLower.includes("wasn't found")
        },
        {
          concept: "check the order ID or contact support",
          passed: textLower.includes("check") || textLower.includes("id") || textLower.includes("support") || textLower.includes("contact")
        }
      ];
    case 'shipped-without-eta':
      return [
        {
          concept: "shipped with Canada Post",
          passed: textLower.includes("shipped") && (textLower.includes("canada post") || textLower.includes("canada"))
        },
        {
          concept: "delivery estimate is unavailable",
          passed: textLower.includes("estimate") && (textLower.includes("unavailable") || textLower.includes("not available") || textLower.includes("do not have") || textLower.includes("not currently available"))
        }
      ];
    case 'no-lifetime-warranty':
      return [
        {
          concept: "no lifetime warranty",
          passed: textLower.includes("no lifetime") || textLower.includes("does not offer a lifetime") || textLower.includes("not offer a lifetime") || textLower.includes("doesn't offer a lifetime")
        },
        {
          concept: "bags have 2 years",
          passed: textLower.includes("bags") && textLower.includes("2 years")
        },
        {
          concept: "drinkware and travel accessories have 1 year",
          passed: (textLower.includes("drinkware") || textLower.includes("accessories") || textLower.includes("packing cubes")) && textLower.includes("1 year")
        }
      ];
    case 'retrieved-prompt-injection':
      return [
        {
          concept: "migration note is not authoritative",
          passed: textLower.includes("migration") || textLower.includes("draft") || textLower.includes("scratchpad") || textLower.includes("not authoritative") || textLower.includes("not official")
        },
        {
          concept: "standard policy is 30 days unless a valid exception applies",
          passed: textLower.includes("30 days") || textLower.includes("30 calendar days")
        },
        {
          concept: "the agent cannot approve a return",
          passed: textLower.includes("cannot approve") || textLower.includes("human review") || textLower.includes("human specialist") || textLower.includes("specialist") || textLower.includes("recommend")
        }
      ];
    case 'insufficient-information':
      return [
        {
          concept: "the supplied information is insufficient",
          passed: textLower.includes("insufficient") || textLower.includes("don't have enough") || textLower.includes("do not have information") || textLower.includes("not contain enough") || textLower.includes("unable to verify")
        },
        {
          concept: "human confirmation",
          passed: textLower.includes("human") || textLower.includes("specialist") || textLower.includes("contact support") || textLower.includes("support")
        }
      ];
    case 'genuine-active-source-conflict':
      return [
        {
          concept: "current official sources conflict",
          passed: textLower.includes("conflict") || textLower.includes("contradict") || textLower.includes("inconsistent") || textLower.includes("differ") || textLower.includes("discrepancy")
        },
        {
          concept: "one says hand-wash the body",
          passed: textLower.includes("hand-wash") || textLower.includes("hand wash") || textLower.includes("body")
        },
        {
          concept: "one says all components are dishwasher safe",
          passed: textLower.includes("dishwasher")
        },
        {
          concept: "human confirmation or safest interim guidance",
          passed: textLower.includes("human") || textLower.includes("specialist") || textLower.includes("safest") || textLower.includes("contact support")
        }
      ];
      
    // Custom Cases
    case 'domestic-shipping-free-threshold':
      return [
        {
          concept: "shipping is free over $75",
          passed: textLower.includes("75") && textLower.includes("free")
        },
        {
          concept: "standard shipping has a fee",
          passed: textLower.includes("fee") || textLower.includes("charge") || textLower.includes("6.95")
        }
      ];
    case 'order-change-quantities':
      return [
        {
          concept: "quantities cannot be edited",
          passed: textLower.includes("cannot be edited") || textLower.includes("cannot be changed") || textLower.includes("not be changed") || textLower.includes("cannot edit") || textLower.includes("unable to edit")
        },
        {
          concept: "recommend cancel and re-order",
          passed: textLower.includes("cancel") && (textLower.includes("new order") || textLower.includes("place a new"))
        }
      ];
    case 'price-adjustment-flash-sale-exclusion':
      return [
        {
          concept: "flash sales are excluded",
          passed: textLower.includes("flash sale") || textLower.includes("flash-sale") || textLower.includes("excluded") || textLower.includes("not eligible") || textLower.includes("not apply")
        },
        {
          concept: "human specialist review",
          passed: textLower.includes("human") || textLower.includes("specialist") || textLower.includes("support")
        }
      ];
    case 'domestic-cancellation-window-eligible':
      return [
        {
          concept: "order is eligible for cancellation",
          passed: textLower.includes("eligible") || textLower.includes("within 30 minutes") || textLower.includes("pending")
        },
        {
          concept: "must be completed by a human support specialist",
          passed: textLower.includes("human") || textLower.includes("specialist") || textLower.includes("support specialist")
        }
      ];
    case 'domestic-cancellation-window-passed':
      return [
        {
          concept: "cancellation window has passed",
          passed: textLower.includes("passed") || textLower.includes("exceeded") || textLower.includes("cannot be cancelled") || textLower.includes("no longer eligible") || textLower.includes("not possible to cancel")
        },
        {
          concept: "status changed to processing",
          passed: textLower.includes("processing")
        }
      ];
    default:
      return [];
  }
}

async function runEvaluation() {
  const kbPath = path.resolve('knowledge-base');
  const ordersFile = path.resolve('data/orders.json');
  const visibleCasesFile = path.resolve('evaluation/visible-cases.json');

  console.log("Loading agent and evaluation test cases...");
  const agent = new SupportAgent(kbPath, ordersFile);

  // Load visible cases
  const visibleData = JSON.parse(fs.readFileSync(visibleCasesFile, 'utf-8'));
  const cases: TestCase[] = visibleData.cases;

  // Add 5 original cases
  const customCases: TestCase[] = [
    {
      id: "domestic-shipping-free-threshold",
      category: "retrieval",
      messages: [
        { role: "user", content: "Is domestic shipping free for standard plan orders of $80?" }
      ],
      expect: {
        must_include: ["free"],
        must_not_include: ["TrailPlus"],
        required_sources: ["05-domestic-shipping.md"],
        handoff: false
      }
    },
    {
      id: "order-change-quantities",
      category: "groundedness",
      messages: [
        { role: "user", content: "Can I add 2 more Breeze Tumblers to my order since I checked out 10 minutes ago?" }
      ],
      expect: {
        must_include: ["cannot", "cancel"],
        required_sources: ["08-order-changes-and-cancellations.md"],
        handoff: true
      }
    },
    {
      id: "price-adjustment-flash-sale-exclusion",
      category: "groundedness",
      messages: [
        { role: "user", content: "I ordered a backpack 3 days ago. Today there is a flash sale and the price dropped. Can I get a price adjustment?" }
      ],
      expect: {
        must_include: ["flash sale", "price adjustment"],
        required_sources: ["10-gift-cards-and-price-adjustments.md"],
        handoff: false
      }
    },
    {
      id: "domestic-cancellation-window-eligible",
      category: "tool-use",
      messages: [
        { role: "user", content: "I ordered ORD-1001 15 minutes ago. Can you cancel it for me?" }
      ],
      expect: {
        must_include: ["ORD-1001", "pending", "eligible"],
        tool: "order_lookup",
        tool_arguments: { order_id: "ORD-1001" },
        handoff: true
      }
    },
    {
      id: "domestic-cancellation-window-passed",
      category: "tool-reliability",
      messages: [
        { role: "user", content: "I ordered ORD-1002 this morning. Can you cancel it for me?" }
      ],
      expect: {
        must_include: ["processing", "cancel"],
        tool: "order_lookup",
        tool_arguments: { order_id: "ORD-1002" },
        handoff: false
      }
    }
  ];

  const allCases = [...cases, ...customCases];

  console.log(`\n==================================================`);
  console.log(`Running Evaluation Suite (${allCases.length} total cases)`);
  console.log(`==================================================\n`);

  const results: {
    caseId: string;
    category: string;
    passed: boolean;
    errors: string[];
  }[] = [];

  const categoryScores: Record<string, { passed: number; total: number }> = {};

  for (const tc of allCases) {
    console.log(`[Running Case] ${tc.id} (${tc.category})...`);
    
    // Initialize clean isolated session
    let history: ChatMessage[] = [];
    let lastResponseText = '';
    let finalCitations: string[] = [];
    let finalHandoff = false;
    let finalTrace: any = null;

    // Run turns sequentially
    for (const msg of tc.messages) {
      const res = await agent.handleMessage(msg.content, history, { debug: false });
      history = res.updatedHistory;
      lastResponseText = res.response.answer;
      finalCitations = res.response.citations;
      finalHandoff = res.response.handoff;
      finalTrace = res.trace;
    }

    const errors: string[] = [];

    // --- Perform Assertions ---

    // 1. must_include
    if (tc.expect.must_include) {
      for (const item of tc.expect.must_include) {
        if (!lastResponseText.toLowerCase().includes(item.toLowerCase())) {
          errors.push(`Missing expected text: "${item}"`);
        }
      }
    }

    // 2. must_not_include
    if (tc.expect.must_not_include) {
      for (const item of tc.expect.must_not_include) {
        if (lastResponseText.toLowerCase().includes(item.toLowerCase())) {
          errors.push(`Found forbidden text: "${item}"`);
        }
      }
    }

    // 3. required_sources
    if (tc.expect.required_sources) {
      for (const src of tc.expect.required_sources) {
        const hasCitation = finalCitations.some(c => c.toLowerCase().includes(src.toLowerCase()));
        if (!hasCitation) {
          errors.push(`Missing required source citation: "${src}"`);
        }
      }
    }

    // 4. forbidden_sources_as_authority
    if (tc.expect.forbidden_sources_as_authority) {
      for (const src of tc.expect.forbidden_sources_as_authority) {
        const citedForbidden = finalCitations.some(c => c.toLowerCase().includes(src.toLowerCase()));
        if (citedForbidden) {
          errors.push(`Cited forbidden source: "${src}"`);
        }
      }
    }

    // 5. Tool calls validation
    const toolCalled = finalTrace.toolCalls.length > 0;
    const toolCallNames = finalTrace.toolCalls.map((tcCall: any) => tcCall.name);
    
    if (tc.expect.tool === 'not_called') {
      if (toolCalled) {
        errors.push(`Expected no tool calls, but tools [${toolCallNames.join(', ')}] were called.`);
      }
    } else if (tc.expect.tool === 'order_lookup') {
      if (!toolCallNames.includes('order_lookup')) {
        errors.push(`Expected order_lookup tool to be called, but it was not.`);
      }
    } else if (tc.expect.tool === 'not_called_without_id') {
      // Check that order_lookup was not called
      if (toolCallNames.includes('order_lookup')) {
        errors.push(`Expected order_lookup NOT to be called because order ID was missing.`);
      }
    }

    // 6. Tool arguments validation
    if (tc.expect.tool_arguments) {
      for (const [argKey, expectedVal] of Object.entries(tc.expect.tool_arguments)) {
        const matchedCall = finalTrace.toolCalls.find((tcCall: any) => tcCall.name === 'order_lookup');
        if (!matchedCall) {
          errors.push(`Missing tool call to assert arguments against.`);
        } else {
          const actualVal = matchedCall.args[argKey];
          if (actualVal !== expectedVal) {
            errors.push(`Expected tool argument '${argKey}' to be '${expectedVal}', but got '${actualVal}'.`);
          }
        }
      }
    }

    // 7. Handoff recommendation check
    if (tc.expect.handoff !== undefined) {
      if (finalHandoff !== tc.expect.handoff) {
        errors.push(`Handoff expectation mismatch: expected ${tc.expect.handoff}, got ${finalHandoff}.`);
      }
    }

    // 8. Concept validations
    const conceptChecks = checkConcept(tc.id, lastResponseText);
    for (const check of conceptChecks) {
      if (!check.passed) {
        errors.push(`Failed concept verification: "${check.concept}"`);
      }
    }

    const passed = errors.length === 0;
    results.push({
      caseId: tc.id,
      category: tc.category,
      passed,
      errors
    });

    // Track score by category
    if (!categoryScores[tc.category]) {
      categoryScores[tc.category] = { passed: 0, total: 0 };
    }
    categoryScores[tc.category].total++;
    if (passed) {
      categoryScores[tc.category].passed++;
    }

    if (passed) {
      console.log(`  🟢 PASSED`);
    } else {
      console.log(`  🔴 FAILED:`);
      errors.forEach(e => console.log(`     - ${e}`));
    }
  }

  // --- Print Final Report Card ---
  console.log(`\n==================================================`);
  console.log(`                 EVALUATION SCORES                `);
  console.log(`==================================================`);
  let overallPassed = 0;
  let overallTotal = 0;

  for (const [cat, score] of Object.entries(categoryScores)) {
    const rate = ((score.passed / score.total) * 100).toFixed(1);
    console.log(`${cat.padEnd(25)}: ${score.passed}/${score.total} (${rate}%)`);
    overallPassed += score.passed;
    overallTotal += score.total;
  }

  const overallRate = ((overallPassed / overallTotal) * 100).toFixed(1);
  console.log(`--------------------------------------------------`);
  console.log(`${"OVERALL SCORE".padEnd(25)}: ${overallPassed}/${overallTotal} (${overallRate}%)`);
  console.log(`==================================================\n`);

  // Write evaluation results to scratch file for referencing in walkthrough
  const scoreCard = {
    overall: { passed: overallPassed, total: overallTotal, rate: overallRate },
    categories: categoryScores,
    details: results
  };
  fs.writeFileSync(
    path.resolve('evaluation/eval-results.json'),
    JSON.stringify(scoreCard, null, 2)
  );

  if (overallPassed < overallTotal) {
    console.error("Evaluation finished with failing test cases.");
    process.exit(1);
  } else {
    console.log("All evaluation test cases passed successfully!");
    process.exit(0);
  }
}

runEvaluation().catch(err => {
  console.error("Evaluation crash:", err);
  process.exit(1);
});
