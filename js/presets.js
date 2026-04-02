// ── Snap presets ────────────────────────────────────────────────

const SNAP_PRESETS = [
  {
    id: 'general',
    label: 'General',
    description: 'No subject bias — clean, professional SVG from any sketch.',
    promptAddition: '',
  },
  {
    id: 'mathematics',
    label: 'Mathematics',
    description: 'Geometric shapes, labelled axes, function graphs, and mathematical notation.',
    promptAddition: 'This sketch is mathematical. Prioritise: precisely straight lines and exact geometric shapes, coordinate axes with labels, function curves, mathematical symbols (∑ ∫ √ ∈ ≤ ≥ ∞ θ π), fractions rendered with a horizontal bar, and neatly formatted equations.',
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    description: 'Molecular structures, reaction arrows, benzene rings, and chemical equations.',
    promptAddition: 'This sketch is chemical. Prioritise: bond lines at correct angles (120° for sp2 carbons), benzene rings with alternating bonds or a central circle, reaction arrows (single, double-headed, curved), element symbols with subscript/superscript numbers, and wedge/dash bonds for stereochemistry where present.',
  },
  {
    id: 'physics',
    label: 'Physics',
    description: 'Force diagrams, vectors, circuit schematics, and ray diagrams.',
    promptAddition: 'This sketch is from physics. Prioritise: labelled force and velocity vectors with clean arrowheads, standard circuit schematic symbols (resistors, capacitors, batteries, switches, bulbs), ray lines with directional arrows, free-body diagrams, and measurement annotations with units.',
  },
  {
    id: 'biology',
    label: 'Biology',
    description: 'Cell diagrams, anatomical sketches, and biological process flows.',
    promptAddition: 'This sketch is biological. Prioritise: smooth organic curves for cell membranes and tissue boundaries, labelled organelles and anatomical structures with leader lines, flow diagrams for biological processes (e.g. cell cycle, photosynthesis), and readable label text visually separated from the structures they name.',
  },
  {
    id: 'cs',
    label: 'Computer Science',
    description: 'Flowcharts, UML diagrams, binary trees, network diagrams, and pseudocode.',
    promptAddition: 'This sketch is from computer science. Prioritise: standard flowchart shapes (rectangles for processes, diamonds for decisions, rounded rectangles for start/end), UML class and sequence diagram conventions, tree structures with clearly connected nodes, network topology with labelled nodes and edges, and monospace-style boxes for pseudocode or code snippets.',
  },
  {
    id: 'custom',
    label: 'Custom',
    description: 'Write your own prompt addition to guide Claude.',
    promptAddition: null,
  },
];

const _PRESET_KEY      = 'wbSnapPresetId';
const _CUSTOM_TEXT_KEY = 'wbCustomPromptText';

let _activePresetId = localStorage.getItem(_PRESET_KEY) || 'general';

function getActivePreset() {
  return SNAP_PRESETS.find(p => p.id === _activePresetId) ?? SNAP_PRESETS[0];
}

function getSnapPromptAddition() {
  const preset = getActivePreset();
  if (preset.id === 'custom') return (localStorage.getItem(_CUSTOM_TEXT_KEY) || '').trim();
  return preset.promptAddition;
}

function updateModeLabel() {
  const el = document.getElementById('mode-label');
  if (el) el.textContent = 'Mode: ' + getActivePreset().label;
}
