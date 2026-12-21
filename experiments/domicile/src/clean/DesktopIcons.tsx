import { AppIcon } from "./icons";

type DesktopIconsProps = {
  selected: string | null;
  onSelect: (id: string) => void;
  onOpenAbout: () => void;
  onOpenCursorLab: () => void;
  onOpenNotes: () => void;
};

export const DesktopIcons = ({
  selected,
  onSelect,
  onOpenAbout,
  onOpenCursorLab,
  onOpenNotes,
}: DesktopIconsProps) => {
  const entries = [
    { id: "disk", label: "InfinityOS", icon: "disk", open: onOpenAbout },
    { id: "cursor", label: "Cursor Lab", icon: "cursor", open: onOpenCursorLab },
    { id: "notes", label: "Notes", icon: "notes", open: onOpenNotes },
  ];
  return (
    <div className="clean-desktop-icons" aria-label="Desktop shortcuts">
      {entries.map((entry) => (
        <button
          key={entry.id}
          className={`clean-desktop-icon${selected === entry.id ? " selected" : ""}`}
          type="button"
          aria-label={`Open ${entry.label}`}
          data-desktop-icon={entry.id}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(entry.id);
            entry.open();
          }}
        >
          <AppIcon
            icon={entry.icon}
            label={entry.label}
            extraClass="clean-desktop-icon-art"
          />
          <span className="clean-desktop-icon-label">{entry.label}</span>
        </button>
      ))}
    </div>
  );
};
