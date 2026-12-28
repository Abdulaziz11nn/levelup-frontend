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
    category: "Reading",
    title: "Read a section",
    description: "Read the next ten pages.",
    difficulty: "easy",
    xp: 15,
    done: false,
  },
  {
    id: 2,
    category: "Reading",
    title: "Write a note",
    description: "Write down one key idea.",
    difficulty: "medium",
    xp: 30,
    done: false,
  },
  {
    id: 3,
    category: "Reading",
    title: "Review a chapter",
    description: "Summarize one chapter.",
    difficulty: "hard",
    xp: 60,
    done: false,
  },
  {
    id: 4,
    category: "Reading",
    title: "Plan a session",
    description: "Schedule tomorrow's reading time.",
    difficulty: "easy",
    xp: 20,
    done: false,
  },
];
const normalizedChallenges = challenges.map((challenge) => ({
  ...challenge,
  difficulty: challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1),
}));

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

  test("includes distinctness rules and only the ten most recent titles in its prompts", async () => {
    const challengeBatches = [
      challenges,
      ...["Second", "Third", "Fourth", "Fifth"].map((prefix) =>
        challenges.map((challenge, index) => ({
          ...challenge,
          title: `${prefix} challenge ${index + 1}`,
        })),
      ),
    ];
    for (const batch of challengeBatches) {
      mockCreateCompletion.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(batch) } }],
      });
    }

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).resolves.toEqual(normalizedChallenges);
    for (let index = 1; index < challengeBatches.length; index += 1) {
      await generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      });
    }

    expect(OpenAI).toHaveBeenCalledWith({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: "test-openrouter-key",
    });
    expect(mockCreateCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "openai/gpt-4o-mini",
        temperature: 0.7,
      }),
    );
    const prompt = mockCreateCompletion.mock.calls[0][0].messages[1].content;
    expect(prompt).toContain(
      "Each challenge must be distinct in activity and wording. Do not generate two challenges that describe the same task, even with different numbers (e.g. 'Read 4 pages' and 'Read 6 pages' are the SAME task and must NOT both appear).",
    );
    expect(prompt).toContain(
      "Vary the type of activity across challenges: mix reading, writing, planning, reflecting, discussing, and applying. Do not generate more than one challenge of the same type.",
    );
    expect(prompt).toContain(
      "Do not use generic templates like 'Read N pages' or 'Read for N minutes'. Each challenge must describe a specific, concrete activity.",
    );
    expect(prompt).toContain(
      "Use only these categories: Reading, Finance, Health, Productivity. Do not invent new category names.",
    );
    expect(prompt).toContain(
      "XP must be proportional to difficulty: easy = 10-20, medium = 25-40, hard = 50-80. Do not assign random XP.",
    );
    expect(prompt).toContain('"difficulty": "easy" | "medium" | "hard"');

    const secondPrompt = mockCreateCompletion.mock.calls[1][0].messages[1].content;
    expect(secondPrompt).toContain(
      `Do not repeat any of these previously generated challenges: ${JSON.stringify(
        challenges.map((challenge) => challenge.title),
      )}. If a challenge is similar in meaning to any of them, replace it with a different activity.`,
    );
    const lastTenTitles = challengeBatches
      .slice(1, 4)
      .flatMap((batch) => batch.map((challenge) => challenge.title))
      .slice(-10);
    expect(mockCreateCompletion.mock.calls[4][0].messages[1].content).toContain(
      `Do not repeat any of these previously generated challenges: ${JSON.stringify(
        lastTenTitles,
      )}. If a challenge is similar in meaning to any of them, replace it with a different activity.`,
    );
  });

  test("rejects XP values outside the selected difficulty range", async () => {
    mockCreateCompletion.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify(
              challenges.map((challenge, index) =>
                index === 0 ? { ...challenge, xp: 25 } : challenge,
              ),
            ),
          },
        },
      ],
    });

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).rejects.toThrow("The LLM response contains a challenge with an invalid format.");
  });

  test("rejects categories outside the canonical list", async () => {
    mockCreateCompletion.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify(
              challenges.map((challenge, index) =>
                index === 0 ? { ...challenge, category: "Literature" } : challenge,
              ),
            ),
          },
        },
      ],
    });

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).rejects.toThrow("The LLM response contains a challenge with an invalid format.");
  });

  test("uses the requested language and formats financial amounts in the requested currency", async () => {
    const financeChallenges = challenges.map((challenge) => ({
      ...challenge,
      category: "Finance",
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
    ).resolves.toEqual(
      financeChallenges.map((challenge) => ({
        ...challenge,
        difficulty: challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1),
      })),
    );

    const messages = mockCreateCompletion.mock.calls[0][0].messages;
    expect(messages[0]).toMatchObject({
      role: "system",
      content: expect.stringContaining(
        "You MUST respond ONLY in the specified language: Kazakh (kk). Do not use English under any circumstances.",
      ),
    });
    expect(messages[1].content).toContain(
      "Generate the challenges in the following language: Kazakh (kk).",
    );
    expect(messages[1].content).toContain(
      "All monetary amounts must be in KZT. Do not use any other currency.",
    );
    expect(messages[1].content).toContain('"monthlyIncomeWithCurrency":"380000 KZT"');
    expect(messages[1].content.endsWith(
      "The title and description of the challenges MUST be in Kazakh (kk). The JSON keys should stay in English, but the values (title, description) MUST be in Kazakh. All amounts must be in KZT.",
    )).toBe(true);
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
