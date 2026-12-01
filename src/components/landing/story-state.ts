export type Screen = "phone" | "dashboard";
export type StoryStep = 1 | 2 | 3 | 4;
export type StoryAct = "pair" | "place" | "print" | "history" | "replay";

/**
 * Stages 0 to 4: printer unpaired, paired and waiting, order queued, label
 * printed, job in history. Stage 2 is transient; the page moves it on after a
 * short beat, as the real queue does without a tap.
 */
export const STEP_OF: readonly StoryStep[] = [1, 2, 2, 3, 4];

/** The stage a step button or a scroll position plays to. */
export const CANON: Record<StoryStep, number> = { 1: 0, 2: 1, 3: 3, 4: 4 };

/** The screen worth looking at after each stage when nobody has chosen one. */
const AUTO: readonly Screen[] = [
  "dashboard",
  "phone",
  "dashboard",
  "dashboard",
  "dashboard",
];

/** The screen holding the next button to tap, or null when nothing is waiting. */
const NEXT_ON: readonly (Screen | null)[] = [
  "dashboard",
  "phone",
  null,
  "dashboard",
  null,
];

export const PHONE_STATUS = [
  "Menu open",
  "Menu open",
  "Order sent",
  "Order sent",
  "Order sent",
] as const;

export const DASHBOARD_STATUS = [
  "No printer",
  "Printer paired",
  "Order queued",
  "Label printed",
  "In history",
] as const;

export const CLOCKS = ["12:40", "12:41", "12:42", "12:43", "12:44"] as const;

/** Milliseconds the queued job waits before the printer takes it. */
export const PRINT_DELAY_MS = 1300;

const ACT_TO: Record<StoryAct, number> = {
  pair: 1,
  place: 2,
  print: 3,
  history: 4,
  replay: 0,
};

const ACT_FROM: Record<Exclude<StoryAct, "replay">, number> = {
  pair: 0,
  place: 1,
  print: 2,
  history: 3,
};

/** The story step an act lands on, which is where the page follows it. */
export function stepAfter(act: StoryAct): StoryStep {
  return STEP_OF[ACT_TO[act]];
}

export type StoryState = {
  stage: number;
  prev: number;
  /** A screen the visitor picked on a phone, or null to follow the story. */
  override: Screen | null;
};

export type StoryAction =
  | { type: "act"; act: StoryAct; wide: boolean }
  | { type: "go"; step: StoryStep }
  | { type: "scroll"; step: StoryStep }
  | { type: "tab"; screen: Screen }
  | { type: "settle" };

export const INITIAL_STATE: StoryState = {
  stage: 0,
  prev: 0,
  override: null,
};

export function focusOf(state: StoryState): Screen {
  return state.override ?? AUTO[state.stage];
}

function move(state: StoryState, to: number, keepScreen: boolean): StoryState {
  return {
    stage: to,
    prev: state.stage,
    override: keepScreen ? focusOf(state) : null,
  };
}

function applyAct(state: StoryState, act: StoryAct, wide: boolean): StoryState {
  if (act === "replay") {
    return state.stage >= 3 ? move(state, 0, !wide) : state;
  }
  if (state.stage !== ACT_FROM[act]) return state;
  return move(state, ACT_TO[act], !wide);
}

export function storyReducer(
  state: StoryState,
  action: StoryAction,
): StoryState {
  switch (action.type) {
    case "act":
      return applyAct(state, action.act, action.wide);
    case "go": {
      const to = CANON[action.step];
      if (to === state.stage) return { ...state, override: null };
      return move(state, to, false);
    }
    case "scroll":
      return STEP_OF[state.stage] === action.step
        ? state
        : move(state, CANON[action.step], false);
    case "tab":
      return { ...state, override: action.screen };
    case "settle":
      return state.stage === 4 ? state : move(state, 4, false);
  }
}

/** Which tab, if any, should flash because the next tap is on that screen. */
export function cuedScreen(state: StoryState): Screen | null {
  const next = NEXT_ON[state.stage];
  return next !== null && next !== focusOf(state) ? next : null;
}

/** The line under a tab: what that screen shows, or the nudge to switch. */
export function tabSubtitle(state: StoryState, screen: Screen): string {
  if (cuedScreen(state) === screen) return "Tap to continue";
  return screen === "phone"
    ? PHONE_STATUS[state.stage]
    : DASHBOARD_STATUS[state.stage];
}

/** True when the screen's status changed with the last move and it is hidden. */
export function tabFlashes(state: StoryState, screen: Screen): boolean {
  if (state.stage === state.prev || focusOf(state) === screen) return false;
  return screen === "phone"
    ? PHONE_STATUS[state.stage] !== PHONE_STATUS[state.prev]
    : DASHBOARD_STATUS[state.stage] !== DASHBOARD_STATUS[state.prev];
}

/** One sentence for the single live region; empty until something happens. */
export function announcement(state: StoryState): string {
  if (state.stage === state.prev) return "";
  return `Phone: ${PHONE_STATUS[state.stage]}. Dashboard: ${DASHBOARD_STATUS[state.stage]}.`;
}
