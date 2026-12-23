import { twMerge } from "tailwind-merge";

export interface UtxoPageFrameProps {
  /** Card height class. The list and review cards are 752px, the result card 608px. */
  heightClass?: string;
  children: React.ReactNode;
}

/** Full-tab card. Its width follows the parent; the page or story decides the column. */
export default function UtxoPageFrame({
  heightClass = "h-[752px]",
  children,
}: UtxoPageFrameProps) {
  return (
    <div
      className={twMerge(
        "flex w-full flex-col overflow-hidden rounded-3xl bg-icy-blue-950 font-sans",
        heightClass,
      )}
    >
      {children}
    </div>
  );
}
