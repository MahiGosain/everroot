const stages = {
  seed: "🌰", sprout: "🌱", plant: "🪴", sapling: "🌿",
  "growing-tree": "🌳", "strong-tree": "🌲", everroot: "🌳"
};
export default function Plant({ growth, compact = false }) {
  const stage = growth?.stage || { key: "seed", label: "Seed" };
  return <div className={`plant-art ${compact ? "compact" : ""}`}>
    <div className="plant-glow"></div>
    <span className="plant-emoji" aria-label={stage.label}>{stages[stage.key] || "🌰"}</span>
    {!compact && <div className="plant-caption">{stage.label}</div>}
  </div>;
}
