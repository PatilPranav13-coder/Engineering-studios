const terms: Record<string, string> = {
  "Graphics settings":
    "gpu graphics card display driver webgl 2 software rendering svg blank viewport flicker",
  "Start screen": "home welcome get started beginner examples",
  "Engineering analysis":
    "stress strain displacement probe bend test part force simulation modal vibration thermal heat buckling flow finite element fea",
  "Check drone arm":
    "arm check selected part motor mount imported thrust holes",
  "Drone arm study":
    "check a drone arm motor load stress vibration test thrust",
  "Quadcopter example": "design drone four motor assembly kestrel",
  "Drone simulation lab": "drone thermal buckling modes study",
  "Design assistant": "ai build with ai describe idea prompt generate",
  "Technical drawing": "2d blueprint dimensions pdf sheet print drawing",
  Transform: "move translate rotate position angle",
  Measure: "size distance mass volume clearance interference weight",
  Sketch: "draw 2d rectangle line circle profile",
  Box: "block cuboid cube solid",
  "New project": "blank design create project",
  "Open project": "load file estudio",
  "Import STEP, STL or OBJ": "load model mesh stp file cad",
  "Export STL · visible bodies": "3d print printer slicer mesh",
  "Export STEP · visible bodies": "manufacture cad solid stp",
  "Save as…": "duplicate file copy project",
  "Recover projects": "crash restore unsaved work",
  "Keyboard shortcuts": "hotkeys keys",
  "Switch theme": "dark light mode",
  "Workspace guide": "help controls tutorial mouse navigation",
};
export function matchingCommands<T extends { name: string; shortcut?: string }>(
  commands: T[],
  input: string,
) {
  const query = input.trim().toLowerCase();
  const words = query.split(/\s+/);
  const rank = (item: T) => {
    const name = item.name.toLowerCase();
    if (!query || name === query) return 0;
    if (name.startsWith(query)) return 1;
    const synonyms = Object.hasOwn(terms, item.name) ? terms[item.name] : "";
    if (synonyms === query || synonyms.startsWith(query + " ")) return 2;
    if (name.includes(query)) return 3;
    const keys = (item.shortcut ?? "").toLowerCase();
    if (keys === query) return 2;
    const combined = name + " " + synonyms + " " + keys;
    if (words.every((word) => combined.includes(word))) return 4;
    return -1;
  };
  return commands
    .filter((c) => c.name !== "Find command")
    .map((c) => ({ c, rank: rank(c) }))
    .filter((r) => r.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.c);
}
