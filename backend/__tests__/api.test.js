jest.mock("../llmService", () => ({
  generateChallenge: jest.fn(),
  generateChallenges: jest.fn(),
}));

jest.mock("../db", () => ({
  query: jest.fn(),
  connect: jest.fn(),
}));

const request = require("supertest");
const app = require("../server");
const { generateChallenge, generateChallenges } = require("../llmService");
const pool = require("../db");

describe("POST /api/challenges", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("forwards the selected language and currency to challenge generation", async () => {
    const goal = {
      type: "finance",
      monthlyIncome: 380000,
      monthlyIncomeCurrency: "KZT",
      savingsGoal: 50000,
      savingsGoalCurrency: "KZT",
      mainSpendingProblem: "Impulse purchases",
    };
    const challenge = {
      id: 1,
      category: "SAVINGS",
      title: "Track spending",
      description: "Record each purchase today.",
      difficulty: "Easy",
      xp: 10,
      done: false,
    };
    const client = {
      query: jest.fn(),
      release: jest.fn(),
    };
    let nextId = 1;
    client.query.mockImplementation(async (query) => {
      if (query.includes("INSERT INTO challenges")) {
        return { rows: [{ id: nextId++, is_completed: false }] };
      }
      return { rows: [] };
    });
    pool.connect.mockResolvedValue(client);
    generateChallenges.mockResolvedValue([challenge]);

    const response = await request(app)
      .post("/api/challenges")
      .send({ goal, language: "kk", currency: "KZT" });

    expect(response.status).toBe(200);
    expect(generateChallenges).toHaveBeenCalledWith({
      goal,
      language: "kk",
      currency: "KZT",
    });
    expect(response.body[0]).toMatchObject({
      title: challenge.title,
      id: 1,
      done: false,
    });
    expect(client.release).toHaveBeenCalled();
  });

  test("rejects unsupported currencies", async () => {
    const response = await request(app)
      .post("/api/challenges")
      .send({
        goal: { type: "finance" },
        language: "kk",
        currency: "BTC",
      });

    expect(response.status).toBe(400);
    expect(generateChallenges).not.toHaveBeenCalled();
  });
});

describe("POST /api/challenge", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("generates and saves a challenge", async () => {
    generateChallenge.mockResolvedValue({
      title: "Take a walk",
      description: "Walk outside for 15 minutes.",
      duration_min: 15,
      difficulty: "easy",
    });
    pool.query.mockResolvedValue({
      rows: [{ id: 12, is_completed: false, created_at: "2026-11-08T12:00:00Z" }],
    });

    const response = await request(app)
      .post("/api/challenge")
      .send({ goal: "Be more active", level: "beginner" });

    expect([200, 201]).toContain(response.status);
    expect(response.body.challenge).toMatchObject({
      title: "Take a walk",
      description: "Walk outside for 15 minutes.",
      duration_min: 15,
      difficulty: "easy",
      id: 12,
    });
    expect(generateChallenge).toHaveBeenCalledWith("Be more active", "beginner");
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO challenges"),
      ["Take a walk", "Walk outside for 15 minutes.", 15, "easy"],
    );
  });
});
