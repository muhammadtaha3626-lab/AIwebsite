import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const fromMock = vi.fn();
const createUserMock = vi.fn();
const deleteUserMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceClient: () => ({
    from: fromMock,
    auth: {
      admin: {
        createUser: createUserMock,
        deleteUser: deleteUserMock,
      },
    },
  }),
}));

import { submitSignupRequest } from "./signupRequests";

function chain(result: { data?: unknown; error?: unknown }) {
  const api: Record<string, unknown> = {};
  const self = () => api;
  api.select = vi.fn(self);
  api.eq = vi.fn(self);
  api.in = vi.fn(self);
  api.insert = vi.fn(self);
  api.update = vi.fn(self);
  api.upsert = vi.fn(self);
  api.order = vi.fn(self);
  api.limit = vi.fn(self);
  api.maybeSingle = vi.fn(async () => result);
  api.single = vi.fn(async () => result);
  api.then = (onFulfilled: (value: unknown) => unknown) =>
    Promise.resolve(result).then(onFulfilled);
  return api;
}

describe("submitSignupRequest", () => {
  beforeEach(() => {
    fromMock.mockReset();
    createUserMock.mockReset();
    deleteUserMock.mockReset();
  });

  it("rejects short passwords", async () => {
    await expect(
      submitSignupRequest({
        email: "client@example.com",
        password: "short",
      }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("creates auth user, stores request, and notifies staff", async () => {
    fromMock
      .mockReturnValueOnce(chain({ data: null, error: null }))
      .mockReturnValueOnce(chain({ data: null, error: null }))
      .mockReturnValueOnce(chain({ data: { id: "req-1" }, error: null }))
      .mockReturnValueOnce(
        chain({ data: [{ user_id: "admin-1" }], error: null }),
      )
      .mockReturnValueOnce(chain({ data: null, error: null }));

    createUserMock.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const result = await submitSignupRequest({
      email: "client@example.com",
      password: "password123",
      fullName: "Client One",
    });

    expect(result.requestId).toBe("req-1");
    expect(createUserMock).toHaveBeenCalled();
  });
});
