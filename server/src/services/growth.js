const STAGES = [
  { days: 0, key: "seed", label: "Seed", emoji: "🌰" },
  { days: 1, key: "sprout", label: "Sprout", emoji: "🌱" },
  { days: 7, key: "plant", label: "Young plant", emoji: "🪴" },
  { days: 30, key: "sapling", label: "Sapling", emoji: "🌿" },
  { days: 90, key: "growing-tree", label: "Growing tree", emoji: "🌳" },
  { days: 180, key: "strong-tree", label: "Strong tree", emoji: "🌲" },
  { days: 365, key: "everroot", label: "Everroot", emoji: "🌳" }
];

export function growthForTasks(tasks) {
  const activeDays = new Set(
    tasks.filter(t => t.completed).map(t => new Date(t.date).toISOString().slice(0, 10))
  ).size;
  const stage = [...STAGES].reverse().find(s => activeDays >= s.days) || STAGES[0];
  const next = STAGES.find(s => s.days > activeDays);
  return {
    activeDays,
    stage,
    nextStage: next || null,
    progressToNext: next ? Math.min(100, Math.round((activeDays / next.days) * 100)) : 100
  };
}
