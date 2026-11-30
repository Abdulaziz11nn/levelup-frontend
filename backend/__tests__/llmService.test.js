const mockCreateCompletion = jest.fn();

jest.mock("openai", () =>
  jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: (...args) => mockCreateCompletion(...args),
      },
    },
  })),
);

const OpenAI = require("openai");
const { generateChallenge, generateChallenges } = require("../llmService");

const originalApiKey = process.env.GROQ_API_KEY;
const challenges = [
  {
    id: 1,
    category: "READING",
    title: "Read a section",
    description: "Read the next ten pages.",
    difficulty: "Easy",
    xp: 10,
    done: false,
  },
  {
    id: 2,
    category: "READING",
    title: "Write a note",
    description: "Write down one key idea.",
    difficulty: "Medium",
    xp: 20,
    done: false,
  },
  {
    id: 3,
    category: "BOOK",
    title: "Review a chapter",
    description: "Summarize one chapter.",
    difficulty: "Hard",
    xp: 30,
    done: false,
  },
  {
    id: 4,
    category: "READING",
    title: "Plan a session",
    description: "Schedule tomorrow's reading time.",
    difficulty: "Easy",
    xp: 10,
    done: false,
  },
];

describe("OpenRouter LLM service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GROQ_API_KEY = "test-openrouter-key";
  });

  afterAll(() => {
    if (originalApiKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalApiKey;
    }
  });

  test("requests OpenRouter and returns the existing challenges JSON format", async () => {
    mockCreateCompletion.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(challenges) } }],
    });

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).resolves.toEqual(challenges);

    expect(OpenAI).toHaveBeenCalledWith({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: "test-openrouter-key",
    });
    expect(mockCreateCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "meta-llama/llama-3.1-8b-instruct",
        temperature: 0.7,
      }),
    );
  });

  test("uses the requested language and formats financial amounts in the requested currency", async () => {
    const financeChallenges = challenges.map((challenge) => ({
      ...challenge,
      category: "SAVINGS",
    }));
    mockCreateCompletion.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(financeChallenges) } }],
    });

    await expect(
      generateChallenges({
        goal: {
          type: "finance",
          monthlyIncome: 380000,
          monthlyIncomeCurrency: "KZT",
          savingsGoal: 50000,
          savingsGoalCurrency: "KZT",
          mainSpendingProblem: "Impulse purchases",
        },
        language: "kk",
        currency: "KZT",
      }),
    ).resolves.toEqual(financeChallenges);

    const prompt = mockCreateCompletion.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain(
      "Generate the challenges in the following language: Kazakh (kk).",
    );
    expect(prompt).toContain(
      "All monetary amounts must be in KZT. Do not use any other currency.",
    );
    expect(prompt).toContain('"monthlyIncomeWithCurrency":"380000 KZT"');
  });

  test("preserves the single-challenge response format", async () => {
    mockCreateCompletion.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: "Take a walk",
              description: "Walk outside for fifteen minutes.",
              duration_min: 15,
              difficulty: "easy",
            }),
          },
        },
      ],
    });

    await expect(generateChallenge("Be more active", "beginner")).resolves.toEqual({
      title: "Take a walk",
      description: "Walk outside for fifteen minutes.",
      duration_min: 15,
      difficulty: "easy",
    });
  });
});
