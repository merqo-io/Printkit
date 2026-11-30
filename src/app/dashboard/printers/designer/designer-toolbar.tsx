import { Button } from "@merqo/ui/primitives";

export function DesignerToolbar({
  canSave,
  saving,
  saved,
  rendering,
  printing,
  printDisabled,
  onSave,
  onRender,
  onPrint,
}: {
  canSave: boolean;
  saving: boolean;
  saved: boolean;
  rendering: boolean;
  printing: boolean;
  printDisabled: boolean;
  onSave: () => void;
  onRender: () => void;
  onPrint: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {canSave && (
        <Button type="button" disabled={saving} onClick={onSave}>
          {saving ? "Saving…" : "Save design"}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        onClick={onRender}
        disabled={rendering}
      >
        {rendering ? "Rendering…" : "Render print preview"}
      </Button>
      {canSave && (
        <Button
          type="button"
          variant="outline"
          onClick={onPrint}
          disabled={printing || saving || printDisabled}
          aria-describedby="designer-print-status"
        >
          {printing ? "Sending…" : "Print test label"}
        </Button>
      )}
      {saved && (
        <span role="status" className="text-sm">
          Design saved for this booth.
        </span>
      )}
    </div>
  );
}
