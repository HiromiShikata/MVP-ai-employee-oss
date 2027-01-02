import { describe, expect, it } from "vitest";
import { DomainError } from "@/domain/entity/domainError";
import {
  LOGIN_FAILURE_LIMIT_PER_ACCOUNT,
  LOGIN_FAILURE_LIMIT_PER_SOURCE,
} from "@/domain/entity/loginFailure";
import {
  createTwoFactorTestHarness,
  type TestUser,
} from "@/domain/usecase/twoFactorTestDoubles";
import { sessionCreateWithTwoFactor } from "@/domain/usecase/twoFactorUseCase";

const PASSWORD = "correct horse battery staple";
const WRONG_PASSWORD = "wrong password value";
const FIFTEEN_MINUTES = 15 * 60 * 1000;

const member: TestUser = {
  id: "user-member",
  tenantId: "tenant-a",
  email: "member@example.com",
  name: "Member",
  password: PASSWORD,
  status: "active",
  isOwner: false,
  isSuperAdmin: false,
};

async function failLogin(
  harness: Awaited<ReturnType<typeof createTwoFactorTestHarness>>,
  email: string,
  clientAddress: string | null,
  times: number,
): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await expect(
      sessionCreateWithTwoFactor(
        harness.dependencies,
        email,
        WRONG_PASSWORD,
        clientAddress,
      ),
    ).rejects.toMatchObject({ kind: "unauthenticated" });
  }
}

describe("login failure limits", { timeout: 300000 }, () => {
  it("blocks the account after repeated wrong passwords, even with the right password", async () => {
    const harness = await createTwoFactorTestHarness([member]);
    await failLogin(
      harness,
      member.email,
      "203.0.113.1",
      LOGIN_FAILURE_LIMIT_PER_ACCOUNT,
    );

    const error = await sessionCreateWithTwoFactor(
      harness.dependencies,
      member.email,
      PASSWORD,
      "198.51.100.7",
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).kind).toBe("unauthenticated");
    expect((error as DomainError).message).toContain("しばらく待って");
  });

  it("releases the account once the failure window has passed", async () => {
    const harness = await createTwoFactorTestHarness([member]);
    await failLogin(
      harness,
      member.email,
      null,
      LOGIN_FAILURE_LIMIT_PER_ACCOUNT,
    );

    harness.clock.advanceMilliseconds(FIFTEEN_MINUTES + 1000);
    const issued = await sessionCreateWithTwoFactor(
      harness.dependencies,
      member.email,
      PASSWORD,
      null,
    );
    expect(issued.kind).toBe("session_issued");
  });

  it("clears the account failures after a successful password check", async () => {
    const harness = await createTwoFactorTestHarness([member]);
    await failLogin(
      harness,
      member.email,
      null,
      LOGIN_FAILURE_LIMIT_PER_ACCOUNT - 1,
    );

    const issued = await sessionCreateWithTwoFactor(
      harness.dependencies,
      member.email,
      PASSWORD,
      null,
    );
    expect(issued.kind).toBe("session_issued");
    expect(
      harness.loginFailures.rows.filter(
        (row) => row.scopeKey === `account:${member.email}`,
      ),
    ).toHaveLength(0);
  });

  it("blocks one source address across accounts after repeated failures", async () => {
    const other: TestUser = {
      ...member,
      id: "user-other",
      email: "other@example.com",
    };
    const harness = await createTwoFactorTestHarness([member, other]);
    for (let index = 0; index < LOGIN_FAILURE_LIMIT_PER_SOURCE; index += 1) {
      await expect(
        sessionCreateWithTwoFactor(
          harness.dependencies,
          `unknown-${index}@example.com`,
          WRONG_PASSWORD,
          "203.0.113.9",
        ),
      ).rejects.toMatchObject({ kind: "unauthenticated" });
    }

    await expect(
      sessionCreateWithTwoFactor(
        harness.dependencies,
        other.email,
        PASSWORD,
        "203.0.113.9",
      ),
    ).rejects.toMatchObject({ kind: "unauthenticated" });
    const fromOtherSource = await sessionCreateWithTwoFactor(
      harness.dependencies,
      other.email,
      PASSWORD,
      "198.51.100.7",
    );
    expect(fromOtherSource.kind).toBe("session_issued");
  });

  it("keeps counting failures for unknown emails so they cannot be probed without limit", async () => {
    const harness = await createTwoFactorTestHarness([member]);
    await failLogin(
      harness,
      "ghost@example.com",
      null,
      LOGIN_FAILURE_LIMIT_PER_ACCOUNT,
    );

    await expect(
      sessionCreateWithTwoFactor(
        harness.dependencies,
        "ghost@example.com",
        WRONG_PASSWORD,
        null,
      ),
    ).rejects.toMatchObject({ kind: "unauthenticated" });
  });
});
