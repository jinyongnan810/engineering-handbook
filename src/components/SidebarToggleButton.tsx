import { useLanguage } from "../context/LanguageContext";

type SidebarToggleButtonProps = {
  side: "left" | "right";
  isOpen: boolean;
  controls: string;
  onClick: () => void;
  className?: string;
  iconClassName?: string;
};

export function SidebarToggleIcon({
  side,
  isOpen,
  className = "size-4",
}: {
  side: "left" | "right";
  isOpen: boolean;
  className?: string;
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      {isOpen ? (
        <path
          d={
            side === "left"
              ? "M6 3h3v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z"
              : "M15 3h3a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-3V3Z"
          }
          fill="currentColor"
          opacity={0.18}
        />
      ) : null}
      <rect
        x={3}
        y={3}
        width={18}
        height={18}
        rx={3}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
      />
      <line
        x1={side === "left" ? 9 : 15}
        y1={3}
        x2={side === "left" ? 9 : 15}
        y2={21}
        stroke="currentColor"
        strokeWidth={1.75}
      />
    </svg>
  );
}

export default function SidebarToggleButton({
  side,
  isOpen,
  controls,
  onClick,
  className = "",
  iconClassName = "size-4",
}: SidebarToggleButtonProps) {
  const { t } = useLanguage();
  const label =
    side === "left"
      ? isOpen
        ? t("header.hide_sidebar")
        : t("header.show_sidebar")
      : isOpen
        ? t("header.hide_toc")
        : t("header.show_toc");

  return (
    <button
      type="button"
      aria-controls={controls}
      aria-expanded={isOpen}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-lg transition ${className}`}
    >
      <SidebarToggleIcon
        side={side}
        isOpen={isOpen}
        className={iconClassName}
      />
    </button>
  );
}
