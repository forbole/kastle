import { twMerge } from "tailwind-merge";

export interface UtxoPageFrameProps {
  /** Card height class. The list and review cards are 752px, the result card 608px. */
  heightClass?: string;
  children: React.ReactNode;
}

/** Full-tab canvas with the 624px card centered on it. */
export default function UtxoPageFrame({
  heightClass = "h-[752px]",
  children,
}: UtxoPageFrameProps) {
  return (
    <div className="flex min-h-screen justify-center bg-icy-blue-900 pt-10 font-sans">
      <div
        className={twMerge(
          "flex w-[624px] flex-col overflow-hidden rounded-3xl bg-icy-blue-950",
          heightClass,
        )}
      >
        {children}
      </div>
    </div>
  );
}
