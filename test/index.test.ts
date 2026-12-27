import { describe, it, expect } from "vitest";
import worker from "../src/index";
describe("configuration", () => {
  it("fails closed without server configuration", async () => {
    const response = await worker.fetch(new Request("https://example.com/onboarding"), {FORM_ORIGIN:"",SUPABASE_URL:"",SUPABASE_SERVICE_ROLE_KEY:""});
    expect(response.status).toBe(503);
  });
});
