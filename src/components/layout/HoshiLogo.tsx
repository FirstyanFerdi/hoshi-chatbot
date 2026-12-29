interface HoshiLogoProps {
  variant?: "dark" | "light";
  className?: string;
}

export function HoshiLogo({ variant = "dark", className = "" }: HoshiLogoProps) {
  const colorClass = variant === "dark" ? "text-card" : "text-ink";

  return (
    <span
      role="img"
      aria-label="HOSHI"
      className={`inline-flex items-center gap-3 select-none ${colorClass} ${className}`}
    >
      <svg
        width="26"
        height="26"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M32 4C34.2 21.2 42.8 29.8 60 32C42.8 34.2 34.2 42.8 32 60C29.8 42.8 21.2 34.2 4 32C21.2 29.8 29.8 21.2 32 4Z"
          fill="currentColor"
        />
      </svg>
      <span className="flex flex-col leading-none">
        <span
          lang="ja"
          className="font-pixel text-[28px] leading-none tracking-[0.06em]"
        >
          ホシ
        </span>
        <span
          className="mt-1 flex w-full justify-between text-[11px] font-medium leading-none tracking-[0.1em]"
          aria-hidden="true"
        >
          <span>H</span>
          <span>O</span>
          <span>S</span>
          <span>H</span>
          <span>I</span>
        </span>
      </span>
    </span>
  );
}
