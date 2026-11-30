import logoUrl from "../../../assets/brand-logo.svg";

// The wordmark beside this image supplies the accessible brand name.
export function BrandMark() {
  return (
    <img
      className="brand-mark"
      src={logoUrl}
      width={128}
      height={104}
      alt=""
      decoding="async"
      draggable={false}
    />
  );
}
