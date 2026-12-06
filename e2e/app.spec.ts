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
  test("welcome page is public; app pages and APIs are protected", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/DocuMind/i);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Answers from your documents");

    for (const path of ["/dashboard", "/chat", "/chats", "/settings"]) {
      await page.goto(path);
      await expect(page).not.toHaveURL(new RegExp(`localhost:3000${path}$`));
    }

    for (const path of ["/api/documents", "/api/chats", "/api/workspaces", "/api/chat?documentId=00000000-0000-4000-8000-000000000000"]) {
      expect((await request.get(path)).status(), path).toBe(401);
    }
    expect((await request.get("/api/health")).status()).toBe(200);
  });

  test("the demo walks through every step without an account", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Try the demo/ }).first().click();
    await expect(page).toHaveURL(/\/demo$/);

    await page.getByText("Click to upload the sample files").click();
    await expect(page.getByText("Both files are indexed")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Next step/ }).click();

    await page.getByRole("button", { name: "How many days of paid leave do I get?" }).click();
    await expect(page.getByText("Sources")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^Source 1/ }).first().click();
    await expect(page.locator(".passage-active")).toContainText("27 days");

    await page.getByRole("button", { name: "Ask a follow-up" }).click();
    await page.getByRole("button", { name: "How many of those can I carry over?" }).click();
    await expect(page.getByText(/Searched for:/)).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Ask the whole workspace" }).click();
    await page.getByRole("button", { name: /first week/ }).click();
    await expect(page.getByText("it-onboarding-checklist · First week")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /Finish/ }).click();
    await expect(page.getByRole("heading", { name: /whole flow/ })).toBeVisible();
  });
});

test.describe("signed in", () => {
  test("workspace → upload → ready → cited answer → source → follow-up → history → cleanup", async ({ page }) => {
    await signIn(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Create a workspace from the sidebar.
    const wsName = `E2E ${Date.now().toString().slice(-6)}`;
    await page.getByRole("button", { name: "New workspace" }).first().click();
    await page.getByLabel("Name").fill(wsName);
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: wsName })).toBeVisible();

    // Upload into it and wait for background indexing.
    await page.getByTestId("file-input").setInputFiles(FIXTURE);
    const row = page.getByTestId("document-row").filter({ hasText: "handbook.txt" });
    await expect(row).toContainText("Ready", { timeout: 150_000 });

    await page.waitForTimeout(PACE_MS);
    await row.getByRole("link").click();
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}$/);
    const documentId = page.url().split("/").pop()!;
    await expect(page.getByRole("link", { name: /Original/ })).toHaveAttribute("href", `/api/documents/${documentId}/file`);

    // First question: grounded, streamed, cited; clicking a source highlights the passage.
    const input = page.getByLabel("Your question");
    await input.fill("How many days of paid annual leave do employees get?");
    await input.press("Enter");
    const answers = page.locator(".markdown-body");
    await expect(answers.last()).toContainText("27", { timeout: 120_000 });
    const source = page.getByRole("button", { name: /^View source/ }).first();
    await expect(source).toBeVisible({ timeout: 30_000 });
    await source.click();
    await expect(page.locator(".passage-active")).toContainText("27");

    // Follow-up relies on conversation memory.
    await page.waitForTimeout(PACE_MS);
    await input.fill("How many of those days can be carried over?");
    await input.press("Enter");
    await expect(answers.nth(1)).toContainText("5", { timeout: 120_000 });

    // History persists, and the chat appears under Recent chats.
    await page.reload();
    await expect(page.getByText("How many of those days can be carried over?")).toBeVisible();
    await expect(page.locator(".markdown-body")).toHaveCount(2);
    await page.goto("/chats");
    await expect(page.getByText("How many days of paid annual leave do employees get?")).toBeVisible();

    // Deleting the workspace moves its document to General; then delete the document.
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: wsName }).click();
    await page.getByRole("button", { name: "Workspace actions" }).click();
    await page.getByRole("menuitem", { name: "Delete workspace" }).click();
    await page.getByRole("button", { name: "Delete workspace" }).click();
    const moved = page.getByTestId("document-row").filter({ hasText: "handbook.txt" });
    await expect(moved).toBeVisible();
    await moved.getByRole("button", { name: /^Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete document" }).click();
    await expect(page.getByTestId("document-row").filter({ hasText: "handbook.txt" })).toHaveCount(0);
  });
});
