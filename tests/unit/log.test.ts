import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger, REDACT } from "@/lib/server/log";

/** A pino logger with the server's settings that writes into an array instead of stdout */
function capture(level = "info") {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _enc, done) {
      lines.push(JSON.parse(String(chunk)));
      done();
    },
  });
  return { log: createLogger(stream, level), lines };
}

describe("pino server log", () => {
  it("writes one JSON line with level, time and message", () => {
    const { log, lines } = capture();
    log.info({ userId: "u1" }, "studio change");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: "info", msg: "studio change", userId: "u1" });
    expect(String(lines[0].time)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it("leaves out the process id and host name", () => {
    const { log, lines } = capture();
    log.warn("x");
    expect(lines[0]).not.toHaveProperty("pid");
    expect(lines[0]).not.toHaveProperty("hostname");
  });

  it("hides secrets at the top level and one level down", () => {
    const { log, lines } = capture();
    log.info({ password: "p", token: "t", name: "Ali", user: { passwordHash: "h", cookie: "c", email: "a@b.com" } }, "login");
    expect(lines[0]).toMatchObject({ password: "[hidden]", token: "[hidden]", name: "Ali" });
    expect(lines[0].user).toEqual({ passwordHash: "[hidden]", cookie: "[hidden]", email: "a@b.com" });
  });

  it("hides every key in REDACT", () => {
    const { log, lines } = capture();
    log.info(Object.fromEntries(REDACT.map((k) => [k, "secret"])), "all");
    for (const k of REDACT) expect(lines[0][k]).toBe("[hidden]");
  });

  it("drops lines below its level", () => {
    const { log, lines } = capture("warn");
    log.info("not written");
    log.debug("not written");
    log.error("written");
    expect(lines.map((l) => l.level)).toEqual(["error"]);
  });

  it("logs an error with its message and stack under err", () => {
    const { log, lines } = capture();
    log.error({ err: new Error("boom") }, "failed");
    expect(lines[0].err).toMatchObject({ type: "Error", message: "boom" });
    expect(String((lines[0].err as { stack: string }).stack)).toContain("boom");
  });
});
