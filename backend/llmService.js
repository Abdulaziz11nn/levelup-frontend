const OpenAI = require("openai");
const pool = require("./db");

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
const MAX_RECENT_CHALLENGE_TITLES = 50;
const MAX_GENERATION_ATTEMPTS = 3;
let client;

function normalizeChallengeTitle(title) {
  return title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[\p{N}\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .split(" ")
    .map((word) => {
      if (word.length <= 4 || !/^\p{Script=Cyrillic}+$/u.test(word)) {
        return word;
      }

      return word.replace(
        /(иями|ями|ами|иях|ах|ях|ого|его|ому|ему|ыми|ими|ов|ев|ей|ам|ям|ом|ем|ы|и|а|я|у|ю|е|о)$/u,
        "",
      );
    })
    .filter(Boolean)
    .join(" ");
}

function findRepeatedChallenges(challenges, recentNormalizedTitles) {
  const seenTitles = new Set(recentNormalizedTitles);
  return challenges.filter((challenge) => {
    const normalizedTitle = normalizeChallengeTitle(challenge.title);
    if (!normalizedTitle || seenTitles.has(normalizedTitle)) {
      return true;
    }

    seenTitles.add(normalizedTitle);
    return false;
  });
}

async function getRecentChallenges() {
  const result = await pool.query(
    "SELECT title, normalized_title FROM recent_challenges ORDER BY created_at DESC, id DESC LIMIT $1",
    [MAX_RECENT_CHALLENGE_TITLES],
  );
  if (result.rows.length > 0) {
    return result.rows;
  }

  const legacyResult = await pool.query(
    "SELECT title FROM challenges WHERE title IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT $1",
    [MAX_RECENT_CHALLENGE_TITLES],
  );
  const seenTitles = new Set();
  const legacyChallenges = [];
  for (const challenge of legacyResult.rows) {
    const normalizedTitle = normalizeChallengeTitle(challenge.title);
    if (normalizedTitle && !seenTitles.has(normalizedTitle)) {
      seenTitles.add(normalizedTitle);
      legacyChallenges.push({
        title: challenge.title,
        normalized_title: normalizedTitle,
      });
    }
  }

  if (legacyChallenges.length === 0) {
    return [];
  }
  if (await saveRecentChallenges(legacyChallenges)) {
    return legacyChallenges;
  }

  const refreshedResult = await pool.query(
    "SELECT title, normalized_title FROM recent_challenges ORDER BY created_at DESC, id DESC LIMIT $1",
    [MAX_RECENT_CHALLENGE_TITLES],
  );
  return refreshedResult.rows;
}

async function saveRecentChallenges(challenges) {
  const titles = challenges.map((challenge) => challenge.title.trim());
  const normalizedTitles = titles.map(normalizeChallengeTitle);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const insertResult = await client.query(
      `INSERT INTO recent_challenges (title, normalized_title)
       SELECT title, normalized_title
       FROM unnest($1::text[], $2::text[]) AS new_challenges(title, normalized_title)
       ON CONFLICT (normalized_title) DO NOTHING
       RETURNING normalized_title`,
      [titles, normalizedTitles],
    );
    if (insertResult.rowCount !== challenges.length) {
      await client.query("ROLLBACK");
      return false;
    }

    await client.query(
      `DELETE FROM recent_challenges
       WHERE id IN (
         SELECT id FROM recent_challenges
         ORDER BY created_at DESC, id DESC
         OFFSET $1
       )`,
      [MAX_RECENT_CHALLENGE_TITLES],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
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

  const recentChallenges = await getRecentChallenges();
  let recentTitles = recentChallenges.map((challenge) => challenge.title);
  let recentNormalizedTitles = recentChallenges.map(
    (challenge) => challenge.normalized_title,
  );
  const excludedNormalizedTitles = new Set(recentNormalizedTitles);
  let excludedTitles = [...recentTitles];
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
    "Do not repeat any challenge from the last 50 generations. This includes challenges with the same meaning but different numbers (e.g. 'Read 4 pages' and 'Read 6 pages' are the SAME challenge).",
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

  let retryInstruction = "";
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
    const seed = Math.random().toString(36).substring(7);
    const requestPrompt = [
      prompt,
      `Previously generated challenge titles to exclude: ${JSON.stringify(excludedTitles)}. Do not generate any task with the same meaning.`,
      `Generation seed: ${seed}`,
      retryInstruction,
      finalLanguageCurrencyInstruction,
    ]
      .filter(Boolean)
      .join("\n");
    const response = await openRouter.chat.completions.create({
      model: OPENROUTER_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: requestPrompt },
      ],
      temperature: 0.9,
    });

    const content = response.choices?.[0]?.message?.content;
    const challenges = parseChallenges(content);
    const mismatches = findGoalCategoryMismatches(challenges, goal.type);
    const repeatedChallenges = findRepeatedChallenges(
      challenges,
      excludedNormalizedTitles,
    );

    if (mismatches.length === 0 && repeatedChallenges.length === 0) {
      if (await saveRecentChallenges(challenges)) {
        return challenges;
      }

      const latestChallenges = await getRecentChallenges();
      recentTitles = latestChallenges.map((challenge) => challenge.title);
      recentNormalizedTitles = latestChallenges.map(
        (challenge) => challenge.normalized_title,
      );
      for (const title of recentNormalizedTitles) {
        excludedNormalizedTitles.add(title);
      }
      excludedTitles = [...new Set([...excludedTitles, ...recentTitles])];
      retryInstruction =
        "Another request saved overlapping challenges while this list was generated. Generate a new list that avoids the updated recent titles.";
      continue;
    }

    const feedback = [];
    if (repeatedChallenges.length > 0) {
      const repeatedTitles = repeatedChallenges.map(
        (challenge) => challenge.title,
      );
      for (const challenge of repeatedChallenges) {
        excludedNormalizedTitles.add(
          normalizeChallengeTitle(challenge.title),
        );
      }
      excludedTitles = [...new Set([...excludedTitles, ...repeatedTitles])];
      feedback.push(
        `The previous response repeated these tasks: ${JSON.stringify(repeatedTitles)}. Regenerate the full list with different activities.`,
      );
    }
    if (mismatches.length > 0) {
      feedback.push(
        "The previous response used categories that did not match the selected goal. Regenerate every challenge strictly for this goal and use only the goal-specific categories listed above.",
      );
    }
    retryInstruction = feedback.join("\n");
  }

  throw new Error(
    `The LLM could not generate a unique, goal-aligned challenge list after ${MAX_GENERATION_ATTEMPTS} attempts.`,
  );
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
