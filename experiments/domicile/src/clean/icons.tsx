import type { BuiltinIcon } from "./types";
import { ICON_TINTS } from "./content";

type IconProps = { className?: string };

export const LogoIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
  >
    <path d="M6.5 8.5c-2 0-3.5 1.6-3.5 3.5s1.5 3.5 3.5 3.5c1.3 0 2.3-.7 3.2-1.7l1.8-1.8 1.8 1.8c.9 1 1.9 1.7 3.2 1.7 2 0 3.5-1.6 3.5-3.5S18.5 8.5 16.5 8.5c-1.3 0-2.3.7-3.2 1.7L12 11.4l-1.3-1.2c-.9-1-1.9-1.7-3.2-1.7Z" />
  </svg>
);

export const SearchIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const WifiIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.5a3 3 0 0 1 4 0" />
    <circle cx="12" cy="19.5" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

export const BatteryIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 28 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
  >
    <rect x="3" y="7" width="19" height="10" rx="2.5" />
    <rect x="5.5" y="9.5" width="13" height="5" rx="1" fill="currentColor" stroke="none" />
    <path d="M24.5 10.5v3" strokeLinecap="round" />
  </svg>
);

export const ControlIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <path d="M5 7h14M5 17h14" />
    <circle cx="10" cy="7" r="2" fill="currentColor" stroke="none" />
    <circle cx="15" cy="17" r="2" fill="currentColor" stroke="none" />
  </svg>
);

export const BuiltinGlyph = ({
  name,
  className,
}: {
  name: BuiltinIcon;
  className?: string;
}) => {
  switch (name) {
    case "cursor":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <path
            d="M14 9.5v27l6.2-5.8 4.3 9.6 4.7-2.1-4.3-9.5h8.6L14 9.5Z"
            fill="#fff"
            stroke="#16325c"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "notes":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <rect
            x="10"
            y="7"
            width="28"
            height="34"
            rx="4"
            fill="#fff9db"
            stroke="#d6b64a"
            strokeWidth="2"
          />
          <path
            d="M16 17h16M16 23h16M16 29h10"
            stroke="#c89a2a"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case "trash":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <path
            d="M15 16h18l-1.7 21.5a3 3 0 0 1-3 2.7h-8.6a3 3 0 0 1-3-2.7L15 16Z"
            fill="rgba(225,235,248,.82)"
            stroke="#607089"
            strokeWidth="2"
          />
          <path
            d="M12 13.5h24M20 10h8M21 21v12M27 21v12"
            stroke="#607089"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case "launcher":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <rect x="9" y="9" width="12" height="12" rx="3.4" fill="#fff" fillOpacity=".92" />
          <rect x="27" y="9" width="12" height="12" rx="3.4" fill="#fff" fillOpacity=".72" />
          <rect x="9" y="27" width="12" height="12" rx="3.4" fill="#fff" fillOpacity=".72" />
          <rect x="27" y="27" width="12" height="12" rx="3.4" fill="#fff" fillOpacity=".5" />
        </svg>
      );
    case "disk":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <rect
            x="7"
            y="13"
            width="34"
            height="22"
            rx="6"
            fill="rgba(236,243,252,.85)"
            stroke="#53657d"
            strokeWidth="2"
          />
          <circle cx="16" cy="24" r="4" fill="#8d9bb0" />
          <path
            d="M25 21h10M25 27h7"
            stroke="#53657d"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "about":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <circle
            cx="24"
            cy="24"
            r="16"
            fill="rgba(236,243,252,.84)"
            stroke="#53657d"
            strokeWidth="2"
          />
          <path
            d="M18 20c-2.7 0-4.5 1.8-4.5 4s1.8 4 4.5 4c2 0 3.5-1.1 6-4 2.5 2.9 4 4 6 4 2.7 0 4.5-1.8 4.5-4s-1.8-4-4.5-4c-2 0-3.5 1.1-6 4-2.5-2.9-4-4-6-4Z"
            stroke="#3f6ea8"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    case "app":
      return (
        <svg className={className} viewBox="0 0 48 48" fill="none">
          <rect
            x="10"
            y="10"
            width="28"
            height="28"
            rx="8"
            fill="rgba(255,255,255,.72)"
            stroke="rgba(60,75,100,.28)"
            strokeWidth="2"
          />
          <circle cx="19" cy="20" r="2.4" fill="#70829b" />
          <circle cx="29" cy="20" r="2.4" fill="#70829b" />
          <path
            d="M18 29c1.8 2 3.8 3 6 3s4.2-1 6-3"
            stroke="#70829b"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};

export const CloseGlyph = () => (
  <svg
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
  >
    <path d="M3.2 3.2l5.6 5.6M8.8 3.2 3.2 8.8" />
  </svg>
);

export const MinimizeGlyph = () => (
  <svg
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
  >
    <path d="M2.8 6h6.4" />
  </svg>
);

export const ZoomGlyph = () => (
  <svg
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3.2 6.9V3.2h3.7M8.8 5.1v3.7H5.1" />
  </svg>
);

/**
 * The square app icon holder used by the dock, desktop icons and launcher.
 * `icon` is a builtin glyph name or a desktop-entry icon name; `iconUrl` is a
 * resolved data:/http(s) icon.
 */
export const AppIcon = ({
  icon,
  label,
  iconUrl,
  extraClass,
}: {
  icon: string | undefined;
  label: string;
  iconUrl?: string | undefined;
  extraClass?: string | undefined;
}) => {
  const holderClass = `clean-dock-icon ${extraClass ?? ""}`.trim();
  if (iconUrl !== undefined && /^(data:image\/|https?:|\/)/i.test(iconUrl)) {
    return (
      <span className={holderClass}>
        <img src={iconUrl} alt="" draggable={false} />
      </span>
    );
  }
  if (typeof icon === "string" && icon in ICON_TINTS) {
    const builtin = icon as BuiltinIcon;
    return (
      <span
        className={`${holderClass} built-${builtin}`}
        style={{ background: ICON_TINTS[builtin] }}
      >
        <BuiltinGlyph name={builtin} />
      </span>
    );
  }
  return (
    <span
      className={`${holderClass} built-app`}
      style={{ background: ICON_TINTS.app }}
    >
      <span className="clean-letter-icon">
        {(label.trim()[0] ?? "?").toUpperCase()}
      </span>
    </span>
  );
};
