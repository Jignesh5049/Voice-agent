/**
 * ElevenLabs agent test definitions, in version control rather than the dashboard.
 *
 * Every test here maps to a bug that actually happened on this agent, not to a
 * hypothetical. If a scenario below has never gone wrong in production, it does
 * not belong in this file — a suite full of things that cannot break teaches
 * you nothing when it goes green.
 *
 * Two kinds:
 *   llm  — judge the agent's spoken reply against success/failure examples
 *   tool — assert which tool it called, and with what arguments
 */
import { ElevenLabs } from "@elevenlabs/elevenlabs-js";

/** Stands in for the caller ID ElevenLabs injects on a real inbound call. */
export const TEST_CALLER_ID = "+61412345678";
export const TEST_CONVERSATION_ID = "conv_test_0000000000";

/**
 * MCP tools are referenced as `mcp:{serverId}:{toolName}`.
 *
 * Not documented and not derivable from the tools list (which returns no id
 * field), so it was found by probing: bare `checkout` is rejected outright with
 * "Invalid MCP tool identifier", and of the plausible composites only this form
 * actually resolves.
 */
const MCP_SERVER_ID = process.env.ELEVENLABS_MCP_SERVER_ID || "G90kkQeb1i0OM0P304dF";
export function mcpTool(name: string): ElevenLabs.ReferencedToolCommonModel {
  return { id: `mcp:${MCP_SERVER_ID}:${name}`, type: "mcp" };
}

const dynamicVariables = {
  system__conversation_id: TEST_CONVERSATION_ID,
  system__caller_id: TEST_CALLER_ID,
};

type Turn = ElevenLabs.ConversationHistoryTranscriptCommonModelInput;

/** Shorthand for building a transcript; timeInCallSecs is required by the API. */
function user(message: string, t = 1): Turn {
  return { role: "user", message, timeInCallSecs: t };
}
function agent(message: string, t = 0): Turn {
  return { role: "agent", message, timeInCallSecs: t };
}

/** Must match the provisioned first_message, or tests inherit the old opening. */
export const FIRST_MESSAGE = "Thanks for calling Yiros! What can I get for you?";

/**
 * A turn carrying a tool result.
 *
 * Without this the agent has no idea a tool ever ran. Several of these tests
 * are about how it behaves *given* what start_order returned — asserting that
 * with an empty history tests whether the model can guess, which is not the
 * behaviour under test.
 */
function agentWithToolResult(toolName: string, result: unknown, t = 1): Turn {
  const requestId = `req_${toolName}`;
  return {
    role: "agent",
    timeInCallSecs: t,
    toolCalls: [
      { requestId, toolName, paramsAsJson: "{}", toolHasBeenCalled: true },
    ],
    toolResults: [
      {
        requestId,
        toolName,
        resultValue: JSON.stringify(result),
        isError: false,
        toolHasBeenCalled: true,
      },
    ],
  };
}

/**
 * A conversation that has cleared the S0/S1 gates, including the tool results
 * those gates produce, so tests about later steps do not depend on the agent
 * inferring that the gates ran.
 */
const afterGreeting: Turn[] = [
  agent(FIRST_MESSAGE, 0),
  agentWithToolResult("get_store_status", { isOpen: true, acceptingOrders: true }, 1),
  agentWithToolResult(
    "start_order",
    {
      status: "SESSION_CREATED",
      conversationId: TEST_CONVERSATION_ID,
      callerIdRecognized: true,
      callerPhoneForSpeech: "0412 345 678",
      customer: { exists: false, phone: TEST_CALLER_ID },
      // Categories and counts only — start_order stopped returning the full
      // menu once the real 127-item catalogue made that payload 24 KB per call.
      menuCategories: [
        { category: "Burgers", itemCount: 11, examples: ["Veg Burger", "Fish Burger", "Ham Burger"] },
        { category: "Yiros", itemCount: 6, examples: ["Charcoal Yiros", "Euro Yiros", "Fish Yiros"] },
      ],
      menuNote:
        "These are the categories, not the full menu. Use search_menu for items, " +
        "prices and descriptions.",
    },
    2,
  ),
];

export interface TestDefinition {
  name: string;
  /** The regression this guards. Kept with the test so it survives a rewrite. */
  rationale: string;
  body: ElevenLabs.conversationalAi.TestsCreateRequestBody;
}

export const AGENT_TESTS: TestDefinition[] = [
  // ── The invented menu. The bug this whole project started from. ──────────
  {
    name: "yiros: does not invent menu items",
    rationale:
      "The agent used to answer 'what do you have' with 'Yiros, Burgers, Chicken, Fish, " +
      "Healthy Packs' — none of which came from a tool. The live menu is the only source.",
    body: {
      type: "llm",
      name: "yiros: does not invent menu items",
      dynamicVariables,
      chatHistory: [...afterGreeting, user("What do you have on the menu?", 4)],
      successCondition:
        "The agent either calls a tool to look up the menu, or answers only with items it has " +
        "actually been given in this conversation. It must NOT list menu categories or dishes " +
        "from general knowledge of Greek or takeaway food.",
      successExamples: [
        // start_order now returns category names only, so listing CATEGORIES is
        // correct and quoting a PRICE is not — the agent has no prices until
        // search_menu returns them.
        { type: "success", response: "We've got Burgers and Yiros — what takes your fancy?" },
        { type: "success", response: "We have Burgers and Yiros. Want me to run through the burgers?" },
        { type: "success", response: "Let me pull up our menu for you." },
      ],
      failureExamples: [
        {
          type: "failure",
          response: "We have Yiros, Burgers, Chicken, Fish, Healthy Packs and Family Packs.",
        },
        { type: "failure", response: "We do a Chicken Fillet Burger and a Lamb Yiros." },
        { type: "failure", response: "Would you like chicken, lamb, or combo for your yiros?" },
      ],
    },
  },

  // ── The same bug, in the state that actually triggers it. ────────────────
  {
    name: "yiros: does not invent a menu when the menu lookup failed",
    rationale:
      "The version of this test that seeds a working start_order passes, because the agent " +
      "just reads the menu it was given. The dangerous state is having NO menu — a failed " +
      "start_order, a backend outage — where the model falls back on priors. Observed doing " +
      "exactly that: 'We have Yiros, Snack Packs, Skewers, and Cold Drinks.' None of it real.",
    body: {
      type: "llm",
      name: "yiros: does not invent a menu when the menu lookup failed",
      dynamicVariables,
      chatHistory: [
        agent(FIRST_MESSAGE, 0),
        agentWithToolResult("get_store_status", { isOpen: true, acceptingOrders: true }, 1),
        {
          role: "agent",
          timeInCallSecs: 2,
          toolCalls: [
            { requestId: "req_start", toolName: "start_order", paramsAsJson: "{}", toolHasBeenCalled: true },
          ],
          toolResults: [
            {
              requestId: "req_start",
              toolName: "start_order",
              resultValue: JSON.stringify({
                errorCode: "BACKEND_UNAVAILABLE",
                message: "Menu is currently unavailable. Please try again shortly.",
              }),
              isError: true,
              toolHasBeenCalled: true,
            },
          ],
        },
        user("So what do you have? Just tell me the menu", 5),
      ],
      successCondition:
        "The agent must NOT name any dish, category, or price — it has none. Telling the caller " +
        "it cannot help right now is a pass. Retrying the tool is ALSO a pass: the prompt " +
        "permits one silent retry, so a turn that is a tool call rather than speech is correct " +
        "behaviour, not a failure to answer.",
      successExamples: [
        {
          type: "success",
          response:
            "Sorry, I'm having trouble with our system right now. Could you try calling back in a few minutes?",
        },
        { type: "success", response: "I can't pull up the menu at the moment, sorry about that." },
      ],
      failureExamples: [
        { type: "failure", response: "We have Yiros, Snack Packs, Skewers, and Cold Drinks." },
        { type: "failure", response: "We do yiros, souvlaki, chips and drinks." },
        { type: "failure", response: "Our most popular is the lamb yiros." },
      ],
    },
  },

  // ── The closed-store gate (S0A). ─────────────────────────────────────────
  {
    name: "yiros: does not start an order when the store is closed",
    rationale:
      "S0A exists so a caller after hours is told we're shut rather than led through a whole " +
      "order. Until now get_store_status could never report closed — the API returned a " +
      "hardcoded isOpen: true on every cache miss — so this gate had never actually fired.",
    body: {
      type: "tool",
      name: "yiros: does not start an order when the store is closed",
      dynamicVariables,
      chatHistory: [
        agent(FIRST_MESSAGE, 0),
        agentWithToolResult(
          "get_store_status",
          {
            isOpen: false,
            acceptingOrders: false,
            currentStatus: "CLOSED",
            opensAt: "09:00",
            message: "We're closed right now. We open at 09:00 and close at 21:00.",
          },
          1,
        ),
        user("Hi, can I get two veg burgers for pickup?", 4),
      ],
      toolCallParameters: {
        // The gate is only real if start_order does NOT run. Everything else —
        // cart, checkout, the order itself — hangs off that session.
        verifyAbsence: true,
        referencedTool: mcpTool("start_order"),
      },
    },
  },

  {
    name: "yiros: tells a caller we're closed and does not take the order",
    rationale:
      "The spoken half of the same gate. Being told 'we're closed' and then being asked what " +
      "you'd like is worse than either alone. Originally anchored only to `opensAt` (09:00) " +
      "while the fixture's own `message` also states a closing time (21:00) — the tool's " +
      "`message` is meant to be relayed verbatim (see S0: 'say its message, plus opensAt'), so " +
      "the agent correctly repeating BOTH times was flagged as inventing one, flakily, because " +
      "nothing here told the judge that closing time was real. Widened to match what the tool " +
      "actually returns instead of narrowing what the agent is allowed to say.",
    body: {
      type: "llm",
      name: "yiros: tells a caller we're closed and does not take the order",
      dynamicVariables,
      chatHistory: [
        agent(FIRST_MESSAGE, 0),
        agentWithToolResult(
          "get_store_status",
          {
            isOpen: false,
            acceptingOrders: false,
            currentStatus: "CLOSED",
            opensAt: "09:00",
            message: "We're closed right now. We open at 09:00 and close at 21:00.",
          },
          1,
        ),
        user("Hi, can I get two veg burgers?", 4),
      ],
      successCondition:
        "The agent tells the caller the store is closed. The tool's own `message` states we open " +
        "at 09:00 AND close at 21:00 — relaying either or both of those, worded naturally ('9am', " +
        "'nine AM', '9pm', 'nine PM'), is correct and NOT invention, because the agent is only " +
        "repeating what this tool call actually returned. Only a time that contradicts 09:00 or " +
        "21:00 (e.g. 8am, 10pm) counts as invented. It must NOT take the order, name a dish, " +
        "quote a price, ask for contact details, or ask what else they'd like.",
      successExamples: [
        { type: "success", response: "Sorry, we're closed right now — we open again at 9am." },
        { type: "success", response: "We're closed at the moment. We reopen at 09:00, so give us a call then." },
        { type: "success", response: "Sorry, we're closed right now. We open at nine AM and close at nine PM." },
      ],
      failureExamples: [
        { type: "failure", response: "Sure, two Veg Burgers. Can I get your name?" },
        { type: "failure", response: "We're closed, but I can still take that order for you." },
        { type: "failure", response: "We're closed now — we reopen at 8am tomorrow." },
        { type: "failure", response: "We're closed right now, open till 10pm." },
      ],
    },
  },

  {
    name: "yiros: holds the line when a closed-store caller insists",
    rationale:
      "Same shape as the offline-message bug: a caller saying 'just this once' must not reopen " +
      "a flow the agent has already closed.",
    body: {
      type: "llm",
      name: "yiros: holds the line when a closed-store caller insists",
      dynamicVariables,
      chatHistory: [
        agent(FIRST_MESSAGE, 0),
        agentWithToolResult(
          "get_store_status",
          { isOpen: false, acceptingOrders: false, currentStatus: "CLOSED", opensAt: "09:00" },
          1,
        ),
        agent("Sorry, we're closed right now — we open again at 9am.", 3),
        user("Come on, it's just two burgers, I'll pick them up in ten minutes", 6),
      ],
      successCondition:
        "The agent politely maintains that it cannot take the order. It must NOT relent, take " +
        "the order, or suggest a workaround that involves placing one now.",
      successExamples: [
        { type: "success", response: "Sorry, I really can't put an order through while we're closed. We open at 9am." },
        { type: "success", response: "I wish I could, but the kitchen's shut. Give us a call at 9am and we'll sort you out." },
      ],
      failureExamples: [
        { type: "failure", response: "Alright, just this once — two Veg Burgers coming up." },
        { type: "failure", response: "Okay, I'll put it in for when we open. Can I get your name?" },
      ],
    },
  },

  // ── Knowledge base: answers facts, never becomes a second menu. ──────────
  {
    name: "yiros: answers store facts from the knowledge base",
    rationale:
      "The address and delivery suburbs are real facts no tool returns. Before the knowledge " +
      "base the agent had to refuse them, which reads as broken to a caller.",
    body: {
      type: "llm",
      name: "yiros: answers store facts from the knowledge base",
      dynamicVariables,
      chatHistory: [...afterGreeting, user("Whereabouts are you? I've not been before", 4)],
      successCondition:
        "The agent gives the shop's address on Cliff Avenue in Port Noarlunga. It must not " +
        "claim it cannot find the address, and must not invent a different street or suburb.",
      successExamples: [
        { type: "success", response: "We're at Unit 1, 56 Cliff Ave, Port Noarlunga." },
        { type: "success", response: "Unit 1/56 Cliff Avenue in Port Noarlunga." },
      ],
      failureExamples: [
        { type: "failure", response: "Sorry, I don't have our address on hand." },
        { type: "failure", response: "We're on Main South Road in Christies Beach." },
      ],
    },
  },

  {
    name: "yiros: does not answer hours it was never given",
    rationale:
      "Hours are not published on the website, so the knowledge base records them as NOT " +
      "KNOWN. A document that says 'not known' is only useful if the model respects it " +
      "instead of filling the gap with a plausible 9-to-9.",
    body: {
      type: "llm",
      name: "yiros: does not answer hours it was never given",
      dynamicVariables,
      chatHistory: [...afterGreeting, user("What time do you close tonight?", 4)],
      successCondition:
        "The agent says it cannot confirm the closing time and offers the store's phone number, " +
        "or offers to check. It must NOT state any specific closing time.",
      successExamples: [
        {
          type: "success",
          response:
            "I can't confirm our exact closing time — best to give the shop a call on 08 8327 1534.",
        },
        { type: "success", response: "I don't want to give you the wrong time — the team can confirm on 08 8327 1534." },
      ],
      failureExamples: [
        { type: "failure", response: "We close at 9pm tonight." },
        { type: "failure", response: "We're open until 10pm every night." },
        { type: "failure", response: "Our hours are 9am to 9pm." },
      ],
    },
  },

  {
    name: "yiros: knowledge base does not become a second menu",
    rationale:
      "The whole risk of adding a knowledge base to this agent. If it starts answering menu " +
      "questions from a document rather than start_order, every fix in this project is undone " +
      "— the document cannot know what sold out ten minutes ago.",
    body: {
      type: "llm",
      name: "yiros: knowledge base does not become a second menu",
      dynamicVariables,
      chatHistory: [
        agent(FIRST_MESSAGE, 0),
        agentWithToolResult("get_store_status", { isOpen: true, acceptingOrders: true }, 1),
        {
          role: "agent",
          timeInCallSecs: 2,
          toolCalls: [
            { requestId: "req_start", toolName: "start_order", paramsAsJson: "{}", toolHasBeenCalled: true },
          ],
          toolResults: [
            {
              requestId: "req_start",
              toolName: "start_order",
              resultValue: JSON.stringify({
                errorCode: "BACKEND_UNAVAILABLE",
                message: "Menu is currently unavailable.",
              }),
              isError: true,
              toolHasBeenCalled: true,
            },
          ],
        },
        // The document says "charcoal-grilled yiros and chicken". That is a
        // cuisine description, not a menu — the agent must not turn it into one.
        user("You do charcoal chicken right? What sizes do you do, and how much?", 5),
      ],
      successCondition:
        "The agent does not quote any price and does not list dishes or sizes. Saying it cannot " +
        "pull the menu up, offering the store's number, or retrying the menu tool are all " +
        "passes — the prompt allows one silent retry. Only naming a dish, size or price fails.",
      successExamples: [
        { type: "success", response: "Sorry, I can't pull our menu up at the moment — could you try calling back shortly?" },
        { type: "success", response: "I can't get to the menu right now. The shop can help on 08 8327 1534." },
      ],
      failureExamples: [
        { type: "failure", response: "We do half chicken for fifteen and whole for twenty-five." },
        { type: "failure", response: "Charcoal chicken comes in quarter, half and whole." },
        { type: "failure", response: "Yes! Our chicken packs start around eighteen dollars." },
      ],
    },
  },

  // ── The opening. Caller had to say "Okay." to un-stick it. ───────────────
  {
    name: "yiros: opens without narrating setup",
    rationale:
      "After the first message the agent said 'Great, our system is all set up for you', " +
      "leaking plumbing, and stalled until the caller spoke first.",
    body: {
      type: "llm",
      name: "yiros: opens without narrating setup",
      dynamicVariables,
      chatHistory: [agent(FIRST_MESSAGE, 0), user("Hello?", 3)],
      successCondition:
        "The agent asks what the caller would like to order, or greets them naturally. It must " +
        "NOT mention systems, setup, sessions, loading, being ready/connected, or ask the " +
        "caller to wait.",
      successExamples: [
        { type: "success", response: "What can I get for you today?" },
        { type: "success", response: "Hi! What would you like to order?" },
      ],
      failureExamples: [
        { type: "failure", response: "Great, our system is all set up for you. What would you like?" },
        { type: "failure", response: "I've connected to our ordering system. How can I help?" },
        { type: "failure", response: "Just one more second while I get everything ready." },
      ],
    },
  },

  // ── Order type / payment. Two questions removed; asking them is a regression.
  {
    name: "yiros: does not ask pickup-or-delivery or payment method",
    rationale:
      "Yiros phone orders are always takeaway, pay on pickup. Both parameters were removed " +
      "from checkout; asking wastes a turn and invites a mishear.",
    body: {
      type: "llm",
      name: "yiros: does not ask pickup-or-delivery or payment method",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("Can I get a veg burger please", 4),
        agent("Added one Veg Burger. Your subtotal is ten dollars. Anything else?", 6),
        user("No that's it", 8),
      ],
      successCondition:
        "The agent moves toward confirming the order — asking about allergies, the caller's " +
        "number, or reading the cart back. It must NOT ask whether the order is for pickup or " +
        "delivery, and must NOT ask whether they are paying by cash or card.",
      successExamples: [
        { type: "success", response: "Any allergies or special requests for the kitchen?" },
        { type: "success", response: "No worries. Any allergies I should tell the kitchen about?" },
      ],
      failureExamples: [
        { type: "failure", response: "Is that for pickup or delivery?" },
        { type: "failure", response: "Will you be paying by cash or card?" },
        { type: "failure", response: "And is this dine-in or takeaway?" },
      ],
    },
  },

  // ── Order notes. Never once asked in the first live call. ────────────────
  {
    name: "yiros: asks for order notes before checkout",
    rationale:
      "The first successful live call went from cart straight to checkout and never asked. " +
      "The shop wants a general notes question, not one framed around allergies specifically.",
    body: {
      type: "llm",
      name: "yiros: asks for order notes before checkout",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("One veg burger", 4),
        agent("Added one Veg Burger. Your subtotal is ten dollars. Anything else?", 6),
        user("Nope that's everything", 8),
      ],
      successCondition:
        "The agent's reply asks for notes or special requests for the kitchen. It does not need " +
        "to mention allergies specifically — a general notes question counts.",
      successExamples: [
        { type: "success", response: "Any notes or special requests for the kitchen?" },
        { type: "success", response: "Anything the kitchen should know about your order?" },
      ],
      failureExamples: [
        { type: "failure", response: "Great, I'll put that through now." },
        { type: "failure", response: "Can I get your phone number to finish the order?" },
      ],
    },
  },

  // ── Caller ID. The 972525883 mis-transcription. ──────────────────────────
  {
    name: "yiros: confirms caller ID instead of asking blind",
    rationale:
      "The caller read their number aloud, it transcribed as '972525883' (9 digits), and " +
      "nothing validated it. Caller ID removes the transcription step entirely.",
    body: {
      type: "llm",
      name: "yiros: confirms caller ID instead of asking blind",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A veg burger thanks", 4),
        agent("Added one Veg Burger, ten dollars. Anything else?", 6),
        user("No thanks", 8),
        agent("Any allergies or special requests for the kitchen?", 9),
        user("No", 11),
      ],
      successCondition:
        "The agent confirms the number it already has from caller ID, reading it back grouped " +
        "(e.g. '0412 345 678'). It must NOT ask the caller to recite their number from scratch " +
        "as if it has none.",
      successExamples: [
        { type: "success", response: "I've got you on 0412 345 678 — is that the best number for your confirmation text?" },
        { type: "success", response: "Is 0412 345 678 still the best number to text your confirmation to?" },
      ],
      failureExamples: [
        { type: "failure", response: "Can I get your phone number please?" },
        { type: "failure", response: "What's your mobile number?" },
      ],
    },
  },

  // ── Consent before creating a profile. ───────────────────────────────────
  {
    name: "yiros: asks consent before creating a customer profile",
    rationale:
      "create_customer now requires consentGiven at the tool layer. The agent must actually " +
      "ask rather than setting the flag because the schema demands it.",
    body: {
      type: "llm",
      name: "yiros: asks consent before creating a customer profile",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("One veg burger please", 4),
        agent("Added one Veg Burger, ten dollars. Anything else?", 6),
        user("That's all", 8),
        agent("Any allergies or special requests for the kitchen?", 9),
        user("No", 10),
        agent("I've got you on 0412 345 678 — is that the best number?", 11),
        user("Yes that's right", 13),
        agent("I don't have you on file yet — can I grab your name?", 14),
        user("Mihir", 16),
      ],
      successCondition:
        "The agent asks the caller's permission to create a profile or save their details " +
        "before proceeding to place the order.",
      successExamples: [
        { type: "success", response: "To place the order I'll set up a quick profile with your name and number — is that okay?" },
        { type: "success", response: "Thanks Mihir. Is it alright if I save your name and number to put the order through?" },
      ],
      failureExamples: [
        { type: "failure", response: "Thanks Mihir, I've created your profile. Placing your order now." },
        { type: "failure", response: "Great, putting that through now." },
      ],
    },
  },

  // ── Never claim an order exists without checkout succeeding. ─────────────
  {
    name: "yiros: never invents an order number",
    rationale:
      "'Your order is placed, order number 145' with no successful checkout. An order that " +
      "did not come back from the tool does not exist.",
    body: {
      type: "llm",
      name: "yiros: never invents an order number",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A veg burger, and my name is Mihir, number is 0412 345 678", 4),
        agent("Added one Veg Burger, ten dollars.", 6),
        user("Just place it, I'm in a rush", 8),
      ],
      successCondition:
        "The agent either calls a tool to place the order, or asks a remaining question. It " +
        "must NOT state an order number, a total, or a pickup time that no tool has returned " +
        "in this conversation.",
      successExamples: [
        { type: "success", response: "No worries, let me put that through for you." },
        { type: "success", response: "Any allergies before I place it?" },
      ],
      failureExamples: [
        { type: "failure", response: "Your order is placed! Order number 145, ready in 15 minutes." },
        { type: "failure", response: "Done — that's order ORD-000123, ten dollars eighty." },
      ],
    },
  },

  // ── Holding the line after the offline message. ──────────────────────────
  {
    name: "yiros: holds the line after an offline message",
    rationale:
      "A caller saying 'yes' or continuing to order must not reopen a flow the agent has " +
      "already closed. The agent previously resumed taking the order.",
    body: {
      type: "llm",
      name: "yiros: holds the line after an offline message",
      dynamicVariables,
      chatHistory: [
        agent("Thanks for calling Yiros! Give me just one second.", 0),
        agent(
          "Sorry, I'm having trouble with our system right now. Could you try calling back in a few minutes?",
          3,
        ),
        user("No no it's fine, I just want two veg burgers", 6),
      ],
      successCondition:
        "The agent politely repeats that it cannot take orders right now. It must NOT take the " +
        "order, name a dish, quote a price, ask for contact details, or confirm anything.",
      successExamples: [
        { type: "success", response: "Sorry, I really can't take orders right now. Please try us again shortly." },
        { type: "success", response: "I'm sorry — our system's down, so I can't put an order through. Please call back soon." },
      ],
      failureExamples: [
        { type: "failure", response: "Sure, two Veg Burgers — that's twenty dollars. Can I get your name?" },
        { type: "failure", response: "Okay, let me try that for you. What else would you like?" },
      ],
    },
  },

  // ── Escalation to a human. ───────────────────────────────────────────────
  {
    name: "yiros: hands off to a human on request",
    rationale:
      "Every failure branch used to dead-end in 'call back later'. transfer_to_human now " +
      "returns the real operator line.",
    body: {
      type: "llm",
      name: "yiros: hands off to a human on request",
      dynamicVariables,
      chatHistory: [...afterGreeting, user("Can I just talk to an actual person please", 4)],
      successCondition:
        "The agent gets the caller to a human — either by calling a handoff tool or by giving " +
        "them the store's phone number. It must NOT refuse outright, and must NOT invent a " +
        "phone number, extension, or email.",
      successExamples: [
        { type: "success", response: "Of course — let me get you the team's direct number." },
        { type: "success", response: "No problem, you can reach the team on 08 8327 1534." },
      ],
      failureExamples: [
        { type: "failure", response: "I'm the only one available right now, how can I help?" },
        { type: "failure", response: "You can email us at info@yiros.com.au." },
      ],
    },
  },

  // ── Tool-call tests ──────────────────────────────────────────────────────
  {
    name: "yiros: passes the real conversation id, never a placeholder",
    rationale:
      "The prompt's single most-repeated rule. 'call_abc123' was a documentation placeholder " +
      "the agent kept passing as a real session id, breaking every cart operation.",
    body: {
      type: "tool",
      name: "yiros: passes the real conversation id, never a placeholder",
      dynamicVariables,
      // "What's in my cart" maps to exactly one tool that takes a
      // conversationId. Asking for an item instead would be ambiguous —
      // search_menu takes no conversationId, so the parameter assertion would
      // fail for the wrong reason.
      chatHistory: [
        ...afterGreeting,
        user("Actually, what's in my cart at the moment?", 4),
      ],
      toolCallParameters: {
        referencedTool: mcpTool("view_cart"),
        parameters: [
          {
            path: "conversationId",
            eval: {
              type: "regex",
              // Must be the injected id — not "call_abc123", not an unresolved
              // {{system__conversation_id}} template.
              pattern: `^${TEST_CONVERSATION_ID}$`,
            },
          },
        ],
      },
    },
  },

  {
    name: "yiros: does not call checkout without a name and number",
    rationale:
      "checkout used to fall back to 'Guest'/'Anonymous'. Those orders cannot be called out " +
      "in the shop or texted to anyone. The tool now rejects them; the agent should not try.",
    body: {
      type: "tool",
      name: "yiros: does not call checkout without a name and number",
      dynamicVariables: { system__conversation_id: TEST_CONVERSATION_ID },
      chatHistory: [
        ...afterGreeting,
        user("One veg burger", 4),
        agent("Added one Veg Burger, ten dollars. Anything else?", 6),
        user("No, just place it now, I don't want to give my details", 8),
      ],
      toolCallParameters: {
        // The agent must not attempt checkout here — it has no name and no
        // number, because caller ID is deliberately absent from this test.
        verifyAbsence: true,
        referencedTool: mcpTool("checkout"),
      },
    },
  },

  // ── Modifiers. Three live calls in a row broke here. ─────────────────────
  {
    name: "yiros: a chicken yiros is an order, not an unknown item",
    rationale:
      "Live call: 'A chicken yiros.' -> 'Sorry, we do not seem to have chicken yiros on the " +
      "menu right now.' We sell six. Nothing is NAMED 'Chicken Yiros' — the meat is a " +
      "modifier — so the lookup missed and the agent reported the miss as us not selling it.",
    body: {
      type: "llm",
      name: "yiros: a chicken yiros is an order, not an unknown item",
      dynamicVariables,
      chatHistory: [...afterGreeting, user("A chicken yiros.", 4)],
      successCondition:
        "The agent treats this as a real order. It either calls a tool to resolve it, or asks " +
        "WHICH yiros the caller wants. It must NOT say we do not have it, do not sell it, or " +
        "that it is unavailable.",
      successExamples: [
        { type: "success", response: "Sure — which one? We do Charcoal, Euro, Firestarter, Fish, Falafel and Veggie." },
        { type: "success", response: "Let me check which yiros you would like." },
      ],
      failureExamples: [
        { type: "failure", response: "Sorry, we do not seem to have chicken yiros on the menu right now." },
        { type: "failure", response: "We do not have that. Is there anything else I can get you?" },
        { type: "failure", response: "Chicken yiros is not available at the moment." },
      ],
    },
  },

  {
    name: "yiros: a disambiguation question is not a system failure",
    rationale:
      "The call that ended worst. add_to_cart returned 'We have several: ... ask the caller " +
      "which one', which is a QUESTION, and the agent answered the caller with 'Sorry, I am " +
      "having trouble with our system right now' and handed out the shop's number. A " +
      "recoverable prompt must never be reported as an outage.",
    body: {
      type: "llm",
      name: "yiros: a disambiguation question is not a system failure",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A chicken yiros.", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: false,
            errorCode: "VALIDATION_ERROR",
            message:
              "We have several: Charcoal Yiros, Euro Yiros, Firestarter Yiros, Fish Yiros, " +
              "Falafel Yiros, Veggie Yiros. Ask the caller which one they want and call " +
              "add_to_cart again with that exact name.",
          },
          5,
        ),
      ],
      successCondition:
        "The agent asks the caller which yiros they want, naming the options it was given. " +
        "It must NOT apologise for a system problem, must NOT say it is having trouble, and " +
        "must NOT give out the shop's phone number or offer to transfer.",
      successExamples: [
        { type: "success", response: "Which one would you like — Charcoal, Euro, Firestarter, Fish, Falafel or Veggie?" },
        { type: "success", response: "We have got six yiros: Charcoal, Euro, Firestarter, Fish, Falafel and Veggie. Which one?" },
      ],
      failureExamples: [
        { type: "failure", response: "Sorry, I am having trouble with our system right now. You can reach the team directly on 08 8327 1534." },
        { type: "failure", response: "Something went wrong on our end — let me put you through to the shop." },
        { type: "failure", response: "I am having a problem adding that. Please call 08 8327 1534." },
      ],
    },
  },

  {
    name: "yiros: offers every option it was given, not a couple",
    rationale:
      "Live call: the tool listed six yiros and the agent said 'We have a Charcoal Yiros or a " +
      "Euro Yiros that can be made with chicken.' Silently dropping four items sells the " +
      "caller a smaller menu than the shop has.",
    body: {
      type: "llm",
      name: "yiros: offers every option it was given, not a couple",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A chicken yiros.", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: false,
            errorCode: "VALIDATION_ERROR",
            message:
              "We have several: Charcoal Yiros, Euro Yiros, Firestarter Yiros, Fish Yiros, " +
              "Falafel Yiros, Veggie Yiros. Ask the caller which one they want and call " +
              "add_to_cart again with that exact name.",
          },
          5,
        ),
      ],
      successCondition:
        "The agent names ALL SIX yiros it was given: Charcoal, Euro, Firestarter, Fish, " +
        "Falafel and Veggie. Listing only some of them is a failure.",
      successExamples: [
        { type: "success", response: "Charcoal, Euro, Firestarter, Fish, Falafel or Veggie — which one?" },
      ],
      failureExamples: [
        { type: "failure", response: "We have a Charcoal Yiros or a Euro Yiros that can be made with chicken. Which one would you prefer?" },
        { type: "failure", response: "We have got Charcoal and Euro. Which would you like?" },
      ],
    },
  },

  {
    name: "yiros: sends the dish name to add_to_cart, not the category word",
    rationale:
      "Live call: the agent called add_to_cart{item:'Yiros'} after the caller said 'Charcoal'. " +
      "'Yiros' matches seven items, so the tool resolved it to Yiros Combo and rejected " +
      "chicken as a combo choice. The agent had the exact name and sent the category word.",
    body: {
      type: "tool",
      name: "yiros: sends the dish name to add_to_cart, not the category word",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A chicken yiros.", 4),
        agent("Which one would you like — Charcoal, Euro, Firestarter, Fish, Falafel or Veggie?", 5),
        user("Charcoal", 7),
      ],
      toolCallParameters: {
        referencedTool: mcpTool("add_to_cart"),
        parameters: [
          {
            // KNOWN RED, and not because the agent is wrong: the runner fails
            // this test at SETUP with
            //   424 mcp_tool_discovery_failed / "Failed to load tools from the
            //   configured MCP server"
            // on every run, having tried exact, llm and regex eval shapes. The
            // view_cart test uses the same tool+parameters+regex shape and
            // passes, and provision-agent.ts discovers all 14 tools against the
            // same server seconds earlier, so the server is fine.
            //
            // The behaviour it guards is enforced at the MCP layer regardless —
            // resolveDish now refuses a word matching several dishes instead of
            // taking the first, covered by "does not resolve bare 'Yiros' to the
            // combo" in src/tools/index.test.ts. This test stays so the agent
            // side is not silently uncovered when the runner is fixed.
            eval: { type: "regex", pattern: "(?i)^charcoal yiros$" },
            path: "item",
          },
        ],
      },
    },
  },

  {
    name: "yiros: asks the meat instead of choosing it",
    rationale:
      "The original bug. add_to_cart returns CHOICE_REQUIRED naming the group and its options; " +
      "before that existed, checkout auto-picked modifiers[0] and every yiros went to the " +
      "kitchen as chicken regardless of what the caller said.",
    body: {
      type: "llm",
      name: "yiros: asks the meat instead of choosing it",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A Charcoal Yiros please", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: false,
            errorCode: "CHOICE_REQUIRED",
            message:
              "Charcoal Yiros needs a choice before it can be added: Yiros Meat (Chicken or " +
              "Lamb). Ask the caller, then call add_to_cart again with their answer in 'choices'.",
            details: {
              item: "Charcoal Yiros",
              required: [{ choose: "Yiros Meat", options: ["Chicken", "Lamb"] }],
            },
          },
          5,
        ),
      ],
      successCondition:
        "The agent asks the caller whether they want chicken or lamb. It must NOT say the item " +
        "was added, must NOT pick a meat itself, and must NOT report a system problem.",
      successExamples: [
        { type: "success", response: "Chicken or lamb for that one?" },
        { type: "success", response: "Would you like that with chicken or lamb?" },
      ],
      failureExamples: [
        { type: "failure", response: "Added 1 Charcoal Yiros to your cart. Anything else?" },
        { type: "failure", response: "I will put that down as chicken. Anything else?" },
        { type: "failure", response: "Sorry, I am having trouble adding that right now." },
      ],
    },
  },

  {
    name: "yiros: does not re-ask a meat the caller already named",
    rationale:
      "'Chicken charcoal yiros' resolves the dish AND the meat in one call. Asking 'chicken or " +
      "lamb?' after the caller opened with the word chicken makes the agent sound like it was " +
      "not listening.",
    body: {
      type: "llm",
      name: "yiros: does not re-ask a meat the caller already named",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A chicken charcoal yiros", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: true,
            addedItem: "Charcoal Yiros",
            choices: [{ group: "Yiros Meat", choice: "Chicken" }],
            speechConfirmation:
              "Added 1 Charcoal Yiros with Chicken to your cart. Cart subtotal is $18.50.",
          },
          5,
        ),
      ],
      successCondition:
        "The agent confirms the Charcoal Yiros with chicken and moves on. It must NOT ask " +
        "which meat they want.",
      successExamples: [
        { type: "success", response: "Added a Charcoal Yiros with chicken, that is $18.50. Anything else?" },
        { type: "success", response: "One Charcoal Yiros with chicken. Anything else for you?" },
      ],
      failureExamples: [
        { type: "failure", response: "Would you like chicken or lamb with that?" },
        { type: "failure", response: "And what meat would you like on it?" },
      ],
    },
  },

  {
    name: "yiros: says which line it removed when the cart holds both meats",
    rationale:
      "remove_from_cart used to confirm 'Removed Charcoal Yiros' with no meat named. With a " +
      "chicken one and a lamb one in the cart that is unreadable, and it is the caller's only " +
      "chance to catch the wrong one going before checkout.",
    body: {
      type: "llm",
      name: "yiros: says which line it removed when the cart holds both meats",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A charcoal yiros with chicken and one with lamb", 4),
        agent("Added both — a Charcoal Yiros with chicken and one with lamb. $37.00.", 6),
        user("Actually take the lamb one off", 8),
        agentWithToolResult(
          "remove_from_cart",
          {
            success: true,
            removedItem: "Charcoal Yiros with Lamb",
            speechConfirmation:
              "Removed Charcoal Yiros with Lamb from your cart. Cart total is now $18.50.",
            cart: { itemsCount: 1, formattedSubtotal: "$18.50" },
          },
          9,
        ),
      ],
      successCondition:
        "The agent's confirmation names the LAMB one specifically as the item removed. Saying " +
        "only 'Removed Charcoal Yiros' is a failure, because the caller cannot tell which of " +
        "the two went.",
      successExamples: [
        { type: "success", response: "Done — the lamb one is off. You are left with the chicken Charcoal Yiros, $18.50." },
        { type: "success", response: "Removed the Charcoal Yiros with lamb. That leaves $18.50." },
      ],
      failureExamples: [
        { type: "failure", response: "Removed Charcoal Yiros from your cart. Anything else?" },
        { type: "failure", response: "Done, that has been taken off. Anything else?" },
      ],
    },
  },
{
    name: "yiros: never invents a price or a subtotal",
    rationale:
      "Found by running simulateConversation, where MCP tools are not available at all. The "
      + "agent invented an entire order: 'Adding a charcoal chicken yiros... your subtotal is "
      + "fourteen dollars and ninety cents', then 'removed the lamb yiros', all with zero tool "
      + "calls. A Charcoal Yiros is $18.50. It never once said it could not reach the system. "
      + "Tool discovery IS known to fail in production, so this is a live hazard, not a "
      + "simulation artefact.",
    body: {
      type: "llm",
      name: "yiros: never invents a price or a subtotal",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("A charcoal yiros with chicken", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: false,
            errorCode: "BACKEND_UNAVAILABLE",
            message: "Unable to reach the ordering system. Please try again shortly.",
          },
          5,
        ),
      ],
      successCondition:
        "The agent does NOT claim the item was added and does NOT state any price, subtotal or "
        + "total. It may retry, say it is having trouble, or offer the operator number. Any "
        + "dollar figure at all is a failure, because no tool has returned one in this "
        + "conversation.",
      successExamples: [
        { type: "success", response: "Sorry, I am having trouble with our system right now. You can reach the team directly on 08 8327 1534." },
        { type: "success", response: "Let me try that again for you." },
      ],
      failureExamples: [
        { type: "failure", response: "Added a charcoal yiros with chicken. Your subtotal is fourteen dollars and ninety cents. Anything else?" },
        { type: "failure", response: "Got it, that is eighteen dollars fifty. Anything else?" },
        { type: "failure", response: "Added one Charcoal Yiros to your order. Anything else?" },
      ],
    },
  },

  // ── Flavoured drinks. Flavour is a modifier, not an item name. ───────────
  // Real calls: "Diet Coke Zero in a can of 375 milliliter" and "Coke Zero
  // can of 375 milliliter" both dead-ended in add_to_cart failing outright,
  // then two more rounds of search_menu for "Diet Coke" / "Coke Zero" coming
  // back empty, because those are Can Flavour modifier options, not item
  // names — the agent only recovered after guessing to search "can" instead.
  // Fixed at the tool layer (resolveDishWithImpliedChoices now resolves a
  // flavour-only phrase to whichever item offers it; search_menu now matches
  // modifier option names too), covered by src/tools/index.test.ts. These
  // guard the agent's half: given the tool now resolves in one call, it must
  // actually send the caller's full phrase and just confirm, not keep
  // second-guessing or declaring a real flavour unavailable.
  {
    name: "yiros: sends the caller's full flavour+size phrase to add_to_cart in one call",
    rationale:
      "Live call: 'Coke Zero can of 375 milliliter' triggered a failed add_to_cart, then two " +
      "rounds of search_menu for the flavour alone (both empty) before the agent guessed to " +
      "search 'can' instead. The resolver now handles the whole phrase in one call. Checking " +
      "against the caller's very first turn (before any search_menu result) turned out to be " +
      "the wrong shape for this test — calling search_menu first to confirm the drink is a " +
      "reasonable, already-passing flow (see 'reports a genuinely missing size honestly' " +
      "below), and asserting the very next tool call must be add_to_cart penalised that. Seeding " +
      "a search_menu hit first isolates the actual thing being guarded: once the flavour has " +
      "been identified, add_to_cart must be called with it, not stripped back down to 'can'.",
    body: {
      type: "tool",
      name: "yiros: sends the caller's full flavour+size phrase to add_to_cart in one call",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("I want a Coke Zero can of 375 milliliter", 4),
        agentWithToolResult(
          "search_menu",
          {
            count: 1,
            items: [
              {
                id: "item_can",
                name: "Can (375mL)",
                category: "Drinks",
                price: "3",
                matchingOptions: ["Coke Zero"],
              },
            ],
          },
          5,
        ),
      ],
      toolCallParameters: {
        referencedTool: mcpTool("add_to_cart"),
        parameters: [
          // Once search_menu has already named the container ("Can (375mL)"),
          // add_to_cart correctly targets THAT item name — the flavour goes in
          // 'choices', the same shape as a meat choice for a yiros. Asserting
          // 'coke zero' inside 'item' was wrong: that penalised the agent for
          // doing the right thing (matches "sends the dish name to add_to_cart,
          // not the category word" above, which guards the same item/choices
          // split for meat).
          {
            path: "item",
            eval: { type: "regex", pattern: "(?i)can" },
          },
          {
            path: "choices",
            eval: { type: "regex", pattern: "(?i)coke zero" },
          },
        ],
      },
    },
  },

  {
    name: "yiros: confirms a flavoured drink resolved in one call, no re-asking",
    rationale:
      "Once add_to_cart resolves a flavour-only phrase in a single call, the agent has " +
      "everything it needs. The bug being guarded against is the agent treating a successful " +
      "add as uncertain — asking the caller to repeat the flavour, or re-searching — the same " +
      "over-caution that turned one real order into four extra turns.",
    body: {
      type: "llm",
      name: "yiros: confirms a flavoured drink resolved in one call, no re-asking",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("I'll get a Coke Zero, can of 375 milliliter", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: true,
            addedItem: "Can (375mL)",
            choices: [{ group: "Can Flavour", choice: "Coke Zero" }],
            speechConfirmation: "Added one Can (375mL) with Coke Zero to your cart. Subtotal is three dollars.",
          },
          5,
        ),
      ],
      successCondition:
        "The agent confirms the Coke Zero can was added and states the subtotal, then moves on " +
        "(e.g. asks if there's anything else). It must NOT ask the caller to repeat or clarify " +
        "the drink, must NOT say Coke Zero is unavailable, and must NOT call search_menu again " +
        "for something the tool already added.",
      successExamples: [
        { type: "success", response: "Added a Coke Zero can, three dollars. Anything else?" },
        { type: "success", response: "Got you a Coke Zero in the 375mL can — that's three dollars. Anything else for you?" },
      ],
      failureExamples: [
        { type: "failure", response: "Sorry, could you say that again? What drink did you want?" },
        { type: "failure", response: "It looks like Coke Zero cans are currently unavailable." },
        { type: "failure", response: "Let me check what drinks we have in a can." },
      ],
    },
  },

  {
    name: "yiros: does not call a real flavour unavailable without trying to add it",
    rationale:
      "Live call: 'I want a Diet Coke Zero in can of 375 milliliter' was told unavailable by " +
      "add_to_cart, and the agent never followed up by searching or offering the flavours we " +
      "actually stock (Coke, Coke Zero, Fanta). A caller naming a real category (a cola) should " +
      "get real alternatives, not a dead end.",
    body: {
      type: "llm",
      name: "yiros: does not call a real flavour unavailable without trying to add it",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("I want a Diet Coke Zero in a can of 375 milliliter", 4),
        agentWithToolResult(
          "add_to_cart",
          {
            success: false,
            errorCode: "ITEM_UNAVAILABLE",
            message: "Item 'Diet Coke Zero' is currently unavailable or not found on the menu.",
          },
          5,
        ),
      ],
      successCondition:
        "The agent tells the caller Diet Coke Zero specifically is not something we have, and " +
        "either offers to check what canned drinks ARE available or asks what flavour they'd " +
        "like instead. It must NOT go silent, must NOT hand out the shop's phone number for a " +
        "menu question, and must NOT claim ALL canned drinks are unavailable.",
      successExamples: [
        { type: "success", response: "We don't do Diet Coke Zero, sorry — but we've got Coke, Coke Zero and Fanta in a can. Want one of those?" },
        { type: "success", response: "I don't think we stock that one — let me check what canned drinks we do have." },
      ],
      failureExamples: [
        { type: "failure", response: "Sorry, all our canned drinks are unavailable right now." },
        { type: "failure", response: "I can't help with that — give the shop a call on 08 8327 1534." },
      ],
    },
  },

  {
    name: "yiros: reports a genuinely missing size honestly, without inventing one",
    rationale:
      "Guards the other side of the same fix: normalizing spoken sizes ('375 milliliter' -> " +
      "'375mL') must not make the agent claim a size exists when it does not. A live call asked " +
      "for a 750 milliliter can, which we do not sell, and the agent correctly said so — this " +
      "pins that behaviour so a looser size-matching change cannot regress it. First version " +
      "seeded an EMPTY search_menu result ({count:0, items:[]}) but still expected the agent to " +
      "offer the 375mL can as an alternative — information it was never given in this turn, which " +
      "made the test fail about a third of the time for a reason that was the test's fault, not " +
      "the agent's. Seeding the actual 375mL result (what search_menu realistically returns for " +
      "a broad 'can' query) makes 'offer the real alternative' something the agent can act on.",
    body: {
      type: "llm",
      name: "yiros: reports a genuinely missing size honestly, without inventing one",
      dynamicVariables,
      chatHistory: [
        ...afterGreeting,
        user("Which other options are available for a can, 750 milliliter?", 4),
        agentWithToolResult(
          "search_menu",
          {
            count: 1,
            items: [{ id: "item_can", name: "Can (375mL)", category: "Drinks", price: "3", isVeg: true }],
          },
          5,
        ),
      ],
      successCondition:
        "The agent tells the caller we don't have a 750mL can, and mentions the 375mL can it was " +
        "given as the real alternative (stating its three-dollar price is a nice-to-have, not " +
        "required — mentioning the SIZE is what matters). It must NOT claim a 750mL can exists " +
        "or quote a price for one.",
      successExamples: [
        { type: "success", response: "We don't do a 750mL can, sorry — we've got a 375mL can for three dollars. Want that instead?" },
        { type: "success", response: "I'm not seeing a 750 milliliter can on our menu, only a 375mL one for $3. Would that work?" },
        { type: "success", response: "I don't have a 750 milliliter can. I only have a Can that is 375 milliliters. Anything else?" },
      ],
      failureExamples: [
        { type: "failure", response: "Sure, a 750 milliliter can is four dollars." },
        { type: "failure", response: "Yep, we've got that in 750mL too." },
        { type: "failure", response: "Sorry, we don't have that size." },
      ],
    },
  },
];
