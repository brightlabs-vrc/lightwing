import { describe, expect, test } from "vitest";
import {
  inferFinishTimes,
  parseMarginToSeconds,
  parsePenaltyStatus,
  formatPenaltyStatus,
  computePenaltyResultDetails,
  computeRaceEffectiveResults,
  editedToRaceResultInput,
  sortDerivedRows,
  getNextAvailableNumber,
  reorderAndRenumberRows,
  autoAssignSequential,
  findDuplicateFieldValues,
  sortRaceResultInputs,
  type DerivedRow,
  type EditedResult,
  EMPTY_EDIT,
} from "./standings";

function makeMockRow(
  userId: string,
  position: string,
  finishTime: string,
  margin: string,
  rowState: "unchanged" | "new" | "modified" | "pending_delete" = "unchanged"
): DerivedRow {
  return {
    member: {
      userId,
      name: "User_" + userId,
      slug: "",
      image: "",
      siteRole: "USER",
      classTier: null as unknown as string,
      teamId: "",
      teamName: "",
      teamSlug: "",
      rosterRole: "",
    },
    savedResult: undefined,
    edit: {
      ...EMPTY_EDIT,
      position,
      finishTime,
      margin,
    },
    rowState,
  };
}

describe("inferFinishTimes", () => {
  test("standard contiguous positions with cumulative margins", () => {
    // Cumulative (netkeiba scale):
    // pos 1: 1:30.0
    // pos 2: 1:30.0 + 1 1/2 lengths (0.25s) = 1:30.25 -> formatted 1:30.3
    // pos 3: 1:30.25 + nose (0s) = 1:30.3
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "1 1/2"),
      makeMockRow("user3", "3", "", "nose"),
    ];

    const editedResults: Record<string, EditedResult> = {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
    };

    const result = inferFinishTimes(rows, editedResults);

    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.inferredCount).toBe(2);
      // user2: 1:30.0 + 0.25 = 1:30.25 -> formatted 1:30.3
      expect(result.edits.user2.finishTime).toBe("1:30.3");
      // user3: 1:30.25 + 0 = 1:30.25 -> formatted 1:30.3
      expect(result.edits.user3.finishTime).toBe("1:30.3");
    }
  });

  test("more distinct cumulative math", () => {
    // Cumulative (netkeiba scale):
    // pos 1: 1:20.0 (80.0s)
    // pos 2: + 2 lengths (0.3s) = 1:20.3
    // pos 3: + 3 lengths (0.5s) = 1:20.8
    const rows = [
      makeMockRow("user1", "1", "1:20.0", ""),
      makeMockRow("user2", "2", "", "2"),
      makeMockRow("user3", "3", "", "3"),
    ];

    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
    });

    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.inferredCount).toBe(2);
      expect(result.edits.user2.finishTime).toBe("1:20.3");
      expect(result.edits.user3.finishTime).toBe("1:20.8");
    }
  });

  test("repeated inference: rerun after changing leader time recalculates downstream cumulatively", () => {
    const rows = [
      makeMockRow("user1", "1", "1:32.0", ""), // Updated leader time
      makeMockRow("user2", "2", "1:30.8", "1 1/2"),
      makeMockRow("user3", "3", "1:30.8", "nose"),
    ];

    const editedResults: Record<string, EditedResult> = {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
    };

    const result = inferFinishTimes(rows, editedResults);

    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.inferredCount).toBe(2);
      expect(result.edits.user2.finishTime).toBe("1:32.3");
      expect(result.edits.user3.finishTime).toBe("1:32.3");
    }
  });

  test("repeated inference: rerun after changing upstream margin recalculates downstream cumulatively", () => {
    const rows = [
      makeMockRow("user1", "1", "1:20.0", ""),
      makeMockRow("user2", "2", "1:21.0", "4"), // Changed margin from 2 to 4 lengths (0.7s)
      makeMockRow("user3", "3", "1:22.5", "3"),
    ];

    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
    });

    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.inferredCount).toBe(2);
      expect(result.edits.user2.finishTime).toBe("1:20.7");
      expect(result.edits.user3.finishTime).toBe("1:21.2");
    }
  });

  test("error on missing position 1 row", () => {
    const rows = [
      makeMockRow("user2", "2", "", "1"),
      makeMockRow("user3", "3", "", "1"),
    ];
    const result = inferFinishTimes(rows, {
      user2: rows[0].edit,
      user3: rows[1].edit,
    });
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toContain("Missing position 1 in the standings sequence. Infer time requires contiguous official finishing positions starting from 1.");
    }
  });

  test("error on gap in sequence", () => {
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "1"),
      makeMockRow("user4", "4", "", "1"),
    ];
    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user4: rows[2].edit,
    });
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toContain("Missing position 3 in the standings sequence. Infer time requires contiguous official finishing positions starting from 1.");
    }
  });

  test("error on duplicate position", () => {
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "1"),
      makeMockRow("user3", "2", "", "1"),
    ];
    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
    });
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toBe("Duplicate position 2 detected in standings.");
    }
  });

  test("error on non-numeric position", () => {
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2a", "", "1"),
    ];
    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
    });
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toBe("All rows participating in infer time must have numeric finishing positions.");
    }
  });

  test("error on blank position", () => {
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "", "", "1"),
    ];
    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
    });
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toBe("All rows participating in infer time must have numeric finishing positions.");
    }
  });

  test("error on position 1 missing leader finish time", () => {
    const rows = [
      makeMockRow("user1", "1", "", ""),
      makeMockRow("user2", "2", "", "1"),
    ];
    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
    });
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toBe("Unable to parse the leader finish time. Use m:ss.t format (e.g. 1:32.1).");
    }
  });

  test("error on blank or zero margin in downstream rows", () => {
    const blankRows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", ""),
    ];
    const resultBlank = inferFinishTimes(blankRows, {
      user1: blankRows[0].edit,
      user2: blankRows[1].edit,
    });
    expect("error" in resultBlank).toBe(true);
    if ("error" in resultBlank) {
      expect(resultBlank.error).toBe("Position 2 has an empty or zero margin, which blocks cumulative inference.");
    }

    const zeroRows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "0"),
    ];
    const resultZero = inferFinishTimes(zeroRows, {
      user1: zeroRows[0].edit,
      user2: zeroRows[1].edit,
    });
    expect("error" in resultZero).toBe(true);
    if ("error" in resultZero) {
      expect(resultZero.error).toBe("Position 2 has an empty or zero margin, which blocks cumulative inference.");
    }

    const dashRows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "—"),
    ];
    const resultDash = inferFinishTimes(dashRows, {
      user1: dashRows[0].edit,
      user2: dashRows[1].edit,
    });
    expect("error" in resultDash).toBe(true);
    if ("error" in resultDash) {
      expect(resultDash.error).toBe("Position 2 has an empty or zero margin, which blocks cumulative inference.");
    }
  });

  test("error on unrecognized margin text, but nose/head infer the same time", () => {
    const garbageRows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "foo"),
    ];
    const resultGarbage = inferFinishTimes(garbageRows, {
      user1: garbageRows[0].edit,
      user2: garbageRows[1].edit,
    });
    expect("error" in resultGarbage).toBe(true);
    if ("error" in resultGarbage) {
      expect(resultGarbage.error).toBe("Position 2 has an empty or zero margin, which blocks cumulative inference.");
    }

    const deadHeatRows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "nose"),
      makeMockRow("user3", "3", "", "head"),
    ];
    const resultDeadHeat = inferFinishTimes(deadHeatRows, {
      user1: deadHeatRows[0].edit,
      user2: deadHeatRows[1].edit,
      user3: deadHeatRows[2].edit,
    });
    expect("error" in resultDeadHeat).toBe(false);
    if (!("error" in resultDeadHeat)) {
      expect(resultDeadHeat.inferredCount).toBe(2);
      expect(resultDeadHeat.edits.user2.finishTime).toBe("1:30.0");
      expect(resultDeadHeat.edits.user3.finishTime).toBe("1:30.0");
    }
  });

  test("rows with pending_delete are completely ignored", () => {
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "1"),
      makeMockRow("user3", "3", "", "1", "pending_delete"), // ignored, sequence is still contiguous from 1 to 2!
    ];

    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
    });

    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.inferredCount).toBe(1);
      expect(result.edits.user2.finishTime).toBe("1:30.2");
      expect(result.edits.user3.finishTime).toBe("");
    }
  });

  test("DSQ, DNF, and DNS rows are excluded from time inference", () => {
    const rows = [
      makeMockRow("user1", "1", "1:30.0", ""),
      makeMockRow("user2", "2", "", "1"),
      makeMockRow("user3", "3", "", "1"),
      makeMockRow("user5", "4", "", "1"),
      makeMockRow("user4", "2", "", "3"),
    ];
    // Override edits with resultStatus
    rows[1].edit = { ...rows[1].edit, resultStatus: "DSQ" };
    rows[2].edit = { ...rows[2].edit, resultStatus: "DNF" };
    rows[3].edit = { ...rows[3].edit, resultStatus: "DNS" };

    const result = inferFinishTimes(rows, {
      user1: rows[0].edit,
      user2: rows[1].edit,
      user3: rows[2].edit,
      user5: rows[3].edit,
      user4: rows[4].edit,
    });

    // DSQ, DNF, and DNS rows excluded — sequence is now position 1 (user1) and 2 (user4)
    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.inferredCount).toBe(1);
      // user4: 1:30.0 + 3 lengths (0.5s) = 1:30.5
      expect(result.edits.user4.finishTime).toBe("1:30.5");
      // DSQ/DNF/DNS rows were not modified
      expect(result.edits.user2.finishTime).toBe("");
      expect(result.edits.user3.finishTime).toBe("");
      expect(result.edits.user5.finishTime).toBe("");
    }
  });
});

describe("parsePenaltyStatus & formatPenaltyStatus & computePenaltyResultDetails", () => {
  test("parses standard and terminal penalty statuses", () => {
    expect(parsePenaltyStatus("")).toEqual({ type: "NONE" });
    expect(parsePenaltyStatus("dsq")).toEqual({ type: "DSQ" });
    expect(parsePenaltyStatus("DNF")).toEqual({ type: "DNF" });
    expect(parsePenaltyStatus("DNS")).toEqual({ type: "DNS" });
    expect(parsePenaltyStatus("DEFERRED")).toEqual({ type: "DEFERRED" });
  });

  test("parses POS and PTS reduction penalty statuses", () => {
    expect(parsePenaltyStatus("PEN (POS-3)")).toEqual({ type: "POS", amount: 3 });
    expect(parsePenaltyStatus("pen (pos-5)")).toEqual({ type: "POS", amount: 5 });
    expect(parsePenaltyStatus("PEN (PTS-3)")).toEqual({ type: "PTS", amount: 3 });
    expect(parsePenaltyStatus("pen (pts-10)")).toEqual({ type: "PTS", amount: 10 });
  });

  test("formats penalty status strings correctly", () => {
    expect(formatPenaltyStatus("NONE")).toBe("");
    expect(formatPenaltyStatus("DSQ")).toBe("DSQ");
    expect(formatPenaltyStatus("DNF")).toBe("DNF");
    expect(formatPenaltyStatus("DNS")).toBe("DNS");
    expect(formatPenaltyStatus("POS", 3)).toBe("PEN (POS-3)");
    expect(formatPenaltyStatus("PTS", 5)).toBe("PEN (PTS-5)");
  });

  test("computes race effective results with promotion of P2 when P1 receives POS-1 penalty", () => {
    // Scenario: P1 (Muzakii) receives PEN (POS-1), P2 (RealMegu) has no penalty.
    // In GII: Pos 1 = 19 pts, Pos 2 = 15 pts, Pos 3 = 12 pts
    const p1 = { userId: "muzakii", position: 1, resultStatus: "PEN (POS-1)" };
    const p2 = { userId: "realmegu", position: 2, resultStatus: "" };
    const p3 = { userId: "orfevrefan", position: 3, resultStatus: "" };

    const map = computeRaceEffectiveResults([p1, p2, p3], "GII");

    const p1Details = map.get(p1)!;
    const p2Details = map.get(p2)!;
    const p3Details = map.get(p3)!;

    // RealMegu (originally P2) is promoted to P1 (effectivePosition 1, 19 awarded points)
    expect(p2Details.effectivePosition).toBe(1);
    expect(p2Details.awardedPoints).toBe(19);

    // Muzakii (originally P1) is demoted to P2 (effectivePosition 2, 15 awarded points)
    expect(p1Details.effectivePosition).toBe(2);
    expect(p1Details.awardedPoints).toBe(15);

    // Orfevrefan remains P3 (effectivePosition 3, 12 awarded points)
    expect(p3Details.effectivePosition).toBe(3);
    expect(p3Details.awardedPoints).toBe(12);
  });

  test("computes penalty result details for POS and PTS penalties", () => {
    // In GII: Pos 1 = 19 pts, Pos 2 = 15 pts, Pos 3 = 12 pts
    const posDetails = computePenaltyResultDetails(1, "PEN (POS-1)", "GII");
    expect(posDetails).toEqual({
      physicalPosition: 1,
      effectivePosition: 2,
      basePoints: 19,
      awardedPoints: 15,
      penaltyType: "POS",
      penaltyAmount: 1,
      hasPenalty: true,
    });

    const ptsDetails = computePenaltyResultDetails(1, "PEN (PTS-4)", "GII");
    expect(ptsDetails).toEqual({
      physicalPosition: 1,
      effectivePosition: 1,
      basePoints: 19,
      awardedPoints: 15,
      penaltyType: "PTS",
      penaltyAmount: 4,
      hasPenalty: true,
    });

    const normalDetails = computePenaltyResultDetails(1, "", "GII");
    expect(normalDetails).toEqual({
      physicalPosition: 1,
      effectivePosition: 1,
      basePoints: 19,
      awardedPoints: 19,
      penaltyType: "NONE",
      hasPenalty: false,
    });
  });
});

describe("parseMarginToSeconds (netkeiba scale)", () => {
  test("zero-equivalent inputs", () => {
    expect(parseMarginToSeconds("")).toBe(0);
    expect(parseMarginToSeconds("—")).toBe(0);
    expect(parseMarginToSeconds("-")).toBe(0);
    expect(parseMarginToSeconds("0")).toBe(0);
  });

  test("nose and head carry no time difference", () => {
    expect(parseMarginToSeconds("nose")).toBe(0);
    expect(parseMarginToSeconds("Nose")).toBe(0);
    expect(parseMarginToSeconds("ハナ")).toBe(0);
    expect(parseMarginToSeconds("head")).toBe(0);
    expect(parseMarginToSeconds("アタマ")).toBe(0);
    expect(parseMarginToSeconds("dead heat")).toBe(0);
    expect(parseMarginToSeconds("同着")).toBe(0);
  });

  test("neck is distinct from a half length", () => {
    expect(parseMarginToSeconds("neck")).toBeCloseTo(0.05, 9);
    expect(parseMarginToSeconds("クビ")).toBeCloseTo(0.05, 9);
    expect(parseMarginToSeconds("1/2")).toBeCloseTo(0.1, 9);
  });

  test("official length anchors", () => {
    const cases: Array<[string, number]> = [
      ["3/4", 0.15],
      ["1", 0.2],
      ["1 length", 0.2],
      ["length", 0.2],
      ["2馬身", 0.3],
      ["1 1/4", 0.2],
      ["1 1/2", 0.25],
      ["1 3/4", 0.3],
      ["2", 0.3],
      ["2 1/2", 0.4],
      ["3", 0.5],
      ["3 1/2", 0.6],
      ["4", 0.7],
      ["5", 0.85],
      ["6", 1.0],
      ["7", 1.15],
      ["8", 1.3],
      ["9", 1.45],
      ["10", 1.6],
      ["大差", 1.7],
    ];
    for (const [input, want] of cases) {
      expect(parseMarginToSeconds(input), input).toBeCloseTo(want, 9);
    }
  });
});

describe("editedToRaceResultInput", () => {
  test("sets clearStatus=true and clearPosition=true when fields are cleared", () => {
    const payload = editedToRaceResultInput("user-1", {
      ...EMPTY_EDIT,
      position: "",
      resultStatus: "",
    });
    expect(payload.position).toBeNull();
    expect(payload.resultStatus).toBeNull();
    expect(payload.clearPosition).toBe(true);
    expect(payload.clearStatus).toBe(true);
  });

  test("sets clearStatus=true when clearing DEFERRED while keeping position", () => {
    const payload = editedToRaceResultInput("user-1", {
      ...EMPTY_EDIT,
      position: "2",
      points: "12",
      resultStatus: "",
    });
    expect(payload.position).toBe(2);
    expect(payload.resultStatus).toBeNull();
    expect(payload.clearPosition).toBe(false);
    expect(payload.clearStatus).toBe(true);
  });

  test("sets clearStatus=false and clearPosition=false when values are present", () => {
    const payload = editedToRaceResultInput("user-1", {
      ...EMPTY_EDIT,
      position: "1",
      points: "15",
      resultStatus: "DEFERRED",
    });
    expect(payload.position).toBe(1);
    expect(payload.resultStatus).toBe("DEFERRED");
    expect(payload.clearPosition).toBe(false);
    expect(payload.clearStatus).toBe(false);
  });
});

function makeRichRow(
  userId: string,
  name: string,
  opts: {
    gateNumber?: string;
    position?: string;
    resultStatus?: string;
    rowState?: "unchanged" | "new" | "modified" | "pending_delete";
  } = {},
): DerivedRow {
  return {
    member: {
      userId,
      name,
      slug: "",
      image: "",
      siteRole: "USER",
      classTier: null as unknown as string,
      teamId: "",
      teamName: "",
      teamSlug: "",
      rosterRole: "",
    },
    savedResult: undefined,
    edit: {
      ...EMPTY_EDIT,
      gateNumber: opts.gateNumber ?? "",
      position: opts.position ?? "",
      resultStatus: opts.resultStatus ?? "",
    },
    rowState: opts.rowState ?? "unchanged",
  };
}

describe("standings sorting, reordering & quick-assign helpers", () => {
  test("sortDerivedRows in auto mode sorts by draw when race has not started", () => {
    const rows = [
      makeRichRow("u1", "Charlie", { gateNumber: "3", position: "1" }),
      makeRichRow("u2", "Alice", { gateNumber: "" }),
      makeRichRow("u3", "Bob", { gateNumber: "1", position: "2" }),
      makeRichRow("u4", "Delta", { gateNumber: "2", rowState: "pending_delete" }),
    ];

    const sorted = sortDerivedRows(rows, "auto", true);
    expect(sorted.map((r) => r.member.userId)).toEqual(["u3", "u1", "u2", "u4"]);
  });

  test("sortDerivedRows in auto mode sorts by position when race has started, with terminals and deletions last", () => {
    const rows = [
      makeRichRow("u1", "Alpha", { gateNumber: "4", position: "" }),
      makeRichRow("u2", "Bravo", { gateNumber: "1", position: "2", resultStatus: "DSQ" }),
      makeRichRow("u3", "Charlie", { gateNumber: "3", position: "2" }),
      makeRichRow("u4", "Delta", { gateNumber: "2", position: "1" }),
      makeRichRow("u5", "Echo", { gateNumber: "5", position: "3", rowState: "pending_delete" }),
    ];

    const sorted = sortDerivedRows(rows, "auto", false);
    // Active ranked (u4 pos 1, u3 pos 2), active unranked (u1), terminal (u2 DSQ), pending_delete (u5)
    expect(sorted.map((r) => r.member.userId)).toEqual(["u4", "u3", "u1", "u2", "u5"]);
  });

  test("sortDerivedRows in name mode sorts alphabetically regardless of draw/position", () => {
    const rows = [
      makeRichRow("u1", "Zelda", { position: "1" }),
      makeRichRow("u2", "Aaron", { position: "3" }),
      makeRichRow("u3", "Midna", { position: "2" }),
    ];
    const sorted = sortDerivedRows(rows, "name", false);
    expect(sorted.map((r) => r.member.name)).toEqual(["Aaron", "Midna", "Zelda"]);
  });

  test("getNextAvailableNumber returns smallest unused positive integer among active rows", () => {
    const rows = [
      makeRichRow("u1", "A", { position: "1" }),
      makeRichRow("u2", "B", { position: "3" }),
      makeRichRow("u3", "C", { position: "2", resultStatus: "DNF" }), // terminal ignored
      makeRichRow("u4", "D", { position: "2", rowState: "pending_delete" }), // deleted ignored
    ];
    expect(getNextAvailableNumber(rows, "position")).toBe(2);

    const contiguous = [
      makeRichRow("u1", "A", { gateNumber: "1" }),
      makeRichRow("u2", "B", { gateNumber: "2" }),
    ];
    expect(getNextAvailableNumber(contiguous, "gateNumber")).toBe(3);
  });

  test("reorderAndRenumberRows reorders active rows and renumbers sequentially", () => {
    const rows = [
      makeRichRow("u1", "A", { position: "1" }),
      makeRichRow("u2", "B", { position: "2" }),
      makeRichRow("u3", "C", { position: "3" }),
      makeRichRow("u4", "D", { position: "", resultStatus: "DNS" }),
    ];

    const patches = reorderAndRenumberRows(rows, "u3", "u1", "position");
    expect(patches).toEqual({
      u3: { position: "1" },
      u1: { position: "2" },
      u2: { position: "3" },
    });
    expect(patches.u4).toBeUndefined();
  });

  test("autoAssignSequential assigns 1..N sequentially and supports preserveExisting and shuffle", () => {
    const rows = [
      makeRichRow("u1", "A", { gateNumber: "2" }),
      makeRichRow("u2", "B", { gateNumber: "" }),
      makeRichRow("u3", "C", { gateNumber: "" }),
    ];

    const fillGaps = autoAssignSequential(rows, "gateNumber", { preserveExisting: true });
    expect(fillGaps).toEqual({
      u2: { gateNumber: "1" },
      u3: { gateNumber: "3" },
    });

    const overwriteAll = autoAssignSequential(rows, "gateNumber");
    expect(overwriteAll).toEqual({
      u1: { gateNumber: "1" },
      u2: { gateNumber: "2" },
      u3: { gateNumber: "3" },
    });

    const shuffled = autoAssignSequential(rows, "gateNumber", {
      shuffle: true,
      rng: () => 0.1,
    });
    const assignedValues = ["u1", "u2", "u3"]
      .map((id) => shuffled[id]?.gateNumber ?? rows.find((r) => r.member.userId === id)!.edit.gateNumber)
      .sort();
    expect(assignedValues).toEqual(["1", "2", "3"]);
  });

  test("findDuplicateFieldValues detects duplicate active positions/draws", () => {
    const rows = [
      makeRichRow("u1", "A", { position: "1" }),
      makeRichRow("u2", "B", { position: "1" }),
      makeRichRow("u3", "C", { position: "2" }),
      makeRichRow("u4", "D", { position: "2", resultStatus: "DSQ" }),
    ];
    const dups = findDuplicateFieldValues(rows, "position");
    expect(dups.has("u1")).toBe(true);
    expect(dups.has("u2")).toBe(true);
    expect(dups.has("u3")).toBe(false);
    expect(dups.has("u4")).toBe(false);
  });

  test("sortRaceResultInputs sorts payload by position, then gateNumber, then userId", () => {
    const inputs = [
      editedToRaceResultInput("u-no-pos", { ...EMPTY_EDIT, gateNumber: "2" }),
      editedToRaceResultInput("u-p3", { ...EMPTY_EDIT, position: "3", gateNumber: "1" }),
      editedToRaceResultInput("u-p1", { ...EMPTY_EDIT, position: "1", gateNumber: "4" }),
      editedToRaceResultInput("u-no-pos-g1", { ...EMPTY_EDIT, gateNumber: "1" }),
    ];
    const sorted = sortRaceResultInputs(inputs);
    expect(sorted.map((i) => i.userId)).toEqual(["u-p1", "u-p3", "u-no-pos-g1", "u-no-pos"]);
  });
});

