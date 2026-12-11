// The Samverse mark: a white route on a blue disc. Decorative. The wordmark
// next to it carries the name.
export const MARK_PATH =
  "M10.125 22.6667L6.41667 16L10.1667 9.33337H13.5L9.75 16L11.9167 19.875L18.4167 9.33337H21.8333L25.5833 16L21.8333 22.6667H18.5L22.25 16L20.0833 12.1667L13.625 22.6667H10.125V22.6667";

export default function Logo({ className = "h-9 w-9" }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="16" fill="#0055FF" />
      <path d={MARK_PATH} fill="white" />
    </svg>
  );
}
