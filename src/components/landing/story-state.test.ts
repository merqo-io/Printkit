import { describe, expect, it } from "vitest";
import {
  CANON,
  INITIAL_STATE,
  STEP_OF,
  announcement,
  cuedScreen,
  focusOf,
  stepAfter,
  storyReducer,
  tabFlashes,
  tabSubtitle,
  type StoryAct,
  type StoryState,
} from "./story-state";

function play(acts: StoryAct[], wide = true): StoryState {
  return acts.reduce<StoryState>(
    (s, act) => storyReducer(s, { type: "act", act, wide }),
    INITIAL_STATE,
  );
}

describe("story state machine", () => {
  it("walks pair, place, print, history in order", () => {
    expect(play(["pair"]).stage).toBe(1);
    expect(play(["pair", "place"]).stage).toBe(2);
    expect(play(["pair", "place", "print"]).stage).toBe(3);
    expect(play(["pair", "place", "print", "history"]).stage).toBe(4);
  });

  it("ignores an act that is out of order", () => {
    expect(play(["place"]).stage).toBe(0);
    expect(play(["pair", "history"]).stage).toBe(1);
    expect(play(["print"]).stage).toBe(0);
  });

  it("replays only once the label has printed", () => {
    expect(play(["pair", "replay"]).stage).toBe(1);
    expect(play(["pair", "place", "print", "replay"]).stage).toBe(0);
    expect(play(["pair", "place", "print", "history", "replay"]).stage).toBe(0);
  });

  it("maps stages to four steps and back", () => {
    expect(STEP_OF).toEqual([1, 2, 2, 3, 4]);
    expect(stepAfter("pair")).toBe(2);
    expect(stepAfter("print")).toBe(3);
    expect(stepAfter("history")).toBe(4);
    expect(stepAfter("replay")).toBe(1);
    for (const step of [1, 2, 3, 4] as const) {
      expect(STEP_OF[CANON[step]]).toBe(step);
    }
  });

  it("go jumps to a step and clears the picked screen", () => {
    const picked = storyReducer(INITIAL_STATE, {
      type: "tab",
      screen: "phone",
    });
    const at3 = storyReducer(picked, { type: "go", step: 3 });
    expect(at3.stage).toBe(3);
    expect(at3.override).toBeNull();
    const same = storyReducer(
      { ...at3, override: "phone" },
      { type: "go", step: 3 },
    );
    expect(same.stage).toBe(3);
    expect(same.override).toBeNull();
  });

  it("scroll moves only when the step changes", () => {
    const at1 = storyReducer(INITIAL_STATE, { type: "scroll", step: 1 });
    expect(at1).toBe(INITIAL_STATE);
    const paired = play(["pair"]);
    expect(storyReducer(paired, { type: "scroll", step: 2 })).toBe(paired);
    expect(storyReducer(paired, { type: "scroll", step: 4 }).stage).toBe(4);
  });

  it("settle jumps to the final stage once", () => {
    const done = storyReducer(INITIAL_STATE, { type: "settle" });
    expect(done.stage).toBe(4);
    expect(storyReducer(done, { type: "settle" })).toBe(done);
  });

  it("keeps the visible screen on a narrow tap, follows the story on a wide one", () => {
    expect(play(["pair"], false).override).toBe("dashboard");
    expect(focusOf(play(["pair"], false))).toBe("dashboard");
    expect(play(["pair"], true).override).toBeNull();
    expect(focusOf(play(["pair"], true))).toBe("phone");
  });

  it("cues the screen holding the next tap", () => {
    expect(cuedScreen(INITIAL_STATE)).toBeNull();
    const paired = play(["pair"]);
    expect(cuedScreen(paired)).toBeNull();
    const away = storyReducer(paired, { type: "tab", screen: "dashboard" });
    expect(cuedScreen(away)).toBe("phone");
    expect(tabSubtitle(away, "phone")).toBe("Tap to continue");
    expect(tabSubtitle(away, "dashboard")).toBe("Printer paired");
    expect(cuedScreen(play(["pair", "place"]))).toBeNull();
  });

  it("flashes a hidden tab whose status changed", () => {
    const placed = storyReducer(play(["pair"]), {
      type: "tab",
      screen: "dashboard",
    });
    const next = storyReducer(placed, {
      type: "act",
      act: "place",
      wide: false,
    });
    expect(tabFlashes(next, "phone")).toBe(true);
    expect(tabFlashes(next, "dashboard")).toBe(false);
    expect(tabFlashes(INITIAL_STATE, "phone")).toBe(false);
    expect(tabFlashes(play(["pair"], false), "phone")).toBe(false);
  });

  it("announces a change and stays quiet at rest", () => {
    expect(announcement(INITIAL_STATE)).toBe("");
    expect(announcement(play(["pair", "place", "print"]))).toBe(
      "Phone: Order sent. Dashboard: Label printed.",
    );
  });
});
