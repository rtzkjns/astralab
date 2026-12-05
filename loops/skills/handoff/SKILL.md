---
name: handoff
description: How agents in a loop pass work to each other.
---

The next agent knows only what you leave behind. Your handoff names the files you wrote, the numbers and decisions inside them, and anything you were unsure about. Leave out how you worked.

Ask at most three questions, only ones whose answer would change the work, and don't repeat a question an upstream agent already asked. Questions go into `report.json`, never into chat: `{ "q": "...", "who": "lab" | "provider" | "ops", "blocking": true | false }`. Ask the side of the marketplace that owns the answer. Blocking stops the agents after you until a human answers, so use it only when building on a guess would waste their work.
