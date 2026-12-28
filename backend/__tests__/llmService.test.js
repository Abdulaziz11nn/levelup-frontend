const mockCreateCompletion = jest.fn();
const mockDbQuery = jest.fn();
const mockDbConnect = jest.fn();
const mockDbClientQuery = jest.fn();
const mockDbClientRelease = jest.fn();

jest.mock("openai", () =>
  jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: (...args) => mockCreateCompletion(...args),
      },
    },
  })),
);

jest.mock("../db", () => ({
  query: (...args) => mockDbQuery(...args),
  connect: (...args) => mockDbConnect(...args),
}));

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
    mockDbQuery.mockReset();
    mockDbQuery.mockResolvedValue({ rows: [] });
    mockDbClientQuery.mockReset();
    mockDbClientQuery.mockImplementation((query, values) => {
      if (query.includes("INSERT INTO recent_challenges")) {
        return { rowCount: values[0].length, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    });
    mockDbClientRelease.mockReset();
    mockDbConnect.mockReset();
    mockDbConnect.mockResolvedValue({
      query: (...args) => mockDbClientQuery(...args),
      release: mockDbClientRelease,
    });
    process.env.GROQ_API_KEY = "test-openrouter-key";
  });

  afterAll(() => {
    if (originalApiKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalApiKey;
    }
  });

  test("loads recent titles from PostgreSQL, adds prompt rules, and saves generated titles", async () => {
    const recentChallenges = Array.from({ length: 50 }, (_, index) => ({
      title: `Recent challenge ${index + 1}`,
      normalized_title: `recent challenge ${index + 1}`,
    }));
    mockDbQuery.mockResolvedValueOnce({ rows: recentChallenges });
    mockCreateCompletion.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(challenges) } }],
    });

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).resolves.toEqual(normalizedChallenges);

    expect(OpenAI).toHaveBeenCalledWith({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: "test-openrouter-key",
    });
    expect(mockCreateCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "openai/gpt-4o-mini",
        temperature: 0.9,
      }),
    );
    const prompt = mockCreateCompletion.mock.calls[0][0].messages[1].content;
    expect(prompt).toContain(
      "Do not repeat any challenge from the last 50 generations. This includes challenges with the same meaning but different numbers (e.g. 'Read 4 pages' and 'Read 6 pages' are the SAME challenge).",
    );
    expect(prompt).toContain(
      "Use only these categories: Reading, Finance, Health, Productivity. Do not invent new category names.",
    );
    expect(prompt).toContain(
      "XP must be proportional to difficulty: easy = 10-20, medium = 25-40, hard = 50-80. Do not assign random XP.",
    );
    expect(prompt).toContain('"difficulty": "easy" | "medium" | "hard"');
    expect(prompt).toContain(
      `Previously generated challenge titles to exclude: ${JSON.stringify(
        recentChallenges.map((challenge) => challenge.title),
      )}. Do not generate any task with the same meaning.`,
    );
    expect(prompt).toMatch(/Generation seed: [a-z0-9]*/);
    expect(mockDbQuery).toHaveBeenCalledTimes(1);
    expect(mockDbQuery).toHaveBeenCalledWith(
      expect.stringContaining("SELECT title, normalized_title FROM recent_challenges"),
      [50],
    );
    expect(mockDbClientQuery).toHaveBeenNthCalledWith(1, "BEGIN");
    expect(mockDbClientQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("INSERT INTO recent_challenges"),
      [
        challenges.map((challenge) => challenge.title),
        ["read a section", "write a note", "review a chapter", "plan a session"],
      ],
    );
    expect(mockDbClientQuery).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("DELETE FROM recent_challenges"),
      [50],
    );
    expect(mockDbClientQuery).toHaveBeenNthCalledWith(4, "COMMIT");
  });

  test("normalizes numbers, punctuation, and Russian word endings before persistence", async () => {
    const generatedChallenges = challenges.map((challenge, index) =>
      index === 0
        ? { ...challenge, title: "Прочитать 4 страницы!" }
        : challenge,
    );
    mockCreateCompletion.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(generatedChallenges) } }],
    });

    await generateChallenges({
      goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
    });

    expect(mockDbClientQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("INSERT INTO recent_challenges"),
      [
        generatedChallenges.map((challenge) => challenge.title),
        [
          "прочитать страниц",
          "write a note",
          "review a chapter",
          "plan a session",
        ],
      ],
    );
  });

  test("seeds the recent history table from existing challenges on first use", async () => {
    mockDbQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          { title: "Прочитать 4 страницы" },
          { title: "Прочитать 6 страниц" },
        ],
      });
    mockCreateCompletion.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify(challenges) } }],
    });

    await generateChallenges({
      goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
    });

    expect(mockCreateCompletion.mock.calls[0][0].messages[1].content).toContain(
      'Previously generated challenge titles to exclude: ["Прочитать 4 страницы"]',
    );
    expect(mockDbClientQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("INSERT INTO recent_challenges"),
      [["Прочитать 4 страницы"], ["прочитать страниц"]],
    );
  });

  test("retries a title with matching normalized meaning before saving", async () => {
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ title: "Прочитать 4 страницы", normalized_title: "прочитать страниц" }],
    });
    const repeatedChallenges = challenges.map((challenge, index) =>
      index === 0 ? { ...challenge, title: "Прочитать 6 страниц" } : challenge,
    );
    const replacementActivities = [
      "Different reading activity",
      "Different writing activity",
      "Different planning activity",
      "Different reflection activity",
    ];
    const replacementChallenges = challenges.map((challenge, index) => ({
      ...challenge,
      title: replacementActivities[index],
    }));
    mockCreateCompletion
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(repeatedChallenges) } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(replacementChallenges) } }],
      });

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).resolves.toEqual(
      replacementChallenges.map((challenge) => ({
        ...challenge,
        difficulty: challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1),
      })),
    );

    expect(mockCreateCompletion).toHaveBeenCalledTimes(2);
    expect(mockCreateCompletion.mock.calls[1][0].messages[1].content).toContain(
      "The previous response repeated these tasks: [\"Прочитать 6 страниц\"]. Regenerate the full list with different activities.",
    );
    expect(mockDbClientQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("INSERT INTO recent_challenges"),
      [
        replacementChallenges.map((challenge) => challenge.title),
        replacementActivities.map((title) => title.toLowerCase()),
      ],
    );
  });

  test("refreshes history and retries when another request wins a title insert", async () => {
    mockDbQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ title: "Read 4 pages", normalized_title: "read pages" }],
      });
    const repeatedChallenges = challenges.map((challenge, index) =>
      index === 0 ? { ...challenge, title: "Read 6 pages" } : challenge,
    );
    const replacementActivities = [
      "Different reading activity",
      "Different writing activity",
      "Different planning activity",
      "Different reflection activity",
    ];
    const replacementChallenges = challenges.map((challenge, index) => ({
      ...challenge,
      title: replacementActivities[index],
    }));
    mockCreateCompletion
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(challenges) } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(repeatedChallenges) } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify(replacementChallenges) } }],
      });

    let insertAttempts = 0;
    mockDbClientQuery.mockImplementation((query, values) => {
      if (query.includes("INSERT INTO recent_challenges")) {
        insertAttempts += 1;
        const rowCount =
          insertAttempts === 1 ? values[0].length - 1 : values[0].length;
        return { rowCount, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    });

    await expect(
      generateChallenges({
        goal: { type: "book", bookTitle: "Example", totalPages: 100, deadlineDays: 10 },
      }),
    ).resolves.toEqual(
      replacementChallenges.map((challenge) => ({
        ...challenge,
        difficulty: challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1),
      })),
    );

    expect(mockCreateCompletion).toHaveBeenCalledTimes(3);
    expect(mockDbClientQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(mockCreateCompletion.mock.calls[2][0].messages[1].content).toContain(
      'Previously generated challenge titles to exclude: ["Read 4 pages","Read 6 pages"]',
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
