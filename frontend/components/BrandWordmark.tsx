import Image from "next/image";

// Literature's division lockup: the existing four-part S emblem at a reduced scale,
// paired with the editorial serif used throughout the Literature platform.
// The parent Siamsil Technologies wordmark remains a separate brand asset.
export default function BrandWordmark({ variant = "white" }: { variant?: "white" | "navy" | "auto" }) {
  return (
    <span className={`brand-lockup literature-lockup literature-lockup-${variant}`}>
      <Image className="literature-emblem" src="/siamsil-s-emblem.svg" alt="" width={24} height={24} priority unoptimized />
      <span className="literature-wordmark">Siamsil Literature</span>
    </span>
  );
}
