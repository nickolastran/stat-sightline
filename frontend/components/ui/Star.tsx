/** The star that marks something as the reader's own. */
export default function Star({
  on,
  label,
  title,
  onClick,
}: {
  on: boolean;
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={title}
      onClick={onClick}
      className={`shrink-0 text-lg leading-none hover:text-accent ${on ? "text-accent" : "text-ink-3"}`}
    >
      {on ? "★" : "☆"}
    </button>
  );
}
