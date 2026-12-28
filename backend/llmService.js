const OpenAI = require("openai");

const XP_RANGE_BY_DIFFICULTY = {
  easy: { min: 10, max: 20 },
  medium: { min: 25, max: 40 },
  hard: { min: 50, max: 80 },
};
const CLIENT_DIFFICULTY_BY_PROMPT_DIFFICULTY = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};
const CHALLENGE_CATEGORIES = new Set([
  "Reading",
  "Finance",
  "Health",
  "Productivity",
]);
const OPENROUTER_MODEL = "openai/gpt-4o-mini";
const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const GOAL_CATEGORY_TERMS = {
  fitness: ["health"],
  book: ["reading"],
  finance: ["finance"],
  habit: ["health", "productivity"],
};
const LANGUAGE_NAMES = {
  en: "English",
  ru: "Russian",
  pl: "Polish",
  kk: "Kazakh",
  kz: "Kazakh",
};
const MAX_RECENT_CHALLENGE_TITLES = 10;
const recentChallengeTitles = [];
let client;

function rememberChallengeTitles(challenges) {
  recentChallengeTitles.push(
    ...challenges.map((challenge) => challenge.title.trim()),
  );
  if (recentChallengeTitles.length > MAX_RECENT_CHALLENGE_TITLES) {
    recentChallengeTitles.splice(
      0,
      recentChallengeTitles.length - MAX_RECENT_CHALLENGE_TITLES,
    );
  }
}

function getClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured.");
  }

  if (!client) {
    client = new OpenAI({
      baseURL: OPENROUTER_BASE_URL,
      apiKey,
    });
  }

  return client;
}

function findGoalCategoryMismatches(challenges, goalType) {
  const allowedTerms = GOAL_CATEGORY_TERMS[goalType];
  return challenges.filter((challenge) => {
    const categoryTerms = challenge.category.toLowerCase().split(/[^a-z0-9]+/);
    return !allowedTerms.some((term) => categoryTerms.includes(term));
  });
}

function parseChallenges(content) {
  if (typeof content !== "string" || content.trim() === "") {
    throw new Error("The LLM returned an empty response.");
  }

  let jsonText = content.trim();
  const fencedJson = jsonText.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedJson) {
    jsonText = fencedJson[1].trim();
  } else if (!jsonText.startsWith("[")) {
    const start = jsonText.indexOf("[");
    const end = jsonText.lastIndexOf("]");
    if (start !== -1 && end > start) {
      jsonText = jsonText.slice(start, end + 1);
    }
  }

  let challenges;
  try {
    challenges = JSON.parse(jsonText);
  } catch {
    throw new Error("The LLM returned invalid JSON.");
  }

  if (!Array.isArray(challenges) || challenges.length < 4 || challenges.length > 6) {
    throw new Error("The LLM response must be an array of 4 to 6 challenges.");
  }

  const valid = challenges.every((challenge) => {
    return (
      challenge !== null &&
      typeof challenge === "object" &&
      !Array.isArray(challenge) &&
      Number.isInteger(challenge.id) &&
      typeof challenge.category === "string" &&
      CHALLENGE_CATEGORIES.has(challenge.category) &&
      typeof challenge.title === "string" &&
      challenge.title.trim() !== "" &&
      typeof challenge.description === "string" &&
      challenge.description.trim() !== "" &&
      Object.hasOwn(XP_RANGE_BY_DIFFICULTY, challenge.difficulty) &&
      Number.isInteger(challenge.xp) &&
      challenge.xp >= XP_RANGE_BY_DIFFICULTY[challenge.difficulty].min &&
      challenge.xp <= XP_RANGE_BY_DIFFICULTY[challenge.difficulty].max &&
      challenge.done === false
    );
  });

  if (!valid) {
    throw new Error("The LLM response contains a challenge with an invalid format.");
  }

  return challenges.map((challenge) => ({
    ...challenge,
    difficulty: CLIENT_DIFFICULTY_BY_PROMPT_DIFFICULTY[challenge.difficulty],
  }));
}

function calculateBmr({ weightKg, heightCm, age, sex }) {
  const normalizedSex = String(sex || "").toLowerCase();
  if (
    ![weightKg, heightCm, age].every(
      (value) => Number.isFinite(value) && value > 0,
    ) ||
    !["male", "female"].includes(normalizedSex)
  ) {
    throw new Error("Invalid values for BMR calculation.");
  }

  return (
    10 * weightKg +
    6.25 * heightCm -
    5 * age +
    (normalizedSex === "male" ? 5 : -161)
  );
}

async function generateChallenges(userData) {
  const openRouter = getClient();

  const goal = userData?.goal;
  if (!goal || typeof goal !== "object" || Array.isArray(goal)) {
    throw new Error("A goal object is required.");
  }
  const languageCode = String(userData?.language || "en")
    .split(/[-_]/, 1)[0]
    .toLowerCase();
  const languageName = LANGUAGE_NAMES[languageCode] || LANGUAGE_NAMES.en;
  const requestedCurrency = userData?.currency;
  const currency =
    typeof requestedCurrency === "string" &&
    ["USD", "EUR", "PLN", "KZT", "RUB"].includes(requestedCurrency)
      ? requestedCurrency
      : null;
  const languageExclusion =
    languageCode === "en"
      ? "Do not use any language other than English."
      : "Do not use English under any circumstances.";
  const systemPrompt = [
    `You MUST respond ONLY in the specified language: ${languageName} (${languageCode}). ${languageExclusion}`,
    "Keep the required JSON keys and canonical category and difficulty labels in English; write title and description values only in the specified language.",
  ].join(" ");

  let goalInstruction;
  let goalContext = { ...goal };

  if (goal.type === "fitness") {
    const currentWeightKg = Number(goal.currentWeightKg);
    const targetWeightKg = Number(goal.targetWeightKg);
    const heightCm = Number(goal.heightCm);
    const age = Number(goal.age);
    const deadlineWeeks = Number(goal.deadlineWeeks);
    const sex = String(goal.sex || "").toLowerCase();
    const activityLevel = String(goal.activityLevel || "").toLowerCase();
    const activityFactors = { low: 1.2, medium: 1.55, high: 1.725 };

    if (
      ![currentWeightKg, targetWeightKg, heightCm, age, deadlineWeeks].every(
        (value) => Number.isFinite(value) && value > 0,
      ) ||
      !["male", "female"].includes(sex) ||
      !Object.hasOwn(activityFactors, activityLevel)
    ) {
      throw new Error("The fitness goal contains invalid values.");
    }

    const bmr = calculateBmr({
      weightKg: currentWeightKg,
      heightCm,
      age,
      sex,
    });
    const dailyCalories = Math.round(bmr * activityFactors[activityLevel]);
    goalContext = {
      ...goalContext,
      bmrCaloriesPerDay: Math.round(bmr),
      estimatedDailyCalories: dailyCalories,
    };
    goalInstruction =
      "Fitness goal: every challenge must strictly relate to this fitness goal and be a specific, measurable, safe one-day fitness, exercise, or nutrition action; do not include reading, finance, or unrelated tasks. Use only Health as the category. Use the computed BMR and estimated daily calories as context; do not claim these are a prescription. This is not medical advice.";
  } else if (goal.type === "book") {
    const totalPages = Number(goal.totalPages);
    const deadlineDays = Number(goal.deadlineDays);
    if (
      typeof goal.bookTitle !== "string" ||
      !goal.bookTitle.trim() ||
      ![totalPages, deadlineDays].every((value) => Number.isFinite(value) && value > 0)
    ) {
      throw new Error("The book goal contains invalid values.");
    }

    goalContext = {
      ...goalContext,
      pagesPerDay: Number((totalPages / deadlineDays).toFixed(2)),
    };
    goalInstruction =
      "Book goal: every challenge must strictly relate to reading the named book or supporting the reading goal: reading pages, notes, summarizing, reflection on the book, distraction-free reading time, or a reading habit. All actions must be specific, measurable, and doable in one day. Do not include fitness, steps, or any unrelated tasks. Use only Reading as the category. Use the computed pages per day as the reading target.";
  } else if (goal.type === "finance") {
    if (
      !Number.isFinite(Number(goal.monthlyIncome)) ||
      Number(goal.monthlyIncome) <= 0 ||
      !Number.isFinite(Number(goal.savingsGoal)) ||
      Number(goal.savingsGoal) <= 0 ||
      typeof goal.mainSpendingProblem !== "string" ||
      !goal.mainSpendingProblem.trim()
    ) {
      throw new Error("The finance goal contains invalid values.");
    }
    if (currency) {
      const incomeCurrency =
        typeof goal.monthlyIncomeCurrency === "string"
          ? goal.monthlyIncomeCurrency
          : currency;
      const savingsCurrency =
        typeof goal.savingsGoalCurrency === "string"
          ? goal.savingsGoalCurrency
          : currency;
      goalContext = {
        ...goalContext,
        monthlyIncomeWithCurrency: `${Number(goal.monthlyIncome)} ${incomeCurrency}`,
        savingsGoalWithCurrency: `${Number(goal.savingsGoal)} ${savingsCurrency}`,
      };
    }
    goalInstruction =
      "Finance goal: use the formatted monthly income and savings goal values as financial context. Do not convert or restate input values in a different currency. Every challenge must strictly relate to this finance goal and be a specific, measurable one-day budgeting, spending-awareness, or savings action tailored to the stated spending problem and savings goal; do not include fitness, reading, or unrelated tasks. Use only Finance as the category. Avoid guarantees and investment recommendations. This is not financial advice.";
  } else if (goal.type === "habit") {
    if (
      typeof goal.habitName !== "string" ||
      !goal.habitName.trim() ||
      !Number.isFinite(Number(goal.daysClean)) ||
      Number(goal.daysClean) < 0 ||
      typeof goal.reason !== "string" ||
      !goal.reason.trim()
    ) {
      throw new Error("The habit goal contains invalid values.");
    }
    goalInstruction =
      "Habit goal: every challenge must strictly relate to quitting or avoiding the named habit or directly supporting recovery, cravings management, or the user's reason for quitting; do not include fitness, reading, finance, or unrelated tasks. All actions must be specific, measurable, and doable in one day. Use only Health or Productivity as the category. Be encouraging and nonjudgmental.";
  } else {
    throw new Error("Unsupported goal type.");
  }

  const prompt = [
    "Create 4 to 6 personalized daily challenges using the user's information below.",
    `Generate the challenges in the following language: ${languageName} (${languageCode}).`,
    currency
      ? `All monetary amounts must be in ${currency}. Do not use any other currency.`
      : "Do not introduce a currency that is not explicitly present in user data. If the currency is unspecified, describe financial actions without currency amounts.",
    "Write challenge titles and descriptions in the requested language; keep category values in the canonical English labels required for the selected goal.",
    "Each challenge must be distinct in activity and wording. Do not generate two challenges that describe the same task, even with different numbers (e.g. 'Read 4 pages' and 'Read 6 pages' are the SAME task and must NOT both appear).",
    "Vary the type of activity across challenges: mix reading, writing, planning, reflecting, discussing, and applying. Do not generate more than one challenge of the same type.",
    "Do not use generic templates like 'Read N pages' or 'Read for N minutes'. Each challenge must describe a specific, concrete activity.",
    `Do not repeat any of these previously generated challenges: ${JSON.stringify(recentChallengeTitles)}. If a challenge is similar in meaning to any of them, replace it with a different activity.`,
    "Use only these categories: Reading, Finance, Health, Productivity. Do not invent new category names.",
    "XP must be proportional to difficulty: easy = 10-20, medium = 25-40, hard = 50-80. Do not assign random XP.",
    "Every challenge must be specific, measurable, and doable in one day.",
    "Return only a valid JSON array with no prose or markdown.",
    'Each item must have exactly these fields: {"id": number, "category": "Reading" | "Finance" | "Health" | "Productivity", "title": string, "description": string, "difficulty": "easy" | "medium" | "hard", "xp": number, "done": false}.',
    goalInstruction,
    "User goal and calculated context:",
    JSON.stringify(goalContext),
  ].join("\n");
  const finalLanguageCurrencyInstruction = currency
    ? `The title and description of the challenges MUST be in ${languageName} (${languageCode}). The JSON keys should stay in English, but the values (title, description) MUST be in ${languageName}. All amounts must be in ${currency}.`
    : `The title and description of the challenges MUST be in ${languageName} (${languageCode}). The JSON keys should stay in English, but the values (title, description) MUST be in ${languageName}. Do not include monetary amounts if no currency is specified.`;

  let requestPrompt = `${prompt}\n${finalLanguageCurrencyInstruction}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await openRouter.chat.completions.create({
      model: OPENROUTER_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: requestPrompt },
      ],
      temperature: 0.7,
    });

    const content = response.choices?.[0]?.message?.content;
    const challenges = parseChallenges(content);
    const mismatches = findGoalCategoryMismatches(challenges, goal.type);

    if (mismatches.length === 0) {
      rememberChallengeTitles(challenges);
      return challenges;
    }

    requestPrompt = `${prompt}\nThe previous response used categories that did not match the selected goal. Regenerate every challenge strictly for this goal and use only the goal-specific categories listed above.\n${finalLanguageCurrencyInstruction}`;
  }

  throw new Error("The LLM returned challenge categories unrelated to the selected goal.");
}

async function generateChallenge(goal, level) {
  const openRouter = getClient();

  const systemPrompt = [
    "Return STRICTLY valid JSON with fields: title (string), description (string), duration_min (number), difficulty (string, one of: easy/medium/hard). No markdown, no code fences.",
    "Generate one practical, safe, achievable challenge based on the user's goal and level.",
  ].join(" ");
  let userPrompt = JSON.stringify({ goal, level });
  let lastParseError;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await openRouter.chat.completions.create({
      model: OPENROUTER_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
    });

    const content = response.choices?.[0]?.message?.content;
    try {
      if (typeof content !== "string" || !content.trim()) {
        throw new Error("The LLM returned an empty response.");
      }

      const parsed = JSON.parse(content);
      if (
        parsed === null ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        typeof parsed.title !== "string" ||
        !parsed.title.trim() ||
        typeof parsed.description !== "string" ||
        !parsed.description.trim() ||
        typeof parsed.duration_min !== "number" ||
        parsed.duration_min <= 0 ||
        !["easy", "medium", "hard"].includes(parsed.difficulty)
      ) {
        throw new Error("The LLM returned a challenge with an invalid format.");
      }

      return {
        title: parsed.title.trim(),
        description: parsed.description.trim(),
        duration_min: parsed.duration_min,
        difficulty: parsed.difficulty,
      };
    } catch (error) {
      lastParseError = error;
      if (attempt === 0) {
        userPrompt = `${JSON.stringify({ goal, level })}\nReturn ONLY JSON.`;
      }
    }
  }

  throw new Error(
    `The LLM did not return a valid challenge after two attempts: ${lastParseError.message}`,
  );
}

module.exports = { calculateBmr, generateChallenge, generateChallenges };
