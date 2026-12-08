import type { ComponentProps } from "react";
import { LayersPanel } from "./layers-panel";

/** The side panel's titled card around the Layers list. */
export function LayersCard(props: ComponentProps<typeof LayersPanel>) {
  return (
    <div className="bg-card rounded-xl border p-4 shadow-sm">
      <h2
        className="text-sm font-semibold"
        title="Select a layer, then drag it on the sticker or use the arrow keys. The top layer is in front."
      >
        Layers
      </h2>
      <LayersPanel {...props} />
    </div>
  );
}
