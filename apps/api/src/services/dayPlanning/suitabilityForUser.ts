export type UserJumpProfile = {
  licenseLevel?: string | null;
  totalJumps?: number | null;
  disciplines?: string[] | null;
};

export type UserSuitabilityRequest = {
  userId: number;
  dropzoneId: number;
};

export type SuitabilityActivity = "STUDENT" | "TANDEM" | "FUN_JUMP" | "WINGSUIT" | "CANOPY_COURSE";

export type SuitabilityForUser = {
  derived: {
    licenseBand: "STUDENT" | "LICENSED" | "UNKNOWN";
    jumpBand: "NEW" | "INTERMEDIATE" | "EXPERIENCED" | "UNKNOWN";
    disciplineFocus: "WINGSUIT" | "GENERAL";
  };
  activitiesToEvaluate: SuitabilityActivity[];
  note: string;
};

export async function buildSuitabilityForUser(
  prisma: any,
  req: UserSuitabilityRequest
): Promise<SuitabilityForUser> {
  const athlete = await prisma.athlete
    .findUnique({
      where: { userId: req.userId },
      select: { licenseLevel: true, totalJumps: true, disciplines: true },
    })
    .catch(() => null);

  const licenseLevel = athlete?.licenseLevel ?? null;
  const totalJumps = typeof athlete?.totalJumps === "number" ? athlete.totalJumps : null;
  const disciplines = Array.isArray(athlete?.disciplines) ? (athlete!.disciplines as any[]).filter((d) => typeof d === "string") : [];

  const licenseBand =
    licenseLevel === "STUDENT" ? "STUDENT" : licenseLevel && licenseLevel !== "NONE" ? "LICENSED" : "UNKNOWN";

  const jumpBand =
    totalJumps == null
      ? "UNKNOWN"
      : totalJumps < 50
        ? "NEW"
        : totalJumps < 200
          ? "INTERMEDIATE"
          : "EXPERIENCED";

  const disciplineFocus =
    disciplines.some((d) => String(d).toLowerCase().includes("wingsuit")) ? "WINGSUIT" : "GENERAL";

  const activitiesToEvaluate: SuitabilityActivity[] = [];
  if (licenseBand === "STUDENT") activitiesToEvaluate.push("STUDENT");
  // Always include tandem for “is DZ operating for tandems?” type questions.
  activitiesToEvaluate.push("TANDEM");
  activitiesToEvaluate.push("FUN_JUMP");
  if (disciplineFocus === "WINGSUIT") activitiesToEvaluate.push("WINGSUIT");
  if (jumpBand === "NEW") activitiesToEvaluate.push("CANOPY_COURSE");

  return {
    derived: { licenseBand, jumpBand, disciplineFocus },
    activitiesToEvaluate: Array.from(new Set(activitiesToEvaluate)),
    note: "Derived from Athlete. Used to choose which weather activities to evaluate; not a waiver of DZ rules.",
  };
}

