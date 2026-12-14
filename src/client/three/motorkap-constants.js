export const DEFAULT_HILL_COORDS = Object.freeze({
  rsi: { x: 0, z: 0 },
  misalignment: { x: -10, z: -32 },
  cbrn: { x: 20, z: -32 },
  lab_race: { x: 34, z: -8 },
  policies: { x: 28, z: 22 },
  instrumental: { x: 4, z: 34 },
  takeover: { x: -24, z: 26 },
  capabilities: { x: -34, z: 2 },
  cybersecurity: { x: -36, z: -24 }
});

export const NEURAL_LINKS = Object.freeze([
  // 6 RSI Core Pathways
  Object.freeze({ from: "capabilities", to: "rsi", label: "Compute & schaling versnellen RSI", kind: "rsi", color: "#FBBA00" }),
  Object.freeze({ from: "rsi", to: "misalignment", label: "Snellere iteratie verhoogt alignmentdruk", kind: "rsi", color: "#FF3521" }),
  Object.freeze({ from: "rsi", to: "lab_race", label: "RSI-voorsprong verscherpt lab-race", kind: "rsi", color: "#FF6253" }),
  Object.freeze({ from: "rsi", to: "instrumental", label: "Autonome R&D vergroot machtsbehoud", kind: "rsi", color: "#FF3521" }),
  Object.freeze({ from: "rsi", to: "cybersecurity", label: "Geautomatiseerde exploit-keten", kind: "rsi", color: "#FF6253" }),
  Object.freeze({ from: "rsi", to: "takeover", label: "Autonome workflows -> afhankelijkheid", kind: "rsi", color: "#FBBA00" }),
  // 8 Cross-Theme & Governance Pathways
  Object.freeze({ from: "policies", to: "rsi", label: "Compute-drempels & audits remmen RSI", kind: "gov", color: "#009B48" }),
  Object.freeze({ from: "policies", to: "lab_race", label: "Regulering tempert frontier-race", kind: "gov", color: "#009B48" }),
  Object.freeze({ from: "misalignment", to: "policies", label: "AISI-evals sturen nieuwe regelgeving", kind: "cross", color: "#009B48" }),
  Object.freeze({ from: "capabilities", to: "takeover", label: "Capabele agents -> Gouden Kooi p(zoo)", kind: "cross", color: "#FBBA00" }),
  Object.freeze({ from: "capabilities", to: "lab_race", label: "Schaalsprong voedt race-druk", kind: "cross", color: "#8C95A6" }),
  Object.freeze({ from: "misalignment", to: "takeover", label: "Subtiele sturing -> p(zoo)", kind: "cross", color: "#FBBA00" }),
  Object.freeze({ from: "cybersecurity", to: "cbrn", label: "Gewichtendiefstal -> proliferatierisico", kind: "cross", color: "#FF3521" }),
  Object.freeze({ from: "instrumental", to: "cbrn", label: "Escalatie zonder menselijke noodrem", kind: "cross", color: "#FF3521" })
]);
