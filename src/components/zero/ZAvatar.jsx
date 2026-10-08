import { COLORS, FONTS } from "../../theme";

/** Zero's mark: a "Z" on deep green. */
export function ZAvatar({ size = 26, radius = 8 }) {
  return <span aria-hidden="true" style={{ width: size, height: size, flex: `0 0 ${size}px`, borderRadius: radius, background: COLORS.deep, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONTS.display, fontWeight: 700, fontSize: size * 0.5, color: "#7FC9AC" }}>Z</span>;
}
