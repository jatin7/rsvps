import { describe, expect, it } from "vitest";
import {
  describeDatabase,
  isLocalDatabase,
  resetRefusal,
  sampleDataRefusal,
} from "@/server/db/safety";

const LOCAL = "postgres://rsvp_dev:s3cret@127.0.0.1:5432/rsvp_dev";
const REMOTE = "postgres://rsvp_app:s3cret@db.example.com:5432/rsvp";

describe("database script guards", () => {
  it("treats only this machine as local", () => {
    expect(isLocalDatabase(LOCAL)).toBe(true);
    expect(isLocalDatabase("postgres://u@localhost/db")).toBe(true);
    expect(isLocalDatabase("postgres://u@[::1]/db")).toBe(true);
    expect(isLocalDatabase(REMOTE)).toBe(false);
  });

  it("describes a database without its password", () => {
    expect(describeDatabase(REMOTE)).toBe('"rsvp" on db.example.com');
    expect(describeDatabase(REMOTE)).not.toContain("s3cret");
  });

  it("allows a reset only on a local, non-production database", () => {
    const base = {
      databaseUrl: LOCAL,
      nodeEnv: "development",
      allowRemote: false,
    };
    expect(resetRefusal(base)).toBeUndefined();
    expect(resetRefusal({ ...base, nodeEnv: "production" })).toMatch(
      /production/,
    );
    expect(resetRefusal({ ...base, databaseUrl: REMOTE })).toMatch(
      /--allow-remote/,
    );
    expect(
      resetRefusal({ ...base, databaseUrl: REMOTE, allowRemote: true }),
    ).toBeUndefined();
    // Production can't be overridden.
    expect(
      resetRefusal({
        databaseUrl: REMOTE,
        nodeEnv: "production",
        allowRemote: true,
      }),
    ).toMatch(/production/);
  });

  it("adds sample data only locally, outside production, unless declined", () => {
    const base = {
      databaseUrl: LOCAL,
      nodeEnv: "development",
      requested: true,
    };
    expect(sampleDataRefusal(base)).toBeUndefined();
    expect(sampleDataRefusal({ ...base, requested: false })).toMatch(
      /--no-sample-data/,
    );
    expect(sampleDataRefusal({ ...base, nodeEnv: "production" })).toMatch(
      /production/,
    );
    expect(sampleDataRefusal({ ...base, databaseUrl: REMOTE })).toMatch(
      /not on this machine/,
    );
  });
});
