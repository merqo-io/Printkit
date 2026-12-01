"use client";

import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  DeviceStory,
  PhoneFrame,
  usePrefersReducedMotion,
  useWide,
  type DeviceStoryHandle,
} from "@merqo/ui";
import { STORY_STEPS } from "./story-steps";
import {
  CLOCKS,
  INITIAL_STATE,
  PRINT_DELAY_MS,
  STEP_OF,
  announcement,
  cuedScreen,
  focusOf,
  stepAfter,
  storyReducer,
  tabFlashes,
  tabSubtitle,
  type Screen,
  type StoryAct,
  type StoryStep,
} from "./story-state";
import { StoryDashboardScreen, StoryPhoneScreen } from "./story-screens";

const FRAME = "h-[580px] w-[270px]";

/**
 * "One story, two devices": the customer's phone and the vendor's dashboard,
 * both read from one reducer. Client state only: no network, server actions or
 * database.
 */
export function PrintStory() {
  const [state, dispatch] = useReducer(storyReducer, INITIAL_STATE);
  const [mounted, setMounted] = useState(false);
  const reduced = usePrefersReducedMotion();
  const wide = useWide();
  const story = useRef<DeviceStoryHandle>(null);

  // Server HTML always shows stage 0; reduced-motion visitors land on the
  // final state, so the section stays invisible until that swap has happened.
  useLayoutEffect(() => {
    if (reduced) dispatch({ type: "settle" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server render cannot know the visitor's motion preference, so reveal only after mount
    setMounted(true);
  }, [reduced]);

  const wideRef = useRef(wide);
  useEffect(() => {
    wideRef.current = wide;
  });

  const queued = state.stage === 2;
  useEffect(() => {
    if (!queued) return;
    const id = setTimeout(
      () => dispatch({ type: "act", act: "print", wide: wideRef.current }),
      PRINT_DELAY_MS,
    );
    return () => clearTimeout(id);
  }, [queued]);

  const act = (a: StoryAct) => {
    dispatch({ type: "act", act: a, wide });
    if (wide && !reduced) story.current?.followStep(stepAfter(a));
  };

  const step = STEP_OF[state.stage];
  const focus = focusOf(state);
  const cued = cuedScreen(state);

  const device = (screen: Screen, label: string, lit: boolean) => ({
    id: `story-${screen}`,
    label,
    lit,
    cued: cued === screen,
    tabSubtitle: tabSubtitle(state, screen),
    tabFlash: tabFlashes(state, screen),
  });

  return (
    <div className={mounted ? undefined : "motion-reduce:invisible"}>
      <DeviceStory
        id="how"
        eyebrow="One order, two screens"
        heading="What your customer sees. What you see."
        intro="Follow one order from the customer's phone to the label in your hand. Tap through it on both screens."
        steps={STORY_STEPS}
        step={step}
        focus={`story-${focus}`}
        announcement={announcement(state)}
        ref={story}
        onStepSelect={(n) => dispatch({ type: "go", step: n as StoryStep })}
        onScrollStep={(n) => dispatch({ type: "scroll", step: n as StoryStep })}
        onFocusChange={(id) =>
          dispatch({
            type: "tab",
            screen: id === "story-phone" ? "phone" : "dashboard",
          })
        }
        replay={{
          label: "Play it again",
          visible: state.stage >= 3,
          cued: state.stage === 4,
        }}
        onReplay={() => act("replay")}
        devices={[
          {
            ...device(
              "phone",
              "Customer's phone",
              state.stage === 1 || state.stage >= 3,
            ),
            node: (
              <PhoneFrame
                label="Customer's phone"
                realistic
                browserBar={{ url: "qkit.merqo.io" }}
                statusTime={CLOCKS[state.stage]}
                className={FRAME}
              >
                <StoryPhoneScreen
                  stage={state.stage}
                  onPlace={() => act("place")}
                />
              </PhoneFrame>
            ),
          },
          {
            ...device("dashboard", "Your dashboard", state.stage !== 1),
            node: (
              <PhoneFrame
                label="Your dashboard"
                realistic
                browserBar={{ url: "printkit.merqo.io" }}
                statusTime={CLOCKS[state.stage]}
                className={FRAME}
              >
                <StoryDashboardScreen
                  stage={state.stage}
                  onPair={() => act("pair")}
                  onHistory={() => act("history")}
                />
              </PhoneFrame>
            ),
          },
        ]}
      />
    </div>
  );
}
