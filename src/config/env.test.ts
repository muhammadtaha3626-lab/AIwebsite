import { afterEach, describe, expect, it } from "vitest";
import { getPublicEnv, isSupabaseConfigured } from "./env";

const keys = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_APP_URL",
] as const;

afterEach(() => {
  for (const key of keys) {
    delete process.env[key];
  }
});

describe("env validation", () => {
  it("treats missing Supabase env as not configured", () => {
    expect(isSupabaseConfigured()).toBe(false);
    expect(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
  });

  it("detects configured public Supabase values", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-anon-key";
    expect(isSupabaseConfigured()).toBe(true);
  });
});
