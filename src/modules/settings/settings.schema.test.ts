import { describe, expect, it } from "vitest";
import {
  cvFileError,
  readCv,
  readSettings,
  SETTING_DEFAULTS,
  settingsSchema,
  settingsUpdateSchema,
} from "./settings.schema";

/** The full form, with blanks for anything not given. */
function parse(entries: Record<string, string | boolean>) {
  return settingsSchema.safeParse({
    openToWork: false,
    roleType: "",
    portraitId: "",
    githubUrl: "",
    sourceUrl: "",
    linkedinUrl: "",
    contactEmail: "",
    phone: "",
    ...entries,
  });
}

describe("settingsSchema", () => {
  it("trims text and turns blanks into null", () => {
    expect(parse({ openToWork: true, roleType: " Full-time " }).data).toEqual({
      openToWork: true,
      roleType: "Full-time",
      portraitId: null,
      githubUrl: null,
      sourceUrl: null,
      linkedinUrl: null,
      contactEmail: null,
      phone: null,
    });
  });

  it.each([
    ["sourceUrl", "https://github.com/MSolarMP/Portfolio", true],
    ["sourceUrl", "https://github.com/MSolarMP", false],
    ["sourceUrl", "https://evil.example/MSolarMP/Portfolio", false],
    ["contactEmail", "hello@mattcreates.co.za", true],
    ["contactEmail", "not an email", false],
    ["phone", "+27 82 123 4567", true],
    ["phone", "082-123-4567", true],
    ["phone", "call me", false],
    ["phone", "<script>", false],
  ])("checks %s %s", (key, value, ok) => {
    expect(parse({ [key]: value }).success).toBe(ok);
  });

  it("refuses unknown settings and a non-boolean openToWork", () => {
    expect(parse({ theme: "dark" }).success).toBe(false);
    expect(parse({ openToWork: "on" }).success).toBe(false);
  });

  it("accepts a partial update", () => {
    expect(settingsUpdateSchema.parse({ openToWork: true })).toEqual({ openToWork: true });
  });

  it.each(["https://github.com/MSolarMP", "https://www.github.com/msolarmp/"])(
    "accepts GitHub %s",
    (url) => {
      expect(parse({ githubUrl: url }).success).toBe(true);
    },
  );

  it.each([
    "https://github.com/MSolarMP/Portfolio",
    "https://gitlab.com/x",
    "http://github.com/x",
    "https://github.com.evil.com/x",
  ])("rejects GitHub %s", (url) =>
    expect(parse({ githubUrl: url }).error?.issues[0]?.path).toEqual(["githubUrl"]),
  );

  it.each(["https://www.linkedin.com/in/matthew-pearce", "https://za.linkedin.com/in/mp/"])(
    "accepts LinkedIn %s",
    (url) => {
      expect(parse({ linkedinUrl: url }).success).toBe(true);
    },
  );

  it.each([
    "https://www.linkedin.com/company/x",
    "https://www.linkedin.com/in/mp?trk=x",
    "https://linkedin.com.evil.com/in/x",
  ])("rejects LinkedIn %s", (url) =>
    expect(parse({ linkedinUrl: url }).error?.issues[0]?.path).toEqual(["linkedinUrl"]),
  );
});

describe("readSettings", () => {
  it("fills in defaults and ignores unknown keys", () => {
    expect(readSettings([{ key: "features", value: { duel: false } }])).toEqual(SETTING_DEFAULTS);
  });

  it("uses stored values of the right type", () => {
    expect(
      readSettings([
        { key: "openToWork", value: true },
        { key: "roleType", value: "Full-time" },
        { key: "githubUrl", value: null },
      ]),
    ).toEqual({ ...SETTING_DEFAULTS, openToWork: true, roleType: "Full-time" });
  });

  it("falls back to the default for a malformed value", () => {
    expect(readSettings([{ key: "openToWork", value: "yes" }]).openToWork).toBe(false);
  });
});

describe("CV record", () => {
  it("reads a stored record and refuses malformed ones", () => {
    const cv = { path: "documents/x.pdf", name: "CV.pdf", size: 10, uploadedAt: "2026-12-03" };
    expect(readCv(cv)).toEqual(cv);
    expect(readCv(null)).toBeNull();
    expect(readCv({ path: "" })).toBeNull();
  });

  it("only accepts a non-empty PDF under 4 MB", () => {
    const pdf = (size: number, type = "application/pdf") =>
      new File([new Uint8Array(size)], "cv.pdf", { type });
    expect(cvFileError(pdf(100))).toBeNull();
    expect(cvFileError(pdf(0))).toMatch(/Choose/);
    expect(cvFileError(pdf(100, "text/html"))).toMatch(/PDF/);
    expect(cvFileError(pdf(5 * 1024 * 1024))).toMatch(/4 MB/);
    expect(cvFileError("nope")).toMatch(/Choose/);
  });
});
