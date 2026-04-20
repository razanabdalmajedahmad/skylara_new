export type BusynessLabel = "quiet" | "moderate" | "busy" | "very_busy";

export type BusynessComponents = {
  activeLoadsCount: number;
  todayBookingsCount: number;
};

export type BusynessScore = {
  score: number;
  label: BusynessLabel;
  components: BusynessComponents;
  note: string;
};

export async function computeBusynessScore(prisma: any, dropzoneId: number): Promise<BusynessScore> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);

  const [activeLoadsCount, todayBookingsCount] = await Promise.all([
    prisma.load
      .count({
        where: {
          dropzoneId,
          status: { notIn: ["COMPLETE", "CANCELLED"] },
        },
      })
      .catch(() => 0),
    prisma.booking
      .count({
        where: {
          dropzoneId,
          scheduledDate: { gte: start, lt: end },
          status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] },
        },
      })
      .catch(() => 0),
  ]);

  // Heuristic, additive-only v1: loads are a stronger "live ops" signal than bookings.
  const score = Math.max(0, Math.round(activeLoadsCount * 2 + todayBookingsCount * 0.5));

  const label: BusynessLabel =
    score <= 1 ? "quiet" : score <= 4 ? "moderate" : score <= 8 ? "busy" : "very_busy";

  return {
    score,
    label,
    components: { activeLoadsCount, todayBookingsCount },
    note: "Heuristic estimate derived from active loads + today's bookings. Not a capacity guarantee.",
  };
}

