import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: mocks.findUnique, create: mocks.create, updateMany: mocks.updateMany } } }));
import { resolveFirebaseAccount } from "./accounts";

describe("Firebase account mapping", () => {
  beforeEach(() => vi.resetAllMocks());
  it("does not attach Firebase to a local password account by email", async () => {
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "local-admin", firebaseUid: null, passwordHash: "hash" });
    expect(await resolveFirebaseAccount({ uid: "new-firebase", email: "Admin@example.com" })).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("does not take over an account still linked to another Firebase user", async () => {
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "u", firebaseUid: "other", passwordHash: null });
    expect(await resolveFirebaseAccount({ uid: "new", email: "person@example.com" })).toBeNull();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("re-links a Firebase account whose old link was cleared", async () => {
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "u", name: "A", email: "person@example.com", firebaseUid: null, passwordHash: null });
    mocks.updateMany.mockResolvedValue({ count: 1 });
    expect(await resolveFirebaseAccount({ uid: "new", email: "Person@example.com" })).toEqual({ id: "u", name: "A", email: "person@example.com" });
    expect(mocks.updateMany).toHaveBeenCalledWith({ where: { id: "u", firebaseUid: null }, data: { firebaseUid: "new" } });
  });
  it("creates only a customer for a new identity", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.create.mockResolvedValue({ id: "new", name: null, email: "person@example.com" });
    await resolveFirebaseAccount({ uid: "firebase", email: " Person@EXAMPLE.com " });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ email: "person@example.com", firebaseUid: "firebase", roles: { create: { role: "CUSTOMER" } } }) }));
  });
  it("uses the existing linked account by UID", async () => {
    mocks.findUnique.mockResolvedValueOnce({ id: "linked", name: "A", email: "person@example.com" });
    expect(await resolveFirebaseAccount({ uid: "firebase", email: "person@example.com" })).toEqual({ id: "linked", name: "A", email: "person@example.com" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
