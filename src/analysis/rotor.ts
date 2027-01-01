export type SpeedBand = { blades: number; low: number; high: number };
export function checkSpeedBand(b: SpeedBand) {
  if (
    !b ||
    !Number.isInteger(b.blades) ||
    b.blades < 1 ||
    b.blades > 100 ||
    !Number.isFinite(b.low) ||
    !Number.isFinite(b.high) ||
    b.low < 0 ||
    b.high <= b.low ||
    b.high > 1e6
  )
    throw Error(
      "Check blade count and speed range. Upper speed must exceed lower speed.",
    );
}
export function crossings(hz: number[], band: SpeedBand) {
  checkSpeedBand(band);
  return hz
    .flatMap((v, i) =>
      (band.blades === 1 ? [1] : [1, band.blades]).map((order) => {
        const rpm = (60 * v) / order;
        return {
          mode: i + 1,
          hz: v,
          order,
          rpm,
          inside: rpm >= band.low && rpm <= band.high,
        };
      }),
    )
    .sort((a, b) => a.rpm - b.rpm);
}
export function rotorReport(hz: number[], b: SpeedBand) {
  return [
    "",
    "ROTATIONAL SPEED SCREEN",
    b.blades +
      " blades, " +
      b.low +
      " to " +
      b.high +
      " rpm. Fixed natural frequencies. No spin stiffening, attached mass or damping.",
    ...crossings(hz, b).map(
      (c) =>
        "Mode " +
        c.mode +
        "    order " +
        c.order +
        "    " +
        c.rpm.toFixed(2) +
        " rpm    " +
        (c.inside ? "inside" : "outside") +
        " range",
    ),
    "A frequency intersection alone does not predict vibration amplitude or a safe speed range.",
  ];
}
