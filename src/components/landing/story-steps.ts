import type { StoryStep } from "./story-state";

export const STORY_STEPS: {
  n: StoryStep;
  tab: string;
  who: string;
  heading: string;
  body: string;
  try: string;
}[] = [
  {
    n: 1,
    tab: "Pair",
    who: "On your dashboard",
    heading: "Connect your NIIMBOT B1.",
    body: "Switch the printer on and connect it over Bluetooth from the phone or laptop that stays beside it. After a reload or a new session, reconnect and pick the printer again.",
    try: "Press Connect printer on your dashboard.",
  },
  {
    n: 2,
    tab: "Order",
    who: "On their phone",
    heading: "An order comes in from qkit.",
    body: "Your customer orders from their phone as usual. PrintKit receives the order the moment it is placed and queues a print job for it.",
    try: "Tap Place order on the customer's phone.",
  },
  {
    n: 3,
    tab: "Print",
    who: "On your printer",
    heading: "The label prints by itself.",
    body: "The queued job goes to the printer and the label comes out with the order number, name and drink options. Nobody has to tap anything.",
    try: "Watch the label come off the printer, then tap Open history.",
  },
  {
    n: 4,
    tab: "History",
    who: "On your dashboard",
    heading: "Every job stays in your history.",
    body: "Each label is kept with its status, so you can check what printed and when, and print it again if a label jams.",
    try: "Tap Play it again to run the order once more.",
  },
];
