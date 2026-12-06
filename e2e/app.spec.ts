import { clerk } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_EMAIL } from "./env";

/** Pause between Voyage-backed steps (free tier: 3 requests/minute). 0 with a paid Voyage account. */
const PACE_MS = Number(process.env.E2E_PACE_MS ?? 40_000);
const FIXTURE = "eval/fixtures/handbook.txt";

async function signIn(page: Page) {
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: E2E_EMAIL });
}

test.describe("signed out", () => {
  test("landing page is public; app pages and APIs are protected", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/DocuMind/i);

    for (const path of ["/dashboard", "/chat"]) {
      await page.goto(path);
      await expect(page).not.toHaveURL(new RegExp(`localhost:3000${path}$`));
    }

    for (const path of ["/api/documents", "/api/chats", "/api/chat?documentId=00000000-0000-4000-8000-000000000000"]) {
      expect((await request.get(path)).status(), path).toBe(401);
    }
    expect((await request.get("/api/health")).status()).toBe(200);
  });
});

test.describe("signed in", () => {
  test("upload → ready → cited answer → follow-up → history → delete", async ({ page }) => {
    await signIn(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Your Documents" })).toBeVisible();

    // Upload and wait for background indexing.
    await page.locator('input[type="file"]').setInputFiles(FIXTURE);
    const card = page.locator("article", { hasText: "handbook.txt" }).first();
    await expect(card).toBeVisible();
    await expect(card).toContainText("Ready", { timeout: 150_000 });

    await page.waitForTimeout(PACE_MS);
    await card.click();
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}$/);
    const documentId = page.url().split("/").pop()!;

    // First question: grounded, streamed, cited.
    const input = page.getByPlaceholder(/Ask a question about/);
    await input.fill("How many days of paid annual leave do employees get?");
    await input.press("Enter");
    const answers = page.locator(".markdown-body");
    await expect(answers.last()).toContainText("27", { timeout: 120_000 });
    const citation = page.getByRole("button", { name: /View citation source/ }).first();
    await expect(citation).toBeVisible({ timeout: 30_000 });

    // Citation popover shows the excerpt and links to the original file.
    await citation.click();
    await expect(page.getByText("Source Citation")).toBeVisible();
    await expect(page.getByRole("link", { name: /Open original/ })).toHaveAttribute(
      "href",
      new RegExp(`/api/documents/${documentId}/file`),
    );
    await page.getByRole("button", { name: "Close" }).click();

    // Follow-up relies on conversation memory.
    await page.waitForTimeout(PACE_MS);
    await input.fill("How many of those days can be carried over?");
    await input.press("Enter");
    await expect(answers.nth(1)).toContainText("5", { timeout: 120_000 });

    // History persists across reloads.
    await page.reload();
    await expect(page.getByText("How many of those days can be carried over?")).toBeVisible();
    await expect(page.locator(".markdown-body")).toHaveCount(2);

    // Delete from the dashboard.
    await page.goto("/dashboard");
    const readyCard = page.locator("article", { hasText: "handbook.txt" }).first();
    await readyCard.getByTitle("Delete document").click();
    await page.getByRole("button", { name: "Delete Document", exact: true }).click();
    await expect(page.locator("article", { hasText: "handbook.txt" })).toHaveCount(0);
  });
});
