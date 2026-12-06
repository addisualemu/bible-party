Generate 100 Bible trivia questions as a JSON array for a family trivia game. Every question uses the category **[CATEGORY]** and the id prefix **[PREFIX]**.

Difficulty (exactly 25 questions each):

- `easy`: a child with basic Sunday school knowledge should know this
- `medium`: a teen or adult with regular Bible exposure should know this
- `hard`: requires regular Bible study
- `expert`: detailed biblical or historical knowledge

**Category:** ask the user for a collection name. Prefer one of the seeded collections when it fits; otherwise create a clear new name. New categories are registered automatically on import.

Seeded collections and suggested id prefixes:

- `Old Testament` → `ot`
- `New Testament` → `nt`
- `Life of Jesus` → `jesus`
- `Miracles` → `mir`
- `Parables` → `par`
- `Prophets` → `pro`
- `Women of the Bible` → `wom`

For a new category, invent a short lowercase prefix (2–8 letters) from the name, for example:

- `Kings of Israel` → `kings`
- `Paul's Letters` → `paul`
- `Genesis` → `gen`
- `Revelation` → `rev`

Category naming rules for **[CATEGORY]**:

- Proper capitalization and spaces (e.g. `Kings of Israel`, not `kings_of_israel`)
- 1–40 characters after trimming
- Never use `All Scripture` (that is a host filter, not a question category)
- Do not use `.` `#` `$` `[` `]` `/`

Each object must contain only these fields:

```json
{
  "id": "mir-easy-01",
  "category": "Miracles",
  "difficulty": "easy",
  "question": "Who walked on water toward Jesus' boat?",
  "options": ["Peter", "John", "Andrew", "James"],
  "correctIndex": 0,
  "reference": "Matthew 14:28–31",
  "explanation": "Peter stepped out of the boat and walked on the water toward Jesus.",
  "enabled": true
}
```

Rules:

1. Return one JSON array of exactly 100 objects. No markdown fences, comments, or extra text.
2. Allowed fields only: `id`, `category`, `difficulty`, `question`, `options`, `correctIndex`, `reference`, `explanation`, `enabled`. Any other field is invalid.
3. `id` is required, unique in the file, and 1–40 characters of letters, digits, underscores, or hyphens. Pattern: `[PREFIX]-[difficulty]-[nn]`, with `nn` from `01` to `25` inside each difficulty. Examples: `mir-easy-01`, `mir-medium-14`, `kings-hard-03`, `gen-expert-25`. Never use `__proto__`, `constructor`, or `prototype`.
4. `category` is exactly `[CATEGORY]` on every question (same spelling and capitalization).
5. `difficulty` is exactly `easy`, `medium`, `hard`, or `expert`. Never use `very_easy`, `very_hard`, or `mixed`.
6. `question` is one clear question, 1–300 characters, ending with `?`. Question text must be unique even after trimming, lowercasing, and collapsing spaces.
7. `options` is an array of exactly four strings. Each option is 1–150 characters. The four options must be distinct after trimming, lowercasing, and collapsing spaces. Do not prefix options with A, B, C, or D.
8. `correctIndex` is the JSON number `0`, `1`, `2`, or `3` (not a string). It is the index of the only correct option. Spread correct answers across all four indexes.
9. `reference` is a real Bible passage, 1–100 characters, such as `Luke 10:30–37` or `Exodus 3:10`.
10. `explanation` is required, 1–600 characters, and is one or two sentences shown when the answer is revealed. It must state why the correct option is right.
11. `enabled` is the boolean `true`.
12. Wrong options are plausible and clearly incorrect. Keep every question family-friendly. Vary who, what, where, when, why, and how many. Mix story, fact, and well-known verse questions, all inside `[CATEGORY]`.
13. Do not include `answerIndex`, `isActive`, `dateAdded`, `addedBy`, or `lastModified`.

Example for category `Parables` and prefix `par`:

```json
[
  {
    "id": "par-easy-01",
    "category": "Parables",
    "difficulty": "easy",
    "question": "In the parable of the Good Samaritan, who helped the injured man?",
    "options": ["A priest", "A Levite", "A Samaritan", "A merchant"],
    "correctIndex": 2,
    "reference": "Luke 10:30–37",
    "explanation": "A Samaritan bandaged the man, took him to an inn, and paid for his care.",
    "enabled": true
  },
  {
    "id": "par-expert-01",
    "category": "Parables",
    "difficulty": "expert",
    "question": "In the parable of the talents, how many talents did the third servant receive?",
    "options": ["One", "Two", "Five", "Ten"],
    "correctIndex": 0,
    "reference": "Matthew 25:14–30",
    "explanation": "The master gave five talents, two talents, and one talent; the third servant received the one talent.",
    "enabled": true
  }
]
```

Ask the user which category to generate (seeded name or a new one). Confirm the exact category string and id prefix, then return only the JSON array.
